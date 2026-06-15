# Agent Memory Consolidation — Marketing OS

Coordinator agent'ın sprint kapanışında 7 alt-agent (backend-dev, frontend-dev, architect, qa-reviewer, ui-ux-designer, devops, coordinator) memory'sini doldurma protokolü. AI-first SDLC'de **her oturum tabula rasa** olmasın diye kritik.

## Ne zaman tetiklenir

- **Sprint kapanışında** (her 2 hafta) — coordinator agent zorunlu çalıştırır
- **Major karar / refactor sonrası** — anlık snapshot
- **Production incident post-mortem** — qa-reviewer + devops memory'sine
- **Yeni pattern adoption** (new skill, new architectural decision) — architect memory'sine

## Neden lazım

Agent memory dosyaları (`.claude/agent-memory/<agent>/MEMORY.md` + topic dosyaları) Claude'un context window'una agent dispatch öncesi otomatik yüklenir. Boş memory = agent kendi tribal knowledge'i olmadan başlar = aynı kararlar 3 hafta sonra tekrar tartışılır.

**Mevcut durum (2026-05-26):** 7 agent'tan sadece 2'si memory kullanıyor (`ui-ux-designer`, `architect`). Geri kalan 5'i boş. Bu protokol o gap'i kapatır.

---

## Memory tipleri (her agent için)

`/Users/kitupkadir/.claude/projects/-Users-kitupkadir-Desktop-marketing-os/memory/MEMORY.md` formatından adapte:

| Tip           | İçerik                                                                            | Frontmatter `metadata.type` |
| ------------- | --------------------------------------------------------------------------------- | --------------------------- |
| **user**      | Bu agent'la çalışırken kullanıcı tercihleri (Türkçe terminoloji, kısa yanıt, vs.) | `user`                      |
| **feedback**  | Düzeltme / onay alınmış pattern'ler. **Why + How to apply** zorunlu.              | `feedback`                  |
| **project**   | Aktif proje state'i, kim ne yapıyor, deadline (relative→absolute tarih)           | `project`                   |
| **reference** | Dış sistem işaretçileri (Supabase MCP, BigQuery dataset, Linear board)            | `reference`                 |

---

## Sprint kapanış akışı (coordinator agent için)

Her sprint kapanışında coordinator şunu yapar:

### 1. Sprint'in Done item'larını çek

```bash
gh project item-list 3 --owner OuroAutomation --format json --limit 200 \
  | jq -r '.items[] | select(.sprint=="Sprint N") | select(.status=="Done") |
           {title, body: .content.body, assignees, labels}'
```

### 2. Her item'ı **domain agent**'a ata + feedback memory üret

Routing tablosu:
| Domain | Owner agent | Memory dosyası path |
|---|---|---|
| Creative production / DNA / agents | `backend-dev` (server) + `frontend-dev` (UI) | `.claude/agent-memory/{agent}/feedback_<topic>.md` |
| Ads / UA Manager / BigQuery | `backend-dev` + `frontend-dev` | aynı |
| RLS / migration / schema | `architect` + `backend-dev` | aynı |
| RBAC / security / audit | `qa-reviewer` + `architect` | aynı |
| UI / component / design | `ui-ux-designer` + `frontend-dev` | aynı |
| Vercel / env / cron / CI | `devops` | aynı |
| Sprint planning / GH Projects | `coordinator` | aynı |

### 3. Memory dosyası şablonu

`.claude/agent-memory/<agent>/feedback_<topic>.md`:

```markdown
---
name: <kebab-case-slug>
description: <bir cümle özet — agent dispatch sırasında relevance scoring için kullanılır>
metadata:
  type: feedback # veya project / reference / user
  sprint: Sprint N
  added_at: YYYY-MM-DD
  related_pr: [123, 124]
  related_issue: [261]
---

# <Başlık>

## Karar / Pattern

<Net cümle ile kuralın özeti>

**Why:** <Sebebi — geçmiş incident, performans ölçümü, kullanıcı feedback'i, vs.>

**How to apply:** <Bu pattern hangi durumda devreye girer, hangi dosya/endpoint/migration tetikler>

## Örnekler

- file:line — kısa açıklama
- file:line — başka bir kullanım

## İlişkili

- Skill: [[skill-name]]
- Memory: [[other-topic]]
- PR: #N
- Sprint: Sprint X
```

