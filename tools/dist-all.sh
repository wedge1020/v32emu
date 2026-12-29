#!/bin/sh
# tools/dist-all.sh, by `make dist-all`: every package that this computer can make, into build/dist: the web pages with the IDE first, which go into all the others;
# on a Mac those for macOS, Apple silicon and Intel; and the ones for Windows and Linux with Zig (tools/cross.sh). `make archive` then puts them beside this folder.
#   TARGETS=      only these, of: web macos-arm64 macos-x86_64 windows-x86_64 windows-arm64 linux-x86_64 linux-arm64 linux-armv7-rpi, and native (this system's own: OpenBSD for instance)
#   WEBFILES=     the IDE's pages from a v32emu-VERSION-web.zip, in place of making them. WITHOUT_IDE=1: packages without them
# What does not work is said, and the others are made all the same; the end lists all of them, and is an error if one is missing. What each step said is in build/dist-all/.
set -e
cd "$(dirname "$0")/.."
MAKE=${MAKE:-make} SDL3_WEB=${SDL3_WEB:-$HOME/sdl3-web} L=build/dist-all
V=$(sed -n 's/^#define VERSION "\(.*\)".*/\1/p' host/version.h | head -n 1)
[ -n "$V" ] || { echo "dist-all: no version in host/version.h" >&2; exit 1; }
CROSS_="windows-x86_64 windows-arm64 linux-x86_64 linux-arm64 linux-armv7-rpi"
case $(uname -s) in Darwin) OWN="macos-arm64 macos-x86_64" ;; Linux) OWN= ;; *) OWN=native ;; esac
[ -n "$TARGETS" ] || TARGETS="$([ -n "$WITHOUT_IDE$WEBFILES" ] || echo web) $OWN $CROSS_"
for t in $TARGETS; do case " web native macos-arm64 macos-x86_64 $CROSS_ " in *" $t "*) ;; *) echo "dist-all: $t is none of: web native macos-arm64 macos-x86_64 $CROSS_" >&2; exit 2 ;; esac; done
case $TARGETS in *macos-*) [ "$(uname -s)" = Darwin ] || { echo "dist-all: the packages for macOS can only be made on a Mac" >&2; exit 2; } ;; esac
rm -rf $L; mkdir -p $L build/dist
DONE= BAD=0 WEBZIP=
line() { printf '    %-18s %s\n' "$1" "$2"; DONE="$DONE$(printf '    %-18s %s' "$1" "$2")
"; }
# step NAME ZIP COMMAND...: with what it says in a file. An older zip goes first, so that what is there afterwards is new
step() {
    n=$1 z=$2; shift 2; rm -f "$z"; printf '== %s (%s)\n' "$n" "$L/$n.log"; s=$(date +%s)
    if "$@" </dev/null >$L/$n.log 2>&1 && [ -f "$z" ]; then
        x=$(grep '^NOT TRIED OUT' $L/$n.log | head -n 1)
        line "$n" "$(basename "$z"), $(du -k "$z" | cut -f1) KB, $(($(date +%s) - s)) s${x:+; not tried out here}"
    else tail -n 12 $L/$n.log | cut -c1-200 | sed 's/^/      | /'; line "$n" "NOT MADE: $L/$n.log"; BAD=1; return 1; fi
}
web() {
    command -v emcc >/dev/null || { echo "no Emscripten here (emcc), or it is not on the PATH"; return 1; }
    [ -f "$SDL3_WEB/lib/libSDL3.a" ] || $MAKE sdl3-web SDL3_WEB="$SDL3_WEB" || return 1
    $MAKE web ide dist-web SDL3_WEB="$SDL3_WEB" V32REF="$V32REF" || return 1
}
package() { $MAKE release-build TARGET= CROSS="$1" MAC_ARCH="$2" SDL3= WEBFILES="$WEBZIP" WITHOUT_IDE="$WITHOUT_IDE"; }
if [ -n "$WEBFILES" ]; then WEBZIP=$WEBFILES; fi
for t in $TARGETS; do
    [ $t = web ] || continue
    step web "build/dist/v32emu-$V-web.zip" web || true
done
if [ -z "$WEBZIP$WITHOUT_IDE" ]; then
    WEBZIP=build/dist/v32emu-$V-web.zip                 # or the one that make archive has put beside this folder
    if [ ! -f "$WEBZIP" ] && [ -f "../v32emu-$V-web.zip" ]; then case " $TARGETS " in *' web '*) ;; *) WEBZIP=../v32emu-$V-web.zip ;; esac; fi
    if [ ! -f "$WEBZIP" ] && [ "$TARGETS" != web ]; then echo "dist-all: no $WEBZIP, and the other packages have the IDE in them. Make it (TARGETS=web says why it does not go), or WEBFILES=ZIP, or WITHOUT_IDE=1" >&2; exit 1; fi
fi
for t in $TARGETS; do
    z=build/dist/v32emu-$V-$t.zip
    case $t in
        web) ;;
        native) z=build/dist/v32emu-$V-$(uname -s | tr A-Z a-z)-$(uname -m | sed 's/^aarch64$/arm64/; s/^amd64$/x86_64/; s/^armv7.*/armv7-rpi/').zip; step native "$z" package "" "" || true ;;
        macos-*) step $t "$z" package "" ${t#macos-} || true ;;
        *) if ! ${ZIG:-zig} version >/dev/null 2>&1; then line $t "NOT MADE: no Zig here (brew install zig; or pip install ziglang, and ZIG='python3 -m ziglang')"; BAD=1; else step $t "$z" package $t "" || true; fi ;;
    esac
done
printf '\nv32emu %s, in build/dist:\n%s' "$V" "$DONE"
if [ $BAD = 0 ]; then echo "make archive puts them beside this folder"; else echo "dist-all: not all of them were made. make archive takes those that were" >&2; exit 1; fi
