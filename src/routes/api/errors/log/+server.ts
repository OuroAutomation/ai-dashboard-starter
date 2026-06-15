// POST /api/errors/log — Internal error monitoring ingestion endpoint.
//
// Akış:
//   Client SDK → fetch(this endpoint, body) → fingerprint dedupe →
//   UPDATE (occurrence_count + last_seen + breadcrumbs) veya INSERT →
//   { ok, id, fingerprint, is_new } döner.
//
// Erişim: herhangi bir authenticated user (telemetry ingest). Rate-limited
// (in-memory sliding window). Bu path feature map'inde YOK → apiFeatureGuard
// onu bypass eder; auth + rate-limit burada enforce edilir.
//
// PII scrub: server-side defense-in-depth (client SDK de scrub yapar).

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { env } from '$env/dynamic/private';
import type { SlackErrorEvent } from '$lib/server/slack-error-format';
import { notifyNewError, notifyOccurrenceUpdate } from '$lib/server/error-slack-notifier';

const APP_NAME = env.PUBLIC_APP_NAME || 'app';

// ─────────────────────────────────────────────────────────────────
// Rate limit — basit in-memory sliding window (per user)
// ─────────────────────────────────────────────────────────────────

const MAX_EVENTS_PER_MINUTE = 60;
type RateBucket = { count: number; windowStart: number };
const rateBuckets = new Map<string, RateBucket>();

function checkRateLimit(key: string): boolean {
	const now = Date.now();
	const bucket = rateBuckets.get(key);
	if (!bucket || now - bucket.windowStart > 60_000) {
		rateBuckets.set(key, { count: 1, windowStart: now });
		return true;
	}
	if (bucket.count >= MAX_EVENTS_PER_MINUTE) return false;
	bucket.count++;
	return true;
}

// Memory leak prevention — eski bucket'ları temizle (her 5 dk)
let lastCleanup = Date.now();
function maybeCleanup(): void {
	const now = Date.now();
	if (now - lastCleanup < 300_000) return;
	for (const [k, b] of rateBuckets) {
		if (now - b.windowStart > 120_000) rateBuckets.delete(k);
	}
	lastCleanup = now;
}

// ─────────────────────────────────────────────────────────────────
// PII scrubbing — regex match → '[Filtered]'
// ─────────────────────────────────────────────────────────────────

const SENSITIVE_KEY = /pass(word)?|secret|token|api[_-]?key|auth|cookie|bearer|session/i;

function scrubObject(value: unknown, depth = 0): unknown {
	if (depth > 6) return '[MaxDepth]';
	if (value === null || value === undefined) return value;
	if (typeof value === 'string') return scrubString(value);
	if (typeof value !== 'object') return value;
	if (Array.isArray(value)) return value.map((v) => scrubObject(v, depth + 1));
	const out: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
		if (SENSITIVE_KEY.test(k)) {
			out[k] = '[Filtered]';
		} else {
			out[k] = scrubObject(v, depth + 1);
		}
	}
	return out;
}

// String içindeki bearer token / API key benzeri uzun random string'leri
// maskele. Kısa string'lere dokunma (UI mesajları, dosya adları).
function scrubString(s: string): string {
	if (s.length < 32) return s;
	return s.replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1[Filtered]');
}

// ─────────────────────────────────────────────────────────────────
// Request body shape (client SDK ile aynı)
// ─────────────────────────────────────────────────────────────────

type LogEventBody = {
	fingerprint: string;
	severity?: 'fatal' | 'error' | 'warning' | 'info';
	error_name?: string;
	message: string;
	code?: string;
	stack?: Array<{
		file?: string;
		line?: number;
		col?: number;
		function?: string;
		in_app?: boolean;
	}>;
	source: 'client' | 'server' | 'unhandled' | 'toast' | 'manual';
	url?: string;
	route_id?: string;
	referrer?: string;
	user_agent?: string;
	browser?: string;
	os?: string;
	viewport?: string;
	request?: Record<string, unknown>;
	breadcrumbs?: Array<Record<string, unknown>>;
	tags?: Record<string, unknown>;
	extras?: Record<string, unknown>;
	environment?: string;
	release?: string;
};

const ALLOWED_SEVERITY = new Set(['fatal', 'error', 'warning', 'info']);
const ALLOWED_SOURCE = new Set(['client', 'server', 'unhandled', 'toast', 'manual', 'workflow']);

