#!/bin/sh
# tools/release-build.sh, by `make release-build`: this system's package of v32emu, start to end: SDL3 built into the program, the tests, a look at what
# the program needs, the zip, and a test of what is in the zip. The release workflow runs the same script, so a package made here can stand in for one of its.
#   WEBFILES=     the IDE's pages for `v32emu --ide`: a folder, or v32emu-VERSION-web.zip of the same release. Without it `make web ide` makes them
#                 (or, where Emscripten or its SDL3 is missing, build/web is taken as it is). WITHOUT_IDE=1: a package without them
#   MAC_ARCH=     on a Mac: x86_64 or arm64, if not this Mac's own. The tests of x86_64 need Rosetta on an arm64 Mac
#   SDL3_KEEP=    where the SDL3 made for this is kept for the next time (default ~/.cache/v32emu); SDL3=PREFIX: that one, made by tools/sdl3-native.sh
#   VERSION=      what the workflow expects the version to be
# Objects go into build/release; what `make` has built is left alone.
set -e
cd "$(dirname "$0")/.."
MAKE=${MAKE:-make} CC=${CC:-cc} N=build/release
say() { printf '\n== %s\n' "$*"; }
stop() { echo "release-build: $*" >&2; exit 1; }
need() { for t in "$@"; do command -v "$t" >/dev/null || stop "$t is needed, and is not here"; done; }

V=$(sed -n 's/^#define VERSION "\(.*\)".*/\1/p' host/version.h | head -n 1)
[ -n "$V" ] || stop "no version in host/version.h"
[ -z "$VERSION" ] || [ "$VERSION" = "$V" ] || stop "host/version.h says $V, not $VERSION"
case $(uname -s) in
    Darwin) OS=macos ;; Linux) OS=linux ;; OpenBSD) OS=openbsd ;; MINGW*|MSYS*|CYGWIN*) OS=windows ;;
    *) OS=$(uname -s | tr A-Z a-z) ;;
esac
ARCH=$(uname -m | sed 's/^aarch64$/arm64/; s/^amd64$/x86_64/; s/^armv7.*/armv7-rpi/')
CMAKE_OPTIONS=
case $OS in
macos)
    ARCH=${MAC_ARCH:-$ARCH}
    case $ARCH in arm64|x86_64) ;; *) stop "MAC_ARCH is x86_64 or arm64" ;; esac
    MACOSX_DEPLOYMENT_TARGET=${MACOSX_DEPLOYMENT_TARGET:-11.0}; export MACOSX_DEPLOYMENT_TARGET
    CC="$CC -arch $ARCH"; CMAKE_OPTIONS="-DCMAKE_OSX_ARCHITECTURES=$ARCH"
    if [ "$ARCH" != "$(uname -m)" ] && ! arch "-$ARCH" /usr/bin/true 2>/dev/null; then stop "this Mac cannot run $ARCH programs, and the package is tested before it is made (on Apple silicon: softwareupdate --install-rosetta)"; fi ;;
windows)
    ARCH=$($CC -dumpmachine | cut -d- -f1 | sed 's/^aarch64$/arm64/'); CMAKE_OPTIONS="-DCMAKE_C_COMPILER=$CC" ;;
esac
NAME=${DISTNAME:-v32emu-$V-$OS-$ARCH}
[ -f "$V32SIM/core/v32core.h" ] || stop "no v32sim with core/ at V32SIM=$V32SIM"
need zip unzip
say "$NAME"
if command -v git >/dev/null && git -C . rev-parse >/dev/null 2>&1; then
    [ -z "$(git status --porcelain --untracked-files=no 2>/dev/null)" ] || echo "note: this tree has changes that are not committed"
    for d in . "$V32SIM"; do printf '%-14s %s\n' "$d" "$(git -C "$d" log -1 --format='%h %cs' 2>/dev/null || echo 'not a clone')"; done
fi

# ---- the IDE's pages, first: without them nothing else need begin
W=
if [ -z "$WITHOUT_IDE" ]; then
    say "the IDE"
    T=
    trap '[ -z "$T" ] || rm -rf "$T"' EXIT
    case $WEBFILES in
    '')
        if command -v emcc >/dev/null && [ -f "${SDL3_WEB:-$HOME/sdl3-web}/lib/libSDL3.a" ]; then $MAKE web ide V32REF="$V32REF"
        elif [ -f build/web/ide.js ]; then echo "no Emscripten or no SDL3 for it (make sdl3-web): build/web as it is"
        else stop "no pages in build/web, and nothing to make them with. WEBFILES=v32emu-$V-web.zip takes them from the release's own package; WITHOUT_IDE=1 goes without"; fi
        W=build/web ;;
    *.zip)
        T=$(mktemp -d); unzip -q "$WEBFILES" -d "$T"
        W=$(dirname "$(find "$T" -name ide.js | head -n 1)")
        case $(basename "$W") in *"$V"*) ;; *) echo "note: $WEBFILES is of another version than $V" ;; esac ;;
    *) W=$WEBFILES ;;
    esac
    [ -f "$W/ide.js" ] && [ -f "$W/embed.js" ] || stop "no ide.js and embed.js in ${WEBFILES:-$W}"
    [ -f "$W/library/library.json" ] || echo "note: without the tutorials (no library/ in $W; V32REF=DIR): the IDE will read them from the network"
