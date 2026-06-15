// Hub — module-level singleton. Sentry'nin Hub'ı per-thread context tutar;
// browser tek thread olduğu için bizimki düz module-scope state. init()
// bir kez çağrılır (root layout), tüm capture call'ları buradan geçer.

import { globalScope, Scope } from './scope';
import { breadcrumbs } from './breadcrumbs';
import { send, initTransport } from './transport';
import { computeFingerprint, computeFingerprintSync } from './fingerprint';
import { parseStack } from './stack-parser';
import { getBrowserInfo } from './browser-info';
import { scrub } from './scrub';
import type { CaptureContext, ErrorEvent, InitOptions, Severity } from './types';

type HubState = {
	enabled: boolean;
	environment: string;
	release?: string;
	appOrigin?: string;
	tags: Record<string, string>;
};

const state: HubState = {
	enabled: false,
	environment: 'development',
	release: undefined,
	appOrigin: undefined,
	tags: {}
};

/**
 * Boot — root layout'ta tek sefer çağrılır. enabled=false ise tüm capture
 * call'ları no-op (test/dev için).
 */
export function init(opts: InitOptions): void {
	state.enabled = opts.enabled ?? true;
	state.environment = opts.environment;
	state.release = opts.release;
	state.appOrigin = opts.appOrigin;
	state.tags = { ...(opts.tags ?? {}) };
	if (state.enabled) initTransport();

	// Debug beacon — kullanıcı `window.__em` ile state görür + manuel test.
	// Production-safe (hassas data yok).
	if (typeof window !== 'undefined') {
		(window as unknown as { __em?: unknown }).__em = {
			get state() {
				return { ...state, captureCount };
			},
			testCapture: async (msg = 'em test ' + new Date().toISOString()) => {
				const fp = await captureException(new Error(msg));
				return { sent: !!fp, fingerprint: fp };
			}
		};
	}
}

let captureCount = 0;

export function isEnabled(): boolean {
	return state.enabled;
}

export function setUser(user: { id?: string; email?: string; name?: string } | undefined): void {
	globalScope.setUser(user);
}

export function setTag(key: string, value: string): void {
	globalScope.setTag(key, value);
}

export function setExtra(key: string, value: unknown): void {
	globalScope.setExtra(key, value);
}

export function setContext(name: string, ctx: unknown): void {
	globalScope.setContext(name, ctx);
}

/**
 * Geçici scope ile capture — örn bir API call için fetch URL'i ekstra olarak,
 * sonra normale dön.
 */
export function withScope<T>(fn: (scope: Scope) => T): T {
	const tempScope = globalScope.clone();
	return fn(tempScope);
}

export function addBreadcrumb(b: Parameters<typeof breadcrumbs.add>[0]): void {
	if (!state.enabled) return;
	breadcrumbs.add(b);
}

/**
 * Capture an exception — Error nesnesi, string ya da unknown kabul eder.
 * Returns: gönderilen event'in fingerprint'i (debug için).
 */
export async function captureException(
	err: unknown,
	ctx: CaptureContext = {}
): Promise<string | null> {
	if (!state.enabled) return null;
	captureCount++;
	try {
		const event = await buildEvent(err, ctx, 'error');
		send(event);
		return event.fingerprint;
	} catch (e) {
		// buildEvent fail (örn SubtleCrypto crash) — fingerprint hesabı sync
		// fallback ile dene
		try {
			const fallback = await buildEventSync(err, ctx, 'error');
			send(fallback);
			return fallback.fingerprint;
		} catch {
			console.warn('[em] captureException dropped:', (e as Error).message);
			return null;
		}
	}
}

/**
 * Capture a manual message — kullanıcı belirli bir durumu raporlamak ister.
 * captureException ile aynı ama stack opsiyonel (Error olarak da değil
 * string olarak gelebilir).
 */
export async function captureMessage(
	message: string,
	severity: Severity = 'info',
	ctx: CaptureContext = {}
): Promise<string | null> {
	if (!state.enabled) return null;
	const event = await buildEvent(message, ctx, severity);
	send(event);
	return event.fingerprint;
}

// ─────────────────────────────────────────────────────────────────
// Event builder — Error / string / unknown → ErrorEvent
// ─────────────────────────────────────────────────────────────────

