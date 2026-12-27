[English](04-headless-and-tests.md) | **Español** | [Français](04-headless-and-tests.fr.md)

# 4. El programa sin interfaz y las pruebas

`v32emu-headless` ejecuta un cartucho sin ventana, tan deprisa como puede el ordenador, con entrada programada, y anota lo que
ha pasado. Este capítulo cubre sus opciones y formatos de archivo, construye a su alrededor un pequeño corrector automático y después repasa
los scripts de prueba del propio proyecto.

Las salidas que se muestran son de Linux x86-64. Las órdenes suponen la disposición del [capítulo 2](02-building.es.md), con `v32emu`, `v32sim`,
`v32cc` y `v32as` uno al lado del otro.

## Contenido

- [Una primera ejecución](#una-primera-ejecución)
- [Opciones](#opciones)
  - [Estados de salida](#estados-de-salida)
- [Entrada programada](#entrada-programada)
  - [Mandos](#mandos)
  - [Teclado y ratón](#teclado-y-ratón)
- [Qué se puede sacar de una ejecución](#qué-se-puede-sacar-de-una-ejecución)
  - [Capturas de pantalla](#capturas-de-pantalla)
  - [Sonido](#sonido)
  - [Cifras de memoria y de fotogramas](#cifras-de-memoria-y-de-fotogramas)
  - [El depurador desde un archivo](#el-depurador-desde-un-archivo)
  - [Comparar estados](#comparar-estados)
- [Un corrector automático](#un-corrector-automático)
  - [La tarea](#la-tarea)
  - [Crear un cartucho sin packrom](#crear-un-cartucho-sin-packrom)
  - [El script](#el-script)
  - [En integración continua](#en-integración-continua)
- [Los scripts de prueba](#los-scripts-de-prueba)
  - [Oráculos y líneas base](#oráculos-y-líneas-base)
  - [make test](#make-test)
  - [Las pruebas de la consola](#las-pruebas-de-la-consola)
  - [Las pruebas del IDE y de las páginas](#las-pruebas-del-ide-y-de-las-páginas)
- [Pruébalo](#pruébalo)

## Una primera ejecución

```sh
build/native/v32emu-headless -B ../v32sim/bios/StubBios.v32 --max-frames=600 --time game.v32
```

```text
time: frames=61 seconds=0.009 load=0.001
```

La línea de `--time`, por la salida de errores, da los fotogramas emulados, los segundos que tardaron y los segundos dedicados a encender.
Este cartucho terminó con `HLT` tras 61 fotogramas, aproximadamente un segundo de tiempo de consola.

El programa no tiene BIOS por defecto: `-B` es obligatoria, y `V32BIOS` no se lee. Sin `--max-frames` se ejecuta hasta que el
cartucho ejecuta `HLT`, cosa que la mayoría de los juegos nunca hacen.

## Opciones

| opción | significado |
|---|---|
| `-B FILE` | la BIOS (obligatoria) |
| `-M FILE` | tarjeta de memoria; debe existir; **se escribe en ella** a medida que el programa guarda |
| `--max-frames=N` | parar tras `N` fotogramas contados desde el encendido |
| `--input=SCRIPT`, `--input2=SCRIPT` | mando 1 y mando 2 por script |
| `--input-port=N` | dar `--input` al puerto `N` (0 a 3) en lugar del primero |
| `--v32io=FILE` | teclado y ratón por script |
| `--screenshot-at=FRAMES`, `--screenshot-file=PATTERN` | imágenes PNG de fotogramas de cartucho elegidos |
| `--audio=FILE.wav` | todo el sonido |
| `--dump=FILE` | toda la RAM al final |
| `--frame-stats=FILE.csv` | cifras de carga, una línea por fotograma |
| `--time` | la línea de tiempos de arriba |
| `--exit-status` | hacer que el estado de salida diga cómo terminó la ejecución |
| `--fixed-clock[=YEAR,DAY,SECONDS]` | el reloj empieza ahí (por defecto `2026,0,0`) en lugar de ahora |
| `--seed=N` | semilla inicial del generador aleatorio |
| `--fixed-rng[=N]` | semilla `N` sea cual sea la que fije el programa |
| `--host-math` | resultados en coma flotante como los da este ordenador |
| `--turbo` | hasta 500000 ciclos por fotograma, el doble que la consola |
| `--version` | mostrar la versión y terminar |
| `--paint` | terminar la imagen de cada fotograma, como haría una ventana |
| `--debug=COMMANDS`, `--debug-from=N` | ejecutar el depurador de v32sim con órdenes de un archivo, desde el encendido o tras `N` fotogramas |
| `--v32kbd[=PORT]`, `--v32mouse[=PORT]`, `--v32dev-host=N=SPEC` | los dispositivos, como en el programa de ventana |
| `--frame-us=N` | dormir `N` microsegundos tras cada fotograma, para dar tiempo a responder a un programa al otro extremo de una línea serie |
| `--v32trace=PREFIX`, `--v32trace-meta=`, `--v32trace-labels=`, `--v32trace-norestart`, `--v32trace-continue` | el grabador |
| `--reload=N` | ejecutar primero `N` fotogramas, después encender de nuevo y hacer la ejecución de verdad: muestra estado que sobrevive a un reinicio cuando no debería |
| `--late-cart=N`, `--late-cart=@FRAME` | el cartucho «llega» después de que la BIOS lo haya pedido `N` veces, o en ese fotograma: prueba lo que hace una página web mientras se carga un cartucho |

Los nombres y significados de la mayoría de las opciones son los de v32sim, y el código que hay detrás de la entrada programada, las capturas, el sonido y el grabador
es también el de v32sim.

### Estados de salida

| estado | cuándo |
|---|---|
| 0 | la ejecución terminó (sin `--exit-status`, terminara como terminara) |
| 1 | una opción o un script erróneos, una BIOS o un cartucho no válidos, una tarjeta de memoria que no se puede abrir |
| 11 | un archivo que no se puede leer |
| con `--exit-status`: 0 | el programa ejecutó `HLT` |
| con `--exit-status`: 2 | seguía en ejecución al llegar al límite de fotogramas |
| con `--exit-status`: 3 | se produjo un error de hardware: una división por cero, una dirección errónea y similares |

> [!NOTE]
> Ante un error de hardware la consola no se detiene: la CPU sigue en el manejador de errores de la BIOS, y tanto StubBios como StandardBios terminan ese manejador
> con `HLT`. v32emu-headless advierte el salto al final del fotograma, así que el estado es 3 y no 0. Un `HLT` por sí solo dice que un programa terminó, no que hiciera su trabajo: un corrector también tiene que comprobar
> que el programa *alcanzó su objetivo*. El corrector de más abajo lo hace.

## Entrada programada

### Mandos

Un script es una lista de tramos, separados por comas:

```text
A@5,A@10,A@20-25,UP+B@50-60
```

`BUTTON@FRAME` mantiene un botón durante un fotograma, `BUTTON@FIRST-LAST` hasta el último fotograma inclusive, `+` pulsa varios. Los
nombres son `LEFT RIGHT UP DOWN START A B X Y L R` (`SELECT` significa X). Los fotogramas son **fotogramas de cartucho**: el fotograma 0 es el primero
que ejecuta el cartucho, así que el mismo script sirve con StubBios y con StandardBios y su logotipo.

`--input=@FILE` lee el script de la línea `V32_INPUT=` del archivo, o de su primera línea. Sin `--input`, se usa la variable
de entorno `V32_INPUT` si está definida (y `V32_INPUT2` para el segundo mando), con una nota por la salida de errores. Un corrector
debería eliminar ambas.

### Teclado y ratón

`--v32io=FILE` es un archivo de texto, una acción por línea, y necesita `--v32kbd` o `--v32mouse`:

```text
frame 30
kbd type Hello\n
kbd key ctrl+c
mouse move 10 -4
mouse click left
mouse wait 5
frame 200
kbd key f1 down
```

`frame N` hace que las líneas que le siguen esperen a ese fotograma. Los números de fotograma cuentan aquí todos los fotogramas ejecutados, BIOS incluida, a diferencia
de los scripts de mando. Las líneas que empiezan por `#` se ignoran. Una línea que no se pueda cumplir termina el programa con estado 1.

## Qué se puede sacar de una ejecución

### Capturas de pantalla

```sh
build/native/v32emu-headless -B ../v32sim/bios/StubBios.v32 --input='A@5,A@10,A@20-25' \
    --screenshot-at=30 --screenshot-file=shot-%d.png game.v32
```

```text
[screenshot] frame 30: wrote shot-30.png
```

`FRAMES` es una lista de fotogramas de cartucho: `30`, `10-20`, `0-600/60` (uno de cada 60), combinados con comas. En el patrón, `%d`
o `%05d` es el número de fotograma. La ejecución continúa al menos hasta que se ha tomado la última imagen, incluso más allá de `--max-frames`.
Si el cartucho nunca llegó a ese fotograma, un aviso lo dice y no hay archivo.

Como la imagen de la consola se calcula igual en todas partes, comparar con una imagen guardada puede ser un `cmp`:
sin tolerancia y sin biblioteca de imágenes. Esto vale para archivos escritos por el mismo código.

### Sonido

`--audio=out.wav` escribe lo que reprodujo la consola: estéreo de 16 bits a 44100 Hz, 735 pares de muestras por cada fotograma de la ejecución. Dos
ejecuciones con las mismas entradas dan archivos idénticos.

### Cifras de memoria y de fotogramas

`--dump=ram.bin` escribe las 4194304 palabras de RAM cuando termina la ejecución, en *little-endian*, 16 MiB. La palabra de la dirección `A` empieza en el
byte `4 * A`:

```sh
od -A d -t x4 -j $((0x200000 * 4)) -N 8 ram.bin
```

```text
8388608 00000003 0000600d
8388616
```

`--frame-stats=f.csv`:

```text
frame,cycles,cpu_pct,gpu_pixels,gpu_pct,end,draws
1,4587,1.83,115200,5.56,w,0
2,982,0.39,117400,5.66,w,11
3,666,0.27,117400,5.66,w,11
```

`end` es `w` si el programa llegó a `WAIT` y `b` si el fotograma se quedó sin ciclos. Un fotograma que termina con `HLT` no tiene
línea. Estos son los números en bruto que hay detrás de la página 4 del panel ([capítulo 3](03-using-the-desktop-program.es.md#4-carga)).

### El depurador desde un archivo

```sh
printf 'break 0x20000000\ncontinue\nprint IP\nstep\nquit\n' > cmds.txt
build/native/v32emu-headless -B ../v32sim/bios/StubBios.v32 --debug=cmds.txt game.v32
```

```text
[10000004] 62 00 02 05 OUT   GPU_SelectedTexture, 0xFFFFFFFF 
[10000005] FF FF FF FF 
v32sim> break 0x20000000
...
v32sim> continue
[breakpoint] triggered on 0x20000000
[20000000] 0E 00 00 00 CALL  0x20000205       
[20000001] 20 00 02 05 
v32sim> print IP
IP: 0x20000000
...
```

Cada vez que el programa se detiene, se lee la siguiente línea del archivo, se muestra tras `v32sim>` y se ejecuta. Al final del archivo
se supone `quit`, que cierra el depurador; el programa sigue ejecutándose. Con archivos de depuración junto al cartucho, funcionan `break
main.c:12`, `locals` y lo demás ([capítulo 15](15-the-debugger.es.md)). Así es como se afirma algo sobre una variable
en lugar de sobre una dirección.

### Comparar estados

No hay una herramienta especial para ello: una ejecución es un conjunto de archivos, y las ejecuciones son repetibles. Usa `--fixed-clock` y `--seed=1`,
y después `cmp` sobre los volcados de RAM, las capturas, los archivos WAV y la tarjeta, o `diff` sobre el CSV. Cuando dos volcados difieren, `cmp -l a b |
head` da posiciones en bytes; divide por 4 para obtener la dirección de palabra. `tests/compare.sh` y `tests/tool.py` hacen esto para la batería
de pruebas e informan de la primera palabra, píxel, muestra y fotograma que difieren.

## Un corrector automático

### La tarea

El programa debe contar cuántas veces se *pulsa* el botón A (no cuántos fotogramas se mantiene) durante 60 fotogramas, mostrar la
cuenta y dejarla en la dirección de RAM `0x200000`, seguida del valor `0x600D` como señal de que llegó al final. Una solución
correcta:

```c
#include "video.h"
#include "input.h"
#include "string.h"
#include "time.h"

#define RESULT 0x200000            // donde mira el corrector

void main()
{
    int* result = (int*)RESULT;
    int[10] line;
    int presses = 0;
    int frame;

    select_gamepad(0);
    for (frame = 0; frame < 60; frame++)
    {
        if (gamepad_button_a() == 1)        // 1: pulsado en este mismo fotograma
            presses++;
        clear_screen(color_black);
        itoa(presses, line, 10);
        print_at(10, 10, "A presses:");
        print_at(130, 10, line);
        end_frame();
    }
    result[0] = presses;
    result[1] = 0x600D;                     // "llegó al final"
}
```

El diseño de la tarea hace la mayor parte del trabajo de corrección: la respuesta va a una **dirección conocida** (el centro de la RAM, lejos
de las variables globales del principio y de la pila del final), el programa **termina** y lo último que se escribe es un **marcador**.

### Crear un cartucho sin packrom

`v32cc` escribe ensamblador y `v32as` un `.vbin`; un cartucho `.v32` es ese binario tras una cabecera. La forma oficial es `packrom`
con una definición XML. Para programas sin texturas ni sonidos propios, lo hace una utilidad de las pruebas de v32sim:

```sh
v32cc game.c -o game.asm
v32as game.asm -o game.vbin
python3 -I ../v32sim/tests/mkcart.py game.vbin game.v32
```

Para proyectos con imágenes o sonidos, usa `packrom`.

### El script

```sh
#!/bin/sh
# grade.sh SUBMISSION.c: compilar, ejecutar con pulsaciones programadas, leer dos palabras de RAM.
src=$1
H=${HEADLESS:-../v32emu/build/native/v32emu-headless}
BIOS=${BIOS:-../v32sim/bios/StubBios.v32}
MKCART=${MKCART:-../v32sim/tests/mkcart.py}
W=$(mktemp -d) || exit 2
trap 'rm -rf "$W"' EXIT
unset V32DEV_SERVER V32_INPUT V32_INPUT2

fail() { echo "FAIL $src: $*"; exit 1; }

v32cc "$src" -o "$W/game.asm" 2>"$W/build.log" &&
v32as "$W/game.asm" -o "$W/game.vbin" 2>>"$W/build.log" &&
python3 -I "$MKCART" "$W/game.vbin" "$W/game.v32" ||
    { head -5 "$W/build.log"; fail "does not build"; }

timeout 20 "$H" -B "$BIOS" --fixed-clock --seed=1 --max-frames=600 \
    --input='A@5,A@10,A@20-25' --dump="$W/ram.bin" --exit-status \
    "$W/game.v32" >"$W/run.log" 2>&1
case $? in
    0)   ;;
    2)   fail "still running after 600 frames" ;;
    124) fail "killed after 20 seconds" ;;
    *)   cat "$W/run.log"; fail "the emulator could not run it" ;;
esac

# el volcado de RAM son 4194304 palabras little-endian; la palabra 0x200000 es el byte 8388608
set -- $(od -A n -t d4 -j 8388608 -N 8 "$W/ram.bin")
[ "$2" = 24589 ] || fail "did not reach the end (crashed?)"
[ "$1" = 3 ] || fail "counted $1 presses, expected 3"
echo "PASS $src"
```

El script de entrada pulsa A durante un fotograma dos veces y después lo mantiene durante seis: tres pulsaciones. Cinco entregas, una correcta
y cuatro con fallos típicos (comprobar `> 0`, que cuenta los fotogramas mantenidos; una división por cero; un bucle que no termina; un error
de sintaxis), dan:

```text
PASS good.c
FAIL held.c: counted 8 presses, expected 3
FAIL crash.c: did not reach the end (crashed?)
FAIL forever.c: still running after 600 frames
broken.c:1:15: error: 'oops' undeclared
broken.c:1:20: fatal error: expected ';'
v32cc: error: compilation terminated
FAIL broken.c: does not build
```

El script sale con 0 si se aprueba y con 1 en otro caso. Notas sobre su seguridad:

- El programa entregado se ejecuta dentro de la consola emulada y no tiene forma de llegar a tus archivos **salvo que conectes un dispositivo v32dev**.
  No pases `--v32dev-host` en un corrector, y elimina `V32DEV_SERVER`.
- El *compilador* se ejecuta en tu máquina sobre la entrada de un estudiante, como cualquier compilador. Corrige en una cuenta que no tenga nada que perder.
- `--max-frames` acota el tiempo de consola y `timeout` acota el tiempo real; conserva ambos.
- Da a cada ejecución su propio directorio y, si la tarea guarda datos, una tarjeta en blanco nueva ([capítulo
  3](03-using-the-desktop-program.es.md#tarjetas-de-memoria)) pasada con `-M`.

### En integración continua

Un trabajo de integración continua necesita `v32emu-headless` (compilado con `make headless`, sin SDL y sin pantalla), una BIOS, `v32cc` y `v32as`. Su paso es el
bucle sobre tus pruebas, que falla si alguna falla:

```sh
status=0
for f in submissions/*.c; do ./grade.sh "$f" || status=1; done
exit $status
```

Para probar los gráficos de un juego, toma capturas en fotogramas elegidos, míralas una vez a ojo, guárdalas en el repositorio y a partir de entonces compara con ellas
mediante `cmp`. No se muestran los archivos de configuración de servicios concretos de integración continua, porque no se ejecutó ninguno.

## Los scripts de prueba

### Oráculos y líneas base

Un **oráculo** es un programa cuya respuesta se da por correcta, de modo que una prueba no necesita valores esperados escritos a mano:
se ejecutan ambos y se compara. La batería tiene dos oráculos. Uno es la lógica oficial de la consola Vircon32 (*ConsoleLogic*) compilada como herramientas
de línea de órdenes por `tools/oracle/build.sh` de v32sim; el otro es el propio v32sim. Una **línea base** (*baseline*) es la grabación de una ejecución de un juego real
en v32sim: capturas de pantalla, sonido, RAM, tarjeta de memoria y cifras de fotogramas.

```sh
# el oráculo, una vez (necesita un compilador de C++ y una copia de vircon32/ComputerSoftware)
cd ../v32sim && make && make oracle COMPUTERSOFTWARE=../ComputerSoftware
# una línea base, a partir de tus propios cartuchos
cd ../v32emu
CARTS="$PWD/game.v32" BIOS=$PWD/StandardBios.v32 bash tests/baseline.sh ../v32sim/bin/v32sim ~/v32base
```

`baseline.sh` toma la entrada para `NAME.v32` de `tests/input/NAME.txt` (sin entrada si no existe ese archivo); sus cartuchos
por defecto son dos juegos que no forman parte del repositorio, así que define `CARTS`. `FRAMES` (por defecto 2150) y `SHOTS` cambian la
duración de la ejecución y los fotogramas fotografiados.

### make test

`make test` sin más ejecuta `tests/smoke.sh`, que no necesita nada más que v32sim: un cartucho que está en el repositorio corre durante 400 fotogramas, y sus imágenes, sonido, RAM, tarjeta de memoria y carga se comparan con `tests/smoke/smoke.sums` ([capítulo 19](19-maintenance.es.md#sin-nada-más)). Con `ORACLE=` lo ejecuta todo:

```sh
make test ORACLE=../v32sim/tools/oracle/bin BASELINE=$HOME/v32base V32IO=../v32io TC=$HOME/tc
```

| variable | qué debe ser | sin ella |
|---|---|---|
| `ORACLE` | el directorio del oráculo | solo se ejecuta la prueba corta |
| `V32SIM` | el árbol de v32sim, **compilado** (con `bin/v32sim`) | |
| `V32SIM_BUILT` | un v32sim compilado para las pruebas de CPU, GPU y traza; por defecto, `V32SIM` | |
| `BASELINE` | lo que generó `baseline.sh` | se omiten las ejecuciones de comparación y la prueba del depurador |
| `TC` | un directorio con `compile`, `assemble`, `packrom`, `include/` y `v32as` | se omite la prueba del depurador |
| `V32IO` | el proyecto v32io | se omiten las pruebas de dispositivos; con `V32IO` necesitas también `TC` |
| `WEB=1` | | probar la compilación nativa en lugar de la de WebAssembly |

Si el árbol indicado como `V32SIM_BUILT` no tiene `bin/v32sim`, las comparaciones informan de diferencias con todo en un solo lado: ejecuta `make` allí.

Con todo definido, compilación nativa, parte de la salida:

```text
28 of 28 cases agree; work files in .../tests/build/cpu
seed 1: ok (249 pictures)
...
ok      trap-restart
...
ok      step (64 lines)
ok      NAME through both CPUs (5 files)
v32dev:   real cartridge tests: 98 checks, 0 failures
v32kbd, v32mouse: 8 checks, 0 failures
...
  screenshots  ok
  audio        ok
  ram          ok
  card         ok
  frame-stats  ok
```

(`NAME` representa cada cartucho de la línea base). La ejecución completa tardó menos de dos minutos
con dos núcleos. `make test WEB=1` con las mismas variables ejecuta `v32emu-headless.js` bajo Node y también pasó; su prueba de dispositivos
tiene 80 comprobaciones, porque WebAssembly no tiene entrada estándar ni TCP para los dos escenarios de terminal.

### Las pruebas de la consola

| script | qué hace |
|---|---|
| `tests/cpu.sh` | genera pequeños programas (códigos de operación con valores raros, todos los errores de CPU, código ejecutado desde RAM y reescrito en plena ejecución) y compara la RAM que dejan en el ejecutor de ConsoleLogic `v32orun`, en v32sim y en v32emu. Los resultados en caché están en `tests/build/cpu`; `SEEDS` fija los programas aleatorios |
| `tests/gpu.sh` | `gpu.py` escribe un cartucho que dibuja regiones aleatorias giradas, escaladas, reflejadas y mezcladas; la imagen de cada fotograma debe ser igual a la de v32sim |
| `tests/trace.sh` | compila pequeños cartuchos y compara los archivos V32TRACE con los de v32sim, con las fechas y rutas enmascaradas; se puede añadir un directorio de cartuchos traducidos |
| `tests/debug.sh` | da las mismas órdenes de depurador a v32sim y a v32emu y compara las respuestas; después ejecuta juegos que pasan de la CPU del núcleo a la del depurador y viceversa, y compara todas las salidas |
| `tests/v32io.sh` | compila los cartuchos de prueba del proyecto v32io y los ejecuta contra el disco y el terminal integrados; comprueba los eventos de teclado y los vectores de ratón (`v32io.py`) |
| `tests/compare.sh` | repite las ejecuciones de la línea base y compara; `make test` la ejecuta dos veces, la segunda con un cartucho que llega tarde |

`common.sh` (los argumentos de una ejecución de línea base) y `tool.py` (comparación de PNG, WAV y RAM, tarjetas en blanco) son auxiliares.

### Las pruebas del IDE y de las páginas

Estas no forman parte de `make test`. Los archivos `.js` se ejecutan bajo Node contra `build/ide` (es decir, después de `make ide`,
[capítulo 10](10-the-ide.es.md)); los archivos `.py` manejan un navegador real con la biblioteca Playwright.

| script y argumentos | comprueba |
|---|---|
| `ide.js TOOLS V32CC V32AS FOLDER PACKROM` | todos los proyectos de una carpeta, compilados por el compilador de proyectos del IDE y de forma nativa: cartuchos idénticos |
| `ide_lua.js TOOLS V32LUA V32AS` | las pruebas y demos de v32lua: salida idéntica |
| `ide_cs.js TOOLS V32CSHARP V32CC V32AS` | lo mismo para C# |
| `ide_cxx.js TOOLS V32CXX V32BASIC V32CC V32AS` | lo mismo para C++ y BASIC |
| `ide_libs.js TOOLS V32CC HEADLESS BIOS` | C junto a C++, objetos (`.v32o`) y bibliotecas (`.v32a`) de ambos compiladores, ejecutados en el emulador sin pantalla |
| `ide_asm_opt.js TOOLS V32REF HEADLESS BIOS` | los ejemplos en ensamblador de v32ref con y sin v32opt, ejecutados |
| `ide_paths.js TOOLS` | qué imagen o sonido convierte un archivo de compilación en qué `.vtex` o `.vsnd` |
| `library.js TOOLS V32REF` | todos los ejemplos de v32ref, compilados por el compilador del IDE |
| `reader_page.py WEB V32REF` | los tutoriales en el IDE y las teclas de vi, en Chromium |
| `site_page.py FOLDER` | las páginas del sitio web de v32ref, en Chromium |
| `audio.js TOOLS SOUNDS V32LUA` | todos los tipos de archivo de sonido (los crea `sounds.sh SOUNDS`; necesita ffmpeg), y canciones `.tone` frente a `v32tone` |
| `page.py WEB ROMS V32IO DEBUGCART` | la página del emulador en Chromium: dispositivos, discos, terminal, depurador |
| `pixels_page.py`, `tone_page.py`, `wave_page.py` | los editores de texturas, música y sonido en Chromium |
| `tiles_page.py WEB` | el editor de mapas de baldosas, el optimizador y lo que puede decidir una página, en Chromium |
| `panes_page.py WEB` | los bordes entre los paneles, en Chromium |
| `menu/menu.py V32EMU BIOS TC` | el programa de ventana: el menú, los estados guardados, los ajustes, las carpetas y las tarjetas de memoria |
| `ide_page.py WEB` | el IDE en Chromium |
| `files_page.py WEB` | la lista de archivos, los tipos que ofrece **+**, archivos MIDI |
| `bytes_page.py WEB` | lo que hace una compilación, y el visor que lo muestra palabra a palabra |
| `ide_firefox.py WEB FIREFOX GECKODRIVER` | el IDE en Firefox (necesita Selenium) |

`TOOLS` es `build/ide` y `WEB` es `build/web`. Algunas de las pruebas en Python buscan los proyectos de las herramientas en el directorio indicado
por `V32_TOOLS_SRC`; sin ella, junto a la carpeta de v32emu. Por ejemplo, después de `make ide`:

```sh
node tests/ide_paths.js build/ide
```

```text
ok    Make.bat, paths with backslashes
ok    ... and its compiler is the stock one
ok    Make.sh, with variables
...
```

`menu.py` maneja la ventana real en un servidor X propio, que arranca él mismo: necesita Xvfb, `import` de ImageMagick y los
paquetes de Python python-xlib y Pillow, y el gestor de ventanas `openbox` para la pantalla completa y los tamaños de la ventana
(sin él, esas pruebas se omiten). `TC` es un directorio con `compile`, `assemble`, `packrom` e `include/`, con el que
compila su cartucho de prueba (`tests/menu/save.c`, un programa que cuenta sus ejecuciones en la tarjeta de memoria). Pulsa teclas, hace clics
y lee la pantalla y los archivos. `make pads` construye `build/native/v32emu-pads`, el mismo programa con `tests/menu/pads.c`, que conecta
mandos físicos que no existen (los joysticks virtuales de SDL); sin él, esas pruebas se omiten:

```sh
make pads
python3 tests/menu/menu.py build/native/v32emu StandardBios.v32 $HOME/tc
```

```text
ok    Esc, Quit
ok    a card of its own is made in ~/.local/v32emu/cards
ok    what the program saved is there the next time
...
ok    can be told apart in the menu
all is well
```

Tardó unos cuatro minutos. De este segundo grupo, para este capítulo se ejecutaron `ide_paths.js` y `menu.py`.

## Pruébalo

1. Crea el cartucho de la tarea y ejecútalo con `--input='A@5,A@10,A@20-25' --dump=ram.bin`. La orden `od` de más arriba
   muestra `00000003 0000600d`.
2. Ejecútalo dos veces con `--fixed-clock --seed=1 --audio=a.wav`, renombrando el primer archivo. `cmp` no encuentra diferencias.
3. Añade `--screenshot-at=0-60/20 --screenshot-file=f%02d.png`. Obtienes `f00.png`, `f20.png`, `f40.png` y un aviso
   de que se tomaron 3 de 4 capturas, porque el último fotograma de cartucho es el 59.
4. Cambia la condición a `> 0` y ejecuta `grade.sh`: la cuenta es 8.
5. Haz un programa con `while (true) end_frame();` y ejecútalo con `--exit-status --max-frames=300`; `echo $?` imprime 2. Sin
   `--exit-status` imprime 0.

Anterior: [Usar el programa de escritorio](03-using-the-desktop-program.es.md) · Arriba: [Índice](README.es.md) · Siguiente: [El navegador como plataforma](05-the-browser-as-a-platform.es.md)
