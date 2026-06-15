---
name: sveltekit-perf-patterns
description: Marketing OS'ta SvelteKit 5 + Svelte 5 runes için performans pattern'leri. Yeni sayfa/route açarken, load function yazarken, ağır component render ederken, data fetch akışını tasarlarken MUTLAKA kullan. Load paralelleştirme, await parent tuzağı, streaming SSR, preload directive'leri, $state.raw, $derived optimization, adapter-vercel config, vite chunk splitting, cache headers. Speed branch'inde öğrenilen 12 commit'lik kazancın özeti.
---

# SvelteKit Performance Patterns — Marketing OS

## Neden var

Bu projeye uygulanmış pattern'lerin toplu belgesidir. Yeni bir sayfa/route eklerken bu skill'i oku — aynı optimizasyon kararlarını tekrar almak zorunda kalmazsın.

## 1. Load Function Paralelleştirme

**Yanlış (sequential):**

```ts
export const load = async ({ locals }) => {
	const runs = await locals.supabase.from('runs').select();
	const products = await locals.supabase.from('products').select();
	const pipelines = await locals.supabase.from('pipelines').select();
	// ~300ms — queries are independent but wait for each other
};
```

**Doğru:**

```ts
export const load = async ({ locals }) => {
	const [runsRes, productsRes, pipelinesRes] = await Promise.all([
		locals.supabase.from('runs').select(),
		locals.supabase.from('products').select(),
		locals.supabase.from('pipelines').select()
	]);
	// ~100ms — slowest query sets the total
};
```

**Exception — bağımlı sorgular:** `user_roles` listesini almak için önce `runs.user_id`'lere ihtiyaç var. İkisini birbirine serial bırak, ama bu zinciri **diğer bağımsız sorgularla paralel** tut.

## 2. `await parent()` Tuzağı

`+layout.server.ts`'te yapılan bir `await parent()` child load'u tamamen bloklar. Projemizde `hooks.server.ts` zaten `locals.role` ve `locals.features` ayarlıyor — **onları doğrudan oku, parent bekleme.**

**Yanlış:**

```ts
export const load = async ({ parent }) => {
	const { features } = await parent();
	requireFeature(features, 'X');
};
```

**Doğru:**

```ts
export const load = async ({ locals }) => {
	requireFeature(locals.features, 'X');
};
```

## 3. Streaming SSR

Hızlı data hemen paint, yavaş data sonra stream. **Client'ta `{#await}` bloğu** ile karşıla.

Detaylar: `loading-ux-patterns` skill → bölüm C.

## 4. Preload Directive'leri

`src/app.html`'de:

```html
<body data-sveltekit-preload-data="hover" data-sveltekit-preload-code="viewport"></body>
```

