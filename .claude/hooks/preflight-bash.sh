#!/usr/bin/env bash
# preflight-bash.sh — Marketing OS workflow-discipline guard
#
# Engages as Claude Code PreToolUse(Bash) hook.
# Reads JSON event from stdin (Claude Code spec), inspects tool_input.command,
# and exits with code 2 if the command matches a forbidden pattern.
# Exit 2 → command is BLOCKED, stderr is fed back to Claude as feedback.
#
# Bypass: set BYPASS_DISCIPLINE=1 in the environment of the bash command
# (only for emergencies + with explicit user consent).
#
# Tested patterns: macOS bash 3.2 (default) and bash 4+.

set -uo pipefail

# Read full JSON event from stdin
EVENT_JSON=""
if [ -t 0 ]; then
  # No stdin (manual invocation for testing) — treat first arg as the command
  CMD="${1:-}"
else
  EVENT_JSON="$(cat)"
  # Extract tool_input.command without requiring jq (use grep+sed fallback)
  if command -v jq >/dev/null 2>&1; then
    CMD="$(printf '%s' "$EVENT_JSON" | jq -r '.tool_input.command // empty')"
  else
    # Fallback: best-effort string extract (works for typical Claude Code payloads)
    CMD="$(printf '%s' "$EVENT_JSON" | sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\(.*\)".*/\1/p' | head -1)"
  fi
fi

# Empty command → allow (nothing to check)
if [ -z "${CMD:-}" ]; then
  exit 0
fi

# Bypass switch — explicit override
if [ "${BYPASS_DISCIPLINE:-0}" = "1" ]; then
  exit 0
fi
# Also accept inline BYPASS_DISCIPLINE=1 prefix in the command itself
if printf '%s' "$CMD" | grep -Eq '(^|[[:space:]])BYPASS_DISCIPLINE=1([[:space:]]|$)'; then
  exit 0
fi

block() {
  local reason="$1"
  cat >&2 <<EOF
[workflow-discipline] BLOCKED: $reason

Komut: $CMD

Bu komut .claude/hooks/preflight-bash.sh tarafından engellendi.
Kural detayı: .claude/skills/workflow-discipline/SKILL.md

Devam etmek için:
  1. Kullanıcıya gerekçe sun ve açık onay al.
  2. Onay alındıysa komutu BYPASS_DISCIPLINE=1 prefix'i ile çalıştır:
     BYPASS_DISCIPLINE=1 <komut>
EOF
  exit 2
}

# ───────────────────────────────────────────────────────────
# Pattern 1: git push to main (direct or with --force)
# ───────────────────────────────────────────────────────────
if printf '%s' "$CMD" | grep -Eq '\bgit[[:space:]]+push\b'; then
  # Match: `git push origin main`, `git push -u origin main`, `git push origin HEAD:main`
  if printf '%s' "$CMD" | grep -Eq '\bgit[[:space:]]+push\b[^|;&]*\b(origin[[:space:]]+|HEAD:)?main\b'; then
    block "git push to 'main' is forbidden — use a feature branch + PR."
  fi
  if printf '%s' "$CMD" | grep -Eq '\bgit[[:space:]]+push\b[^|;&]*--force'; then
    block "git push --force is forbidden without explicit user consent."
  fi
fi

# ───────────────────────────────────────────────────────────
# Pattern 2: 1Password (op) against a prod-like vault
# Marketing OS şu an sadece Marketing-Os-Dev vault'unu kullanır.
# İleride bir prod vault eklenirse bu pattern onu da yakalar.
# ───────────────────────────────────────────────────────────
if printf '%s' "$CMD" | grep -Eq '\bop\b[^|;&]*--vault[[:space:]]+[A-Za-z0-9_-]*[Pp]rod'; then
  block "1Password 'prod*' vault is forbidden — use Marketing-Os-Dev."
fi
if printf '%s' "$CMD" | grep -Eq 'op://[A-Za-z0-9_-]*[Pp]rod'; then
  block "1Password 'op://*Prod*' reference is forbidden — use Marketing-Os-Dev."
fi

# ───────────────────────────────────────────────────────────
# Pattern 3: supabase db reset / db push --linked (prod risk)
# ───────────────────────────────────────────────────────────
if printf '%s' "$CMD" | grep -Eq '\bsupabase[[:space:]]+db[[:space:]]+reset\b'; then
  block "'supabase db reset' wipes the local DB — confirm with user first."
fi
if printf '%s' "$CMD" | grep -Eq '\bsupabase[[:space:]]+db[[:space:]]+push\b[^|;&]*--linked'; then
  block "'supabase db push --linked' applies to remote — must go through migration PR + senior eng."
fi

# ───────────────────────────────────────────────────────────
# Pattern 4: psql against prod / destructive psql -c
# ───────────────────────────────────────────────────────────
if printf '%s' "$CMD" | grep -Eq '\bpsql\b'; then
  if printf '%s' "$CMD" | grep -Eqi '\bpsql\b[^|;&]*(prod|production)'; then
    block "psql against prod is forbidden."
  fi
  if printf '%s' "$CMD" | grep -Eqi '\bpsql\b[^|;&]*-c[[:space:]]+["'"'"'][^"'"'"']*\b(drop|truncate|delete[[:space:]]+from)\b'; then
    block "Ad-hoc psql -c with DROP/TRUNCATE/DELETE FROM is forbidden — write a migration."
  fi
fi

# ───────────────────────────────────────────────────────────
# Pattern 5: raw destructive SQL in bash (DROP / TRUNCATE)
# ───────────────────────────────────────────────────────────
if printf '%s' "$CMD" | grep -Eqi '\bDROP[[:space:]]+(TABLE|SCHEMA|DATABASE)\b'; then
  block "Raw DROP TABLE/SCHEMA/DATABASE in bash is forbidden — write a migration."
fi
if printf '%s' "$CMD" | grep -Eqi '\bTRUNCATE\b'; then
  block "Raw TRUNCATE in bash is forbidden — write a migration with explicit reasoning."
fi

# ───────────────────────────────────────────────────────────
# Pattern 6: DELETE FROM <table>; without WHERE
# ───────────────────────────────────────────────────────────
# Match a DELETE FROM <ident> followed by ; or end-of-statement WITHOUT a where
if printf '%s' "$CMD" | grep -Eqi '\bDELETE[[:space:]]+FROM[[:space:]]+[a-zA-Z_][a-zA-Z0-9_."]*[[:space:]]*(;|--|$|"|'"'"')'; then
  # Make sure there is no WHERE in the same statement
  if ! printf '%s' "$CMD" | grep -Eqi '\bDELETE[[:space:]]+FROM\b[^;]*\bWHERE\b'; then
    block "DELETE FROM <table> without WHERE is forbidden."
  fi
fi

# ───────────────────────────────────────────────────────────
# All checks passed
# ───────────────────────────────────────────────────────────
exit 0
