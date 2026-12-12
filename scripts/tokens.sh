#!/bin/sh
# Refresh src/styles/tokens.css from the design system's single source of truth,
# adi-family/design/tokens.css. Run it when the palette changes; never edit the copy.
#
#   scripts/tokens.sh [path/to/adi-family]
#
# Two blocks are left behind on purpose: the wallpapers and the floating-surface tokens
# belong to the control panel's new UI alone (DESIGN.md §8), and no other surface may use them.
set -eu
src="${1:-$HOME/adi-family}/design/tokens.css"
out="$(cd "$(dirname "$0")/.." && pwd)/src/styles/tokens.css"
[ -f "$src" ] || { echo "no tokens at $src" >&2; exit 1; }

start=$(grep -n '^/\* ---- Wallpapers' "$src" | head -1 | cut -d: -f1)
resume=$(grep -n '^\.light, \[data-theme="light"\] {$' "$src" | tail -1 | cut -d: -f1)
[ -n "$start" ] && [ -n "$resume" ] || { echo "tokens.css changed shape; update this script" >&2; exit 1; }

{
  printf '%s\n' '/* A COPY of adi-family/design/tokens.css, the single source of truth for every ADI surface.'
  printf '%s\n' '   Refresh it with scripts/tokens.sh; never edit a value here. This site is light:'
  printf '%s\n\n' '   Layout.astro puts class="light" on <html>. */'
  sed -n "1,$((start - 1))p" "$src"
  sed -n "${resume},\$p" "$src"
} > "$out"
echo "wrote $out"
