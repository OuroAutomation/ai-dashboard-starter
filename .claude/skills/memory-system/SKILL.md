---
name: memory-system
description: Marketing OS 2-tier memory mimarisi — episodic/semantic agent memory, pipeline memory, product memory, consolidation. Memory okuma/yazma, serialization for prompts, memory consolidation agent, ve memory-first tasarım prensipleri. Memory tablosu, CRUD fonksiyonu, veya agent'a memory ekleme/okuma işi yaparken MUTLAKA kullan.
---

# Memory System — Marketing OS

Her entity'nin memory'si var, her şey birbirine bağlı. Bu projenin temel prensibi: **Memory-First Architecture**.

## Memory Tabloları

### 1. agent_memories

Agent bazlı öğrenme ve bilgi birikimi.

| Kolon              | Tip     | Açıklama                                 |
| ------------------ | ------- | ---------------------------------------- |
| id                 | uuid    | PK                                       |
| agent_id           | uuid    | FK → agents.id (cascade)                 |
| user_id            | uuid    | FK → auth.users.id                       |
| scope              | text    | 'episodic' \| 'semantic' \| 'procedural' |
| title              | text    | 1-200 karakter                           |
| content            | text    | 1-8000 karakter                          |
| keywords           | text[]  | Arama için etiketler                     |
| importance         | integer | 1-10, default 5                          |
| source_run_id      | uuid    | Nullable, hangi run'dan geldi            |
| source_pipeline_id | uuid    | Nullable                                 |
| metadata           | jsonb   | Token sayısı, süre vb.                   |

**Scope'lar:**

- **episodic** — Kısa süreli. Her callAtomic() sonrası yazılır. "Bu run'da şunu yaptım, şu çıktı geldi." Max 5 per agent tutulur, fazlası consolidate edilir.
- **semantic** — Kalıcı. Consolidation sonrası oluşur. "DO: Bold hooks score 90+", "DON'T: Fear hooks lower brand_score." Asla silinmez.
- **procedural** — Metodoloji. "Pipeline creator her zaman 4 variation üretir." Nadiren kullanılır.

### 2. pipeline_memories

Pipeline bazlı öğrenme — run'lar arası bilgi aktarımı.

| Kolon         | Tip  | Açıklama                                                                  |
| ------------- | ---- | ------------------------------------------------------------------------- |
| pipeline_id   | uuid | FK → cp_pipelines.id                                                      |
| scope         | text | 'run_outcome' \| 'design_decision' \| 'lesson_learned' \| 'user_feedback' |
| title         | text |                                                                           |
| content       | text |                                                                           |
| source_run_id | uuid | Hangi run'dan                                                             |

**Scope'lar:**

- **run_outcome** — "Bu run 5 variation üretti, 3'ü PASS aldı."
- **design_decision** — "Bu pipeline landscape format kullanıyor çünkü..."
- **lesson_learned** — "Arabic text overflow sorununu font_size+2 ile çözdük."
- **user_feedback** — Post-run kullanıcı geri bildirimi: "Hook'lar çok agresif."

### 3. cp_product_memory

Ürün bazlı insight'lar — persona, messaging, visual bilgisi.

| memory_type       | Açıklama                  |
| ----------------- | ------------------------- |
| use_case          | Ürün kullanım senaryoları |
| persona           | Hedef kitle profilleri    |
| messaging_insight | Hangi mesajlar çalışıyor  |
| visual_insight    | Hangi görseller çalışıyor |
| general           | Genel notlar              |

## CRUD Fonksiyonları

Tümü `$lib/server/memory/index.ts`'de:

### Yazma

```typescript
import { writeAgentMemory, writePipelineMemory, writeAgentMemoryBySlug } from '$lib/server/memory';

// Agent memory yaz (ID ile)
await writeAgentMemory({
	supabase,
	agentId,
	userId,
	scope: 'episodic',
	title: 'Ran on product X',
	content: JSON.stringify(output).slice(0, 2000),
	keywords: ['strategy', 'kitup'],
	sourceRunId: runId,
	importance: 5,
	metadata: { tokens_in: 1500, tokens_out: 800 }
});

// Agent memory yaz (slug ile — extra DB round-trip)
await writeAgentMemoryBySlug({
	supabase,
	slug: 'cf-visual-critic',
	userId,
	scope: 'semantic',
	title: 'Bold hooks work well',
	content: 'DO: Bold statistic hooks consistently score 90+.',
	keywords: ['consolidated', 'cf-visual-critic'],
	importance: 7
});

// Pipeline memory yaz
await writePipelineMemory({
	supabase,
	pipelineId,
	userId,
	scope: 'user_feedback',
	title: 'User feedback on run',
	content: "Hook'lar çok agresif, daha soft olsun.",
	sourceRunId: runId,
	importance: 8
});
```

### Okuma

```typescript
import {
	getAgentMemoriesBySlug,
	getAgentMemoriesForSlugs,
	getPipelineMemories
} from '$lib/server/memory';

// Tek agent (top 5, importance DESC)
const memories = await getAgentMemoriesBySlug(supabase, 'cf-image-director', 5);

// Birden fazla agent (bulk, tek query)
const memMap = await getAgentMemoriesForSlugs(
	supabase,
	['cf-image-director', 'cf-visual-critic'],
	3
);

// Pipeline memories
const pMem = await getPipelineMemories(supabase, pipelineId, 5);
```

### Prompt'a Enjekte Etme

```typescript
import {
	serialiseAgentMemoriesForPrompt,
	serialisePipelineMemoriesForPrompt
} from '$lib/server/memory';

// Agent memories → XML block
const block = serialiseAgentMemoriesForPrompt(memMap);
// Çıktı:
// <agent_memory slug="cf-image-director">
//   [episodic, importance=7] Ran on run abc
//     Generated 3 landscape variations...
//   [semantic, importance=9] Bold hooks work
//     DO: Bold statistic hooks score 90+
// </agent_memory>

// Pipeline memories → XML block
const pBlock = serialisePipelineMemoriesForPrompt(pMem);
```

