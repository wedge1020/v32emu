[English](02-building.md) | **Español** | [Français](02-building.fr.md)

# 2. Compilar el programa de escritorio

Este capítulo obtiene el código fuente, aporta las dos cosas que la compilación necesita de fuera (un árbol de v32sim y SDL3) y repasa
lo que hace el Makefile, objetivo por objetivo y paso por paso, instalación incluida. La compilación para la web es el
[capítulo 7](07-building-for-the-web.es.md). Todos los componentes y bibliotecas, con su versión y su licencia, figuran en
[docs/BUILD.md](../docs/BUILD.es.md).

Las órdenes y las salidas que se muestran se ejecutaron en Linux x86-64 con gcc 13 y GNU make 4.3, con SDL 3.4.22 compilada como biblioteca
estática. Para este capítulo no se probaron macOS, Windows ni los BSD; el usuario del proyecto ha compilado en macOS el programa de ventana. El programa para Windows se ha compilado de forma cruzada y se ha ejecutado bajo Wine, no en Windows mismo.

## Contenido

- [Qué necesitas](#qué-necesitas)
- [El código fuente](#el-código-fuente)
  - [v32sim junto a v32emu](#v32sim-junto-a-v32emu)
  - [v32sim como submódulo](#v32sim-como-submódulo)
  - [Qué se toma de v32sim](#qué-se-toma-de-v32sim)
  - [tools/fetch.sh](#toolsfetchsh)
- [La primera comprobación: make test](#la-primera-comprobación-make-test)
- [SDL3](#sdl3)
  - [Una SDL3 que ya tiene el sistema](#una-sdl3-que-ya-tiene-el-sistema)
  - [Compilar SDL3 a partir del código fuente](#compilar-sdl3-a-partir-del-código-fuente)
- [Objetivos de make](#objetivos-de-make)
- [Qué hace el Makefile](#qué-hace-el-makefile)
  - [Las tres bibliotecas](#las-tres-bibliotecas)
  - [Los objetos del anfitrión y el enlazado](#los-objetos-del-anfitrión-y-el-enlazado)
  - [Opciones de compilación y determinismo](#opciones-de-compilación-y-determinismo)
  - [Qué se vuelve a compilar](#qué-se-vuelve-a-compilar)
- [Con CMake](#con-cmake)
- [Instalar](#instalar)
  - [Qué va dónde](#qué-va-dónde)
  - [Un paquete](#un-paquete)
  - [Desinstalar](#desinstalar)
- [version, archive, clean, langcheck](#version-archive-clean-langcheck)
- [Windows](#windows)
- [Otros sistemas, con Zig](#otros-sistemas-con-zig)
- [macOS y BSD](#macos-y-bsd)
- [Resolución de problemas](#resolución-de-problemas)
- [Pruébalo](#pruébalo)

## Qué necesitas

| | para | imprescindible |
|---|---|---|
| un compilador de C (gcc o clang) y GNU make | todo | sí |
| un árbol de código fuente de v32sim, 20261224 o posterior | la consola, los dispositivos, el depurador, los estados guardados | sí |
| SDL3 (cabeceras y biblioteca), pkg-config | el programa de ventana | no para `make headless` |
| flex y bison | regenerar los analizadores de v32sim | no: v32sim lleva copias generadas en `gen/` |
| un archivo de BIOS | ejecutar cartuchos | sirve `bios/StubBios.v32` de v32sim |

GNU readline, que el propio v32sim necesita, **no** hace falta: las bibliotecas que se generan para v32emu se compilan sin ella.

## El código fuente

La compilación busca v32sim en este orden, y puedes imponerte a ambos:

```makefile
V32SIM  ?= $(if $(wildcard v32sim/core),v32sim,../v32sim)
```

Es decir: `v32sim/` dentro de v32emu si tiene un directorio `core/`; si no, `../v32sim` a su lado. `make V32SIM=DIR` indica cualquier otro
lugar.

### v32sim junto a v32emu

La disposición que se usa en el resto de esta serie:

```text
projects/
  v32emu/          <- aquí ejecutas make
  v32sim/
  v32cc/  v32as/  ...    (solo para el IDE y para crear cartuchos)
```

```sh
cd projects
git clone https://github.com/wedge1020/v32sim
cd v32emu && make
```

### v32sim como submódulo

Si quieres que tu copia de v32emu registre con qué v32sim se compiló y se probó, añádelo como submódulo, una vez:

```sh
cd v32emu
git submodule add https://github.com/wedge1020/v32sim
git commit -m "v32sim as a submodule"
```

Quien clone después tu repositorio usa `git clone --recurse-submodules` o, tras un clon normal,
`git submodule update --init`. El submódulo fija un commit: `git -C v32sim pull` seguido de `git add v32sim` mueve la marca.
Un submódulo que no se ha extraído es un directorio vacío, así que la prueba `wildcard` de arriba falla y la compilación va a
`../v32sim`.

### Qué se toma de v32sim

| ruta de v32sim | para qué se usa |
|---|---|
| `Makefile` (su objetivo `core`) | compila las bibliotecas |
| `core/`, incluido `core/math/` | la consola |
| `devices/` | v32kbd, v32mouse, almacenamiento, serie |
| `src/`, y `gen/` o flex y bison | el depurador, el grabador, la entrada programada, las capturas de pantalla, el escritor de WAV |
| `inc/` | cabeceras |
| `bios/StubBios.v32` | integrada en las páginas web; útil en todas partes |
| `tools/oracle/`, `tests/` | solo para `make test` |

### tools/fetch.sh

Para tenerlo todo de una vez, clona v32emu y deja que su script clone lo demás a su lado:

```sh
git clone https://github.com/wedge1020/v32emu
cd v32emu && sh tools/fetch.sh
```

Clona v32sim, v32cc, v32as, v32lua, v32csharp, v32cxx, V32BASIC, v32opt y v32ref en la carpeta de arriba, deja como está lo que ya haya, e imprime en qué commit está cada uno. `sh tools/fetch.sh v32sim` trae solo lo que necesita el programa de escritorio; `-b BRANCH` toma esa rama donde un repositorio la tenga, y `-d FOLDER` pone los clones en otro sitio.

## La primera comprobación: make test

```sh
make test
```

Compila `v32emu-headless` y ejecuta `tests/smoke.sh`, que no necesita SDL ni más proyecto que v32sim: un pequeño cartucho que está en el repositorio corre durante 400 fotogramas, y sus imágenes, sonido, RAM, tarjeta de memoria y carga deben ser lo que dice `tests/smoke/smoke.sums`, lo mismo en todos los sistemas. Termina con:

```text
smoke test: all the same, 7 files, and the debugger answers
```

Ejecútalo tras la primera compilación en un equipo nuevo. Las pruebas largas están en el [capítulo 4](04-headless-and-tests.es.md).

## SDL3

El Makefile pide a pkg-config las opciones del compilador y del enlazador:

```makefile
ifneq ($(SDL3),)
PCPATH   = PKG_CONFIG_PATH=$(SDL3)/lib/pkgconfig:$(SDL3)/lib64/pkgconfig:$(PKG_CONFIG_PATH)
PCSTATIC = --static
endif
SDLC    = $(shell $(PCPATH) pkg-config --cflags sdl3)
SDLL    = $(shell $(PCPATH) pkg-config $(PCSTATIC) --libs sdl3)
```

Así que hay dos casos. Sin `SDL3=`, pkg-config encuentra la SDL3 del sistema como encuentra cualquier biblioteca. Con `SDL3=PREFIX`, el
directorio que fue el prefijo de instalación de SDL, su archivo `.pc` se busca primero y las bibliotecas se piden con `--static`,
que añade aquello de lo que depende una `libSDL3.a` estática.

El código usa solo interfaces de SDL 3; SDL2 no sirve. Una cosa necesita SDL 3.4: el escalado nítido de pixel art
(`SDL_SCALEMODE_PIXELART`); con una SDL 3 más antigua el programa usa ahí el escalado por vecino más próximo.

### Una SDL3 que ya tiene el sistema

Las distribuciones recientes la empaquetan (en Debian y sus parientes el paquete de desarrollo es `libsdl3-dev`, en Fedora
`SDL3-devel`, con Homebrew `sdl3`). Las más antiguas, entre ellas Ubuntu 24.04, no. Compruébalo con:

```sh
pkg-config --modversion sdl3
```

Un número de versión significa que basta con `make`. Los nombres de paquete de arriba no se probaron para este capítulo.

### Compilar SDL3 a partir del código fuente

Descarga una versión de <https://github.com/libsdl-org/SDL/releases>. El archivo `docs/README-linux.md` de SDL enumera los paquetes de desarrollo
que hay que instalar antes (X11, Wayland, ALSA, PulseAudio, PipeWire, cabeceras de udev, etcétera). Esto importa más de lo habitual: el paso
de configuración de SDL deja fuera todo sistema de vídeo o sonido cuyas cabeceras no encuentre, y la compilación termina bien de todos modos.

```sh
cmake -S SDL3-3.4.22 -B build-sdl -DCMAKE_BUILD_TYPE=Release \
      -DSDL_SHARED=OFF -DSDL_STATIC=ON -DCMAKE_INSTALL_PREFIX=$HOME/sdl3
cmake --build build-sdl --parallel
cmake --install build-sdl

cd v32emu
make SDL3=$HOME/sdl3
```

Estas órdenes de SDL no se volvieron a ejecutar para este capítulo; el programa se enlazó con una SDL 3.4.22 estática compilada de antemano.

Aquí lo cómodo es una compilación estática. SDL carga las bibliotecas de X11, Wayland y sonido en tiempo de ejecución con `dlopen`, así que el
`v32emu` resultante se enlaza al compilar con poco más que libc y libm, y puedes copiarlo a otras máquinas de
la misma distribución sin instalar SDL en ellas. Si en cambio compilas SDL como biblioteca compartida, el Makefile no añade ninguna
ruta de búsqueda en tiempo de ejecución: define `LD_LIBRARY_PATH`, o instala SDL donde busque el enlazador dinámico y ejecuta `ldconfig`.

## Objetivos de make

| objetivo | compila | necesita |
|---|---|---|
| `make` (`all`) | `build/native/v32emu` y `v32emu-headless` | SDL3 |
| `make headless` | solo `build/native/v32emu-headless` | nada de SDL |
| `make web` | `build/web/`: `index.html`, `embed.js`, `v32emu.html`, `v32emu-headless.js` | Emscripten, `SDL3_WEB=` |
| `make web-headless` | `build/web/v32emu-headless.js` y `.wasm`, para Node | Emscripten |
| `make ide` | `build/web/ide.js` y las páginas que lo rodean | Emscripten, los proyectos de las herramientas |
| `make test` | la prueba corta; con `ORACLE=` y más, todas ([capítulo 4](04-headless-and-tests.es.md)) | v32sim |
| `make dist`, `make dist-web` | zips como los de las publicaciones ([docs/BUILD.es.md](../docs/BUILD.es.md#paquetes)) | un `make` terminado, o `make web ide`; zip |
| `make dist-all` | todos los paquetes que este equipo puede hacer ([docs/BUILD.es.md](../docs/BUILD.es.md#todos-los-paquetes-de-una-vez)) | Emscripten, Zig |
| `make install`, `make sysinstall` | copia lo que se ha compilado ([más abajo](#instalar)) | un `make` terminado |
| `make uninstall`, `make sysuninstall` | elimina esas copias | |
| `make version` | muestra o fija la versión | |
| `make langcheck` | comprueba las traducciones y los enlaces | python3 |
| `make archive` | un zip del código fuente | zip |
| `make clean` | elimina `build/` y `tests/build/` | |

Variables que puedes definir en la línea de órdenes:

| variable | valor por defecto | significado |
|---|---|---|
| `V32SIM` | `v32sim`; si no, `../v32sim` | el árbol de v32sim |
| `SDL3` | vacío (pkg-config) | prefijo de una SDL3 nativa |
| `OPT` | `-O2` | opciones de optimización, que se pasan también a la compilación de v32sim |
| `CC` | `cc` | el compilador nativo; uno de MinGW-w64 compila los programas para Windows |
| `WINDRES` | el `windres` del propio compilador | recursos de Windows |
| `SDL3_WEB`, `EMCC`, `EMAR`, `NODE` | vacío, `emcc`, junto a `emcc`, `node` | compilación web |
| `PREFIX` | `/usr/local` | dónde pone las cosas `sysinstall`; además, queda compilado dentro de `v32emu` |
| `DESTDIR` | vacío | un directorio que se antepone a los destinos de `sysinstall` |
| `VROOT`, `USRLIB` | `PREFIX/Vircon32/v32tools`, `~/.local/lib/v32emu` | dónde van los datos (ver más abajo) |

## Con CMake

El Makefile es la compilación que describe este tutorial. Para un entorno o un empaquetador que espere CMake hay también un `CMakeLists.txt`, para los dos programas. Necesita lo mismo: v32sim junto a esta carpeta y SDL3, que busca en el sistema; `-DCMAKE_PREFIX_PATH` nombra una que haya hecho [`tools/sdl3-native.sh`](#compilar-sdl3-a-partir-del-código-fuente).

```console
$ cmake -S . -B build/cmake -DCMAKE_PREFIX_PATH=$HOME/sdl3
...
-- v32sim: /home/you/v32sim
-- SDL3: 3.4.22
-- Build type: Release
-- Install prefix: /usr/local
--  * programs -> bin: v32emu-headless;v32emu
--  * data     -> Vircon32/v32tools/v32emu
$ cmake --build build/cmake -j4
...
[100%] Built target v32emu
$ ctest --test-dir build/cmake
1/2 Test #1: smoke ............................   Passed    0.15 sec
2/2 Test #2: start ............................   Passed    4.10 sec
$ build/cmake/v32emu CARTRIDGE.v32
$ cmake --install build/cmake --prefix ~/.local
```

Sin SDL3 lo dice y compila solo `v32emu-headless`. Una carpeta de compilación conserva sus ajustes: borra `build/cmake` para empezar de nuevo. Las páginas web y el paquete publicado siguen siendo cosa del Makefile, y los objetivos del mismo nombre lo llaman: `cmake --build build/cmake --target ide`. Las demás opciones están en [docs/BUILD.es.md](../docs/BUILD.es.md#cmake).

## Instalar

```sh
make                       # first build, as yourself
sudo make sysinstall       # for everyone on the computer
make install               # or: for you alone
```

`install` y `sysinstall` solo copian. No dependen de ningún archivo objeto, así que no compilan nada, y `sudo make sysinstall` no deja
archivos de root en tu árbol. Sin una compilación terminada se detienen con `run make first (with the same options)`; sin un
v32sim, del que toman `bios/StubBios.v32`, con `no v32sim at V32SIM=...`.

### Qué va dónde

| | `make install` | `make sysinstall` |
|---|---|---|
| `v32emu`, `v32emu-headless` | `~/bin/bin.ARCH/` si ese directorio existe (`ARCH` es `uname -m`); si no, `~/bin/` | `PREFIX/bin/` |
| los datos | `~/.local/lib/v32emu/` | `PREFIX/Vircon32/v32tools/v32emu/` |

Los datos son `StubBios.v32`, los README y `CHANGES.md`, `docs/`, `tutorial/`, `tools/v32page.py`, y `web/` con las
páginas de `make web` y `make ide`, si se han generado. Comprueba que `~/bin` está en tu `PATH`.

`PREFIX` tiene que ser el mismo al compilar, porque `v32emu` lleva compilada dentro la ruta `PREFIX/Vircon32`:

```sh
make clean && make PREFIX=/opt/v32
sudo make sysinstall PREFIX=/opt/v32
```

(Cambiar solo `PREFIX` no deja nada desfasado). El programa instalado busca una StubBios en
`PREFIX/Vircon32/v32tools/v32emu/`, en ese mismo lugar relativo a sí mismo, y en `~/.local/lib/v32emu/`
([capítulo 3](03-using-the-desktop-program.es.md#la-bios)). Otro `VROOT` hay que dárselo tanto a `make` como
a `sysinstall`: queda compilado dentro. Con otro `USRLIB` los archivos se copian allí, pero el programa no mira en ese sitio.

### Un paquete

`DESTDIR` se antepone a todos los destinos de `sysinstall`, para el empaquetador que reúne los archivos antes de que vayan a su
máquina:

```sh
make sysinstall DESTDIR=/tmp/pkg
```

```text
install -d /tmp/pkg/usr/local/bin && install -m 755 build/native/v32emu build/native/v32emu-headless /tmp/pkg/usr/local/bin/
Installed v32emu and v32emu-headless in /tmp/pkg/usr/local/bin, the data in /tmp/pkg/usr/local/Vircon32/v32tools/v32emu
```

```text
/tmp/pkg/usr/local/bin/v32emu
/tmp/pkg/usr/local/bin/v32emu-headless
/tmp/pkg/usr/local/Vircon32/v32tools/v32emu/
    CHANGES.md  README.md  README.es.md  README.fr.md  StubBios.v32
    docs/  tools/  tutorial/  web/
```

`DESTDIR` no queda compilado en nada.

### Desinstalar

`make uninstall` y `sudo make sysuninstall` eliminan los dos programas y el directorio de datos, con los mismos `PREFIX`,
`DESTDIR`, `VROOT` y `USRLIB` que al instalar. Los directorios que están por encima se quedan. No se tocan las tarjetas de memoria,
los estados guardados ni los ajustes de nadie (`~/.local/v32emu/`).

## Qué hace el Makefile

Una compilación completa desde cero:

```sh
make SDL3=$HOME/sdl3
```

```text
cc --std=gnu18 -O2 -funsigned-char -ffp-contract=off -fwrapv -fno-strict-aliasing -DVIRCON32_ROOT='"/usr/local/Vircon32"' -DV32EMU_DATA='"/usr/local/Vircon32/v32tools/v32emu"' -Wall -Wno-pointer-sign -I../v32sim/inc -I../v32sim/core -I.../include  -c host/main.c -o build/native/main.o
...
cc -o build/native/v32emu build/native/main.o build/native/devices.o build/native/panel.o build/native/console.o build/native/trace.o build/native/lang.o build/native/files.o build/native/menu.o build/native/lib/libv32debug.a build/native/lib/libv32devices.a build/native/lib/libv32core.a -L.../lib -lSDL3 -pthread -lm  -lm
...
```

Tardó aproximadamente medio minuto con dos núcleos. Ves compilarse los archivos del anfitrión, pero no los de v32sim: ese paso se ejecuta en silencio.

### Las tres bibliotecas

```makefile
$(N)/$(CORE): FORCE
	@$(MAKE) --no-print-directory -s -C $(V32SIM) core CC="$(CC)" OPT="$(OPT)" LIBDIR=$(CURDIR)/$(N)/lib
```

Es un make recursivo dentro del árbol de v32sim, con su objetivo `core`. `LIBDIR` apunta de vuelta al `build/` de v32emu, de modo que los
objetos y los archivos de biblioteca acaban en `build/native/lib/` y las compilaciones nativa y web no se sobrescriben. (Lo único
que puede escribirse dentro del árbol de v32sim son su analizador léxico y su analizador sintáctico generados, en `obj/`). `FORCE` es un objetivo que nunca está
al día: el submake se ejecuta cada vez y decide por sí mismo qué ha cambiado.

| biblioteca | a partir de | contenido |
|---|---|---|
| `libv32core.a` | `core/` | la consola, y versiones vacías de sus ganchos (`hooks_none.c`) |
| `libv32devices.a` | `devices/` | v32kbd, v32mouse, v32dev |
| `libv32debug.a` | `src/` sin las partes que solo tienen sentido en un programa de terminal (`main.c`, `args.c`, ...) | el depurador, el grabador, la entrada programada, las capturas de pantalla, el escritor de WAV |

Un *gancho* (*hook*) es aquí una función que la consola llama para avisar a alguien de un suceso (un dibujo de la GPU, el sonido de un fotograma, una trampa). El
núcleo trae versiones que no hacen nada; un programa que enlace la biblioteca del depurador antes que el núcleo obtiene las reales, por las reglas
corrientes del enlazado estático. Por eso el orden en la línea de enlazado es depurador, dispositivos, núcleo, y por eso el núcleo no se compila con
optimización en tiempo de enlazado.

### Los objetos del anfitrión y el enlazado

`host/headless.c`, `devices.c` y `lang.c` se compilan sin las opciones de SDL; `main.c`, `panel.c`, `console.c`, `trace.c`,
`files.c` (carpetas, tarjetas, ajustes) y `menu.c`, con ellas, y con `-DVIRCON32_ROOT` y `-DV32EMU_DATA`, los lugares donde `files.c` busca
lo instalado. La compilación web omite los dos últimos. Después, dos enlazados: `v32emu` a partir de los objetos con SDL, las tres bibliotecas y SDL; `v32emu-headless` a partir de `headless.o`,
`devices.o`, `lang.o`, las bibliotecas y `-lm`.

### Opciones de compilación y determinismo

El mismo cartucho con las mismas entradas debe dar la misma memoria, las mismas imágenes y el mismo sonido en cualquier ordenador. De ello dependen las pruebas,
y también la reproducción V32TRACE de una sesión grabada. C deja en manos del compilador varias cosas que romperían esto:

| opción | qué impide |
|---|---|
| `-ffp-contract=off` | fundir `a * b + c` en una sola instrucción de multiplicar y sumar, que redondea una vez en lugar de dos. GCC lo hace por defecto en modo GNU C en las arquitecturas que tienen la instrucción (ARM64 entre ellas), así que un resultado en coma flotante diferiría en su último bit del de x86-64 |
| `-fwrapv` | que el optimizador suponga que la aritmética de enteros con signo nunca desborda. Los enteros de la consola dan la vuelta; con esta opción, el código C que los imita también |
| `-fno-strict-aliasing` | que el optimizador suponga que una palabra vista como `float` y como `int` son objetos sin relación. La consola tiene un solo tipo de palabra, y el código la reinterpreta |
| `-funsigned-char` | que `char` tenga signo en x86 y no lo tenga en ARM |
| `--std=gnu18` | un cambio de dialecto del lenguaje con un compilador más nuevo |
| `-mno-nontrapping-fptoint` (web) | que un float demasiado grande para un entero se convierta en el límite entero más cercano; sin ella el resultado es `0x80000000`, como en x86 |

Las funciones matemáticas son la otra fuente de diferencias: `sin`, `cos`, `log`, `pow`, `acos` y `atan2` de distintas bibliotecas
de C discrepan en el último bit. Por eso el núcleo lleva sus propias copias en `core/math/` (de optimized-routines de Arm
y de fdlibm), cuyos resultados son los de glibc 2.39. La opción `--host-math` de los programas vuelve al comportamiento del
anfitrión, para comparar con una ConsoleLogic oficial compilada en la misma máquina.

El objetivo `core` de v32sim aplica él mismo estas opciones a las bibliotecas; las `CFLAGS_` de v32emu las aplican a los archivos del anfitrión. Si
añades opciones mediante `OPT`, no las deshagas: `OPT="-O3 -ffast-math"` pondría `-ffast-math` en todas las líneas y renunciaría a la
garantía.

### Qué se vuelve a compilar

Cada objeto del anfitrión depende de todas las cabeceras del anfitrión, de las cabeceras de `inc/` y `core/` de v32sim y del Makefile. Cambiar **las opciones o el
compilador** en la línea de órdenes no deja nada desfasado. Ejecuta `make clean` entre, por ejemplo, una compilación con gcc y otra con clang,
o antes de cambiar `OPT` o `PREFIX`.

## version, archive, clean, langcheck

```sh
make version
```

```text
v32emu 20261224-dev
```

`make version VERSION=20261225-dev` reescribe `host/version.h`, de una sola línea: `#define VERSION "..."`. El programa la imprime en su
texto de uso.

`make archive` ejecuta primero `make clean`, así que **borra tu compilación**, y después escribe `../v32emu-project-YYYYMMDD.zip` con la
parte de fecha de la versión. Deja fuera `v32sim/`, otros zip, parches y copias de seguridad del editor.

Antes, lo que hay en `build/dist` de esta versión, y las páginas web si `make web ide` las ha hecho, se pone junto al archivo como `../v32emu-VERSION-SISTEMA-CPU.zip` y `../v32emu-VERSION-web.zip`; entonces desaparece un paquete anterior para el mismo sistema.

`make clean` borra `build` y `tests/build`, y los archivos de días anteriores: `../v32emu-project-` con ocho cifras y `.zip`. Uno con una palabra propia detrás de la fecha (`v32emu-project-20261226-before-sdl.zip`) se queda.

`make langcheck` ejecuta tres scripts: `tools/lang.py check` (cada texto de las páginas y del programa tiene su versión en español y en
francés), `tools/checki18n.py` (cada página Markdown tiene sus traducciones, con los mismos encabezados y número de bloques de código)
y `tools/checklinks.py` (los enlaces relativos y las anclas llevan a alguna parte). El [capítulo 18](18-translating.es.md) da los detalles.

## Windows

Los programas para Windows se compilan con MinGW-w64, en el terminal UCRT64 de [MSYS2](https://www.msys2.org) o con un compilador cruzado en otro sistema. El Makefile pregunta al compilador para qué compila (`$(CC) -dumpmachine`); para Windows los nombres acaban en `.exe`, `host/windows/` añade un icono, información de versión y un manifiesto, y el enlazado es estático, así que no le acompaña ninguna DLL.

En el terminal UCRT64:

```sh
pacman -S mingw-w64-ucrt-x86_64-gcc mingw-w64-ucrt-x86_64-cmake mingw-w64-ucrt-x86_64-ninja mingw-w64-ucrt-x86_64-pkgconf make
sh tools/sdl3-native.sh SDL_SOURCE $HOME/sdl3 -DCMAKE_C_COMPILER=gcc
make CC=gcc SDL3=$HOME/sdl3
make test CC=gcc
```

`tools/sdl3-native.sh` compila SDL3 como biblioteca estática. Desde Linux, dale el archivo de toolchain de SDL y nombra el compilador cruzado:

```sh
sh tools/sdl3-native.sh SDL_SOURCE $HOME/sdl3-win -DCMAKE_TOOLCHAIN_FILE=SDL_SOURCE/build-scripts/cmake-toolchain-mingw64-x86_64.cmake
make CC=x86_64-w64-mingw32-gcc SDL3=$HOME/sdl3-win
```

El programa instalado busca la BIOS del emulador original en `C:/Program Files/Vircon32`, y también en `../Emulator/Bios/` a partir de su propia carpeta. Tus archivos están en `%APPDATA%\v32tools\v32emu\`. `serial:stdio` no existe allí. El programa compilado de forma cruzada dio bajo Wine las mismas imágenes, sonido, RAM y tarjetas de memoria que en Linux; no se ha ejecutado en Windows mismo.

## Otros sistemas, con Zig

En un equipo puedes hacer los paquetes de otros: en un Mac los de Windows y Linux, por ejemplo. Un compilador para otro sistema necesita también las cabeceras y las bibliotecas de ese sistema. [Zig](https://ziglang.org) trae en una sola descarga un compilador de C (clang) con las bibliotecas de C de Windows y de Linux, que se llama con `zig cc`.

```sh
brew install zig cmake pkg-config zstd                   # on a Mac; or: pip install ziglang, and ZIG="python3 -m ziglang" behind make
make release-build TARGET=windows-x86_64
make release-build TARGET="linux-x86_64 linux-arm64"
make release-build TARGET=all WEBFILES=v32emu-VERSION-web.zip
```

`TARGET` es `windows-x86_64`, `windows-arm64`, `linux-x86_64`, `linux-arm64` (también una Raspberry Pi con un sistema de 64 bits) o `linux-armv7-rpi` (una con un sistema de 32 bits, a partir de la Raspberry Pi 2), varios de ellos, o `all`. Los zip llegan a `build/dist/`, con el IDE dentro como en el paquete de este sistema; `make release-upload` los lleva todos.

```console
$ make release-build TARGET=windows-x86_64
== zig and SDL3 for windows-x86_64
SDL3 with zig 0.17.1, once, into ~/.cache/v32emu/cross/sdl3-3.4.22-windows-x86_64-zig0.17.1 (some minutes; ...)
== v32emu-VERSION-windows-x86_64
...
== the tests
NOT RUN: there is no Wine here
...
build/dist/v32emu-VERSION-windows-x86_64.zip is ready. Into the release on GitHub: make release-upload
```

Lo que ocurre, en orden:

1. `tools/zig-tools.sh` escribe pequeños scripts con los nombres de un compilador cruzado corriente, `x86_64-windows-gnu-gcc`, `-ar`, `-windres` y demás, cada uno de los cuales llama a Zig. Así el Makefile y CMake no necesitan saber nada de Zig.
2. Para Linux, `tools/linux-headers.py` descarga las cabeceras de X11, Wayland, PipeWire, ALSA y el resto de los paquetes de Ubuntu 22.04, comprobadas con sumas conocidas, y compila `wayland-scanner` si no lo hay. SDL3 solo necesita las cabeceras: las bibliotecas mismas las carga cuando el programa se ejecuta. Windows no necesita nada aquí.
3. `tools/cross.sh` compila con ello SDL3, como biblioteca estática.
4. `tools/release-build.sh` compila v32emu, mira qué necesita a su lado y hace el zip.

Los pasos 1 a 3 tardan unos minutos la primera vez. Lo que hacen se queda en `~/.cache/v32emu/cross` (`SDL3_KEEP=` para otro lugar) y se hace de nuevo para otra versión de Zig o de SDL3. Si algo va mal con ello, borra esa carpeta.

**Un programa para otro sistema no se prueba, salvo que este equipo pueda ejecutarlo**: Windows x86_64 con [Wine](https://www.winehq.org), y Linux del otro procesador, en Linux, con `qemu-user` y la biblioteca de C de ese procesador (Debian: `qemu-user libc6-arm64-cross`). Entonces se ejecuta la prueba rápida, con el programa y con el del zip, que compara imágenes, sonido y memoria; el programa con ventana no se arranca. Si no, el script dice al final **NOT TRIED OUT** (sin probar). Arranca un paquete así una vez en su sistema antes de dárselo a otros.

- `GLIBC=2.31`, el valor por defecto, es la biblioteca de C más antigua con la que funcionan los programas de Linux: Debian 11 y Ubuntu 20.04 la tienen. Para `linux-armv7-rpi` es la 2.36, la de Raspberry Pi OS 12. Los paquetes del workflow necesitan la de Debian 12.
- Solo los cinco destinos de arriba. Un programa de macOS necesita las cabeceras de Apple, así que hay que hacerlo en un Mac; OpenBSD y Haiku quedan para el workflow.
- Los programas de Windows usan la biblioteca de C que Windows 10 y posteriores llevan incorporada.

Para compilar para otro sistema sin hacer un paquete, para un vistazo rápido:

```sh
sh tools/cross.sh windows-x86_64 ~/.cache/v32emu/cross   # its last two lines: CC=... and SDL3=...
make CC=... SDL3=... AR=...-ar N=build/windows           # AR: as CC, with -ar in place of -gcc
```

Probado con Zig 0.17.1 en Linux: Windows x86_64 con Wine, Linux x86_64 y Linux arm64 con QEMU dieron las mismas imágenes, sonido y memoria que el programa hecho con gcc. Windows arm64 se compiló, pero no se ejecutó. **Para este capítulo no se probó un Mac como equipo que compila.**

## macOS y BSD

**Nada de este apartado se probó para este capítulo.**

**Nada de este apartado se probó para este capítulo.**

- **macOS**: instala las herramientas de línea de órdenes de Xcode, y después SDL3 y pkg-config (por ejemplo con Homebrew). `make` funciona tal como
  está escrito: el usuario del proyecto ha compilado allí el programa de ventana y ha jugado con él.
- **OpenBSD, FreeBSD**: el Makefile usa construcciones de GNU make, así que usa `gmake`, y pasa `CC=clang` si `cc` no es lo que
  quieres. v32sim tiene su propio soporte para BSD.

## Resolución de problemas

| mensaje o síntoma | causa y remedio |
|---|---|
| `Package 'sdl3', required by 'virtual:world', not found`, y después `fatal error: SDL3/SDL.h: No such file or directory` | pkg-config no tiene SDL3. Instálala, o pasa `SDL3=PREFIX`, o compila solo `make headless` |
| `make[1]: *** ../v32sim: No such file or directory.  Stop.` | no hay v32sim donde mira el Makefile. Clónalo, o pasa `V32SIM=DIR` |
| `No rule to make target 'core'` | un v32sim demasiado antiguo |
| errores sobre nombres que no existen en `v32core.h` o `v32debug.h` | v32sim más antiguo de lo que necesita este v32emu: actualízalo |
| `make SDL3=...` sigue sin encontrar SDL | el prefijo debe contener `lib/pkgconfig/sdl3.pc` o `lib64/pkgconfig/sdl3.pc` |
| `error while loading shared libraries: libSDL3.so.0` | una SDL compartida fuera de las rutas del enlazador; ver arriba |
| `video: No available video device` al arrancar (con el programa en español, `vídeo: ...`) | no hay pantalla (una sesión ssh sin reenvío), o SDL se compiló sin las cabeceras de X11 y Wayland. En un servidor usa el programa sin interfaz |
| `no sound: ...` (`sin sonido: ...`) | lo mismo para el audio; el programa funciona sin sonido |
| errores de enlazado raros tras cambiar de compilador o de `OPT` | `make clean` |
| bloques grises en lugar de letras con acento | v32emu anterior a 20261226 con SDL 3.4.0 a 3.4.20: un error en la fuente de SDL. Un v32emu más nuevo dibuja él mismo estas letras |
| `cross.sh: no Zig here` | `brew install zig`, o `pip install ziglang` y `make ... ZIG="python3 -m ziglang"` |
| `linux-headers.py: ... does not come` | no hay red, o un servidor está caído: `UBUNTU=https://DIRECCIÓN/ubuntu` indica otro |

**Para decir de qué está hecho un programa**, en un informe de error: `--version`, u **Opciones** en el menú, que lo tiene también en Windows, donde un programa con ventana no tiene salida estándar. Ambos nombran v32sim, SDL3 (la que se ejecuta, y aquella con la que se compiló si es otra) y el compilador; Opciones nombra además los controladores que SDL usa para la ventana, el dibujo y el sonido.

## Pruébalo

1. `make headless` en una máquina sin SDL. Debe terminar y dejar `build/native/v32emu-headless`; al ejecutarlo sin
   argumentos imprime su texto de uso y sale con estado 1.
2. `make` una segunda vez sin cambiar nada. make ejecuta el submake de v32sim, en silencio, y no compila nada.
3. `make version VERSION=20300101-test`, después `make` y `build/native/v32emu --help`. Se recompilan todos los archivos del anfitrión (la
   cabecera cambió) y la versión nueva está en la primera línea. Restaura el valor anterior.
4. `nm -C build/native/lib/libv32core.a | grep -c ' T '`, y lo mismo para las otras dos bibliotecas, para ver cuánto exporta cada
   una.
5. Rómpelo a propósito: `make V32SIM=/nowhere headless`. Deberías ver el mensaje `No such file or directory` de la tabla.

Anterior: [Introducción](01-introduction.es.md) · Arriba: [Índice](README.es.md) · Siguiente: [Usar el programa de escritorio](03-using-the-desktop-program.es.md)
