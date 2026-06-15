// Server-side error log — hooks.server.ts handleError ve diğer server-only
// context'lerden çağrılır. Client SDK'nın transport katmanına ihtiyaç yok;
// direkt supabase.insert ile yazıyoruz.
//
// fingerprint hesabı için client SDK'nın sync djb2 versiyonunu kullanıyoruz.
//
// Slack notification pipeline: error-slack-notifier helper ile /api/errors/log
// endpoint'i ile birebir aynı davranış. logServerError tüm kendi hatalarını
// yutar — handleError contract'ı asla bozulmaz.

import type { SupabaseClient } from '@supabase/supabase-js';
import { computeFingerprintSync } from '$lib/error-monitor/fingerprint';
import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import { notifyNewError, notifyOccurrenceUpdate } from './error-slack-notifier';
import type { SlackErrorEvent } from './slack-error-format';

const APP_NAME = env.PUBLIC_APP_NAME || 'app';

export type ServerLogInput = {
	error: unknown;
	errorId: string;
	safeMessage: string;
	user?: { id: string; email?: string | null; name?: string | null } | null;
	supabase: SupabaseClient;
	url: string;
	routeId?: string | null;
	userAgent?: string | null;
	source?: 'server' | 'unhandled';
};

export function logServerError(input: ServerLogInput): void {
	// Fire-and-forget — handleError'ı bloklama
	void doLogServerError(input).catch(() => {
		// Logging'in kendisi fail ederse silently swallow
	});
}

async function doLogServerError(input: ServerLogInput): Promise<void> {
	const { error, errorId, safeMessage, user, supabase, url, routeId, userAgent, source } = input;
	if (!user) return; // anon error'ları skip (RLS gereği)

	const errObj = error instanceof Error ? error : new Error(safeMessage);
	const stack = parseSimpleStack(errObj.stack);

	const eventLike = {
		error_name: errObj.name,
		message: safeMessage,
		stack,
		route_id: routeId ?? undefined,
		url
	};
	const fingerprint = computeFingerprintSync(eventLike);

	const environment = dev ? 'development' : 'production';

	// Dedupe: aynı fingerprint son 1 saat içinde varsa UPDATE
	const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
	const { data: existing } = await supabase
		.from('error_logs')
		.select(
			'id, fingerprint, severity, error_name, message, source, url, route_id, environment, user_id, user_email, user_name, occurrence_count, affected_users, first_seen_at, slack_message_ts'
		)
		.eq('fingerprint', fingerprint)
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
				last_seen_at: new Date().toISOString()
			})
			.eq('id', existing.id);

		if (upErr) return;

		// Spike / thread reply — notifier helper Slack-eligible kontrolünü
		// (env + severity + config) içeride yapar. AWAIT zorunlu (Vercel
		// serverless fire-and-forget kapatma davranışını aşar).
		await notifyOccurrenceUpdate({
			event: {
				id: existing.id,
				fingerprint: existing.fingerprint,
				severity: existing.severity,
				error_name: existing.error_name,
				message: existing.message,
				source: existing.source,
				url: existing.url,
				route_id: existing.route_id,
				environment: existing.environment,
				user_id: existing.user_id,
				user_email: existing.user_email,
				user_name: existing.user_name,
				occurrence_count: newCount,
				affected_users: newAffected,
				first_seen_at: existing.first_seen_at
			},
			prevCount,
			newCount,
			threadTs: existing.slack_message_ts ?? null,
			formatOpts: { appName: APP_NAME }
		});
		return;
	}

	const { data: inserted } = await supabase
		.from('error_logs')
		.insert({
			fingerprint,
			severity: 'error',
			error_name: errObj.name,
			message: safeMessage.slice(0, 2000),
			code: (errObj as { code?: string }).code ?? null,
			stack,
			source: source ?? 'server',
			url,
			route_id: routeId ?? null,
			user_agent: userAgent ?? null,
			breadcrumbs: [],
			tags: { error_id: errorId },
			extras: {},
			environment,
			release: null,
			user_id: user.id,
			user_email: user.email ?? null,
			user_name: user.name ?? null
		})
		.select('id')
		.single();

	if (!inserted) return;

	// İlk occurrence Slack mesajı + ts persist (thread zinciri için).
	const slackEvent: SlackErrorEvent = {
		id: inserted.id,
		fingerprint,
		severity: 'error',
		error_name: errObj.name,
		message: safeMessage,
		source: source ?? 'server',
		url,
		route_id: routeId ?? null,
		browser: null,
		os: null,
		stack: stack ?? null,
		breadcrumbs: null,
		environment,
		user_id: user.id,
		user_email: user.email ?? null,
		user_name: user.name ?? null
	};
	// AWAIT — Vercel serverless fire-and-forget kapatma davranışına karşı.
	await notifyNewError(supabase, slackEvent, { appName: APP_NAME });
}

// Server-side stack parser — Node.js Error.stack format'ı:
//   Error: message
//       at functionName (/abs/path/file.ts:10:5)
//       at /abs/path/file.ts:10:5
const NODE_FRAME = /^\s*at\s+(?:(.+?)\s+\()?(.+?):(\d+):(\d+)\)?$/;

function parseSimpleStack(
	stack: string | undefined
):
	| Array<{ file?: string; line?: number; col?: number; function?: string; in_app?: boolean }>
	| undefined {
	if (!stack) return undefined;
	const lines = stack.split('\n').slice(1, 20);
	const frames: Array<{
		file?: string;
		line?: number;
		col?: number;
		function?: string;
		in_app?: boolean;
	}> = [];
	for (const raw of lines) {
		const m = NODE_FRAME.exec(raw.trim());
		if (!m) continue;
		const file = m[2];
		// node:internal, node_modules ya da .vercel/* dışındakileri in_app say
		const inApp = !!file && !/node_modules|node:internal|\.vercel\//.test(file);
		frames.push({
			file,
			line: parseInt(m[3], 10),
			col: parseInt(m[4], 10),
			function: m[1] || undefined,
			in_app: inApp
		});
	}
	return frames.length > 0 ? frames : undefined;
}