- `preload-code="viewport"`: link viewport'ta görünür olunca JS chunk fetch edilir (tıklamadan önce parse'lı)
- `preload-data="hover"`: hover anında data çağrılır (tıklamadan önce cache'li)

Per-link override: `data-sveltekit-preload-data="off"` link üzerine koy (heavy route için).

## 5. `$state.raw` — Büyük Immutable Payload

`$state` her property için Proxy kurar. Büyük array'ler (run list, artifact list, creative grid) için reassign ettiğin ama mutate etmediğin state'lerde **`$state.raw` kullan.**

**Yanlış:**

```ts
let creatives = $state([...data.creatives]); // 100+ item Proxy
```

**Doğru:**

```ts
let creatives = $state.raw([...data.creatives]);
// reassignment reactive: creatives = [...creatives, ...new];
// in-place mutation NOT reactive: creatives.push(x); ❌
```

## 6. `$derived.by` vs `$derived`

- Tek expression → `$derived(expr)` — memoize edilir
- Birden fazla statement (if/branch, loop) → `$derived.by(() => {...})`

**Yanlış:**

```ts
const sections = $derived(() => { ... });  // lazy function, Svelte uyarır
```

**Doğru:**

```ts
const sections = $derived.by(() => { ... });
```

## 7. `adapter-vercel` Config

`svelte.config.js`:

```js
adapter({
	runtime: 'nodejs22.x',
	precompress: true // Brotli + gzip at build time
});
```

Not: `external` opsiyonu `adapter-node`'a özgü, `adapter-vercel`'de yok. Ekleme — TypeError.

Per-route override:

```ts
// +page.server.ts
export const config = { isr: { expiration: 60 } }; // 60s ISR
```

## 8. Vite `manualChunks`

`vite.config.ts`:

```ts
build: {
  rollupOptions: {
    output: {
      manualChunks: {
        lucide: ['lucide-svelte'],
        supabase: ['@supabase/ssr', '@supabase/supabase-js'],
        'ai-sdk': ['ai', '@openrouter/ai-sdk-provider']
      }
    }
  }
}
```

Vendor bundle deploy'lar arasında değişmiyorsa browser cache hit kalır.

## 9. Cache Headers

`vercel.json`:

```json
{
	"source": "/_app/immutable/(.*)",
	"headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }]
}
```

SvelteKit `_app/immutable/*`'ı content-hash ile üretir → sonsuz cache güvenli.

## 10. `.select('*')` Yasağı

PostgREST query'lerde list endpoint'lerde **spesifik kolon yaz**. Bir tablonun fat JSONB kolonu varsa (system_prompt, sub_agents, metadata, content) payload şişer.

**Detail endpoint'leri exception** — editor için tam payload gerek.

## 11. Recursive CTE (RPC Function)

Parent-chain walk gibi iterative server loop → tek SQL function.

**Yanlış (7 round-trip):**

```ts
let walk = [anchor];
for (let i = 0; i < 7; i++) {
	const { data: parent } = await supabase.from('X').select().eq('id', walk[last].parent_id);
	if (!parent) break;
	walk.push(parent);
}
```

**Doğru (1 round-trip):**

```sql
create function public.X_chain(anchor_id uuid) returns setof X ...
  with recursive chain as (
    select * from X where id = anchor_id
    union all
    select X.* from X join chain c on X.id = c.parent_id
  ) select * from chain;
```

```ts
const { data: walk } = await supabase.rpc('X_chain', { anchor_id });
```

## 12. Font Loading

- Inter **variable** font (1 dosya, tüm weight): `family=Inter:wght@100..900`
- Static weight'ler (7 dosya ~700KB) yerine variable (~50KB)
- `display=swap` zorunlu (FOIT yok)

## 13. Image Lazy Loading

`<img loading="lazy" decoding="async" />` native, 2025'te evrensel. IntersectionObserver manuel kurmaya gerek yok. `fetchpriority="high"` above-the-fold için.

## 14. Content-visibility

100+ card içeren grid'lerde:

```css
.card {
	content-visibility: auto;
	contain-intrinsic-size: auto 420px;
}
```

Viewport dışında layout + paint skip. Sadece Chromium/Firefox/Safari 2024+ destekli.

## 15. RLS Init-Plan Trick (DB tarafı)

Ayrıntı: `supabase-postgres-best-practices` skill. Kısaca: policy'lerde `auth.uid()` → `(select auth.uid())`, `is_admin()` → `(select is_admin())` wrap et. ~100x speedup büyük tablolarda.

## 16. Composite Covering Index

Her list query için `(filter_col, sort_col DESC) INCLUDE (projected_cols)`:

```sql
create index X on cp_runs (user_id, created_at desc)
  include (pipeline_id, product_id, status);
```

Index-only scan, heap fetch yok, sort node yok.

---

## Hata Paternleri — Yapma

- ❌ `await parent()` her route'ta (loading bloklar)
- ❌ `.select('*')` list endpoint'te
- ❌ Font 7 weight yüklemek (variable font kullan)
- ❌ `manualChunks` yok (vendor deploy'da invalidate olur)
- ❌ `cache-control` immutable header yok (her deploy asset yeniden)
- ❌ `adapter-vercel`'e `external` opsiyonu ekle (TypeError)
- ❌ `$state` büyük array için (Proxy overhead)
- ❌ Parent-chain walk client-side loop (CTE kullan)

## Doğrulama Sırası

Değişiklik sonrası:

1. `npx svelte-check --tsconfig ./tsconfig.json` — 0 error
2. Preview deploy'da Chrome DevTools Performance panel — LCP/INP/CLS ölç
3. Supabase dashboard → Reports → Query Performance — top-N query değişti mi

Detay: `performance-measurement` skill.
