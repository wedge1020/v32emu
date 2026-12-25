#!/bin/sh
# tools/sdl3-native.sh SDL_SOURCE PREFIX [CMAKE_OPTION...]: build SDL3 for this computer as a static library, for `make SDL3=PREFIX`, so that
# v32emu runs where no SDL3 is installed. The releases are made with it. Tried with SDL 3.4.22. For Windows from another system:
# -DCMAKE_TOOLCHAIN_FILE=SDL_SOURCE/build-scripts/cmake-toolchain-mingw64-x86_64.cmake
# On Linux it takes in what it finds the headers of (X11, Wayland, PipeWire, ALSA...; docs/BUILD.md), and loads the libraries when they are there.
set -e
S=$1 P=$2; shift 2
B=$(mktemp -d); trap 'rm -rf "$B"' EXIT
cmake -S "$S" -B "$B" -DCMAKE_BUILD_TYPE=Release -DSDL_SHARED=OFF -DSDL_STATIC=ON -DSDL_TEST_LIBRARY=OFF -DCMAKE_INSTALL_PREFIX="$P" "$@"
cmake --build "$B" --target install --parallel "$(getconf _NPROCESSORS_ONLN 2>/dev/null || getconf NPROCESSORS_ONLN 2>/dev/null || echo 2)"
