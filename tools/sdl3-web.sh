#!/bin/sh
# tools/sdl3-web.sh SDL_SOURCE PREFIX: build SDL3 for the web with Emscripten (emcmake on the PATH), as a
# static library, for `make web SDL3_WEB=PREFIX`. Tried with SDL 3.4.22 and Emscripten 4.0.9.
set -e
B=$(mktemp -d); trap 'rm -rf "$B"' EXIT
emcmake cmake -S "$1" -B "$B" -DCMAKE_BUILD_TYPE=Release -DSDL_SHARED=OFF -DSDL_STATIC=ON -DSDL_TEST_LIBRARY=OFF -DCMAKE_INSTALL_PREFIX="$2"
cmake --build "$B" --target install --parallel
