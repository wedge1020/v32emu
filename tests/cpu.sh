#!/usr/bin/env bash
# cpu.sh V32SIM_DIR ORACLE_DIR -- COMMAND...: small generated programs on v32orun (stock ConsoleLogic),
# v32sim and COMMAND; compares the RAM words each leaves. The cases and generators are V32toC's tests/run.sh
# (copied into tests/cpu/). env: SEEDS (default "1 2 3"), CPU_CACHE (reference results, default tests/build/cpu).
set -u
[ $# -ge 4 ] && [ "$3" = -- ] || { echo "usage: $0 V32SIM_DIR ORACLE_DIR -- COMMAND..." >&2; exit 2; }
T=$(cd "$(dirname "$0")" && pwd)
S=$(cd "$1" && pwd) || exit 2; O=$(cd "$2" && pwd) || exit 2; shift 3
CMD=("$@")
# a relative path to the program still has to work from the work directory
for i in "${!CMD[@]}"; do case ${CMD[$i]} in -*|/*) ;; */*) CMD[$i]=$PWD/${CMD[$i]} ;; esac; done
SEEDS=${SEEDS:-1 2 3}
W=${CPU_CACHE:-$T/build/cpu}; mkdir -p "$W"; W=$(cd "$W" && pwd)
STUB=$S/bios/StubBios.v32
cp "$T"/cpu/* "$W"; cd "$W" || exit 2
# cached references are only good for the same simulator, oracle and test files
key=$(cat "$T/cpu.sh" "$T"/cpu/* "$S/bin/v32sim" "$STUB" "$O/v32orun" "$O/assemble" "$O/packrom" | cksum)
[ "$key" = "$(cat key 2>/dev/null)" ] || { rm -f ./*.v32 ./*.ref ./*.sim; echo "$key" > key; }
export V32_FIXED_TIME=1
total=0 bad=0

rom() { # rom NAME TYPE [extra-asm-flag]; keeps an existing NAME.v32
  [ -f $1.v32 ] && return
  local body='<textures /><sounds />'
  [ $2 = bios ] && body='<textures><texture path="BiosTexture.vtex" /></textures><sounds><sound path="BiosSound.vsnd" /></sounds>'
  "$O/assemble" ${3:-} $1.asm -o $1.vbin >/dev/null &&
  printf '<?xml version="1.0"?>\n<rom-definition version="1.0"><rom type="%s" title="%s" version="1.0" /><binary path="%s.vbin" />%s</rom-definition>\n' $2 $1 $1 "$body" > $1.xml &&
  "$O/packrom" $1.xml -o $1.v32 >/dev/null || { echo "$1: could not build the cartridge"; exit 2; }
}
hex() { while read -r x; do printf '%08X\n' $((x & 0xFFFFFFFF)); done; }
three() { # three NAME BIOS FRAMES ADDR COUNT
  local n=$1 bios=$2 frames=$3 addr=$4 count=$5 r=ok s=ok c=ok
  [ -s $n.ref ] || "$O/v32orun" --bios $bios --cart $n.v32 -f $frames -m $(printf 0x%X $addr),$count --fixed-time 2>&1 |
    sed -n 's/^ *MEM [0-9A-F]* = \([0-9A-F]*\).*/\1/p' > $n.ref
  # "continue" answers v32sim's stop after a CPU error
  [ -s $n.sim ] || echo continue | "$S/bin/v32sim" -r -B $bios --fast --fixed-clock --max-frames=$frames --dump=$count@$(printf 0x%X $addr) $n.v32 2>/dev/null |
    grep -E '(^| )-?[0-9]+$' | sed 's/.* //' | tail -n $count | hex > $n.sim
  rm -f $n.ram $n.emu
  "${CMD[@]}" -B $bios --fixed-clock --max-frames=$frames --dump=$W/$n.ram $n.v32 </dev/null >$n.log 2>&1 || c=DIFFERS
  [ -f $n.ram ] && python3 -I -c 'import sys,struct
