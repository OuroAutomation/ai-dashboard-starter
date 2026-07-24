# ai-dashboard-starter

Marketing OS'un çekirdek altyapısından çıkarılmış **generic başlangıç iskeleti**. Yeni bir ürün buradan başlar: auth, RBAC, error-monitoring, AI agent framework, durable workflow ve UI shell hazır gelir; domain kodu sıfırdan yazılır.

**Stack:** SvelteKit 2 · Svelte 5 (runes) · TypeScript · Supabase (SSR auth + RLS) · Tailwind v4 + daisyUI · Vercel (adapter + Workflow + Speed Insights).

---

## İlk okunacak: Workflow Discipline

**Her oturumda ilk:** [`.claude/skills/workflow-discipline/SKILL.md`](./.claude/skills/workflow-discipline/SKILL.md) — branch/deploy, DB-ops yasakları, read-before-do skill matrisi, asla-dokunma listesi.

Hook (sert engel): `.claude/hooks/preflight-bash.sh` — `git push origin main`, prod-like 1Password ref, ad-hoc destructive SQL'i bloklar. `.claude/hooks/preflight-write.sh` — migration dosyasını elle yaratmayı bloklar; migration YALNIZ `npm run db:new "<ad>"` ile açılır. `npm run drift-lint` — feature-gate'siz kalan `/api` route'larını yakalar (CI'da da koşar).

**Asla danışmadan değiştirme:** `package.json` · `supabase/migrations/` · `src/lib/server/` · `src/hooks.server.ts` · `vercel.json` · `.github/` · `.claude/` · RBAC contract (`src/lib/features.ts`, `rbac.ts`, `capabilities.ts`).

---

## Skill kataloğu (`.claude/skills/`)

Bir işe başlamadan önce ilgili skill okunur (read-before-do). 18 generic skill taşındı:

**Disiplin & yetki**

- `workflow-discipline` — **her oturum ilk**; branch/deploy/DB-ops yasakları, asla-dokunma, read-before-do matrisi
- `rbac-features` — yeni `/api/` endpoint, yeni `(app)/` sayfası, yeni feature → yetkilendirme (zorunlu)
- `supabase-postgres-best-practices` — migration, RLS, index, query optimizasyonu
- `1password-env-management` — env var / secret yönetimi

**UI**

- `toast-notifications` — toast/confirm/prompt wrapper (`window.alert/confirm/prompt` YASAK)
- `loading-ux-patterns` — skeleton, loading state, "donmuş hissi" önleme
- `svelte-code-writer` — `.svelte` yaz/düzenle (Svelte 5 doc lookup CLI)
- `svelte-core-bestpractices` — runes, reactivity, event handling best practice
- `sveltekit-perf-patterns` — load paralelleştirme, streaming SSR, chunk splitting
- `performance-measurement` — perf before/after ölçümü

**AI agent**

- `agent-framework` — yeni agent / skill / connector
- `memory-system` — agent memory read/write
- `agent-memory-consolidation` — memory consolidation pattern'i
- `skill-creator` — yeni skill yazma / optimize / eval

**Workflow**

- `vercel-workflow` — durable workflow (`'use workflow'` / `'use step'`, serialization, retry)
- `workflow-pipeline-build` — çok adımlı pipeline kurma

**Error & test**

- `error-monitoring` — `error_logs`, captureException, Slack alert, GitHub issue, spike
- `vitest` — birim test yazma

---

## Mimari — neyin nerede olduğu

