#!/usr/bin/env bash
# Yeni migration dosyası oluşturur — ÇAKIŞMASIZ timestamp ile.
#
#   npm run db:new "agent egitme theme"
#   → supabase/migrations/<14-hane-UTC-saat><5-hane-random>_<slug>.sql
#
# NEDEN: Herkes (ve paralel agentlar) kendi branch'inde migration yaratıyor.
# Timestamp elle / yuvarlak ("...150000") seçilince farklı branch'ler aynı
# version'ı tutturuyor → paylaşılan dev DB'de biri sessizce atlanıyor → prod
# drift. Bu script GERÇEK UTC saat +
# random ekleyerek, koordinasyon olmadan benzersizlik garanti eder.
#
# KURAL: migration dosyası ASLA elle adlandırılmaz, timestamp ASLA uydurulmaz —
# yalnızca bu komutla yaratılır.
set -euo pipefail

name="${1:-}"
if [ -z "${name// /}" ]; then
  echo "Hata: migration adı gerekli." >&2
  echo 'Kullanım: npm run db:new "açıklayıcı isim"' >&2
  exit 1
fi

# slug: küçük harf → boşluk _ → sadece [a-z0-9_] → tekrarlı/baş/son _ sadeleşir
slug="$(printf '%s' "$name" \
  | tr '[:upper:]' '[:lower:]' \
  | tr ' ' '_' \
  | tr -cd 'a-z0-9_' \
  | sed -E 's/_+/_/g; s/^_+//; s/_+$//')"
if [ -z "$slug" ]; then
  echo "Hata: geçersiz isim (en az bir harf/rakam gerekli)." >&2
  exit 1
fi

dir="supabase/migrations"
mkdir -p "$dir"

# version = GERÇEK UTC saniye (14 hane) + random (5 hane) = 19 hane.
# Benzersiz (aynı saniyede iki üretim olsa bile random ayırır) + zaman-sıralı
# (14-haneli timestamp prefix sıralamayı belirler).
ts="$(date -u +%Y%m%d%H%M%S)"
file="${dir}/${ts}$(printf '%05d' "$RANDOM")_${slug}.sql"
# Astronomik olasılık ama: aynı dosya zaten varsa random'ı tazele.
while [ -e "$file" ]; do
  file="${dir}/${ts}$(printf '%05d' "$RANDOM")_${slug}.sql"
done

cat > "$file" <<SQL
-- ${slug}
-- npm run db:new ile üretildi (${ts} UTC). Timestamp OTOMATİK — ELLE DEĞİŞTİRME.
--
-- Idempotent yaz: create ... if not exists / create or replace function /
-- on conflict do ... / where not exists. Uygulamak için: supabase db push.

SQL

echo "✓ Oluşturuldu: ${file}"
echo "  → SQL'i bu dosyaya yaz, sonra commit'le. Timestamp'e dokunma."
