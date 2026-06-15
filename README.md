# ai-dashboard-starter

A production-grade SvelteKit starter extracted from **Marketing OS** — keep the hard infrastructure, bring your own domain.

What you get out of the box:

- **Auth** — Supabase SSR (cookie-based), login + OAuth callback, server-side session revalidation.
- **RBAC v2** — 4-tier roles (`superadmin`/`admin`/`member`/`viewer`) + a granular capability registry (`nav:`/`page:`/`section:`/`component:`/`action:`). Every `/api/*` route is feature- and capability-gated at the hook layer.
- **Error monitoring** — an internal Sentry-lite: client + server uncaught errors deduped by fingerprint into an `error_logs` table, with Slack alerts (thread replies + spike detection), 1-click GitHub issue creation, and optional AI root-cause analysis.
- **AI agent framework** — DB-backed agents with executable skills (`web_search` via Tavily, sandboxed `supabase_query`), MCP connectors, and a 3-tier memory system. Models run through the OpenRouter provider on the Vercel AI SDK.
- **Durable workflows** — Vercel Workflow (`'use workflow'` / `'use step'`) with a cron-triggered example pipeline.
- **UI shell** — glass-panel deep-space dark theme, sidebar driven by the feature catalog, toast/confirm/prompt wrappers, reusable table/modal/loading components.
- **A worked example** — the `items` feature is a full vertical slice (table → API → RBAC → error handling) to copy when building your own modules.
- **`.claude/` discipline** — 18 domain-agnostic skills + a preflight Bash guard, so an AI pair-programmer follows the same rules.

## Stack

SvelteKit 2 · Svelte 5 (runes) · TypeScript · Supabase · Tailwind v4 + daisyUI · Vercel (adapter + Workflow + Speed Insights).

## Quick start

```bash
npm install
cp .env.example .env        # fill in Supabase + secrets
```

1. Create a new Supabase project; put its URL + anon + service-role keys in `.env`.
2. Apply the schema — one consolidated migration:
   ```bash
   supabase link --project-ref <ref>
   supabase db push
   ```
   (or paste `supabase/migrations/00000000000000_init.sql` into the Supabase SQL editor).
3. Run it:
   ```bash
   npm run dev
   ```
4. Sign up, then promote yourself in the SQL editor:
   ```sql
   update public.user_roles set role = 'superadmin' where email = 'you@company.com';
   ```

Optional integrations (all degrade gracefully if unset):

| Feature              | Env vars                                                            |
| -------------------- | ------------------------------------------------------------------- |
| AI agents            | `OPENROUTER_API_KEY`, `TAVILY_API_KEY`                              |
| Error → Slack        | `SLACK_BOT_TOKEN`, `SLACK_ERROR_CHANNEL_ID`, `SLACK_SIGNING_SECRET` |
| Error → GitHub issue | `GITHUB_TOKEN`, `GITHUB_REPO`                                       |
| Cron                 | `CRON_SECRET`                                                       |

## Scripts

| Command         | Description                       |
| --------------- | --------------------------------- |
| `npm run dev`   | Dev server                        |
| `npm run check` | `svelte-check` (types)            |
| `npm run lint`  | Prettier + ESLint                 |
| `npm run test`  | Vitest                            |
| `npm run build` | Production build (Vercel adapter) |
| `npm run wf:ui` | Local Vercel Workflow inspector   |

## Adding a feature

The `items` module is the reference pattern. The flow (and the RBAC wiring you must not skip) is documented in [`CLAUDE.md`](./CLAUDE.md). In short: register the feature in `src/lib/features.ts`, add capabilities to `src/lib/capabilities.ts` + the init migration seed, build the page under `src/routes/(app)/` and the API under `src/routes/api/` (guarding writes with `requireCapability`), and add a migration for your table + RLS.

## AI pair-programming

This repo ships `.claude/` skills and a CLAUDE.md so Claude Code follows the project's conventions. Read `CLAUDE.md` first.

> Heritage: extracted from Marketing OS. Domain code (creatives, ad platforms, BigQuery, etc.) was stripped; only the reusable infrastructure remains.
