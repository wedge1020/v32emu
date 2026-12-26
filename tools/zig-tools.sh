#!/bin/sh
# tools/zig-tools.sh FOLDER TRIPLE: a C compiler and what goes with it, for another system, out of Zig (https://ziglang.org): FOLDER/TRIPLE-gcc, -ar, -ranlib, -windres and
# -strip, called like those of a usual cross-compiler, so that the Makefile and CMake know what to do with them. FOLDER is a whole path. TRIPLE as Zig says it: x86_64-windows-gnu, aarch64-linux-gnu.2.31
# (the oldest glibc that the program is to run with)... $ZIG: how Zig is called, if not zig ("python3 -m ziglang" after `pip install ziglang`).
set -e
D=$1 T=$2 Z=${ZIG:-zig}
[ -n "$T" ] || { sed -n '2,5s/^# //p' "$0"; exit 2; }
mkdir -p "$D"
tool() { printf '#!/bin/sh\n%s\n' "$2" > "$D/$T-$1"; chmod +x "$D/$T-$1"; }
# -s: no debug information, which a Linux program would else be full of. The undefined-behavior checks are Zig's own idea
tool gcc "exec $Z cc -target $T -s -fno-sanitize=undefined -Wno-unused-command-line-argument \"\$@\""
tool g++ "exec $Z c++ -target $T -s -fno-sanitize=undefined -Wno-unused-command-line-argument \"\$@\""
tool ar "exec $Z ar \"\$@\""
tool ranlib "exec $Z ranlib \"\$@\""
tool strip ":                                                  # done by -s"
# windres [-O coff] [-D...] [-I DIR] [-i] IN [-o] OUT, as zig rc
tool windres "set -e; D= I= IN= OUT=
n() { [ -z \"\$IN\" ] && IN=\$1 || OUT=\$1; }
set -f; A=
while [ \$# -gt 0 ]; do case \$1 in
    -O) shift ;; -i) shift; IN=\$1 ;; -o) shift; OUT=\$1 ;;
    -I) shift; A=\"\$A /i \$1\" ;; -I*) A=\"\$A /i \${1#-I}\" ;; -D) shift; A=\"\$A /d \$1\" ;; -D*) A=\"\$A /d \${1#-D}\" ;;
    -*) ;; *) n \"\$1\" ;; esac; shift; done
exec $Z rc /:output-format coff /:target ${T%%-*} \$A /fo \"\$OUT\" -- \"\$IN\""
