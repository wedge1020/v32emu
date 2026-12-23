#!/usr/bin/env bash
# compare.sh BASELINE_DIR -- COMMAND...: repeat baseline.sh's runs with COMMAND (v32emu-headless) and compare.
# env: BIOS and CARTS override the paths recorded in the baseline; KEEP=DIR keeps the outputs there.
set -u
[ $# -ge 3 ] && [ "$2" = -- ] || { echo "usage: $0 BASELINE_DIR -- COMMAND..." >&2; exit 2; }
T=$(cd "$(dirname "$0")" && pwd); . "$T/common.sh"
BASE=$(cd "$1" && pwd) || exit 2; shift 2
if [ -n "${KEEP:-}" ]; then mkdir -p "$KEEP"; W=$(cd "$KEEP" && pwd); else W=$(mktemp -d "${TMPDIR:-/tmp}/v32cmp.XXXXXX"); fi
fail=0 found=0 bios_env=${BIOS:-}
for b in "$BASE"/*/; do
  b=${b%/}; [ -f "$b/cart" ] || continue
  found=1 name=$(basename "$b"); d=$W/$name; rm -rf "$d"; mkdir -p "$d"
  cart=$(cat "$b/cart"); BIOS=${bios_env:-$(cat "$b/bios")}
  for c in ${CARTS:-}; do [ "$(basename "$c" .v32)" = "$name" ] && cart=$c; done
  . "$b/settings"
  python3 -I "$T/tool.py" card "$d/card.memc"
  DUMPARG=--dump=$d/ram.bin
  run_args "$d" "$BIOS" "$cart" "$b/input.txt" python3 -I "$T/tool.py" timed "$d/seconds" "$@" < /dev/null > "$d/stdout.txt" 2> "$d/stderr.txt"
  status=$?
  echo "$name:"
  if [ $status -ne 0 ]; then echo "  exit status  DIFFERS: $status (see $d/stderr.txt)"; fail=1; fi
  python3 -I "$T/tool.py" compare "$b" "$d" || fail=1
  echo "  time         $(cat "$d/seconds" 2>/dev/null) s (v32sim: $(cat "$b/seconds") s)"
done
[ $found = 1 ] || { echo "no baseline in $BASE" >&2; exit 2; }
if [ $fail = 0 ] && [ -z "${KEEP:-}" ]; then rm -rf "$W"; else echo "outputs: $W"; fi
exit $fail
