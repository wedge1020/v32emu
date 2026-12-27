[English](10-the-ide.md) | **Español** | [Français](10-the-ide.fr.md)

# 10. El IDE: compilarlo y trabajar en él

El IDE es una sola página web que contiene un editor, los compiladores y el ensamblador de las v32tools, editores de texturas, mapas de baldosas, música y sonidos, el optimizador v32opt, un empaquetador de cartuchos, el emulador y el depurador de v32sim. Todo ello se ejecuta en el navegador del visitante. El servidor solo entrega archivos.

Este capítulo lo construye a partir de los fuentes de los proyectos de las herramientas y después lo recorre: un primer proyecto, un error, un punto de interrupción, un proyecto de varios archivos, las reglas con las que el IDE decide qué está compilando y dónde se guarda tu trabajo. Cómo hace todo esto por dentro es el tema de los capítulos [11](11-inside-the-ide.es.md) y [12](12-editor-and-projects.es.md). La página de referencia es [docs/IDE.md](../docs/IDE.es.md). Lo que una página puede omitir, fijar o añadir es el tema del capítulo [21](21-configuring-the-ide.es.md).

## Contenido

- [Qué hace falta para construirlo](#qué-hace-falta-para-construirlo)
  - [Los árboles de fuentes](#los-árboles-de-fuentes)
  - [La línea de make](#la-línea-de-make)
  - [media.js, el conversor opcional](#mediajs-el-conversor-opcional)
  - [Los archivos resultantes](#los-archivos-resultantes)
- [Un primer proyecto](#un-primer-proyecto)
- [Ejecutar, un error](#ejecutar-un-error)
- [Un punto de interrupción](#un-punto-de-interrupción)
- [Un proyecto de varios archivos](#un-proyecto-de-varios-archivos)
- [Desde cero: una imagen, un archivo MIDI, un programa](#desde-cero-una-imagen-un-archivo-midi-un-programa)
- [En tu propio equipo: v32emu --ide](#en-tu-propio-equipo-v32emu---ide)
- [Cómo decide el IDE qué es un proyecto](#cómo-decide-el-ide-qué-es-un-proyecto)
- [Opciones](#opciones)
- [Qué se lee de los archivos de construcción](#qué-se-lee-de-los-archivos-de-construcción)
- [Texturas, sonidos y la definición de ROM](#texturas-sonidos-y-la-definición-de-rom)
- [Abrir carpeta, Importar y Exportar](#abrir-carpeta-importar-y-exportar)
- [El almacenamiento y sus límites](#el-almacenamiento-y-sus-límites)
- [Una página para una práctica](#una-página-para-una-práctica)
- [Pruébalo](#pruébalo)

## Qué hace falta para construirlo

Necesitas lo que necesita `make web` (capítulo [7](07-building-for-the-web.es.md)): Emscripten (capítulo [6](06-emscripten.es.md)), SDL3 compilada para la web, un árbol de fuentes de v32sim y Python 3. Además necesitas los árboles de fuentes de las herramientas que entran en la página. No se descarga nada durante la construcción.

El Emscripten tiene que ser lo bastante reciente como para que su clang conozca la directiva de C23 `#embed` (clang 19 o posterior), porque el runtime de v32lua se incluye de esa forma. Un `emcc` 3.1.6, como el que empaquetan algunas distribuciones, se detiene con `invalid preprocessing directive`. La construcción que se muestra aquí usó Emscripten 4.0.9.

### Los árboles de fuentes

El `Makefile` espera los proyectos uno al lado del otro. Cada uno tiene una variable para indicar otro lugar.

| variable | por defecto | qué toma de él el IDE | ¿hay que compilarlo antes allí? |
|---|---|---|---|
| `V32SIM` | `v32sim/` o `../v32sim` | el núcleo de la consola y el depurador, para el emulador | no |
| `V32CC` | `../v32cc` | fuentes del compilador, cabeceras, bibliotecas de C (`bin/lib/*.v32a`) | **sí**: las bibliotecas las genera su propia compilación |
| `V32AS` | `../v32as` | fuentes del ensamblador, archivos `.inc` | **sí**: `build/parser.tab.c` y `build/lexer.c` los generan bison y flex |
| `V32LUA` | `../v32lua` | fuentes del compilador y del runtime, bibliotecas de Lua, `doc/API.md`, el sintetizador `v32synth.c` | no |
| `V32CSHARP` | `../v32csharp` | fuentes del compilador, biblioteca de C# | no |
| `V32CXX` | `../v32cxx` | fuentes de v32c++, sus cabeceras y biblioteca de C | deben existir `src/parser.c` y `src/lexer.c` |
| `V32BASIC` | `../V32BASIC` | fuentes del traductor, runtime, `docs/USAGE.md` | no |
| `V32OPT` | `../v32opt` | fuentes del optimizador; déjala vacía (`V32OPT=`) para prescindir del optimizador | no |
| `MEDIACONV` | `../MEDIAtoVIRCON` | fuentes del conversor, solo para `media.js` | no |
| `V32REF` | ninguno | los tutoriales y ejemplos, copiados en `library/`; solo si lo indicas | no |

El `Makefile` pide árboles de las herramientas con fecha 20261224 o posterior. `LANGS="c asm"` incluye solo algunos lenguajes, genera un `ide.js` más pequeño y necesita únicamente los árboles de esos lenguajes, además de v32as y v32lua ([capítulo 21](21-configuring-the-ide.es.md#qué-mete-make-ide)). Las páginas de este capítulo se produjeron con v32cc y v32as `20261220-dev`, v32lua, v32csharp y v32c++ `20261223-dev`, V32BASIC `20261222-dev` y MEDIAtoVIRCON `20261221-dev`.

La razón por la que dos árboles necesitan antes una compilación nativa: las bibliotecas de C de v32cc son archivos de objetos de Vircon32, que se generan ejecutando el propio v32cc, y el analizador de v32as es código generado. La construcción del IDE compila C a WebAssembly; no ejecuta los pasos nativos de otros proyectos. Por eso `make ide` ejecuta antes `make` en estos dos, sin ninguna de las opciones que se le dan; `BUILD_TOOLS=` lo omite.

Si falta un árbol o no está preparado, se informa por su nombre. Las comprobaciones son líneas como esta del `Makefile`:

```makefile
	@test -f $(V32AS)/build/parser.tab.c || { echo "make ide: no v32as, built, at V32AS=$(V32AS)"; exit 2; }
```

### La línea de make

```sh
make ide SDL3_WEB=$HOME/sdl3-web
```

`SDL3_WEB` es el prefijo de la compilación web de SDL3 (capítulo [7](07-building-for-the-web.es.md)). Sin ella, `~/sdl3-web`. Los demás árboles se buscan como `../NOMBRE` y `../NOMBRE.git`; si están en otro sitio, indícalos:

```sh
make ide SDL3_WEB=$HOME/sdl3-web V32CC=/src/v32cc V32AS=/src/v32as V32LUA=/src/v32lua \
         V32CSHARP=/src/v32csharp V32CXX=/src/v32cxx V32BASIC=/src/V32BASIC V32OPT=/src/v32opt
```

`make ide` construye también `embed.js`, ya que el IDE necesita el emulador. Los archivos intermedios van a `build/ide/`: un par `.js` y `.wasm` por herramienta (`.wasm` es el programa compilado, `.js` es el código que lo carga; capítulo [6](06-emscripten.es.md)) y `sdk/`, las cabeceras y bibliotecas que verán las herramientas. El último paso es un programa de Python, `tools/ide.py`, que lo junta todo e imprime los tamaños:

```text
ide.js: 4143 KB
ide.html: 0 KB
v32ide.html: 6833 KB
```

Sigue una tabla con lo que pesa cada parte de `ide.js`. Una compilación con `FFMPEG_WEB` escribe además `media.js`, de 1379 KB, que entonces también va en `v32ide.html`.

`LANGS=` elige los lenguajes, `V32OPT=` deja fuera el optimizador y `WITHOUT=` deja fuera partes: `pixels tiles tone wave` (los editores), `vi`, `reader` (los tutoriales), `es fr`. `CONF=FILE` lee esas líneas de un archivo, e `IDEOUT=DIR` pone ese IDE en una carpeta propia, de modo que un árbol produce varios ([`conf/example.mk`](../conf/example.mk)). Los tamaños están en [docs/IDE.es.md](../docs/IDE.es.md#qué-va-en-idejs).

### media.js, el conversor opcional

El IDE lee imágenes PNG, y sonidos WAV, AIFF, MP3, Ogg Vorbis y FLAC, con código propio. Los sonidos Opus, AAC (M4A), Windows Media, AU y VOC, y las imágenes como JPEG, GIF, BMP o TIFF, pasan por MEDIAtoVIRCON, que está construido sobre las bibliotecas de FFmpeg. Eso es grande, así que es un archivo aparte que una página carga solo cuando un proyecto lo necesita por primera vez.

FFmpeg hay que compilarlo para WebAssembly una vez. `tools/ffmpeg-web.sh` lo configura con todo desactivado salvo los formatos que lee MEDIAtoVIRCON; el script dice que se probó con FFmpeg 7.1.1:

```sh
tools/ffmpeg-web.sh ~/src/ffmpeg-7.1.1 $HOME/ffmpeg-web
make ide SDL3_WEB=$HOME/sdl3-web FFMPEG_WEB=$HOME/ffmpeg-web MEDIACONV=../MEDIAtoVIRCON
```

Sin `media.js`, el IDE pide al navegador que decodifique lo que él no sabe leer, y los navegadores difieren en lo que conocen.

> [!NOTE]
> `media.js` solo lo escribe una construcción con `FFMPEG_WEB`. Uno de una construcción anterior se queda en `build/web/`, sin actualizarse, hasta `make clean`.

> [!IMPORTANT]
> `media.js` contiene partes de FFmpeg, bajo la LGPL 2.1 o posterior. Si entregas el archivo a otros, esa licencia se le aplica. El rótulo de su principio lo dice.

### Los archivos resultantes

Los cuatro están en `build/web/`.

| archivo | qué es | adónde va |
|---|---|---|
| `ide.html` | una página de unos cientos de bytes que carga `ide.js` | servidor web |
| `ide.js` | el IDE entero: editor, estudios y las herramientas empaquetadas dentro | la misma carpeta |
| `media.js` | el conversor, opcional | la misma carpeta |
| `v32ide.html` | `embed.js`, `ide.js` y `media.js` en un solo archivo | cualquier sitio, también abierto desde el disco |

Para un servidor, copia `ide.html`, `ide.js`, `media.js` y `embed.js` en un mismo directorio: `ide.js` busca los otros dos junto a sí mismo. El capítulo [8](08-deploying.es.md) trata la parte del servidor. Un servidor local rápido basta para probarlo:

```sh
cd build/web && python3 -m http.server 8000      # después http://localhost:8000/ide.html
```

`v32ide.html` se puede entregar a un estudiante que no tenga red. Abierto desde el disco en Chromium, arranca, compila y ejecuta. No se probó abrirlo desde el disco con otros navegadores.

## Un primer proyecto

Abre `ide.html`. Ahí hay un proyecto llamado `hello`, hecho a partir de la plantilla de C, con un archivo, `main.c`. La página tiene una fila de botones arriba, los archivos a la izquierda, el editor en el centro con la salida de la compilación debajo y el emulador a la derecha.

**Ejecutar**, o Ctrl+Intro (Cmd en un Mac), guarda, compila y arranca el programa. El panel de salida muestra las líneas de órdenes, que son las que escribirías en una máquina nativa:

```text
v32cc -g -Wall main.c -o obj/hello.asm --rom-xml obj/hello.xml --rom-xml-ext --no-build-scripts
v32as -g obj/hello.asm -o obj/hello.vbin --no-build-scripts
hello.v32: 376 words of program, 0 textures, 0 sounds, 2 KB, in 0.8 s
```

Los archivos solo existen en la memoria de la página; `obj/` es un directorio dentro del sistema de archivos privado de cada herramienta (capítulo [11](11-inside-the-ide.es.md#la-carpeta-del-proyecto-en-memoria)).

**Compilar** (Ctrl+B) compila sin arrancar. **Bajar .v32** descarga el último cartucho compilado. **Nuevo…** ofrece las plantillas: C (texto y mando, sprite y sonido, o un mapa de baldosas por el que andar), Lua (las mismas dos), C++, BASIC, C#, ensamblador o nada.

Una vez que la imagen del emulador tiene el teclado, las teclas van al juego. Haz clic en el código fuente para devolver el teclado al editor.

El autocompletado está en Ctrl+Espacio, y aparece solo después de dos letras: funciones y `#define` de las cabeceras de la consola, los nombres que has definido en el proyecto y, en ensamblador, los códigos de operación. Ctrl+F busca.

## Ejecutar, un error

Cambia `y += 3 * dy;` por `y += 3 * speed;` y ejecuta. No arranca nada. El encabezado del panel de salida dice `No compilado: 1 error`, la lista de debajo dice `main.c:19 'speed' undeclared`, el lugar queda subrayado en el código fuente y el nombre del archivo, marcado en la lista de archivos. Un clic en el mensaje lleva a la línea. Los mensajes son los del propio v32cc; el IDE solo lee el `file:line:column` de su comienzo.

Las advertencias se listan de la misma forma y no detienen la compilación.

## Un punto de interrupción

Un clic a la izquierda de un número de línea pone un punto de interrupción, un punto rojo. Pon uno en `x += 3 * dx;` y ejecuta. Como ahora hay un punto de interrupción, el programa arranca bajo el depurador: el emulador se detiene en la línea, el editor la marca y un panel bajo la imagen muestra el texto del depurador. Su línea de órdenes admite las órdenes de v32sim:

```text
[breakpoint] triggered on 0x20000113 (main.c:18 in main)
...
v32sim> print x
x(0x003FFFED): 0x00000118
...
v32sim> backtrace
#0  main (main.c:18)
#1  ?? [0x20000002]
#2  ?? [0x10000008]
```

`0x118` es 280, el valor inicial de `x`. Los dos marcos sin nombre son el código de arranque del cartucho y la BIOS.

| tecla | orden del depurador | |
|---|---|---|
| F9 | | detener un programa en marcha, continuar desde una parada |
| F10 | `next` | hasta la siguiente línea |
| Mayús+F10 | `step` | entrar en una llamada |
| Ctrl+F10 | `finish` | hasta el final de la función |

Las teclas también funcionan en el editor. Los puntos de interrupción se pueden poner y quitar mientras el programa se ejecuta; el IDE lo detiene un momento para decírselo al depurador. En una línea sin código, el depurador toma la siguiente que lo tenga, y el panel de salida lo dice. Sin ningún punto de interrupción, Ejecutar arranca el programa a toda velocidad y sin depurador. El capítulo [15](15-the-debugger.es.md) trata del depurador.

## Un proyecto de varios archivos

El **+** que hay junto a *Archivos* muestra los tipos de archivo que hay: una fuente en cada lenguaje de la página, una cabecera de C, una imagen, un mapa de baldosas ([capítulo 20](20-tile-maps.es.md)), música, una grabación, un texto, y **Otro**, cuyo nombre dice qué es. El nombre puede contener una carpeta, como `src/square.c`. Las carpetas aparecen y desaparecen con los archivos que contienen, y **Renombrar** mueve un archivo de una a otra. Si escribes un nombre completo, el tipo sigue a su terminación, así que basta con `gfx/ship.png` e Intro. Las entradas que acaban en **…** toman en cambio un archivo de tu equipo: una imagen, un sonido, o un archivo MIDI, que se convierte en música.

La lista muestra los archivos en grupos. Los nombres de las carpetas no influyen, y en el disco no cambia nada:

| Grupo | Qué contiene |
|---|---|
| **Programa** | fuentes y cabeceras, también lo que escribe el editor de texturas (`ship_regions.h`, en gris) |
| **Gráficos** | imágenes, sus `.regions`, mapas de baldosas |
| **Sonido** | `.tone`, grabaciones, archivos MIDI |
| **Datos** | todo lo demás: niveles y tablas propios |
| **Archivos del proyecto** | `Makefile`, scripts de construcción, una definición de ROM en XML, textos |

Los tres primeros están también en un proyecto vacío, cada uno con su propio **+**, que ofrece solo lo que le corresponde, y en Programa también **Otro**. Un clic en el nombre de un grupo lo pliega.

Toma un proyecto organizado así:

```text
art/square.png
src/main.c          #include "square.h", #texture TEX_SQUARE "art/square.png"
src/square.c        define draw_square()
src/square.h
```

Comprimido en un zip y soltado sobre la página, o elegido con **Importar…**, se convierte en un proyecto con el nombre del zip. Su registro de compilación:

```text
v32cc -g -Wall src/main.c src/square.c -o obj/game.asm --rom-xml obj/game.xml --rom-xml-ext --no-build-scripts
v32as -g obj/game.asm -o obj/game.vbin --no-build-scripts
game.v32: 147 words of program, 1 texture, 0 sounds, 2 KB, in 0.2 s
```

Los dos archivos `.c` fueron a un mismo v32cc, que los enlaza. Un archivo `.c` que otro incluye con `#include` se deja fuera de la línea de órdenes, porque ya forma parte de aquel.

Un archivo soltado solo (no un zip) se añade al proyecto actual con su propio nombre.

> [!NOTE]
> El depurador conoce los archivos fuente por su nombre sin la carpeta. No puede distinguir dos archivos llamados `util.c` que estén en carpetas distintas.

## Desde cero: una imagen, un archivo MIDI, un programa

Un proyecto no tiene que empezar por una plantilla. **Nuevo…**, el nombre `ship`, y para empezar, nada. Después:

1. El **+** de **Gráficos**. *Imagen* ya está elegido; escribe `gfx/ship` y pulsa Intro. `gfx/ship.png` se abre en el editor de texturas, con 64 x 64 píxeles: dibuja algo ([capítulo 13](13-textures.es.md)).
2. El **+** de **Sonido**, *Música de un archivo MIDI…*, **Elegir…**, y un archivo `.mid` tuyo; aquí es `CANYON.MID`, que venía con Windows 3.1. Se convierte en `CANYON.tone` y se abre en el editor de música, que lo toca. Soltar el `.mid` sobre la página, o **Importar…**, hace lo mismo. Cuando el proyecto ya tiene un archivo `.tone`, se pregunta si la pieza va a un archivo nuevo o a ese, como una canción más.
3. El **+** de **Programa**, *C*, Intro. La primera fuente se llama `main.c`. Su texto:

```c
#include "video.h"
#include "time.h"

#title "Ship"
#texture SHIP "gfx/ship.png"
#tone tunes "CANYON.tone"

void main( void )
{
    define_region_topleft( 0, 0, 63, 63 );     // region 0 of texture 0
    synth_play( tunes_main );

    while( 1 )
    {
        clear_screen( color_blue );
        select_texture( SHIP );
        select_region( 0 );
        draw_region_at( 288, 148 );
        synth_update();
        end_frame();
    }
}
```

Una canción que viene de MIDI se llama `main`; `#tone tunes` hace de ella `tunes_main`. **Ejecutar**:

```text
v32cc -g -Wall main.c -o obj/ship.asm --rom-xml obj/ship.xml --rom-xml-ext --no-build-scripts
v32as -g obj/ship.asm -o obj/ship.vbin --no-build-scripts
ship.v32: 10702 words of program, 1 texture, 9 sounds, 82 KB, in 0.3 s
```

## En tu propio equipo: v32emu --ide

El programa de escritorio lleva dentro el mismo IDE, para trabajar con tus propios archivos con git y otros editores al lado. No hacen falta ni servidor web ni red. Después de `make && make web ide && make install`, o con un paquete publicado:

```console
$ mkdir game && cd game && git init -q
$ cp ../v32ref/v32cc/examples/hello/hello.c main.c
$ git add . && git commit -qm "hello"
$ v32emu --ide .
The IDE is at http://127.0.0.1:23232/#key=...
```

El navegador se abre con el proyecto `game`: la carpeta misma, no una copia. Funciona igual en Chrome, Firefox y Safari, que no todos pueden abrir una carpeta por sí mismos.

1. **Ejecutar**. El programa arranca en la página.
2. Deja v32emu en marcha y cambia el archivo en otro terminal. En menos de un segundo el editor muestra el rojo:

   ```console
   $ sed -i.bak 's/color_blue/color_red/' main.c && rm main.c.bak
   ```

3. Cambia el texto `HELLO, WORLD` en el IDE. Se guarda mientras escribes, y `git diff` muestra los dos cambios.
4. **Ejecutar en ventana**, o Ctrl+Mayús+Intro. El cartucho arranca en la propia ventana de v32emu, con los mandos, las tarjetas de memoria y el menú del [capítulo 3](03-using-the-desktop-program.es.md). Allí Ctrl+2 duplica su tamaño, y Ctrl+F pasa a pantalla completa y vuelve. Cambia algo y púlsalo otra vez: el cartucho nuevo va a la misma ventana. Si hay puntos de interrupción en el editor, el depurador está ahí desde el principio y se detiene en ellos.
5. Pon un punto de interrupción en la línea del `print_at`. Vale para **Ejecutar**, en la página. En la ventana, F9 abre el depurador, donde `break` pone uno ([capítulo 15](15-the-debugger.es.md)).
6. Ctrl+C en el terminal lo termina. El siguiente `v32emu --ide`, sin carpeta, abre el último proyecto usado.

Si tú y otro programa cambiáis el mismo archivo a la vez, el IDE pregunta cuál conservar. **Abrir carpeta…** añade más carpetas; los proyectos nuevos tienen la suya en `~/.local/v32emu/projects/`. El menú de la ventana también lleva al IDE: **El IDE, en el navegador**. Las opciones están en [docs/IDE.es.md](../docs/IDE.es.md#en-tu-propio-equipo-v32emu---ide).

## Cómo decide el IDE qué es un proyecto

No hay ningún ajuste de proyecto para el lenguaje. En cada compilación, `build()`, en `ide/build.js`, mira los nombres de los archivos. Los archivos bajo una carpeta `obj/` de primer nivel se ignoran.

**Qué archivo es el principal.** Varias de las reglas siguientes necesitan ordenar los archivos por prioridad. El rango de un archivo depende de su nombre sin carpeta ni extensión, sin distinguir mayúsculas de minúsculas:

| rango | el archivo se llama |
|---|---|
| 0 | como el `<binary>` de la definición de ROM, cuando el proyecto tiene una |
| 1 | `main` |
| 2 | como el proyecto |
| 3 | cualquier otra cosa |

Una definición de ROM es cualquier archivo `.xml` que contenga `<rom-definition`. Si hay varias, se usa la que se llama como el proyecto; si no, la primera en orden alfabético.

**Qué lenguaje.** La primera regla que se cumpla:

| n.º | condición | lenguaje |
|---|---|---|
| 1 | hay un archivo `.cs` | C# |
| 2 | hay un archivo `.cpp`, `.cc` o `.cxx`, y ningún archivo `.c` tiene mejor rango que todos ellos | C++ |
| 3 | hay un archivo `.bas` | BASIC |
| 4 | hay un archivo `.c` | C |
| 5 | hay un archivo `.lua`, `.p8` o `.tic` | Lua (también PICO-8 y TIC-80) |
| 6 | si no, hay un archivo `.asm` | ensamblador |
| 7 | en otro caso | la compilación falla: no hay nada que compilar |

La regla 2 tiene un caso que conviene conocer: con `main.c` y `helper.cpp`, el archivo `.c` tiene mejor rango (1 frente a 3), así que es un proyecto en C y `helper.cpp` no se compila; una nota en el registro lo dice. Con `game.cpp` y `helper.c`, es un proyecto en C++, y el registro dice que `helper.c` solo se compila donde algo lo incluya.

**Qué archivos se compilan.**

| lenguaje | qué se entrega al compilador | después |
|---|---|---|
| C# | todos los archivos `.cs` | v32csharp, v32cc, v32as |
| C++ | todos los archivos `.cpp` que ningún otro archivo incluye; los `.c` sin `main()` pasan por v32cc y se enlazan | v32c++, v32cc, v32as |
| BASIC | el único archivo `.bas` que ningún otro nombra en `'$INCLUDE`; si hay varios, `main.bas` o el de mejor rango | V32BASIC, v32cc, v32as |
| C | todos los archivos `.c` que ningún otro archivo `.c` incluye | v32cc, v32as |
| C, dialecto del compilador original | solo el archivo `.c` de mejor rango (el compilador original admite uno) | v32cc `--stock-mode`, v32as |
| C a través de v32c | todos los archivos `.c` que ningún otro archivo incluye | v32c, v32cc, v32as |
| Lua | el único programa que ningún `.lua` nombra en `--#include`; si hay varios, `main.lua` o el de mejor rango | v32lua, v32as |
| ensamblador | el único archivo `.asm`; si no, `main.asm`; si no, el que tenga el nombre del programa | v32as |

Cuando BASIC o Lua tienen varios candidatos y ninguno es `main` ni se llama como el proyecto o el binario, la compilación se detiene y pregunta:

```text
which file is the program? Call it main.lua, or --#include the others (a.lua, b.lua)
```

Antes de todo esto, sea cual sea el lenguaje, se convierten todos los mapas `.tmx`: cada capa pasa a ser `obj/LAYER.vmap` y `obj/MAP/LAYER.vmap`, para los fuentes que incluyen la salida del conversor. `#tilemap` y sus equivalentes leen el propio `.tmx` ([capítulo 20](20-tile-maps.es.md)).

## Opciones

**Opciones…** muestra los ajustes del proyecto actual. Qué campos aparecen depende del lenguaje.

| campo | efecto |
|---|---|
| Nombre del proyecto | al cambiarlo, los archivos pasan al nuevo nombre |
| Compilar C como el compilador original | `v32cc --stock-mode`, un solo archivo fuente y lo que incluya |
| Usar la biblioteca de C | `v32cc --hosted` |
| Compilar C con v32c | C del Unix antiguo, con la biblioteca de C de v32c++ |
| Optimizar con v32opt | no, `-O1`, `-O2`, `-O3` o `-Os`: `v32opt` entre el compilador y `v32as` (en ensamblador: entre el preprocesador de `v32as` y `v32as`) |
| Más opciones para v32c, v32c++, V32BASIC, v32lua, v32csharp, v32cc, v32as, v32opt | se añaden a la línea de órdenes de esa herramienta; las comillas dobles mantienen junta una palabra con espacios |
| teclas de vi en el editor | las teclas del editor, para todos los proyectos de este navegador ([capítulo 12](12-editor-and-projects.es.md#teclas-de-vi)) |
| Borrar este proyecto | lo quita junto con sus archivos; en una carpeta abierta, solo la entrada de la lista |

`-O2` y similares, escritas entre las opciones de v32cc, v32csharp, v32c++, V32BASIC o v32lua, activan también el optimizador si el menú dice no (salvo que la página fije el nivel). Con él, los compiladores escriben sus indicaciones (`--emit-hints`), el panel de salida tiene una línea `v32opt` y los puntos de interrupción siguen funcionando mientras las líneas sigan existiendo.

Una página puede mostrar solo algunos de estos campos, ajustarlos de antemano o fijarlos; uno fijado aparece en gris ([capítulo 21](21-configuring-the-ide.es.md#data-options-data-defaults-data-fixed)).

Las dos casillas del dialecto original y de v32c salen marcadas cuando los archivos de construcción lo piden (sección siguiente). **Guardar** almacena una de esas casillas solo si la has cambiado; si no, siguen decidiendo los archivos de construcción.

## Qué se lee de los archivos de construcción

El IDE no ejecuta `make`, `Make.sh` ni `Make.bat`: en un navegador no hay shell ni procesos. Lee de ellos unos pocos datos. Un archivo cuenta como archivo de construcción cuando su nombre empieza por `make` o `build`, o termina en `.bat`, `.cmd`, `.sh` o `.mk`, y no es un archivo fuente de otra clase.

| dato | cómo se reconoce | efecto |
|---|---|---|
| escrito para el compilador original | una línea que ejecuta `compile ... .c`, en un archivo que nunca dice `v32cc` | dialecto original |
| pasa por v32c | la palabra `v32c`, `v32c++` o `v32cxx` fuera de las líneas de comentario | el C se compila con v32c |
| carpetas de cabeceras | `-I FOLDER` (sin `..`) que nombre una carpeta del proyecto | `-I` para v32cc y v32c++ |
| de qué se genera un archivo convertido | una orden con una imagen o un sonido y `-o` cuya salida termina en `.vtex` o `.vsnd`, o que es un `...2vircon` o un conversor similar | sirve para encontrar texturas y sonidos |
| adónde van las capas de un mapa | una orden así con un archivo `.tmx` (`tiled2vircon level.tmx -o obj/level`) | las capas se generan también en esa carpeta |

Para el último, se sustituyen las variables definidas en el mismo archivo (`set X=`, `X=`, `X ?=`, `export X=`), `\` continúa una línea, y `&&`, `||`, `;` separan órdenes. Esta línea de un `Make.bat` le dice al IDE que `obj\ship_all.vtex`, de la definición, se genera a partir de `art\ship\all.png`:

```text
png2vircon art\ship\all.png -o obj\ship_all.vtex
```

En los proyectos de C++, las carpetas llamadas `inc`, `include` y `src` se recorren en busca de cabeceras aunque no haya ningún `-I`.

## Texturas, sonidos y la definición de ROM

El título, las texturas y los sonidos de un cartucho se nombran en uno de dos sitios.

1. **En el código fuente**: `#title`, `#texture` y `#sound` en C, C++ y C#; `--#title`, `--#texture`, `--#sound` en Lua; `'$TITLE`, `TEXTURE("...")` y `SOUNDFILE("...")` en BASIC; `%title`, `%texture`, `%sound` en ensamblador. El compilador o el ensamblador escribe el XML, igual que en una máquina nativa.
2. **Una definición de ROM** en el proyecto, el archivo XML que lee `packrom`. Entonces se usa en lugar de lo que escribe el compilador.

En una máquina nativa ejecutarías primero `png2vircon` y `wav2vircon`. En el IDE, la definición puede nombrar el archivo convertido (`.vtex`, `.vsnd`) o el original, y el IDE convierte. Para cada ruta busca, en este orden:

1. la ruta tal como está escrita, y después la misma ruta con cada extensión de imagen o de sonido;
2. el origen que nombra una línea de conversión de un archivo de construcción;
3. un archivo con el mismo nombre en otra carpeta, prefiriendo aquel cuyos nombres de carpeta coincidan mejor (si varios coinciden igual de bien, se toma el primero y una advertencia los nombra todos);
4. para `kenney_all`, un solo archivo como `graphics/kenney/all.png`.

Las texturas miden como máximo 1024 x 1024 píxeles, un título tiene como máximo 63 caracteres, y una BIOS tiene exactamente una textura y un sonido. Un archivo que no se encuentra produce un error que lo nombra y dice que ningún archivo de construcción explica de dónde sale.

Los editores de texturas, mapas de baldosas, música y sonidos se abren al hacer clic en un archivo `.png`, `.tmx`, `.tone` o de sonido. Los capítulos [13](13-textures.es.md), [20](20-tile-maps.es.md) y [14](14-sound.es.md) tratan de ellos. **Ancho** oculta el emulador para dejarles sitio, y los bordes entre los paneles, también dentro de los editores, se pueden arrastrar; un doble clic devuelve el tamaño habitual.

## Abrir carpeta, Importar y Exportar

**Exportar** descarga el proyecto como `NAME.zip`, sin comprimir. **Importar…** admite archivos o zips; una carpeta única que envuelva todo el zip se elimina. Soltar una carpeta sobre la página crea un proyecto con una copia de ella.

**Abrir carpeta…** trabaja directamente sobre un directorio de tu disco: los archivos se leen de él y se guardan en él. Antes de cada compilación, el IDE vuelve a leer lo que haya cambiado, así que puedes editar con vim en una ventana y pulsar Ejecutar en la otra. Esto necesita la interfaz File System Access, que tienen los navegadores Chromium (Chrome, Edge) y no tienen Firefox ni Safari. En estos, el botón dice **Importar carpeta…** y hace una copia, que se queda en el navegador hasta que la exportes. El navegador vuelve a pedir permiso para la carpeta en cada visita.

Lo que se deja fuera al leer una carpeta:

| | Abrir carpeta | carpeta soltada, Importar carpeta |
|---|---|---|
| nombres que empiezan por `.`; carpetas `obj`, `bin`, `build`, `node_modules` | sí | sí |
| nombres que terminan en `~` | sí | solo la carpeta soltada |
| cartuchos, archivos comprimidos, ejecutables, archivos objeto, vídeos, `.pdf`, `.psd`, `.memc` | sí | no |
| archivos de más de 64 MB | sí | no |

Todos los demás archivos se leen, tengan la extensión que tengan, porque un programa puede construirse a partir de ellos: por ejemplo, un archivo de nivel `level1.lev` que nombre un `#embed`. Un archivo de extensión desconocida que parezca texto UTF-8 se abre en el editor.

La prueba automática del IDE ejercita Abrir carpeta con el sistema de archivos privado del navegador haciendo las veces de una carpeta del disco, e Importar carpeta con la interfaz eliminada. El cuadro de diálogo real de carpetas no se probó para este capítulo. Hay usuarios que informan de que el IDE funciona en Windows, y en macOS en Safari y Chrome; su autor ha probado Chromium y Firefox en Linux.

## El almacenamiento y sus límites

Para deshacerte de los proyectos que ya no necesitas, pulsa **Proyectos…**: los muestra todos, dice cuáles vienen de los tutoriales y si los has cambiado, y borra los que marques. De uno en uno se puede también en **Opciones…**.

Sin una carpeta abierta, los proyectos viven en **IndexedDB**, una base de datos de clave y valor que el navegador guarda en el disco del visitante, dentro del perfil del navegador. Lo que separa los datos de un sitio de los de otro es el **origen**: esquema, host y puerto de la dirección de la página. Compáralo con el directorio personal de un usuario de Unix que los demás usuarios no pueden leer, con esta diferencia: no hay permisos más finos que ese. Toda página de un origen puede abrir todas las bases de datos del origen.

Dentro de un origen, el IDE mantiene una lista de proyectos por carpeta de páginas, de modo que `/lab3/` y `/lab4/` muestran listas distintas. Eso es para mantener el orden, no para proteger.

| qué ocurre | consecuencia |
|---|---|
| «borrar los datos del sitio», o eliminar el perfil del navegador | los proyectos desaparecen |
| ventana privada | algunos navegadores rechazan el almacenamiento (el IDE lo dice); otros lo borran al cerrar la ventana |
| otro ordenador, otro navegador, otra dirección para el mismo servidor | una lista vacía |
| presión de disco | un navegador puede desalojar el almacenamiento de un sitio; el IDE no pide almacenamiento persistente |
| cuota | la fija el navegador, normalmente una fracción del disco; una escritura fallida muestra `no se pudo guardar` en la cabecera |

Exporta lo que importe, o trabaja en una carpeta.

> [!WARNING]
> En un servidor donde los estudiantes publican sus propias páginas bajo un mismo nombre de host (`https://lab.example/~ann/` y `/~bob/` son un solo origen), un script en la página de un estudiante puede leer los proyectos que un visitante haya creado en la de otro.

## Una página para una práctica

Una página puede arrancar el IDE con los archivos ya colocados:

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Lab 3</title>
<body style="margin:0">
<div data-v32ide data-project="lab3" data-files="main.c,square.h,square.c,square.png"></div>
<script src="/v32emu/ide.js"></script>
```

Los archivos listados se traen de junto a esta página y se copian en el navegador del visitante la primera vez. A partir de entonces se abre la copia del visitante, así que cambiar los archivos en el servidor no cambia lo que ve un estudiante que vuelve. Borrar el proyecto (en Opciones) y recargar empieza de cero; un nombre de proyecto nuevo en `data-project` tiene el mismo efecto para todos.

| atributo | significado |
|---|---|
| `data-project`, `data-files` | el proyecto con el que empezar |
| `data-stock` | compilar ese proyecto en el dialecto del compilador original |
| `data-storage="NAME"` | las páginas con el mismo nombre comparten una lista de proyectos |
| `data-features` | los controles del emulador, como en [docs/WEB.md](../docs/WEB.es.md); por defecto `-open,-reload` |
| `data-bios`, `data-fixed-rng`, `data-lang` | archivo de BIOS, números aleatorios repetibles, idioma de la página |

`data-files` necesita un servidor: una página abierta desde el disco puede no leer los archivos que tiene al lado. En su lugar, una página puede definir `window.v32files["main.c"]` con el archivo en base64 en un script anterior a `ide.js`, que es lo primero que mira el IDE.

Otros atributos omiten lenguajes, botones y editores, fijan opciones del compilador y bloquean los archivos que se indiquen: capítulo [21](21-configuring-the-ide.es.md), con páginas completas.

Para recoger el trabajo, pide a los estudiantes que usen **Exportar** y entreguen el zip.

## Pruébalo

1. Construye con `make ide`, sirve `build/web`, abre `ide.html` y pulsa Ejecutar. La salida muestra dos líneas de órdenes y un tamaño; aparece un «Hello!» que se puede mover.
2. En el proyecto `hello`, añade un archivo `extra.lua` con cualquier texto. Ejecuta. Se sigue compilando como C: la regla 4 va antes que la regla 5.
3. Añade `twice.cpp` con `int twice(int x) { return 2 * x; }`. Ejecuta. El registro sigue mostrando `v32cc` solo sobre `main.c`, porque `main.c` tiene mejor rango. Cambia el nombre de `main.c` a `start.c`: ahora el registro empieza con una nota de que `start.c` no se compila, porque tiene su propio `main()`, y v32c++ falla con `no 'main' function found in twice.cpp`.
4. Crea un proyecto con la plantilla de ensamblador, pon un punto de interrupción en la línea del `WAIT`, ejecuta y escribe `print R1` en el depurador. El valor es la posición x de la letra, `0x0000013C` (316) antes de pulsar ninguna tecla.
5. Exporta un proyecto, bórralo en Opciones e importa el zip. Vuelve con el nombre del zip, sin sus puntos de interrupción: estos no forman parte de los archivos.

Anterior: [Dentro de la página del emulador](09-inside-the-page.es.md) · Arriba: [Índice](README.es.md) · Siguiente: [Dentro del IDE: las herramientas en un worker](11-inside-the-ide.es.md)
