// Error → Slack Block Kit formatter.
//   - Attachment color bar (severity → renk) sol kenarda hızlı görsel
//   - Inverted pyramid: kritik bilgi en üstte (error_name + message)
//   - Kompakt context block (user · browser · X uses · ilk görülme)
//   - Stack ve breadcrumbs ayrı mono-block bölümler
//   - Tek primary action: "Detayı gör →" (admin viewer'a deep link)
//   - Footer: fingerprint + id (dedupe debug)
//
// 2 format:
//   formatErrorForSlack(event)              → ilk occurrence (is_new=true)
//   formatSpikeForSlack(event, threshold)   → aynı bug 5/25/100x'e ulaştı
//
// Block Kit ref: https://api.slack.com/block-kit

import { env } from '$env/dynamic/private';

export type SlackBlock = Record<string, unknown>;

export type SlackErrorEvent = {
	id: string;
	fingerprint: string;
	severity: string;
	error_name?: string | null;
	message: string;
	source: string;
	url?: string | null;
	route_id?: string | null;
	browser?: string | null;
	os?: string | null;
	stack?: Array<{ file?: string; line?: number; function?: string; in_app?: boolean }> | null;
	breadcrumbs?: Array<{ category: string; message: string; timestamp?: number }> | null;
	request?: Record<string, unknown> | null;
	extras?: Record<string, unknown> | null;
	environment: string;
	release?: string | null;
	user_id?: string | null;
	user_email?: string | null;
	user_name?: string | null;
	occurrence_count?: number;
	affected_users?: number;
	first_seen_at?: string;
};

export type SlackFormatted = {
	text: string;
	blocks: SlackBlock[];
	attachments: Array<{ color: string; blocks: SlackBlock[] }>;
};

// GITHUB_REPO ("owner/repo") env'inden blob base'i türet — stack frame'lerini
// release SHA varsa GH source link'e bağlamak için. Env yoksa link yapma.
function ghRepoBlob(): string | null {
	const repo = env.GITHUB_REPO;
	if (!repo || !repo.includes('/')) return null;
	return `https://github.com/${repo}/blob`;
}

const DEFAULT_APP_NAME = 'app';

const SEVERITY_META: Record<string, { emoji: string; color: string; label: string }> = {
	fatal: { emoji: '💀', color: '#7c2d12', label: 'FATAL' },
	error: { emoji: '🔴', color: '#dc2626', label: 'ERROR' },
	warning: { emoji: '🟡', color: '#d97706', label: 'WARNING' },
	info: { emoji: '🔵', color: '#2563eb', label: 'INFO' }
};

const ENVIRONMENT_META: Record<string, { emoji: string; label: string }> = {
	production: { emoji: '🟢', label: 'prod' },
	preview: { emoji: '🟡', label: 'preview' },
	development: { emoji: '🔧', label: 'dev' }
};

// ─────────────────────────────────────────────────────────────────
// İlk occurrence — yeni hata bildirimi
// ─────────────────────────────────────────────────────────────────

