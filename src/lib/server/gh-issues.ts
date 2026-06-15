// GitHub Issue helper — error_logs row'undan markdown render + REST API ile
// issue oluşturur, sonra error_logs.gh_issue_url + gh_issue_number'ı yazar.
//
// Env (opsiyonel — eksikse no-op + console.warn):
//   GITHUB_TOKEN — PAT, scope: repo
//   GITHUB_REPO  — "owner/repo"
//
// Endpoint: POST https://api.github.com/repos/{owner}/{repo}/issues
// Docs: https://docs.github.com/en/rest/issues/issues#create-an-issue

import { env } from '$env/dynamic/private';
import type { SupabaseClient } from '@supabase/supabase-js';

export type ErrorLogRow = {
	id: string;
	fingerprint: string;
	severity: string;
	error_name: string | null;
	message: string;
	source: string;
	url: string | null;
	route_id: string | null;
	browser: string | null;
	os: string | null;
	stack: Array<{ file?: string; line?: number; function?: string; in_app?: boolean }> | null;
	breadcrumbs: Array<{ category: string; message: string; timestamp?: number }> | null;
	request: Record<string, unknown> | null;
	extras: Record<string, unknown> | null;
	environment: string;
	release: string | null;
	occurrence_count: number;
	affected_users: number;
	first_seen_at: string;
	last_seen_at: string;
	user_name: string | null;
	gh_issue_url: string | null;
	gh_issue_number: number | null;
};

export type CreateIssueResult =
	| { ok: true; url: string; number: number; already?: boolean }
	| { ok: false; reason: string };

/** GITHUB_REPO ("owner/repo") env'inden issues API URL'i türet. */
function ghIssuesApi(): string | null {
	const repo = env.GITHUB_REPO;
	if (!repo || !repo.includes('/')) return null;
	return `https://api.github.com/repos/${repo}/issues`;
}

/**
 * error_logs row'undan GitHub issue oluştur. Env eksikse { ok:false } döner.
 */
