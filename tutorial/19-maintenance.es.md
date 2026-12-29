[English](19-maintenance.md) | **Español** | [Français](19-maintenance.fr.md)

# 19. Mantenerlo en marcha

Este capítulo es para quien se ocupa de una instalación o de una copia del código fuente: qué volver a construir y probar después de un cambio, cómo
sustituir una herramienta, una biblioteca o el compilador Emscripten, cómo publicar una versión y qué mirar cuando algo va mal.

Las órdenes se ejecutan en `v32emu/`, con los demás proyectos al lado (`../v32sim`, `../v32cc` y así sucesivamente). La línea de construcción completa
es larga, así que este capítulo da por definida una función del intérprete de órdenes:

```sh
build() {
  make web ide SDL3_WEB=$HOME/sdl3-web V32CC=../v32cc V32AS=../v32as V32LUA=../v32lua V32CSHARP=../v32csharp \
       V32CXX=../v32cxx V32BASIC=../V32BASIC V32OPT=../v32opt MEDIACONV=../MEDIAtoVIRCON FFMPEG_WEB=$HOME/ffmpeg-web "$@"
}
```

El [capítulo 7](07-building-for-the-web.es.md) explica `SDL3_WEB`; el [capítulo 10](10-the-ide.es.md), el resto.

## Contenido

