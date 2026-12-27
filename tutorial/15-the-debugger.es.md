[English](15-the-debugger.md) | **Español** | [Français](15-the-debugger.fr.md)

# 15. El depurador

El depurador de v32emu es el de v32sim: las mismas órdenes y las mismas respuestas, en la ventana de escritorio, en una página web y en el IDE.
Este capítulo muestra cómo se hizo que un programa de línea de órdenes que espera en un indicador funcionara dentro de programas que nunca deben esperar,
qué contienen los archivos de depuración y cómo una línea de C se convierte en una dirección, una sesión a mano, las tres interfaces y qué
usar cuando el depurador no basta, incluso sobre el propio emulador.

v32sim como herramienta tiene su propia serie en [v32ref](https://github.com/wedge1020/v32ref/blob/main/v32sim/README.md); aquí no se vuelven
a enseñar sus órdenes.

## Contenido

- [De un indicador que bloquea a los fotogramas](#de-un-indicador-que-bloquea-a-los-fotogramas)
  - [El problema](#el-problema)
  - [La interfaz](#la-interfaz)
  - [Salida, terminación y dos CPU](#salida-terminación-y-dos-cpu)
- [Los archivos de depuración](#los-archivos-de-depuración)
  - [Quién escribe qué](#quién-escribe-qué)
  - [De una línea a una dirección](#de-una-línea-a-una-dirección)
  - [Variables y símbolos](#variables-y-símbolos)
  - [Dónde se buscan los archivos](#dónde-se-buscan-los-archivos)
- [Una sesión a mano](#una-sesión-a-mano)
- [En la ventana](#en-la-ventana)
- [En una página web](#en-una-página-web)
- [En el IDE](#en-el-ide)
- [Lo que el depurador no puede hacer](#lo-que-el-depurador-no-puede-hacer)
- [V32TRACE a su lado](#v32trace-a-su-lado)
- [Depurar el propio emulador](#depurar-el-propio-emulador)
- [Pruébalo](#pruébalo)

## De un indicador que bloquea a los fotogramas

### El problema

En v32sim, el bucle principal ejecuta instrucciones y, cuando se alcanza un punto de interrupción, lee una línea del terminal y **se bloquea**
hasta que la hayas escrito. Un emulador con ventana no puede hacer eso: tiene que seguir repintando y atendiendo eventos. Una página web
puede hacerlo todavía menos. El JavaScript, y el código C compilado a él, se ejecutan en el único hilo de la página, bajo un *bucle de eventos*: el
navegador llama a tu función, tu función retorna, el navegador repinta y entrega el siguiente evento. Una función que espera
una tecla nunca retorna, así que la tecla nunca se entrega. Es el modelo de un bucle de `select()` en el que ningún manejador puede bloquearse.

Por tanto, hay que dar la vuelta al flujo de control. El anfitrión llama al depurador una vez por fotograma, y le da una línea de órdenes cuando
la tiene.

```mermaid
flowchart TB
    subgraph host [anfitrión: main.c, headless.c o la página]
        frame[cada fotograma] --> run["v32dbg_run_frame()"]
        run -->|V32DBG_FRAME| show[mostrar imagen y salida]
        run -->|V32DBG_STOPPED| wait[volver al bucle de eventos]
        line[se ha escrito una línea] --> cmd["v32dbg_command(line)"]
    end
    cmd -->|step, continue| frame
    cmd -->|print, list| wait
```

### La interfaz

El proyecto v32sim compila su depurador como una biblioteca, `libv32debug.a` (`make core`), y
[`v32debug.h`](https://github.com/wedge1020/v32sim/blob/main/inc/v32debug.h) es toda la interfaz:

```c
int         v32dbg_enter     (void);              // 0, or 1: the console is off. Labels come from the files beside the ROM's name
void        v32dbg_leave     (void);
int         v32dbg_active    (void);
void        v32dbg_restarted (void);              // after v32_power_on(): goes on if it was active, breakpoints included
int         v32dbg_stopped   (void);
int         v32dbg_run_frame (void);              // to the end of the frame, or to a stop within it
void        v32dbg_command   (const char *line);  // while stopped. An empty line repeats the last step
void        v32dbg_stop      (void);              // stop at the next instruction
const char *v32dbg_where    (void);              // while stopped: "main.c:12 in main", or "" if no source is known
const char *v32dbg_output    (size_t *length);    // text since the last call, for the user
```

`v32dbg_run_frame()` devuelve `V32DBG_FRAME` (terminó un fotograma), `V32DBG_STOPPED` (se quiere una orden), `V32DBG_HALTED` (el
programa ejecutó `HLT`; aún puedes mirar) o `V32DBG_LEFT` (el depurador está desactivado). El programa puede detenerse en mitad de un fotograma:
la siguiente llamada después de `continue` lo termina.

Por dentro, [`src/simlib.c`](https://github.com/wedge1020/v32sim/blob/main/src/simlib.c) sustituye al `main.c` de v32sim: llama a
`sim_before()`, del simulador, en cada instrucción, y donde el simulador imprimiría un indicador y leería, activa una marca
(`wanting`) y retorna. `v32dbg_command()` pasa la línea a `prompt_line()`, la misma función que usa el programa de terminal, así que
el analizador y todas las órdenes son compartidos. Una orden que deja seguir a la CPU borra la marca; una que solo muestra algo
la deja activada.

### Salida, terminación y dos CPU

El resto de v32sim se escribió para ser un programa, y hubo que atrapar dos costumbres sin editar todos los archivos.

- **Imprime.** Cada archivo fuente de la biblioteca se compila con `-include inc/simout.h`, que redefine `stdout`, `stderr`
  y `printf` como flujos que elige el anfitrión. La biblioteca los dirige a un `tmpfile()`, y `v32dbg_output()` lo vuelve a leer
  y lo rebobina.
- **Termina.** `exit()` también se redefine. Dentro de una orden, hace `longjmp` de vuelta a `v32dbg_command()` o `v32dbg_run_frame()`, para
  que un error no pueda llevarse por delante al emulador.

La CPU del propio emulador (`core/cpu.c`) no tiene sitio para comprobar puntos de interrupción; ahí importa la velocidad. El depurador tiene la
CPU del simulador (`src/decode.c`), que comprueba antes de cada instrucción. `take()` copia los registros, el contador de programa y la cuenta de ciclos desde
la CPU del núcleo cuando entras, y `give()` los copia de vuelta después de cada ejecución y cada orden, para que el panel de depuración y
todo lo demás que pregunte al núcleo vean la verdad. La memoria, la GPU y el procesador de sonido son compartidos. Puedes entrar y salir
entre dos instrucciones cualesquiera; mientras está activado, el programa calcula los mismos resultados, más despacio.

## Los archivos de depuración

### Quién escribe qué

| Archivo | Lo escriben | Contiene |
|---|---|---|
| `NAME.asm.debug` | `v32cc -g`, `v32lua -g`, el `compile -g` original | de línea de ensamblador a línea de código fuente |
| `NAME.vbin.debug` | `v32as -g`, el `assemble -g program` original | de dirección a línea |
| `NAME.asm.sym` | `v32cc -g` | funciones y variables globales del programa en C |
| `NAME.vbin.sym` | `v32as -g` | lo mismo con las direcciones definitivas, y los datos en ROM |
| `NAME.vbin.vars` | `v32as -g`, a partir de comentarios que `v32cc -g` y `v32lua -g` ponen en el ensamblador | variables locales |

`v32c++`, `v32csharp` y `V32BASIC` producen C que pasa por `v32cc`; el IDE pasa `-g` a cada uno de ellos.

### De una línea a una dirección

El programa de este capítulo es `main.c`:

```c
#include "video.h"
#include "input.h"
#include "time.h"

int   bounces = 0;
float speed = 1.5;

void move( int* x, int* dx )
{
    int next = *x + *dx;
    if( next < 0 || next > 624 )
    {
        *dx = -*dx;
        bounces++;
        next = *x + *dx;
    }
    *x = next;
}

void main( void )
{
    int x = 610, y = 180;
    int dx = 4;
    while( true )
    {
        move( &x, &dx );
        clear_screen( color_black );
        print_at( x, y, "o" );
        end_frame();
    }
}
```

Compílalo con archivos de depuración (`game.xml` es una definición de ROM corriente que nombra `obj/game.vbin`, con `<textures />` y
`<sounds />` vacíos):

```sh
mkdir -p obj
../v32cc/bin/v32cc -g main.c -o obj/game.asm
../v32as/bin/v32as -g obj/game.asm -o obj/game.vbin
packrom game.xml -o game.v32
ls obj
```

```text
game.asm  game.asm.debug  game.asm.sym  game.vbin  game.vbin.debug  game.vbin.sym  game.vbin.vars
```

`game.asm.debug` dice en qué línea del ensamblador empieza cada línea de C (archivo de ensamblador, línea de ensamblador, archivo fuente, línea de código fuente
y, en su primera línea, la función):

```text
game.asm,182,main.c,8,move
game.asm,189,main.c,10
game.asm,196,main.c,11
```

El propio ensamblador lleva los mismos datos en forma de comentarios:

```text
__function_move:
;@src main.c:8
  push BP
  mov BP, SP
  isub SP, 1
;@var x loc=BP+2 type=ptr
;@var dx loc=BP+3 type=ptr
;@var next loc=BP-1 type=int
;@src main.c:10
  mov R0, [BP+2]
```

`v32as -g` lee esos comentarios, así que su `game.vbin.debug` nombra directamente el código fuente en C, con direcciones:

```text
0x20000089,main.c,8,move
0x2000008D,main.c,10,move
0x20000096,main.c,11,move
```

Así que, con v32cc y v32as, `break main.c:11` es una sola consulta en este archivo: la dirección `0x20000096`.

El `compile` y el `assemble` originales no escriben tales comentarios. Sus dos archivos hay que unirlos: `main.c,11` con una línea de ensamblador
en `.asm.debug`, y después esa línea de ensamblador con una dirección en `.vbin.debug`. En el mismo programa compilado con ellos:

```text
game.asm.debug:    obj/game.asm,226,main.c,11
game.asm:          226  __if_720_start:
                   227    mov R0, [BP-1]
game.vbin.debug:   0x200000E2,obj/game.asm,227,__if_720_start
```

La entrada del compilador para la línea 11 apunta a una etiqueta, el ensamblador anota la dirección en la línea de la instrucción que hay debajo,
y las dos no se encuentran. El depurador dice entonces:

```text
v32sim> break main.c:11
[break] line 11 has no code; using line 13
[break] 0x200000EF (main.c:13 in move)
```

Es una respuesta honrada a lo que dicen los archivos. Además, las herramientas originales no escriben información de variables, así que `locals` no está
disponible con ellas. Usa `-g program` con el ensamblador original: los otros modos de `-g` anotan desplazamientos en bytes, no direcciones.

### Variables y símbolos

`game.vbin.vars` da, para cada variable local, el intervalo de direcciones en el que es visible y dónde está:

```text
var,0x2000008D,0x200000C2,x,BP+2,ptr,-,0,move
var,0x2000008D,0x200000C2,dx,BP+3,ptr,-,0,move
var,0x2000008D,0x200000C2,next,BP-1,int,-,0,move
```

El intervalo de `next` empieza en `0x2000008D`, después del prólogo de la función en `0x20000089`: en la primerísima instrucción de
`move` todavía no existe. `game.asm.sym` y `game.vbin.sym` listan las funciones y las globales (`kind,name,address,words,file,line`):

```text
F,move,0x20000089,57,main.c,8
V,bounces,0x00000001,0,,
```

v32lua y `v32as` escriben los mismos archivos para un programa en Lua, sin el `.asm.sym`; sus variables tienen el tipo `lua`.

### Dónde se buscan los archivos

Para `dir/game.v32`, el depurador prueba `dir`, `dir/obj`, `dir/../obj`, `obj` y el directorio actual, en busca de `game.vbin.debug`
y los demás. Los archivos fuente se buscan por los nombres que dan los archivos de depuración, también en relación con donde se encontraron esos archivos. En un
navegador hay una sola carpeta plana en la memoria de la página, así que los archivos se conocen por sus nombres sin directorios: dos fuentes con
el mismo nombre no pueden estar las dos.

## Una sesión a mano

El programa sin interfaz ([capítulo 4](04-headless-and-tests.es.md)) toma órdenes del depurador de un archivo: `--debug=FILE`, y
`--debug-from=N` para empezar después de N fotogramas. Usa la misma biblioteca que la ventana. Con este `session.dbg`:

```text
set mode = src
break main.c:11
continue
backtrace
list
locals
next
finish
unbreak 0
watch bounces > 0
continue
quit
```

ejecútalo con la BIOS propia de v32sim:

```sh
../v32emu/build/native/v32emu-headless -B ../v32sim/bios/StubBios.v32 --debug=session.dbg --max-frames=300 game.v32
```

La salida, omitiendo la mayor parte de las dos líneas de instrucción que siguen a cada respuesta:

```text
v32sim> break main.c:11
[break] 0x20000096 (main.c:11 in move)
v32sim> continue
[breakpoint] triggered on 0x20000096 (main.c:11 in move)
[20000096] 4E 1D 00 00 MOV   R0,              [R14-1]
[20000097] FF FF FF FF
v32sim> backtrace
#0  move (main.c:11)
#1  main (main.c:26)  [0x200000DB]
#2  ?? [0x20000009]
#3  ?? [0x10000008]
v32sim> list
      7
      8    void move( int* x, int* dx )
      9    {
     10        int next = *x + *dx;
=>   11        if( next < 0 || next > 624 )
     12        {
...
v32sim> locals
bounces = 0    (int, @0x00000001)
x = 0x003FFFED    (ptr, BP+2)
dx = 0x003FFFEB    (ptr, BP+3)
next = 614    (int, BP-1)
v32sim> next
[next] main.c:17 in move:     *x = next;
v32sim> finish
[finish] running until move (main.c:17) returns
[finish] main.c:27 in main:         clear_screen( color_black );
v32sim> unbreak 0
v32sim> watch bounces > 0
Watchpoint set: [bounces] > 0x00000000
v32sim> continue
[wpoint] triggered: [bounces] > 0x00000000 (current: 0x00000001 vs 0x00000000)
```

Cosas que conviene notar:

- **`set mode = src`** hace que `step` y `next` avancen por líneas de código fuente. Sin él avanzan por instrucciones, también desde la tecla F10.
- `#2` y `#3` del *backtrace* son el código de arranque y la BIOS, para los que no hay código fuente.
- El punto de vigilancia (*watchpoint*) compara el valor después de cada instrucción y salta cuando la condición pasa a ser cierta.
- `x` es un puntero. No hay expresiones de C (`print *x` responde `[ERROR] unexpected character '*'`); toma el valor y pide
  esa dirección: `x 0x003FFFED` muestra `0x003FFFED: 0x00000262`, que es 610. `print/d next` imprime en decimal.

`break` a solas lista los puntos de interrupción, `unbreak 0` quita uno y `help` lista todas las órdenes.

## En la ventana

En el programa de escritorio, **F9** detiene el juego y abre la consola bajo la imagen; F9 otra vez es `continue`. F10, Mayús+F10
y Ctrl+F10 son `next`, `step` y `finish`. Si se pulsa con el depurador desactivado, cualquiera de ellas lo abre, detenido.

La parte del anfitrión es pequeña. `debug_key()`, en [`host/main.c`](../host/main.c), convierte las teclas en órdenes. En `emulate()`, el fotograma
lo ejecuta el depurador cuando está activo:

```c
if (v32dbg_active()) {
    int how = v32dbg_run_frame();
    debug_changed();
    if (how == V32DBG_STOPPED) { due = 0; break; }
}
```

`debug_changed()` pasa el texto a la consola, cambia el tamaño de la ventana cuando la consola aparece o desaparece, suelta los botones y
las teclas que el juego tenía pulsados y da el teclado al lado que corresponde. [`host/console.c`](../host/console.c) es la consola: un anillo
de 1000 líneas dibujado con la fuente de 8 x 8 integrada en SDL, una línea de entrada con 64 líneas de historial (arriba y abajo), Re Pág y Av Pág para
desplazarse, Esc para vaciar (Ctrl+Esc abre el [menú](03-using-the-desktop-program.es.md#el-menú)). Con el panel de depuración abierto, sus teclas conservan su significado: `P` detiene, `N` ejecuta un fotograma, `I` una
instrucción.

Mientras el programa está detenido, lo que escribes va al depurador; mientras se ejecuta, al programa, aunque lea el teclado
(v32kbd). `quit` cierra el depurador y el programa sigue. F2 reinicia el cartucho y conserva los puntos de interrupción.
`--features=-debugger` lo quita.

## En una página web

El botón **Depurador** o F9 abre un panel bajo la imagen, con botones Continuar, Paso, Siguiente, Terminar y Cerrar, y una
línea de entrada. El panel es HTML; el código de la consola del escritorio no se usa. La página llama a funciones de C que `main.c` exporta:

| función de C | para |
|---|---|
| `v32web_command(c)` | una tecla o un botón: `b` (F9), `x`, `z`, `g` |
| `v32web_debug_line(text)` | una orden escrita |
| `v32web_debug_text()` | lo que ha dicho el depurador desde la última vez que se preguntó |
| `v32web_debug_state()` | 0 desactivado, 1 en marcha, 2 detenido |
| `v32web_debug_where()` | `main.c:14 in move` |

*Exportada* quiere decir que JavaScript puede llamarla ([capítulo 6](06-emscripten.es.md)). `web/page.js` llama a `debugChanged()` después de
cada orden y cada 50 ms, para que se vea un punto de interrupción alcanzado por sí solo.

Los archivos de depuración tienen que estar dentro del sistema de archivos de la página. Hay dos formas:

1. La página los nombra, y se traen del servidor, de junto a ella:

   ```html
   <div data-v32emu data-cart="game.v32"
        data-debug="game.vbin.debug,game.asm.debug,game.vbin.vars,game.vbin.sym,game.asm.sym,main.c"></div>
   <script src="embed.js"></script>
   ```

   `python3 tools/v32page.py --debug` los reúne él solo en los atributos de la página. Quien pueda leer la página podrá
   entonces leer el código fuente.

2. El visitante los abre o los suelta **junto con el cartucho**. Hazlo antes del primer F9: los archivos se leen cuando se
   entra en el depurador por primera vez para un cartucho (y de nuevo tras un reinicio).

La página del listado anterior, después de `set mode = src`, `break main.c:14` y `continue`, informa:

```text
v32sim> continue
[breakpoint] triggered on 0x200000AA (main.c:14 in move)
[200000AA] 4E 00 80 00 MOV   R0,              [0x00000001]
```

Una página con más cosas puede manejar el depurador a través de `window.v32emu.debug`: `state()`, `where()`, `open()`, `stop()`,
`say(line)`, `key(c)`, `ask(line)` (una orden cuya respuesta se devuelve y no se muestra) y el callback `changed`.

## En el IDE

El IDE usa exactamente ese objeto. Un clic a la izquierda de un número de línea pone un punto de interrupción; **Ejecutar** entrega entonces al emulador el
cartucho con todos los archivos de depuración de la compilación y los fuentes del proyecto (`run()` en [`ide/ide.js`](../ide/ide.js)).

```mermaid
sequenceDiagram
    participant E as editor
    participant I as ide.js
    participant D as v32emu.debug
    E->>I: puntos de interrupción (archivo: líneas)
    I->>D: load(rom, archivos de depuración y fuentes)
    I->>D: open(), esperar al estado 2
    I->>D: ask("set mode = src"), ask("unbreak 0")...
    I->>D: ask("break main.c:12")
    I->>D: ask("continue")
    D->>I: changed(2) en una parada
    I->>E: go(file, line), marcarla
```

- **Sincronización.** `syncNow()` iguala la lista del depurador a la del editor: quita todos los puntos de interrupción y los vuelve a poner. El
  depurador solo admite órdenes mientras está detenido, así que un programa en marcha se detiene un momento cuando haces clic en el margen.
- **Líneas ajustadas.** Un punto de interrupción en una línea sin código se mueve, y el registro de compilación lo dice. En una `{` de la función anterior:

  ```text
  the breakpoint at main.c:12 stops at line 13, the next one with code
  ```

- **La línea actual.** `debugState()` separa `where()` en archivo y línea, abre el archivo y marca la línea. Un `next` termina
  detenido, igual que empezó, así que no hay ningún cambio de estado que lo anuncie; el IDE pregunta además `where()` cada 100 ms.
- Sin puntos de interrupción puestos, Ejecutar no entra en el depurador y el programa se ejecuta a toda velocidad.

El panel del depurador que hay bajo la imagen es el de la propia página, así que `print`, `watch`, `backtrace` y lo demás se escriben ahí.

## Lo que el depurador no puede hacer

- No hay expresiones: ni `*p`, ni `a[i+1]`, ni `s.x + 1`. Solo nombres, registros y direcciones; `help` muestra las formas de `print`,
  `x` y `watch`.
- No hay puntos de interrupción condicionales. Un punto de vigilancia es una condición sobre un valor.
- No hay código fuente para lo que no tenga archivos de depuración: la BIOS (salvo que uses la de v32sim), las bibliotecas, las variables locales con las herramientas originales.
- El código reordenado por un optimizador se corresponde con las líneas con menos exactitud. Esto vale para las compilaciones desde la línea de órdenes con v32opt y para el IDE
  con **Optimizar con v32opt** en Opciones ([capítulo 10](10-the-ide.es.md#opciones)): los puntos de interrupción, la ejecución paso a paso y las variables funcionan en la medida en que
  las líneas sigan existiendo.
- Es el depurador de v32sim sin la línea de órdenes de v32sim: las opciones de ejecución como `--frame-stats` o `--input` no están, y
  en la ventana el depurador no puede tomar el teclado de un terminal para v32kbd.
- En un navegador, las órdenes que escriben archivos (`screenshot`, `save`) escriben en la memoria de la página, y la página no ofrece ninguna forma de
  recuperarlos.
- El sonido se para mientras el programa está detenido.

Para las ejecuciones que necesiten las opciones del simulador, usa el propio v32sim con el mismo cartucho y los mismos archivos de depuración.

## V32TRACE a su lado

Un depurador muestra un instante. Para cartuchos traducidos (SYStoV32), v32emu puede además grabar una ejecución entera con el grabador **V32TRACE** de
v32sim: F7 empieza y para, F8 pone un marcador, `--v32trace[=PREFIX]` graba desde el principio. Necesita los archivos
`NAME.v32trace.meta` y `NAME.labels.txt` del traductor junto al cartucho, y escribe `.trace.txt`, `.traps.txt` y `.blocks.txt` en una
carpeta `traces/` de tus archivos (`~/.local/v32emu/traces/`) (en un navegador, como descargas). La orden `mark` del depurador también pone un marcador.
[`host/trace.c`](../host/trace.c) solo se ocupa de nombrar los archivos; el grabador es el de v32sim, enganchado a la consola.

## Depurar el propio emulador

Cuando el fallo está en v32emu y no en el juego, usa un depurador para C. El programa sin interfaz es el blanco más fácil: sin ventana y con
ejecuciones repetibles. Los objetos no se recompilan cuando solo cambian las opciones, así que parte de un árbol limpio:

```sh
rm -rf build/native
make V32SIM=../v32sim OPT='-O0 -g' headless
gdb --args build/native/v32emu-headless -B ../v32sim/bios/StubBios.v32 --debug=session.dbg --max-frames=300 game.v32
```

`OPT` llega también a las bibliotecas de v32sim, así que puedes avanzar paso a paso desde el anfitrión hasta la consola y el depurador:

```text
(gdb) break prompt_line
(gdb) run
(gdb) bt
#0  prompt_line (input=0x... "set mode = src", word=...) at src/input.c:213
#1  0x... in v32dbg_command (line=0x... "set mode = src") at src/simlib.c:321
#2  0x... in debug_frame () at host/headless.c:86
#3  0x... in main (...) at host/headless.c:188
```

Para los errores de memoria, compila con los *sanitizers*. Tienen que estar también en la línea de enlazado, así que ponlos en `CC`:

```sh
rm -rf build/native
make V32SIM=../v32sim CC='cc -fsanitize=address,undefined' OPT='-O1 -g' headless
ASAN_OPTIONS=detect_leaks=0 build/native/v32emu-headless ...
```

Sin `detect_leaks=0`, el informe de fugas lista las reservas que v32sim conserva hasta que termina.

En un navegador, las herramientas de desarrollador (F12) muestran la consola, donde aparecen los mensajes de la página y del módulo, y un depurador para
el JavaScript (`web/page.js` dentro de `embed.js`, `ide.js`). Desde esa consola se puede llamar a `window.v32emu` y `window.v32ide`.
Avanzar paso a paso por el C de dentro del módulo de WebAssembly requiere una construcción con DWARF (`make web OPT='-O1 -g'`, desde un
`build/web` limpio) y la extensión C/C++ DevTools de Chrome; esto no se probó. Un fallo que también ocurra en la compilación nativa es mucho
más fácil de encontrar allí.

Las órdenes de gdb y de los sanitizers se ejecutaron en Linux. El depurador de la ventana de escritorio no se manejó para este capítulo; el programa
sin interfaz y las páginas en Chromium sí.

## Pruébalo

1. Compila el programa anterior y ejecuta `session.dbg`. Obtienes la salida mostrada; cambia `break main.c:11` por `break move` y observa
   que la parada pasa a la línea 8, el comienzo de la función, donde `locals` todavía no lista `next`.
2. Ejecuta `v32emu game.v32`, pulsa F9 y escribe `step` unas cuantas veces antes y después de `set mode = src`. Antes, una instrucción cada
   vez; después, una línea.
3. En el IDE, pega el programa en `main.c`, haz clic a la izquierda de la línea 12 (la `{`) y pulsa Ejecutar. La parada es en la línea 13, y el
   registro dice por qué.
4. Crea una página con `data-debug` como arriba, sirve la carpeta (`python3 -m http.server`), ábrela, pulsa F9 y escribe
   `break main.c:14`, `continue` y después `locals`. El programa se detiene en el siguiente rebote, con `next` por debajo de 0 o por encima de 624.
5. Compila el programa con las herramientas originales y compara `break main.c:11`.

Anterior: [Los editores de sonido y los decodificadores](14-sound.es.md) · Arriba: [Índice](README.es.md) · Siguiente: [Añadir un lenguaje](16-adding-a-language.es.md)
