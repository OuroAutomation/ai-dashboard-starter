---
name: workflow-pipeline-build
description: Yeni pipeline workflow'u oluşturma rehberi. Vercel Workflow SDK ile SvelteKit'te pipeline yazarken uyulması gereken kurallar, dosya yapısı, serialization, MCP tool kullanımı, memory entegrasyonu, ve production deploy. Yeni pipeline eklerken, mevcut pipeline'ı düzenlerken, veya workflow debug ederken MUTLAKA kullan.
---

# Pipeline Workflow Build Guide — Marketing OS

## Dosya Yapısı

```
workflows/
├── lib/
│   ├── call-atomic.ts       — Standalone agent çağrısı (memory + MCP + LLM)
│   ├── persist-artifact.ts   — Artifact kaydet + Sharp image optimize
│   └── pipeline-helpers.ts   — Run context, pipeline memory, batch, buildContext
├── cf-image-pipeline.ts      — Image variation pipeline (aktif)
├── consolidate-memory.ts     — Memory consolidation (aktif)
└── (yeni pipeline buraya)
```

## Yeni Pipeline Oluşturma Adımları

### 1. Workflow Dosyası Yaz

```typescript
// workflows/cf-video-pipeline.ts
import { sleep, FatalError } from 'workflow';
import { createClient } from '@supabase/supabase-js';

export async function cfVideoPipeline(
	supabaseUrl: string,
	supabaseKey: string,
	openrouterKey: string,
	runId: string,
	userId: string
) {
	'use workflow';

	// Workflow scope = SADECE orchestration
	// Hiç data manipulation yapma (filter, map, vb.)
	// Her şeyi step'lere delege et

	const ctx = await loadContext(supabaseUrl, supabaseKey, runId, userId);
	const result = await processVideo(supabaseUrl, supabaseKey, openrouterKey, ctx);
	return result;
}
```

### 2. Step'ler Yaz

```typescript
async function processVideo(...args): Promise<Result> {
	'use step';

	// Step = full Node.js access
	// DB client oluştur, LLM çağır, MCP tool kullan
	// Her şeyi burada yap

	const supabase = createClient(url, key, {
		auth: { autoRefreshToken: false, persistSession: false }
	});
	const { callAtomic } = await import('./lib/call-atomic');
	const { persistArtifact } = await import('./lib/persist-artifact');

	// ... iş mantığı
}
```

### 3. Execute Endpoint'e Ekle

```typescript
// src/routes/api/creative-production/runs/[id]/execute/+server.ts
if (useWorkflow) {
	if (pipeline.kind === 'video_v1') {
		const { cfVideoPipeline } = await import('path/to/workflows/cf-video-pipeline');
		const run = await start(cfVideoPipeline, [url, key, orkKey, runId, userId]);
	} else {
		const { cfImagePipeline } = await import('path/to/workflows/cf-image-pipeline');
		const run = await start(cfImagePipeline, [url, key, orkKey, runId, userId]);
	}
}
```

### 4. DB Migration

```sql
-- Pipeline kind'a yeni tip ekle veya use_workflow flag'i koru
-- Yeni agent'lar gerekiyorsa seed migration yaz
```

## KRİTİK KURALLAR

### Workflow Scope (Sandbox)

- `"use workflow"` fonksiyonu **sandboxed VM'de** çalışır
- `.filter()`, `.map()`, `Array.isArray()` gibi array operasyonları **ÇALIŞMAZ**
- `console.log` çalışmaz
- Sadece step çağrıları ve `sleep()` kullan
- Tüm data logic'i step'lere taşı

### Step Scope (Full Access)

- `"use step"` fonksiyonu normal Node.js'te çalışır
- DB client oluştur, LLM çağır, file system eriş
- `$lib/` import'ları **ÇALIŞMAZ** — dynamic import ile `./lib/` kullan
- Her step kendi DB client'ını oluşturmalı

### Serialization

- Step'e giren ve çıkan her şey **JSON-serializable** olmalı
- SupabaseClient, MCP Tool, class instance **GEÇİRİLEMEZ**
- URL/key string olarak geç, step kendi client'ını oluştursun
- Return value plain object olmalı

