---
name: workflow-discipline
description: Dev disiplini — branch & deploy kuralları, DB-ops yasak listesi, read-before-do skill matrisi, asla-dokunma listesi. Her kod yazma / migration / deploy isteğinde ilk okunacak skill. Trigger keywords: ekle, yaz, düzelt, fix, refactor, migration, sql, supabase, push, deploy, env, +server, +page, .svelte, /api/, workflow, RLS, schema, agent, error monitoring.
---

# Workflow Discipline — ai-dashboard-starter

> **Bu skill her oturumda ilk okunmalı.** Ne yapacağını bilmiyorsan buraya bak.

Bu repo, Marketing OS'tan çıkarılmış generic bir başlangıç iskeletidir: SvelteKit 2 + Svelte 5 (runes) + Supabase (SSR auth + RLS) + RBAC v2 (rol + capability) + internal error-monitoring + Vercel Workflow + AI agent framework.

---

## 1. Branch & Deploy

- `main`'e doğrudan push **YASAK**. Her şey PR-only. Feature branch: `git push -u origin feat/<name>`.
- `git push --force` için **önce açık onay al**.
- PR açmadan önce: `git fetch && git status` + conflict listele → kullanıcıya sor.
- Hook'ları (`--no-verify`) atlama; pre-commit fail olursa kök nedeni çöz.

## 2. Env / Secrets

- Manuel `.env` editleme yerine `.env.example`'ı referans al; secret'ları 1Password (`op/dev.env`) veya Vercel dashboard üzerinden yönet. Detay: `1password-env-management` skill.
- Prod secret'larını lokale indirme. Service-role key sadece server (`$lib/server/*`) + workflow tarafında.

## 3. DB-Ops Yasak Listesi (dev DB'de bile onaysız çalıştırma)

| Op                                             | Tek doğru yol                  |
| ---------------------------------------------- | ------------------------------ |
| `TRUNCATE` / `DROP TABLE` / where'siz `DELETE` | Migration olarak yaz + onay    |
| `supabase db reset`                            | Yalnızca kullanıcı isterse     |
| ad-hoc `psql -c 'update...'`                   | Migration dosyası (idempotent) |

**Şema/veri değişikliği = migration.** `supabase/migrations/<timestamp>_*.sql`, idempotent (`if not exists`, `drop policy if exists`). Ref: `supabase-postgres-best-practices`.

## 4. Read-Before-Do Matrisi

| İşin türü                                                 | Önce oku                                              |
| --------------------------------------------------------- | ----------------------------------------------------- |
| Migration, RLS, SQL, yeni tablo/alan                      | `supabase-postgres-best-practices`                    |
| Yeni `src/routes/api/**/+server.ts` veya `(app)/` sayfası | `rbac-features`                                       |
| `.svelte` yazma/edit                                      | `svelte-code-writer` + `svelte-core-bestpractices`    |
| `workflows/*.ts`, `'use workflow'`, durable step          | `vercel-workflow` + `workflow-pipeline-build`         |
| Toast / confirm / modal / kullanıcı feedback              | `toast-notifications`                                 |
| Error log, captureException, Slack alert, GitHub issue    | `error-monitoring`                                    |
| Loading state, skeleton                                   | `loading-ux-patterns`                                 |
| Yavaş sayfa, perf                                         | `sveltekit-perf-patterns` + `performance-measurement` |
| Yeni agent / skill / memory                               | `agent-framework` + `memory-system`                   |

## 5. Understand-Then-Do

`İlgili skill oku → codebase'i Grep/Read ile anla → plan → küçük adım → doğrula (npm run check + npm run lint)`. "Bilmiyorum, deneyelim" YASAK.

## 6. Asla-Dokunma Listesi (onaysız değiştirme)

- `package.json`, `supabase/migrations/`, `src/lib/server/`, `src/hooks.server.ts`, `vercel.json`, `.github/`, `.claude/`
- RBAC contract: `src/lib/features.ts`, `src/lib/rbac.ts`, `src/lib/capabilities.ts` (değişiklik = capability seed migration ile senkron olmalı)

## 7. RBAC kuralı (kritik)

Yeni API endpoint veya sayfa eklerken **mutlaka** feature + capability tanımla, yoksa sessiz güvenlik açığı oluşur. Akış: `rbac-features` skill → `features.ts`'e slug/prefix ekle → `capabilities.ts` + init migration seed → endpoint'te `requireCapability(locals, 'action:...', 'full')`. Örnek uçtan-uca feature: `src/routes/(app)/items/` + `src/routes/api/items/`.
