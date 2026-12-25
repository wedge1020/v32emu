#!/bin/sh
# web/embed.sh EMULATOR.js BIOS: embed.js on standard output. EMULATOR.js is built with -sSINGLE_FILE, so it holds
# the WebAssembly.
D=$(dirname "$0")
{
cat <<'END'
/*! v32emu, a Vircon32 emulator. Copyright (c) 2026 Matthew Haas, BSD 3-clause license.
 * With SDL3 (zlib license, Copyright (c) Sam Lantinga and others); sinf, cosf, logf, powf Copyright (c) Arm Limited (MIT);
 * acosf, atan2f Copyright (c) 1993 Sun Microsystems, Inc.; texture, font and sound of Vircon32's StandardBios, Copyright
 * 2021-2024 Carra (BSD 3-clause). */
END
printf 'const V32EMU_CSS = `'; cat "$D/page.css"; echo '`;'
sed -n 's/^#define VERSION \(".*"\).*/const V32EMU_VERSION = \1;/p' "$D/../host/version.h"
printf "const V32EMU_BIOS = '"; gzip -9nc < "$2" | base64 | tr -d '\n'; echo "';"
python3 -I "$D/../tools/lang.py" js page
cat "$D/page.js"; cat "$1"
} | python3 -I "$D/../tools/lang.py" ascii
