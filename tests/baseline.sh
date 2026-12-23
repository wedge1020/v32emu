#!/usr/bin/env bash
# baseline.sh V32SIM_BIN OUTDIR: run the game cartridges on v32sim and keep everything they produce.
# env: CARTS (space-separated .v32 paths), BIOS, FRAMES, SHOTS. Input scripts: tests/input/NAME.txt.
set -u
[ $# -eq 2 ] || { echo "usage: $0 V32SIM_BIN OUTDIR" >&2; exit 2; }
T=$(cd "$(dirname "$0")" && pwd); . "$T/common.sh"
SIM=$1; mkdir -p "$2"; OUT=$(cd "$2" && pwd)
BIOS=${BIOS:-$T/../../StandardBios.v32}
CARTS=${CARTS:-"$T/../../HULLABAHUE.v32 $T/../../QASIRA.v32"}
fail=0
for cart in $CARTS; do
  name=$(basename "$cart" .v32); d=$OUT/$name; input=$T/input/$name.txt
  rm -rf "$d"; mkdir -p "$d"
  [ -f "$input" ] && cp "$input" "$d/input.txt" || : > "$d/input.txt"
  python3 -I "$T/tool.py" card "$d/card.memc"
  # compare.sh repeats the run from these
  printf '%s\n' "$cart" > "$d/cart"; printf '%s\n' "$BIOS" > "$d/bios"
  printf 'FRAMES=%s\nSHOTS=%s\n' "$FRAMES" "$SHOTS" > "$d/settings"
  # "continue" answers v32sim's stop after a CPU error
  DUMPARG=--dump=4194304@0
  echo continue | run_args "$d" "$BIOS" "$cart" "$d/input.txt" \
    python3 -I "$T/tool.py" timed "$d/seconds" "$SIM" -q -r --fast > "$d/dump.txt" 2> "$d/stderr.txt"
  status=$?
  python3 -I "$T/tool.py" words "$d/dump.txt" "$d/ram.bin"; rm "$d/dump.txt"
  if [ $status -ne 0 ] || [ "$(wc -c < "$d/ram.bin")" -ne 16777216 ]; then
    echo "$name: FAILED (status $status, see $d/stderr.txt)"; fail=1; continue
  fi
  python3 -I "$T/tool.py" manifest "$d"
  echo "$name: $(ls "$d"/shot-*.png | wc -l | tr -d ' ') screenshots, $(cat "$d/seconds") s, in $d"
done
exit $fail
