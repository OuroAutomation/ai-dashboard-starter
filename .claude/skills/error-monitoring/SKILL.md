---
name: error-monitoring
description: Marketing OS internal error monitoring altyapısı — Sentry yerine kendi error_logs tablosu + client SDK + Slack alerts + GitHub issue 1-click + spike detection. Her client/server uncaught hata + her toast.error otomatik yakalanır, fingerprint dedupe + occurrence_count tracker + Slack thread reply + 5×/25×/100× spike alert. Yeni feature, endpoint, async fetch, server-side error handler eklerken bu skill'i oku — ek setup GEREKMEZ ama edge case'lerde (worker thread, kritik business event, validation silencing) manuel API kullan. Tetikleyici keywords: error_logs, captureException, captureMessage, handleError, Slack alert, spike, GitHub issue, fingerprint, breadcrumb, $lib/error-monitor, $lib/server/error-log, $lib/server/slack, /api/errors/log, /api/slack/interactivity, "kullanıcı nerede hata aldı", "Slack'e bildirim".
---

# Error Monitoring — Marketing OS

## Neden var

Sentry yerine kendi internal monitoring. Multi-product OuroMedia tool için: data ownership, sınırsız user, sınırsız event, kontrollü PII, Slack/GH issue otomasyonu. Tasarım Sentry'nin core pattern'lerinden esinlendi (fingerprint grouping, breadcrumbs, scope, transport queue).

## Mimari özet

```
Client (browser)                    Server                    Outbound
─────────────────                   ──────                    ────────
$lib/error-monitor/  ────fetch───►  POST /api/errors/log  ──► Supabase error_logs
  ├─ window.onerror                   ├─ rate limit                 ▲
  ├─ unhandledrejection               ├─ PII scrub                  │
  ├─ fetch wrap (5xx auto)            ├─ fingerprint dedupe         │
  ├─ console (breadcrumb)             ├─ Slack post / thread        ├─► Slack channel
  ├─ click (breadcrumb)               ├─ Spike threshold (5/25/100) │   (Block Kit, GH button)
  ├─ navigate (breadcrumb)            └─ POST /github-issue ────────┴─► GitHub repo
  └─ toast.error auto-capture                                            (admin-only or Slack)
                                    hooks.server.ts
                                      handleError ──► error-log.ts ──► DB + Slack
```

## Public API

### Client (`$lib/error-monitor`)

```ts
import {
	captureException, // captureException(err, ctx?) — manuel hata fırlat
	captureMessage, // captureMessage(msg, severity, ctx?) — text event
	addBreadcrumb, // addBreadcrumb({ category, message, data }) — manuel timeline
	setUser, // setUser({ id, name }) — auth bind
	setTag,
	setExtra, // global context
	withScope // geçici scope
} from '$lib/error-monitor';
```

### Server (`$lib/server/error-log`)

```ts
import { logServerError } from '$lib/server/error-log';

logServerError({
	error,
	errorId,
	safeMessage,
	user: { id, email, name },
	supabase,
	url,
	routeId,
	userAgent,
	source: 'server' // veya 'workflow'
});
// Fire-and-forget — handleError contract bozulmaz
```

### GitHub issue manuel

```ts
import { createGitHubIssue } from '$lib/server/github-issue';

const result = await createGitHubIssue(errorLogRow, { appUrl: '...' });
// { ok: true, url, number } veya { ok: false, reason }
```

## Otomatik yakalanan — yeni feature için EK SETUP GEREK YOK

