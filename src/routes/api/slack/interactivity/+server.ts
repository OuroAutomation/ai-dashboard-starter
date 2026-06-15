// POST /api/slack/interactivity — Slack button click / modal submit payload
// handler. Signing verify zorunlu (request authenticity).
//
// Bu endpoint PUBLIC_ROUTES'ta: Slack request'i auth cookie'siz gelir.
// Signing secret tek auth katmanı → verify geçince service-role admin
// client kullanılır (error_logs RLS is_admin() bypass).
//
// Akış:
//   1. Raw body → signing verify
//   2. application/x-www-form-urlencoded → `payload=<URL-encoded JSON>`
//   3. JSON parse → actions[].action_id'e göre dispatch
//   4. Sync ack (3sn deadline) + async iş → thread reply

import { json, text } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { env } from '$env/dynamic/private';
import { verifySlackSignature } from '$lib/server/slack-verify';
import { createGitHubIssueForError } from '$lib/server/gh-issues';
import { postSlackMessage } from '$lib/server/slack';
import { createSupabaseAdminClient } from '$lib/server/supabase';

type SlackAction = {
	action_id: string;
	value?: string;
	type?: string;
};

type SlackPayload = {
	type: string;
	user?: { id: string; username?: string; name?: string };
	actions?: SlackAction[];
	response_url?: string;
	channel?: { id: string };
	message?: { ts: string };
};

export const POST: RequestHandler = async ({ request }) => {
	const rawBody = await request.text();
	const verify = verifySlackSignature({
		rawBody,
		timestamp: request.headers.get('x-slack-request-timestamp'),
		signature: request.headers.get('x-slack-signature')
	});
	if (!verify.ok) {
		console.warn('[slack/interactivity] verify fail:', verify.reason);
		return json({ error: 'unauthorized' }, { status: 401 });
	}

	// Slack interactivity payload = application/x-www-form-urlencoded
	const params = new URLSearchParams(rawBody);
	const payloadStr = params.get('payload');
	if (!payloadStr) return json({ error: 'no_payload' }, { status: 400 });

	let payload: SlackPayload;
	try {
		payload = JSON.parse(payloadStr) as SlackPayload;
	} catch {
		return json({ error: 'invalid_payload' }, { status: 400 });
	}

	const action = payload.actions?.[0];
	if (!action) return text('', { status: 200 });

	switch (action.action_id) {
		case 'create_gh_issue': {
			const errorId = action.value;
			if (!errorId) {
				return respondEphemeral('⚠️ Error ID bulunamadı — button payload bozuk');
			}
			// async olarak GH issue create + thread reply; sync ack hemen döner.
			void handleCreateGhIssue(errorId, payload);
			return respondEphemeral('⏳ GitHub issue açılıyor…');
		}
		default:
			return text('', { status: 200 });
	}
};

async function handleCreateGhIssue(errorId: string, payload: SlackPayload): Promise<void> {
	try {
		// Signing secret zaten request'i doğruladı → service-role admin client.
		const supabase = createSupabaseAdminClient();
		const appUrl = env.PUBLIC_APP_URL ?? undefined;
		const result = await createGitHubIssueForError(supabase, errorId, { appUrl });

		if (!result.ok) {
			if (result.reason === 'not_found') {
				await respondInThread(payload, '❌ Error log bulunamadı — silinmiş olabilir');
			} else {
				await respondInThread(payload, `❌ GitHub issue açılamadı: \`${result.reason}\``);
			}
			return;
		}

		if (result.already) {
			await respondInThread(payload, `✅ Issue zaten açık: <${result.url}|#${result.number}>`);
			return;
		}

		const who = payload.user?.username ?? payload.user?.name ?? payload.user?.id ?? 'biri';
		await respondInThread(
			payload,
			`✅ <${result.url}|GitHub Issue #${result.number}> açıldı (${who} tarafından)`
		);
	} catch (e) {
		await respondInThread(payload, `❌ Beklenmedik hata: ${(e as Error).message.slice(0, 200)}`);
	}
}

// Slack sync response — 3sn deadline. Ephemeral mesaj.
function respondEphemeral(message: string): Response {
	return json({
		response_type: 'ephemeral',
		replace_original: false,
		text: message
	});
}

// Orijinal error mesajının thread'ine cevap yapıştır.
async function respondInThread(payload: SlackPayload, message: string): Promise<void> {
	const threadTs = payload.message?.ts;
	const channel = payload.channel?.id;
	if (threadTs && channel) {
		await postSlackMessage({ channel, text: message, thread_ts: threadTs });
		return;
	}
	// Fallback — response_url path'i (button context dışında devreye girer).
	if (!payload.response_url) return;
	try {
		await fetch(payload.response_url, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				response_type: 'in_channel',
				replace_original: false,
				text: message
			})
		});
	} catch (e) {
		console.warn('[slack/interactivity] response_url fail:', (e as Error).message);
	}
}