- [Qué recompilar y qué probar](#qué-recompilar-y-qué-probar)
  - [Cambios que make no detecta](#cambios-que-make-no-detecta)
- [Sustituir las piezas](#sustituir-las-piezas)
  - [Una herramienta del IDE](#una-herramienta-del-ide)
  - [v32sim](#v32sim)
  - [Emscripten](#emscripten)
  - [SDL3](#sdl3)
  - [CodeMirror](#codemirror)
  - [MEDIAtoVIRCON y FFmpeg](#mediatovircon-y-ffmpeg)
- [Versiones que se sabe que funcionan](#versiones-que-se-sabe-que-funcionan)
- [Las pruebas](#las-pruebas)
  - [Sin nada más](#sin-nada-más)
  - [La consola](#la-consola)
  - [El IDE en Node](#el-ide-en-node)
  - [En Chromium y Firefox](#en-chromium-y-firefox)
  - [Traducciones y enlaces](#traducciones-y-enlaces)
- [Publicar una versión](#publicar-una-versión)
  - [Una publicación en GitHub](#una-publicación-en-github)
- [Medir tamaño y velocidad](#medir-tamaño-y-velocidad)
- [Resolución de problemas](#resolución-de-problemas)
  - [Al construir](#al-construir)
  - [Al servir](#al-servir)
  - [Al usar](#al-usar)
  - [Al probar](#al-probar)
- [Pruébalo](#pruébalo)

## Qué recompilar y qué probar

Los nombres de las pruebas se explican en [Las pruebas](#las-pruebas). "Pruebas del IDE" significa los scripts `tests/ide_*.js`.

| Has cambiado | Recompila | Prueba |
|---|---|---|
| `host/devices.c`, `host/headless.c` | `make` y `build` | `make test`, `make test WEB=1` |
| `host/main.c`, `console.c`, `panel.c`, `trace.c` | `make` y `build` | a mano en una ventana y en una página; `tests/page.py`, `tests/menu/menu.py` |
| `host/menu.c`, `host/files.c` | `make` | `tests/menu/menu.py` |
| `host/serve.c`, `ide/local.js` | `make` y `build` | `tests/local_page.py` |
| un texto de `host/*.c` | `make` y `build` | `make langcheck`; añádelo a `host/lang.c` |
| `web/page.js`, `web/page.css` | `build` (no se compila nada) | `tests/page.py`, `tests/cards_page.py` |
| `tools/v32page.py` | `build` | genera una página y ábrela |
| `ide/build.js` | `build` | todas las pruebas del IDE, `tests/ide_page.py`, `tests/tiles_page.py` |
| `ide/tmx.js`, `ide/tiles.js`, `ide/tiles.css` | `build` | `tests/ide_paths.js`, `tests/tiles_page.py` |
| `ide/panes.js` | `build` | `tests/panes_page.py` |
| los atributos `data-` del IDE, `LANGS`, `WITHOUT` | `build` | `tests/tiles_page.py`; [capítulo 21](21-configuring-the-ide.es.md) |
| `ide/ide.js`, `ide/ide.css`, `ide/templates.js`, `ide/worker.js` | `build` | `tests/ide_page.py`, `tests/files_page.py`, `tests/ide_firefox.py` |
| `ide/pixels.js`, `ide/tone.js`, `ide/wave.js` | `build` | `pixels_page.py`, `tone_page.py`, `wave_page.py` |
| `ide/editor.mjs` | `sh tools/editor.sh`, después `build` | `tests/ide_page.py` |
| `ide/vi.mjs` | `sh tools/editor.sh`, después `build` | `tests/reader_page.py` |
| `ide/bytes.js`, `ide/bytes.css` | `build` | `tests/bytes_page.py` |
| `ide/vorbis.c`, `tools/versions.py` | `build` | `tests/pack_page.py`, `tests/ide_paths.js` |
| `ide/reader.js`, `ide/markdown.js`, `ide/reader.css` | `build` | `tests/reader_page.py` |
| `host/windows/` | `make` para Windows | mira las propiedades del `.exe` |
| `ide/handover.c` | `build` (se recompilan v32csharp, V32BASIC y v32c++) | `ide_cs.js`, `ide_cxx.js`, `ide_libs.js` |
| `ide/audio/` | `build` | `tests/audio.js`, `wave_page.py`, `tone_page.py` |
| `lang/` | `build` | `make langcheck`, `tests/ide_page.py` |
| un compilador o el ensamblador | `build`, véase [más abajo](#una-herramienta-del-ide) | la prueba del IDE de esa herramienta |
| v32sim | `make clean`, `make`, `build` | todo, con una línea base nueva |
| Emscripten | `make clean`, SDL3 y FFmpeg de nuevo, `build` | todo |
| un archivo `.md` | nada | `make langcheck` |

### Cambios que make no detecta

`make` compara las fechas de modificación de los archivos que enumera una regla. Hay cuatro cosas que quedan fuera.

| Cambio | Por qué se le escapa | Qué hacer |
|---|---|---|
| `EMCC`, `OPT`, `SDL3_WEB` o `SDL3` con otro valor | un valor dado en la línea de órdenes no es un archivo | `make clean` |
| una SDL3 nueva instalada bajo el mismo prefijo | `libSDL3.a` no es un prerrequisito | `rm -rf build/web` |
| las opciones del compilador en el `Makefile` para las herramientas del IDE (`TOOLF`) | las reglas de `build/ide/*.js` no incluyen el `Makefile` | `rm -rf build/ide` |
| el árbol de fuentes de una herramienta sustituido por otro cuyos archivos son **más antiguos** que tu construcción | la salida parece más reciente que todas las entradas | `rm -rf build/ide` |

El último es la sorpresa habitual, porque al descomprimir un archivo se conservan las fechas que tenían los archivos cuando se empaquetó.

> [!CAUTION]
> Después de sustituir una herramienta, v32sim o MEDIAtoVIRCON por un archivo descomprimido, o por otro directorio, borra lo que se construyó a
> partir de él. Una construcción que dice `Nothing to be done` no ha compilado tu compilador nuevo.

## Sustituir las piezas

### Una herramienta del IDE

v32cc, v32as, v32lua, v32csharp, v32c++, V32BASIC y v32opt se compilan desde sus propios árboles; v32emu no guarda copia de su código fuente. Para
tomar una versión nueva:

1. Conserva la construcción anterior, para comparar: `cp -a build/ide /tmp/ide.old`.
2. Descomprime o descarga el árbol nuevo. Compílalo en nativo (`make` en su directorio): el IDE necesita el `libc.v32a` de v32cc y los
   `parser.tab.c` y `lexer.c` que genera v32as, y las pruebas del IDE necesitan los programas nativos.
3. `rm -rf build/ide && build`. El SDK (cabeceras y bibliotecas, `build/ide/sdk/`) también se vuelve a generar.
4. Ejecuta la prueba del IDE de esa herramienta. Comprueba que la copia en WebAssembly da lo mismo que el programa nativo.

El paso 4 dice que la adaptación es fiel. No dice que la versión nueva produzca lo mismo que la antigua. Para eso, compila los mismos
proyectos con las dos y compara los cartuchos. `build.js` y `node-tools.js` se pueden usar desde un script, así que basta con una página
de JavaScript. Guárdala como `/tmp/same.js`:

```js
// same.js VIEJO NUEVO PROYECTO...: compila cada carpeta de proyecto con dos juegos de herramientas y compara los cartuchos. Ejecútalo en v32emu/.
const fs = require('fs'), path = require('path');
const B = require(path.resolve('ide/build.js')), { load } = require(path.resolve('ide/node-tools.js'));
const [oldDir, newDir, ...projects] = process.argv.slice(2);
const files = (d, to = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ?
    files(path.join(d, e.name), to + e.name + '/') : [[to + e.name, new Uint8Array(fs.readFileSync(path.join(d, e.name)))]]);
(async () => {
  const [a, b] = [load(oldDir), load(newDir)];
  let bad = 0;
  for (const p of projects) {
    const project = { name: path.basename(path.resolve(p)), files: Object.fromEntries(files(p)) };
    const x = await B.build(project, a, null), y = await B.build(project, b, null);
    const same = x.ok === y.ok && (!x.ok || Buffer.compare(Buffer.from(x.rom), Buffer.from(y.rom)) === 0);
    console.log((same ? x.ok ? 'same     ' : 'neither  ' : 'DIFFERS  ') + p);
    if (!same) { bad++; console.log([...x.log, '---', ...y.log].join('\n')); }
  }
  process.exit(bad ? 1 : 0);
})();
```

```sh
node /tmp/same.js /tmp/ide.old build/ide projects/*/
```

Imprime una línea por proyecto: `same` (cartuchos idénticos), `neither` (las dos lo rechazaron) o `DIFFERS`, seguida de los dos registros
de compilación. `neither` no es un aprobado: mira por qué no se compila el proyecto. Un cambio en el generador de código de un compilador dará, por supuesto,
`DIFFERS`; en ese caso compara el comportamiento, por ejemplo con capturas de pantalla de `v32emu-headless`
([capítulo 4](04-headless-and-tests.es.md)).

Si la herramienta nueva tiene mensajes, opciones o clases de archivo nuevos, puede que `build.js` tenga que aprenderlos
(el [capítulo 16](16-adding-a-language.es.md) enumera los sitios).

### v32sim

La consola de v32emu **es** la de v32sim: `core/`, `devices/` y el depurador se compilan desde ese árbol
([capítulo 2](02-building.es.md#qué-se-toma-de-v32sim)). Actualizarlo cambia el emulador.

```sh
git -C v32sim pull          # si v32sim/ es un submódulo de tu repositorio; después: git add v32sim
git -C ../v32sim pull       # o si es un clon junto a v32emu
make -C ../v32sim           # su propio simulador, con el que comparan las pruebas
make clean && make && build
```

Después ejecuta `make test` en las dos construcciones, con una línea base hecha por el v32sim **nuevo** ([La consola](#la-consola)). Un error
de compilación que nombre algo de `v32core.h` o `v32debug.h` significa que los dos árboles no concuerdan: toma la versión más nueva del que
se haya quedado atrás.

### Emscripten

Emscripten cambia valores por omisión y elimina ajustes entre versiones, así que trata cada una nueva como una adaptación, por pequeña que sea.

```sh
./emsdk install X.Y.Z && ./emsdk activate X.Y.Z && . ./emsdk_env.sh       # en el directorio de emsdk
emcc --version                                                             # ¿el que querías?
make clean
sh tools/sdl3-web.sh ../SDL $HOME/sdl3-web                                 # fuera las bibliotecas del compilador viejo
sh tools/ffmpeg-web.sh ../ffmpeg-7.1.1 $HOME/ffmpeg-web
build
```

Borra antes los directorios `sdl3-web` y `ffmpeg-web` antiguos. Estos son los sitios que se apoyan en detalles de Emscripten o de SDL,
y por tanto los primeros sospechosos:

| Dónde | De qué depende | Síntoma si cambia |
|---|---|---|
| `sound()` en `web/page.js` | `Module.SDL3.audioContext`, que no es una interfaz pública | página muda, sin "Haz clic para oír" |
| `ide/worker.js`, `ide/node-tools.js` | el gancho `instantiateWasm`, para compilar una sola vez el módulo de una herramienta | no funciona ninguna compilación |
| `Makefile`, la regla de v32lua | `--embed-dir`, para `#embed` (clang 19 o posterior) | falla la compilación de v32lua |
| `Makefile`, todas las reglas web | `-mno-nontrapping-fptoint` | `make test WEB=1` difiere en las conversiones de flotantes |
| `Makefile`, `TOOLF` y `PAGEL` | los nombres de los ajustes `-s` y de los métodos exportados | errores de enlazado, o `... is not a function` al ejecutar |

Ejecútalo todo. `make test WEB=1` es la que revela un cambio en la aritmética. Después abre una página en cada navegador que admitas
y escucha.

### SDL3

Para el programa de escritorio, una SDL3 del sistema más nueva no necesita más que `make`; una SDL3 bajo tu propio prefijo necesita antes `make clean`.
Para la web, constrúyela de nuevo con `tools/sdl3-web.sh`, y después `rm -rf build/web` y `build`. SDL es la capa de ventana, sonido y
entrada, que ninguna prueba automática de la consola cubre, ya que `v32emu-headless` no la usa. Ejecuta `tests/page.py` y después prueba
a mano el teclado, un mando, el sonido y la pantalla completa.

### CodeMirror

El editor está empaquetado en `ide/editor.js`, que está en el repositorio ([capítulo 12](12-editor-and-projects.es.md)). `tools/editor.sh`
pide a npm la 6.x más nueva de cada paquete de CodeMirror y el esbuild más nuevo, y no guarda archivo de bloqueo de versiones, así que dos ejecuciones en dos días
pueden dar dos archivos distintos. Conserva el antiguo hasta que el nuevo haya pasado las pruebas:

```sh
cp ide/editor.js /tmp/editor.js.old
sh tools/editor.sh            # necesita node, npm y la red
build && python3 tests/ide_page.py build/web
```

Para volver atrás, copia el archivo antiguo sobre `ide/editor.js` y ejecuta `build`. Una versión mayor nueva (7) supondría editar los números de versión
de `tools/editor.sh` y leer las notas de cambios de CodeMirror cotejándolas con `ide/editor.mjs`.

### MEDIAtoVIRCON y FFmpeg

`media.js` es opcional. Tras un MEDIAtoVIRCON nuevo: `rm build/ide/v32media.*`, y después `build`. Tras un FFmpeg nuevo, ejecuta además
otra vez `tools/ffmpeg-web.sh`; se escribió para 7.1.1, y sus listas de demultiplexores y decodificadores pueden necesitar que se añadan o quiten nombres.
Prueba con los sonidos de `tests/sounds.sh` y con algunas imágenes que no sean PNG. FFmpeg es LGPL: si distribuyes `media.js`, di
qué FFmpeg contiene y dónde está su código fuente.

## Versiones que se sabe que funcionan

Con estas se midieron las cifras de este capítulo, en Linux x86-64. Otras versiones pueden funcionar igual de bien.

| Parte | Versión |
|---|---|
| v32emu | 20261224-dev |
| v32sim | 20261224-dev |
| v32cc, v32as | 20261224-dev |
| v32lua, v32csharp, v32c++, V32BASIC | 20261224-dev |
| v32opt | 20261219-dev |
| MEDIAtoVIRCON | 20261224-dev |
| Emscripten | 4.0.9 (3.1.6 es demasiado antiguo) |
| SDL3 | 3.4.22 |
| FFmpeg (para `media.js`) | 7.1.1 |
| gcc, clang (nativos) | 13.3, 18.1 |
| flex, bison | 2.6.4, 3.8.2 |
| Node, Python | 22.24, 3.13 |
| Playwright, Chromium | 1.63, 159 |

El [README](../README.es.md) anota qué más se probó (ARM64, Firefox, una ventana bajo Xvfb; hay usuarios que informan de que el IDE funciona en Windows,
y en macOS en Safari y Chrome; el programa de escritorio en macOS con un mando Bluetooth) y qué no (las construcciones del programa de
escritorio en Windows y OpenBSD en esos sistemas mismos, teléfonos).

## Las pruebas

Todas salen con un estado distinto de cero cuando algo falla. Los tiempos son de reloj en dos núcleos de una máquina x86-64 compartida,
con las construcciones ya hechas.

### Sin nada más

| Orden | Qué hace |
|---|---|
| `make test` | `tests/smoke.sh`: compila `v32emu-headless` si hace falta, ejecuta `tests/smoke/smoke.v32` durante 400 fotogramas, compara tres capturas de pantalla, el sonido, toda la RAM, la tarjeta de memoria y la carga de cada fotograma con `tests/smoke/smoke.sums`, y pregunta algo al depurador |
| `sh tests/start.sh ../v32sim/bios/StubBios.v32 ./build/native/v32emu` | ¿arranca el programa de ventana, aguanta cuatro segundos y crea su tarjeta de memoria? No necesita pantalla |

Las sumas son las mismas en todos los sistemas, así que una diferencia en uno de ellos es un fallo que hay que encontrar, no un número que sustituir. Renuévalas solo cuando lo que ve la prueba deba cambiar, por ejemplo tras un cambio de la consola en v32sim o del propio cartucho, y después de que las pruebas completas de abajo coincidan con la consola original:

```sh
sh tests/smoke.sh -w ../v32sim/bios/StubBios.v32 ./build/native/v32emu-headless
```

`-w` escribe `smoke.sums` y lo muestra. Haz commit de él con el cambio que lo causó.

### La consola

```sh
make test V32SIM=../v32sim ORACLE=DIR BASELINE=DIR V32IO=../v32io TC=DIR
make test V32SIM=../v32sim ORACLE=DIR BASELINE=DIR V32IO=../v32io TC=DIR WEB=1
```

| Variable | Qué nombra |
|---|---|
| `ORACLE` | lo que construyó el `tools/oracle/build.sh` de v32sim: la ConsoleLogic original como programa (`v32orun`), `assemble`, `packrom`. Obligatoria |
| `V32SIM_BUILT` | un árbol de v32sim con `bin/v32sim` construido; `V32SIM` si no se da |
| `BASELINE` | un directorio escrito por `tests/baseline.sh` |
| `V32IO` | el proyecto v32io |
| `TC` | un directorio con `compile`, `assemble`, `packrom`, `v32as` e `include/` |

| Script | Compara | Se ejecuta si |
|---|---|---|
| `cpu.sh` | 28 programas generados en la consola original, en v32sim y en v32emu | siempre |
| `gpu.sh` | 249 fotogramas de dibujo aleatorio para cada una de 3 semillas | siempre |
| `trace.sh` | los tres archivos del grabador de trazas | siempre |
| `debug.sh` | las respuestas del depurador a las mismas órdenes | `TC` y `BASELINE` |
| `v32io.sh` | discos, terminales, teclado, ratón | `V32IO` (necesita `TC`) |
| `compare.sh`, dos veces | capturas, sonido, RAM, tarjeta y carga de juegos; la segunda vez con `--late-cart` | `BASELINE` |

La ejecución nativa tardó 66 s, la de WebAssembly 83 s. La segunda ejecuta menos comprobaciones de v32dev (80 en lugar de 98), porque allí
no existe el terminal de un cartucho sobre la entrada estándar o TCP.

Una **línea base** es una grabación de lo que hace v32sim con juegos de tu elección. v32emu no trae ningún juego; nombra los tuyos:

```sh
CARTS="$HOME/games/one.v32 $HOME/games/two.v32" BIOS=$HOME/StandardBios.v32 \
  bash tests/baseline.sh ../v32sim/bin/v32sim ~/baseline
```

`tests/input/NOMBRE.txt`, si existe uno para `NOMBRE.v32`, es el guion de mando de ese juego. La grabación guarda las rutas de
los cartuchos y de la BIOS; `CARTS` y `BIOS` las sustituyen al comparar. Vuelve a grabar después de actualizar v32sim o de cambiar
lo que imprime una ejecución.

### El IDE en Node

Cada una compila proyectos con el constructor del IDE bajo Node y con las herramientas nativas, y compara. Necesitan `build/ide/` (de
`build`) y los árboles nombrados compilados en nativo.

| Orden | Necesita | Tiempo | Resultado aquí |
|---|---|---|---|
| `node tests/ide_lua.js build/ide ../v32lua ../v32as` | | 6 min 50 s | 245 the same, 33 refused by both |
| `node tests/ide_cs.js build/ide ../v32csharp ../v32cc ../v32as` | | 18 s | 36 the same, 4 refused by both |
| `node tests/ide_cxx.js build/ide ../v32cxx ../V32BASIC ../v32cc ../v32as` | | 75 s | 217 the same, 49 refused by both |
| `node tests/ide_libs.js build/ide ../v32cc build/native/v32emu-headless ../v32sim/bios/StubBios.v32` | | 10 s | 23 comprobaciones |
| `node tests/ide.js build/ide ../v32cc ../v32as ../ConsoleSoftware PACKROM` | Pillow; `PACKROM` es la ruta de `packrom` | 24 s | 46 the same, 6 built only by the IDE, 10 by neither |
| `node tests/ide_paths.js build/ide` | | 2 s | all ok |
| `node tests/library.js build/ide ../v32ref` | un árbol de v32ref; da como tercer argumento una copia en la que se ejecutó `make examples` para comparar cartuchos | | |
| `sh tests/sounds.sh /tmp/sounds` | ffmpeg | 2 s | genera los archivos para la siguiente |
| `node tests/audio.js build/ide /tmp/sounds ../v32lua` | el `v32tone` de v32lua | 1 s | all ok |

### En Chromium y Firefox

Las pruebas en Python manejan un navegador de verdad mediante **Playwright**, una biblioteca que arranca un navegador sin ventana y lo maneja
desde un script, como hace `expect` con un programa de terminal. Instálala con `pip install playwright` y
`playwright install chromium`. Algunos scripts sirven ellos mismos `build/web` en un puerto local libre.

Las tres pruebas de los editores buscan las herramientas junto a la carpeta de v32emu. Si están en otro sitio, define las variables:

```sh
export V32_TOOLS_SRC=$(cd .. && pwd)          # contiene v32cc/, v32as/, v32lua/
export V32CSHARP=$V32_TOOLS_SRC/v32csharp V32SIM=$V32_TOOLS_SRC/v32sim V32_SOUNDS=/tmp/sounds
```

| Orden | Además necesita | Tiempo |
|---|---|---|
| `python3 tests/pixels_page.py` | Pillow, compiladores nativos | 21 s |
| `python3 tests/tone_page.py` | `build/ide/v32sound.js` | 34 s |
| `python3 tests/wave_page.py` | numpy, los sonidos, v32csharp | 49 s |
| `python3 tests/ide_page.py build/web` | | 48 s |
| `python3 tests/local_page.py build/native/v32emu ../v32sim/bios/StubBios.v32` | Xvfb, ImageMagick, xwininfo, python-xlib | 60 s |
| `python3 tests/page.py build/web ROMS ../v32io BENCH` | cartuchos hechos como describen las primeras líneas del script | 94 s |
| `python3 tests/tiles_page.py build/web` | Pillow | 15 s |
| `python3 tests/pack_page.py build/web` | | 30 s |
| `python3 tests/panes_page.py build/web` | Pillow | 20 s |
| `python3 tests/reader_page.py build/web ../v32ref` | un árbol de v32ref | |
| `python3 tests/site_page.py FOLDER` | `FOLDER/v32ref` de `make site SITE=FOLDER/v32ref` en v32ref, y una compilación web en `FOLDER/v32emu` | |
| `python3 tests/cards_page.py build/web` | | 16 s |
| `python3 tests/ide_firefox.py build/web FIREFOX GECKODRIVER` | selenium, un Firefox | no ejecutada para este capítulo |

### Traducciones y enlaces

`make langcheck` tarda menos de un segundo y no necesita construir nada ([capítulo 18](18-translating.es.md)).

## Publicar una versión

1. Fija la versión: `make version VERSION=YYYYMMDD-dev`. Reescribe `host/version.h`; `make version` a secas la imprime.
2. Añade una sección al principio de `CHANGES.md`. Si ahora se requiere la versión de otra herramienta, dilo ahí.
3. `make langcheck`, y después las pruebas de arriba.
4. Construye desde cero e instala los archivos web: `make clean && build`.
5. Genera el archivo del código fuente: `make archive`.

> [!WARNING]
> `make archive` ejecuta antes `make clean`. Borra `build/` y `tests/build/`, tras poner junto al archivo los paquetes de esta versión que hay en
> `build/dist`, y las páginas web en un zip. También borra los archivos anteriores, `../v32emu-project-` con ocho cifras; dale otro nombre al que quieras conservar.

El archivo es `../v32emu-project-YYYYMMDD.zip`, nombrado con la parte de fecha de la versión. Contiene el código fuente, con el
`ide/editor.js` que está en el repositorio y este tutorial, y deja fuera `v32sim/`, los zips, los parches y los archivos que acaban en `~`. Dos cosas que conviene
saber: los nombres que empiezan por punto no se empaquetan salvo `.gitignore` (así que un `.gitmodules` no).

Para un servidor, copia de `build/web/` solo `embed.js`, `ide.js`, `media.js`, `index.html` e `ide.html`, más
`tools/v32page.py`. El resto de ese directorio son archivos objeto, bibliotecas y el programa para Node.
`v32emu.html` y `v32ide.html` son para repartir. El [capítulo 8](08-deploying.es.md#qué-va-al-servidor) tiene la disposición: un
directorio con el nombre de la versión y un enlace simbólico a él. El IDE muestra su versión debajo de los archivos, y una pantalla de inicio en su
esquina; en otras páginas, ese nombre es como sabes qué ejecuta un servidor. Volver atrás es mover el enlace.

### Una publicación en GitHub

El flujo de trabajo [`release-builds.yml`](../.github/workflows/release-builds.yml) hace los paquetes. Antes de ejecutarlo:

1. La versión en `host/version.h` (`make version VERSION=...`).
2. Un apartado `## VERSION` en `CHANGES.md`, y `.github/release-notes.md`, que pasa a ser el texto de la publicación.
3. Los demás proyectos subidos a la rama desde la que vas a compilar.

Después, en Actions del repositorio, ejecútalo con estas entradas:

| Entrada | Por defecto | |
|---|---|---|
| `build_type` | `test` | `test` compila, prueba y guarda los zips dos días, con nombre `...-test`. `release` además hace la publicación. Ejecuta `test` primero |
| `tools_branch` | `main` | la rama de v32sim, los compiladores y v32ref; donde un repositorio no tenga ninguna con ese nombre, la habitual |
| `publish_release` | desactivada | desactivada deja un borrador para revisarlo; activada publica de inmediato |
| `with_macos` | activada | desactivada omite los paquetes de macOS: para los días en que GitHub no tiene Macs libres |

Una publicación recibe la etiqueta `v` y la versión, en el commit que se compiló, y es una prepublicación si la versión acaba en `-dev`. Si se ejecuta otra vez para la misma versión, sustituye los zips.

Qué detiene una publicación:

- que no haya una versión utilizable, que no tenga su apartado en `CHANGES.md`, que falte `release-notes.md`, o que falle `make langcheck` (en una ejecución de prueba los tres últimos son avisos)
- una prueba que falle, de las páginas web o de un sistema obligatorio
- un paquete que falte: web, Windows x86_64, Linux x86_64 y arm64 son obligatorios

Windows en ARM, la Raspberry Pi de 32 bits, OpenBSD (x86_64, arm64) y Haiku son opcionales: si fallan, la publicación sigue sin ellos.

macOS también es opcional. A veces GitHub tiene pocos Macs: un trabajo espera entonces, y se cancela sin haber empezado. La publicación se hace sin esos paquetes, y la ejecución lo dice. Hazlos en un Mac, desde el mismo commit, con el zip web del borrador al lado:

```sh
make release-build WEBFILES=v32emu-VERSION-web.zip                      # para esta clase de Mac
make release-build WEBFILES=v32emu-VERSION-web.zip MAC_ARCH=x86_64      # en Apple silicon: para Intel
make release-upload                                                     # los dos, y sus sumas
```

Por la misma razón la prueba diaria en macOS tiene su propio workflow, `ci-macos.yml`: así su cola no cancela `ci.yml`.

**`make release-build`** hace el paquete del sistema en el que estás, de principio a fin, con el mismo script que ejecuta el workflow. Es la manera de probar un cambio en los paquetes antes de que lo haga GitHub:

```console
$ make release-build SDL3=$HOME/sdl3 V32REF=../v32ref
== v32emu-VERSION-linux-x86_64
...
smoke test: all the same, 7 files, and the debugger answers
start: it runs, and made its memory card
== the package
...
wrote build/dist/v32emu-VERSION-linux-x86_64.zip
build/dist/v32emu-VERSION-linux-x86_64.zip is ready. Into the release on GitHub: make release-upload
```

Compila en `build/release` y no toca lo que `make` haya construido. Las pruebas se ejecutan dos veces: con los programas nuevos y con los que salen de nuevo del zip. `SDL3=` le ahorra hacer una SDL3 propia, que si no guarda en `~/.cache/v32emu`. `make release-upload` le pide a `gh` la publicación `vVERSION`, que debe existir; antes, `gh auth login`. `WITHOUT_IDE=1` hace un paquete sin el IDE, para una máquina sin Emscripten.

**Para otros sistemas**, `make release-build TARGET=windows-x86_64` (o `linux-x86_64`, `linux-arm64`, `windows-arm64`, `all`) compila sus paquetes en este equipo con Zig: [capítulo 2](02-building.es.md#otros-sistemas-con-zig). Solo se prueban hasta donde este equipo puede ejecutarlos, así que para una publicación son preferibles los paquetes del workflow, cada uno probado en su propio sistema.

Los dos pasos se pueden dar uno a uno, sin esas pruebas:

```sh
make && make dist
make web ide V32REF=../v32ref && make dist-web
```

`make` y `make web ide` toman sus variables habituales (`SDL3=`, `SDL3_WEB=`); los zips están en `build/dist/` ([docs/BUILD.es.md](../docs/BUILD.es.md#paquetes)).

## Medir tamaño y velocidad

Los tamaños, en bruto y como los enviaría un servidor:

```sh
cd build/web
for f in embed.js ide.js media.js v32emu.html v32ide.html; do
  echo "$f $(stat -c %s $f) $(gzip -9c $f | wc -c) $(brotli -c $f | wc -c)"
done
```

| Archivo | Bytes | gzip -9 | brotli |
|---|---|---|---|
| `embed.js` | 2,750,211 | 1,150,514 | 1,002,686 |
| `ide.js` | 4,238,580 | 2,399,108 | 2,165,221 |
| `media.js` | 1,412,950 | 1,034,152 | 1,021,478 |
| `v32emu.html` | 2,750,701 | 1,150,734 | 1,002,788 |
| `v32ide.html`, sin `media.js` | 6,993,179 | 3,549,843 | 3,154,837 |

`ide.js` se comprime mal para ser un script porque casi todo son las herramientas, ya comprimidas y escritas como texto. Compara la
tabla con la de la versión anterior: un salto suele querer decir que se ha enlazado una biblioteca entera, o que se ha quedado puesta una opción de depuración.
`ls -l build/ide/*.wasm` muestra qué herramienta ha crecido.

La velocidad se mide sin ventana. `v32emu-headless` corre todo lo deprisa que puede:

```sh
time ./build/native/v32emu-headless -B StandardBios.v32 --max-frames=2000 --fixed-clock --seed=1 game.v32
time node build/web/v32emu-headless.js -B StandardBios.v32 --max-frames=2000 --fixed-clock --seed=1 game.v32
```

Con un juego, 2000 fotogramas (33 s de tiempo de consola) tardaron de 3.3 a 4.2 s en nativo, usando 28 MB de memoria, y de 6.3 a 7.8 s en
Node, usando unos 100 MB. Repite cada medida varias veces; en una máquina ocupada la dispersión es tan grande como lo que estás
buscando. `--frame-stats=frames.csv` escribe la carga de cada fotograma, de donde sale el peor así:

```sh
awk -F, 'NR>1 && $3>max {max=$3; line=$0} END {print line}' frames.csv
```

```text
251,250000,100.00,0,0.00,b,0
```

Las columnas son `frame,cycles,cpu_pct,gpu_pixels,gpu_pct,end,draws`. En una página, la línea de estado muestra los fotogramas por segundo y
los milisegundos por fotograma, y la página Carga del **Panel de depuración** da medias y máximos. Un fotograma tiene 16.7 ms.

## Resolución de problemas

Antes que nada: `which emcc; emcc --version` para una construcción, y la consola del navegador (F12) para una página.

### Al construir

Los mensajes de la construcción nativa están en la [tabla del capítulo 2](02-building.es.md#resolución-de-problemas).

| Síntoma | Causa | Qué hacer |
|---|---|---|
| `invalid preprocessing directive` en `#embed`, u otros errores de las cabeceras del propio Emscripten | un `emcc` antiguo, a menudo el de la distribución en `/usr/bin` | carga el entorno de emsdk; [capítulo 6](06-emscripten.es.md) |
| `'SDL3/SDL.h' file not found` al compilar hacia `build/web/` | `SDL3_WEB` sin definir o mal | constrúyela con `tools/sdl3-web.sh` y pasa el prefijo |
| `make ide: no v32cc at V32CC=...` (y lo mismo con otras herramientas) | ahí no hay árbol | pasa el directorio correcto |
| `make ide: no v32opt at V32OPT=...` | ahí no hay v32opt | pasa el directorio, o `V32OPT=` para construir el IDE sin el optimizador |
| `make ide: no v32as, built, at V32AS=...` | v32as no se ha compilado en nativo | `make -C ../v32as` |
| `No rule to make target '.../bin/lib/libc.v32a', needed by 'build/ide/sdk.made'` | v32cc sin compilar, o `V32CC` mal | `make -C ../v32cc` |
| `No rule to make target '../v32lua/src/v32synth.c'` | ahí no hay v32lua | pasa `V32LUA=DIR` |
| una versión nueva de una herramienta no cambia nada | sus archivos son más antiguos que tu construcción | `rm -rf build/ide` |
| un `EMCC` o una SDL nuevos no cambian nada, o errores de enlazado raros | make no se enteró | `make clean` |
| se rechazan formatos de sonido y de imagen poco comunes | se construyó sin `FFMPEG_WEB`, o no se copió `media.js` | construye con él, y pon `media.js` junto a `ide.js` |

### Al servir

| Síntoma | Causa | Qué hacer |
|---|---|---|
| un hueco vacío donde debería estar el emulador; la consola muestra un 404 para `embed.js` | ruta equivocada en `<script src>` | corrígela; [capítulo 8](08-deploying.es.md) |
| "No se pudo cargar game.v32." | 404 o 403: el nombre, las mayúsculas o los permisos de un directorio del camino | el registro de errores del servidor; [permisos](08-deploying.es.md#permisos) |
| "Una página abierta desde el disco no puede leer los archivos que tiene al lado" | una página `file://` con `data-cart` | sírvela, o genérala con `v32page.py` (`--js`, o todo en un archivo) |
| "embed.js no se cargó; debe estar junto a ide.js." | solo se copió `ide.js` | copia los dos a un mismo directorio |
| "media.js no está junto a ide.js" | falta el archivo opcional | cópialo, o convierte a WAV y PNG |
| sigue funcionando la versión antigua tras una actualización | está en caché | [capítulo 8, caché](08-deploying.es.md#caché) |
| página sin estilos, o el IDE nunca compila | una Content-Security-Policy demasiado estricta | [la tabla de la CSP](08-deploying.es.md#content-security-policy) nombra el síntoma de cada elemento |
| no hay **Abrir carpeta**, ni **Grabar** | `http` sin cifrar hacia otra máquina | usa HTTPS |
| proyectos y tarjetas desaparecidos tras mover las páginas | el almacenamiento pertenece al origen y, para las tarjetas, a la carpeta | exporta antes de mover; `data-storage` mantiene un mismo nombre |
| `/~ann/` y `/%7Eann/` muestran tarjetas distintas | son dos cadenas distintas | enlaza siempre con una sola grafía |

### Al usar

| Síntoma | Causa | Qué hacer |
|---|---|---|
| no hay sonido; "Haz clic para oír" | los navegadores mantienen muda una página hasta un clic o una tecla | haz clic, o pon `data-play` en la página |
| "... no es una ROM de Vircon32." | un archivo que no es, o una descarga truncada | compara tamaños y sumas de comprobación |
| "esto no es el sonido, sino una nota de Git LFS que lo sustituye" | se clonó el repositorio sin los archivos grandes | `git lfs pull` |
| "No hay memoria suficiente para este cartucho." | el navegador se negó a ampliar la memoria del emulador | cierra otras pestañas; prueba un navegador de escritorio |
| "El emulador se ha detenido: ... Recarga la página para seguir." | una caída del emulador | recarga; guarda el cartucho y el mensaje de la consola para un informe |
| "Este navegador no deja que la página guarde archivos" | ventana privada, o datos del sitio bloqueados | una ventana normal |
| Esc abre el menú cuando querías salir | es la tecla del menú | **Salir** en él, o cierra la ventana |
| F2 o Esc no hacen nada | hay un v32kbd conectado: las teclas van al programa | Ctrl+Alt con las teclas izquierdas |
| una demo de teclado no hace caso de lo que tecleas | un v32io anterior a 20261223 mira el mando 4 | `--v32kbd=3`, o actualiza v32io |
| Ctrl+W cierra la pestaña | el navegador se reserva algunas teclas | pantalla completa, o el programa de escritorio |
| "Sin BIOS: usa -B, o suelta StandardBios.v32 sobre la ventana" | no se dio ninguna ni se encontró en [los sitios en los que se busca](03-using-the-desktop-program.es.md#la-bios) | `-B` o `$V32BIOS` |
| "Este archivo no es una tarjeta de memoria: se juega sin ella" | el archivo de la tarjeta tiene otro tamaño o comienzo; no se ha tocado | nombra otra, o apártalo |
| las partidas guardadas desaparecen tras cargar un estado guardado | un estado contiene la tarjeta, y al cargarlo se vuelve a escribir | copia el archivo de la tarjeta antes de experimentar |
| `make install` dice "run make first" | aún no se ha construido nada; instalar no construye nada | `make`, y después instala |
| "video: No available video device" | no hay pantalla | `v32emu-headless` |
| "No se pudo crear una tarjeta de memoria: no se guardará el progreso" | no se puede escribir en el directorio de la tarjeta | revísalo, o nombra otra con `-M` |
| IDE: "este IDE se hizo sin ...", o "esta página solo compila ..." | `LANGS` al construir, o `data-languages` en la página | [capítulo 21](21-configuring-the-ide.es.md) |
| IDE: "no hay nada que compilar" | no hay ningún archivo fuente de una clase conocida | revisa las extensiones |
| IDE: "... no está en el proyecto, ni tampoco un archivo del que se pueda obtener" | la definición de ROM nombra un archivo convertido, y no se encuentra su fuente | añade la imagen o el sonido, o la línea de conversión en `Make.sh` |
| IDE: "(aquí el programa es un archivo .c...)" | `main.c` lo convierte en un proyecto en C | cámbiale el nombre, o haz `#include` de lo que haga falta |
| IDE: "sin punto de interrupción en ARCHIVO:LÍNEA" | ahí no hay código, o hay dos archivos del mismo nombre en carpetas distintas | [capítulo 15](15-the-debugger.es.md) |

Comportamientos que se corrigieron en 20261224-dev y que, por tanto, delatan una copia antigua: `-M` con un archivo nuevo dejaba la ventana en negro;
`v32emu-headless --exit-status` daba 0 tras un error de hardware; una pestaña podía borrar las tarjetas que otra había guardado; el IDE
podía escribir el código generado en un lenguaje distinto del que compilaba.

### Al probar

| Síntoma | Causa | Qué hacer |
|---|---|---|
| `trace.sh: no .../bin/v32sim` | v32sim sin compilar | `make -C ../v32sim` |
| `no baseline in DIR` | `BASELINE` no es un directorio de `baseline.sh` | graba una |
| todos los elementos de `compare.sh` difieren después de un traslado | las rutas grabadas de los cartuchos o de la BIOS ya no valen | define `CARTS` y `BIOS` |
| una prueba de editor no encuentra un compilador o un archivo `.tone` | `V32_TOOLS_SRC` sin definir | [defínela](#en-chromium-y-firefox) |
| `make langcheck` enumera archivos que faltan | una página sin sus traducciones | [capítulo 18](18-translating.es.md) |

## Pruébalo

1. Construye, después haz `touch web/page.css` y ejecuta `build` otra vez. Solo se vuelven a escribir `embed.js`, las páginas hechas a partir de él e `ide.js`;
   no se compila nada.
2. `cp -a build/ide /tmp/ide.old`, guarda `same.js` y compara `/tmp/ide.old` con `build/ide` en dos de tus proyectos. Cada
   línea dice `same` (o `neither`). Que dos construcciones de las mismas
   fuentes den los mismos bytes es lo que hace utilizable la comparación después de una actualización de verdad.
3. Copia el árbol de una herramienta conservando las fechas (`cp -a ../v32cc /tmp/v32cc-copy`) y pregunta qué se construiría:
   `build -n V32CC=/tmp/v32cc-copy | grep -c 'o build/ide/v32cc.js'` imprime 0. Después de `touch /tmp/v32cc-copy/src/link.c`,
   imprime 1.
4. Haz la tabla de tamaños de tu construcción y compárala con la de arriba.
5. Ejecuta uno de tus juegos con `--frame-stats` y encuentra su fotograma más cargado.
6. `make headless V32SIM=../v32sim` y después `bash tests/cpu.sh ../v32sim ORACLE -- ./build/native/v32emu-headless`. La última
   línea dice `28 of 28 cases agree`.

Anterior: [Traducir las páginas y el programa](18-translating.es.md) · Arriba: [Contenido](README.es.md) · Siguiente: [Mapas de baldosas y Tiled](20-tile-maps.es.md)
