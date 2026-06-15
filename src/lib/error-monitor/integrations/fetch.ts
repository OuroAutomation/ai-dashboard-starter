// fetch wrap — her HTTP isteğini breadcrumb olarak kayde eder. 5xx ya da
// network drop ise otomatik captureException atar (kullanıcı hata aldı,
// UI'da görmese bile biz görelim).
//
// Önemli: kendi log endpoint'imizi (/api/errors/log) SARMA — sonsuz
// döngüye girer (capture fail → tekrar capture).

import { addBreadcrumb, captureException, captureMessage } from '../hub';

let installed = false;
const SKIP_PATTERNS = [
	/\/api\/errors\/log/, // kendi endpoint'imiz
	/_vercel\/insights/, // vercel telemetry
	/_vercel\/analytics/,
	/\/_app\/version\.json/ // sveltekit version polling
];

export function installFetchIntegration(): void {
	if (installed || typeof window === 'undefined' || !window.fetch) return;
	installed = true;

	// Native fetch'i sakla. Vercel Speed Insights script bizden SONRA load
	// olursa kendi wrap'ini koyar; biz origFetch ile gerçek native'i çağırırız
	// (Vercel'in wrap'i de bizim wrap'imizin üstüne kurulursa zincirleme
	// kendi fetch'lerini de görürüz).
	const origFetch = window.fetch.bind(window);

	window.fetch = async function (input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
		const url = extractUrl(input);
		const method = (init?.method ?? 'GET').toUpperCase();
		const start = performance.now();

		// Skip listede ise hiç dokunma — direct passthrough
		if (SKIP_PATTERNS.some((re) => re.test(url))) {
			return origFetch(input, init);
		}

		// Request body capture — POST/PATCH/PUT için, max 2KB
		let requestBodyPreview: string | undefined;
		if (init?.body && (method === 'POST' || method === 'PATCH' || method === 'PUT')) {
			requestBodyPreview = previewBody(init.body);
		}

		try {
			const res = await origFetch(input, init);
			const duration = Math.round(performance.now() - start);

			addBreadcrumb({
				category: 'fetch',
				message: `${method} ${shortUrl(url)} → ${res.status}`,
				severity: res.status >= 500 ? 'error' : res.status >= 400 ? 'warning' : 'info',
				data: { method, url, status: res.status, duration_ms: duration }
			});

			// 4xx/5xx → response body'sini de yakala (server validation
			// mesajları "field X required" gibi debug için altın)
			if (res.status >= 400) {
				const cloned = res.clone();
				let responseBodyPreview: string | undefined;
				try {
					responseBodyPreview = (await cloned.text()).slice(0, 2000);
				} catch {
					// stream consumed veya başka hata
				}

				// Severity mapping:
				//   5xx → error (server fail, Slack'e gider)
				//   403 → error (yetkisiz erişim — kod hatası ya breach attempt)
				//   429 → error (rate limit aşımı — scrape/abuse signal)
				//   400/401/404/diğer 4xx → warning (genelde normal: validation,
				//     session expire, dead link — DB'de birikir, Slack'i kirletmez)
				let captureSeverity: 'error' | 'warning' | null = null;
				if (res.status >= 500) captureSeverity = 'error';
				else if (res.status === 403) captureSeverity = 'error';
				else if (res.status === 429) captureSeverity = 'error';
				else if (res.status >= 400) captureSeverity = 'warning';

				if (captureSeverity) {
					void captureMessage(`HTTP ${res.status} on ${method} ${shortUrl(url)}`, captureSeverity, {
						source: 'client',
						tags: { http_status: String(res.status), http_method: method },
						request: {
							method,
							url,
							status: res.status,
							duration_ms: duration,
							request_body: requestBodyPreview,
							response_body: responseBodyPreview
						}
					});
				}
			}
			return res;
		} catch (err) {
			const duration = Math.round(performance.now() - start);
			addBreadcrumb({
				category: 'fetch',
				message: `${method} ${shortUrl(url)} → network error`,
				severity: 'error',
				data: { method, url, duration_ms: duration, error: (err as Error).message }
			});
			// Network drop (DNS, timeout, offline) → capture
			void captureException(err, {
				source: 'client',
				tags: { http_method: method, network: 'drop' },
				request: { method, url, duration_ms: duration, request_body: requestBodyPreview }
			});
			throw err;
		}
	};
}

// Body preview — string/FormData/Blob/JSON tipini text'e indir, 2KB cap.
// PII scrub server-side endpoint'te yine yapılır, burada sadece sınır.
function previewBody(body: BodyInit | null): string | undefined {
	if (!body) return undefined;
	try {
		if (typeof body === 'string') return body.slice(0, 2000);
		if (body instanceof FormData) {
			const out: string[] = [];
			body.forEach((v, k) => {
				const val = v instanceof File ? `<File:${v.name}>` : String(v).slice(0, 100);
				out.push(`${k}=${val}`);
			});
			return out.join('&').slice(0, 2000);
		}
		if (body instanceof URLSearchParams) return body.toString().slice(0, 2000);
		if (body instanceof Blob) return `<Blob:${body.type}:${body.size}b>`;
		if (body instanceof ArrayBuffer) return `<ArrayBuffer:${body.byteLength}b>`;
		// ReadableStream — consume edemem, ignore
		return undefined;
	} catch {
		return undefined;
	}
}

function extractUrl(input: RequestInfo | URL): string {
	if (typeof input === 'string') return input;
	if (input instanceof URL) return input.toString();
	return input.url;
}

// Same-origin URL'lerini path'e indir (display + breadcrumb kısa).
function shortUrl(url: string): string {
	try {
		const u = new URL(
			url,
			typeof window !== 'undefined' ? window.location.origin : 'http://localhost'
		);
		if (typeof window !== 'undefined' && u.origin === window.location.origin) {
			return u.pathname + u.search;
		}
		return url;
	} catch {
		return url;
	}
}
