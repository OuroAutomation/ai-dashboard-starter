// AI error analyzer — Sentry Seer / Datadog Watchdog benzeri. Bir LLM ile
// hatadan root cause + suggested fix üretir (OpenRouter + Vercel AI SDK).
//
// Pattern: notifyNewError Slack mesajını gönderdikten sonra ilk
// occurrence'da bu fonksiyon çağrılır → analiz thread reply olarak ana
// mesajın altına yapıştırılır.
//
// No-op: OPENROUTER_API_KEY yoksa null döner (caller analiz post etmez).
// Hallucination koruması: prompt'ta "emin değilsen 'olasılıkla' diye başla"
// + Slack mesajına "AI önerisi" footer'ı.

import { generateText } from 'ai';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import { env } from '$env/dynamic/private';
import type { SlackErrorEvent } from './slack-error-format';

// Varsayılan model — OPENROUTER_MODEL env'i ile override edilebilir.
const DEFAULT_MODEL = 'anthropic/claude-sonnet-4-6';

const SYSTEM_PROMPT = `You are a senior developer error triager for a SvelteKit + Supabase web app. You read an error report and return JSON with two short sections.

Output format (ONLY this JSON, no other text):
{
  "cause": "1-2 sentences. Why is the error happening? Infer from stack/breadcrumb/route. If sure, say it directly; if uncertain, hedge with 'likely', 'probably'.",
  "fix":   "1-2 sentences. Which file should change and how? Action-oriented, concrete step."
}

Rules:
- Do not hallucinate — don't invent file/function names you weren't given.
- If there is no in-app frame in the stack, say in cause/fix 'stack insufficient, need more repro'.
- Use backticks for inline code (e.g. \`event.id\`).
- Each field max 280 characters.
- No boilerplate ('hello', 'happy to help' forbidden).`;

type AIAnalysis = { cause: string; fix: string };

export type SlackAnalysisPost = {
	text: string;
	blocks: Array<Record<string, unknown>>;
	attachments: Array<{ color: string; blocks: Array<Record<string, unknown>> }>;
};

/**
 * Hata için AI analizi üret. Fail olursa (key yok / model unavailable / parse
 * fail) null döner — caller thread'e yapıştırmaz, ana mesaj zaten gönderildi.
 */
export async function generateErrorAnalysis(
	event: SlackErrorEvent
): Promise<SlackAnalysisPost | null> {
	const apiKey = env.OPENROUTER_API_KEY;
	if (!apiKey) return null; // no-op — OpenRouter yapılandırılmamış

	try {
		const openrouter = createOpenRouter({ apiKey });
		const model = env.OPENROUTER_MODEL || DEFAULT_MODEL;
		const { text } = await generateText({
			model: openrouter.chat(model),
			system: SYSTEM_PROMPT,
			prompt: buildPrompt(event),
			maxOutputTokens: 600,
			temperature: 0.3
		});
		const parsed = parseAnalysis(text);
		if (!parsed) return null;
		return formatAnalysisForSlack(parsed);
	} catch {
		// OpenRouter fail, model unavailable — sessizce geç.
		return null;
	}
}

function parseAnalysis(raw: string): AIAnalysis | null {
	if (!raw) return null;
	const trimmed = raw.trim();
	// Markdown code fence soyma (```json … ``` ya da düz ``` … ```)
	const stripped = trimmed
		.replace(/^```(?:json)?\s*/i, '')
		.replace(/\s*```$/i, '')
		.trim();
	try {
		const obj = JSON.parse(stripped) as Partial<AIAnalysis>;
		const cause = (obj.cause ?? '').toString().trim();
		const fix = (obj.fix ?? '').toString().trim();
		if (!cause && !fix) return null;
		return { cause, fix };
	} catch {
		return null;
	}
}

function formatAnalysisForSlack(a: AIAnalysis): SlackAnalysisPost {
	const blocks: Array<Record<string, unknown>> = [
		{
			type: 'context',
			elements: [{ type: 'mrkdwn', text: '🤖 *AI suggestion* · _verify before merging_' }]
		}
	];
	if (a.cause) {
		blocks.push({
			type: 'section',
			text: { type: 'mrkdwn', text: `*🔎 Likely cause*\n${a.cause}` }
		});
	}
	if (a.fix) {
		blocks.push({
			type: 'section',
			text: { type: 'mrkdwn', text: `*🛠 Suggested fix*\n${a.fix}` }
		});
	}
	return {
		text: `AI suggestion — ${a.cause || a.fix}`.slice(0, 200),
		blocks: [],
		attachments: [{ color: '#7c3aed', blocks }]
	};
}

function buildPrompt(event: SlackErrorEvent): string {
	const lines: string[] = [
		'## Error',
		`- **Type**: \`${event.error_name ?? 'Error'}\``,
		`- **Message**: ${truncate(event.message, 500)}`,
		`- **Source**: ${event.source}`,
		`- **Severity**: ${event.severity}`,
		`- **Route**: ${event.route_id ?? '—'}`
	];
	if (event.url) lines.push(`- **URL**: ${event.url}`);
	if (event.browser) lines.push(`- **Browser**: ${event.browser}`);

	const inAppFrames = (event.stack ?? []).filter((f) => f.in_app).slice(0, 6);
	if (inAppFrames.length > 0) {
		lines.push('', '## Stack (in-app frames)');
		for (const f of inAppFrames) {
			const fn = f.function ?? '(anonymous)';
			lines.push(`- \`${f.file ?? '?'}:${f.line ?? '?'}\` → ${fn}`);
		}
	} else if ((event.stack ?? []).length > 0) {
		const libFrames = (event.stack ?? []).slice(0, 4);
		lines.push('', '## Stack (library frames — no in-app frame)');
		for (const f of libFrames) {
			lines.push(`- \`${f.file ?? '?'}:${f.line ?? '?'}\``);
		}
	}

	const crumbs = event.breadcrumbs ?? [];
	if (crumbs.length > 0) {
		lines.push('', '## Last actions before error');
		for (const b of crumbs.slice(-6)) {
			lines.push(`- [${b.category}] ${truncate(b.message, 120)}`);
		}
	}

	if (event.request && typeof event.request === 'object') {
		const r = event.request as Record<string, unknown>;
		if (r.method || r.url || r.status) {
			lines.push('', '## Request context');
			lines.push(`- ${r.method ?? '?'} ${r.url ?? ''} ${r.status ? '→ ' + r.status : ''}`);
		}
	}

	return lines.join('\n');
}

function truncate(s: string, max: number): string {
	if (!s) return '';
	return s.length > max ? s.slice(0, max - 1) + '…' : s;
}
