# ai-dashboard-starter

Marketing OS'un üretim-kalitesindeki çekirdek altyapısından çıkarılmış **generic SvelteKit başlangıç iskeleti**. Zor kısımlar (auth, yetki, hata izleme, AI agent, workflow, UI shell) hazır gelir — sen sadece kendi domain'ini yazarsın.

**Stack:** SvelteKit 2 · Svelte 5 (runes) · TypeScript · Supabase (SSR auth + RLS) · Tailwind v4 + daisyUI · Vercel (adapter + Workflow + Speed Insights).

---

## Kutudan çıkanlar

| Sistem                    | Ne yapar                                                                                                                                   |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **Auth**                  | Supabase SSR (cookie), login + OAuth callback, server-side session doğrulama                                                               |
| **RBAC v2**               | 4 rol (`superadmin`/`admin`/`member`/`viewer`) + granular capability registry. Her `/api/*` hook katmanında feature + capability gated     |
| **Error monitoring**      | Client/server hataları fingerprint ile dedupe → `error_logs`; Slack alert (thread + spike), 1-click GitHub issue, AI kök-neden analizi     |
| **AI agent framework**    | DB-backed agent'lar; skill'ler (`web_search`/Tavily, sandboxed `supabase_query`), MCP connector, 3-tier memory; OpenRouter üzerinden model |
| **Durable workflow**      | Vercel Workflow (`'use workflow'`/`'use step'`) + cron tetiklenen örnek pipeline                                                           |
| **UI shell**              | Glass-panel dark tema, feature-driven sidebar, toast/confirm/prompt wrapper, hazır tablo/modal/loading bileşenleri                         |
| **Örnek `items` feature** | Uçtan uca dikey dilim (tablo → API → RBAC → error handling) — kendi modülün için kopyalanacak referans                                     |
| **`.claude/` disiplini**  | 18 generic skill + preflight Bash guard — AI pair-programmer aynı kurallara uyar                                                           |

---

## 🚀 Bu repo'dan kendi projeni başlat

