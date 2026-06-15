---
name: vercel-workflow
description: Vercel Workflow SDK ile durable, resumable workflow yazma. "use workflow" ve "use step" directive'leri, serialization kuralları, sleep, hook, retry, batch pattern'ları. Workflow oluşturma, step yazma, hata ayıklama, ve SvelteKit entegrasyonu. Bu skill'i workflow yazarken, workflow debug ederken, veya "use step" "use workflow" gibi directive'ler kullanırken MUTLAKA kullan.
---

# Vercel Workflow SDK — Complete Guide

Bu projede Workflow SDK kurulu ve SvelteKit vite plugin aktif.

## Temel Kavramlar

Workflow SDK iki directive sunar:

- `"use workflow"` — fonksiyonu durable workflow yapar (pause/resume/replay)
- `"use step"` — fonksiyonu izole, retry edilebilir bir iş birimi yapar

## Kurulum (Bu Projede Zaten Yapılmış)

```bash
npm i workflow
```

`vite.config.ts`:

```typescript
import { workflowPlugin } from 'workflow/sveltekit';
export default defineConfig({
	plugins: [sveltekit(), workflowPlugin()]
});
```

## Workflow Yazma

### Basit Workflow

```typescript
import { sleep, FatalError } from 'workflow';

export async function myWorkflow(inputParam: string) {
	'use workflow';

	const result1 = await step1(inputParam);
	const result2 = await step2(result1);
	await sleep('5s'); // Compute harcamadan bekle
	const result3 = await step3(result2);

	return { result1, result2, result3 };
}

async function step1(input: string): Promise<string> {
	'use step';
	// Her step kendi bağımsız runtime'ında çalışır
	return `processed: ${input}`;
}
```

### Workflow Tetikleme (SvelteKit)

```typescript
// src/routes/api/my-endpoint/+server.ts
import { start } from 'workflow/api';
import { myWorkflow } from '../../../../workflows/my-workflow';

export const POST = async () => {
	const run = await start(myWorkflow, ['param1']);
	return json({ runId: run.runId, status: 'started' });
};
```

## KRİTİK SERİALİZASYON KURALLARI

**Bu en sık yapılan hatadır. Ezberle:**

### Step'e GEÇİRİLEBİLEN tipler:

- Primitives: `string`, `number`, `boolean`, `null`
- Plain objects: `{ key: "value", nested: { ok: true } }`
- Arrays: `[1, 2, "three"]`
- `Date` (serialize/deserialize edilir)

### Step'e GEÇİRİLEMEYEN tipler:

- **Database client'ları** (SupabaseClient, PrismaClient, Drizzle, vb.)
- **Class instance'ları** (new MyClass())
- **Functions / closures**
- **Streams, Buffers** (ReadableStream hariç — özel destek var)
- **Map, Set, WeakMap, WeakRef**
- **Circular references**

### DOĞRU Pattern — DB Client Step İçinde Oluşturulur:

```typescript
// ✅ DOĞRU: Top-level import + step içinde client oluştur
import { createClient } from '@supabase/supabase-js';

async function fetchAgents(supabaseUrl: string, supabaseKey: string) {
	'use step';
	const supabase = createClient(supabaseUrl, supabaseKey, {
		auth: { autoRefreshToken: false, persistSession: false }
	});
	const { data } = await supabase.from('agents').select('*');
	return data; // plain object array — serialize edilebilir
}
```

**NOT:** Top-level import kullan, dynamic import (`await import()`) değil. Workflow SDK top-level import'ları düzgün bundle eder.

### YANLIŞ Pattern — YAPMA:

```typescript
// ❌ YANLIŞ: client workflow scope'unda oluşturulup step'e geçiriliyor
export async function badWorkflow() {
	'use workflow';
	const supabase = createClient(url, key); // Bu workflow scope'unda
	await fetchAgents(supabase); // ❌ SupabaseClient serialize edilemez!
}
```

### DOĞRU Pattern — URL/Key Parametre Olarak Geçirilir:

```typescript
// ✅ DOĞRU: Primitives geçir, step kendi client'ını oluştursun
export async function goodWorkflow(supabaseUrl: string, supabaseKey: string) {
	'use workflow';
	const agents = await fetchAgents(supabaseUrl, supabaseKey);
	// agents = plain object array, serialize edilebilir
	for (const agent of agents) {
		await processAgent(supabaseUrl, supabaseKey, agent);
	}
}
```