```
src/
├── hooks.server.ts         # RBAC chain: supabase → authGuard → featureLoad → apiFeatureGuard + handleError
├── hooks.client.ts         # client error capture
├── app.d.ts                # App.Locals (supabase, session, user, role, features, capabilities)
├── lib/
│   ├── features.ts         # FeatureSlug katalogu + API path→feature gate (RBAC contract)
│   ├── rbac.ts             # Role + can()/requireCapability()/requireRole()
│   ├── capabilities.ts     # capability registry (DB seed ile birebir)
│   ├── error-monitor/      # client error SDK (fingerprint, breadcrumb, scrub, transport)
│   ├── error-logs/         # paylaşılan error format/constants
│   ├── components/
│   │   ├── Sidebar.svelte, ThemeToggle, NavProgress, FloatingIssueButton
│   │   ├── ui/             # ConfirmModal, PromptModal, AppTable, ErrorState, LoadingOverlay, ...
│   │   └── agent/          # AgentCreationModal
│   ├── stores/             # toast / undo-toast / confirm-prompt wrapper
│   └── server/             # SERVER-ONLY (service-role, secrets)
│       ├── supabase.ts     # createSupabaseServerClient / createSupabaseAdminClient
│       ├── cron-auth.ts    # CRON_SECRET Bearer verify
│       ├── error-log.ts, error-slack-notifier.ts, error-ai-analyzer.ts, slack*.ts, gh-issues.ts
│       ├── skill-catalog.ts, skills/, connectors/, memory/   # AI agent framework
│       └── ...
├── routes/
│   ├── (app)/              # auth gerektiren sayfalar (layout + sidebar)
│   │   ├── +page.svelte    # dashboard
│   │   ├── items/          # ÖRNEK uçtan-uca feature (kopyalanacak referans)
│   │   ├── agents/         # AI agent yönetimi
│   │   └── admin/          # slim admin: kullanıcı/rol/feature + error-viewer
│   ├── api/                # +server.ts endpoint'leri (hooks ile feature-gated)
│   │   ├── items/, agents/, errors/, slack/, cron/example
│   ├── login/, auth/callback/   # Supabase auth
│   └── layout.css          # design tokens (glass-panel dark tema)
workflows/                  # durable Vercel Workflow'lar ('use workflow' / 'use step')
supabase/migrations/        # 00000000000000_init.sql = tüm çekirdek şema
.claude/skills/             # taşınan domain-agnostik skill'ler
```

---

## Kurulum (yeni proje)

1. `npm install`
2. Yeni Supabase projesi aç → `.env` (bkz. `.env.example`): `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`.
3. Şemayı uygula: `supabase link` + `supabase db push` (veya `00000000000000_init.sql`'i SQL editor'da çalıştır).
4. `npm run dev` → signup → ilk kullanıcıyı superadmin yap:
   `update public.user_roles set role='superadmin' where email='sen@firma.com';`
5. (Opsiyonel) AI agent: `OPENROUTER_API_KEY` + `TAVILY_API_KEY`. Error→Slack/GitHub: `SLACK_*` + `GITHUB_*`.

**Kontrol:** `npm run check` (svelte-check) + `npm run lint` (prettier + eslint).

---

## Yeni feature ekleme akışı (RBAC zorunlu)

`rbac-features` skill'ini oku, sonra `items` feature'ını referans al:

1. `src/lib/features.ts` → `FeatureSlug`'a slug, `FEATURES`'a kayıt, `API_FEATURE_PREFIXES`'e `/api/<x>` ekle.
2. `src/lib/capabilities.ts` + `00000000000000_init.sql` seed → `nav:/page:/action:` capability'leri (ikisi senkron).
3. `src/routes/(app)/<x>/` sayfası + `src/routes/api/<x>/+server.ts` (içinde `requireCapability(locals, 'action:<x>:...', 'full')`).
4. Tablo + RLS → yeni migration.

Atlanırsa: endpoint guard'sız kalır = sessiz güvenlik açığı.

---

## Roller (4-tier)

`superadmin` (her şey, DB bypass) · `admin` (geniş + kullanıcı yönetimi, default full) · `member` (çekirdek feature'larda yazma) · `viewer` (read-only). Genişletmek: `rbac.ts` Role union + init migration `role_capabilities` seed.

---

## UI Kuralı

Tüm kullanıcı feedback'i (success/error/onay/input) `toast-notifications` skill'indeki wrapper ile — `window.alert/confirm/prompt` YASAK. Loading state için `loading-ux-patterns`.
