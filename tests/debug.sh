#!/usr/bin/env bash
# debug.sh V32SIM_BUILT TOOLCHAIN BASELINE -- COMMAND...: v32sim's debugger inside COMMAND (v32emu-headless) against v32sim.
#   the same commands to both, the same answers; and two games that change from one CPU to the other and back while they run.
# V32SIM_BUILT: the v32sim this was built with, bin/v32sim included. TOOLCHAIN: has v32as
set -u
[ $# -ge 5 ] && [ "$4" = -- ] || { echo "usage: $0 V32SIM_BUILT TOOLCHAIN BASELINE -- COMMAND..." >&2; exit 2; }
S=$(cd "$1" && pwd); PATH=$(cd "$2" && pwd):$PATH; BASE=$(cd "$3" && pwd); shift 4
W=$(mktemp -d "${TMPDIR:-/tmp}/v32dbg.XXXXXX"); fail=0
cp "$S"/tests/src/{bench.asm,bench.lua,fact.lua} "$W"
( cd "$W" && v32as -g bench.asm -o bench.vbin && v32as -b "$S/tests/gaps/bios.asm" -o bios.vbin ) > /dev/null || exit 2
python3 -I "$S/tests/mkcart.py" "$W/bench.vbin" "$W/bench.v32"; python3 -I "$S/tests/mkcart.py" --bios "$W/bios.vbin" "$W/bios.v32"
same() {                               # same NAME < COMMANDS
  cat > "$W/$1.txt"
  ( cd "$W" && timeout 60 "$S/bin/v32sim" --fast -B bios.v32 bench.v32 < "$1.txt" 2>&1 | sed -e '1,3d' -e '/^-----*$/,$d' | grep -v '^v32sim> quit$' > "$1.want" )
  ( cd "$W" && timeout 60 "${CMD[@]}" -B bios.v32 --debug="$1.txt" bench.v32 2>&1 | sed '/^-----*$/,$d' | grep -v '^v32sim> quit$' > "$1.got" )
  if cmp -s "$W/$1.want" "$W/$1.got"; then echo "ok      $1 ($(wc -l < "$W/$1.want") lines)"; else echo "DIFFERS $1"; diff "$W/$1.want" "$W/$1.got" | head -8; fail=1; fi
}
CMD=("$@"); [ -x "${CMD[0]}" ] && CMD[0]=$(realpath "${CMD[0]}"); for i in "${!CMD[@]}"; do case ${CMD[$i]} in *.js) CMD[$i]=$(realpath "${CMD[$i]}");; esac; done
same step <<'C'
step

next
s
next
backtrace
print R0
print SP
x SP 4
display R1
step
step
undisplay 0
step
inventory
no such command
quit
C
same source <<'C'
set mode = src
break bench.lua:8
break fact.lua:3
break
continue
list
step
step
next
backtrace
up
locals
finish
unbreak 0
continue
bt
until
tbreak bench.lua:12
continue
step
quit
C
same watch <<'C'
watch SP < 0x003FFFF8
watchlist
continue
continue
unwatch 0
set R5 = 0x1234
print R5
set [0x100] = 77
print [0x100]
label 0x20000000 START
label
break START
asm mov R3, 42
print R3
run 3
print TIM_FrameCounter
stats
save state.v32s
run 5
print TIM_FrameCounter
restore state.v32s
print TIM_FrameCounter
quit
C
same errors <<'C'
set errorchk = true
set IP = 0x30000000
step
continue
set errorchk = false
continue
step
quit
C
# a game: the core's CPU, then the debugger's from frame 300 on for 200 frames, then the core's again
for b in "$BASE"/*/; do
  b=${b%/}; [ -f "$b/cart" ] || continue; n=$(basename "$b")
  args=(-B "$(cat "$b/bios")" --max-frames=900 --fixed-clock --seed=1 --frame-stats="$W/x.csv" --dump="$W/x.ram" --screenshot-at=400,600 --screenshot-file="$W/x-%d.png" --audio="$W/x.wav" "$(cat "$b/cart")")
  printf 'run 100\nstep\nstep\nrun 100\nquit\n' > "$W/game.txt"
  "${CMD[@]}" "${args[@]}" > /dev/null 2>&1; for f in "$W"/x*; do mv "$f" "$W/plain${f#"$W"/x}"; done
  "${CMD[@]}" --debug="$W/game.txt" --debug-from=300 "${args[@]}" > /dev/null 2>&1
  ok=1; for f in "$W"/plain*; do cmp -s "$f" "$W/x${f#"$W"/plain}" || { ok=0; echo "  $(basename "$f") differs"; }; done
  [ $ok = 1 ] && echo "ok      $n through both CPUs ($(ls "$W"/plain* | wc -l) files)" || { echo "DIFFERS $n"; fail=1; }
  [ $ok = 1 ] && rm -f "$W"/plain* "$W"/x*
done
[ $fail = 0 ] && rm -rf "$W" || echo "outputs: $W"
exit $fail
