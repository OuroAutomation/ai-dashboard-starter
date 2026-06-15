---
name: performance-measurement
description: Marketing OS'ta performans ölçüm araçları ve metodları. Spekülasyon yerine veri. Hız optimizasyonu yaparken, before/after karşılaştırması istendiğinde, yavaş sayfa şikayeti araştırılırken, yeni index/RLS değişikliği sonrası doğrulama yaparken MUTLAKA kullan. Hepsi bedava: Chrome DevTools Performance panel, Supabase pg_stat_statements, Postgres EXPLAIN ANALYZE, Lighthouse, Network timing. Paralı SaaS'lara (Speed Insights $10/ay) geçmeden önce bu yöntemler yeterli.
---

# Performance Measurement — Marketing OS

## Prensip

**Spekülasyon yapma, ölç.** "Bence şu yavaşlıyor" yerine "Chrome DevTools Performance panel'de LCP 2.8s" de. Her değişiklik öncesi + sonrası snapshot al.

Bu skill hepsi **bedava** araçları kapsar. Paralı SaaS (Vercel Speed Insights $10/proje/ay) gerek yok — büyük kazanç bu ücretsiz tool setiyle gelir.

## 1. Chrome DevTools — Performance Panel

**Ne zaman:** Client-side render, hydration, JS execution, layout/paint bottleneck'i ararken.

**Kullanım:**

1. Chrome'u aç (preview deploy URL'inde)
2. DevTools → Performance sekmesi
3. Üstte kayıt (●) butonu → tıkla → sayfayı yenile / nav et → Stop
4. Timeline'da şunlara bak:
   - **LCP** (Largest Contentful Paint) — ana content ne zaman görünür?
   - **FCP** (First Contentful Paint) — herhangi bir şey ne zaman görünür?
   - **TBT** (Total Blocking Time) — JS main thread ne kadar blok'lu?
   - **Long Tasks** (kırmızı üçgen) — 50ms+ JS chunk'ları

**Kritik: Throttle** — CPU: 4× slowdown, Network: Fast 4G. Gerçek user deneyimini yansıtır.

**Yorumlama:**

- LCP > 2.5s → problem (ideal < 2.5s)
- INP > 200ms → interaction yavaş
- CLS > 0.1 → layout shift var

## 2. Chrome DevTools — Network Panel

**Ne zaman:** Request timing, waterfall, payload boyutu, cache hit analizi.

**Kullanım:**

1. DevTools → Network
2. Disable cache checkbox (cold-load simülasyonu için)
3. Sayfayı yenile
4. Bak:
   - **Waterfall** — paralel mi sequential mi?
   - **Size** column — JS chunk'lar, font, image boyutları
   - **Time** — TTFB + content download
   - **Status** — 200 (miss), 304 (cache hit), cached olması gerekenler 200 ise cache header eksik

**Filter:**

- `is:cached` — hangileri cache'den geldi
- `larger-than:100k` — büyük asset'ler

## 3. Lighthouse — Otomatik Audit

**Ne zaman:** Full report istediğinde (perf + accessibility + best-practice + SEO).

**Kullanım:**

- Chrome DevTools → Lighthouse sekmesi
- Categories: Performance (diğerleri opsiyonel)
- Device: Mobile (katı), Desktop (ideal)
- Generate report

**Puan aralığı:** 0-100

- 90+ ⇒ iyi
- 50-89 ⇒ iyileştirme gerek
- <50 ⇒ kritik

**Raporu okuma:** "Opportunities" kısmı en değerli — spesifik tavsiye + beklenen kazanç ms olarak gelir.

## 4. Lighthouse CI — Otomatik PR Kontrolü

**Ne zaman:** Her PR'da perf regression önlemek için.

**Kurulum** (`.github/workflows/lighthouse.yml`):

```yaml
name: Lighthouse CI
on: pull_request
jobs:
  lhci:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - name: Run Lighthouse CI
        run: |
          npm install -g @lhci/cli@0.14.x
          lhci autorun
        env:
          LHCI_GITHUB_APP_TOKEN: ${{ secrets.LHCI_GITHUB_APP_TOKEN }}
```

