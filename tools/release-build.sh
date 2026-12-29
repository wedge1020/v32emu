#!/bin/sh
# tools/release-build.sh, by `make release-build`: this system's package of v32emu, start to end: SDL3 built into the program, the tests, a look at what
# the program needs, the zip, and a test of what is in the zip. The release workflow runs the same script, so a package made here can stand in for one of its.
#   WEBFILES=     the IDE's pages for `v32emu --ide`: a folder, or v32emu-VERSION-web.zip of the same release. Without it `make web ide` makes them
#                 (or, where Emscripten or its SDL3 is missing, build/web is taken as it is). WITHOUT_IDE=1: a package without them
#   MAC_ARCH=     on a Mac: x86_64 or arm64, if not this Mac's own. The tests of x86_64 need Rosetta on an arm64 Mac
#   CROSS=        a package for another system, compiled here by Zig: windows-x86_64, windows-arm64, linux-x86_64, linux-arm64, linux-armv7-rpi (`make release-build TARGET=`; tools/cross.sh).
#                 What this computer cannot run is not tried out: with Wine for Windows, or qemu-user for the other Linux, it is
#   SDL3_KEEP=    where the SDL3 made for this is kept for the next time (default ~/.cache/v32emu); SDL3=PREFIX: that one, made by tools/sdl3-native.sh
#   VERSION=      what the workflow expects the version to be
# Objects go into build/release; what `make` has built is left alone.
set -e
cd "$(dirname "$0")/.."
MAKE=${MAKE:-make} CC=${CC:-cc} N=build/release${CROSS:+-$CROSS} KEEP=${SDL3_KEEP:-$HOME/.cache/v32emu}
say() { printf '\n== %s\n' "$*"; }
stop() { echo "release-build: $*" >&2; exit 1; }
need() { for t in "$@"; do command -v "$t" >/dev/null || stop "$t is needed, and is not here"; done; }

V=$(sed -n 's/^#define VERSION "\(.*\)".*/\1/p' host/version.h | head -n 1)
[ -n "$V" ] || stop "no version in host/version.h"
[ -z "$VERSION" ] || [ "$VERSION" = "$V" ] || stop "host/version.h says $V, not $VERSION"
case $(uname -s) in
    Darwin) OS=macos ;; Linux) OS=linux ;; OpenBSD) OS=openbsd ;; Haiku) OS=haiku ;; MINGW*|MSYS*|CYGWIN*) OS=windows ;;
    *) OS=$(uname -s | tr A-Z a-z) ;;
esac
ARCH=$(uname -m | sed 's/^aarch64$/arm64/; s/^amd64$/x86_64/; s/^armv7.*/armv7-rpi/')
CMAKE_OPTIONS= RUN= CANNOT=
# HERE: this system. RUN: what runs the programs, CANNOT: why nothing does
if [ -n "$CROSS" ]; then
    HERE=$OS-$ARCH OS=${CROSS%%-*} ARCH=${CROSS#*-} EXE=
    [ $OS = windows ] && EXE=.exe
    say "zig and SDL3 for $CROSS"
    ZIG=${ZIG:-zig} sh tools/cross.sh "$CROSS" "$KEEP/cross"
    TOOLS=$(ZIG=${ZIG:-zig} sh tools/cross.sh "$CROSS" "$KEEP/cross" | tail -n 2)
    CC=$(echo "$TOOLS" | sed -n 's/^CC=//p') SDL3=$(echo "$TOOLS" | sed -n 's/^SDL3=//p')
    case $CROSS in
        "$HERE") ;;
        windows-x86_64) RUN=$(command -v wine || command -v wine64 || true); [ -n "$RUN" ] || CANNOT="there is no Wine here" ;;
        windows-*) CANNOT="nothing here runs programs of Windows on ARM" ;;
        *) case $ARCH in arm64) Q=aarch64 G_=aarch64-linux-gnu ;; armv7-rpi) Q=arm G_=arm-linux-gnueabihf ;; *) Q=$ARCH G_=$ARCH-linux-gnu ;; esac
           [ $HERE = "linux-${HERE#linux-}" ] && RUN=$(command -v "qemu-$Q" || command -v "qemu-$Q-static" || true)
           L=${QEMU_LD_PREFIX:-/usr/$G_}      # Debian: libc6-arm64-cross, libc6-armhf-cross
           [ -d "$L/lib" ] || RUN=
           QEMU_LD_PREFIX=$L; export QEMU_LD_PREFIX
           [ -n "$RUN" ] || CANNOT="this computer does not run programs of $CROSS" ;;
    esac
