import { describe, expect, it } from 'vitest';
import {
	relativeTime,
	truncate,
	githubBlobUrl,
	severityMeta,
	sourceMeta,
	envMeta
} from '../format';

const NOW = new Date('2026-06-01T12:00:00.000Z');

describe('error-logs/format · relativeTime', () => {
	it('null/invalid → tire', () => {
		expect(relativeTime(null, NOW)).toBe('—');
		expect(relativeTime('not-a-date', NOW)).toBe('—');
	});
	it('< 30sn → az önce', () => {
		expect(relativeTime('2026-06-01T11:59:50.000Z', NOW)).toBe('az önce');
	});
	it('dakika', () => {
		expect(relativeTime('2026-06-01T11:45:00.000Z', NOW)).toBe('15dk önce');
	});
	it('saat', () => {
		expect(relativeTime('2026-06-01T09:00:00.000Z', NOW)).toBe('3sa önce');
	});
	it('gün', () => {
		expect(relativeTime('2026-05-30T12:00:00.000Z', NOW)).toBe('2g önce');
	});
	it('hafta', () => {
		expect(relativeTime('2026-05-18T12:00:00.000Z', NOW)).toBe('2hf önce');
	});
	it('ay', () => {
		expect(relativeTime('2026-04-01T12:00:00.000Z', NOW)).toBe('2ay önce');
	});
	it('gelecek tarih (clock skew) → az önce', () => {
		expect(relativeTime('2026-06-01T12:00:05.000Z', NOW)).toBe('az önce');
	});
});

describe('error-logs/format · truncate', () => {
	it('kısa metin değişmez', () => {
		expect(truncate('hello', 80)).toBe('hello');
	});
	it('uzun metin … ile kesilir', () => {
		expect(truncate('abcdef', 4)).toBe('abc…');
	});
	it('null → boş', () => {
		expect(truncate(null)).toBe('');
	});
});

describe('error-logs/format · githubBlobUrl', () => {
	it('src path + line + release SHA', () => {
		expect(githubBlobUrl('/var/task/src/routes/api/x/+server.ts', 42, 'a1b2c3d')).toBe(
			'https://github.com/OuroAutomation/marketing-os/blob/a1b2c3d/src/routes/api/x/+server.ts#L42'
		);
	});
	it('release yoksa main fallback', () => {
		expect(githubBlobUrl('src/lib/foo.ts', 10, null)).toBe(
			'https://github.com/OuroAutomation/marketing-os/blob/main/src/lib/foo.ts#L10'
		);
	});
	it('node_modules / repo-dışı → null', () => {
		expect(githubBlobUrl('/node_modules/svelte/index.js', 5, 'main')).toBeNull();
		expect(githubBlobUrl('', 1)).toBeNull();
	});
});

describe('error-logs/format · meta lookups', () => {
	it('severity bilinen + fallback', () => {
		expect(severityMeta('fatal').label).toBe('FATAL');
		expect(severityMeta('garbage').label).toBe('ERROR'); // fallback
	});
	it('source bilinen + fallback', () => {
		expect(sourceMeta('workflow').label).toBe('Workflow');
		expect(sourceMeta('xyz').label).toBe('xyz');
	});
	it('env bilinen + fallback', () => {
		expect(envMeta('production').label).toBe('prod');
		expect(envMeta('weird').label).toBe('weird');
	});
});