export function formatErrorForSlack(
	event: SlackErrorEvent,
	opts: { appUrl?: string; appName?: string } = {}
): SlackFormatted {
	const sev = SEVERITY_META[event.severity] ?? SEVERITY_META.error;
	const env_ = ENVIRONMENT_META[event.environment] ?? { emoji: '⚪', label: event.environment };
	const appName = opts.appName ?? DEFAULT_APP_NAME;
	const appUrl = opts.appUrl ?? '';
	const adminUrl = appUrl ? `${appUrl}/admin/errors` : '/admin/errors';

	const blocks: SlackBlock[] = [
		// Header — severity emoji + error_name + environment
		{
			type: 'header',
			text: {
				type: 'plain_text',
				text: `${sev.emoji} ${event.error_name ?? 'Error'} · ${env_.label}`.slice(0, 150),
				emoji: true
			}
		},

		// Ana mesaj — bold, large
		{
			type: 'section',
			text: {
				type: 'mrkdwn',
				text: `*${escapeMd(truncate(event.message, 400))}*`
			}
		},

		// Compact context line: 👤 user · 🌐 browser · 📍 route
		{
			type: 'context',
			elements: [
				{
					type: 'mrkdwn',
					text: buildContextLine(event, appName)
				}
			]
		}
	];

	// Runtime context (extras'tan) — network/session/tab/memory
	const runtimeLine = buildRuntimeLine(event);
	if (runtimeLine) {
		blocks.push({
			type: 'context',
			elements: [{ type: 'mrkdwn', text: runtimeLine }]
		});
	}

	// Stack (in-app) — release + GITHUB_REPO varsa frame'leri GH source link yap.
	const inAppStack = (event.stack ?? []).filter((f) => f.in_app).slice(0, 6);
	if (inAppStack.length > 0) {
		const blobBase = ghRepoBlob();
		const useLinks = !!event.release && !!blobBase;
		const stackText = useLinks
			? formatStackWithLinks(inAppStack, event.release!, blobBase!)
			: '```\n' + formatStack(inAppStack) + '\n```';
		blocks.push({
			type: 'section',
			text: {
				type: 'mrkdwn',
				text: `*📌 Stack*\n${truncate(stackText, 900)}`
			}
		});
	}

	// Request/response body — fetch wrap'tan gelen, 4xx/5xx için debug altın
	const reqBlock = buildRequestBlock(event);
	if (reqBlock) blocks.push(reqBlock);

	// Breadcrumbs — son 6 action, ters sıralı (en yeni üstte)
	const recentCrumbs = (event.breadcrumbs ?? []).slice(-6).reverse();
	if (recentCrumbs.length > 0) {
		blocks.push({
			type: 'section',
			text: {
				type: 'mrkdwn',
				text: `*⏱ Son akış*\n\`\`\`\n${truncate(formatBreadcrumbs(recentCrumbs), 700)}\n\`\`\``
			}
		});
	}

	// Action butonları
	//   🔍 Detayı gör  → admin viewer linki (url tipi, sync)
	//   🐙 GH Issue   → /api/slack/interactivity endpoint'ine action_id ile gider
	blocks.push({
		type: 'actions',
		elements: [
			{
				type: 'button',
				text: { type: 'plain_text', text: '🔍 Detayı gör', emoji: true },
				url: `${adminUrl}?id=${encodeURIComponent(event.id)}`,
				style: 'primary'
			},
			{
				type: 'button',
				text: { type: 'plain_text', text: '🐙 GH Issue aç', emoji: true },
				action_id: 'create_gh_issue',
				value: event.id
			}
		]
	});

	// Footer
	blocks.push({
		type: 'context',
		elements: [
			{
				type: 'mrkdwn',
				text: `*${appName}* · fingerprint \`${event.fingerprint.slice(0, 16)}\` · id \`${event.id.slice(0, 8)}\``
			}
		]
	});

	const text = `${sev.emoji} ${event.error_name ?? 'Error'} on ${appName}/${env_.label}: ${truncate(event.message, 100)}`;

	return {
		text,
		blocks: [],
		attachments: [{ color: sev.color, blocks }]
	};
}

// ─────────────────────────────────────────────────────────────────
// Spike alert — aynı bug X kez tekrar etti (5 / 25 / 100 threshold)
// ─────────────────────────────────────────────────────────────────

const SPIKE_EMOJI_BY_THRESHOLD: Record<number, string> = {
	5: '⚠️',
	25: '🔥',
	100: '🚨'
};

