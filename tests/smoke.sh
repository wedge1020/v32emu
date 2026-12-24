#!/bin/sh
# smoke.sh [-w] BIOS PROGRAM...: a short test that needs nothing else, for every system a release is built on. PROGRAM is v32emu-headless with what runs it
# (./v32emu-headless.exe; node build/web/v32emu-headless.js). BIOS: v32sim's StubBios.v32. It plays tests/smoke/smoke.v32 for 400 frames and compares pictures, sound, all of RAM,
# the memory card and the load of each frame with tests/smoke/smoke.sums, and asks the debugger something. -w writes smoke.sums.
write=; [ "$1" = -w ] && { write=1; shift; }
bios=$1; shift
here=$(cd "$(dirname "$0")/smoke" && pwd)
T=$(mktemp -d "${TMPDIR:-/tmp}/v32emu-smoke.XXXXXX") || exit 2
trap 'rm -rf "$T"' EXIT
cp "$here/smoke.v32" "$T/" && cp "$bios" "$T/bios.v32" || exit 2
case $1 in ./*|../*|/*|?:*) p=$1 ;; *) p=$(command -v "$1") ;; esac
case $p in ./*|../*) p=$PWD/$p ;; esac
shift
set -- "$p" "$@"
# files given after the program (v32emu-headless.js) from the folder we are in now
if [ $# -gt 1 ]; then case $2 in /*|-*) ;; *) q=$PWD/$2; shift 2; set -- "$p" "$q" "$@" ;; esac; fi
cd "$T" || exit 2
{ printf 'V32-MEMC'; dd if=/dev/zero bs=1024 count=1024 2>/dev/null; } > card.memc
"$@" -B bios.v32 -M card.memc --max-frames=400 --screenshot-at=150,300,390 --screenshot-file=shot%d.png --audio=sound.wav --dump=ram.bin --frame-stats=load.csv smoke.v32 > said.txt 2>&1
status=$?
printf 'list\nprint R0\ncontinue\n' > ask.txt
"$@" -B bios.v32 --max-frames=60 --debug=ask.txt --debug-from=30 smoke.v32 > debugger.txt 2>&1
for f in load.csv debugger.txt; do tr -d '\r' < $f > x && mv x $f; done
grep -q 'R0' debugger.txt; debugger=$?
sums=$(for f in shot150.png shot300.png shot390.png sound.wav ram.bin card.memc load.csv; do [ -f $f ] && echo "$(cksum < $f) $f" || echo "missing $f"; done)
if [ -n "$write" ]; then echo "$sums" > "$here/smoke.sums"; cat "$here/smoke.sums"; exit 0; fi
bad=0
if [ "$sums" != "$(tr -d '\r' < "$here/smoke.sums")" ]; then
    bad=1; echo "smoke test: not as it should be (status $status):"
    echo "$sums" > got; tr -d '\r' < "$here/smoke.sums" | diff - got | sed 's/^/    /'; head -n 5 said.txt
fi
if [ $debugger -ne 0 ]; then bad=1; echo "smoke test: the debugger does not answer:"; head -n 5 debugger.txt; fi
[ $bad = 0 ] && echo "smoke test: all the same, $(echo "$sums" | wc -l | tr -d ' ') files, and the debugger answers"
exit $bad
