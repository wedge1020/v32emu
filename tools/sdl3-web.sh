#!/bin/sh
# tools/sdl3-web.sh SDL_SOURCE PREFIX: build SDL3 for the web with Emscripten (emcmake on the PATH, or in EMCMAKE), as a
# static library, for `make web SDL3_WEB=PREFIX`. Tried with SDL 3.4.22 and Emscripten 4.0.9.
# SDL_SOURCE may be "": then SDL 3.4.22 is fetched from its releases. `make sdl3-web` does that, into ~/sdl3-web.
set -e
V=3.4.22 SUM=60311d7eb782ba4db8dcf29c01c25e04071973a464a31dd96016dcdbe3ec9427
S=$1 P=$2 E=${EMCMAKE:-emcmake}
[ -n "$P" ] || { echo "sdl3-web.sh SDL_SOURCE PREFIX"; exit 2; }
for t in "$E" cmake $([ -n "$S" ] || echo curl); do command -v "$t" >/dev/null || { echo "sdl3-web.sh: $t is needed, and is not here"; exit 1; }; done
B=$(mktemp -d); trap 'rm -rf "$B"' EXIT
if [ -z "$S" ]; then
    curl -fL -o "$B/sdl.tar.gz" "https://github.com/libsdl-org/SDL/releases/download/release-$V/SDL3-$V.tar.gz"
    GOT=$( (sha256sum "$B/sdl.tar.gz" || shasum -a 256 "$B/sdl.tar.gz" || sha256 -q "$B/sdl.tar.gz") 2>/dev/null | cut -d' ' -f1)
    [ "$GOT" = "$SUM" ] || { echo "sdl3-web.sh: what came is not SDL3-$V.tar.gz as it was released"; exit 1; }
    (cd "$B" && gzip -dc sdl.tar.gz | tar xf -)
    S=$B/SDL3-$V
fi
"$E" cmake -S "$S" -B "$B/build" -DCMAKE_BUILD_TYPE=Release -DSDL_SHARED=OFF -DSDL_STATIC=ON -DSDL_TEST_LIBRARY=OFF -DCMAKE_INSTALL_PREFIX="$P"
cmake --build "$B/build" --target install --parallel "$(getconf _NPROCESSORS_ONLN 2>/dev/null || getconf NPROCESSORS_ONLN 2>/dev/null || echo 2)"
[ -f "$P/lib/libSDL3.a" ] && echo "SDL3 for the web is in $P"
