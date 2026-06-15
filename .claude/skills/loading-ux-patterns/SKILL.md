---
name: loading-ux-patterns
description: Marketing OS'ta loading, skeleton ve navigation feedback pattern'leri. Yeni sayfa açarken, yavaş bir fetch/load çağrısı eklerken, form submit state'i kurarken, "donmuş hissi" veren yerleri onarırken MUTLAKA kullan. Mevcut NavProgress + content dim mekanizmasını, streaming load + {#await} pattern'ini, skeleton + optimistic update örneklerini içerir. Unutulursa kullanıcı "tıklıyorum bir şey olmuyor" hissi yaşar — 1sn üstü her gecikme loading feedback'siz bir bugdır.
---

# Loading UX — Marketing OS

## Neden var

Yüksek algısal hız için tek kural: **click → 100ms içinde bir acknowledgement**. Gerçek fetch 1-2sn sürse bile kullanıcı "bir şey olduğunu" görmelidir. Loading state olmayan bir 1sn bile "donmuş" hissi verir.

## Mevcut Altyapı

### 1. NavProgress (`src/lib/components/NavProgress.svelte`)

Üstte ince progress bar. `$app/state`'den `navigating` store'unu okur, navigation başladığı an görünür, eser toward %90, gerçek nav lands edince biter.

Zaten `+layout.svelte` başında render ediliyor — **her yeni app sayfası otomatik alır.** Eklemeye gerek yok.

### 2. Content dim (`+layout.svelte`)

Navigation sırasında mevcut content 55% opacity + desaturate olur, pointer-events kapanır. Bu user'a "yeni sayfa geliyor, mevcut sayfa ile etkileşim sonlandı" mesajını verir. CSS-only, maliyet sıfır.

### 3. Hover + viewport preload (`src/app.html`)

```html
<body data-sveltekit-preload-data="hover" data-sveltekit-preload-code="viewport"></body>
```

- `preload-code="viewport"`: Sidebar link viewport'a girdiği anda o route'un JS chunk'ı fetch edilir.
- `preload-data="hover"`: User link üzerine gelince data fetch başlar.

Birleşik etki: click anında kod parse'lı + data cache'li, sadece render kalır.

## Ne zaman hangi pattern

### A) Yavaş load function — sayfa değişikliği

Mevcut altyapı yeterli. NavProgress + dim + preload çalışır. **Ek bir şey yapmana gerek yok.**

### B) Yavaş async — component içinde (buton click sonrası fetch)

Pattern: local `$state` + button disabled + spinner.

```svelte
<script lang="ts">
  let saving = $state(false);

  async function handleSave() {
    saving = true;
    try {
      await fetch('/api/X', { method: 'POST', body: ... });
    } finally {
      saving = false;
    }
  }
</script>

<button onclick={handleSave} disabled={saving} class="btn btn-primary">
	{#if saving}
		<span class="loading loading-xs loading-spinner"></span>
	{/if}
	Kaydet
</button>
```

DaisyUI'nin `loading loading-spinner` class'ı hazır. Yeni bir component yazma.

### C) Streaming SSR — parça parça data gösterimi

Büyük sayfada (örn. creative-production hub) hızlı data ilk paint'te, yavaş data sonradan.

**Server tarafı** (`+page.server.ts`):

```ts
export const load = async ({ locals }) => {
	// Await olan anında cevap — hızlı olmalı
	const { data: kpis } = await locals.supabase.from('...').select('...');

	// Await EDİLMEYEN Promise — SvelteKit stream eder
	const slowPromise = locals.supabase.from('slow_table').select('*');

	return { kpis, slow: slowPromise };
};
```

**Client tarafı** (`+page.svelte`):

