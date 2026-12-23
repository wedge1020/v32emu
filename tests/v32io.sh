#!/usr/bin/env bash
# v32io.sh TOOLCHAIN V32IO_PROJECT V32SIM_SOURCE -- COMMAND...: keyboard, mouse, storage and serial in COMMAND
# (v32emu-headless). TOOLCHAIN has compile, assemble, packrom and include/ (the Vircon32 DevTools).
#   the cartridges of the v32io project's own test, with the emulator serving their files, terminal and TCP port
#   (and, natively, with v32dev.py serving the card's file); the keyboard events a program gets; the mouse vectors
set -u
[ $# -ge 5 ] && [ "$4" = -- ] || { echo "usage: $0 TOOLCHAIN V32IO_PROJECT V32SIM_SOURCE -- COMMAND..." >&2; exit 2; }
T=$(cd "$(dirname "$0")" && pwd); TC=$(cd "$1" && pwd); IO=$(cd "$2" && pwd); S=$(cd "$3" && pwd); shift 4
W=$(mktemp -d "${TMPDIR:-/tmp}/v32io.XXXXXX"); R=$W/roms; C=$R/carts
bash "$IO/tests/v32dev/rom/build-roms.sh" "$TC" "$IO/lib/v32dev" "$R" > "$W/build.txt" 2>&1 || { cat "$W/build.txt"; exit 2; }
cp "$IO"/lib/v32io/*.h "$R/tc/include/"
cp "$S/tests/carts/t_kbd.c" "$S/tests/examples/pad_bits.c" "$C"
for n in t_kbd pad_bits; do
  ( cd "$C" && ../tc/compile $n.c -o $n.asm && ../tc/assemble $n.asm -o $n.vbin && sed "s/serial_test/$n/g" serial_test.xml > $n.xml && ../tc/packrom $n.xml -o $n.v32 ) > "$W/build.txt" 2>&1 || { cat "$W/build.txt"; exit 2; }
done
fail=0
# the emulator as that test runs it: RUNNER BIOS CART CARD MICROSECONDS_PER_FRAME FRAMES
{ printf '#!/bin/bash\nexec 3>&1\nout=/dev/null; case "${V32DEV_CH0:-}${V32DEV_CH1:-}${V32DEV_CH2:-}${V32DEV_CH3:-}" in *serial:stdio*) out=/dev/fd/3;; *) exec </dev/null;; esac\n'
  printf '%q ' "$@"; printf '%s\n' '--exit-status --frame-us="$4" --max-frames="$5" -B "$1" -M "$3" "$2" > $out 2> "$3.log"; r=$?'
  printf 'case $r in 0) echo "RUNNER: program ended";; 2) echo "RUNNER: frame limit"; exit 3;; *) echo "RUNNER: failed ($r)"; tail -3 "$3.log"; exit 1;; esac\n'; } > "$W/runner"
chmod +x "$W/runner"; mkdir "$W/dev"
# (WebAssembly has no standard input or TCP for the cartridge's terminal: those two scenarios are left out)
python3 -I - "$IO/tests/v32dev/dev_rom_test.py" "$*" "$W/runner" "$R/bios.v32" "$C" "$W/dev" > "$W/dev.txt" 2>&1 <<'P'
import importlib.util, sys
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('dev_rom_test', sys.argv[1])
t = importlib.util.module_from_spec(spec); spec.loader.exec_module(t)
if '.js' in sys.argv[2]: t.test_console_stdio = t.test_console_tcp = lambda env: None
del sys.argv[1:3]
sys.exit(t.main())
P
r=$?
grep -E "FAIL|Error" "$W/dev.txt"; echo "v32dev:   $(tail -1 "$W/dev.txt")"; [ $r = 0 ] || fail=1
python3 -I "$T/v32io.py" "$W" "$R/bios.v32" "$C" "$IO/tests/vectors" "$@" || fail=1
[ $fail = 0 ] && rm -rf "$W" || echo "outputs: $W"
exit $fail
