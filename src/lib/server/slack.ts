// Slack chat.postMessage helper — Bot Token (xoxb-...) ile mesaj fırlatır.
// Generic: hiçbir uygulamaya özel kanal/helper yok. Tek API: postMessage
// (+ thread reply via thread_ts).
//
// Env (hepsi opsiyonel — eksikse silently skip + console.warn):
//   SLACK_BOT_TOKEN        — xoxb-... (Bot User OAuth Token, scope: chat:write)
//   SLACK_ERROR_CHANNEL_ID — channel ID ('C012ABC') veya adı ('#errors')
//
// Setup (bir kez):
//   1. https://api.slack.com/apps → Create New App → From scratch
//   2. OAuth & Permissions → Bot Token Scopes: chat:write + chat:write.public
//   3. Install to Workspace → Bot User OAuth Token kopyala → SLACK_BOT_TOKEN
//   4. Channel'a /invite @app-name ile botu ekle (chat:write.public bunu skip eder)

import { env } from '$env/dynamic/private';

export type SlackBlock = Record<string, unknown>;

export type SlackMessage = {
	channel?: string; // override default channel
	text: string; // fallback (notification text)
	blocks?: SlackBlock[]; // Block Kit rich formatting (top-level)
	attachments?: Array<{
		// sol kenar renk barı için
		color: string;
		blocks: SlackBlock[];
	}>;
	/** Mevcut bir mesaja thread reply at — `ts` ilk mesajın timestamp'i. */
	thread_ts?: string;
};

const SLACK_API = 'https://slack.com/api/chat.postMessage';

/**
 * Slack'e mesaj fırlat. Env eksikse silently skip (no-throw).
 * Fire-and-forget — caller await etmeyebilir.
 */
export async function postSlackMessage(
	msg: SlackMessage
): Promise<{ ok: boolean; ts?: string; reason?: string }> {
	const token = env.SLACK_BOT_TOKEN;
	if (!token) {
		console.warn('[slack] SLACK_BOT_TOKEN missing — skipping postMessage');
		return { ok: false, reason: 'no_token' };
	}
	const channel = msg.channel ?? env.SLACK_ERROR_CHANNEL_ID ?? '';
	if (!channel) {
		console.warn('[slack] SLACK_ERROR_CHANNEL_ID missing — skipping postMessage');
		return { ok: false, reason: 'no_channel' };
	}

	try {
		const res = await fetch(SLACK_API, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${token}`,
				'Content-Type': 'application/json; charset=utf-8'
			},
			body: JSON.stringify({
				channel,
				text: msg.text,
				blocks: msg.blocks,
				attachments: msg.attachments,
				thread_ts: msg.thread_ts
			})
		});

		if (!res.ok) {
			console.warn('[slack] http error:', res.status);
			return { ok: false, reason: `http_${res.status}` };
		}
		const body = (await res.json()) as { ok: boolean; ts?: string; error?: string };
		if (!body.ok) {
			console.warn('[slack] api error:', body.error);
			return { ok: false, reason: body.error };
		}
		return { ok: true, ts: body.ts };
	} catch (e) {
		console.warn('[slack] fetch threw:', (e as Error).message);
		return { ok: false, reason: 'network' };
	}
}

export function isSlackConfigured(): boolean {
	return !!env.SLACK_BOT_TOKEN && !!env.SLACK_ERROR_CHANNEL_ID;
}