a,n=int(sys.argv[2]),int(sys.argv[3])
with open(sys.argv[1],"rb") as f:
    f.seek(4*a); b=f.read(4*n)
for w in struct.unpack("<%dI"%(len(b)//4),b[:len(b)&~3]): print("%08X"%w)' $n.ram $addr $count > $n.emu
  [ "$(wc -l < $n.ref)" -eq $count ] || r=DIFFERS
  cmp -s $n.ref $n.sim || s=DIFFERS
  cmp -s $n.ref $n.emu || c=DIFFERS
  rm -f $n.ram
  printf '%-12s %-8s %-8s %-8s\n' $n $r $s $c
  total=$((total + 1))
  if [ $r$s$c != okokok ]; then bad=$((bad + 1)); fi
}

printf '%-12s %-8s %-8s %-8s\n' case v32orun v32sim command
rom errbios bios -b
pre='MOV R1, 0\nMOV BP, 0x55\n'
err() { printf "$pre$2\n" > e_$1.asm; rom e_$1 cartridge; three e_$1 "$W/errbios.v32" 20 256 6; }
err idiv  'MOV R2, 7\nIDIV R2, R1'
err fdiv  'MOV R2, 0x3F800000\nFDIV R2, R1'
err under 'MOV SP, 0x3FFFFF\nPOP R2'
err over  'MOV SP, 0\nPUSH R2'
err read  'MOV R2, [0x00400000]'
err write 'MOV [0x20000000], R2'
err port  'IN R2, 0x7FF'
err acos  'MOV R2, 0x40000000\nACOS R2'
err log   'LOG R1'
err atan2 'ATAN2 R1, R1'
err sets  'MOV R11, 9\nMOV R13, 0x3FFFFC\nSETS'
err ret   'MOV SP, 0x3FFFFF\nMOV R2, 0x20000000\nPUSH R2\nMOV SP, 0x3FFFFF\nRET'
for s in $SEEDS; do python3 -I gen.py $s 1200 > t$s.asm; rom t$s cartridge; three t$s "$STUB" 400 0 12800; done
python3 -I frames.py > frames.asm; rom frames cartridge
for n in 7 100 401; do cp frames.v32 frames$n.v32; three frames$n "$STUB" $n 256 34; done
# the same programs run from RAM
for s in $SEEDS; do python3 -I toram.py t$s.vbin > r$s.asm; rom r$s cartridge; three r$s "$STUB" 400 0 12800; done
# code rewritten while it runs; jumps to and from RAM and the ROM; fetching from bad addresses
ram() { printf "$2\n" > $1.asm; rom $1 cartridge; three $1 "$W/errbios.v32" 20 0 8192; }
ram selfmod 'MOV R12, __f\nMOV R13, 0x200000\nMOV R11, 4\nMOVS\nMOV R9, 0x200000\nCALL R9\nMOV [0x100], R0\nMOV R1, 77\nMOV [0x200001], R1\nCALL R9\nMOV [0x101], R0\nHLT\n__f:\nMOV R0, 5\nRET\nNOT R0'
ram backrom 'MOV R12, __f\nMOV R13, 0x200000\nMOV R11, 8\nMOVS\nMOV R2, __g\nMOV R9, 0x200000\nCALL R9\nMOV [0x100], R0\nHLT\n__g:\nIADD R0, 1000\nRET\n__f:\nMOV R0, 5\nCALL R2\nIADD R0, 1\nRET'
fetch() { printf "MOV R1, 0\nMOV BP, 0x55\n$2\n" > $1.asm; rom $1 cartridge; three $1 "$W/errbios.v32" 20 256 6; }
fetch f_rom  'MOV R2, 7\nJMP 0x20001000'
fetch f_ram  'MOV R2, 0x00400000\nJMP R2'
fetch f_end  'MOV R2, 9'
fetch f_call 'CALL 0x30000000'
fetch f_edge 'MOV R2, 0x4E000000\nMOV [0x3FFFFF], R2\nMOV R3, 0x3FFFFF\nJMP R3'
echo "$((total - bad)) of $total cases agree; work files in $W"
[ $bad = 0 ]
