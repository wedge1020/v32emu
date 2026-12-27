[English](01-introduction.md) | **Español** | [Français](01-introduction.fr.md)

# 1. Introducción

v32emu es un emulador alternativo, de la comunidad, para la consola de fantasía [Vircon32](http://www.vircon32.com/). Ejecuta cartuchos en una
ventana de un ordenador de escritorio, en una página web y sin pantalla alguna para las pruebas. Este capítulo dice de qué está hecho el programa,
qué directorio contiene qué, cómo se relaciona con los demás proyectos y qué capítulos leer para lo que quieras hacer.

La consola en sí (CPU, registros, IOPorts, juego de instrucciones) no se enseña aquí. Para eso, consulta
[v32ref](https://github.com/wedge1020/v32ref).

## Contenido

- [Una consola, tres frontales](#una-consola-tres-frontales)
  - [El núcleo de la consola](#el-núcleo-de-la-consola)
  - [La ventana](#la-ventana)
  - [La página web](#la-página-web)
  - [El programa sin interfaz](#el-programa-sin-interfaz)
- [De dónde sale el código](#de-dónde-sale-el-código)
- [Un mapa del repositorio](#un-mapa-del-repositorio)
- [Cómo se relaciona con otros proyectos](#cómo-se-relaciona-con-otros-proyectos)
- [Glosario](#glosario)
  - [La consola y el emulador](#la-consola-y-el-emulador)
  - [Dispositivos y grabaciones](#dispositivos-y-grabaciones)
  - [Pruebas](#pruebas)
  - [El lado web](#el-lado-web)
- [Qué capítulos leer](#qué-capítulos-leer)
- [Pruébalo](#pruébalo)

## Una consola, tres frontales

### El núcleo de la consola

La máquina emulada es una biblioteca en C, **v32core**. Vive en el directorio `core/` de
[v32sim](https://github.com/wedge1020/v32sim), no en este repositorio. Su interfaz, `core/v32core.h`, es pequeña:

```c
int  v32_load_bios(const char *name, const void *data, size_t size);
int  v32_load_cart(const char *name, const void *data, size_t size);     // data NULL: no cartridge
```

```c
int  v32_run_frame(void);
```

```c
const uint32_t *v32_framebuffer(void);                  // 640 x 360 words, 0xFFBBGGRR (bytes R, G, B, 255)
const int16_t *v32_sound(void);                         // the last frame's V32_SAMPLES pairs
```

Un programa que la usa carga una BIOS y un cartucho desde memoria, enciende la consola y después llama a `v32_run_frame()`
una vez por cada fotograma. Tras cada llamada puede recoger la imagen (640 x 360 píxeles) y el sonido (735 muestras estéreo, que a
60 fotogramas por segundo son 44100 Hz). La cabecera enuncia la regla que hace posible lo demás: nada en la biblioteca se bloquea,
duerme ni abre una ventana. El tiempo, la entrada y la salida son cosa de quien llama.

Así pues, todo frontal es una variación de un mismo bucle:

```mermaid
flowchart LR
    on[cargar BIOS y cartucho<br>v32_power_on] --> in[pasar la entrada<br>v32_button]
    in --> run[v32_run_frame]
    run --> out[v32_framebuffer, v32_sound,<br>v32_get_stats]
    out --> more{¿otro fotograma?}
    more -->|sí, cuando toque| in
    more -->|no| off[v32_power_off]
```

Lo que cambia es quién decide cuándo toca el fotograma siguiente. En la ventana es un calendario de 60 Hz que lleva `host/main.c`; en la
página web, el mismo código, llamado por el navegador en cada refresco de pantalla; en el programa sin interfaz, nadie: el fotograma siguiente empieza
cuando termina el anterior. La consola no puede distinguirlos, porque su reloj y su contador de fotogramas avanzan por fotograma, no
por segundo de tu tiempo.

La biblioteca permite además que un frontal mire dentro sin perturbar nada: de `v32_get_regs`, `v32_peek`, `v32_port` y
`v32_disassemble` está hecho el panel de depuración de la ventana.

Esa regla importa para la versión web. Una página web no puede ejecutar un bucle `for (;;)` que duerma entre fotogramas: debe devolver
el control al navegador después de cada trozo de trabajo ([capítulo 5](05-the-browser-as-a-platform.es.md)). Un núcleo que hace un fotograma por
llamada encaja en eso sin cambios.

Del mismo sitio salen otras dos bibliotecas:

- **los dispositivos** (`devices/` en v32sim): el teclado y el ratón de v32io, y los canales de almacenamiento y serie de v32dev;
- **el depurador** (la mayor parte de `src/` en v32sim): las órdenes que escribes en el indicador `v32sim>`.

### La ventana

`build/native/v32emu` es el programa de escritorio. Usa [SDL3](https://www.libsdl.org/), una biblioteca en C que da una sola interfaz a
ventanas, sonido, teclado y mandos en Linux, macOS, Windows y los BSD. Su código fuente es `host/main.c`, más
`host/panel.c` (el panel de depuración), `host/console.c` (la zona de texto del depurador), `host/devices.c`, `host/trace.c`, `host/menu.c`
(el menú que abre Esc) y `host/files.c` (tu carpeta, las tarjetas de memoria, los ajustes).
El [capítulo 3](03-using-the-desktop-program.es.md) trata de cómo usarlo.

### La página web

Los mismos archivos `host/*.c`, compilados por Emscripten (un compilador de C cuyo destino es el navegador), se convierten en el emulador de una página
web. SDL3 tiene un *back end* para navegador, así que la mayor parte del programa no sabe dónde está. Las partes que un navegador hace de otra manera
(archivos, botones, menús) están escritas en JavaScript en `web/`. El **IDE** de `ide/` es otra página más: un editor, los
compiladores y el ensamblador de las v32tools compilados para el navegador, editores de texturas, mapas de baldosas y sonidos, y este emulador.
Los capítulos 5 a 15, 20 y 21 lo cubren todo.

### El programa sin interfaz

`build/native/v32emu-headless` (`host/headless.c`) no tiene ventana y no enlaza con SDL. Ejecuta un cartucho tan deprisa como permite el
ordenador, toma la entrada de un script y escribe en archivos capturas de pantalla, sonido, volcados de memoria y cifras de carga por fotograma.
Es lo que ejecuta la batería de pruebas, y lo que ejecutaría un corrector automático. El [capítulo 4](04-headless-and-tests.es.md) trata de él.

## De dónde sale el código

```mermaid
flowchart TB
    subgraph v32sim [árbol de código fuente de v32sim]
        core[core/<br>la consola: v32core]
        dev[devices/<br>v32io, v32dev]
        dbg[src/<br>depurador, grabador, capturas]
    end
    subgraph v32emu [v32emu]
        hostapp[host/main.c, panel.c, console.c,<br>devices.c, trace.c, lang.c,<br>menu.c, files.c]
        headless[host/headless.c]
        web[web/<br>controles de la página]
        ide[ide/<br>editor y compilador de proyectos]
    end
    sdl[SDL3]
    tools[v32cc, v32as, v32lua, v32csharp,<br>v32c++, V32BASIC, v32opt]

    core --> hostapp
    dev --> hostapp
    dbg --> hostapp
    sdl --> hostapp
    core --> headless
    dev --> headless
    dbg --> headless
    hostapp -->|compilador de C| native([v32emu])
    headless -->|compilador de C| hl([v32emu-headless])
    hostapp -->|Emscripten| embed([embed.js])
    web --> embed
    tools -->|Emscripten| idejs([ide.js])
    ide --> idejs
    embed --> idejs
```

v32emu no guarda ninguna copia del código de v32sim. Al compilar, el Makefile pide al propio Makefile de v32sim que produzca las tres bibliotecas,
a partir de un árbol de código fuente de v32sim que tú aportas ([capítulo 2](02-building.es.md)). Una corrección de la consola en v32sim llega a v32emu en la
siguiente compilación.

La lógica de la consola se comporta, por tanto, como en v32sim. v32core tiene su propio bucle de CPU (`core/cpu.c`), que no es
el interactivo de v32sim: cuando abres el depurador dentro de v32emu, el programa pasa a la CPU del depurador, y vuelve
cuando lo cierras. La prueba `tests/debug.sh` ejecuta juegos que cambian de una a otra en plena ejecución y compara los resultados.

## Un mapa del repositorio

| directorio o archivo | qué contiene |
|---|---|
| `host/` | el código C de este proyecto: `main.c` (ventana, sonido, entrada), `headless.c`, `panel.c`, `console.c`, `devices.c`, `trace.c`, `menu.c`, `files.c`, `lang.c` (los textos del programa en español y francés), `version.h` |
| `web/` | lo que añade una página web: `page.js` y `page.css` (controles, archivos, terminal, panel del depurador), `embed.sh` (lo mete todo en un solo `embed.js`), `index.html`, `node.js` (para la compilación sin interfaz bajo Node) |
| `ide/` | el IDE: su página (`ide.js`), el compilador de proyectos (`build.js`), el worker que ejecuta los compiladores (`worker.js`), el paquete del editor (`editor.js`), los editores de texturas, mapas de baldosas, música y sonido, el lector de mapas de Tiled (`tmx.js`), las plantillas de proyecto y `audio/` (decodificadores de sonido en C) |
| `lang/` | las tablas de traducción de las dos páginas, y las pocas líneas de JavaScript que las usan |
| `tools/` | scripts que usa la compilación (`ide.py`, `lang.py`, `luawords.py`, ...), que usas tú (`v32page.py`, `sdl3-web.sh`, `ffmpeg-web.sh`) y que hacen comprobaciones (`checklinks.py`, `checki18n.py`) |
| `tests/` | los scripts de prueba ([capítulo 4](04-headless-and-tests.es.md)) |
| `docs/` | [WEB.md](../docs/WEB.es.md) (poner el emulador en páginas web), [IDE.md](../docs/IDE.es.md) y [BUILD.md](../docs/BUILD.es.md) (todos los componentes y bibliotecas) |
| `tutorial/` | esta serie |
| `v32sim/` | si lo añades: el código fuente de v32sim, como submódulo de git. No forma parte del repositorio en sí |
| `build/` | lo genera `make`; `make clean` lo elimina. `build/native`, `build/web`, `build/ide` |
| `Makefile` | todos los objetivos de compilación y prueba |
| [README.md](../README.es.md) | la referencia breve |

## Cómo se relaciona con otros proyectos

| proyecto | relación |
|---|---|
| [v32sim](https://github.com/wedge1020/v32sim) | un simulador y depurador en modo texto. v32emu se compila a partir de su `core/`, su `devices/` y el código de su depurador. v32sim tiene su propia documentación y [serie de tutoriales](https://github.com/wedge1020/v32ref) |
| el emulador oficial de Vircon32 (DesktopEmulator) | el emulador del propio Vircon32. Su código de consola, *ConsoleLogic*, es una de las referencias contra las que se prueba v32emu. v32emu es una alternativa al programa, con los mismos archivos de cartucho, BIOS y tarjeta de memoria |
| v32tools: [v32as](https://github.com/wedge1020/v32as), [v32cc](https://github.com/wedge1020/v32cc), [v32lua](https://github.com/wedge1020/v32lua) y otros | ensamblador y compiladores de la comunidad. Ellos crean los cartuchos; v32emu los ejecuta. El IDE los contiene, compilados para el navegador |
| el proyecto v32io | dispositivos de teclado, ratón, almacenamiento y serie para programas de Vircon32, y las bibliotecas para usarlos. v32emu lleva los dispositivos integrados |
| las herramientas oficiales de desarrollo de Vircon32 | `compile`, `assemble`, `packrom` y las demás. Sus cartuchos se ejecutan en v32emu |

## Glosario

### La consola y el emulador

| término | significado |
|---|---|
| BIOS | la ROM que se ejecuta al encender y después arranca el cartucho. Un archivo como `StandardBios.v32` |
| StubBios | una BIOS mínima que viene con v32sim. Sin logotipo, así que el cartucho empieza de inmediato. Integrada en las páginas web |
| cartucho | un archivo `.v32`: programa, texturas y sonidos |
| tarjeta de memoria | un archivo `.memc`, de 256 K palabras, donde un programa guarda |
| fotograma | 1/60 de segundo de tiempo emulado: como mucho 250000 instrucciones, terminado antes por `WAIT` |
| fotograma de encendido, fotograma de cartucho | fotogramas contados desde el encendido, o desde el primero en el que se ejecuta el cartucho. Con StandardBios los dos difieren en lo que dura su logotipo, unos pocos segundos |
| IOPort | un registro de la GPU, la SPU, los mandos y demás, que se lee y se escribe con `IN` y `OUT` |
| núcleo | v32core, la consola como biblioteca |
| frontal, anfitrión | el programa que rodea al núcleo: ventana, página o sin interfaz. En el código fuente, `host/` |
| archivos de depuración | `NAME.vbin.debug`, `NAME.asm.debug`, `NAME.vbin.vars` y similares, que escriben las herramientas con `-g`; dan al depurador nombres y líneas de código fuente |
| SDL | Simple DirectMedia Layer, la biblioteca de portabilidad para ventana, sonido y entrada |
| submódulo de git | un directorio de un repositorio que registra qué commit de otro repositorio va ahí |

### Dispositivos y grabaciones

| término | significado |
|---|---|
| v32io | el proyecto que define dispositivos adicionales para programas de Vircon32 |
| v32kbd, v32mouse | un teclado y un ratón que se conectan a puertos de mando y comunican a través de los botones del mando |
| v32dev | dispositivos de almacenamiento y serie tras un buzón en los últimos 64 KiB de la tarjeta de memoria |
| V32TRACE | una grabación de lo que ejecutó un cartucho traducido (por ejemplo, por SYStoV32), que el traductor usa para mejorar su salida |

### Pruebas

| término | significado |
|---|---|
| sin interfaz (*headless*) | sin ventana |
| oráculo | un programa cuyas respuestas se dan por correctas. Aquí: la ConsoleLogic oficial compilada como herramientas de línea de órdenes, y v32sim |
| línea base (*baseline*) | resultados guardados de una ejecución (imágenes, sonido, memoria) con los que se comparan las ejecuciones posteriores |

### El lado web

Los capítulos 5 y 6 explican esto como es debido. Las comparaciones de abajo son un primer asidero y dejan de ser ciertas enseguida.

| término | lo más parecido en Unix y C | dónde acaba la comparación |
|---|---|---|
| WebAssembly (wasm) | un formato objeto portable para una CPU virtual, que el navegador carga y ejecuta | no tiene llamadas al sistema; solo puede llamar a lo que le entregue el JavaScript de la página |
| Emscripten (`emcc`) | un compilador cruzado con su propia biblioteca de C | el «sistema operativo» al que apunta es código JavaScript que él mismo genera |
| Node (Node.js) | un intérprete de JavaScript para la línea de órdenes, como `python3` lo es de Python | el mismo lenguaje que en una página, sin la página |
| IndexedDB | una pequeña base de datos por sitio en el disco del visitante | es privada de un sitio web en un navegador, y no es un directorio al que puedas hacer `ls` |

## Qué capítulos leer

| objetivo | lee |
|---|---|
| **usarlo**: jugar o depurar cartuchos en tu propio ordenador | 1, [2](02-building.es.md), [3](03-using-the-desktop-program.es.md); [15](15-the-debugger.es.md) para el depurador |
| **probar y calificar**: ejecutar cartuchos desde scripts | 2, [4](04-headless-and-tests.es.md) |
| **alojarlo para una clase**: páginas web y el IDE en un servidor | 2, [5](05-the-browser-as-a-platform.es.md), [6](06-emscripten.es.md), [7](07-building-for-the-web.es.md), [8](08-deploying.es.md), [10](10-the-ide.es.md), [19](19-maintenance.es.md), [21](21-configuring-the-ide.es.md) |
| **hacer mapas** para un juego | [10](10-the-ide.es.md), [20](20-tile-maps.es.md) |
| **modificarlo** | todo lo anterior que proceda, y después [9](09-inside-the-page.es.md), [11](11-inside-the-ide.es.md), [12](12-editor-and-projects.es.md), [13](13-textures.es.md), [14](14-sound.es.md), [20](20-tile-maps.es.md), [21](21-configuring-the-ide.es.md) |
| **añadir un lenguaje** al IDE | 10, 11, y después [16](16-adding-a-language.es.md) |
| escribir código máquina a mano | [17](17-machine-code.es.md) |
| traducirlo | [18](18-translating.es.md) |

## Pruébalo

Solo hacen falta una copia del repositorio y otra de v32sim.

1. Abre `core/v32core.h` en el árbol de v32sim y busca la función que un frontal llama una vez por fotograma. Deberías encontrar
   `v32_run_frame` y cuatro resultados posibles, entre ellos `V32_HALTED`.
2. En v32emu, ejecuta `grep -n "v32_run_frame" host/*.c`. Aparecen tanto `main.c` como `headless.c`: dos frontales, un núcleo.
3. Ejecuta `grep -n '#include <SDL3' host/*.c host/*.h`. `headless.c` no está entre los resultados, y por eso se puede compilar en una
   máquina sin SDL.
4. Ejecuta `wc -l host/*.c web/*.js ide/*.js` y compara con `wc -l` sobre `core/*.c` en v32sim: verás qué parte del total es
   consola y qué parte es frontal.

Anterior: ninguno · Arriba: [Índice](README.es.md) · Siguiente: [Compilar el programa de escritorio](02-building.es.md)
