#!/bin/sh
# tools/sdl3-web.sh SDL_SOURCE PREFIX: build SDL3 for the web with Emscripten (emcmake on the PATH, or in EMCMAKE), as a
# static library, for `make web SDL3_WEB=PREFIX`. Tried with SDL 3.4.22 and Emscripten 4.0.9.
# SDL_SOURCE may be "": then tools/sdl3-fetch.sh gets it. `make sdl3-web` does that, into ~/sdl3-web.
set -e
S=$1 P=$2 E=${EMCMAKE:-emcmake}
[ -n "$P" ] || { echo "sdl3-web.sh SDL_SOURCE PREFIX"; exit 2; }
for t in "$E" cmake; do command -v "$t" >/dev/null || { echo "sdl3-web.sh: $t is needed, and is not here"; exit 1; }; done
B=$(mktemp -d); trap 'rm -rf "$B"' EXIT
if [ -z "$S" ]; then S=$B/sdl; sh "$(dirname "$0")/sdl3-fetch.sh" "$S"; fi
"$E" cmake -S "$S" -B "$B/build" -DCMAKE_BUILD_TYPE=Release -DSDL_SHARED=OFF -DSDL_STATIC=ON -DSDL_TEST_LIBRARY=OFF -DCMAKE_INSTALL_PREFIX="$P"
cmake --build "$B/build" --target install --parallel "$(getconf _NPROCESSORS_ONLN 2>/dev/null || getconf NPROCESSORS_ONLN 2>/dev/null || echo 2)"
[ -f "$P/lib/libSDL3.a" ] && echo "SDL3 for the web is in $P"