```svelte
<script lang="ts">
  let { data } = $props();
</script>

<h1>Hub</h1>
<KPIGrid items={data.kpis} />   {/* instant */}

{#await data.slow}
  <SkeletonRows count={5} />
{:then result}
  <DataTable rows={result.data ?? []} />
{:catch err}
  <p class="text-error">Yüklenemedi: {err.message}</p>
{/await}
```

KPI'lar hemen paint olur; tablo skeleton'la gelir, veri geldikçe doldurulur.

### D) Skeleton component

Tek yerde tanımla, her loading senaryosunda kullan. Şema:

```svelte
<!-- src/lib/components/ui/Skeleton.svelte -->
<script lang="ts">
	let { count = 1, height = '2.5rem' }: { count?: number; height?: string } = $props();
</script>

{#each Array(count) as _, i (i)}
	<div class="skeleton-row" style:height></div>
{/each}

<style>
	.skeleton-row {
		border-radius: 0.75rem;
		background: linear-gradient(
			90deg,
			var(--border-subtle) 0%,
			rgba(255, 255, 255, 0.05) 50%,
			var(--border-subtle) 100%
		);
		background-size: 200% 100%;
		animation: shimmer 1.4s linear infinite;
		margin-bottom: 0.5rem;
	}
	@keyframes shimmer {
		0% {
			background-position: 200% 0;
		}
		100% {
			background-position: -200% 0;
		}
	}
</style>
```

### E) Optimistic update — anında görünsün, arka planda kaydet

Örn: bir item'ı listeden silmek.

```svelte
<script lang="ts">
	let items = $state(data.items);

	async function remove(id: string) {
		const snapshot = items; // rollback için
		items = items.filter((x) => x.id !== id);
		try {
			const res = await fetch(`/api/items/${id}`, { method: 'DELETE' });
			if (!res.ok) throw new Error();
		} catch {
			items = snapshot; // geri al
			// toast error
		}
	}
</script>
```

### F) Form enhance — Progressive form

SvelteKit'in built-in `use:enhance` action'ı kullan:

```svelte
<form
  method="POST"
  action="?/save"
  use:enhance={() => {
    saving = true;
    return async ({ update }) => {
      saving = false;
      await update();
    };
  }}
>
```

JS kapalı olsa bile çalışır (progressive enhancement). `saving` state UI'de spinner/disabled kontrol eder.

## Kurallar

1. **Her buton için loading state ayrı** — global spinner kullanma, buton kendi state'ini tutsun.
2. **Async'da mutlaka `try/finally`** — state geri set edilmezse buton sonsuza dek disabled kalır.
3. **Optimistic update için snapshot** — rollback path şart.
4. **`{#await}` bloğu için skeleton uzun bilgi bekleniyorsa** — 200ms altında flash avoid et (CSS animation-delay).
5. **`data-sveltekit-preload-*` directive'lerini kapatma** — NavProgress tek başına yeterli değil, preload sayesinde gerçek gecikme düşüyor.
6. **Büyük dashboard sayfalarında streaming SSR kullan** — hızlı query ile yavaşı ayır.

## Anti-pattern'lar

- ❌ Global `isLoading` store + tüm sayfayı disabled etmek (kullanıcı hiç etkileşim yapamaz)
- ❌ Modal'ları `{#if loading}...{:else}...{/if}` ile tümden değiştirmek (layout jumpy)
- ❌ Spinner yerine "loading..." metni (kötü tipografi, sessiz hiss)
- ❌ `await fetch()` içindeki hata state'ini yemek (kullanıcı bilmesin)

## Örnek Mevcut Sayfalar

- `+layout.svelte` — NavProgress + content dim (nav loading)
- `admin/+page.svelte` — `saving` state buton (feature toggle save)
- `cf/[runId]/+page.svelte` — `retrying`, `addingToCreatives` state (buton UX)
- `creatives/+page.svelte` — `isLoadingMore` state (pagination button)

Patterns to improve next: hub sayfasında streaming SSR denemesi (KPI vs product list), skeleton component tek yerde tanımlanması.