export function formatSpikeForSlack(
	event: SlackErrorEvent & { occurrence_count: number; affected_users: number },
	threshold: number,
	opts: { appUrl?: string; appName?: string } = {}
): SlackFormatted {
	const sev = SEVERITY_META[event.severity] ?? SEVERITY_META.error;
	const env_ = ENVIRONMENT_META[event.environment] ?? { emoji: '⚪', label: event.environment };
	const appName = opts.appName ?? DEFAULT_APP_NAME;
	const appUrl = opts.appUrl ?? '';
	const adminUrl = appUrl ? `${appUrl}/admin/errors` : '/admin/errors';
	const spikeIcon = SPIKE_EMOJI_BY_THRESHOLD[threshold] ?? '🔥';

	// Spike rengi her zaman daha agresif: 5 sarı, 25 kırmızı, 100 koyu kırmızı
	const spikeColor = threshold >= 100 ? '#7c2d12' : threshold >= 25 ? '#dc2626' : '#d97706';

	const firstSeenAgo = event.first_seen_at ? humanRelative(new Date(event.first_seen_at)) : '?';

	const blocks: SlackBlock[] = [
		{
			type: 'header',
			text: {
				type: 'plain_text',
				text: `${spikeIcon} SPIKE: ${threshold}× görüldü · ${env_.label}`,
				emoji: true
			}
		},
		{
			type: 'section',
			text: {
				type: 'mrkdwn',
				text: `${sev.emoji} *${event.error_name ?? 'Error'}*\n${escapeMd(truncate(event.message, 300))}`
			}
		},
		// Spike-specific metrics
		{
			type: 'section',
			fields: [
				{ type: 'mrkdwn', text: `*🔢 Toplam*\n${event.occurrence_count.toLocaleString('en-US')}` },
				{ type: 'mrkdwn', text: `*👁 Etkilenen kullanıcı*\n${event.affected_users}` },
				{ type: 'mrkdwn', text: `*🕐 İlk görülme*\n${firstSeenAgo}` },
				{ type: 'mrkdwn', text: `*📍 Route*\n\`${event.route_id ?? '—'}\`` }
			]
		},
		{
			type: 'actions',
			elements: [
				{
					type: 'button',
					text: { type: 'plain_text', text: '🔍 Detayı gör', emoji: true },
					url: `${adminUrl}?id=${encodeURIComponent(event.id)}`,
					style: 'danger'
				}
			]
		},
		{
			type: 'context',
			elements: [
				{
					type: 'mrkdwn',
					text: `*${appName}* · fingerprint \`${event.fingerprint.slice(0, 16)}\` · spike threshold ${threshold}`
				}
			]
		}
	];

	const text = `${spikeIcon} SPIKE ${threshold}× — ${event.error_name ?? 'Error'} on ${appName}/${env_.label}`;

	return {
		text,
		blocks: [],
		attachments: [{ color: spikeColor, blocks }]
	};
}

// ─────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────

function buildContextLine(event: SlackErrorEvent, appName: string): string {
	const parts: string[] = [];
	const userLabel = buildUserLabel(event);
	if (userLabel) parts.push(`👤 ${userLabel}`);
	const browser = [event.browser, event.os].filter(Boolean).join(' / ');
	if (browser) parts.push(`🌐 ${browser}`);
	if (event.route_id) parts.push(`📍 \`${event.route_id}\``);
	if (event.release) parts.push(`🏷 \`${event.release.slice(0, 7)}\``);
	parts.push(`📦 *${appName}*`);
	return parts.join(' · ');
}

// User label — isim + email + (uuid kısa) öncelik sırasıyla
function buildUserLabel(event: SlackErrorEvent): string | null {
	const name = event.user_name;
	const email = event.user_email;
	const id = event.user_id;
	if (name && email) return `${name} (${email})`;
	if (name) return name;
	if (email) return email;
	if (id) return `\`${id.slice(0, 8)}\``;
	return null;
}

// Runtime extras (network, session age, tab, memory) — varsa ayrı context satırı.
function buildRuntimeLine(event: SlackErrorEvent): string | null {
	const extras = event.extras ?? {};
	const parts: string[] = [];
	if (extras.network) parts.push(`📶 ${extras.network}`);
	if (typeof extras.session_age_min === 'number') {
		const min = extras.session_age_min as number;
		parts.push(`⏳ ${min < 1 ? '<1' : min}dk session`);
	}
	if (extras.tab_visible === false) parts.push(`👁‍🗨 _arka plan_`);
	if (typeof extras.memory_mb === 'number') parts.push(`💾 ${extras.memory_mb}MB heap`);
	if (parts.length === 0) return null;
	return parts.join(' · ');
}