fi

# ---- SDL3, into the program, so that nothing has to be installed beside it. OpenBSD has it as a package
if [ $OS = openbsd ]; then S=
elif [ -n "$SDL3" ]; then S=SDL3=$SDL3
else
    need cmake pkg-config
    if [ $OS = linux ]; then          # SDL leaves out what it finds no headers for, and says nothing
        for p in x11 xext xrandr xcursor xfixes xi wayland-client xkbcommon alsa libpulse libpipewire-0.3 libdrm gbm egl dbus-1 libudev; do pkg-config --exists $p || LACKS="$LACKS $p"; done
        [ -z "$LACKS" ] || stop "headers are missing that the package's SDL3 should have been built with:$LACKS. On Debian and Ubuntu: apt-get install \$(grep -v '^#' .github/linux-packages.txt)"
    fi
    K=${SDL3_KEEP:-$HOME/.cache/v32emu}/sdl3-$(sh tools/sdl3-fetch.sh --version)-$OS-$ARCH$MACOSX_DEPLOYMENT_TARGET
    if [ ! -f "$K/made" ]; then
        say "SDL3, once, into $K"
        rm -rf build/sdl-src "$K"; sh tools/sdl3-fetch.sh build/sdl-src
        sh tools/sdl3-native.sh build/sdl-src "$K" $CMAKE_OPTIONS >build/sdl3.log 2>&1 || { tail -n 30 build/sdl3.log; stop "SDL3 does not build: build/sdl3.log"; }
        rm -rf build/sdl-src; : > "$K/made"
    fi
    S=SDL3=$K
fi

say "the program"
rm -rf $N
m() { $MAKE --no-print-directory CC="$CC" N=$N V32SIM="$V32SIM" ${S:+"$S"} "$@"; }
m
[ -x $N/v32emu$EXE ] || stop "v32emu was not built"
OUT=$(./$N/v32emu-headless$EXE --version); echo "$OUT"
case $OUT in *"$V"*) ;; *) stop "--version says '$OUT', and not $V" ;; esac

say "the tests"
m test
sh tests/start.sh "$V32SIM/bios/StubBios.v32" ./$N/v32emu$EXE

say "what it needs beside it"
case $OS in
macos)
    otool -L $N/v32emu
    if otool -L $N/v32emu | tail -n +2 | grep -vE '^[[:space:]]+(/usr/lib/|/System/)'; then stop "it needs a library that macOS does not have"; fi
    otool -l $N/v32emu | awk '/LC_BUILD_VERSION|LC_VERSION_MIN/ { f = 1 } f && ($1 == "minos" || $1 == "version") { print "macOS " $2 " or later"; exit }' ;;
windows)
    O=$(command -v objdump || command -v llvm-objdump); $O -p $N/v32emu.exe | grep 'DLL Name'
    if $O -p $N/v32emu.exe | grep -iE 'DLL Name: (lib|SDL)'; then stop "it needs a DLL that Windows does not have"; fi ;;
linux)
    ldd $N/v32emu
    if ldd $N/v32emu | grep -i sdl; then stop "SDL3 is not inside it"; fi
    echo "glibc $(grep -aoh 'GLIBC_2\.[0-9.]*' $N/v32emu | sort -t. -k2 -n | tail -n 1 | cut -d_ -f2) or later (the workflow's packages are made on Debian 12)" ;;
esac

say "the package"
if [ -n "$W" ]; then m dist DISTNAME="$NAME" WEBFILES="$W"; else m dist DISTNAME="$NAME" WEBFILES=/none; fi
P=$(mktemp -d); unzip -q "build/dist/$NAME.zip" -d "$P"
if sh tests/smoke.sh "$P/library/v32emu/StubBios.v32" "$P/v32emu-headless$EXE"; then rm -rf "$P"; else rm -rf "$P"; stop "the program in the zip does not do as it should"; fi
cd build/dist
SUM=$( (sha256sum "$NAME.zip" || shasum -a 256 "$NAME.zip" || sha256 -q "$NAME.zip") 2>/dev/null | cut -d' ' -f1)
printf '\n%s  %s\n' "$SUM" "$NAME.zip"
echo "build/dist/$NAME.zip is ready. Into the release on GitHub: make release-upload"
