[English](07-building-for-the-web.md) | **Español** | [Français](07-building-for-the-web.fr.md)

# 7. Compilar v32emu para la web

`make web` convierte el C de v32emu y de la consola de v32sim en archivos que un servidor web corriente puede entregar. Este capítulo lo recorre paso a paso: SDL3 para la web, las bibliotecas de v32sim, los objetos, el emulador enlazado, lo que se pega a su alrededor para hacer `embed.js`, las páginas y el programa de Node que lo prueba todo. Después, cómo un mismo código fuente sirve para el escritorio y el navegador, cómo comprobar una compilación, qué se vuelve a compilar y cuándo, y cómo cambiar algo y verlo.

Usa las herramientas del [capítulo 6](06-emscripten.es.md), y da por hecha la compilación nativa del [capítulo 2](02-building.es.md). Las órdenes se ejecutaron en Linux con Emscripten 4.0.9 y SDL 3.4.22, desde el directorio de v32emu, con v32sim a su lado en `../v32sim`.

## Contenido

- [Qué sale](#qué-sale)
- [Antes de empezar](#antes-de-empezar)
- [Paso 1: SDL3 para la web](#paso-1-sdl3-para-la-web)
- [Paso 2: make web](#paso-2-make-web)
  - [Las bibliotecas de v32sim](#las-bibliotecas-de-v32sim)
  - [Los objetos del programa anfitrión](#los-objetos-del-programa-anfitrión)
  - [single.js](#singlejs)
  - [embed.js](#embedjs)
  - [index.html y v32emu.html](#indexhtml-y-v32emuhtml)
  - [El programa sin interfaz para Node](#el-programa-sin-interfaz-para-node)
- [Un código fuente, escritorio y web](#un-código-fuente-escritorio-y-web)
- [Comprobar el resultado](#comprobar-el-resultado)
  - [Bajo Node](#bajo-node)
  - [En un navegador](#en-un-navegador)
  - [Cuando la pantalla está negra](#cuando-la-pantalla-está-negra)
- [Qué se vuelve a compilar y cuándo](#qué-se-vuelve-a-compilar-y-cuándo)
- [Cambiar algo y verlo](#cambiar-algo-y-verlo)
- [Pruébalo](#pruébalo)

## Qué sale

```mermaid
flowchart LR
    core["../v32sim<br/>core, devices, src"] -->|"emcc, emar"| libs["build/web/lib/*.a"]
    host["host/*.c"] -->|emcc| objs["build/web/*.o"]
    sdl["fuentes de SDL3"] -->|"tools/sdl3-web.sh"| sdlA["libSDL3.a (wasm)"]
    libs --> single["single.js"]
    objs --> single
    sdlA --> single
    single -->|"web/embed.sh"| embed["embed.js"]
    css["page.css, page.js,<br/>StubBios, lang/"] --> embed
    idx["web/index.html"] -->|cp| index["index.html"]
    embed -->|"tools/v32page.py"| one["v32emu.html"]
    libs --> head["v32emu-headless.js<br/>+ .wasm"]
    objs --> head
```

En `build/web/`, con tamaños aproximados (las traducciones de `embed.js` crecen a medida que se añaden textos):

| Archivo | Tamaño | Qué es | ¿Se despliega? |
|---|---|---|---|
| `embed.js` | 2.7 MB (1.2 MB con gzip) | el emulador entero con los controles de su página y StubBios | sí |
| `index.html` | 503 bytes | una página que carga `embed.js` | sí |
| `v32emu.html` | 2.7 MB | esa página con `embed.js` dentro; funciona desde el disco | para repartir |
| `v32emu-headless.js`, `.wasm` | 79 KB, 464 KB | el programa de pruebas, para Node | no |
| `single.js` | 2.1 MB | el emulador enlazado, un producto intermedio | no |
| `*.o`, `lib/` | | objetos y bibliotecas | no |

El [capítulo 8](08-deploying.es.md) pone los dos primeros en un servidor.

## Antes de empezar

| Se necesita | Comprobación |
|---|---|
| Emscripten 4.0 o posterior | `emcc --version` |
| el **código fuente** de SDL3 (una versión publicada o una copia del repositorio de SDL) | contiene `CMakeLists.txt` |
| CMake | `cmake --version` |
| un árbol de fuentes de v32sim, 20261224 o posterior | existe `../v32sim/core`, o un submódulo `v32sim/`, o `V32SIM=DIR` |
| Python 3 y un intérprete de órdenes POSIX | para `embed.sh` y las utilidades |

Para la compilación web no hace falta un SDL3 nativo.

El Makefile toma `emcc` de la variable `EMCC` (por defecto, el `emcc` del `PATH`) y deduce `emar` a partir de él. El viejo `/usr/bin/emcc` de una distribución es la sorpresa habitual ([capítulo 6](06-emscripten.es.md#el-paquete-de-la-distribución)); `make web EMCC=/path/to/emsdk/upstream/emscripten/emcc` lo resuelve.

## Paso 1: SDL3 para la web

El SDL3 que tiene tu sistema es código nativo. El enlazado necesita uno compilado a WebAssembly, como biblioteca estática, una sola vez:

```sh
tools/sdl3-web.sh ~/src/SDL3 ~/sdl3-web        # fuentes de SDL, prefijo de instalación
```

O deja que traiga él mismo las fuentes de SDL: `make sdl3-web` ejecuta el mismo script hacia `~/sdl3-web`, que es donde mira `make web` si no se da `SDL3_WEB`.

En lo esencial, el script son cuatro órdenes:

```sh
B=$(mktemp -d); trap 'rm -rf "$B"' EXIT
emcmake cmake -S "$1" -B "$B" -DCMAKE_BUILD_TYPE=Release -DSDL_SHARED=OFF -DSDL_STATIC=ON -DSDL_TEST_LIBRARY=OFF -DCMAKE_INSTALL_PREFIX="$2"
cmake --build "$B" --target install --parallel
```

`emcmake` dirige CMake al archivo de *toolchain* de Emscripten, la configuración de SDL detecta el destino `Emscripten` y elige sus *backends* de navegador (canvas y WebGL para el vídeo, WebAudio, eventos del DOM, la Gamepad API), y el resultado se instala bajo el prefijo: `include/SDL3/` y `lib/libSDL3.a`, unos 2 MB. Aquí compiló 211 archivos en poco más de un minuto con dos núcleos. `emcmake` tiene que estar en el `PATH` para este paso, diga lo que diga `EMCC`.

Emscripten ofrece además «ports» ya preparados de algunas bibliotecas (`-sUSE_SDL=2`); v32emu no los usa.

## Paso 2: make web

```sh
make web SDL3_WEB=~/sdl3-web                  # añade V32SIM=DIR si v32sim está en otro sitio
```

`web` pide `index.html`, `embed.js`, `v32emu.html` y `web-headless`, y make deduce el resto. Sin `SDL3_WEB` el primer objeto falla con `fatal error: 'SDL3/SDL.h' file not found`.

### Las bibliotecas de v32sim

La consola no está copiada dentro de v32emu. El Makefile llama al makefile de v32sim y le dice qué compilador usar y dónde dejar el resultado:

```makefile
$(W)/$(CORE): FORCE
	@$(MAKE) --no-print-directory -s -C $(V32SIM) core CC="$(EMCC)" AR="$(EMAR)" OPT="$(OPT)" CORE_CFLAGS="-mno-nontrapping-fptoint -msimd128" LIBDIR=$(CURDIR)/$(W)/lib
```

Es silencioso (`-s`) y crea tres archivos de biblioteca en `build/web/lib/`:

| Biblioteca | De | Contiene |
|---|---|---|
| `libv32core.a` | `core/` | CPU, GPU, SPU, memoria, la API de la consola (`v32core.h`) |
| `libv32devices.a` | `devices/` | el teclado y el ratón de v32io, el almacenamiento y la línea serie de v32dev |
| `libv32debug.a` | `src/` | el depurador de v32sim, sin lo que lo convierte en un programa de terminal |

El prerrequisito `FORCE` significa que al submake se le pregunta siempre; él sabe cuáles de sus archivos han cambiado. Después make compara la marca de tiempo de la biblioteca, así que no se vuelve a enlazar nada cuando no se ha recompilado nada. La compilación nativa hace lo mismo con `CC` en `build/native/lib/`, y las dos no se estorban. (v32sim escribe los analizadores léxicos y las cabeceras que genera en su propio `obj/`.)

### Los objetos del programa anfitrión

`host/*.c` se convierte en `build/web/*.o`:

```text
emcc --std=gnu18 -O2 -funsigned-char -ffp-contract=off -fwrapv -fno-strict-aliasing
     -mno-nontrapping-fptoint -msimd128 -Wall -Wno-pointer-sign
     -I../v32sim/inc -I../v32sim/core -I$HOME/sdl3-web/include -c host/main.c -o build/web/main.o
```

(una sola línea en la salida real). Las opciones son las de [generación de código](06-emscripten.es.md#generación-de-código) del capítulo 6. `main.o`, `panel.o`, `console.o` y `trace.o` reciben las cabeceras de SDL; `headless.o`, `devices.o` y `lang.o` no, lo que mantiene SDL fuera del programa sin interfaz.

### single.js

El enlazado. Es una sola orden, aquí partida:

```text
emcc -O2 -mno-nontrapping-fptoint -msimd128
     -sALLOW_MEMORY_GROWTH -sMAXIMUM_MEMORY=4GB -sINITIAL_MEMORY=64MB -sSTACK_SIZE=1MB
     -sENVIRONMENT=web -lidbfs.js -sFORCE_FILESYSTEM
     -sEXPORTED_RUNTIME_METHODS=FS,IDBFS,ccall,HEAPU8,addRunDependency,removeRunDependency
     -sEXPORTED_FUNCTIONS=_main,_malloc,_free
     -sSINGLE_FILE -o build/web/single.js
     build/web/main.o build/web/devices.o build/web/panel.o build/web/console.o
     build/web/trace.o build/web/lang.o
     build/web/lib/libv32debug.a build/web/lib/libv32devices.a build/web/lib/libv32core.a
     $HOME/sdl3-web/lib/libSDL3.a
```

El orden de las bibliotecas es el de un enlazador tradicional: los que usan antes que los que proporcionan. Cada opción se explica en el [capítulo 6](06-emscripten.es.md#las-opciones-que-usa-v32emu). El resultado es JavaScript con el WebAssembly dentro como una cadena en base64. Puedes ver la cadena:

```sh
grep -o 'base64Decode("AGFzbQ' build/web/single.js      # "AGFzbQ" es "\0asm" en base64
```

### embed.js

[web/embed.sh](../web/embed.sh) es un `cat` con unos cuantos `printf`, y su salida pasa por un filtro:

| Orden | Parte | Hecha a partir de | Aproximadamente |
|---|---|---|---|
| 1 | un comentario de licencias: v32emu, SDL, las funciones matemáticas de Arm y Sun, el material de StandardBios | *here-document* | 0.4 KB |
| 2 | ``const V32EMU_CSS = `...`;`` | `web/page.css` | 4 KB |
| 3 | `const V32EMU_BIOS = '...';` | `gzip` y `base64` de `bios/StubBios.v32` de v32sim | 0.6 MB |
| 4 | `V32LANG` y sus tablas | `tools/lang.py js page` a partir de `lang/` | 10 KB |
| 5 | los controles de la página | `web/page.js` | 33 KB |
| 6 | el emulador | `single.js` | 2.1 MB |

El filtro, `tools/lang.py ascii`, sustituye cada carácter que no es ASCII por un escape `\uXXXX`, para que `Español` salga bien incluso en una página que no declare su juego de caracteres.

El orden importa porque son scripts clásicos, ejecutados de arriba abajo ([capítulo 5](05-the-browser-as-a-platform.es.md#la-carga-de-scripts-y-el-ámbito)). page.js usa `V32EMU_CSS`, `V32EMU_BIOS` y `V32LANG`, así que van primero. Además va **antes** que el emulador: el código de enlace busca al arrancar una variable global `Module` ya existente, y para entonces page.js ha construido una con el canvas, los pasos de `preRun` y `onRuntimeInitialized`.

La BIOS va dentro porque una página abierta desde el disco no puede obtenerla con fetch, y para que un solo archivo baste para jugar. Va comprimida, y page.js la descomprime con `DecompressionStream`, del navegador.

### index.html y v32emu.html

`index.html` se copia de [web/index.html](../web/index.html):

```html
<div data-v32emu data-whole data-options data-storage=""><p ...>Loading the emulator…</p></div>
<script src="embed.js"></script>
```

El párrafo es lo que se ve hasta que el script lo sustituye. `data-options` permite que la dirección fije atributos (`index.html?cart=game.v32`); [docs/WEB.md](../docs/WEB.es.md) los enumera todos.

`v32emu.html` lo escribe [tools/v32page.py](../tools/v32page.py), el mismo programa que usas para hacer una página para un cartucho:

```sh
python3 -I tools/v32page.py --embed build/web/embed.js -o build/web/v32emu.html
```

Sin cartucho genera una página con `embed.js` en línea dentro de un `<script>`, escapando cualquier `</script` que contenga, que de otro modo cerraría el elemento antes de tiempo.

### El programa sin interfaz para Node

`web-headless` enlaza `headless.o`, `devices.o`, `lang.o` y las tres bibliotecas, sin SDL:

```text
emcc ... -sNODERAWFS -sENVIRONMENT=node -sEXIT_RUNTIME --pre-js web/node.js
     -o build/web/v32emu-headless.js ...
```

Es el programa del [capítulo 4](04-headless-and-tests.es.md) con otro compilador. `NODERAWFS` le da el sistema de archivos real, `EXIT_RUNTIME` hace que termine como una orden, y `web/node.js` le pasa las variables de entorno `V32...`. `make web-headless` solo lo construye y no necesita SDL en absoluto.

## Un código fuente, escritorio y web

No hay una bifurcación web del emulador. SDL se ocupa del vídeo, el sonido, la entrada y el bucle principal (los callbacks del [capítulo 6](06-emscripten.es.md#el-bucle-principal-es-un-callback)), y `#ifdef __EMSCRIPTEN__` marca el resto. En [host/main.c](../host/main.c):

| Dónde | Escritorio | Web |
|---|---|---|
| inclusiones | `EMSCRIPTEN_KEEPALIVE` definida como nada | `<emscripten.h>` |
| `captured()` | SDL sabe si el ratón está capturado | además pregunta a `document.pointerLockElement`: Esc lo libera sin avisar a SDL |
| `choose_card()` | `files.c`: `cards/` en la carpeta del usuario | `own_card()`: `/cards/`, que la página conserva en IndexedDB |
| el menú, los estados guardados, los ajustes (`menu.c`, `files.c`) | integrados | no se compilan: la página tiene sus propios controles |
| la altura de la vista, `size_window()` | sitio para la consola del depurador bajo la imagen; se cambia el tamaño de la ventana | la página tiene la consola; no hay ventana que redimensionar |
| `hear()`, `debug_line()`, `v32web_debug_text()` | la salida del depurador se dibuja en la ventana | se recoge, y la página la pide |
| `choose_language()` | `--lang`, `$V32EMU_LANG`, la configuración regional del sistema | la página llama a `v32web_language` |
| `SDL_AppInit` | lee la BIOS y el cartucho nombrados en la línea de órdenes | ajusta SDL para que solo tome las teclas del canvas; los archivos llegan de la página |
| gestión de teclas en `SDL_AppEvent` | las teclas van a la consola dibujada; Esc abre el menú | las toma la línea de entrada de la página; no se sale |

En v32sim, `devices/hostio.c` tiene sustitutos vacíos para la web allí donde el escritorio usa la entrada estándar y sockets TCP.

El otro sentido, de la página a C, es el bloque de funciones `EMSCRIPTEN_KEEPALIVE` llamadas `v32web_*`: insertar una ROM, pulsar un botón, ejecutar una tecla de orden, pedir la cuenta de fotogramas. También se compilan en nativo y allí no se usan, así que el compilador las comprueba en cada compilación de escritorio.

Mantener pequeñas las diferencias es lo que hace posible probar: un fallo de la consola se reproduce en nativo, bajo `gdb`.

## Comprobar el resultado

### Bajo Node

El programa sin interfaz ejecuta un cartucho y escribe lo que le pidas. Toma cualquier cartucho tuyo como `game.v32` y compara con la compilación nativa (`make headless`):

```sh
B=../v32sim/bios/StubBios.v32
opts="-B $B --max-frames=600 --fixed-rng"
./build/native/v32emu-headless $opts --screenshot-at=300 --screenshot-file=native-%05d.png --dump=native.dump game.v32
node build/web/v32emu-headless.js $opts --screenshot-at=300 --screenshot-file=wasm-%05d.png --dump=wasm.dump game.v32
cmp native.dump wasm.dump && cmp native-00300.png wasm-00300.png && echo identical
```

```text
[screenshot] frame 300: wrote native-00300.png
[screenshot] frame 300: wrote wasm-00300.png
identical
```

`--fixed-rng` fija los números aleatorios y el reloj; sin ella dos ejecuciones pueden diferir por buenas razones. La comparación completa es `make test ... WEB=1` ([capítulo 4](04-headless-and-tests.es.md)).

### En un navegador

```sh
cd build/web && python3 -m http.server 8000 --bind 127.0.0.1
```

Abre `http://127.0.0.1:8000/`. Deberías ver **Abrir un cartucho (.v32)** y una fila de botones. Abre la consola (F12) antes de hacer ninguna otra cosa. En el Chromium usado aquí estas líneas son normales:

- un 404 para `favicon.ico` (no hay ninguno),
- `The ScriptProcessorNode is deprecated` (el audio de SDL),
- en algunas máquinas, avisos del controlador gráfico sobre WebGL.

Para una página hecha para un cartucho, pon `game.v32` y `embed.js` en una carpeta y:

```sh
python3 -I tools/v32page.py DIR/game.v32 --server . -o DIR/game.html
```

`--server .` escribe `<script src="./embed.js">`. Servido por HTTP, el cartucho arranca; el registro del servidor muestra `game.html`, `embed.js`, `game.v32`.

### Cuando la pantalla está negra

Teclea en el indicador de la consola:

```js
Module.ccall('v32web_frames', 'number', [], [])
```

Ejecútalo dos veces, con un segundo de diferencia. Es el número de fotogramas que ha ejecutado la consola.

| Lo que encuentras | Qué mirar |
|---|---|
| `Module is not defined` | el script no llegó a ejecutarse: pestaña Network, ¿`embed.js` da 404? ¿`src` erróneo? |
| se queda `Cargando el emulador…` (o `Loading the emulator…`) | la primera línea roja de la consola. Un navegador muy antiguo rechaza el módulo (WebAssembly, SIMD) |
| `No se pudo cargar game.v32. Una página abierta desde el disco...` | la página se abrió como `file://`; sírvela, o haz una página de un solo archivo |
| `No se pudo cargar game.v32.` | el nombre de `data-cart` es relativo a la página; mira el registro del servidor |
| `... no es una ROM de Vircon32.` | el servidor envió otra cosa, como una página HTML de error con estado 200 |
| `El emulador se ha detenido: ...` | un aborto, la mayoría de las veces por falta de memoria; recompila con `-sASSERTIONS` para leer más |
| los fotogramas suben unos 60 por segundo, imagen negra | el programa no dibuja nada: abre el depurador o el panel de depuración. Es cosa del cartucho, no de la web |
| los fotogramas no suben | la pestaña está oculta, la consola está en pausa o el depurador la ha detenido |
| hay imagen, no hay sonido | haz clic en la página ([capítulo 5](05-the-browser-as-a-platform.es.md#webaudio-y-la-regla-de-reproducción-automática)); comprueba **Silenciar** |
| comportamiento antiguo tras recompilar | la caché: recarga con las herramientas abiertas y **Disable cache** marcado |

Si el mismo cartucho también se comporta mal en el programa nativo, depúralo allí ([capítulo 15](15-the-debugger.es.md)).

## Qué se vuelve a compilar y cuándo

| Cambias | make hace |
|---|---|
| `web/page.js`, `web/page.css`, `lang/`, `tools/lang.py`, la BIOS | `embed.js` y `v32emu.html`; no compila nada |
| un `host/*.c` | ese objeto, y después los enlazados que lo usan |
| un `host/*.h`, una cabecera de v32sim o el `Makefile` | todos los objetos del programa anfitrión |
| un archivo fuente de v32sim | su biblioteca, y después los enlazados |
| `OPT`, `EMCC`, `SDL3_WEB` en la línea de órdenes | **no se entera**: ejecuta antes `make clean` |

La última fila es la trampa. Make compara archivos, no órdenes. Tras cambiar de compilador o de opciones, los objetos antiguos de `build/web/` y de `build/web/lib/` parecen actuales. `make clean` elimina `build/`, lo nativo y lo web.

Un segundo `make web` sin nada cambiado no imprime nada y tarda una fracción de segundo.

## Cambiar algo y verlo

**El color de realce de la página.** En [web/page.css](../web/page.css) la primera regla define variables, entre ellas `--mark: #ffd060;`. Cámbiala a `#60d0ff` y:

```text
$ make web SDL3_WEB=~/sdl3-web
sh web/embed.sh build/web/single.js ../v32sim/bios/StubBios.v32 > build/web/embed.js
python3 -I tools/v32page.py --embed build/web/embed.js -o build/web/v32emu.html
wrote build/web/v32emu.html (2686 KB)
```

Recarga la página: el botón **Abrir un cartucho** es azul. Para experimentos rápidos con CSS, edita primero la regla en vivo en el panel Elements del navegador.

**Algo del C.** En [host/main.c](../host/main.c), `SDL_AppIterate` dibuja la barra de avisos al pie de la imagen. El color de su texto se fija justo antes del texto:

```c
        SDL_SetRenderDrawColor(renderer, 255, 208, 96, 255);
```

Ponlo a `96, 255, 144` y ejecuta make otra vez. Ahora compila `main.c`, enlaza `single.js` y rehace los dos archivos que lo contienen; aquí eso tardó unos 12 segundos. Recarga, abre un cartucho, pulsa **Fijar azar**: el aviso es verde. La misma modificación cambia el programa de escritorio en el siguiente `make`.

Mientras trabajas solo en page.js, no esperas al compilador en absoluto. Para recorrerlo paso a paso, usa el panel Sources: está hacia la mitad de `embed.js`, después de la larga línea de la BIOS y las tablas de idiomas.

## Pruébalo

1. Compila con `make web` y ejecuta `make web` otra vez: la segunda ejecución no imprime nada. `touch web/page.js` y ejecútalo una vez más: solo se ejecutan `embed.sh` y `v32page.py`.
2. Ejecuta la comparación con Node de más arriba con un cartucho tuyo. Deberías leer `identical`. Después da `--host-math` a una sola de las dos ejecuciones: un cartucho que use `sin` o `pow` puede diferir ahora.
3. Sirve `build/web`, abre la consola y teclea `Module.ccall('v32web_frames','number',[],[])` dos veces. El segundo número es mayor en unos 60 por segundo. Cambia a otra pestaña durante diez segundos y prueba otra vez: apenas se ha movido.
4. Copia `build/web/v32emu.html` a otro sitio y ábrelo desde el disco. Funciona solo. Haz lo mismo con `index.html` sin `embed.js`: el texto de carga se queda, y la consola informa del archivo que falta.
5. Haz el cambio de color en `page.css`, recompila y comprueba que `build/web/main.o` ha conservado su marca de tiempo.

Anterior: [Emscripten, un compilador de C para el navegador](06-emscripten.es.md) · Arriba: [Índice](README.es.md) · Siguiente: [Desplegarlo en un servidor](08-deploying.es.md)
