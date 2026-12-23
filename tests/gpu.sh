#!/usr/bin/env bash
# tests/gpu.sh V32SIM_DIR ORACLE_DIR -- COMMAND...: random drawing (gpu.py), every frame's picture against v32sim's.
# env: SEEDS (default "1 2 3")
S=$(cd "$1" && pwd); O=$(cd "$2" && pwd); shift 3
T=$(cd "$(dirname "$0")" && pwd); fail=0
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
for s in ${SEEDS:-1 2 3}; do
  d=$W/$s; mkdir -p "$d/ref" "$d/emu"
  python3 -I "$T/gpu.py" "$s" "$d" && (cd "$d" && "$O/assemble" gpu.asm -o gpu.vbin && "$O/packrom" gpu.xml -o gpu.v32) >/dev/null || { echo "seed $s: could not build"; fail=1; continue; }
  a="--fixed-clock --max-frames=250 --screenshot-at=0-248"
  "$S/bin/v32sim" -r --fast -B "$S/bios/StubBios.v32" $a --screenshot-file="$d/ref/%d.png" "$d/gpu.v32" >/dev/null 2>&1 </dev/null
  "$@" -B "$S/bios/StubBios.v32" $a --paint --screenshot-file="$d/emu/%d.png" "$d/gpu.v32" >/dev/null 2>&1
  n=0; bad=""
  for p in "$d"/ref/*.png; do n=$((n + 1)); cmp -s "$p" "$d/emu/$(basename "$p")" || bad="$bad $(basename "$p" .png)"; done
  if [ $n -gt 200 ] && [ -z "$bad" ]; then echo "seed $s: ok ($n pictures)"; else echo "seed $s: DIFFERS in$bad ($n pictures)"; fail=1; fi
done
exit $fail
