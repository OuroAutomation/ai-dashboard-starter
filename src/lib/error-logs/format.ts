// /admin/errors UI — client-safe formatter + meta. Saf fonksiyonlar; vitest'te
// relativeTime kapsanır. Severity renkleri slack-error-format ile aynı paleti
// kullanır (tutarlı görsel dil), DAİSY token'larına gömülü kalmadan.

export type SeverityMeta = { emoji: string; color: string; label: string };

export const SEVERITY_META: Record<string, SeverityMeta> = {
	fatal: { emoji: '💀', color: '#7c2d12', label: 'FATAL' },
	error: { emoji: '🔴', color: '#dc2626', label: 'ERROR' },
	warning: { emoji: '🟡', color: '#d97706', label: 'WARNING' },
	info: { emoji: '🔵', color: '#2563eb', label: 'INFO' }
};

export function severityMeta(severity: string): SeverityMeta {
	return SEVERITY_META[severity] ?? SEVERITY_META.error;
}

export const SOURCE_META: Record<string, { label: string; tone: string }> = {
	client: { label: 'Client', tone: '#6dddff' },
	server: { label: 'Server', tone: '#8596ff' },
	unhandled: { label: 'Unhandled', tone: '#e08dff' },
	toast: { label: 'Toast', tone: '#f0a8d0' },
	manual: { label: 'Manual', tone: '#9aa6c8' },
	workflow: { label: 'Workflow', tone: '#ffb86c' }
};

export function sourceMeta(source: string): { label: string; tone: string } {
	return SOURCE_META[source] ?? { label: source, tone: '#9aa6c8' };
}

export const ENV_META: Record<string, { emoji: string; label: string }> = {
	production: { emoji: '🟢', label: 'prod' },
	preview: { emoji: '🟡', label: 'preview' },
	development: { emoji: '🔧', label: 'dev' }
};

export function envMeta(env: string): { emoji: string; label: string } {
	return ENV_META[env] ?? { emoji: '•', label: env };
}

/**
 * "2sa önce" tarzı kısa relative time (TR). `now` enjekte edilir → test
 * deterministik. Gelecek tarih için "az önce" döner (clock skew toleransı).
 */
export function relativeTime(iso: string | null | undefined, now: Date = new Date()): string {
	if (!iso) return '—';
	const t = new Date(iso).getTime();
	if (Number.isNaN(t)) return '—';
	const diffSec = Math.round((now.getTime() - t) / 1000);
	if (diffSec < 30) return 'az önce';
	if (diffSec < 60) return `${diffSec}sn önce`;
	const min = Math.floor(diffSec / 60);
	if (min < 60) return `${min}dk önce`;
	const hr = Math.floor(min / 60);
	if (hr < 24) return `${hr}sa önce`;
	const day = Math.floor(hr / 24);
	if (day < 7) return `${day}g önce`;
	const wk = Math.floor(day / 7);
	if (wk < 5) return `${wk}hf önce`;
	const mo = Math.floor(day / 30);
	if (mo < 12) return `${mo}ay önce`;
	return `${Math.floor(day / 365)}y önce`;
}

/** Uzun metni ortadan/sondan kısalt — tablo hücreleri için. */
export function truncate(text: string | null | undefined, max = 80): string {
	if (!text) return '';
	return text.length > max ? text.slice(0, max - 1) + '…' : text;
}

/** GitHub blob URL — stack frame'i release SHA'sındaki dosyaya linkler. */
export function githubBlobUrl(file: string, line?: number, release?: string | null): string | null {
	if (!file) return null;
	// Sadece repo-içi (src/...) path'leri linkle; node_modules / absolute değil.
	const m = file.match(/(src\/.+)$/);
	if (!m) return null;
	const ref = release && /^[0-9a-f]{7,40}$/i.test(release) ? release : 'main';
	const lineFrag = line ? `#L${line}` : '';
	return `https://github.com/OuroAutomation/marketing-os/blob/${ref}/${m[1]}${lineFrag}`;
}
