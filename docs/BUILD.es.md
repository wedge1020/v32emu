[English](BUILD.md) | **Español** | [Français](BUILD.fr.md)

# De qué está hecho v32emu y qué se necesita para compilarlo

Cada parte que no está escrita en este repositorio, de dónde viene y qué orden la necesita. Cómo compilar está en el [README](../README.es.md#compilación) y, paso a paso, en el tutorial: capítulos
[2](../tutorial/02-building.es.md) (escritorio), [6](../tutorial/06-emscripten.es.md) y [7](../tutorial/07-building-for-the-web.es.md) (web), [10](../tutorial/10-the-ide.es.md) (IDE).

## De un vistazo

| orden | produce | necesita, además de un intérprete de órdenes, `make` y `python3` |
|---|---|---|
| `make headless` | `v32emu-headless` | un compilador de C, v32sim |
| `make` | eso y `v32emu` | además, SDL3 y pkg-config |
| `make` para [Windows](#windows) | `v32emu.exe`, `v32emu-headless.exe` | MinGW-w64 con su `windres`, v32sim, SDL3 |
| `make test` | ejecuta la prueba corta | lo que necesita `make headless` |
| `make dist` | un zip de los programas, como los de las publicaciones | lo que `make` haya producido, zip |
| `make dist-web` | un zip de las páginas web | lo que `make web ide` haya producido, zip |
| `make release-build` | [el paquete de este sistema](#paquetes), de principio a fin | también CMake, curl, zip, unzip; Emscripten o el zip web de la publicación para el IDE |
| `make dist-all` | [todos los paquetes](#todos-los-paquetes-de-una-vez) que este equipo puede hacer | Emscripten y Zig, y lo que necesita `make release-build` |
| `make release-upload` | lo pone en la publicación en GitHub | `gh`, de GitHub |
| [CMake](#cmake) | `v32emu`, `v32emu-headless` | CMake 3.16, SDL3, v32sim |
| `make web-headless` | `v32emu-headless.js` para Node | Emscripten, v32sim |
| `make web` | las páginas del emulador | además, SDL3 compilada para la web |
| `make ide` | las páginas del IDE | además, los árboles de código fuente de los lenguajes que entren (`LANGS=`), y v32opt salvo con `V32OPT=` |
| `make ide V32REF=../v32ref` | además, [los tutoriales](#los-tutoriales-en-el-ide), en `library/` | v32ref 20261224 o posterior |
| `make ide FFMPEG_WEB=... MEDIACONV=...` | además, `media.js`: archivos de imagen y sonido poco comunes | FFmpeg compilado para la web, MEDIAtoVIRCON |
| `make install`, `make sysinstall` | copias | lo que `make` haya producido, v32sim (por su StubBios) |
| `tools/editor.sh` | `ide/editor.js` e `ide/vi.js`, que ya están en el repositorio | Node con npm, y la red |
| `tools/fetch.sh` | clones de v32sim, los compiladores y v32ref, uno al lado del otro | git, y la red |

`python3` no hace falta para `make` ni para `make headless`. El Makefile descarga las fuentes de SDL3, para `make sdl3-web` y `make release-build`, y para `TARGET=linux-...` los paquetes de Ubuntu 22.04 que tienen las cabeceras que SDL3 necesita.

## Herramientas

| | versión | para | cómo se obtiene |
|---|---|---|---|
| un compilador de C: gcc o clang | con `--std=gnu18` | el programa de escritorio | el sistema |
| GNU make (`gmake` en BSD) | 3.81 o posterior | todo | el sistema |
| pkg-config | cualquiera | encontrar SDL3 | el sistema |
| CMake | la que pida SDL | solo para compilar SDL3 tú mismo | el sistema |
| MinGW-w64: gcc o clang, `windres` | | los programas para Windows | [MSYS2](https://www.msys2.org), o un compilador cruzado |
| git | cualquiera | `tools/fetch.sh` | el sistema |
| Python | 3.8 o posterior, solo la biblioteca estándar | montar las páginas, `v32page.py`, comprobaciones | el sistema |
| Emscripten (emcc, con su propio clang, musl y binaryen) | 4.0 o posterior; probado: 4.0.9. La 3.1.6 de Ubuntu es demasiado antigua | `make web`, `make ide` | [emsdk](https://emscripten.org/docs/getting_started/downloads.html) |
| Node.js | 18 o posterior | ejecutar `v32emu-headless.js`, las pruebas del compilador de proyectos del IDE, `tools/editor.sh` | emsdk trae uno |
| zip | cualquiera | `make archive`, `make dist`, `make dist-web` | el sistema |
| [Zig](https://ziglang.org) | probado: 0.17.1 | paquetes para otros sistemas: `make release-build TARGET=` | `brew install zig`, `pip install ziglang`, o su sitio |
| zstd | cualquiera | lo mismo, para Linux: desempaquetar los paquetes de Ubuntu (Python 3.14 lo hace él mismo) | el sistema |

## Bibliotecas

| | versión probada | licencia | dónde acaba | ¿en este repositorio? |
|---|---|---|---|---|
| [SDL3](https://libsdl.org) | 3.4.22; la 3.2 tiene lo que se usa | zlib | `v32emu` (ventana, dibujo, sonido, mandos, archivos, la fuente pequeña); las páginas, como biblioteca estática que produce `tools/sdl3-web.sh` | no |
| `core/`, `devices/`, `src/` de v32sim: la consola, los dispositivos v32io y v32dev, el depurador, V32TRACE, los estados guardados | 20261226 o posterior | BSD de 3 cláusulas | todo | no: al lado, o como el submódulo `v32sim/` |
| dentro: sinf, cosf, logf, powf de [optimized-routines](https://github.com/ARM-software/optimized-routines) de Arm | v24.05 | MIT | todo | en v32sim, `core/math/` |
| dentro: acosf, atan2f, atanf del fdlibm de Sun, copia de NetBSD | | la licencia permisiva de Sun | todo | en v32sim, `core/math/` |
| dentro: StubBios, con la textura y el sonido de la StandardBios de Vircon32 | | BSD de 3 cláusulas (Carra) | las páginas; junto a un `v32emu` instalado | en v32sim, `bios/` |
| [CodeMirror 6](https://codemirror.net) y su analizador sintáctico Lezer | ver abajo | MIT | el IDE: el editor de texto | sí, empaquetado: `ide/editor.js`. `ide/editor.mjs` es lo que escribimos a su alrededor |
| [@replit/codemirror-vim](https://github.com/replit/codemirror-vim), con su núcleo | 6.4.0, núcleo 0.1.0 | MIT | el IDE: las teclas de vi | sí, empaquetado: `ide/vi.js`. `ide/vi.mjs` es lo que escribimos a su alrededor |
| [dr_libs](https://github.com/mackron/dr_libs): dr_wav, dr_mp3, dr_flac | dr_wav 0.14.7 | dominio público o MIT-0 | el IDE: leer archivos de sonido | sí: `ide/audio/` |
| [stb_vorbis](https://github.com/nothings/stb) | 1.25 | dominio público o MIT | el IDE: Ogg Vorbis | sí: `ide/audio/` |
| [libogg y libvorbis](https://xiph.org/vorbis/), el codificador | la versión que Emscripten tiene de ellas, `-sUSE_VORBIS` | BSD de 3 cláusulas | el IDE: `--lossy=vorbis` de v32pack. `VORBIS=` las deja fuera | no: Emscripten las baja de GitHub la primera vez. `ide/vorbis.c` es lo que escribimos a su alrededor |
| [qoa](https://qoaformat.org), `qoa.h` de Dominic Szablewski | la copia de v32sim | MIT | el IDE: `--lossy=qoa` de v32pack | en v32sim, `tools/qoa/` |
| [FFmpeg](https://ffmpeg.org) (libavformat, libavcodec, libswscale, libswresample, libavutil), recortado por `tools/ffmpeg-web.sh` | 7.1.1 | LGPL 2.1 o posterior | solo `media.js`, un archivo aparte que el IDE carga cuando lo necesita | no |

El programa de escritorio se enlaza con SDL3, libm y la biblioteca de C, y con nada más (en Windows además con `ws2_32` y `pthread`, todo ello estático). La propia SDL3 busca al arrancar X11, Wayland, PipeWire, PulseAudio y otros. **readline, flex y bison**, con los que se compila el programa propio de v32sim,
aquí no hacen falta: v32sim trae los analizadores ya generados, y las bibliotecas para v32emu dejan fuera readline.

Lo que acompaña a las páginas: quien redistribuya `media.js` dice también dónde está el código fuente de FFmpeg (el archivo empieza diciéndolo). Los avisos de los demás están al principio de `embed.js` y de `ide.js`.

### Qué hay en `ide/editor.js`

`tools/editor.sh` obtiene esto de npm y lo empaqueta; solo quien cambie `ide/editor.mjs` o `ide/vi.mjs` necesita ejecutarlo.

| paquete | versión pedida |
|---|---|
| `@codemirror/state`, `view`, `commands`, `language`, `autocomplete`, `search`, `lint` | 6 |
| `@codemirror/lang-cpp` (C y C++) | 6 |
| `@codemirror/legacy-modes` (Lua y C#) | 6 |
| `@lezer/highlight`, y con él `@lezer/common`, `lr`, `cpp` | 1 |
| `style-mod`, `w3c-keyname`, `crelt`, `@marijn/find-cluster-break` | vienen de paso |
| `esbuild`, el empaquetador | no forma parte del resultado |

El ensamblador y el BASIC los colorean pequeños analizadores léxicos en `editor.mjs`. Los demás editores (texturas, mapas de baldosas, música, sonidos) no usan ninguna biblioteca.

### Qué hay en `ide/vi.js`

`@replit/codemirror-vim` 6.4.0 y `@replit/codemirror-vim-core` 0.1.0, ambos MIT; la licencia está al principio del archivo. Los módulos de CodeMirror que importan no se empaquetan por segunda vez: `vi.js` los toma de `editor.js`. `WITHOUT=vi` deja el archivo fuera de `ide.js`.

## Windows

El programa se compila con MinGW-w64 y no necesita nada a su lado: SDL3 va enlazada dentro. En el terminal UCRT64 de [MSYS2](https://www.msys2.org):

```
pacman -S mingw-w64-ucrt-x86_64-gcc mingw-w64-ucrt-x86_64-cmake mingw-w64-ucrt-x86_64-ninja mingw-w64-ucrt-x86_64-pkgconf make
sh tools/sdl3-native.sh SDL_SOURCE PREFIX -DCMAKE_C_COMPILER=gcc
make CC=gcc SDL3=PREFIX
```

SDL3 también puede ser el paquete de MSYS2, lo que ahorra la segunda línea: `pacman -S mingw-w64-ucrt-x86_64-sdl3`, y después `make CC=gcc`. También queda dentro del programa.

Desde otro sistema, con el compilador cruzado de mingw-w64:

```
sh tools/sdl3-native.sh SDL_SOURCE PREFIX -DCMAKE_TOOLCHAIN_FILE=SDL_SOURCE/build-scripts/cmake-toolchain-mingw64-x86_64.cmake
make CC=x86_64-w64-mingw32-gcc SDL3=PREFIX
```

El icono, la información de versión y el manifiesto vienen de `host/windows/`, compilados por `windres`. El Makefile toma el que corresponde a un compilador `...-gcc`; con un compilador de otro nombre, indícalo con `WINDRES=`.

## Linux: lo que necesita SDL3

Para compilar SDL3 tú mismo en Linux, instala los paquetes de desarrollo de todo lo que deba poder usar. La configuración de SDL deja fuera aquello cuyas cabeceras no encuentra, sin detenerse. Las publicaciones se compilan en Debian 12 con [`.github/linux-packages.txt`](../.github/linux-packages.txt):

| para | paquetes de Debian |
|---|---|
| compilar | `build-essential cmake ninja-build pkg-config zip unzip python3` |
| sonido | `libasound2-dev libpulse-dev libpipewire-0.3-dev libsndio-dev` |
| X11 | `libx11-dev libxext-dev libxrandr-dev libxcursor-dev libxfixes-dev libxi-dev libxss-dev libxtst-dev` |
| Wayland | `libxkbcommon-dev libwayland-dev wayland-protocols libdecor-0-dev` |
| dibujo | `libdrm-dev libgbm-dev libgl1-mesa-dev libgles2-mesa-dev libegl1-mesa-dev` |
| mandos, métodos de entrada, el escritorio | `libdbus-1-dev libibus-1.0-dev libudev-dev libusb-1.0-0-dev` |

Las bibliotecas se cargan al arrancar el programa, si están. Con una SDL3 de los paquetes del sistema no hace falta nada de esto.

## Paquetes

```
make SDL3=PREFIX && make dist SDL3=PREFIX                      # build/dist/v32emu-VERSION-SYSTEM-CPU.zip
make web ide V32REF=../v32ref && make dist-web                 # build/dist/v32emu-VERSION-web.zip
```

`make dist` copia lo que `make` haya producido, quita los símbolos a los programas y dispone el zip como las demás v32tools, para descomprimirlo en `Vircon32/v32tools/`: los dos programas, `StubBios.v32` y `v32page.py` en `library/v32emu/`, los documentos en `docs/v32emu/`, las licencias (también la de SDL3, cuando va dentro). `make dist-web` crea una carpeta para un servidor web, con `library/` si los tutoriales están en `build/web/`. Da a `make web` y `make ide` las variables que necesitan siempre (`SDL3_WEB=` y demás). `DISTNAME=` y `WEBNAME=` dan otros nombres a los zips.

**`make release-build`** hace el paquete del sistema en que se ejecuta de principio a fin, como el workflow de publicación, que ejecuta el mismo script (`tools/release-build.sh`). Mete SDL3 en el programa (se compila una vez y se guarda en `~/.cache/v32emu`), pasa las pruebas, mira qué necesita el programa a su lado, hace el zip y prueba lo que hay en él. Sus objetos están en `build/release`, así que lo que `make` haya construido se queda como está.

- Las páginas del IDE: las hace `make web ide`, o `WEBFILES=v32emu-VERSION-web.zip` las toma del paquete web de la publicación, con lo que son los mismos archivos que en los demás paquetes. `WITHOUT_IDE=1` prescinde de ellas.
- En un Mac con Apple silicon, `MAC_ARCH=x86_64` hace el paquete para Intel (sus pruebas necesitan Rosetta). Los dos necesitan macOS 11 o posterior.
- En Linux el programa necesita la biblioteca de C del sistema donde se hizo, o una posterior. Por eso el workflow usa Debian 12.

**`make release-upload`** pone los paquetes de esta versión que haya en `build/dist` (o `FILES=`) en la publicación en GitHub, también si es un borrador, y sus sumas en su `SHA256SUMS.txt`. Pregunta antes, y necesita [`gh`](https://cli.github.com) con la sesión iniciada.

## Paquetes para otros sistemas, con Zig

```
make release-build TARGET=windows-x86_64                       # o windows-arm64, linux-x86_64, linux-arm64, linux-armv7-rpi, varios entre comillas, all
```

compila en este sistema, un Mac por ejemplo, el paquete de otro, con `zig cc`. Necesita `zig` (o `ZIG="python3 -m ziglang"`), CMake, curl, pkg-config y Python, y zstd para Linux. El tutorial lo explica paso a paso: [Otros sistemas, con Zig](../tutorial/02-building.es.md#otros-sistemas-con-zig).

| archivo | qué es |
|---|---|
| `tools/cross.sh TARGET FOLDER` | el compilador y SDL3 para un destino; `make release-build` lo llama |
| `tools/zig-tools.sh FOLDER TRIPLE` | Zig con los nombres de un compilador cruzado corriente: `TRIPLE-gcc`, `-ar`, `-ranlib`, `-windres`, `-strip` |
| `tools/linux-headers.py FOLDER ARCH` | las cabeceras que SDL3 necesita para Linux, de los paquetes de Ubuntu 22.04 con sumas fijas |

- Todo se guarda en `~/.cache/v32emu/cross`; los objetos están en `build/release-TARGET`.
- Las pruebas solo se ejecutan si este equipo puede ejecutar el programa: Wine para `windows-x86_64`, `qemu-user` para el otro tipo de Linux. Si no, el script termina con NOT TRIED OUT.
- `GLIBC=` es la glibc más antigua para los programas de Linux, 2.31 por defecto (2.36 para `linux-armv7-rpi`).
- Los programas de macOS solo se pueden hacer en un Mac. El workflow de publicación no usa Zig: compila y prueba cada paquete en su propio sistema.

## Todos los paquetes de una vez

```
make dist-all archive
```

**`make dist-all`** hace todos los paquetes que este equipo puede hacer, en `build/dist`: primero las páginas web con el IDE, que van dentro de todos los demás; en un Mac, los de macOS, Apple silicon e Intel; y los de Windows y Linux con Zig, como arriba. En Linux no hay paquete de macOS. Necesita lo que necesitan las partes: Emscripten, Zig, CMake, curl, pkg-config, zstd; en Apple silicon también Rosetta, para las pruebas del paquete de Intel. El SDL3 para la web se hace si falta.

- Lo que no funciona se dice, y los demás se hacen igualmente. Al final se listan, y es un error si falta alguno. Lo que dijo cada paso está en `build/dist-all/`.
- `TARGETS="web windows-x86_64"`: solo esos, de entre `web`, `macos-arm64`, `macos-x86_64`, `windows-x86_64`, `windows-arm64`, `linux-x86_64`, `linux-arm64`, `linux-armv7-rpi`, y `native` para un sistema que aquí no tiene nombre, OpenBSD por ejemplo. `WEBFILES=` y `WITHOUT_IDE=1` son los de `release-build`.
- OpenBSD y Haiku quedan para el workflow de publicación: Zig no tiene biblioteca de C para Haiku, y en OpenBSD SDL3 viene de los paquetes del propio sistema.

**`make archive`** pone los paquetes de esta versión que hay en `build/dist` junto a la carpeta del proyecto, al lado del archivo de los fuentes, antes de borrar `build/`. Si `make web ide` ha hecho páginas que aún no están en ningún paquete, también hace ese paquete. Un paquete anterior desaparece cuando uno nuevo para el mismo sistema ocupa su lugar; uno `-release` se queda hasta la siguiente publicación.

## CMake

```
cmake -S . -B build/cmake
cmake --build build/cmake
ctest --test-dir build/cmake
cmake --install build/cmake
```

Una alternativa al Makefile, sin nada en común salvo las fuentes. Compila los dos programas, con el núcleo de v32sim; imágenes, sonido y memoria son iguales hasta el último bit. Encuentra SDL3 por sus propios archivos de CMake o por pkg-config; `-DCMAKE_PREFIX_PATH=PREFIX` nombra una hecha con `tools/sdl3-native.sh`. Sin SDL3, o con `-DV32EMU_DESKTOP=OFF`, solo se construye `v32emu-headless`. `-DV32SIM_DIR=DIR` dice dónde está v32sim. En Windows usa MSYS2, como [arriba](#windows).

Lo que se hace con Emscripten y Python sigue siendo del Makefile. Los objetivos `web`, `ide`, `sdl3-web` y `release-build` lo llaman, con las opciones de `-DV32EMU_MAKE_ARGS="V32REF=../v32ref"`.

## Los tutoriales en el IDE

`make ide V32REF=../v32ref` ejecuta `tools/library.py` de v32ref y pone las páginas, las imágenes y los ejemplos en `library/` junto a `ide.html`. Requiere v32ref 20261224 o posterior. Son archivos de v32ref, no parte de `ide.js`; ver [IDE.es.md](IDE.es.md#leer-junto-al-programa).

## Las herramientas v32 en el IDE

`make ide` compila a WebAssembly su código fuente, el de los lenguajes de `LANGS`. Los árboles están junto a v32emu, o se indican: `V32CC=DIR` y demás. Toma de cada uno la versión 20261224 o posterior.

| árbol | qué se usa | ¿hay que compilarlo antes? |
|---|---|---|
| `V32CC` v32cc (C, C++, C#, BASIC) | el compilador; sus cabeceras y la biblioteca de C, compilada por el v32cc nativo | sí; lo hace `make ide` |
| `V32AS` v32as (en todo IDE) | el ensamblador y sus archivos incluidos | sí, por su analizador generado; lo hace `make ide` |
| `V32LUA` v32lua | el compilador y `lib/`; `v32synth.c`, para el sonido en **todo** IDE; su documento de la API, para completar | no, pero su analizador generado tiene que estar (`src/parser.c`, `src/lexer.c`: `make` en él una vez) |
| `V32CSHARP` v32csharp | el compilador y `lib/v32csharp/` | no |
| `V32CXX` v32c++ y v32c | el compilador, `v32/` y `libc/` | lo mismo |
| `V32BASIC` | el compilador y `lib/V32BASIC/` | no |
| `V32OPT` v32opt | el optimizador | no |
| `MEDIACONV` MEDIAtoVIRCON | el conversor, solo para `media.js` | no |

Para las cabeceras de la consola, el árbol de v32cc tiene las de las DevTools de Vircon32 (Copyright 2021-2024 Carra, BSD de 3 cláusulas).

## Solo para las pruebas

| | para |
|---|---|
| nada más que `make headless`, o `make` | `make test` solo (`tests/smoke.sh`), `tests/start.sh` |
| los paquetes de Python [Playwright](https://playwright.dev/python/) con su Chromium, y Pillow | `tests/*_page.py` |
| Node.js y un árbol de v32ref | `tests/library.js` |
| el paquete de Python Selenium, Firefox, geckodriver | `tests/ide_firefox.py` |
| el paquete de Python NumPy | `tests/wave_page.py` |
| el paquete de Python python-xlib; Xvfb; `import` de ImageMagick | `tests/menu/menu.py` |
| las DevTools de Vircon32 (`compile`, `assemble`, `packrom`, `wav2vircon`), o v32cc y v32as en su lugar | construir los cartuchos de prueba |
| `tools/oracle/` de v32sim: la ConsoleLogic original, compilada como referencia | `make test ORACLE=DIR` |

## Qué contiene cada archivo que se distribuye

| archivo | propio de v32emu | de otros |
|---|---|---|
| `v32emu`, `v32emu.exe` | `host/` | las bibliotecas de v32sim; SDL3 (enlazada, o dentro si era estática) |
| `v32emu-headless` | `host/headless.c` | las bibliotecas de v32sim |
| `embed.js`, `v32emu.html` | `host/`, `web/`, `lang/` | las bibliotecas de v32sim, SDL3, StubBios, el entorno de ejecución de Emscripten (MIT) y su biblioteca de C, musl (MIT) |
| `ide.js` | `ide/`, `lang/` | CodeMirror, codemirror-vim, dr_libs, stb_vorbis, las herramientas v32 con sus bibliotecas, V32SYNTH, el entorno de ejecución de Emscripten y musl |
| `v32ide.html` | | `embed.js`, `ide.js`, y `media.js` si se compiló |
| `media.js` | | MEDIAtoVIRCON, FFmpeg |
| `library/` | | las páginas, imágenes y ejemplos de v32ref |