## Environment Variables

**`process.env` workflow step runtime'ında ÇALIŞMAZ** — SvelteKit'in `$env` alias'ları da yok.

Çözüm: Env değerlerini `start()` çağrısında parametre olarak geçir:

```typescript
// API route'da (SvelteKit runtime — $env çalışır):
import { PUBLIC_SUPABASE_URL } from '$env/static/public';
import { SUPABASE_SERVICE_ROLE_KEY } from '$env/static/private';

const run = await start(myWorkflow, [PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY]);
```

## $lib Import'ları

**`$lib/` import'ları step içinde ÇALIŞMAZ** — step'ler standalone bundle olarak compile edilir.

Çözümler:

1. İhtiyacın olan fonksiyonu step içinde inline yaz (en güvenli)
2. Gerekli veriyi workflow scope'unda oku, step'e plain object olarak geçir
3. npm paketlerini doğrudan top-level import et (`@supabase/supabase-js`, `ai`, `@openrouter/ai-sdk-provider` vb. çalışır)

## OpenRouter Model ID Formatı

**OpenRouter model ID'leri SDK model ID'lerinden farklıdır!**

| SDK model ID (ÇALIŞMAZ)               | OpenRouter model ID (DOĞRU)  |
| ------------------------------------- | ---------------------------- |
| `anthropic/claude-haiku-4-5-20251001` | `anthropic/claude-haiku-4.5` |
| `anthropic/claude-sonnet-4-6`         | `anthropic/claude-sonnet-4`  |

OpenRouter provider `.chat()` veya callable `()` ile kullanılabilir — ikisi de aynı:

```typescript
const openrouter = createOpenRouter({ apiKey });
openrouter.chat('anthropic/claude-haiku-4.5'); // .chat() metodu
openrouter('anthropic/claude-haiku-4.5'); // callable — aynı şey
```

DB'deki `agents.model_id` alanı OpenRouter format olmalı. `callAgent()` da aynı formatı bekler.

## HMR ve Cache

**Workflow step bundle'ları vite HMR ile GÜNCELLENMEYEBİLİR.**

Workflow dosyası değiştirdikten sonra:

1. `.workflow-data/` sil
2. `.well-known/` sil
3. `node_modules/.vite/` sil
4. Dev server'ı restart et

```bash
rm -rf .workflow-data .well-known node_modules/.vite
# dev server restart
```

## Hata Yönetimi

```typescript
import { FatalError, RetryableError, getStepMetadata } from 'workflow';

async function riskyStep(data: string) {
	'use step';
	const { attempt } = getStepMetadata();

	try {
		const result = await externalApi(data);
		return result;
	} catch (err) {
		if (attempt < 3) {
			// Otomatik retry (varsayılan davranış — throw yeterli)
			throw new Error('Retryable: ' + err.message);
		}
		// 3 denemeden sonra pes et
		throw new FatalError('Gave up after 3 attempts: ' + err.message);
	}
}

// Kontrollü retry süresi:
throw new RetryableError('Rate limited', { retryAfter: '5s' });
```

## Kontrol Akışı Pattern'ları

### Paralel Step'ler

```typescript
export async function parallelWorkflow() {
	'use workflow';

	// Promise.all ile paralel çalıştır
	const [a, b, c] = await Promise.all([stepA(), stepB(), stepC()]);

	return { a, b, c };
}
```

### Promise.race

```typescript
const fastest = await Promise.race([
	slowStep(), // 10 saniye
	fastStep() // 2 saniye — bu kazanır
]);
```

### Background + Foreground

```typescript
// Arka planda başlat
const backgroundPromise = longRunningStep();

// Ön plandaki işi yap
const foreground = await quickStep();

// Arka plan bitene kadar bekle
const background = await backgroundPromise;
```

### Batch Processing

```typescript
import chunk from 'lodash.chunk';

export async function batchWorkflow(items: string[]) {
	'use workflow';

	const chunks = chunk(items, 5); // 5'erli grupla

	for (const batch of chunks) {
		// Her item ayrı step — biri patlarsa diğerleri etkilenmez
		await Promise.all(batch.map((item) => processItem(item)));
	}
}

async function processItem(item: string) {
	'use step';
	// ...işlem...
	return item;
}
```