fi
case ${CROSS:-$OS} in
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
    K=$KEEP/sdl3-$(sh tools/sdl3-fetch.sh --version)-$OS-$ARCH$MACOSX_DEPLOYMENT_TARGET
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
m() { $MAKE --no-print-directory CC="$CC" ${CROSS:+AR="${CC%-gcc}-ar"} N=$N V32SIM="$V32SIM" ${S:+"$S"} "$@"; }
m
[ -x $N/v32emu$EXE ] || stop "v32emu was not built"
if [ -n "$CANNOT" ]; then
    grep -aq "$V" $N/v32emu$EXE && grep -aq "$V" $N/v32emu-headless$EXE || stop "the programs do not have the version $V in them"
else
    OUT=$($RUN ./$N/v32emu-headless$EXE --version); echo "$OUT"
    case $OUT in *"$V"*) ;; *) stop "--version says '$OUT', and not $V" ;; esac
fi

say "the tests"
if [ -n "$CANNOT" ]; then echo "NOT RUN: $CANNOT"
elif [ -n "$RUN" ]; then sh tests/smoke.sh "$V32SIM/bios/StubBios.v32" $RUN "$PWD/$N/v32emu-headless$EXE"; echo "with $RUN; the program with its window was not started"
else
    m test
    sh tests/start.sh "$V32SIM/bios/StubBios.v32" ./$N/v32emu$EXE
fi

say "what it needs beside it"
case $OS in
macos)
    otool -L $N/v32emu
    if otool -L $N/v32emu | tail -n +2 | grep -vE '^[[:space:]]+(/usr/lib/|/System/)'; then stop "it needs a library that macOS does not have"; fi
    otool -l $N/v32emu | awk '/LC_BUILD_VERSION|LC_VERSION_MIN/ { f = 1 } f && ($1 == "minos" || $1 == "version") { print "macOS " $2 " or later"; exit }' ;;
windows)
    needs() { O=$(command -v objdump || command -v llvm-objdump); $O -p $N/v32emu.exe | sed -n 's/.*DLL Name: //p'; }
    [ -z "$CROSS" ] || needs() { python3 -I tools/needs.py $N/v32emu.exe; }
    [ -n "$(needs)" ] || stop "cannot see what it needs"
    needs
    if needs | grep -iE '^(lib|SDL)'; then stop "it needs a DLL that Windows does not have"; fi ;;
linux)
    needs() { ldd $N/v32emu; }
    if [ -n "$CROSS" ]; then
        needs() { python3 -I tools/needs.py $N/v32emu; }
        [ -n "$(needs)" ] || stop "cannot see what it needs"
        if needs | grep -vE '^(lib(c|m|dl|pthread|rt)|ld-linux[a-z0-9_-]*)\.so\.[0-9]'; then stop "it needs a library that a Linux need not have"; fi
    fi
    needs
    if needs | grep -i sdl; then stop "SDL3 is not inside it"; fi
    echo "glibc $(grep -aoh 'GLIBC_2\.[0-9.]*' $N/v32emu | sort -t. -k2 -n | tail -n 1 | cut -d_ -f2) or later (the workflow's packages are made on Debian 12)" ;;
esac

say "the package"
if [ -n "$W" ]; then m dist DISTNAME="$NAME" WEBFILES="$W"; else m dist DISTNAME="$NAME" WEBFILES=/none; fi
P=$(mktemp -d); unzip -q "build/dist/$NAME.zip" -d "$P"
if [ -n "$CANNOT" ]; then rm -rf "$P"; elif sh tests/smoke.sh "$P/library/v32emu/StubBios.v32" $RUN "$P/v32emu-headless$EXE"; then rm -rf "$P"; else rm -rf "$P"; stop "the program in the zip does not do as it should"; fi
cd build/dist
SUM=$( (sha256sum "$NAME.zip" || shasum -a 256 "$NAME.zip" || sha256 -q "$NAME.zip") 2>/dev/null | cut -d' ' -f1)
printf '\n%s  %s\n' "$SUM" "$NAME.zip"
[ -z "$CANNOT" ] || echo "NOT TRIED OUT ($CANNOT): run it once on $OS before you give it to others"
echo "build/dist/$NAME.zip is ready. Into the release on GitHub: make release-upload"