// Sync fallback — SubtleCrypto fail / unavailable durumlarda
async function buildEventSync(
	err: unknown,
	ctx: CaptureContext,
	defaultSeverity: Severity
): Promise<ErrorEvent> {
	const partial = await buildEventCore(err, ctx, defaultSeverity);
	partial.fingerprint = computeFingerprintSync(partial);
	return partial;
}

async function buildEventCore(
	err: unknown,
	ctx: CaptureContext,
	defaultSeverity: Severity
): Promise<ErrorEvent> {
	const ev = await buildEventInternal(err, ctx, defaultSeverity, '__placeholder__');
	return ev;
}

async function buildEvent(
	err: unknown,
	ctx: CaptureContext,
	defaultSeverity: Severity
): Promise<ErrorEvent> {
	const partial = await buildEventCore(err, ctx, defaultSeverity);
	partial.fingerprint = await computeFingerprint(partial);
	return partial;
}

async function buildEventInternal(
	err: unknown,
	ctx: CaptureContext,
	defaultSeverity: Severity,
	fingerprintPlaceholder: string
): Promise<ErrorEvent> {
	const isError = err instanceof Error;
	const message = isError
		? err.message || err.name || 'Unknown error'
		: typeof err === 'string'
			? err
			: safeStringify(err);
	const errorName = isError ? err.name : ctx.source === 'toast' ? 'ToastError' : 'CapturedMessage';
	const stack = isError ? parseStack(err, state.appOrigin) : [];

	const browser = getBrowserInfo();
	const runtimeExtras: Record<string, unknown> = {};
	if (browser.network) runtimeExtras.network = browser.network;
	if (browser.tab_visible === false) runtimeExtras.tab_visible = false;
	if (typeof browser.session_age_ms === 'number') {
		runtimeExtras.session_age_min = Math.round(browser.session_age_ms / 60000);
	}
	if (typeof browser.memory_mb === 'number') runtimeExtras.memory_mb = browser.memory_mb;

	const url =
		typeof window !== 'undefined' ? window.location.pathname + window.location.search : undefined;
	const referrer = typeof document !== 'undefined' ? document.referrer || undefined : undefined;
	const routeId = readRouteId();

	const event: ErrorEvent = {
		fingerprint: fingerprintPlaceholder,
		severity: ctx.severity ?? defaultSeverity,
		error_name: errorName,
		message,
		code: isError ? (err as { code?: string }).code : undefined,
		stack: stack.length > 0 ? stack : undefined,
		source: ctx.source ?? 'client',
		url,
		route_id: routeId,
		referrer,
		user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
		browser: browser.browser,
		os: browser.os,
		viewport: browser.viewport,
		request: ctx.request ? (scrub(ctx.request) as Record<string, unknown>) : undefined,
		breadcrumbs: breadcrumbs.getAll(),
		tags: { ...state.tags, ...(ctx.tags ?? {}), ...globalScope.tags },
		extras: scrub({ ...runtimeExtras, ...globalScope.extras, ...(ctx.extras ?? {}) }) as Record<
			string,
			unknown
		>,
		environment: state.environment,
		release: state.release
	};

	// User context (varsa) extras altında DEĞİL, top-level snapshot olarak
	// gider — server endpoint user'ı auth session'dan çeker, biz override
	// yapamayız. Extras'a yedek olarak ekle.
	if (globalScope.user) {
		event.extras = {
			...event.extras,
			_user_snapshot: globalScope.user
		};
	}

	return event;
}

function readRouteId(): string | undefined {
	// SvelteKit `page` store'unu burada okumak istemiyoruz (peer dependency
	// sorunu olmasın). Bunun yerine global window.__sk_route_id beacon'unu
	// kullanıyoruz — integration tarafı bunu set ediyor (navigate.ts'te).
	if (typeof window === 'undefined') return undefined;
	return (window as unknown as { __em_route_id?: string }).__em_route_id;
}

function safeStringify(value: unknown): string {
	try {
		const s = JSON.stringify(value);
		return s.length > 500 ? s.slice(0, 500) + '…' : s;
	} catch {
		return String(value);
	}
}