## Sleep

```typescript
await sleep('500ms'); // 500 milisaniye
await sleep('5s'); // 5 saniye
await sleep('1h'); // 1 saat
await sleep('7d'); // 7 gün (!)
// Compute harcamaz — workflow suspend olur
```

## Hook (External Event Bekleme)

```typescript
import { createHook } from 'workflow';

export async function approvalWorkflow() {
	'use workflow';

	const hook = createHook<{ approved: boolean }>({
		token: 'approval-request-123'
	});

	// Workflow burada durur, external event bekler
	const payload = await hook;

	if (payload.approved) {
		await doTheWork();
	}
}
```

## CLI Komutları

```bash
# Workflow doğrula
npx workflow validate

# Transform çıktısını gör
npx workflow transform workflows/my-workflow.ts

# Web UI (local dev)
npx workflow web

# Run başlat
npx workflow start myWorkflow "arg1" "arg2"

# Run'ları listele
npx workflow inspect runs

# Run detayı
npx workflow inspect events --runId=wrun_XXX

# Health check
npx workflow health -p 5173
```

## Auth Guard — .well-known Route'ları

Workflow SDK `.well-known/workflow/v1/` route'larını kullanır. SvelteKit auth guard'dan muaf tutulmalı:

```typescript
// hooks.server.ts
const PUBLIC_ROUTES = ['/login', '/auth/callback', '/.well-known/workflow'];
```

## SvelteKit + Vercel Production Deploy — KRİTİK

SvelteKit adapter-vercel, workflow function'larını symlink olarak oluşturur (`step.func → ![-]/0.func`). Vercel Queue bu symlink'lere `experimentalTriggers` ekleyemez. Bu yüzden **post-build script** gerekli.

### Sorun

- `step.func` ve `flow.func` symlink olarak oluşuyor
- Symlink'in target'ına trigger eklemek TÜM function'ları bozar (404 on everything)
- `init()` hook ile `getWorld().start()` da çalışmaz — import hatası

### Çözüm: `scripts/inject-workflow-triggers.js`

1. Symlink'leri gerçek kopyaya çevirir (`unlinkSync` + `cpSync`)
2. Sadece `step.func` ve `flow.func`'a `experimentalTriggers` ekler
3. Diğer function'lara DOKUNMAZ

### CI Pipeline (`.github/workflows/deploy.yml`)

```yaml
- run: vercel build --prod --token=${{ secrets.VERCEL_TOKEN }}
- run: node scripts/inject-workflow-triggers.js # ← build ve deploy ARASINDA
- run: vercel deploy --prebuilt --prod --token=${{ secrets.VERCEL_TOKEN }}
```

**UYARI:** Script `npm run build`'dan DEĞİL, CI pipeline'dan çağrılır. `package.json`'daki build script'e EKLEMEYİN — `vercel build` zaten `vite build`'ı çağırır.

### YAPMA Listesi

- ❌ `experimentalTriggers`'ı tüm `.vc-config.json`'lara ekleme → site kırılır
- ❌ `init()` hook'a `getWorld().start()` ekleme → API route'lar 404 olur
- ❌ `package.json` build script'ine trigger script ekleme → çift çalışır, bozar

## Bu Projedeki Workflow Dosyaları

- `workflows/` — workflow tanımları
- `scripts/inject-workflow-triggers.js` — post-build trigger injection
- `vite.config.ts` — `workflowPlugin()` (`sveltekit()` sonra)
- `vercel.json` — cron trigger'ları
- `.well-known/workflow/v1/` — otomatik oluşturulan step/workflow route'ları (gitignore'da)
- `.workflow-data/` — local dev workflow data (gitignore'da)

## Observability

Vercel dashboard → Workflows:

- Her step'in durumu (running/completed/failed)
- Input/output verileri (Events tab)
- Return value görüntüleme
- Duration

Local dev'de: `npx workflow web` (localhost:3456)

## Maliyet (Pro Plan)

- İlk 50,000 step ücretsiz
- Aşım: $2.50 / 100K step
- Storage retention: 7 gün
- Bizim kullanım: ~$0/ay (günlük 1 cron + ara sıra manuel)
