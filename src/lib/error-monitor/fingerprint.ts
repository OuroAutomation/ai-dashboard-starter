// Fingerprint hesaplama — aynı bug = aynı fingerprint. Sentry'nin
// default grouping algoritmasının light versiyonu:
//   sha256(error_name | first_in_app_frame.function | first_in_app_frame.file | route_id)
//
// Hangi parçalar:
//   - error_name (TypeError / NetworkError / ApiError) — hata tipi farklıysa
//     ayrı issue
//   - first in-app function — aynı function farklı kontekstte çağrıldıysa
//     yine aynı issue
//   - first in-app file — function isimsizse file bazlı grupla
//   - route_id veya url path — aynı kod farklı sayfalarda farklı UX, ayrı
//     issue daha okunaklı
//
// SubtleCrypto async — sync alternative için djb2 hash fallback (büyük
// init lifecycle'da, await problemli olabilir).

import type { ErrorEvent, StackFrame } from './types';

export async function computeFingerprint(
	event: Pick<ErrorEvent, 'error_name' | 'message' | 'stack' | 'route_id' | 'url'>
): Promise<string> {
	const firstInApp = event.stack?.find((f) => f.in_app) ?? event.stack?.[0];
	const parts = [
		event.error_name ?? 'Error',
		firstInApp?.function ?? '',
		stripQueryAndHash(firstInApp?.file ?? ''),
		event.route_id ?? stripQueryAndHash(event.url ?? ''),
		// Mesaj çok genel olunca (örn iki ayrı bug aynı `Cannot read property`)
		// ilk 60 char fingerprint'e dahil — fazla agresif gruplama önler.
		(event.message ?? '').slice(0, 60)
	];
	const key = parts.join('|');

	if (typeof crypto !== 'undefined' && crypto.subtle) {
		return await sha256(key);
	}
	return 'h_' + djb2(key);
}

/** Sync fallback — SSR / Worker bağlamlarında SubtleCrypto yokken. */
export function computeFingerprintSync(
	event: Pick<ErrorEvent, 'error_name' | 'message' | 'stack' | 'route_id' | 'url'>
): string {
	const firstInApp = event.stack?.find((f) => f.in_app) ?? event.stack?.[0];
	const parts = [
		event.error_name ?? 'Error',
		firstInApp?.function ?? '',
		stripQueryAndHash(firstInApp?.file ?? ''),
		event.route_id ?? stripQueryAndHash(event.url ?? ''),
		(event.message ?? '').slice(0, 60)
	];
	return 'h_' + djb2(parts.join('|'));
}

async function sha256(input: string): Promise<string> {
	const buf = new TextEncoder().encode(input);
	const hash = await crypto.subtle.digest('SHA-256', buf);
	return Array.from(new Uint8Array(hash))
		.map((b) => b.toString(16).padStart(2, '0'))
		.join('');
}

// djb2 — basit + hızlı string hash. Crypto sınıfında zayıf ama
// fingerprint'in tek görevi dedupe (security claim değil).
function djb2(s: string): string {
	let h = 5381;
	for (let i = 0; i < s.length; i++) {
		h = (h * 33) ^ s.charCodeAt(i);
	}
	// Unsigned 32-bit hex
	return (h >>> 0).toString(16).padStart(8, '0');
}

// Query string + hash gürültüyü temizler (örn ?from=2026-01-01 her gün
// değişir; fingerprint'i kararlı tutmak gerek).
function stripQueryAndHash(s: string): string {
	const q = s.indexOf('?');
	const h = s.indexOf('#');
	const end = Math.min(q >= 0 ? q : s.length, h >= 0 ? h : s.length);
	return s.slice(0, end);
}

/** Debug helper — gelistirme sirasinda fingerprint hangi parçalardan oluşuyor. */
export function explainFingerprint(
	event: Pick<ErrorEvent, 'error_name' | 'message' | 'stack' | 'route_id' | 'url'>
): { parts: string[]; firstInApp: StackFrame | undefined } {
	const firstInApp = event.stack?.find((f) => f.in_app) ?? event.stack?.[0];
	return {
		parts: [
			event.error_name ?? 'Error',
			firstInApp?.function ?? '(anon)',
			stripQueryAndHash(firstInApp?.file ?? '(no-file)'),
			event.route_id ?? stripQueryAndHash(event.url ?? '(no-route)'),
			(event.message ?? '').slice(0, 60)
		],
		firstInApp
	};
}
