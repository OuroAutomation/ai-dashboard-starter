#!/usr/bin/env bash
# preflight-write.sh — ai-dashboard-starter migration-discipline guard (Write tool)
#
# Claude Code PreToolUse(Write) hook olarak çalışır. Agent'ın `supabase/migrations/*.sql`
# dosyasını ELLE (Write ile, yoktan) yaratmasını engeller. Migration dosyaları YALNIZ
# `npm run db:new "<ad>"` ile oluşturulmalı — o script çakışmasız (gerçek UTC + random)
# timestamp üretir. Agent'lar kafadan yuvarlak timestamp (…150000) atınca paralel
# branch'lerde çakışıyor → migration sessizce atlanıyor → prod drift.
#
# NEDEN HOOK: CLAUDE.md/skill kuralı pasiftir; agent dosyayı Write'larken kuralı
# okumadan ezberden timestamp atıyor. Hook eylemi KESER → agent db:new'e zorlanır.
#
# Exit 2 → Write BLOKLANIR, stderr Claude'a feedback olarak döner.
# Bypass: BYPASS_DISCIPLINE=1 (yalnız acil + açık kullanıcı onayıyla).
#
# stdin: Claude Code PreToolUse JSON event (tool_input.file_path).
set -uo pipefail

# Event'i oku (stdin yoksa ilk arg = path — manuel test için).
if [ -t 0 ]; then
  FILE_PATH="${1:-}"
else
  EVENT_JSON="$(cat)"
  if command -v jq >/dev/null 2>&1; then
    FILE_PATH="$(printf '%s' "$EVENT_JSON" | jq -r '.tool_input.file_path // empty')"
  else
    # jq yoksa best-effort string extract (tipik Claude Code payload'ları için)
    FILE_PATH="$(printf '%s' "$EVENT_JSON" | sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)"
  fi
fi

# Path yoksa / bypass açıksa → izin ver
[ -z "${FILE_PATH:-}" ] && exit 0
[ "${BYPASS_DISCIPLINE:-0}" = "1" ] && exit 0

# Sadece migration dosyalarını denetle
case "$FILE_PATH" in
  *supabase/migrations/*.sql) : ;;
  *) exit 0 ;;
esac

# Var olan migration'a Write (db:new dosyayı yarattı, agent SQL dolduruyor) → İZİN VER.
# Var OLMAYAN migration'ı Write ile yoktan yaratmak → BLOK (db:new kullanılmalı).
[ -e "$FILE_PATH" ] && exit 0

base="$(basename "$FILE_PATH")"
suggest="$(printf '%s' "$base" | sed -E 's/^[0-9]+_?//; s/\.sql$//; s/_/ /g')"
[ -z "$suggest" ] && suggest="aciklayici isim"

cat >&2 <<EOF
⛔ Migration dosyasını ELLE yaratma: ${base}

Timestamp'i kafadan seçmek (örn. ...150000) paralel branch'lerde çakışıyor →
migration sessizce atlanıyor → prod drift. Migration YALNIZ şu komutla yaratılır:

  npm run db:new "${suggest}"

Bu, çakışmasız (gerçek UTC + random) bir .sql dosyası oluşturur. Sonra SQL'ini
o dosyaya yaz (Edit/Write ile — dosya artık var, hook engellemez).

(Acil bypass: komutu BYPASS_DISCIPLINE=1 ile çalıştır — yalnız kullanıcı onayıyla.)
EOF
exit 2
