# Vitest — Marketing OS Test Skill

> Bu skill Marketing OS'ta unit ve integration testleri yazarken **her ajan tarafından okunup uygulanır**. Pattern, dosya yapısı, MSW kullanımı, coverage hedefleri burada.
>
> İlk setup: Sprint 4 (TT #185), commit `7ae6...` (vitest.config.ts + msw-server + setup).

---

## 1. Hızlı başlangıç (zaten kuruldu)

```bash
npm run test           # tek seferlik (CI mode)
npm run test:watch     # değişiklikle tekrar çalış
npm run test:coverage  # text + json summary
```

Kök config: `vitest.config.ts`  
Setup: `src/test-utils/setup.ts` (MSW lifecycle)  
MSW server: `src/test-utils/msw-server.ts`

---

## 2. Dosya yapısı (önemli)

Test'ler **kodun yanında** durur — kolay bulma + import çoğunluğu rölatif olur.

```
src/
├── lib/
│   ├── ad-platforms/
│   │   ├── creative-limits.ts
│   │   └── __tests__/
│   │       └── creative-limits.test.ts
│   └── server/ad-platforms/tiktok/
│       ├── TikTokAdapter.ts
│       └── __tests__/
│           └── TikTokAdapter.test.ts
└── test-utils/
    ├── msw-server.ts
    └── setup.ts
```

**Kural:** `__tests__/X.test.ts` — vitest include pattern `src/**/*.test.ts` ile yakalar.  
Component testleri için per-file `// @vitest-environment jsdom` ekle (default Node).

---

## 3. Test pattern (TT Adapter referansı)

### 3.1 — Basit unit (no I/O)

```ts
import { describe, expect, it } from 'vitest';
import { validateCreativeSize } from '../creative-limits';

describe('creative-limits · validateCreativeSize', () => {
	it('oversize — TikTok 30MB image limit aşımı', () => {
		const result = validateCreativeSize('tiktok', {
			uid: 'c1',
			file_name: 'big.jpg',
			media_type: 'image',
			file_size_bytes: 40 * 1024 * 1024
		});
		expect(result.status).toBe('oversize');
	});
});
```

### 3.2 — MSW happy path (HTTP intercept)

```ts
import { describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { mswServer } from '../../../../../test-utils/msw-server';
import { TikTokAdapter } from '../TikTokAdapter';

const BASE_URL = 'https://business-api.tiktok.com/open_api/v1.3';
const adapter = new TikTokAdapter();

describe('TikTokAdapter · listPixels', () => {
	it('happy path — pixel listesi döner', async () => {
		mswServer.use(
			http.get(`${BASE_URL}/pixel/list/`, () =>
				HttpResponse.json({
					code: 0,
					message: 'OK',
					request_id: 'req_1',
					data: { pixels: [{ pixel_id: 'C1', pixel_name: 'Test' }] }
				})
			)
		);

		const pixels = await adapter.listPixels({ token: 't', advertiser_id: '123' });
		expect(pixels).toHaveLength(1);
	});
});
```

### 3.3 — MSW error path (TikTok error code)

```ts
it('error — 40911 duplicated → TikTokApiError throw', async () => {
	mswServer.use(
		http.post(`${BASE_URL}/file/video/ad/upload/`, () =>
			HttpResponse.json({
				code: 40911,
				message: 'Duplicated material name',
				request_id: 'req_x',
				data: null
			})
		)
	);

	await expect(adapter.uploadVideoByFile({ ...args })).rejects.toThrow(TikTokApiError);
});
```

### 3.4 — Async polling test (timeout)

```ts
it('timeout — PROCESSING devam → Error', async () => {
	mswServer.use(
		http.get(`${BASE_URL}/file/video/ad/info/`, () =>
			HttpResponse.json({
				code: 0,
				request_id: 'r',
				data: { list: [{ video_id: 'V', material_status: 'PROCESSING' }] }
			})
		)
	);

	await expect(
		adapter.waitForVideoReady({
			token: 't',
			advertiser_id: 'a',
			video_id: 'V',
			timeout_ms: 300, // unit test'te kısa tut
			poll_interval_ms: 100
		})
	).rejects.toThrow(/timeout/i);
});
```

---

## 4. MSW — Mock Service Worker patterns

`src/test-utils/msw-server.ts` Node-side server, `setup.ts` lifecycle:

- `beforeAll`: `mswServer.listen({ onUnhandledRequest: 'error' })` — kaçak fetch'i yakala
- `afterEach`: `resetHandlers()` — test isolation
- `afterAll`: `close()`

Per-test handler ekleme:

```ts
mswServer.use(
	http.get(URL, () => HttpResponse.json({ ... }))
);
```

### 4.1 — Request inspection

```ts
http.get(URL, ({ request }) => {
	const url = new URL(request.url);
	expect(url.searchParams.get('identity_type')).toBe('BC_AUTH_TT');
	return HttpResponse.json({ ... });
})
```

### 4.2 — Conditional response (poll counter)

```ts
let callCount = 0;
mswServer.use(
	http.get(URL, () => {
		callCount++;
		const status = callCount < 3 ? 'PROCESSING' : 'OK';
		return HttpResponse.json({ data: { list: [{ material_status: status }] } });
	})
);
```

### 4.3 — Network error

```ts
mswServer.use(
	http.get(URL, () => HttpResponse.error()) // fetch network error simülasyonu
);
```

---

## 5. Test isolation (kritik kural)

- **Her test kendi handler'ını ekler** (`mswServer.use(...)`). Default handler **yoktur** — bilinmeyen URL'e fetch atılırsa test patlar (`onUnhandledRequest: 'error'`).
- `afterEach` reset'i sayesinde test sırası önemsiz.
- Globals devre dışı (`globals: false`) — `describe`, `it`, `expect` import edilir → IDE/TS açıkça görür, kapsam belli.

---

## 6. Coverage hedefleri + politika

`vitest.config.ts` v8 provider, `include` whitelist:

```
src/lib/server/ad-platforms/tiktok/**/*.ts
src/lib/ad-platforms/**/*.ts
```

Yeni domain test'i eklerken `include`'a path ekle.

| Tür                      | Hedef coverage           |
| ------------------------ | ------------------------ |
| Saf util (no I/O)        | %95+                     |
| Adapter (network)        | **%80+**                 |
| Workflow / orchestration | %60+ (E2E daha kıymetli) |
| Component (Svelte)       | %50+ (smoke + snapshot)  |

`npm run test:coverage` text + JSON summary üretir. CI'da threshold zorlamak ileride (`coverage.thresholds.lines: 80`).

---

## 7. Yaygın tuzaklar

### 7.1 — `TikTokApiError` field isimleri

TikTokApiError class'ında `durationMs` (camelCase) — `duration_ms` değil. Test'lerde:

```ts
expect(err.durationMs).toBeGreaterThanOrEqual(0); // ✓
expect(err.duration_ms).toBeGreaterThanOrEqual(0); // ✗ undefined
```

### 7.2 — Error mesajı parse'lama

`TikTokApiError.message` formatı: `[tiktok ${code}] ${endpoint}: ${message}`.  
Test'te kısmen kontrol et:

```ts
expect(result.error).toContain('40100');
expect(result.error).toContain('Invalid access_token');
```

Tam string match kırılgan — TT mesajları değişebilir.

### 7.3 — Polling test'lerinde timeout küçük tut

Production'da `timeout_ms: 60_000` (1 dk). Test'te `300ms` yeterli (CI'ı hızlandır).

### 7.4 — `globals: false` ise lifecycle import et

```ts
import { afterEach, beforeAll } from 'vitest';
```

Yoksa "afterEach is not defined" alırsın.

### 7.5 — sveltekit() plugin Node test'lerinde sorun

sveltekit plugin $env resolver'ı server-side fetch'leri etkiliyor. **Node-only test'ler için config'e ekleme**. Svelte component test'leri için ayrı config: `vitest.svelte.config.ts` (gelecek iş).

### 7.6 — Coverage `include` whitelist olmalı

`include` boşsa tüm `src/**` taranır → büyük + yavaş + yanıltıcı. Sadece test edilen domain'leri ekle.

---

## 8. Yeni test eklerken checklist

- [ ] Test dosyası `__tests__/X.test.ts` altında (kodun yanında)
- [ ] `describe('Module · Method', ...)` — okunabilir hiyerarşi
- [ ] `it('happy path — ...', ...)` ve `it('error — code XXX → ...', ...)`
- [ ] MSW handler her test'in en başında (`mswServer.use(...)`)
- [ ] Request inspect (params, body) gerekiyorsa ekle
- [ ] Error path testleri (en az 1 negative case)
- [ ] `npm run test` — geçer
- [ ] Coverage domain `vitest.config.ts` include'a ekli
- [ ] `npm run test:coverage` — domain coverage hedef üstünde

---

## 9. Kapsam dışı (gelecek skill ekleri)

- **Component (Svelte) test'leri**: jsdom + @testing-library/svelte (ayrı vitest config)
- **E2E test'leri**: Playwright (skill: `chrome-devtools-mcp` mevcut)
- **Integration test'leri (real Supabase dev DB)**: Vitest + test DB seed/cleanup
- **Snapshot test'leri**: `expect(...).toMatchInlineSnapshot()` — UI surface'ları için

---

## 10. Referanslar

- `vitest.config.ts` (kök)
- `src/test-utils/setup.ts`, `src/test-utils/msw-server.ts`
- `src/lib/server/ad-platforms/tiktok/__tests__/TikTokAdapter.test.ts` — adapter pattern reference
- `src/lib/ad-platforms/__tests__/creative-limits.test.ts` — pure unit reference
- [Vitest docs](https://vitest.dev/) · [MSW docs](https://mswjs.io/)
