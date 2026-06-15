---
name: 1password-env-management
description: Marketing OS ortam yönetimi — 1Password CLI (op) ile secret management, dev_branch / dev_faruk vault item'ları, op run runtime injection, local development, Supabase branching, Vercel env. Yeni env var eklerken, developer onboard ederken, ortam sorunlarını debug ederken MUTLAKA kullan.
---

# 1Password Environment Management — Marketing OS

> **Migration notu (2026-05-07):** Doppler bırakıldı. Tek source-of-truth artık 1Password vault `Marketing-Os-Dev`. Eski `doppler-env-management` skill arşivde.

## Ortam Mimarisi

```
LOCAL (Dev)               PREVIEW (PR)              PRODUCTION
─────────────             ─────────────             ─────────────
localhost:5173            pr-xxx.vercel.app         marketing-os-indol.vercel.app
op run                    Supabase branching        Vercel env vars
  --env-file=             (migration PR'larında)    (manuel, Vercel dashboard'dan)
  op/dev_branch.env       otomatik preview DB
  -- vite dev
1Password vault:          Vercel project envs       Vercel project envs
Marketing-Os-Dev          (Preview scope)           (Production scope)
```

## 1Password Yapısı

```
Marketing-Os-Dev (vault)
├── dev_branch    ← shared dev branch (tüm developer'lar default)
└── dev_faruk     ← Faruk personal override (FACEBOOK_ACESS_TOKEN ekstra)
```

Yeni developer kendi item'ını ekleyebilir: `dev_<isim>` (Secure Note, Marketing-Os-Dev vault).

## Repo'daki Template Dosyaları

```
op/
├── dev_branch.env   ← KEY=op://Marketing-Os-Dev/dev_branch/KEY satırları
└── dev_faruk.env    ← KEY=op://Marketing-Os-Dev/dev_faruk/KEY satırları
```

Bu dosyalar **secret İÇERMEZ** — sadece referanslardır, repo'ya commit edilir. `op run` runtime'da değerleri çeker, diske inmez.

## Günlük Kullanım

### Local Development Başlatma

```bash
# Shared dev branch (default)
npm run dev:branch
# → op run --env-file=op/dev_branch.env -- vite dev

# Kişisel override (Faruk)
npm run dev:faruk
# → op run --env-file=op/dev_faruk.env -- vite dev
```

Bu komutlar:

- `op` CLI ile 1Password'dan tüm `op://...` referansları çözer
- Process'e env var olarak inject eder
- `vite dev` başlatır
- `.env` dosyasına GEREK YOK — secrets diske inmez

### Yeni Env Var Ekleme

**1. 1Password'a ekle:**

```bash
# dev_branch item'ına yeni concealed field ekle
op item edit dev_branch --vault Marketing-Os-Dev "NEW_API_KEY[password]=secret-value-here"

# dev_faruk override edecekse oraya da ekle
op item edit dev_faruk --vault Marketing-Os-Dev "NEW_API_KEY[password]=different-value"
```

**2. Template'e satır ekle:**

```bash
# op/dev_branch.env içine:
NEW_API_KEY=op://Marketing-Os-Dev/dev_branch/NEW_API_KEY

# Faruk override için op/dev_faruk.env içine:
NEW_API_KEY=op://Marketing-Os-Dev/dev_faruk/NEW_API_KEY
```

**3. Vercel'e ekle (production):**

- Vercel Dashboard → Project Settings → Environment Variables → Production scope
- (1Password ↔ Vercel native sync henüz yok, manuel taşı)

### Secret Görüntüleme

```bash
# Tüm key isimleri
op item get dev_branch --vault Marketing-Os-Dev --format json \
  | python3 -c "import json,sys; d=json.load(sys.stdin); print('\n'.join(f['label'] for f in d['fields'] if f.get('purpose')!='NOTES'))"

# Tek key değeri
op read "op://Marketing-Os-Dev/dev_branch/PUBLIC_SUPABASE_URL"

# dev_branch ↔ dev_faruk karşılaştırma (Faruk'un override'ları)
op read "op://Marketing-Os-Dev/dev_branch/PUBLIC_SUPABASE_URL"
op read "op://Marketing-Os-Dev/dev_faruk/PUBLIC_SUPABASE_URL"
```

### Sürekli env değiştirmek istediğinde (debug)

```bash
# Bir komutu inject edilmiş env ile koş
op run --env-file=op/dev_branch.env -- env | grep SUPABASE

# Bir scripti inject edilmiş env ile koş
op run --env-file=op/dev_branch.env -- node scripts/diff-schema-prod-vs-dev.mjs
```

## Ortam Bazlı Key'ler

### Her Item'da AYNI Olan Key'ler