İki yol var. **Template** önerilir (temiz git geçmişi, bu repo'ya bağlı kalmazsın).

### Yol A — "Use this template" (önerilen)

1. GitHub'da [bu repo](https://github.com/OuroAutomation/ai-dashboard-starter) → yeşil **Use this template** → **Create a new repository**.
   (Yoksa: Settings → "Template repository" işaretle, sonra buton çıkar.)
2. Yeni repo adını ver (örn. `my-app`), oluştur, sonra:
   ```bash
   git clone https://github.com/<owner>/my-app.git
   cd my-app
   ```

### Yol B — Fork

```bash
gh repo fork OuroAutomation/ai-dashboard-starter --clone --fork-name my-app
cd my-app
```

> Fork, bu repo'ya "forked from" bağı taşır ve upstream güncellemelerini çekebilirsin. Tamamen bağımsız bir proje istiyorsan Yol A daha temiz.

### 1. Bağımlılıklar + env

```bash
npm install
cp .env.example .env
```

### 2. Kendi Supabase projeni bağla

1. [supabase.com](https://supabase.com) → yeni proje aç.
2. Project Settings → API'den şunları `.env`'e koy:
   - `PUBLIC_SUPABASE_URL`
   - `PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (sensitive!)
3. `CRON_SECRET` üret: `openssl rand -hex 32` → `.env`'e koy.
4. Şemayı uygula (tek konsolide migration):
   ```bash
   supabase link --project-ref <ref>
   supabase db push
   ```
   > Supabase CLI yoksa: `supabase/migrations/00000000000000_init.sql` içeriğini Supabase **SQL Editor**'a yapıştırıp çalıştır.

### 3. Çalıştır + ilk admin

```bash
npm run dev          # http://localhost:5173
```

Signup ol, sonra Supabase SQL Editor'da kendini superadmin yap:

```sql
update public.user_roles set role = 'superadmin' where email = 'sen@firma.com';
```

### 4. Projeni "kendine ait" yap

- `package.json` → `"name"` değiştir.
- `src/app.html` → `data-theme` default'u + sayfa başlığı.
- `src/routes/layout.css` → marka renklerini (`--accent-*` tokenları) değiştir.
- `CLAUDE.md` → proje adı/açıklaması.
- Örnek `items` feature'ını referans olarak inceledikten sonra kaldırmak istersen: aşağıdaki "Örnek feature'ı silmek" bölümüne bak.

### 5. Opsiyonel entegrasyonlar (set edilmezse sessizce devre dışı)

| Özellik              | Env                                                                 |
| -------------------- | ------------------------------------------------------------------- |
| AI agents            | `OPENROUTER_API_KEY`, `TAVILY_API_KEY`                              |
| Error → Slack        | `SLACK_BOT_TOKEN`, `SLACK_ERROR_CHANNEL_ID`, `SLACK_SIGNING_SECRET` |
| Error → GitHub issue | `GITHUB_TOKEN`, `GITHUB_REPO`                                       |

---

## 🧱 İlk feature'ını ekle (`items` pattern'i)

Her yeni modül 4 adımda eklenir. `items` feature'ı bunun çalışan örneği — kopyala, yeniden adlandır. **RBAC adımını atlama**, yoksa endpoint guard'sız kalır.

1. **Feature kaydı** — `src/lib/features.ts`:
   - `FeatureSlug` union'ına slug ekle, `FEATURES` dizisine kayıt (label/href/icon), `API_FEATURE_PREFIXES`'e `/api/<x>` satırı.
2. **Capability** — `src/lib/capabilities.ts` + `supabase/migrations/00000000000000_init.sql` seed (ikisi senkron): `nav:<x>`, `page:<x>`, `action:<x>:create|edit|delete`.
3. **Tablo + RLS** — yeni migration: `supabase/migrations/<timestamp>_<x>.sql` (owner-scoped RLS + `is_admin()`).
4. **Kod**:
   - Sayfa: `src/routes/(app)/<x>/+page.svelte` + `+page.server.ts` (`requireFeature(locals.features, '<x>')`).
   - API: `src/routes/api/<x>/+server.ts` — yazma işlemlerinde `requireCapability(locals, 'action:<x>:create', 'full')`.

Detaylı akış ve "asla-dokunma" listesi: [`CLAUDE.md`](./CLAUDE.md) + `.claude/skills/rbac-features`.

### Örnek feature'ı silmek (opsiyonel)

`items`'ı referans olarak tuttuktan sonra kaldırmak istersen:

- Sil: `src/routes/(app)/items/`, `src/routes/api/items/`
- `src/lib/features.ts` → `items` slug'ını ve prefix'ini çıkar
- `src/lib/capabilities.ts` → `items` capability'lerini çıkar
- Yeni migration ile `drop table public.items;` (init migration'ı elle düzenleme — geçmişi bozma)

---

## 🗂️ Mimari haritası

```
src/
├── hooks.server.ts      # RBAC zinciri: supabase → authGuard → featureLoad → apiFeatureGuard + handleError
├── lib/
│   ├── features.ts · rbac.ts · capabilities.ts   # RBAC contract (3 dosya senkron)
│   ├── error-monitor/   # client error SDK
│   ├── components/       # Sidebar, ui/*, agent/*
│   ├── stores/ · utils/toast.ts                   # toast + askConfirm/askPrompt
│   └── server/          # SERVER-ONLY: supabase, error-log, slack, gh-issues, skill-catalog, memory ...
├── routes/
│   ├── (app)/           # auth'lu sayfalar: dashboard, items, agents, admin
│   ├── api/             # +server.ts endpoint'leri (hooks ile gated)
│   ├── login/ · auth/callback/
│   └── layout.css       # design token'ları (marka renkleri burada)
workflows/               # durable Vercel Workflow'lar
supabase/migrations/     # 00000000000000_init.sql = tüm çekirdek şema
.claude/                 # AI pair-programmer skill'leri + preflight hook
```

---

## ☁️ Vercel'e deploy

1. [vercel.com/new](https://vercel.com/new) → repo'yu import et (framework otomatik: SvelteKit).
2. Environment Variables: `.env`'deki tüm değerleri ekle (`SUPABASE_SERVICE_ROLE_KEY`'i **Sensitive** işaretle).
3. Deploy. `vercel.json`'daki cron (`/api/cron/example`) ve Workflow route'ları otomatik kurulur.
4. Supabase Auth → URL Configuration'a Vercel domain'ini ekle (redirect için).

---

## Komutlar

| Komut           | Açıklama                          |
| --------------- | --------------------------------- |
| `npm run dev`   | Dev server                        |
| `npm run check` | `svelte-check` (tip kontrolü)     |
| `npm run lint`  | Prettier + ESLint                 |
| `npm run test`  | Vitest                            |
| `npm run build` | Production build (Vercel adapter) |
| `npm run wf:ui` | Lokal Vercel Workflow inspector   |

---

## 🤖 AI ile geliştirme

Repo `.claude/` skill'leri + `CLAUDE.md` ile geliyor; Claude Code projenin konvansiyonlarına uyar. Yeni bir oturumda **önce `CLAUDE.md`** okunur, sonra ilgili skill (`rbac-features`, `error-monitoring`, `vercel-workflow`, `agent-framework`, ...).

---

> **Köken:** Marketing OS'tan çıkarıldı. Domain kodu (creatives, reklam platformları, BigQuery, vb.) temizlendi; sadece yeniden kullanılabilir altyapı kaldı.