**`.lighthouserc.json`** (proje root'una):

```json
{
	"ci": {
		"collect": {
			"url": ["https://marketing-os-indol.vercel.app/"],
			"numberOfRuns": 3
		},
		"assert": {
			"assertions": {
				"categories:performance": ["warn", { "minScore": 0.85 }],
				"largest-contentful-paint": ["warn", { "maxNumericValue": 2500 }],
				"interaction-to-next-paint": ["warn", { "maxNumericValue": 200 }]
			}
		}
	}
}
```

Proje preview URL'inde çalışır, her PR'da perf puanı düşerse uyarır. Blocking değil, `warn`.

## 5. Supabase — pg_stat_statements

**Ne zaman:** Hangi query yavaş? Hangisi çok çalışıyor?

**Nerede:** Supabase Dashboard → Reports → **Query Performance** sekmesi.

**Default olarak açık.** Otomatik olarak her query'nin:

- `total_time` — toplam harcanan süre
- `calls` — kaç kez çağrıldı
- `mean_time` — ortalama süre
- `p95_time` — 95. percentile (tail latency)

**Öncelik sırası:**

1. Yüksek `total_time` → en fazla kaynak tüketen
2. Yüksek `mean_time` → per-call yavaş
3. Yüksek `p95_time` → değişken performans (muhtemelen index miss)

**Marketing OS için kritik query'ler:** `cp_runs`, `creative_artifacts`, `agent_memories` list query'leri. Düzenli kontrol.

## 6. Postgres — EXPLAIN ANALYZE

**Ne zaman:** Belirli bir query neden yavaş? Index kullanılıyor mu?

**Kullanım (Supabase SQL Editor):**

```sql
explain (analyze, buffers, format text)
select *
from cp_runs
where user_id = 'UUID_HERE'
order by created_at desc
limit 50;
```

**Satır satır oku:**

- `Index Scan using idx_cp_runs_user_created_desc` ✅ — composite index çalıştı
- `Seq Scan on cp_runs` ❌ — index kullanılmadı, full table scan
- `Sort` node ❌ — index + order eşleşmiyor, in-memory sort ediliyor
- `Rows Removed by Filter` → filter sonrası silinen satır (kötü index seçimi)
- `Buffers: shared hit=X read=Y` → Y büyükse disk I/O (cold cache)

**Hedef:** `Index Only Scan` + `shared hit` > `read`.

## 7. `web-vitals` — Ücretsiz RUM

**Ne zaman:** Production'da gerçek user metriği istiyorsan.

**Kurulum:** `npm i web-vitals` (tiny, 2KB).

**Basit entegrasyon** (`src/routes/+layout.svelte`):

```svelte
<script lang="ts">
	import { onMount } from 'svelte';

	onMount(async () => {
		const { onCLS, onINP, onLCP } = await import('web-vitals');
		const report = (metric: { name: string; value: number }) => {
			fetch('/api/vitals', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ name: metric.name, value: metric.value, url: location.pathname })
			});
		};
		onCLS(report);
		onINP(report);
		onLCP(report);
	});
</script>
```

**Endpoint** (`/api/vitals/+server.ts`):

```ts
export const POST: RequestHandler = async ({ request, locals }) => {
	const body = await request.json();
	await locals.supabase.from('web_vitals').insert(body);
	return new Response(null, { status: 204 });
};
```

Tablo basit:

```sql
create table web_vitals (
  id uuid primary key default gen_random_uuid(),
  name text, value numeric, url text,
  recorded_at timestamptz default now()
);
```

Sonra Supabase'de dashboard query:

```sql
select url, name, percentile_cont(0.75) within group (order by value) as p75
from web_vitals where recorded_at > now() - interval '7 days'
group by url, name order by url;
```

**Avantaj:** Gerçek user metriği, 0 maliyet, kendi DB'nde.

## 8. rollup-plugin-visualizer (opsiyonel)

**Ne zaman:** Bundle size hangi dep'ten şişti?

Eğer ekleyeceksen dev dependency olarak:

```bash
npm i -D rollup-plugin-visualizer
```

`vite.config.ts`:

```ts
import { visualizer } from 'rollup-plugin-visualizer';
// ...
plugins: [
	tailwindcss(),
	sveltekit(),
	workflowPlugin(),
	visualizer({ filename: 'stats.html', template: 'treemap', gzipSize: true })
];
```

`npm run build` → `.svelte-kit/output/client/stats.html` açılır.

**Alternatif (dep eklemeden):** Build sonrası manuel check:

```bash
ls -lhS .svelte-kit/output/client/_app/immutable/chunks/ | head -20
```

En büyük 10 chunk — büyük olan öncelik.

## Önce/Sonra Karşılaştırma Workflow'u

1. **Önce ölç:** Preview URL'inde Performance panel snapshot + Lighthouse report + `pg_stat_statements` top 10
2. Change yap
3. **Sonra ölç:** Aynı 3 measurement tekrar
4. Değeri yaz:
   - LCP: 3.2s → 1.1s (-65%)
   - Top query (cp_runs list): 180ms → 12ms (-93%)
   - Bundle (index chunk): 420KB → 210KB (-50%)

Her PR açıklamasına **ölçüm tablosu** ekle. Spekülasyon yok.

## Marketing OS Spesifik Kontrol Listesi

Her perf PR öncesi:

- [ ] Chrome DevTools Performance — LCP, INP, TBT
- [ ] Chrome Network — Disable cache, waterfall, asset boyutları
- [ ] Lighthouse (mobile + desktop) — Performance puanı
- [ ] Supabase → Query Performance — top 5 query'nin `mean_time`'ı
- [ ] `EXPLAIN ANALYZE` — kritik query index-only scan mi?

Preview deploy sonrası:

- [ ] Gerçek device test (Kadir'in cihazında) — "önceden 3sn, şimdi?"
- [ ] Cache-cleared 1. load + cached 2. load — ikisi de ölç
- [ ] Mobile emülasyon (Chrome throttle: Fast 4G + 4× CPU)

## Nedir ölçülmez?

- Memory leak (heap snapshot gerek, nadiren sorun)
- Worker thread perf (kullanmıyoruz)
- WebSocket latency (realtime subscription yok şu an)