export const POST: RequestHandler = async ({ request, locals }) => {
	maybeCleanup();

	// BEACON DESENİ: bu bir telemetry ingest endpoint'i. Reddi 4xx/5xx ile
	// bildirmek client transport'u retry döngüsüne sokar + Vercel'de "error
	// rate" sayılır. Bu yüzden reddi DAİMA 2xx + {skipped} ile bildiriyoruz:
	// client başarı sayar (retry yok), Vercel error saymaz, korumalar kalır.
	const { session, user } = await locals.safeGetSession();
	if (!session || !user) {
		return json({ ok: false, skipped: 'unauth' });
	}

	// Rate limit — aşımda event'i SESSİZCE düş (200), 429 değil.
	if (!checkRateLimit(user.id)) {
		return json({ ok: false, skipped: 'rate_limited' });
	}

	let body: LogEventBody;
	try {
		body = (await request.json()) as LogEventBody;
	} catch {
		return json({ ok: false, skipped: 'bad_json' });
	}

	// Minimum validation — eksikse sessizce düş (2xx).
	if (!body.fingerprint || !body.message || !body.source) {
		return json({ ok: false, skipped: 'missing_field' });
	}
	const severity = body.severity && ALLOWED_SEVERITY.has(body.severity) ? body.severity : 'error';
	const source = ALLOWED_SOURCE.has(body.source) ? body.source : 'client';
	const environment = body.environment ?? 'production';

	// PII scrub
	const scrubbedRequest = body.request ? scrubObject(body.request) : null;
	const scrubbedExtras = body.extras ? scrubObject(body.extras) : {};
	const scrubbedBreadcrumbs = Array.isArray(body.breadcrumbs)
		? body.breadcrumbs.map((b) => scrubObject(b))
		: [];

	const supabase = locals.supabase;
	const appUrl = request.headers.get('origin') ?? env.PUBLIC_APP_URL ?? undefined;

	// Dedupe: aynı fingerprint son 1 saatte var mı?
	const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
	const { data: existing } = await supabase
		.from('error_logs')
		.select(
			'id, fingerprint, severity, error_name, message, source, url, route_id, environment, user_id, user_email, user_name, browser, os, stack, occurrence_count, affected_users, first_seen_at, breadcrumbs, slack_message_ts'
		)
		.eq('fingerprint', body.fingerprint)
		.eq('environment', environment)
		.gte('last_seen_at', oneHourAgo)
		.order('last_seen_at', { ascending: false })
		.limit(1)
		.maybeSingle();

	if (existing) {
		const prevCount = existing.occurrence_count ?? 1;
		const newCount = prevCount + 1;
		const newAffected =
			existing.user_id === user.id
				? (existing.affected_users ?? 1)
				: (existing.affected_users ?? 1) + 1;

		const { error: upErr } = await supabase
			.from('error_logs')
			.update({
				occurrence_count: newCount,
				affected_users: newAffected,
				last_seen_at: new Date().toISOString(),
				breadcrumbs: scrubbedBreadcrumbs
			})
			.eq('id', existing.id);

		if (upErr) {
			console.error('[errors/log] dedupe update failed:', upErr.message);
			return json({ ok: false, skipped: 'db_error' });
		}

		// Spike + thread reply — AWAIT zorunlu (Vercel serverless kapatma).
		await notifyOccurrenceUpdate({
			event: {
				...(existing as Omit<SlackErrorEvent, 'occurrence_count' | 'affected_users'>),
				occurrence_count: newCount,
				affected_users: newAffected
			},
			prevCount,
			newCount,
			threadTs: existing.slack_message_ts ?? null,
			formatOpts: { appUrl, appName: APP_NAME }
		});

		return json({
			ok: true,
			id: existing.id,
			fingerprint: body.fingerprint,
			is_new: false,
			occurrence_count: newCount
		});
	}

	// Yeni satır
	const userName =
		(user.user_metadata?.full_name as string) ?? (user.email ? user.email.split('@')[0] : null);

	const { data: inserted, error: insErr } = await supabase
		.from('error_logs')
		.insert({
			fingerprint: body.fingerprint,
			user_id: user.id,
			user_email: user.email ?? null,
			user_name: userName,
			severity,
			error_name: body.error_name ?? null,
			message: body.message.slice(0, 2000),
			code: body.code ?? null,
			stack: body.stack ?? null,
			source,
			url: body.url ?? null,
			route_id: body.route_id ?? null,
			referrer: body.referrer ?? null,
			user_agent: body.user_agent ?? null,
			browser: body.browser ?? null,
			os: body.os ?? null,
			viewport: body.viewport ?? null,
			request: scrubbedRequest,
			breadcrumbs: scrubbedBreadcrumbs,
			tags: body.tags ?? {},
			extras: scrubbedExtras,
			environment,
			release: body.release ?? null
		})
		.select('id')
		.single();

	if (insErr || !inserted) {
		console.error('[errors/log] insert failed:', insErr?.message);
		return json({ ok: false, skipped: 'db_error' });
	}

	// İlk occurrence Slack mesajı + ts persist.
	const slackEvent: SlackErrorEvent = {
		id: inserted.id,
		fingerprint: body.fingerprint,
		severity,
		error_name: body.error_name ?? null,
		message: body.message,
		source,
		url: body.url ?? null,
		route_id: body.route_id ?? null,
		browser: body.browser ?? null,
		os: body.os ?? null,
		stack: body.stack ?? null,
		breadcrumbs: scrubbedBreadcrumbs as Array<{ category: string; message: string }>,
		request: scrubbedRequest as Record<string, unknown> | null,
		extras: scrubbedExtras as Record<string, unknown>,
		environment,
		release: body.release ?? null,
		user_id: user.id,
		user_email: user.email ?? null,
		user_name: userName
	};
	// AWAIT zorunlu — Vercel serverless response sonrası void async work'i kill eder.
	await notifyNewError(supabase, slackEvent, { appUrl, appName: APP_NAME });

	return json({ ok: true, id: inserted.id, fingerprint: body.fingerprint, is_new: true });
};