export async function createGitHubIssue(
	row: ErrorLogRow,
	opts: { appUrl?: string } = {}
): Promise<CreateIssueResult> {
	const token = env.GITHUB_TOKEN;
	if (!token) {
		console.warn('[gh-issues] GITHUB_TOKEN missing — skipping issue create');
		return { ok: false, reason: 'no_token' };
	}
	const api = ghIssuesApi();
	if (!api) {
		console.warn('[gh-issues] GITHUB_REPO missing/invalid — skipping issue create');
		return { ok: false, reason: 'no_repo' };
	}

	const title = buildTitle(row);
	const body = buildBody(row, opts.appUrl ?? '');
	const labels = [
		'bug',
		'error-monitor',
		`severity:${row.severity}`,
		`env:${row.environment}`,
		'auto-generated'
	];

	try {
		const res = await fetch(api, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${token}`,
				Accept: 'application/vnd.github+json',
				'Content-Type': 'application/json',
				'X-GitHub-Api-Version': '2022-11-28'
			},
			body: JSON.stringify({ title, body, labels })
		});
		if (!res.ok) {
			const txt = await res.text().catch(() => '');
			console.warn('[gh-issues] http error:', res.status, txt.slice(0, 200));
			return { ok: false, reason: `http_${res.status}` };
		}
		const data = (await res.json()) as { html_url: string; number: number };
		return { ok: true, url: data.html_url, number: data.number };
	} catch (e) {
		console.warn('[gh-issues] threw:', (e as Error).message);
		return { ok: false, reason: 'network' };
	}
}

/**
 * Convenience: bir error_logs id'sinden idempotent issue aç + DB'ye yaz back.
 * Idempotent — zaten issue açılmışsa mevcut URL'i döner (yeniden açmaz).
 * supabase admin client (RLS bypass) bekler.
 */
export async function createGitHubIssueForError(
	supabase: SupabaseClient,
	errorId: string,
	opts: { appUrl?: string } = {}
): Promise<CreateIssueResult> {
	const { data: row, error: dbErr } = await supabase
		.from('error_logs')
		.select('*')
		.eq('id', errorId)
		.maybeSingle();

	if (dbErr || !row) return { ok: false, reason: 'not_found' };

	const r = row as ErrorLogRow;
	if (r.gh_issue_url && r.gh_issue_number) {
		return { ok: true, url: r.gh_issue_url, number: r.gh_issue_number, already: true };
	}

	const result = await createGitHubIssue(r, opts);
	if (!result.ok) return result;

	const { error: upErr } = await supabase
		.from('error_logs')
		.update({ gh_issue_url: result.url, gh_issue_number: result.number })
		.eq('id', errorId);

	if (upErr) console.warn('[gh-issues] DB write-back failed:', upErr.message);

	return result;
}

function buildTitle(row: ErrorLogRow): string {
	const name = row.error_name ?? 'Error';
	const msg = (row.message ?? '').slice(0, 100).replace(/\s+/g, ' ').trim();
	const route = row.route_id ? ` [${row.route_id}]` : '';
	return `[${row.environment}] ${name}: ${msg}${route}`.slice(0, 200);
}

function buildBody(row: ErrorLogRow, appUrl: string): string {
	const adminLink = appUrl ? `${appUrl}/admin/errors?id=${encodeURIComponent(row.id)}` : '';
	const inAppStack = (row.stack ?? []).filter((f) => f.in_app).slice(0, 8);
	const recentCrumbs = (row.breadcrumbs ?? []).slice(-8).reverse();

	const stackBlock =
		inAppStack.length > 0
			? '```\n' +
				inAppStack
					.map((f) => `${shortFile(f.file)}:${f.line ?? '?'}  →  ${f.function ?? '(anonymous)'}`)
					.join('\n') +
				'\n```'
			: '_no in-app frames_';

	const crumbsBlock =
		recentCrumbs.length > 0
			? '```\n' +
				recentCrumbs
					.map((b) => `${b.category.toUpperCase().padEnd(9)} ${b.message.slice(0, 100)}`)
					.join('\n') +
				'\n```'
			: '_none_';

	const requestBlock = row.request
		? '```json\n' + JSON.stringify(row.request, null, 2).slice(0, 1000) + '\n```'
		: '_none_';

	const extrasBlock =
		row.extras && Object.keys(row.extras).length > 0
			? '```json\n' + JSON.stringify(row.extras, null, 2).slice(0, 1000) + '\n```'
			: '_none_';

	return [
		`## ${severityEmoji(row.severity)} ${row.error_name ?? 'Error'}: ${row.message}`,
		'',
		'| Field | Value |',
		'|---|---|',
		`| Severity    | \`${row.severity}\` |`,
		`| Environment | \`${row.environment}\` |`,
		`| Source      | \`${row.source}\` |`,
		`| Affected    | ${row.affected_users} user · ${row.occurrence_count}× occurrence |`,
		`| First seen  | ${row.first_seen_at} |`,
		`| Last seen   | ${row.last_seen_at} |`,
		`| Route       | \`${row.route_id ?? '—'}\` |`,
		`| URL         | \`${row.url ?? '—'}\` |`,
		`| User        | ${row.user_name ?? '_anonymous_'} |`,
		`| Browser     | ${[row.browser, row.os].filter(Boolean).join(' / ') || '—'} |`,
		`| Release     | \`${row.release ?? '—'}\` |`,
		'',
		'### Stack (in-app)',
		stackBlock,
		'',
		'### Breadcrumbs (last 8)',
		crumbsBlock,
		'',
		'### Request',
		requestBlock,
		'',
		'### Extras',
		extrasBlock,
		'',
		'---',
		'',
		`- **error_logs.id:** \`${row.id}\``,
		`- **fingerprint:** \`${row.fingerprint}\``,
		adminLink ? `- **Admin viewer:** [${adminLink}](${adminLink})` : '',
		'',
		'_🤖 Auto-generated by internal error monitor_'
	]
		.filter(Boolean)
		.join('\n');
}

function severityEmoji(sev: string): string {
	return (
		({ fatal: '💀', error: '🔴', warning: '🟡', info: '🔵' } as Record<string, string>)[sev] ?? '🔴'
	);
}

function shortFile(file?: string): string {
	if (!file) return '?';
	try {
		const u = new URL(file);
		return u.pathname.split('/').filter(Boolean).slice(-2).join('/');
	} catch {
		return file.split('/').filter(Boolean).slice(-2).join('/');
	}
}