// Request/response body — varsa "🔌 Request" bloğu.
function buildRequestBlock(event: SlackErrorEvent): SlackBlock | null {
	const req = event.request;
	if (!req || Object.keys(req).length === 0) return null;
	const method = req.method ?? '?';
	const url = req.url ?? '';
	const status = req.status ? `→ ${req.status}` : '';
	const reqBody = req.request_body ? truncate(String(req.request_body), 400) : null;
	const resBody = req.response_body ? truncate(String(req.response_body), 400) : null;
	let text = `*🔌 Request*\n\`${method} ${url} ${status}\``;
	if (reqBody) text += `\n_Request body:_\n\`\`\`\n${reqBody}\n\`\`\``;
	if (resBody) text += `\n_Response body:_\n\`\`\`\n${resBody}\n\`\`\``;
	return {
		type: 'section',
		text: { type: 'mrkdwn', text: truncate(text, 1500) }
	};
}

// Stack with GitHub source links — sadece release SHA + GITHUB_REPO varsa.
function formatStackWithLinks(
	frames: Array<{ file?: string; line?: number; function?: string }>,
	release: string,
	blobBase: string
): string {
	return frames
		.map((f) => {
			const fileShort = shortFile(f.file);
			const repoPath = extractRepoPath(f.file);
			const line = f.line ?? 1;
			const fn = f.function ?? '(anonymous)';
			if (repoPath) {
				const url = `${blobBase}/${release}/${repoPath}#L${line}`;
				return `• <${url}|\`${fileShort}:${line}\`> → ${fn}`;
			}
			return `• \`${fileShort}:${line}\` → ${fn}`;
		})
		.join('\n');
}

// URL'den repo-relative path çıkar. `/src/` varsa oradan al, yoksa null.
function extractRepoPath(file?: string): string | null {
	if (!file) return null;
	const m = file.match(/\/(src\/.+?\.(svelte|ts|js))(?:\?|$|:)/);
	return m ? m[1] : null;
}

function formatStack(frames: Array<{ file?: string; line?: number; function?: string }>): string {
	const maxFile = Math.max(...frames.map((f) => shortFile(f.file).length), 10);
	return frames
		.map((f) => {
			const file = shortFile(f.file).padEnd(Math.min(maxFile, 40));
			const line = String(f.line ?? '?').padStart(4);
			const fn = f.function ?? '(anonymous)';
			return `${file}:${line}  →  ${fn}`;
		})
		.join('\n');
}

function formatBreadcrumbs(
	crumbs: Array<{ category: string; message: string; timestamp?: number }>
): string {
	const now = Date.now();
	return crumbs
		.map((b) => {
			const cat = b.category.toUpperCase().padEnd(9);
			const ago = b.timestamp ? humanRelativeShort(now - b.timestamp) : '   -';
			const msg = truncate(b.message, 70);
			return `${ago}  ${cat} ${msg}`;
		})
		.join('\n');
}

function shortFile(file?: string): string {
	if (!file) return '?';
	try {
		const u = new URL(file);
		const parts = u.pathname.split('/').filter(Boolean);
		return parts.slice(-2).join('/');
	} catch {
		const parts = file.split('/').filter(Boolean);
		return parts.slice(-2).join('/');
	}
}

function truncate(s: string, max: number): string {
	if (!s) return '';
	return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

// Slack mrkdwn'da `*`, `_`, `~` özel karakterler. Mesajın içindekileri escape et.
function escapeMd(s: string): string {
	return s.replace(/([*_~`])/g, '\\$1');
}

// "2dk önce", "3sa önce", "5g önce"
function humanRelative(date: Date): string {
	const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
	if (diffSec < 60) return `${diffSec}sn önce`;
	if (diffSec < 3600) return `${Math.floor(diffSec / 60)}dk önce`;
	if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}sa önce`;
	return `${Math.floor(diffSec / 86400)}g önce`;
}

// Breadcrumb için kısa format: "  2dk", "5sn", "1sa"
function humanRelativeShort(diffMs: number): string {
	const sec = Math.floor(diffMs / 1000);
	if (sec < 60) return `${String(sec).padStart(4)}sn`;
	if (sec < 3600) return `${String(Math.floor(sec / 60)).padStart(4)}dk`;
	if (sec < 86400) return `${String(Math.floor(sec / 3600)).padStart(4)}sa`;
	return `${String(Math.floor(sec / 86400)).padStart(4)}g`;
}
