[English](README.md) | **Español** | [Français](README.fr.md)

# v32emu

Un emulador de Vircon32 para el escritorio (Linux, macOS, Windows, OpenBSD) y el navegador web, sobre SDL3.
La consola en sí es `v32core`, la biblioteca del directorio `core/` de v32sim, así que se comporta como lo hace v32sim.

**Pruébalo:** [wedge1020.github.io/v32emu](https://wedge1020.github.io/v32emu/), el emulador, y [su IDE](https://wedge1020.github.io/v32emu/ide.html); o [el IDE con un tutorial para cada lenguaje](https://wedge1020.github.io/v32ref/).

**Estado: fases 1 a 7 del plan.** Ejecuta cartuchos de forma nativa y en un navegador, con el teclado y el ratón de v32io,
los dispositivos de almacenamiento y serie de v32dev y el depurador de v32sim. Un **IDE** se ejecuta en el navegador, para C, C++, C#, BASIC, Lua y ensamblador, con v32opt y editores de texturas, mapas de baldosas, música y sonidos:
[docs/IDE.es.md](docs/IDE.es.md). El programa y las páginas hablan inglés, español y francés. El IDE puede mostrar los tutoriales de v32ref junto al programa. **`v32emu --ide`** abre el mismo IDE desde el programa de escritorio, sobre carpetas de tu disco. En «Probado» se indica qué se ha ejecutado y dónde.

**[El tutorial](tutorial/README.es.md)** lo explica todo desde los cimientos: compilarlo, alojarlo para una clase, cómo funcionan por dentro la parte web y el IDE, y cómo añadirle un lenguaje.

## Consíguelo

[Las publicaciones](https://github.com/wedge1020/v32emu/releases) tienen un zip para cada sistema. Descomprímelo en la carpeta de tus v32tools (`/usr/local/Vircon32/v32tools`, o `C:\Program Files\Vircon32\v32tools` en Windows), o donde quieras: `v32emu` no necesita que se instale nada, y encuentra la
BIOS del emulador original si está ahí. `v32emu-VERSION-web.zip` es una carpeta para un servidor web, con la página del emulador, el IDE y los tutoriales.

## Compilación

Necesita un árbol de código fuente de v32sim, 20261226 o posterior: en `v32sim/` (un submódulo de git sirve bien), junto a él, o `V32SIM=DIR`.

```
git submodule add https://github.com/wedge1020/v32sim      # una vez, en el repositorio
git clone --recurse-submodules ...                         # para todos a partir de entonces
```

```
make                        # build/native/v32emu, v32emu-headless      (SDL3 por pkg-config, o SDL3=PREFIX)
make headless               # solo el programa de pruebas: no hace falta SDL
sudo make sysinstall        # para todos: /usr/local/bin y /usr/local/Vircon32/v32tools/v32emu/
make install                # o solo para ti: ~/bin y ~/.local/lib/v32emu/
make test                   # una prueba corta que no necesita nada más
make dist                   # un zip como el de las publicaciones
make release-build          # el paquete de este sistema de principio a fin, probado, como lo hace el workflow de publicación
make release-build TARGET=all   # los paquetes para Windows y Linux, compilados aquí con Zig (docs/BUILD.es.md)
make dist-all archive       # todos los paquetes que este equipo puede hacer (web e IDE, macOS en un Mac, Windows, Linux), y todos junto a esta carpeta (docs/BUILD.es.md)
cmake -S . -B build/cmake && cmake --build build/cmake     # los programas con CMake (docs/BUILD.es.md)

make sdl3-web               # una vez: SDL3 para la web, con Emscripten, en ~/sdl3-web (SDL3_WEB=PREFIJO: en otro sitio). La SDL3 de Homebrew o del sistema no sirve para esto
make web                    # build/web/
```

`build/web/v32emu.html` es el emulador entero en un solo archivo, que se puede abrir desde el disco. `index.html` y `embed.js` son para un
servidor web. **Páginas para un cartucho, páginas con menos controles, un solo emulador para las páginas de muchas personas:
[docs/WEB.es.md](docs/WEB.es.md)**, y `tools/v32page.py` las genera.

```
make ide V32CC=../v32cc V32AS=../v32as V32LUA=../v32lua V32CSHARP=../v32csharp V32CXX=../v32cxx V32BASIC=../V32BASIC V32OPT=../v32opt     # con las mismas opciones: ide.html, ide.js, v32ide.html (todo en un archivo)
```

En **Windows** usa el terminal UCRT64 de MSYS2, con `mingw-w64-ucrt-x86_64-gcc`, `-cmake`, `-ninja`, `-pkgconf` y `make`: `sh tools/sdl3-native.sh SDL_SOURCE PREFIX`, y después `make CC=gcc SDL3=PREFIX`. El programa lleva SDL3 dentro. Lo mismo sirve en cualquier sistema, para un programa que se ejecute
donde no hay ninguna SDL3 instalada. `tools/fetch.sh` clona v32sim y aquello de lo que está hecho el IDE, uno al lado del otro.

**[docs/BUILD.es.md](docs/BUILD.es.md)** enumera todos los componentes y bibliotecas, con su versión, su licencia y qué orden lo necesita (SDL3, CodeMirror, FFmpeg, las herramientas v32...).

Usa Emscripten 4.0 o posterior (probado: 4.0.9). La versión 3.1.6 de Ubuntu es demasiado antigua para SDL3 y para `make ide`.

`install` y `sysinstall` copian lo que esté compilado y no compilan nada. Junto a los programas ponen StubBios (que se usa cuando no se encuentra ninguna StandardBios), los documentos y el tutorial, `v32page.py`, y
las páginas de `make web` y `make ide` si están ahí. `PREFIX=`, `DESTDIR=` y `V32SIM=` funcionan como en v32sim; `uninstall` y `sysuninstall` lo quitan todo de nuevo. Ninguno de ellos toca las tarjetas ni los ajustes de nadie.

## Uso

```
v32emu [-B BIOS.v32] [-M CARD.memc] [options] [GAME.v32]

  --ide [CARPETA...]    el IDE en el navegador, con estas carpetas como proyectos (docs/IDE.es.md). --no-browser solo muestra su dirección,
                        --ide-port=N usa ese puerto (por defecto 23232), --ide-files=DIR tiene ide.js y embed.js
  --panel               arranca con el panel de depuración abierto
  --lang=en|es|fr       el idioma del programa (por defecto: $V32EMU_LANG; si no, el del sistema)
  --features=LIST       solo estas de open,restart,panel,random,trace,fullscreen,devices,debugger,menu; o -panel,-trace: todas menos esas
  --fixed-rng[=N]       los mismos números aleatorios (semilla N, por defecto 1) y el mismo reloj en cada ejecución (F6)
  --host-math           instrucciones de coma flotante como las hace este equipo, no iguales en todas partes
  --turbo               hasta 500000 ciclos por fotograma, el doble que la consola
  --version             mostrar la versión y terminar
  --v32kbd[=PORT]       un teclado v32io en el puerto de mando PORT (0-3, por defecto 2: mando 3)
  --v32mouse[=PORT]     un ratón v32io en el puerto PORT (por defecto 3: mando 4)
  --mouse-counts=N      cuánto se mueve el ratón para un paso, 1-16 (por defecto 2)
  --v32dev-host=N=SPEC  canal N (0-3) de v32dev en la tarjeta de memoria
  --v32trace[=PREFIX]   graba desde el principio (F7 activa y desactiva la grabación, F8 pone un marcador)
  --v32trace-meta=FILE  --v32trace-labels=FILE  --v32trace-norestart  --v32trace-continue
```

La BIOS es la de `-B`; si no, la de `$V32BIOS`; si no, la de los ajustes (`bios=` en `~/.local/v32emu/settings`: la elegida en el menú, o la primera que se encontró); si no, `StandardBios.v32` junto al programa, en `~/.local/v32emu/bios/` o donde la tiene el emulador original
(`/usr/local/Vircon32/Emulator/Bios/`); si no, la StubBios que se instaló con v32emu. Las ROM también se pueden soltar sobre la ventana.
Cada cartucho recibe su propia tarjeta de memoria, creada sola (ver «Tus archivos»; en un navegador se guarda en su IndexedDB, con botones para guardarla en un
archivo y volver a cargarla). La página del navegador arranca con StubBios, y recuerda otra BIOS una vez que abres una.

| Mando 1 | tecla | | |
|---|---|---|---|
| direcciones | flechas | Start | Intro |
| A, B | X, Z | X, Y | S, A |
| L, R | Q, W | | |

Los mandos físicos toman los mandos 1 a 4 en el orden en que se encuentran; el menú le da a cada uno el suyo, y v32emu lo recuerda. F2 o Ctrl+R reinicia, **F3 muestra la carga de CPU y GPU sobre la imagen** (no en un navegador), F6 a F8 se describen más abajo, F11 o Ctrl+F es pantalla completa y vuelta, Ctrl+1, Ctrl+2, Ctrl+3 (hasta 9) dan a la ventana tantas veces los 640 x 360 de la consola, **Esc abre el menú** (no en un navegador, cuya página tiene sus botones).

## El menú

Esc, o Back en un mando, detiene el juego y lo abre; Esc otra vez sigue. **Ctrl+Esc** lo abre también mientras el programa o el depurador tienen el teclado (Windows se reserva Ctrl+Esc: allí
Ctrl+Alt+Esc). Se maneja con las flechas e Intro, con el ratón o con un mando. Sin cartucho, v32emu arranca con él.

| | |
|---|---|
| Reiniciar, Cartucho | cargar uno, los últimos jugados, sacarlo |
| Tarjeta de memoria | la de cada juego, otro archivo, una nueva y vacía, o ninguna. Cambia al momento y el juego sigue, como en la consola: el programa lo ve en `MEM_Connected` |
| Guardar el estado, Cargar el estado | nueve ranuras para cada cartucho (izquierda y derecha eligen). Los archivos son los de v32sim: `restore FILE` los lee también allí. Un estado contiene la tarjeta de memoria, así que al cargarlo vuelve también la tarjeta |
| Controles | qué mando es el teclado, qué control es cada mando, teclas y botones del control, el teclado y el ratón de v32io |
| Imagen y sonido | pantalla completa, tamaño, suavizado, volumen |
| Opciones | CPU y GPU sobre la imagen, idioma, BIOS (otra reinicia la consola, con el mismo cartucho), panel de depuración y depurador, números aleatorios fijos, la coma flotante de este equipo, V32TRACE |
| Guardar una imagen de la pantalla | 640 x 360, como la dibuja la consola |
| El IDE, en el navegador | lo abre ([docs/IDE.es.md](docs/IDE.es.md#en-tu-propio-equipo-v32emu---ide)); si después cierras la ventana, sigue en marcha |

Los ajustes se conservan, salvo los que hacen distinta una ejecución (números aleatorios, coma flotante, traza, dispositivos v32io, otra tarjeta): esos duran hasta que v32emu termina. Lo que diga la línea de órdenes manda y no se conserva.
`--features=-menu` deja fuera el menú, y entonces Esc sale.

## Tus archivos

Están en `~/.local/v32emu/` (en Windows, `%APPDATA%\v32tools\v32emu\`), o en `$V32EMU_HOME`:

| | |
|---|---|
| `~/.local/v32emu/bios/` | tus propias BIOS; el menú las muestra |
| `~/.local/v32emu/cards/GAME.memc` | la tarjeta de memoria de `GAME.v32`, creada vacía la primera vez, y escrita mientras se juega, al final de cada fotograma en el que el juego haya guardado |
| `~/.local/v32emu/states/GAME-N.state` | la ranura N |
| `~/.local/v32emu/screenshots/`, `.../traces/` | las imágenes y las grabaciones de V32TRACE |
| `~/.local/v32emu/projects/`, `.../ide/` | lo que crea el IDE (`--ide`): proyectos nuevos; sus opciones y puntos de interrupción, la lista de proyectos, el último cartucho ejecutado en la ventana |
| `~/.local/v32emu/settings` | la BIOS, los mandos físicos y todo lo demás que guarda el menú: líneas `name=value` que también se pueden escribir a mano; los comentarios (`#`) se conservan |

No se escribe nada en la carpeta desde la que se inicia v32emu. `/usr/local/Vircon32/v32tools/v32emu/settings` (`PREFIX`), si lo creas, tiene las mismas líneas para todos los usuarios del equipo; las propias de cada uno van primero. Un mando físico que SDL no conozca
se puede describir en `~/.local/v32emu/gamecontrollerdb.txt`, en el formato del proyecto SDL_GameControllerDB.

Si dos cartuchos con títulos distintos tienen el mismo nombre de archivo, el segundo recibe una tarjeta `GAME (TITLE).memc`, para que no lean cada uno la del otro. (El título es el de la definición de la ROM. Un programa cuyo título cambies
empieza, por tanto, con una tarjeta vacía; la anterior se puede elegir en el menú.) Las tarjetas de un v32emu anterior al 20261224, en `~/.local/share/v32tools/v32emu/`, se copian la próxima vez que se juega su cartucho. Un `.memc` que no sea una tarjeta se deja
como está, y el juego funciona sin ninguna.

## v32io: teclado, ratón, almacenamiento y serie
Para programas escritos con las bibliotecas del proyecto v32io. Los dispositivos son los de v32sim (`devices/`), las opciones tienen los
mismos nombres, y nada necesita un emulador parcheado ni un adaptador.

**Teclado y ratón.** `Ctrl+Alt+K` pone un `v32kbd` en el mando 3, y al pulsarlo de nuevo en el 4, el 1, el 2 y ninguno, por turnos; `Ctrl+Alt+M` pone un
`v32mouse` en el mando 4, después en el 1, el 2, el 3 y ninguno. O arranca con `--v32kbd` y `--v32mouse`. Sus puertos cuentan desde 0:
`--v32kbd` a secas es `--v32kbd=2`, el tercer mando. (La demo de teclado de un v32io anterior al 20261223 mira en el cuarto).

- Con un v32kbd todas las teclas van al programa, F2 y Esc incluidas. Las teclas propias de v32emu necesitan entonces Ctrl y Alt, las de la izquierda,
  mantenidas (`Ctrl+Alt+F2`, `` Ctrl+Alt+` ``, `Ctrl+Alt+P` ...), o una pausa. La distribución del teclado es la de tu sistema: `ñ`, `é` y las teclas muertas llegan como
  caracteres tecleados, con las mismas reglas que en el parche de DesktopEmulator.
- Con un v32mouse, haz clic en la imagen para empezar; Ctrl+Alt (o Esc en un navegador) devuelve el puntero.
- Los mandos físicos se quedan en los puertos que quedan libres.

**Almacenamiento y serie.** `--v32dev-host=N=SPEC` pone un dispositivo en el canal N del buzón de la tarjeta de memoria, en cualquier tarjeta cuyos últimos
64 KiB estén vacíos; nada de ello se escribe en el archivo de la tarjeta. `V32DEV_SERVER=1` con `V32DEV_CH0` a `V32DEV_CH3` también funciona,
como en DesktopEmulator.

| SPEC | lo que recibe el programa |
|---|---|
| `storage:FILE[,bytes][,ro][,sector=N][,create=SECTORS]` | un disco (`storage.h`): el archivo, 4 bytes por palabra, o con `bytes` uno |
| `serial:stdio` | un terminal (`serial.h`): aquel desde el que se arrancó v32emu. No en Windows |
| `serial:tcp=PORT` | lo mismo a través de un puerto TCP de este equipo (solo 127.0.0.1): `nc 127.0.0.1 PORT` |
| `serial:echo[,hup=N]` | su propia salida de vuelta |
| `serial:host` | un terminal bajo la imagen; solo en un navegador |

En un navegador, el botón **Dispositivos** tiene todo esto, y la página lo recuerda para cada cartucho. Los discos se guardan en el navegador
(IndexedDB) y se pueden guardar en un archivo. Allí no hay TCP.

## Panel de depuración

La tecla a la izquierda del `1` (`` ` ``) lo abre junto a la imagen. De `1` a `5` eligen la página; con un v32kbd, de `Ctrl+Alt+1` a `5`
(con el panel abierto son sus páginas, y no el tamaño de la ventana):

1. **CPU**: los registros (los que han cambiado, en amarillo) y el código desde IP, desensamblado
2. **Memoria**: PgUp y PgDn desplazan, Home va a la región siguiente (RAM, BIOS, cartucho, tarjeta de memoria)
3. **Puertos**: todos los IOPort, por nombre
4. **Carga**: carga de CPU y GPU con su historial, y para los ciclos, los píxeles de GPU, los dibujos, los canales de sonido y el tiempo que un fotograma le cuesta a este
   equipo: ahora, media, percentil 95 y máximo desde que arrancó el cartucho. También cuántos fotogramas se saltaron su WAIT o
   tuvieron dibujos omitidos, y en qué fotograma se dieron los picos. `R` pone las cifras a cero
5. **Dispositivos**: qué hay en cada puerto de mando: un mando, con quién lo maneja (el teclado, un mando físico) y sus botones pulsados
   iluminados, un v32kbd o un v32mouse, o nada

`P` pausa; después `N` ejecuta un fotograma e `I` una instrucción.

## Depurador
**F9** detiene el programa y abre el depurador de v32sim bajo la imagen (en un navegador: el botón **Depurador**, y un panel con
botones). Es el propio código de v32sim, así que sus órdenes, abreviaturas y respuestas son las mismas: `help`, `break`, `watch`, `step`, `next`,
`finish`, `until`, `list`, `backtrace`, `locals`, `print`, `x`, `display`, `set`, `asm`, `expect`, `stats`, `save`, `restore`, ... El manual de v32sim
las describe.

| tecla | |
|---|---|
| F9 | detener, o seguir (`continue`) |
| F10, Shift+F10, Ctrl+F10 | `next`, `step`, `finish` |
| Intro a solas | el último paso otra vez |
| arriba, abajo; PgUp, PgDn; Esc | órdenes anteriores; desplazar; borrar la línea |

- Mientras está detenido, lo que escribes es para el depurador; mientras se ejecuta, para el programa. `quit` cierra el depurador y el
  programa sigue.
- F2 reinicia el programa y conserva los puntos de interrupción, para poder atrapar algo que ocurre al mismísimo principio.
- Los nombres y las líneas vienen de los archivos que v32as, v32cc y v32lua escriben con `-g` (`NAME.vbin.debug`, `NAME.asm.debug`,
  `NAME.vbin.vars`...), que se buscan donde los busca v32sim: junto al cartucho y en `obj/`. En un navegador, ábrelos junto con los archivos
  fuente al abrir el cartucho. `set mode = src` avanza por líneas de código fuente.
- `load`, `save` y las demás órdenes con archivos usan la carpeta del emulador; en un navegador, una en memoria que desaparece con la página.
- Con el depurador abierto el programa se ejecuta en la CPU de v32sim, con los mismos resultados pero más despacio: aun así, mucho más deprisa que la consola.
- No está aquí: `kbd source`, ni las opciones de línea de órdenes de v32sim.

## Ejecuciones que se repiten
El generador aleatorio de la consola empieza en 1 cada vez. Los juegos difieren de una ejecución a otra porque lo inicializan a partir del reloj, o del
fotograma en el que se pulsa un botón. F6 o `--fixed-rng[=N]` les da la semilla N pidan lo que pidan; con la opción, o
tras un reinicio, el reloj empieza además en una fecha fija.

Los resultados en coma flotante y el dibujo con rotación son iguales en todos los equipos y navegadores. `--host-math` los deja en manos del equipo, como hace la
ConsoleLogic oficial: para comparar con una ConsoleLogic compilada en la misma máquina.

## V32TRACE
Para cartuchos generados por un traductor (SYStoV32): con `NAME.v32trace.meta` y `NAME.labels.txt` junto a `NAME.v32`, F7 empieza y
detiene una grabación y F8 pone un marcador, como en el parche grabador de DesktopEmulator. El grabador es el de v32sim (especificación 2.5), y escribe los
mismos `.trace.txt`, `.traps.txt` y `.blocks.txt`. Van a `traces/` entre tus archivos, con una copia llamada `NAME_latest`; con `--v32trace=PREFIX`
les pones tú el nombre. En un navegador, abre los tres archivos juntos (o pulsa Grabar traza y elige dos); al detener se descargan los resultados.

F7 graba a partir de ese momento. Para una grabación cuya línea `V32_INPUT=` se pueda reproducir, arranca con `--v32trace`, o pulsa F2 después de F7.

## Pruebas

`make test` sin más ejecuta `tests/smoke.sh`: un pequeño cartucho que está aquí, cuyas imágenes, sonido, RAM, tarjeta de memoria y carga deben ser iguales en todos los sistemas. Con más cosas a mano:
`make test ORACLE=DIR [V32SIM_BUILT=DIR] [BASELINE=DIR] [V32IO=DIR TC=DIR] [WEB=1]`. `ORACLE` lo genera `tools/oracle/build.sh` de v32sim, `BASELINE`
lo crea `tests/baseline.sh V32SIM_BINARY DIR` a partir de dos juegos.

- `tests/cpu.sh`: programas generados (códigos de operación con valores raros, errores de CPU, código en RAM) frente a v32sim y la ConsoleLogic oficial
- `tests/gpu.sh`: dibujo aleatorio, la imagen de cada fotograma frente a la de v32sim
- `tests/trace.sh`: archivos V32TRACE frente a los de v32sim, sobre pequeños cartuchos propios y, si se dan, traducidos
- `tests/v32io.sh`: los cartuchos de prueba del proyecto v32io con los dispositivos integrados de almacenamiento y serie, y sus vectores de teclado y ratón
- `tests/debug.sh`: las respuestas del depurador frente a las de v32sim; juegos que cambian entre las dos CPU mientras se ejecutan
- `tests/page.py`: la página web en Chromium: dispositivos, discos, terminal, depurador (necesita playwright)
- `tests/ide.js`: una carpeta de proyectos compilados por el compilador de proyectos del IDE y por las herramientas nativas: los mismos cartuchos
- `tests/ide_lua.js`: las pruebas y demos de v32lua, compiladas por el IDE y de forma nativa: el mismo ensamblador y el mismo `.vbin`
- `tests/ide_cs.js`: lo mismo para v32csharp
- `tests/ide_cxx.js`: las demos y pruebas de v32c++, y los ejemplos y pruebas de V32BASIC, del mismo modo
- `tests/ide_libs.js`: C junto a C++, objetos (`.v32o`) y bibliotecas (`.v32a`) de ambos compiladores, ejecutados en el emulador sin pantalla
- `tests/ide_asm_opt.js`: los ejemplos en ensamblador de v32ref con y sin v32opt, ejecutados
- `tests/ide_paths.js`: qué imagen o sonido convierte un archivo de compilación en qué `.vtex` o `.vsnd`, nombres iguales en varias carpetas, mapas de baldosas, v32opt
- `tests/tiles_page.py`: el editor de mapas de baldosas, v32opt con un punto de interrupción, y lo que puede decidir una página, en Chromium
- `tests/panes_page.py`: los bordes entre los paneles, en Chromium
- `tests/menu/menu.py`: el menú, las carpetas, las tarjetas y los estados del programa de escritorio, con teclas y clics reales bajo Xvfb
- `tests/cards_page.py`: dos pestañas de una misma carpeta conservan cada una las tarjetas de memoria de la otra
- `tests/ide_firefox.py`: el IDE en Firefox (necesita geckodriver)
- `make langcheck`: cada texto tiene su español y su francés, y también cada documento
- `tests/audio.js`, `tests/sounds.sh`: todos los tipos de archivo de sonido que lee el IDE, y canciones `.tone` frente a `v32tone`
- `tests/pixels_page.py`, `tests/tone_page.py`, `tests/wave_page.py`: los editores de texturas, música y sonido en Chromium
- `tests/start.sh`: el programa de escritorio arranca, con los controladores de SDL que no necesitan pantalla
- `tests/reader_page.py`, `tests/site_page.py`: los tutoriales en el IDE, todas sus páginas, y las teclas de vi; las páginas web de v32ref
- `tests/library.js`: todos los ejemplos de v32ref compilados por el compilador del IDE, y comparados con los cartuchos de las herramientas nativas
- `tests/ide_page.py`: el IDE en Chromium: escritura, errores, puntos de interrupción, proyectos, carpetas
- `tests/files_page.py`: la lista de archivos, los tipos que ofrece **+**, archivos MIDI
- `tests/bytes_page.py`: lo que hace una compilación, y su visor
- `tests/local_page.py`: `v32emu --ide`: quién puede usarlo, carpetas en el disco, cambios de otros programas, ejecución en la ventana (Chromium, Xvfb)
- `tests/store_apache.py`: proyectos en el servidor web ([docs/STORE.es.md](docs/STORE.es.md)), con Apache, suEXEC y Chromium; solo en un contenedor
- `tests/compare.sh`: dos juegos con entrada programada: capturas de pantalla, sonido, toda la RAM, tarjeta de memoria, carga por fotograma

### Probado (2026-12-24)
Todo lo anterior coincide exactamente en Linux x86-64 (gcc) y en WebAssembly bajo Node. La versión anterior (mismo código de consola, otra
disposición) también lo hacía en ARM64 (gcc, bajo qemu). El teclado, el ratón y el depurador de la ventana se probaron bajo Xvfb. Las páginas se ejecutaron en Chromium a 60 fps. El usuario ha jugado con `v32emu.html` con sonido.
El IDE se ejecutó en Chromium y en Firefox 162; según los usuarios, funciona en Windows, y en macOS con Safari y Chrome. El usuario ha compilado el programa de escritorio en macOS y ha jugado con un mando Bluetooth. El programa para Windows se compiló de forma cruzada con MinGW y se ejecutó bajo Wine: 25 cartuchos dieron las mismas imágenes, sonido, RAM y tarjetas de memoria que en Linux, y se probaron la ventana, el menú y el depurador. Aún no ejecutado: en Windows mismo, en OpenBSD, en teléfonos.

## Límites conocidos
- Los mensajes de los compiladores y del depurador (el de v32sim) están en inglés en todos los idiomas; también `CHANGES.md` y la ayuda de `v32page.py`.

Licencia BSD de 3 cláusulas. La biblioteca de la consola trae funciones matemáticas de Arm y de Sun (`v32sim/core/math/README.md`). StubBios, integrada en las
páginas, lleva la textura y el sonido de la StandardBios de Vircon32 (Copyright 2021-2024 Carra, BSD de 3 cláusulas). `embed.js` empieza con estos avisos.
El IDE tiene decodificadores de sonido de David Reid (dr_libs) y Sean Barrett (stb_vorbis), de dominio público. El `media.js` opcional es MEDIAtoVIRCON con partes de FFmpeg, LGPL 2.1 o posterior:
quien lo redistribuya redistribuye también dónde está su código fuente (ffmpeg.org, 7.1.1, compilado por `tools/ffmpeg-web.sh`).