| Senaryo                                          | Yakalanır mı                                | Nasıl                               |
| ------------------------------------------------ | ------------------------------------------- | ----------------------------------- |
| Yeni page'te uncaught JS error                   | ✅                                          | `window.onerror` global integration |
| Unhandled promise reject (`.catch` eksik)        | ✅                                          | `window.onunhandledrejection`       |
| Yeni `fetch('/api/x')` 5xx döner                 | ✅ otomatik capture + breadcrumb            | fetch wrap                          |
| Yeni `fetch` network drop / DNS fail             | ✅                                          | fetch wrap                          |
| `console.error('...')`                           | ✅ breadcrumb (capture YOK, sadece context) | console wrap                        |
| Button click                                     | ✅ breadcrumb                               | click delegation                    |
| SvelteKit navigate                               | ✅ breadcrumb + route_id beacon             | beforeNavigate                      |
| Yeni `toast.error('...')`                        | ✅ otomatik captureMessage                  | toast wrapper hook                  |
| Server `+server.ts` veya `+page.server.ts` throw | ✅                                          | `hooks.server.ts handleError`       |

## Manuel kullanım — NADİR senaryolar

```ts
// 1. Business event log (hata değil, kritik event)
import { captureMessage } from '$lib/error-monitor';
captureMessage('User downgraded to free plan', 'info', {
	tags: { event: 'plan_downgrade', plan: 'free' }
});

// 2. Worker thread / Service Worker (window.onerror DEĞMEZ)
self.addEventListener('error', (e) => {
	void captureException(e.error, { source: 'manual', tags: { worker: 'image-processor' } });
});

// 3. 3rd-party lib içinde try/catch — kendi hata UI'sı yakalar, biz görmek isteriz
try {
	await thirdPartyLib.doThing();
} catch (e) {
	void captureException(e, { tags: { lib: 'xyz', op: 'doThing' } });
	throw e; // lib'in UI'sı handle etsin
}

// 4. Validation hatası → Slack spam ETME
toast.error('Email geçersiz', { silent: true });
toast.warning('Quota aşıldı', { silent: true });
```

## Data tablosu — `error_logs`

Sentry Issues'a benzer. Önemli kolonlar:

| Kolon                              | Anlam                                                                        |
| ---------------------------------- | ---------------------------------------------------------------------------- |
| `fingerprint`                      | `sha256(error_name + first_in_app_frame + route_id + msg[:60])` — dedupe key |
| `occurrence_count`                 | Aynı fingerprint kaç kez tekrar etti                                         |
| `affected_users`                   | Distinct user count                                                          |
| `first_seen_at` / `last_seen_at`   | İlk ve son görülme                                                           |
| `severity`                         | `fatal` / `error` / `warning` / `info`                                       |
| `source`                           | `client` / `server` / `unhandled` / `toast` / `workflow` / `manual`          |
| `stack`                            | jsonb: `[{file, line, col, function, in_app}]`                               |
| `breadcrumbs`                      | jsonb: son 50 user action                                                    |
| `request`                          | jsonb: method, url, status, request_body, response_body                      |
| `tags` + `extras`                  | Custom context (workflow, run_id, http_method, network, vb.)                 |
| `release`                          | Vercel commit SHA — "Bu hata X deploy'unda mı başladı" filter                |
| `slack_message_ts`                 | İlk Slack mesajının ts'i (thread reply için)                                 |
| `gh_issue_url` / `gh_issue_number` | Slack/admin'den GH issue açıldıysa link                                      |
| `resolved` / `ignored` / `notes`   | Triage                                                                       |

**RLS:** admin tam erişim, authenticated self-insert.

## Slack alert davranışı

| Durum                                                                            | Slack'e gider mi                                                                    |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Yeni fingerprint (is_new=true) + production + severity error/fatal + env'ler set | ✅ Ana mesaj (Block Kit: header + message + context + stack + breadcrumbs + button) |
| 2-4. occurrence                                                                  | ✅ İlk mesajın thread'ine `+1 (toplam N×)`                                          |
| 5. occurrence                                                                    | ✅ SPIKE ⚠️ ayrı mesaj (kanal)                                                      |
| 25. occurrence                                                                   | ✅ SPIKE 🔥 ayrı mesaj                                                              |
| 100. occurrence                                                                  | ✅ SPIKE 🚨 ayrı mesaj                                                              |
| 6-24, 26-99, 101+                                                                | ❌ Sessiz (DB counter++)                                                            |
| Development env                                                                  | ❌ Slack'e GİTMEZ (sadece prod)                                                     |
| severity warning/info                                                            | ❌ Slack'e gitmez (sadece DB)                                                       |
| Slack env'leri set değil                                                         | ❌ Silently skip — geriye dönük uyumlu                                              |

