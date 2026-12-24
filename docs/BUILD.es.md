[English](BUILD.md) | **Español** | [Français](BUILD.fr.md)

# De qué está hecho v32emu y qué se necesita para compilarlo

Cada parte que no está escrita en este repositorio, de dónde viene y qué orden la necesita. Cómo compilar está en el [README](../README.es.md#compilación) y, paso a paso, en el tutorial: capítulos
[2](../tutorial/02-building.es.md) (escritorio), [6](../tutorial/06-emscripten.es.md) y [7](../tutorial/07-building-for-the-web.es.md) (web), [10](../tutorial/10-the-ide.es.md) (IDE).

## De un vistazo

| orden | produce | necesita, además de un intérprete de órdenes, `make` y `python3` |
|---|---|---|
| `make headless` | `v32emu-headless` | un compilador de C, v32sim |
| `make` | eso y `v32emu` | además, SDL3 y pkg-config |
| `make web-headless` | `v32emu-headless.js` para Node | Emscripten, v32sim |
| `make web` | las páginas del emulador | además, SDL3 compilada para la web |
| `make ide` | las páginas del IDE | además, los árboles de código fuente de los lenguajes que entren (`LANGS=`), y v32opt salvo con `V32OPT=` |
| `make ide FFMPEG_WEB=... MEDIACONV=...` | además, `media.js`: archivos de imagen y sonido poco comunes | FFmpeg compilado para la web, MEDIAtoVIRCON |
| `make install`, `make sysinstall` | copias | lo que `make` haya producido, v32sim (por su StubBios) |
| `tools/editor.sh` | `ide/editor.js`, que ya está en el repositorio | Node con npm, y la red |

`python3` no hace falta para `make` ni para `make headless`. El Makefile no descarga nada.

## Herramientas

| | versión | para | cómo se obtiene |
|---|---|---|---|
| un compilador de C: gcc o clang | con `--std=gnu18` | el programa de escritorio | el sistema |
| GNU make (`gmake` en BSD) | 3.81 o posterior | todo | el sistema |
| pkg-config | cualquiera | encontrar SDL3 | el sistema |
| CMake | la que pida SDL | solo para compilar SDL3 tú mismo | el sistema |
| Python | 3.8 o posterior, solo la biblioteca estándar | montar las páginas, `v32page.py`, comprobaciones | el sistema |
| Emscripten (emcc, con su propio clang, musl y binaryen) | 4.0 o posterior; probado: 4.0.9. La 3.1.6 de Ubuntu es demasiado antigua | `make web`, `make ide` | [emsdk](https://emscripten.org/docs/getting_started/downloads.html) |
| Node.js | 18 o posterior | ejecutar `v32emu-headless.js`, las pruebas del compilador de proyectos del IDE, `tools/editor.sh` | emsdk trae uno |
| zip | cualquiera | `make archive` | el sistema |

## Bibliotecas

| | versión probada | licencia | dónde acaba | ¿en este repositorio? |
|---|---|---|---|---|
| [SDL3](https://libsdl.org) | 3.4.22; la 3.2 tiene lo que se usa | zlib | `v32emu` (ventana, dibujo, sonido, mandos, archivos, la fuente pequeña); las páginas, como biblioteca estática que produce `tools/sdl3-web.sh` | no |
| `core/`, `devices/`, `src/` de v32sim: la consola, los dispositivos v32io y v32dev, el depurador, V32TRACE, los estados guardados | 20261224 o posterior | BSD de 3 cláusulas | todo | no: al lado, o como el submódulo `v32sim/` |
| dentro: sinf, cosf, logf, powf de [optimized-routines](https://github.com/ARM-software/optimized-routines) de Arm | v24.05 | MIT | todo | en v32sim, `core/math/` |
| dentro: acosf, atan2f, atanf del fdlibm de Sun, copia de NetBSD | | la licencia permisiva de Sun | todo | en v32sim, `core/math/` |
| dentro: StubBios, con la textura y el sonido de la StandardBios de Vircon32 | | BSD de 3 cláusulas (Carra) | las páginas; junto a un `v32emu` instalado | en v32sim, `bios/` |
| [CodeMirror 6](https://codemirror.net) y su analizador sintáctico Lezer | ver abajo | MIT | el IDE: el editor de texto | sí, empaquetado: `ide/editor.js`. `ide/editor.mjs` es lo que escribimos a su alrededor |
| [dr_libs](https://github.com/mackron/dr_libs): dr_wav, dr_mp3, dr_flac | dr_wav 0.14.7 | dominio público o MIT-0 | el IDE: leer archivos de sonido | sí: `ide/audio/` |
| [stb_vorbis](https://github.com/nothings/stb) | 1.25 | dominio público o MIT | el IDE: Ogg Vorbis | sí: `ide/audio/` |
| [FFmpeg](https://ffmpeg.org) (libavformat, libavcodec, libswscale, libswresample, libavutil), recortado por `tools/ffmpeg-web.sh` | 7.1.1 | LGPL 2.1 o posterior | solo `media.js`, un archivo aparte que el IDE carga cuando lo necesita | no |

El programa de escritorio se enlaza con SDL3, libm y la biblioteca de C, y con nada más. La propia SDL3 busca al arrancar X11, Wayland, PipeWire, PulseAudio y otros. **readline, flex y bison**, con los que se compila el programa propio de v32sim,
aquí no hacen falta: v32sim trae los analizadores ya generados, y las bibliotecas para v32emu dejan fuera readline.

Lo que acompaña a las páginas: quien redistribuya `media.js` dice también dónde está el código fuente de FFmpeg (el archivo empieza diciéndolo). Los avisos de los demás están al principio de `embed.js` y de `ide.js`.

### Qué hay en `ide/editor.js`

`tools/editor.sh` obtiene esto de npm y lo empaqueta; solo quien cambie `ide/editor.mjs` necesita ejecutarlo.

| paquete | versión pedida |
|---|---|
| `@codemirror/state`, `view`, `commands`, `language`, `autocomplete`, `search`, `lint` | 6 |
| `@codemirror/lang-cpp` (C y C++) | 6 |
| `@codemirror/legacy-modes` (Lua y C#) | 6 |
| `@lezer/highlight`, y con él `@lezer/common`, `lr`, `cpp` | 1 |
| `style-mod`, `w3c-keyname`, `crelt`, `@marijn/find-cluster-break` | vienen de paso |
| `esbuild`, el empaquetador | no forma parte del resultado |

El ensamblador y el BASIC los colorean pequeños analizadores léxicos en `editor.mjs`. Los demás editores (texturas, mapas de baldosas, música, sonidos) no usan ninguna biblioteca.

## Las herramientas v32 en el IDE

`make ide` compila a WebAssembly su código fuente, el de los lenguajes de `LANGS`. Los árboles están junto a v32emu, o se indican: `V32CC=DIR` y demás. Toma de cada uno la versión 20261224 o posterior.

| árbol | qué se usa | ¿hay que compilarlo antes? |
|---|---|---|
| `V32CC` v32cc (C, C++, C#, BASIC) | el compilador; sus cabeceras y la biblioteca de C, compilada por el v32cc nativo | sí, de forma nativa |
| `V32AS` v32as (en todo IDE) | el ensamblador y sus archivos incluidos | solo para la biblioteca de v32cc: esa necesita el v32as nativo |
| `V32LUA` v32lua | el compilador y `lib/`; `v32synth.c`, para el sonido en **todo** IDE; su documento de la API, para completar | no, pero su analizador generado tiene que estar (`src/parser.c`, `src/lexer.c`: `make` en él una vez) |
| `V32CS` v32cs | el compilador y `lib/v32cs/` | no |
| `V32CXX` v32c++ y v32c | el compilador, `v32/` y `libc/` | lo mismo |
| `V32BASIC` | el compilador y `lib/V32BASIC/` | no |
| `V32OPT` v32opt | el optimizador | no |
| `MEDIACONV` MEDIAtoVIRCON | el conversor, solo para `media.js` | no |

Para las cabeceras de la consola, el árbol de v32cc tiene las de las DevTools de Vircon32 (Copyright 2021-2024 Carra, BSD de 3 cláusulas).

## Solo para las pruebas

| | para |
|---|---|
| los paquetes de Python [Playwright](https://playwright.dev/python/) con su Chromium, y Pillow | `tests/*_page.py` |
| el paquete de Python Selenium, Firefox, geckodriver | `tests/ide_firefox.py` |
| el paquete de Python NumPy | `tests/wave_page.py` |
| el paquete de Python python-xlib; Xvfb; `import` de ImageMagick | `tests/menu/menu.py` |
| las DevTools de Vircon32 (`compile`, `assemble`, `packrom`, `wav2vircon`), o v32cc y v32as en su lugar | construir los cartuchos de prueba |
| `tools/oracle/` de v32sim: la ConsoleLogic original, compilada como referencia | `make test` |

## Qué contiene cada archivo que se distribuye

| archivo | propio de v32emu | de otros |
|---|---|---|
| `v32emu` | `host/` | las bibliotecas de v32sim; SDL3 (enlazada, o dentro si era estática) |
| `v32emu-headless` | `host/headless.c` | las bibliotecas de v32sim |
| `embed.js`, `v32emu.html` | `host/`, `web/`, `lang/` | las bibliotecas de v32sim, SDL3, StubBios, el entorno de ejecución de Emscripten (MIT) y su biblioteca de C, musl (MIT) |
| `ide.js` | `ide/`, `lang/` | CodeMirror, dr_libs, stb_vorbis, las herramientas v32 con sus bibliotecas, V32SYNTH, el entorno de ejecución de Emscripten y musl |
| `v32ide.html` | | `embed.js`, `ide.js`, y `media.js` si se compiló |
| `media.js` | | MEDIAtoVIRCON, FFmpeg |
