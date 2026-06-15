// Error → Slack notification orchestrator. Hem /api/errors/log (client SDK
// ingestion) hem hooks.server.ts handleError (server-side capture) path'i
// aynı pipeline'dan geçer:
//   1) shouldNotifySlack() = beforeSend filter (env + severity + config)
//   2) notifyNewError() = ilk occurrence → channel'a Block Kit mesajı,
//      message_ts'i error_logs.slack_message_ts kolonuna yazar (thread
//      zinciri için)
//   3) notifyOccurrenceUpdate() = dedupe sırasında çağrılır →
//      • 2-4× → thread reply ("+1 toplam N×")
//      • 5/25/100× threshold → spike alert (channel'a yeni mesaj, danger)
//      • 6-24, 26-99 arası → sessiz (alert fatigue önleme)
//
// Tüm Slack call'lar fail olursa silently swallow (logging'in kendisi error
// path'i bozmamalı).

import type { SupabaseClient } from '@supabase/supabase-js';
import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import { postSlackMessage, isSlackConfigured } from './slack';
import {
	formatErrorForSlack,
	formatSpikeForSlack,
	type SlackErrorEvent
} from './slack-error-format';
import { generateErrorAnalysis } from './error-ai-analyzer';

// ─────────────────────────────────────────────────────────────────
// Spike thresholds — gradual escalation (Sentry default tek 100/saat'tir).
//   5×   → kayda değer
//   25×  → yangın
//   100× → alarm
// ─────────────────────────────────────────────────────────────────

const SPIKE_THRESHOLDS = [5, 25, 100] as const;

/** prev → next geçişinde hangi threshold aşıldı? Yoksa null. */
export function crossedThreshold(prev: number, next: number): number | null {
	for (const t of SPIKE_THRESHOLDS) {
		if (prev < t && next >= t) return t;
	}
	return null;
}

// ─────────────────────────────────────────────────────────────────
// beforeSend filter — Slack'e gönderilmeye değer mi?
// ─────────────────────────────────────────────────────────────────

/**
 * Slack notification için drop/keep kararı:
 *   • Bot token + channel set değilse → drop
 *   • environment !== 'production' → drop (dev/preview kanal kirletmez)
 *   • severity warning/info → drop (sadece error/fatal alarm)
 *   • gürültü hataları (AbortError, chunk-load, vb.) → drop
 *
 * Dev test escape hatch: ERROR_MONITOR_FORCE_NOTIFY=true env flag dev
 * mode'da Slack/AI tetiklemesini aktifleştirir (production'da `dev` false
 * olduğu için etkisiz — güvenli).
 */
export function shouldNotifySlack(
	event: Pick<
		SlackErrorEvent,
		'environment' | 'severity' | 'error_name' | 'message' | 'source' | 'url'
	>
): boolean {
	if (!isSlackConfigured()) return false;
	const devForceNotify = dev && env.ERROR_MONITOR_FORCE_NOTIFY === 'true';
	if (event.environment !== 'production' && !devForceNotify) return false;
	if (event.severity !== 'error' && event.severity !== 'fatal') return false;
	if (isNoiseError(event)) return false; // gürültü: DB'de durur, Slack'e gitmez
	return true;
}

/**
 * "Gürültü" hataları — DB'ye loglanır (dashboard'da görünür) ama Slack kanalına
 * GİTMEZ ("her SPA/deploy'da olur" sınıfı):
 *   • chunk-load (yeni deploy sonrası eski tab)
 *   • AbortError (sayfa geçişinde iptal edilen fetch)
 *   • ResizeObserver loop (zararsız tarayıcı quirk'i)
 *   • generic "Failed to fetch" (network/abort gürültüsü)
 *   • server "Not Found" (bot/asset taraması)
 */
function isNoiseError(
	event: Pick<SlackErrorEvent, 'error_name' | 'message' | 'source' | 'url'>
): boolean {
	const name = event.error_name ?? '';
	const msg = event.message ?? '';
	if (name === 'AbortError') return true;
	if (msg.startsWith('Failed to fetch dynamically imported module')) return true;
	if (msg.startsWith('ResizeObserver loop')) return true;
	if (name === 'TypeError' && msg === 'Failed to fetch') return true;
	if (event.source === 'server' && msg === 'Not Found') return true;
	return false;
}

// ─────────────────────────────────────────────────────────────────
// notifyNewError — yeni fingerprint için ilk Slack mesajı
// ─────────────────────────────────────────────────────────────────