## GitHub issue

Slack mesajındaki "🐙 GH Issue aç" button → `/api/slack/interactivity` → signing verify → `createGitHubIssue()` → `error_logs.gh_issue_url` set → Slack channel'a `✅ #N açıldı` reply.

Idempotent: zaten issue açılmışsa mevcut URL döner.

Setup gerek: `GITHUB_TOKEN` env (PAT, scope: `repo`).

## PII scrub

Client + server iki kat (defense-in-depth). Regex:

```
pass(word)? | secret | token | api[_-]?key | auth | cookie | bearer | session
```

Field key match olursa value = `[Filtered]`. `Bearer <long-string>` pattern'i de strip.

Email göndermez (sadece user_id UUID + name). Session replay yok.

## Env değişkenleri

| Env                                                 | Nerede                                                    |
| --------------------------------------------------- | --------------------------------------------------------- |
| `SLACK_BOT_TOKEN` (`xoxb-...`)                      | Vercel + 1Password (chat:write + chat:write.public scope) |
| `SLACK_ERROR_CHANNEL` (channel ID `C0...`)          | Vercel + 1Password                                        |
| `SLACK_SIGNING_SECRET`                              | Vercel + 1Password (interactivity verify için)            |
| `GITHUB_TOKEN` (PAT, scope: `repo`)                 | Vercel + 1Password                                        |
| `PUBLIC_VERCEL_GIT_COMMIT_SHA` (auto-set by Vercel) | release tag                                               |

Eksikse: silently skip (Slack/GH özelliği pasif olur, DB log yine çalışır).

## Sık Yapılan Hatalar

| Hata                                                         | Doğrusu                                                                           |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| Server endpoint try/catch'te `console.error(e)` ile bitirmek | `throw error(500, msg)` — handleError hook otomatik log atar                      |
| Yeni page için `init()` çağırmak                             | Root layout'ta zaten — yapma                                                      |
| Sayfada `<Toaster />` mount eklemek                          | `+layout.svelte`'te zaten — yapma                                                 |
| Validation toast'a `silent` koymamak                         | Spam Slack alert'leri yaratır — koy                                               |
| `captureException(err)` await ETMEK                          | `void` ile fire-and-forget (transport queue zaten retry'lı)                       |
| Kendi `error_logs` table'ına direct INSERT                   | `logServerError()` helper kullan — fingerprint + dedupe + Slack pipeline'ı atlama |
| Sayfa açılışında manuel `setUser`                            | Root layout zaten auth session bind ediyor                                        |
| `console.log('...')` ile debug                               | Breadcrumb'a düşer ama Slack'e gitmez — gerçek event için `captureMessage`        |

## Doğrulama

Production deploy sonrası test:

```js
// Browser console (auth'lu)
throw new Error('Live monitor test — sıfırdan tetiklenir');
```

1-2 saniye içinde:

- Slack'te 🔴 mesaj
- DB'de `error_logs` row (`source='unhandled'`)

Spike test: aynı snippet'i 5× çalıştır → 5. kez ⚠️ SPIKE alert.

## Bağlantılı skill

- **`toast-notifications`** — `toast.error/warning` otomatik buraya akıyor. UI tarafının nasıl kullanıldığı orada.
- **`1password-env-management`** — `SLACK_BOT_TOKEN`, `GITHUB_TOKEN`, vb. nasıl saklanır.
- **`rbac-features`** — `/admin/errors` viewer ve `/api/errors/[id]/github-issue` admin-only.
