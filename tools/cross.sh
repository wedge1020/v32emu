#!/bin/sh
# tools/cross.sh TARGET FOLDER: all that a v32emu for another system is made with, by Zig (https://ziglang.org), into FOLDER, where it is kept: a compiler (zig-tools.sh) and SDL3 as a static library.
# TARGET: windows-x86_64, windows-arm64, linux-x86_64, linux-arm64 or linux-armv7-rpi (a Raspberry Pi with a 32-bit system, 2 or later). The last two lines say where: CC=..., SDL3=... `make release-build TARGET=...` runs this.
# Needs zig ($ZIG), cmake, curl and python3; for Linux zstd too. GLIBC= the oldest glibc that the Linux programs run with (2.31: Debian 11, Ubuntu 20.04)
set -e
cd "$(dirname "$0")/.."
# ... but for the 32-bit Raspberry Pi 2.36 (its system 12, as in the release workflow): SDL3 asks for 64-bit times, which a 32-bit glibc has from 2.34 on
case $1 in linux-armv7-rpi) G=${GLIBC:-2.36} ;; *) G=${GLIBC:-2.31} ;; esac
case $1 in
    windows-x86_64) T=x86_64-windows-gnu P=AMD64 S=Windows ;; windows-arm64) T=aarch64-windows-gnu P=ARM64 S=Windows ;;
    linux-x86_64) T=x86_64-linux-gnu.$G P=x86_64 S=Linux ;; linux-arm64) T=aarch64-linux-gnu.$G P=aarch64 S=Linux ;;
    linux-armv7-rpi) T=arm-linux-gnueabihf.$G P=armv7l S=Linux ;;
    *) echo "cross.sh: TARGET is windows-x86_64, windows-arm64, linux-x86_64, linux-arm64 or linux-armv7-rpi" >&2; exit 2 ;;
esac
[ -n "$2" ] || { sed -n '2,5s/^# //p' "$0"; exit 2; }
mkdir -p "$2"; K=$(cd "$2" && pwd)
Z=${ZIG:-zig}; V=$($Z version 2>/dev/null) || { echo "cross.sh: no Zig here. brew install zig, or pip install ziglang and ZIG='python3 -m ziglang'" >&2; exit 1; }
for t in cmake curl python3 pkg-config $(if [ $S = Linux ]; then echo zstd; fi); do command -v "$t" >/dev/null || { echo "cross.sh: $t is needed, and is not here" >&2; exit 1; }; done
ZIG=$Z sh tools/zig-tools.sh "$K/zig" $T
C=$K/zig/$T
L=$K/sdl3-$(sh tools/sdl3-fetch.sh --version)-$1-zig$V
[ $S = Windows ] || L=$L-glibc$G
if [ ! -f "$L/made" ]; then
    rm -rf "$L"
    set -- -DCMAKE_SYSTEM_NAME=$S -DCMAKE_SYSTEM_PROCESSOR=$P "-DCMAKE_C_COMPILER=$C-gcc" "-DCMAKE_CXX_COMPILER=$C-g++" "-DCMAKE_AR=$C-ar" "-DCMAKE_RANLIB=$C-ranlib"
    if [ $S = Windows ]; then set -- "$@" "-DCMAKE_RC_COMPILER=$C-windres"
    else
        A=$P H=$K/linux-headers-$P M=$P-linux-gnu
        case $P in aarch64) A=arm64 ;; armv7l) A=armhf M=arm-linux-gnueabihf ;; esac
        [ -x "$H/bin/wayland-scanner" ] || python3 -I tools/linux-headers.py "$H" "$A" "$K/debs"
        PATH=$H/bin:$PATH PKG_CONFIG_SYSROOT_DIR=$H PKG_CONFIG_LIBDIR=$H/usr/lib/$M/pkgconfig:$H/usr/share/pkgconfig PKG_CONFIG_PATH=
        export PATH PKG_CONFIG_SYSROOT_DIR PKG_CONFIG_LIBDIR PKG_CONFIG_PATH
        set -- "$@" "-DCMAKE_FIND_ROOT_PATH=$H" -DCMAKE_FIND_ROOT_PATH_MODE_PROGRAM=NEVER -DCMAKE_FIND_ROOT_PATH_MODE_LIBRARY=ONLY -DCMAKE_FIND_ROOT_PATH_MODE_INCLUDE=ONLY "-DCMAKE_LIBRARY_ARCHITECTURE=$M" \
            "-DCMAKE_C_FLAGS=-isystem $H/usr/include -isystem $H/usr/include/$M" -DSDL_UNIX_CONSOLE_BUILD=OFF
    fi
    B=$(mktemp -d); trap 'rm -rf "$B"' EXIT
    echo "SDL3 with zig $V, once, into $L (some minutes; $K/sdl3.log)"
    sh tools/sdl3-fetch.sh "$B/sdl"
    sh tools/sdl3-native.sh "$B/sdl" "$L" "$@" >"$K/sdl3.log" 2>&1 || { tail -n 30 "$K/sdl3.log"; echo "cross.sh: SDL3 does not build: $K/sdl3.log" >&2; exit 1; }
    if [ $S = Linux ]; then                             # SDL leaves out what it does not find, and says nothing
        for d in x11 wayland kmsdrm alsa pulseaudio pipewire; do grep 'drivers:' "$K/sdl3.log" | grep -q " $d" || LACKS="$LACKS $d"; done
        for d in SDL_DBUS SDL_LIBUDEV SDL_IBUS; do grep -qE " $d .*: ON" "$K/sdl3.log" || LACKS="$LACKS $d"; done
    fi
    [ -z "$LACKS" ] || { echo "cross.sh: SDL3 was built without$LACKS" >&2; exit 1; }
    : > "$L/made"
fi
echo "CC=$C-gcc"
echo "SDL3=$L"
