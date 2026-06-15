---
name: agent-framework
description: Marketing OS atomic agent mimarisi — agent tanımları, callAtomic pattern, skill/connector/memory ilişkileri, model fallback, batch processing, cf-runner pipeline orchestration. Yeni agent oluştururken, agent'a skill/connector eklerken, pipeline phase yazarken, veya agent davranışını debug ederken MUTLAKA kullan.
---

# Agent Framework — Marketing OS

## Mimari Genel Bakış

Her agent atomic bir birim: tek bir iş yapar, memory'si var, skill'leri var, connector'ları var.

```
Agent (DB: agents tablosu)
├── Skills (DB: agent_skills → agent_skill_definitions)
│   ├── Knowledge skills — prompt'a bilgi enjekte eder
│   └── Executable skills — tool olarak çalışır
├── Connectors (DB: agent_connectors)
│   └── MCP servers, REST API, webhook, OAuth
├── Memories (DB: agent_memories)
│   ├── Episodic — kısa süreli run kayıtları
│   └── Semantic — kalıcı öğrenilmiş kurallar
└── System Prompt (DB: agents.system_prompt)
```

## Agents Tablosu

| Kolon          | Tip     | Açıklama                                                   |
| -------------- | ------- | ---------------------------------------------------------- |
| slug           | text    | Unique identifier (cf-image-director)                      |
| name           | text    | Display name                                               |
| type           | text    | creative_production \| analytics \| custom                 |
| kind           | text    | worker \| planner                                          |
| system_prompt  | text    | Agent'ın ana talimatı                                      |
| model_provider | text    | anthropic \| gemini                                        |
| model_id       | text    | anthropic/claude-sonnet-4-6, google/gemini-3-flash-preview |
| max_tokens     | int     | LLM output limiti                                          |
| temperature    | numeric | 0.0-1.0                                                    |
| avatar_emoji   | text    | UI'da gösterilen emoji                                     |

## Mevcut Agent'lar

| Slug                    | Model          | Görevi                                 |
| ----------------------- | -------------- | -------------------------------------- |
| cf-visual-dna           | Gemini 3 Flash | Reference image dekonstrüksiyon        |
| cf-variation-strategist | Sonnet 4.6     | Kaç ve ne tip variation üretileceği    |
| cf-image-director       | Sonnet 4.6     | fal.ai için image generation prompt    |
| cf-visual-critic        | Gemini 3 Flash | Üretilen görseli kritik et             |
| cf-format-finalizer     | Haiku 4.5      | Outpaint, text overlay, brand stamp    |
| cf-translator           | Sonnet 4.6     | Lokalizasyon — aynı görsel, farklı dil |
| cf-memory-consolidator  | Haiku 4.5      | Episodic → semantic memory dönüşümü    |
| ua-campaign-analyst     | Sonnet 4.6     | Kampanya analizi, KPI önerileri        |

## callAtomic — Core Pattern

`src/lib/server/creative-production/cf-runner.ts`'deki ana fonksiyon:

```typescript
const result = await callAtomic<OutputType>(
	supabase,
	'cf-image-director', // agent slug
	contextString, // görev açıklaması + input verisi
	{
		images: [url], // vision input (opsiyonel)
		toolChoice: 'auto', // auto | required | none
		runId, // memory kaydı için
		userId, // memory kaydı için
		pipelineId, // memory kaydı için
		runInstructions: brief, // kullanıcının run-specific override'ı
		skipMemory: false, // stateless agent'lar için true
		episodeTitle: 'Generated 3 variations',
		episodeKeywords: ['landscape', 'cta']
	}
);

// result.parsed — T tipinde parse edilmiş JSON çıktı
// result.raw — ham string çıktı
// result.agent — agent DB kaydı
// result.tokens — { in: number, out: number }
// result.durationMs — toplam süre
```

### callAtomic İç Akışı

```
1. Agent'ı DB'den slug ile çek
2. resolveSkillTools(agent.id) — MCP tool'larını çöz
3. resolveKnowledgeSkills(agent.id) — bilgi skill'lerini yükle
4. getAgentMemoriesBySlug(slug, 3) — top 3 memory
5. Prompt'u zenginleştir:
   a. <run_instructions> — kullanıcı override (en üst priority)
   b. <prior_memory> — agent memory XML bloğu
   c. Knowledge skill içerikleri
   d. Orijinal context
6. callAgent() — LLM çağrısı (model_id, system_prompt, enrichedPrompt)
7. JSON parse et (hata varsa retry)
8. writeAgentMemory(scope='episodic') — çıktıyı kaydet
9. return { parsed, raw, agent, tokens, durationMs }
```