### MCP Tool Kullanımı

- MCP tool resolution ve execution **aynı step'te** olmalı
- MCP response **unwrap** gerekir: `{ content: [{ type: "text", text: "{...}" }] }`
- `unwrapMCPResponse()` helper'ı kullan
- fal.ai queue pattern: submit → poll status → get result

```typescript
function unwrapMCPResponse(raw: unknown): Record<string, unknown> {
	const obj = raw as Record<string, unknown>;
	if (Array.isArray(obj?.content)) {
		for (const item of obj.content) {
			if (item.type === 'text' && typeof item.text === 'string') {
				try {
					return JSON.parse(item.text);
				} catch {}
			}
		}
	}
	return obj;
}
```

### Memory Entegrasyonu

- Memory deterministik — agent karar vermiyor, pipeline zorunlu kılıyor
- `callAtomic` otomatik: çağrı öncesi memory yükle, sonrası episodic yaz
- `skipMemory: true` sadece stateless agent'lar için (DNA, translator)
- Pipeline memory run bitince yazılır
- Consolidation ayrı workflow (cron)

### Artifact Kaydetme — cf-runner ile AYNI Output

Spec artifact content'e **variation objesini merge et**:

```typescript
content: { ...directorParsed, variation } // ← variation objesi dahil
```

UI bu field'lardan okur:

- `variation.strategy` → strateji chip'i
- `variation.focus` → başlık
- `variation.use_case` → kullanım alanı
- `variation.persona` → hedef kitle
- `variation.idea` → fikir
- `variation.briefing` → brief

Localized artifact'larda:

- `source_language` ve `target_language` content'te
- `base_image_id` metadata'da
- Asset title: `Final [EN]: focus`

### OpenRouter Model ID

- DB'deki `agents.model_id` OpenRouter format olmalı: `anthropic/claude-sonnet-4-6`
- `claude-sonnet-4-6` (prefix'siz) **ÇALIŞMAZ**
- `anthropic/claude-haiku-4-5-20251001` (SDK format) **ÇALIŞMAZ**
- Doğru: `anthropic/claude-haiku-4.5`, `anthropic/claude-sonnet-4-6`, `google/gemini-3-flash-preview`

## Production Deploy

### CI Pipeline

```yaml
- run: vercel build --prod
- run: node scripts/inject-workflow-triggers.js # symlink → real copy + triggers
- run: vercel deploy --prebuilt --prod
```

### Feature Flag

```sql
ALTER TABLE cp_pipelines ADD COLUMN use_workflow boolean DEFAULT false;
```

- `false` → eski cf-runner (fallback)
- `true` → workflow path
- Rollback = flag'i çevir

### .well-known Route'ları

`hooks.server.ts`'te auth guard'dan muaf:

```typescript
const PUBLIC_ROUTES = ['/login', '/auth/callback', '/.well-known/workflow', '/api/cron'];
```

## Mevcut Image Pipeline Step'leri

```
cfImagePipeline (workflow)
  ├── loadContext          — DB'den run, product, media, brief, pipeline memory
  ├── analyzeVisualDNA     — Gemini vision, referans dekonstrüksiyon (opsiyonel)
  ├── strategize           — Sonnet, kaç variation ne tip
  ├── directAndGenerate    — Director prompt + fal.ai MCP generate (batch 3)
  └── critiqueAndFinalize  — Critique (batch 5) + finalize + localize + critique-localized + record
```

**critiqueAndFinalize tek step** çünkü workflow sandbox'ta `.filter()` çalışmıyor. Tüm post-generate logic burada.

## Debug

```bash
npx workflow validate          # serde check
npx workflow transform file.ts # compile output
npx workflow web               # local observability UI (localhost:3456)
npx workflow inspect runs      # CLI'dan run listesi
```

HMR workflow step'lerini güncellemeyebilir:

```bash
rm -rf .workflow-data .well-known node_modules/.vite
# dev server restart
```
