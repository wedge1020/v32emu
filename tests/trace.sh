#!/usr/bin/env bash
# tests/trace.sh V32SIM_DIR [CART_DIR] -- COMMAND...
#
# V32TRACE: run v32sim and COMMAND (v32emu-headless) with the same options and compare PREFIX.traps.txt,
# .blocks.txt and .trace.txt (dates, paths and the "Written by" line masked).
#   V32SIM_DIR  a built v32sim tree (bin/v32sim, bios/StubBios.v32; V32BIOS overrides the BIOS)
#   CART_DIR    also run every *.v32 there (with its .v32trace.meta and .labels.txt beside it).  Optional per
#               cart: STEM.input, STEM.input2 (V32_INPUT scripts), STEM.frames (default 600).  A meta with
#               `skiptrap` gets a second run with --v32trace-continue.
# KEEP=DIR keeps the outputs.  One line per case; exit 1 on any difference.
set -u
usage() { sed -n '2,11p' "$0" >&2; exit 2; }
[ $# -ge 3 ] || usage
SIMDIR=$(cd "$1" && pwd) || exit 2; shift
CARTS=''
if [ "$1" != -- ]; then CARTS=$(cd "$1" && pwd) || exit 2; shift; fi
[ "${1:-}" = -- ] || usage
shift
[ $# -ge 1 ] || usage
SIM=$SIMDIR/bin/v32sim
BIOS=${V32BIOS:-$SIMDIR/bios/StubBios.v32}
[ -x "$SIM" ] && [ -f "$BIOS" ] || { echo "trace.sh: no $SIM or no $BIOS" >&2; exit 2; }
if [ -n "${KEEP:-}" ]; then mkdir -p "$KEEP"; W=$(cd "$KEEP" && pwd)
else W=$(mktemp -d) || exit 2; trap 'rm -rf "$W"' EXIT; fi

# ---- the self-made cartridge ---------------------------------------------------------------------------------
# Each frame R1 += 1, copied to RAM 100 (inputclock) and 101 (series).  Gamepad 1: A = trap, B = event,
# START = CPU error (jump to the absent memory card).  Gamepad 2: A = a second event.
python3 -I - "$W" <<'PY' || { echo "trace.sh: cannot build the test cartridge" >&2; exit 2; }
import struct, sys
w = sys.argv[1]
OP = dict(WAIT=0x01, JMP=0x02, CALL=0x03, RET=0x04, JT=0x05, IGT=0x09, MOV=0x13, IN=0x17, OUT=0x18, IADD=0x26)
prog, labels, fixups = [], {}, []
def ins(op, dst=0, src=0, mode=0, imm=None, port=0):
    x = (OP[op] << 26) | (dst << 21) | (src << 17) | (mode << 14) | port
    if imm is None: prog.append(x); return
    prog.append(x | 0x02000000)
    if isinstance(imm, str): fixups.append((len(prog), imm)); imm = 0
    prog.append(imm)
def L(n): labels[n] = len(prog)
def button(port, target):                       # jump to target while the button is held
    ins("IN", dst=0, port=port); ins("IGT", dst=0, imm=0); ins("JT", dst=0, imm=target)

L("_start"); ins("MOV", dst=1, imm=0)
L("_b0_100"); ins("IADD", dst=1, imm=1)
ins("MOV", src=1, mode=5, imm=0x100)            # mov [100], R1
ins("MOV", src=1, mode=5, imm=0x101)
ins("MOV", dst=2, src=1, mode=1)
button(0x407, "_b0_200")                        # A
button(0x406, "_evtb")                          # Start -> (below) CPU error
button(0x408, "_b0_300")                        # B
ins("OUT", src=0, port=0x400, imm=1)            # select gamepad 2
ins("IN", dst=3, port=0x407)
ins("OUT", src=0, port=0x400, imm=0)
ins("IGT", dst=3, imm=0); ins("JT", dst=3, imm="_b0_400")
L("_b0_500"); ins("WAIT"); ins("JMP", imm="_b0_100")
L("_b0_200"); ins("JMP", imm="_trap")           # a block that leads into the trap
L("_evtb"); ins("JMP", imm=0x30000000)
L("_b0_300"); ins("CALL", imm="_evt"); ins("JMP", imm="_b0_500")
L("_b0_400"); ins("CALL", imm="_evt2"); ins("JMP", imm="_b0_500")
L("_evt"); ins("RET")
L("_evt2"); ins("RET")
L("_trap"); ins("WAIT"); ins("JMP", imm="_trap")
L("_skip"); ins("WAIT"); ins("JMP", imm="_b0_100")
for i, n in fixups: prog[i] = 0x20000000 + labels[n]

vbin = b"V32-VBIN" + struct.pack("<I", len(prog)) + struct.pack("<%dI" % len(prog), *prog)
hdr = b"V32-CART" + struct.pack("<II", 1, 0) + b"v32trace test".ljust(64, b"\0")
hdr += struct.pack("<IIII", 1, 0, 0, 0) + struct.pack("<IIIIII", 128, len(vbin), 128 + len(vbin), 0, 128 + len(vbin), 0)
h = 2166136261
for x in prog: h = ((h ^ x) * 16777619) & 0xFFFFFFFF
base = ("format 2\nwords %d\nfnv1a %08X\narch test\ntrap _trap\nblock _b%%x_%%x\n"
        "event beta _evt\nevent pad2 _evt2\nregister r1 R1 volatile\nregister r2lo R2 FF volatile\n"
        "capture kind 101 1 volatile\nseries frames 101\ninputclock 100\n") % (len(prog), h)
for stem, meta in (("resume", base + "resume _start\n"),
                   ("skip", base + "resume\nskiptrap _skip\n"),
                   ("stale", base.replace("words ", "words 1") + "resume\n")):
    open("%s/%s.v32" % (w, stem), "wb").write(hdr.ljust(128, b"\0") + vbin)
    open("%s/%s.v32trace.meta" % (w, stem), "w").write(meta)
    open("%s/%s.labels.txt" % (w, stem), "w").write("".join(
        "0x%08X %s\n" % (0x20000000 + a, n) for n, a in sorted(labels.items(), key=lambda t: t[1])))
PY

mask() {   # mask FILE RUNDIR CARTDIR
    python3 -I - "$1" "$2" "$3" "$BIOS" <<'PY'
import os, re, sys
path, run, carts, bios = sys.argv[1:]
t = open(path, "rb").read().decode("utf-8", "replace")
for a, b in ((run, "RUN"), (bios, os.path.basename(bios)), (carts, "CARTS")):
    for p in (a, os.path.realpath(a)) if os.path.isabs(a) else (a,):
        t = t.replace(p, b)
t = re.sub(r"(?m)^# Written by .*$", "# Written by X", t)
t = re.sub(r"(?m)^session: started .*?;", "session: started X;", t)
t = re.sub(r"\d{4}-\d\d-\d\d[ T_]\d\d:\d\d:\d\d", "DATE", t)
sys.stdout.write(t)
PY
}

fail=0
differs() { echo "DIFFERS $1"; fail=1; }
# run_case NAME CARTDIR STEM FRAMES INPUT INPUT2 [EXTRA-OPTION]
run_case() {
    name=$1; dir=$2; stem=$3; frames=$4; in1=$5; in2=$6; extra=${7:-}
    a=$W/out/$name/sim; b=$W/out/$name/cmd
    rm -rf "$a" "$b"; mkdir -p "$a" "$b"
    for side in "$a" "$b"; do
        (
            set -- -B "$BIOS" --max-frames="$frames" --fixed-clock --seed=1
            [ -z "$in1" ] || set -- "$@" --input="$in1"
            [ -z "$in2" ] || set -- "$@" --input2="$in2"
            [ -z "$extra" ] || set -- "$@" "$extra"
            set -- "$@" --v32trace="$side/o" "$dir/$stem.v32"
            if [ "$side" = "$a" ]; then "$SIM" -r --fast "$@"
            else eval 'run_cmd "$@"'; fi
        ) < <(yes continue | head -50) >"$side/stdout" 2>"$side/stderr"
        echo $? >"$side/status"
    done
    if [ "$name" = stale-meta ]; then   # v32sim records nothing when the meta is from another build
        if [ -e "$a/o.trace.txt" ] || [ -e "$b/o.trace.txt" ] || ! grep -q 'another build' "$b/stderr"; then
            differs "$name: expected no report and the 'another build' note from both"; head -5 "$b/stderr" | sed 's/^/    /'
        else echo "ok      $name"; fi
        return
    fi
    if [ ! -s "$a/o.trace.txt" ]; then
        differs "$name: v32sim wrote no report: $(head -3 "$a/stderr")"; return
    fi
    for f in traps blocks trace; do
        fa=$a/o.$f.txt; fb=$b/o.$f.txt
        [ -e "$fa" ] || [ -e "$fb" ] || continue
        if [ ! -e "$fa" ]; then differs "$name: $f.txt only from COMMAND"; return; fi
        if [ ! -e "$fb" ]; then
            differs "$name: no $f.txt from COMMAND (exit $(cat "$b/status"))"; head -5 "$b/stderr" | sed 's/^/    /'; return
        fi
        mask "$fa" "$a" "$dir" >"$a/$f.masked"
        mask "$fb" "$b" "$dir" >"$b/$f.masked"
        if ! cmp -s "$a/$f.masked" "$b/$f.masked"; then
            differs "$name: $f.txt (< v32sim, > COMMAND)"
            diff "$a/$f.masked" "$b/$f.masked" | head -8 | cut -c1-200 | sed 's/^/    /'
            return
        fi
    done
    echo "ok      $name"
}
# the COMMAND words, kept in a function so that run_case's own "set --" cannot lose them
cmdq=''
for word in "$@"; do cmdq="$cmdq $(printf '%q' "$word")"; done
eval "run_cmd() { $cmdq \"\$@\"; }"

A='A@10-12,A@150-152,A@290-292,A@430-432'
run_case trap-restart  "$W" resume 520 "$A" ''
run_case trap-norestart "$W" resume 200 "$A" '' --v32trace-norestart
run_case skiptrap-continue "$W" skip 200 'A@10-10,B@20-25,A@40-40,B@50-50,A@70-90' '' --v32trace-continue
run_case skiptrap-off  "$W" skip 200 'A@10-12' ''
run_case event-input   "$W" resume 120 'B@10-12,B@30-30,UP+B@50-60,LEFT@70-75' 'A@20-22,A@80-90'
run_case cpu-error     "$W" resume 80 'B@5-5,START@20-22' ''
run_case series-clock  "$W" resume 300 '' ''
run_case stale-meta    "$W" stale 60 'A@10-12,B@20-20' ''

if [ -n "$CARTS" ]; then
    for cart in "$CARTS"/*.v32; do
        [ -f "$cart" ] || { echo "trace.sh: no *.v32 in $CARTS" >&2; exit 2; }
        stem=$(basename "$cart" .v32); frames=600; in1=''; in2=''
        [ ! -f "$CARTS/$stem.frames" ] || frames=$(cat "$CARTS/$stem.frames")
        [ ! -f "$CARTS/$stem.input" ] || in1=$(cat "$CARTS/$stem.input")
        [ ! -f "$CARTS/$stem.input2" ] || in2=$(cat "$CARTS/$stem.input2")
        run_case "$stem" "$CARTS" "$stem" "$frames" "$in1" "$in2"
        if grep -q '^skiptrap ' "$CARTS/$stem.v32trace.meta" 2>/dev/null; then
            run_case "$stem-continue" "$CARTS" "$stem" "$frames" "$in1" "$in2" --v32trace-continue
        fi
    done
fi
exit $fail