### Model Fallback

```typescript
// callAtomic iç mantığı:
// 1. primary model (agent.model_id) ile dene
// 2. Başarısız → aynı model ile retry
// 3. Yine başarısız → fallback modele geç
//    Gemini ↔ Sonnet (çapraz fallback)
```

## Skill Sistemi

### Skill Tanımları (agent_skill_definitions)

| Kolon     | Açıklama                             |
| --------- | ------------------------------------ |
| slug      | Unique identifier                    |
| name      | Display name                         |
| category  | generation \| analysis \| general    |
| icon      | Lucide icon adı (Eye, Sparkles, vb.) |
| is_system | Sistem skill'i mi                    |

### Agent-Skill Bağlantısı (agent_skills)

```typescript
// Skill ekleme
POST /api/agents/{id}/skills
{ skill_key: "fal-image-generation", skill_type: "executable", definition_id: "uuid" }

// Skill çıkarma
DELETE /api/agents/{id}/skills/{skillId}
```

### Skill Tipleri

**Knowledge** — Prompt'a bilgi ekler, tool olarak çalışmaz:

- `ad-design-rules` — Safe zone, kontrast, platform boyutları
- `ad-platform-policy` — Meta & TikTok reklam politikaları
- `ua-metrics-glossary` — ROAS, CPP, CTR tanımları

**Executable** — MCP tool olarak çağrılabilir:

- `fal-image-generation` — fal.ai gorsel üretimi
- `fal-image-edit` — fal.ai gorsel düzenleme
- `gemini-creative-analysis` — Gemini vision analiz

## Connector Sistemi

### Connector Tipleri

- `mcp_server` — Model Context Protocol (fal.ai, Gemini MCP)
- `rest_api` — HTTP REST endpoint
- `webhook` — Gelen webhook
- `oauth` — OAuth 2.0 akışı

### MCP Connector Kullanımı

```typescript
// callAtomic içinde otomatik çözülür:
const tools = await resolveSkillTools(supabase, agent.id);
// → agent_connectors tablosundan MCP endpoint çek
// → createMCPClient ile bağlan
// → tool'ları agent'a expose et
```

Tek bir MCP endpoint (ör. fal.ai) birden fazla agent'a bağlanabilir. UI'da gruplandırılır.

## CF Pipeline Akışı

```
                    ┌─────────────┐
                    │  Run Start  │
                    └──────┬──────┘
                           │
                    ┌──────▼──────┐
                    │  Visual DNA │ (Gemini 3 Flash + vision)
                    │  skipMemory │
                    └──────┬──────┘
                           │
                    ┌──────▼──────┐
                    │  Strategist │ (Sonnet 4.6)
                    │  + pipeline │
                    │    memory   │
                    └──────┬──────┘
                           │
              ┌────────────┼────────────┐
              ▼            ▼            ▼
         ┌─────────┐ ┌─────────┐ ┌─────────┐
         │Director │ │Director │ │Director │  (parallel, batch=3)
         │+Generate│ │+Generate│ │+Generate│
         └────┬────┘ └────┬────┘ └────┬────┘
              │            │            │
              ▼            ▼            ▼
         ┌─────────┐ ┌─────────┐ ┌─────────┐
         │ Critic  │ │ Critic  │ │ Critic  │  (parallel, batch=5)
         └────┬────┘ └────┬────┘ └────┬────┘
              │            │            │
              └────────────┼────────────┘
                           │
                    ┌──────▼──────┐
                    │  Finalizer  │ (Haiku 4.5)
                    │  skipMemory │
                    └──────┬──────┘
                           │
                   (if languages)
                    ┌──────▼──────┐
                    │ Translator  │ (Sonnet 4.6)
                    │  skipMemory │
                    └──────┬──────┘
                           │
                    ┌──────▼──────┐
                    │Consolidation│ (fire-and-forget)
                    └─────────────┘
```

## Batch Processing

```typescript
// FAL_BATCH_SIZE = 3 (paralel fal.ai çağrısı)
// LLM_BATCH_SIZE = 5 (paralel LLM çağrısı)
// batchProcess helper ile chunk'lanır:

async function batchProcess<T, R>(
	items: T[],
	batchSize: number,
	fn: (item: T) => Promise<R>
): Promise<R[]> {
	const results: R[] = [];
	for (const chunk of chunks(items, batchSize)) {
		const batch = await Promise.allSettled(chunk.map(fn));
		results.push(...batch.filter((r) => r.status === 'fulfilled').map((r) => r.value));
	}
	return results;
}
```