## 2-Tier Consolidation Akışı

```
Her CF Run:
  callAtomic('cf-image-director', ...)
    → writeAgentMemory(scope='episodic')  ← otomatik

  callAtomic('cf-visual-critic', ...)
    → writeAgentMemory(scope='episodic')  ← otomatik

Run Biter:
  consolidateAgentMemories()  ← fire-and-forget
    → Her agent için:
      episodic sayısı > 5 ise:
        En yeni 5'i KAL
        Geri kalanı → Memory Consolidator agent'a gönder
        Agent DO/DON'T/PATTERN kuralları çıkarır
        → writeAgentMemory(scope='semantic')
        → Eski episodic'ler SİL

Günlük Cron (04:00 UTC):
  Vercel Workflow tetiklenir
    → Aynı consolidation, kaçırılanları yakalar
```

## Memory Consolidator Agent

- **Slug**: `cf-memory-consolidator`
- **Model**: Haiku 4.5 (ucuz, hızlı)
- **Görevi**: Episodic → Semantic dönüşümü
- **Çıktı formatı**: 2-4 bullet point, DO/DON'T/PATTERN
- **DB'de kayıtlı**: Evet — system prompt UI'dan düzenlenebilir

## callAtomic Memory Entegrasyonu

`cf-runner.ts`'deki `callAtomic()` her çağrıda:

1. **Okuma**: `getAgentMemoriesBySlug(slug, 3)` — top 3 memory yükle
2. **Enjeksiyon**: `<prior_memory>` XML bloğu olarak prompt'a ekle
3. **Yazma**: Çıktıyı `scope='episodic'` olarak kaydet (skipMemory=false ise)

```typescript
const result = await callAtomic<T>(supabase, 'cf-image-director', context, {
	skipMemory: false, // default: memory oku ve yaz
	// skipMemory: true,  // DNA, translator gibi stateless agent'lar için
	episodeTitle: 'Generated 3 variations for KitUP',
	episodeKeywords: ['landscape', 'cta', 'kitup']
});
```

## Kurallar

1. **writeAgentMemory asla throw etmez** — hata console.error'a yazılır, caller etkilenmez
2. **Semantic memory asla silinmez** — sadece merge/update
3. **Episodic max 5 per agent** — fazlası consolidate edilir
4. **Memory content max 8000 karakter** — otomatik truncate
5. **Title max 200 karakter** — otomatik truncate
6. **Importance 1-10 arası** — otomatik clamp
7. **skipMemory=true** sadece stateless agent'lar için (DNA, translator, finalizer)

---

## Memory Tool (Proaktif Erişim — opt-in)

Passive memory enjeksiyonu (`<prior_memory>` bloğu) her callAtomic'te top-3 memory'yi otomatik yükler. Ama bazı agent'lar daha fazla memory'ye ihtiyaç duyabilir ya da **sorgulama** yapmak isteyebilir. Bu durumda `query_memory` tool'u açılır.

### Nasıl açılır

```typescript
await callAtomic(supabase, 'cf-visual-critic', context, {
	memoryTool: true, // ← opt-in
	pipelineId: run.pipeline_id
});
```

### Tool'un verdiği yetenekler

Agent, çalışırken şu parametrelerle memory sorgulayabilir:

| Parametre | Zorunlu | Açıklama                                     |
| --------- | ------- | -------------------------------------------- |
| `scope`   | evet    | `'pipeline'` veya `'agent'`                  |
| `search`  | hayır   | Substring match (title + content + keywords) |
| `limit`   | hayır   | 1-20 arası, default 5                        |

**Örnek çağrılar:**

```
query_memory({ scope: 'pipeline', limit: 10 })
  → Bu pipeline'ın son 10 memory'si (importance DESC)

query_memory({ scope: 'agent', search: 'bold hook' })
  → Bu agent'ın "bold hook" geçen memory'leri

query_memory({ scope: 'pipeline', search: 'arabic', limit: 3 })
  → Pipeline'da Arabic ile ilgili son 3 deneyim
```

### Ne zaman açmalı

- **cf-visual-critic** — Geçmiş fail pattern'leri aramak için (ör. "arabic text overflow" geçen lesson'lar)
- **cf-variation-strategist** — Pipeline'ın önceki variation kararlarını görmek için
- **cf-image-director** — Benzer ürün için ne çalışmıştı sorgusu

### Ne zaman açma

- **Stateless agent'lar** (DNA, translator, finalizer) — zaten `skipMemory: true`, memory'leri yok
- **Tek seferlik basit çağrılar** — Passive top-3 zaten yeter, extra tool overhead gereksiz
- **Latency-critical path'ler** — Tool call 1-2 LLM tur'u ekler

### Güvenlik

- `scope='agent'` → sadece aktif agent'ın memory'leri (başka agent'ınkini göremez)
- `scope='pipeline'` → sadece ctx'teki `pipelineId`'ye ait memory'ler
- Tool schema AI SDK v6 ile `inputSchema: z.object(...)` kullanır (v5'teki `parameters:` değil)

### Passive vs. proactive seçimi

| Durum                                   | Kullan                      |
| --------------------------------------- | --------------------------- |
| Memory küçük, sabit set                 | Passive (default)           |
| Agent farklı konularda memory arayacak  | `memoryTool: true`          |
| Memory sayısı >20 ve seçici sorgu gerek | `memoryTool: true` + search |

Default **kapalı**. Sadece critic/strategist gibi "düşünen" agent'larda aç.