### 4. `MEMORY.md` index satırı ekle

`.claude/agent-memory/<agent>/MEMORY.md`:

```markdown
# Memory Index

- [Slack pipeline patterns](feedback_slack_pipeline.md) — Vercel waitUntil + await pattern, fire-and-forget kapatma fix
- [Workflow capture protocol](feedback_workflow_capture.md) — Supabase webhook + X-Webhook-Secret + idempotency
- ...
```

> Bu dosya **agent dispatch'ten önce** otomatik context'e yüklenir. Lines after ~200 truncated olur — kısa tut.

### 5. Stale memory cleanup

Sprint kapanışında her agent için review:

- Outdated decision varsa update et (yeni karar override eski)
- Yanlış olduğu kanıtlanan feedback'i sil (ya da neden yanlış olduğunu ekle)
- Duplicate'ları birleştir

---

## İlk doldurma checklist (2026-05-26 başlangıç)

7 agent için kritik feedback/project memory'ler eklenecek. Coordinator bu PR'da değil, **bir sonraki sprint kapanışında** sistemli olarak yapacak. İlk somut adımlar:

- [x] `architect/MEMORY.md` — handover + audit dosyaları zaten taşındı (`chore/zero-risk-improvements` PR)
- [x] `qa-reviewer/MEMORY.md` — security audit feedback dosyaları başlangıç
- [ ] `backend-dev/MEMORY.md` — error monitoring + workflow capture pattern'leri (bu sprint)
- [ ] `frontend-dev/MEMORY.md` — toast + svelte 5 reactivity pattern'leri (bu sprint)
- [ ] `devops/MEMORY.md` — 1Password + Vercel + cron health pattern'leri (bu sprint)
- [ ] `coordinator/MEMORY.md` — sprint dispatch routing tablosu (bu sprint)
- [ ] `ui-ux-designer/MEMORY.md` — zaten dolu, sadece son sprint'in design kararları append'lensin

---

## Anti-pattern (yasak)

- ❌ Her conversation snippet'ını memory'ye yazma → noise. Sadece **karar / pattern** seviyesi.
- ❌ Memory'yi conversation summary olarak kullanma → MEMORY.md = index, dosyalar = atomic decision.
- ❌ Tek bir devasa dosya (5K satır) → topic-bazlı ayrı dosya, 200-500 satır cap.
- ❌ Code snippet'i memory'ye gömme → file:line referans yeter, kod codebase'de.
- ❌ Memory'ye "X başarıldı, hurra" yazma → action-able pattern olmalı.

---

## Coordinator dispatch öncesi memory load

Coordinator alt-agent'a görev atadığında, dispatch prompt'unda **otomatik**:

```
Agent: backend-dev
Task: ...

Bu task'a başlamadan önce şu memory dosyalarını oku:
- .claude/agent-memory/backend-dev/MEMORY.md (index)
- .claude/agent-memory/backend-dev/feedback_slack_pipeline.md (Slack pattern)
- .claude/agent-memory/backend-dev/feedback_workflow_capture.md (Webhook protocol)

Skill'ler:
- error-monitoring
- vercel-workflow

Önceki sprint'lerde alınan kararlar relevant ise tekrar tartışma — direkt uygula.
```

Bu yapı `coordinator.md` agent definition'ında zaten dispatch template olarak var. Memory yüklenmesi otomatik.

---

## İlgili

- `.claude/skills/github-projects/SKILL.md` — sprint kapanış protokolü (§5)
- `.claude/agents/coordinator.md` — dispatch template
- `auto memory system` (`/Users/kitupkadir/.claude/projects/.../memory/`) — kullanıcı-spesifik memory (cross-project)