- `OPENROUTER_API_KEY` — LLM provider
- `FAL_API_KEY` — image/video generation
- `BIGQUERY_PROJECT_ID` — analytics
- `GOOGLE_CREDENTIALS` — BigQuery service account
- `GOOGLE_AI_API_KEY` — Gemini
- `TAVILY_API_KEY` — web search
- `DRIVE_UPLOAD_PARENT_ID` — Google Drive
- `GOOGLE_OAUTH_*` — Drive OAuth
- `RENDI_API_KEY` — video processing
- `ELEVENLABS_API_KEY` — TTS
- `HYPERFRAMES_RENDER_ENDPOINT` — render service
- `SENTRY_*` / `PUBLIC_SENTRY_DSN` — error monitoring

### `dev_faruk` Override / Ekstra

| Key                    | dev_branch | dev_faruk                   |
| ---------------------- | ---------- | --------------------------- |
| `FACEBOOK_ACESS_TOKEN` | (yok)      | **var** — Meta launch token |

> Not: `FACEBOOK_ACESS_TOKEN` sahibinin yazım hatası kalıcı — kod tabanı bu yazımı kullanıyor (`src/lib/server/ad-platforms/meta/token.ts`).

### Production'da FARKLI Olan (Vercel'da yaşıyor)

- `PUBLIC_SUPABASE_URL` / `PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` → prod Supabase
- `CRON_SECRET` → farklı prod secret
- `FACEBOOK_ACESS_TOKEN` → prod System User token (Never expire)

## Supabase Branching (Preview)

### Nasıl Çalışır

- PR açılınca (migration değişikliği varsa) → Supabase otomatik preview branch oluşturur
- Preview deploy → kendi izole DB'sine bağlanır
- PR kapanınca → preview DB otomatik silinir
- "Supabase changes only" AÇIK — sadece migration PR'larında branch açılır

### Config

- GitHub Integration: aktif (OuroAutomation/marketing-os bağlı)
- Vercel Integration: aktif (env var'lar otomatik inject)
- Branch limit: 3
- Automatic branching: açık

## Developer Onboarding

### Yeni Developer (5 dakika)

1. Repo'yu clone'la
2. `npm install`
3. 1Password CLI kur: `brew install 1password-cli`
4. Login: `op signin` (1Password desktop app açıkken `op` otomatik bağlanır)
5. Vault erişimi: takım sahibi seni `Marketing-Os-Dev` vault'una ekler
6. (Opsiyonel) Kişisel override item: `dev_<isim>` Secure Note oluştur
7. Başlat: `npm run dev:branch` (veya kendi `op/dev_<isim>.env` template'in)

### Kişisel Override (opsiyonel)

**Item:** 1Password Marketing-Os-Dev → "New Item" → Secure Note → "dev\_<isim>".
Sadece farklı olan field'ları ekle.

**Template:** `op/dev_<isim>.env` oluştur (dev*branch.env'i kopyala, `op://Marketing-Os-Dev/dev*<isim>/...` referanslarına çevir).

**Script:** `package.json` → `"dev:<isim>": "op run --env-file=op/dev_<isim>.env -- vite dev"`.

## Kurallar

### YAPILACAKLAR

- Yeni env var eklerken **hem 1Password item'a, hem template `.env` dosyasına, hem Vercel'a** ekle
- Sensitive key'leri **sadece 1Password'dan** yönet
- `CRON_SECRET` ortam başına farklı (dev ≠ prod)
- Template dosyalarını commitle (sadece `op://` refs içerir, secret yok)
- 1Password item'ında field tipini `password` (concealed) seç

### YAPILMAYACAKLAR

- `.env` dosyası repo'ya COMMIT ETME (`.gitignore` koruyor)
- Prod key'leri Slack/mail ile paylaşma — 1Password vault'a invite et
- `op run` yerine `.env` dosyasını manuel doldurma (sync sorunu çıkar, secret diske iner)
- Vercel Dashboard'da prod env'i 1Password reference olmadan rastgele değer ile override etme
- `op inject` ile `.env` üretip vite'a verme (önerilmez — secret diske iner)

## Sorun Giderme

### "Env var bulunamadı" hatası

```bash
# 1Password CLI bağlı mı?
op whoami

# Item gerçekten var mı?
op item list --vault Marketing-Os-Dev

# Tek key gerçekten var mı?
op read "op://Marketing-Os-Dev/dev_branch/PUBLIC_SUPABASE_URL"
```

### `op run` cevap vermiyor / takılıyor

- 1Password desktop app açık mı? CLI integration desktop app üzerinden çalışır.
- `op signin` yeniden çalıştır.
- `op --version` ≥ 2.30 mu?

### Çalışan server hangi env'e bağlı?

```bash
# Dev sırasında:
curl http://localhost:5173/api/dev/whoami
# → "app_env": "dev_branch" gibi cevap döner (template'in APP_ENV_NAME alanı)
```

### 1Password CLI güncellemesi

```bash
brew upgrade 1password-cli
```

### Vercel preview'da env var eksik

- Supabase branching aktif mi kontrol et
- Vercel → Settings → Environment Variables → Preview scope'unda key var mı
- 1Password'dan elden taşıman gerekebilir (henüz native sync yok)