type FormatOpts = { appUrl?: string; appName?: string };

/**
 * Slack Block Kit button URL'leri absolute olmalı. Caller appUrl pass
 * etmediğinde env'den fallback yaparız (yoksa relative path — buton render
 * olmayabilir ama mesaj gider).
 */
function resolveAppUrl(passed?: string): string | undefined {
	if (passed) return passed;
	if (env.PUBLIC_APP_URL) return env.PUBLIC_APP_URL;
	if (env.VERCEL_URL) return `https://${env.VERCEL_URL}`;
	return undefined;
}

/**
 * İlk occurrence için channel'a yeni mesaj at, dönen ts'i error_logs
 * tablosuna yaz (thread reply zinciri için).
 *
 * ASYNC return — caller `await` etmeli (Vercel serverless response sonrası
 * void async work'i öldürür). Slack/DB fail olursa silently swallow.
 */
export async function notifyNewError(
	supabase: SupabaseClient,
	event: SlackErrorEvent,
	formatOpts: FormatOpts = {}
): Promise<void> {
	if (!shouldNotifySlack(event)) return;

	const resolvedOpts: FormatOpts = { ...formatOpts, appUrl: resolveAppUrl(formatOpts.appUrl) };
	const formatted = formatErrorForSlack(event, resolvedOpts);
	let messageTs: string | undefined;
	try {
		const result = await postSlackMessage({
			text: formatted.text,
			blocks: formatted.blocks,
			attachments: formatted.attachments
		});
		if (result.ok && result.ts) {
			messageTs = result.ts;
			try {
				await supabase
					.from('error_logs')
					.update({ slack_message_ts: result.ts })
					.eq('id', event.id);
			} catch {
				// DB update fail — mesaj zaten gönderildi, thread zinciri kopuk olur.
			}
		}
	} catch {
		return;
	}

	// AI analizi — sadece ilk occurrence'da (spike'ta tekrar yapma). No-op
	// if OPENROUTER_API_KEY missing (generateErrorAnalysis null döner).
	if (!messageTs) return;
	const analysis = await generateErrorAnalysis(event);
	if (!analysis) return;
	try {
		await postSlackMessage({
			text: analysis.text,
			blocks: analysis.blocks,
			attachments: analysis.attachments,
			thread_ts: messageTs
		});
	} catch {
		// Thread reply fail — ana mesaj zaten gönderildi, sessizce geç
	}
}

// ─────────────────────────────────────────────────────────────────
// notifyOccurrenceUpdate — dedupe sırasında thread reply VEYA spike
// ─────────────────────────────────────────────────────────────────

type OccurrenceUpdate = {
	event: SlackErrorEvent & { occurrence_count: number; affected_users: number };
	prevCount: number;
	newCount: number;
	threadTs: string | null;
	formatOpts?: FormatOpts;
};

/**
 * Aynı fingerprint'in yeni occurrence'u için:
 *   • prev→next 5/25/100 threshold aşıldıysa → spike alert
 *   • Threshold aşılmadıysa ve count 2-4 arası + threadTs varsa → thread reply
 *   • Diğer durumlar sessiz (alert fatigue)
 *
 * ASYNC return — caller `await` etmeli. Errors swallowed.
 */
export async function notifyOccurrenceUpdate(opts: OccurrenceUpdate): Promise<void> {
	const { event, prevCount, newCount, threadTs, formatOpts } = opts;
	if (!shouldNotifySlack(event)) return;

	const threshold = crossedThreshold(prevCount, newCount);
	if (threshold !== null) {
		const resolvedOpts: FormatOpts = {
			...(formatOpts ?? {}),
			appUrl: resolveAppUrl(formatOpts?.appUrl)
		};
		const formatted = formatSpikeForSlack(event, threshold, resolvedOpts);
		try {
			await postSlackMessage({
				text: formatted.text,
				blocks: formatted.blocks,
				attachments: formatted.attachments
			});
		} catch {
			// Slack fail — caller path'i etkilenmez
		}
		return;
	}

	// Sessiz threshold'lar arası — sadece ilk 4 occurrence için kompakt thread reply.
	if (threadTs && newCount >= 2 && newCount <= 4) {
		try {
			await postSlackMessage({
				text: `+1 (toplam ${newCount}× görüldü)`,
				thread_ts: threadTs
			});
		} catch {
			// Slack fail — silently swallow
		}
	}
}