## Yeni Agent Oluşturma Checklist

1. **DB migration** yaz — `agents` tablosuna INSERT (ON CONFLICT slug DO UPDATE)
2. **System prompt** yaz — agent'ın görevi, çıktı formatı, kısıtlamalar
3. **Model seç** — vision gerekiyor mu? (Gemini) Ucuz/hızlı yeterli mi? (Haiku) Karmaşık reasoning? (Sonnet/Opus)
4. **Skill'leri bağla** — ihtiyacı olan knowledge ve executable skill'ler
5. **Connector'ları bağla** — MCP, REST API ihtiyacı var mı?
6. **Memory kararı** — skipMemory=true mu false mu? Stateless ise true.
7. **callAtomic ile çağır** — cf-runner veya ilgili orchestrator'dan
8. **Output tipini tanımla** — TypeScript type/interface
9. **Test et** — gerçek run ile çalıştır, memory yazıldı mı kontrol et

## API Endpoints

```
GET    /api/agents                          — Tüm agent'lar
GET    /api/agents/[id]                     — Agent detay
PUT    /api/agents/[id]                     — Agent güncelle
GET    /api/agents/[id]/connectors          — Agent connector'ları
POST   /api/agents/[id]/connectors          — Connector ekle
DELETE /api/agents/[id]/connectors/[cid]    — Connector sil
GET    /api/agents/[id]/skills              — Agent skill'leri
POST   /api/agents/[id]/skills              — Skill ekle
PUT    /api/agents/[id]/skills/[sid]        — Skill güncelle
DELETE /api/agents/[id]/skills/[sid]        — Skill sil
GET    /api/agents/skill-catalog            — Tüm kullanılabilir skill'ler
POST   /api/agents/consolidate              — Memory consolidation tetikle
```

## skills/ Filesystem (source of truth)

Knowledge skill'lerin **authoritative kaynağı** repo root'taki `skills/` klasörüdür. Her skill `skills/{slug}/SKILL.md` dosyası:

```
---
name: ad-design-rules
description: Safe zone, renk kontrasti, karakter buyuklugu, ...
category: general
icon: Sparkles
---

# Skill içeriği (markdown)
```

### Sync akışı

- Dosyaları düzenle → `npm run skills:sync` → DB (`agent_skill_definitions`) upsert
- Script: `scripts/sync-skills.ts` (Node `--env-file=.env --experimental-strip-types`)
- Runtime'da workflow hâlâ DB'den okur (sandbox fs erişimi kısıtlı)
- Git version control → code review → deploy akışı

### Skill eklerken

1. `skills/{slug}/SKILL.md` oluştur (frontmatter + gövde)
2. `npm run skills:sync` çalıştır
3. `agent_skills` tablosuna bağla (UI'dan veya SQL): `{ agent_id, skill_definition_id, skill_key, skill_type: 'knowledge', is_enabled: true }`

## Progressive Disclosure (opt-in)

`callAtomic` default: skill içeriğinin tamamını system_prompt'a enjekte eder (passive).

Opt-in: `opts.progressiveSkills: true` → sadece slug + name + description metadata enjekte edilir, ajan `read_skill(slug)` tool'unu çağırarak ihtiyaç anında tam içeriği pull eder. Token tasarrufu + "skill kullanılıp kullanılmadı" görünür.

```ts
const result = await callAtomic(supabase, openrouterKey, 'cf-image-director', ctx, {
	progressiveSkills: true, // metadata inject + read_skill tool
	memoryTool: true // query_memory tool
	// ...
});
```

**Rollout stratejisi:** Önce tek agent (director) için aç, cost/latency + çıktı kalitesini ölç, sonra yay.

## Memory Tool (opt-in)

`opts.memoryTool: true` → agent'a `query_memory({ scope, search?, limit? })` tool'u verilir:

- `scope: 'pipeline'` → `pipeline_memories` (run outcomes, user feedback)
- `scope: 'agent'` → `agent_memories` (episodic + semantic, BU agent için)
- Sonuç importance DESC + created_at DESC sıralı
- `search` ILIKE ile title/content üstünde çalışır
- `limit` 1-20, default 5

Passive inject (prior_memory + pipelineMemoryBlock) devam eder — memory tool onun ÜZERINE geçici dinamik query yapar.
