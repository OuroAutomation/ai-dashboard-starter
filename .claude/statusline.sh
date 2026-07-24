#!/usr/bin/env bash
# ai-dashboard-starter — Claude Code status line
# Reads the session JSON from stdin and prints: model · branch · context% · cost · +/- lines
# Context% = transcript's last usage block (input + cache tokens) vs the model window
# (1M for [1m] models, else 200k). Color: green <50, yellow <75, red >=75.
input="$(cat)"
printf '%s' "$input" | python3 -c '
import sys, json, os, subprocess

try:
    d = json.load(sys.stdin)
except Exception:
    print("…"); sys.exit(0)

m = d.get("model") or {}
model = m.get("display_name") or m.get("id") or "?"
model_id = (m.get("id") or "").lower()
cwd = (d.get("workspace") or {}).get("current_dir") or d.get("cwd") or ""
cost = (d.get("cost") or {}).get("total_cost_usd")
added = (d.get("cost") or {}).get("total_lines_added")
removed = (d.get("cost") or {}).get("total_lines_removed")

ctx_used = None
tpath = d.get("transcript_path")
if tpath and os.path.exists(tpath):
    last = None
    try:
        with open(tpath) as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    o = json.loads(line)
                except Exception:
                    continue
                u = (o.get("message") or {}).get("usage")
                if u:
                    last = u
    except Exception:
        pass
    if last:
        ctx_used = (last.get("input_tokens", 0)
                    + last.get("cache_read_input_tokens", 0)
                    + last.get("cache_creation_input_tokens", 0))

window = 1_000_000 if ("1m" in model_id or (ctx_used or 0) > 200_000) else 200_000
ctx_pct = (ctx_used / window * 100) if ctx_used is not None else None

branch = ""
try:
    branch = subprocess.run(["git", "rev-parse", "--abbrev-ref", "HEAD"],
                            cwd=cwd or None, capture_output=True, text=True, timeout=1).stdout.strip()
except Exception:
    pass

def col(code, s): return "\033[" + code + "m" + s + "\033[0m"
DIM, CYAN, MAG, GRN, YEL, RED = "2", "36", "35", "32", "33", "31"

parts = [col(MAG, "◆ " + model)]
if branch:
    parts.append(col(CYAN, "⎇ " + branch))
if ctx_pct is not None:
    c = GRN if ctx_pct < 50 else (YEL if ctx_pct < 75 else RED)
    parts.append(col(c, "ctx %d%% (%dk/%dk)" % (round(ctx_pct), ctx_used // 1000, window // 1000)))
if cost is not None:
    parts.append(col(DIM, "$%.3f" % cost))
if added is not None and removed is not None:
    parts.append(col(DIM, "+%d/-%d" % (added, removed)))

print(col(DIM, " · ").join(parts))
'
