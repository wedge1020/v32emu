[English](09-inside-the-page.md) | **Español** | [Français](09-inside-the-page.fr.md)

# 9. Dentro de la página del emulador

Este capítulo es el interior de `embed.js`: qué pasa entre la etiqueta `<script>` y el primer fotograma, cómo se llaman entre sí el JavaScript
de la página y el C del emulador, dónde viven los archivos, cómo funcionan el sonido, la entrada, los terminales, las tarjetas de memoria y el
depurador, y cómo otra página puede manejar el emulador. Termina añadiendo un botón y la función de C que hay detrás.

Se lee junto a [web/page.js](../web/page.js), [web/page.css](../web/page.css) y las funciones `v32web_` de
[host/main.c](../host/main.c). Las ideas del navegador se presentan en el [capítulo 5](05-the-browser-as-a-platform.es.md) y
las de Emscripten en el [capítulo 6](06-emscripten.es.md).

## Contenido

- [Qué hay en embed.js](#qué-hay-en-embedjs)
- [De la etiqueta script al primer fotograma](#de-la-etiqueta-script-al-primer-fotograma)
  - [El objeto Module](#el-objeto-module)
  - [Cargar el cartucho pronto](#cargar-el-cartucho-pronto)
- [El sistema de archivos](#el-sistema-de-archivos)
- [Llamar a C desde la página](#llamar-a-c-desde-la-página)
  - [Las funciones v32web_](#las-funciones-v32web_)
- [El tiempo: quién se ejecuta cuándo](#el-tiempo-quién-se-ejecuta-cuándo)
- [Sonido](#sonido)
- [El mando táctil](#el-mando-táctil)
- [Terminales y canales de v32dev](#terminales-y-canales-de-v32dev)
- [Las tarjetas de memoria en IndexedDB](#las-tarjetas-de-memoria-en-indexeddb)
- [El panel del depurador](#el-panel-del-depurador)
- [Trazas](#trazas)
- [window.v32emu, para otras páginas](#windowv32emu-para-otras-páginas)
  - [Un ejemplo resuelto](#un-ejemplo-resuelto)
- [Añadir un botón y su función de C](#añadir-un-botón-y-su-función-de-c)
- [El estilo](#el-estilo)
- [Pruébalo](#pruébalo)

## Qué hay en embed.js

[web/embed.sh](../web/embed.sh) lo hace por concatenación:

| Parte | De | Qué es |
|---|---|---|
| `const V32EMU_CSS` | `web/page.css` | la hoja de estilo, como cadena |
| `const V32EMU_BIOS` | `bios/StubBios.v32` de v32sim | la BIOS, comprimida con gzip, en base64 |
| `V32LANG` | `lang/lang.js`, `lang/page.*.json` | las traducciones ([capítulo 18](18-translating.es.md)) |
| la página | `web/page.js` | todo lo de este capítulo |
| el código de enlace | `build/web/single.js` | lo que escribió `emcc`: el cargador, el lado JavaScript de la biblioteca de C, el de SDL y el propio WebAssembly (`-sSINGLE_FILE`) |

Después el conjunto pasa por `tools/lang.py ascii`, que escribe cada letra que no es ASCII como `\uXXXX`, para que una página
que no declare un juego de caracteres muestre los textos correctamente.

Un solo archivo significa una sola petición y ninguna ruta que configurar. El precio es que el WebAssembly viaja como texto dentro de un
script, y que cambiar una línea de `page.js` vuelve a enviar el archivo entero.

`page.js` está envuelto en `(() => { ... })();`, una función que se llama donde se define. Sus variables son entonces
privadas, como las `static` en un archivo de C. Lo que publica lo asigna a `window`, el objeto que guarda las variables globales
de una página.

## De la etiqueta script al primer fotograma

El JavaScript de una página se ejecuta en un solo hilo, en torno a un **bucle de eventos**: una cola de callbacks, ejecutados de uno en uno, cada uno hasta
el final, como el bucle de despacho de un servidor con `select()`. Nada interrumpe a un callback en ejecución, y nada puede bloquear. El trabajo que
lleva tiempo (un fetch, una base de datos) devuelve una **promesa**, un valor que estará ahí más tarde; `await` suspende la función
hasta que esté, y deja que el bucle ejecute otras cosas. Se lee como una llamada bloqueante y es el *yield* de una corrutina.

```mermaid
sequenceDiagram
    participant B as Navegador
    participant P as page.js
    participant G as Código de enlace de Emscripten
    participant C as C (WebAssembly)
    participant S as Servidor, IndexedDB
    B->>P: <script src=embed.js> se ejecuta
    P->>P: leer los atributos data-, construir el DOM
    P->>S: fetch del cartucho y la BIOS (sin esperar)
    P->>P: definir window.Module y window.v32emu
    B->>G: se ejecuta el resto del script
    G->>G: decodificar y compilar el WebAssembly
    G->>P: Module.preRun
    P->>S: montar IDBFS, syncfs (leer los archivos guardados)
    S-->>G: removeRunDependency("keep")
    G->>P: onRuntimeInitialized (encola started)
    G->>C: main(): SDL_AppInit, ventana, audio
    C-->>B: bucle principal registrado
    B->>P: started()
    P->>C: v32web_language, v32web_features, v32web_fix_random
    P->>C: v32web_insert("bios.v32")
    P->>C: v32web_expect("/trace/game.v32") si aún se está cargando
    C-->>B: se dibujan los fotogramas de la BIOS
    S-->>P: ha llegado el cartucho
    P->>C: v32web_insert("/trace/game.v32")
    C-->>B: primer fotograma del cartucho
```

En palabras:

1. El script busca el elemento con `data-v32emu`, o crea uno al final de la página, y copia sus atributos
   `data-` en `set` (con `data-options`, los pares `?nombre=valor` de la dirección se superponen a ellos).
2. Añade la hoja de estilo y escribe en el elemento la pantalla, los botones y los paneles. El **DOM** es el árbol de objetos
   que el navegador construye a partir del HTML; asignar a `innerHTML` analiza texto y lo convierte en un subárbol. Los botones que las funciones
   dejan fuera no se crean.
3. Inicia los fetch del cartucho y de `data-bios`.
4. El código de enlace compila el WebAssembly y ejecuta `preRun`, y después `main`.
5. `started()` pone los ajustes y la BIOS, y después el cartucho.

El canvas, el elemento en el que dibuja SDL, tiene `id="canvas"`, y `window.Module` y `window.v32emu` son variables globales.
Así que hay **un emulador en una página**.

### El objeto Module

`Module` es la forma en que una página configura lo que produjo `emcc`. Se define como variable global antes de que se ejecute el código de enlace, y este
se hace cargo de él (`var Module = typeof Module != "undefined" ? Module : {}`).

| Miembro que define page.js | Propósito |
|---|---|
| `canvas` | el elemento en el que dibuja SDL |
| `noExitRuntime` | mantener vivo el programa cuando `main` retorna |
| `printErr` | adónde va `stderr`: la consola del navegador (F12) |
| `onAbort` | una aserción fallida o falta de memoria: mostrarlo en la página |
| `preRun` | funciones que ejecutar antes de `main` |
| `onRuntimeInitialized` | ya se puede llamar al módulo |

`preRun` construye el sistema de archivos (sección siguiente). Leer IndexedDB es asíncrono, pero `main` está a punto de ejecutarse.
`addRunDependency("keep")` retiene `main` hasta `removeRunDependency("keep")`; es un semáforo contador para el arranque.

```js
  onRuntimeInitialized: () => setTimeout(started, 0)          // after main() has set the window up
```

Emscripten llama a `onRuntimeInitialized` justo **antes** de `main`. `setTimeout(f, 0)` pone `f` al final de la cola del bucle de
eventos, así que `started` se ejecuta después de que `main` haya retornado. Con los callbacks principales de SDL, `main` retorna enseguida: el navegador
llama de vuelta a SDL una vez por cada refresco de pantalla.

En la compilación web `SDL_AppInit` no carga ninguna BIOS ni ningún cartucho. Espera a la página.

### Cargar el cartucho pronto

Un cartucho puede ocupar decenas de megabytes. Su fetch empieza en el paso 3, a la vez que la compilación del emulador, y la consola
no lo espera:

- `fetchCart` mantiene un pequeño registro, `{ bytes, done, coming }`, y muestra la barra de progreso. `follow` lee la respuesta
  trozo a trozo (`r.body.getReader()`) y cuenta bytes. El total sale de `Content-Length`; con una respuesta comprimida
  no es utilizable, y solo se muestra la cantidad recibida.
- Si la BIOS está puesta y el cartucho no (`!load.done && haveBios`), la página llama a
  `v32web_expect("/trace/game.v32")`. La consola se enciende con una ranura vacía marcada como en espera
  (`v32_expect_cart` en el núcleo), y se pone la tarjeta correspondiente a ese nombre.
- La BIOS se ejecuta, con logotipo y todo. Cuando busca el cartucho y no está, `v32_run_frame` devuelve
  `V32_NEEDS_CART`, no avanza nada, ni siquiera el reloj, y `emulate` en `main.c` activa `on_hold`.
- Cuando llegan los bytes, `v32web_insert` los entrega (`v32_cart_arrived`). El programa no puede saber que llegaron
  tarde: los fotogramas, el reloj y los números aleatorios son los de una consola que tenía el cartucho desde el principio.

`v32web_held()` vale 1 mientras la consola está parada; la página lo consulta para llevar la barra de progreso al centro de la
imagen. El depurador y el grabador se rechazan hasta que el cartucho está. Si no llega nunca,
`v32web_expect("")` retira la espera.

Un contador, `loads`, protege contra un fetch lento que termina después de que el visitante haya abierto otra cosa: cada carga
toma un número, y solo la última puede insertar.

## El sistema de archivos

El código C usa `fopen` y compañía. En un navegador no hay disco, así que Emscripten proporciona un sistema de archivos en memoria, con
un segundo tipo, **IDBFS**, cuyo contenido se puede copiar a IndexedDB y desde ella.

```text
/                              memory (MEMFS): gone when the page is closed
/trace/                        the cartridge in the console, debug files and sources, V32TRACE input
/trace/out/                    recordings
/keep/  or  /keep/NAME/        IDBFS mount point, one per drawer
/keep/.../cards/GAME.memc      memory cards
/keep/.../disks/               disk images
/keep/.../bios.v32             a BIOS the visitor dropped
/keep/.../devices.json         keyboard, mouse and channels chosen for each cartridge
/cards  -> /keep/.../cards     symbolic links, so that the C code has one path
/disks  -> /keep/.../disks
```

`NAME` es `data-storage`, o la carpeta de la página, con `/` escrita `%2F`. IDBFS da a su base de datos de IndexedDB el nombre del
punto de montaje, así que cada cajón es una base de datos propia (`/keep/%2F~ann%2Flab3%2F`).

`FS.syncfs(true, ...)` copia la base de datos a memoria, en `preRun` y otra vez (`renew`) antes de que entre otro cartucho. El otro sentido, `FS.syncfs(false, ...)`,
escribe los archivos cuya hora difiere y además **borra** lo que la base de datos tiene y la memoria no. Con dos pestañas sobre un mismo cajón, los archivos de la segunda pestaña serían exactamente eso. Por eso `keep()` en
`page.js` no lo llama: compara las horas por su cuenta, con las funciones propias de IDBFS `getLocalSet` y `getRemoteSet`, escribe lo que es más reciente en memoria, en una sola transacción, y no borra nada.

## Llamar a C desde la página

Un módulo WebAssembly exporta funciones, y su memoria es un gran array que JavaScript puede ver, como `Module.HEAPU8`.
JavaScript pasa números al otro lado; un puntero de C es un número, un desplazamiento dentro de ese array.

- `EMSCRIPTEN_KEEPALIVE` sobre una función de C la exporta e impide que el enlazador la elimine. En la compilación de escritorio está
  definida como nada, y las mismas funciones sirven allí al teclado.
- `Module.ccall(name, returnType, argTypes, args)` llama a una, convirtiendo cadenas: un argumento de tipo cadena se copia dentro del
  módulo mientras dura la llamada, un resultado `'string'` se lee hasta el NUL y se copia fuera.

`page.js` lo envuelve en una línea que deduce los tipos de los argumentos a partir de los valores:

```js
const call = (name, type, ...args) => Module.ccall(name, type, args.map(a => typeof a === 'string' ? 'string' : 'number'), args);
```

Los datos voluminosos pasan por `malloc` y el array del montón:

```js
  const p = Module._malloc(bytes.length);
  if (!p) return hint(tr('Not enough memory for this cartridge.'));
  Module.HEAPU8.set(bytes, p);
  const ok = call('v32web_insert', 'number', name, p, bytes.length);
  Module._free(p);
```

`Module.HEAPU8` se lee otra vez después de `_malloc` a propósito. La memoria puede crecer (`-sALLOW_MEMORY_GROWTH`), lo que sustituye
el array; no guardes una copia suya en una variable.

### Las funciones v32web_

Todas están en [host/main.c](../host/main.c), 26 en total.

| Función | Qué hace |
|---|---|
| `void v32web_language(const char *name)` | idioma de los textos del propio programa |
| `int v32web_insert(const char *name, const void *data, int size)` | una BIOS o un cartucho, distinguidos por su firma; enciende; 0 si no se puede usar |
| `void v32web_expect(const char *name)` | arrancar la BIOS mientras este cartucho está en camino; `""`: no va a llegar |
| `int v32web_held(void)` | 1: la BIOS está esperando el cartucho |
| `void v32web_button(int b, int down)` | un botón en pantalla, mando 1 |
| `const char *v32web_error(void)` | el último aviso, por ejemplo por qué falló una inserción |
| `void v32web_mute(int on)` | dejar de encolar sonido o volver a hacerlo |
| `double v32web_ms(void)` | milisegundos por fotograma, suavizados |
| `double v32web_fps(void)` | fotogramas ejecutados en el último segundo |
| `int v32web_recording(void)` | 1: hay una grabación V32TRACE en marcha |
| `void v32web_host_math(int yes)` | instrucciones de coma flotante del anfitrión |
| `int v32web_frames(void)` | fotogramas desde el encendido |
| `void v32web_keyboard(int port)` | v32kbd en el puerto 0 a 3, o -1 |
| `void v32web_mouse(int port)` | v32mouse igualmente |
| `int v32web_keyboard_port(void)` | dónde está el v32kbd, o -1 |
| `int v32web_mouse_port(void)` | dónde está el v32mouse, o -1 |
| `const char *v32web_channel(int n, const char *spec)` | poner un disco o un terminal en el canal n de v32dev, `""` para ninguno; devuelve qué está mal, o `""` |
| `int v32web_serial_put(int n, const uint8_t *data, int size)` | de la página al programa; devuelve cuántos bytes se aceptaron |
| `int v32web_serial_get(int n, uint8_t *data, int size)` | del programa a la página; devuelve cuántos bytes se entregaron |
| `int v32web_debug_state(void)` | 0 apagado, 1 ejecutando bajo el depurador, 2 detenido |
| `const char *v32web_debug_where(void)` | `main.c:12 in main`, o `""` |
| `void v32web_debug_line(const char *text)` | una orden de v32sim; se ignora salvo que esté detenido |
| `const char *v32web_debug_text(void)` | lo que ha dicho el depurador desde la última llamada |
| `void v32web_features(const char *list)` | qué órdenes están permitidas |
| `void v32web_fix_random(int n)` | semilla fija n y reloj fijo |
| `void v32web_command(int c)` | una orden por su letra, abajo |

Las letras de `v32web_command` son los atajos de teclado del escritorio en otra forma: `r` reiniciar, `d` panel de depuración, `p` pausa,
`n` un fotograma, `i` una instrucción, `b` continuar o detener el depurador, `x` next, `z` step, `g` finish, `e` fijar azar,
`t` grabación sí o no, `m` marcador, `k` y `u` mueven el teclado y el ratón al puerto siguiente, `f` pantalla completa,
`s` escalado suave. La función comprueba primero los bits de funciones, así que una función que una página deja fuera se le niega a su
tecla además de quedarse sin botón.

## El tiempo: quién se ejecuta cuándo

El emulador y la página comparten el único hilo. Por eso una función `v32web_` nunca se ejecuta con un fotograma a medias, y
no necesita cerrojos: cada callback se ejecuta hasta el final.

| Callback | Periodo | Hace |
|---|---|---|
| la iteración de SDL (`requestAnimationFrame`) | cada refresco de pantalla | ejecuta los fotogramas que tocan, encola sonido, dibuja |
| temporizador | 50 ms | texto y estado del depurador; bytes de los terminales en los dos sentidos |
| temporizador | 200 ms | la nota «Haz clic para oír»; el estado de espera de la barra de carga |
| temporizador | 1 s | estado de la traza, menús de dispositivos, fps |
| temporizador | 2 s | guardar la tarjeta y los discos si cambiaron |

`requestAnimationFrame` pide que lo llamen antes del siguiente repintado. Un navegador deja de llamarlo en una pestaña que no está
visible, así que un emulador oculto se queda parado. `emulate` en `main.c` ejecuta como mucho tres fotogramas por llamada para ponerse al día, y
vuelve a empezar tras un hueco largo en lugar de correr detrás.

## Sonido

SDL abre su flujo de audio en `SDL_AppInit`, y debajo hay un `AudioContext` del navegador. El navegador lo crea
**suspendido** hasta que el visitante haya interactuado con la página, para que las páginas no puedan hacer ruido nada más llegar. SDL no puede
forzarlo; la página lo despierta:

```js
const sound = () => { const s = window.Module.SDL3; return s && s.audioContext; };
const wake = () => { const a = sound(); if (a && a.state !== 'running') a.resume().catch(() => {}); };
for (const e of ['pointerdown', 'pointerup', 'keydown', 'touchend']) addEventListener(e, wake, true);
```

El tercer argumento `true` registra el manejador para la fase de **captura**: ve el evento cuando baja hacia su destino,
antes que cualquier manejador que pudiera detenerlo. Los botones de un mando de juegos no generan eventos, así que no pueden despertarlo.

`Module.SDL3.audioContext` no es una interfaz pública de SDL. Una versión nueva de SDL podría cambiarle el nombre; el síntoma sería una
página muda y ninguna nota «Haz clic para oír».

`data-play` resuelve el caso de la BIOS: `started()` espera un clic en un botón Jugar antes de insertar nada, así que el contexto
está despierto para el primer fotograma.

`sound()` en `main.c` entrega a SDL las 735 muestras estéreo de cada fotograma (44100 / 60). El reloj de la pantalla y el de la tarjeta de
sonido difieren ligeramente, así que el sonido se reproduce un poquito más rápido o más lento (`SDL_SetAudioStreamFrequencyRatio`, como mucho un 1 %) para que
haya siempre unos cuatro fotogramas en espera. Si aun así se agotan, eso es un corte: la página Carga del panel lo cuenta, y desde entonces espera un fotograma más.

## El mando táctil

El mando son once botones de HTML con los números de botón de la consola en `data-b`, que solo se muestran donde el puntero principal es un
dedo (`@media (pointer: coarse)` en el CSS, una condición que evalúa el navegador, como el preprocesador un `#if`).

```js
for (const b of box.querySelectorAll('[data-b]')) {
  const press = down => e => { e.preventDefault(); call('v32web_button', null, +b.dataset.b, down); };
  b.onpointerdown = press(1); b.onpointerup = b.onpointercancel = b.onpointerleave = press(0);
}
```

`preventDefault` impide la reacción propia del navegador al toque (desplazar, seleccionar texto). Los eventos «pointer» cubren
ratón, lápiz y dedo. `v32web_button` solo anota el estado en `touched[]`; `input()` lo combina con el teclado y el
mando físico una vez por fotograma, para el mando 1. Los números, de 0 a 10: izquierda, derecha, arriba, abajo, Start, A, B, X, Y, L, R.

El teclado necesita un ajuste más. SDL tomaría todas las teclas de la página; la indicación (*hint*)
`SDL_HINT_EMSCRIPTEN_KEYBOARD_ELEMENT` puesta a `#canvas` lo limita a los momentos en que el canvas tiene el foco, para que se pueda
teclear en la línea de entrada del depurador y en un terminal.

## Terminales y canales de v32dev

Un programa de v32 habla con discos y líneas serie a través de un buzón en la tarjeta de memoria
([v32io](https://github.com/wedge1020/v32io)). En el escritorio el otro extremo de un canal serie es stdin y stdout, o
un puerto TCP. Una página no tiene ninguno de los dos, así que el código de dispositivos (en `devices/devhost.c` de v32sim) tiene una tercera clase, `serial:host`:
el otro extremo es un par de buffers que el programa que lo incorpora lee y escribe.

```mermaid
flowchart LR
    prog[cartucho] <--> box[buzón en la tarjeta]
    box <-->|"cada fotograma"| buf["buffers del anfitrión en C"]
    buf <-->|"v32web_serial_put / get, cada 50 ms"| term["terminal: pre e input"]
```

- Hacia el programa, esperan en C hasta 16384 bytes; `v32web_serial_put` devuelve cuántos aceptó, y la página guarda
  el resto para la ronda siguiente.
- Hacia la página, se retienen 65536 bytes. Si nadie los lee, se descarta la mitad más antigua.
- La página mueve 4096 bytes cada vez a través de un buffer que reserva una sola vez.
- La salida se decodifica con `TextDecoder` en modo de flujo, que conserva los primeros bytes de un carácter UTF-8 partido entre
  dos rondas.
- El terminal solo muestra texto. Las secuencias de escape de color y de movimiento del cursor, los retornos de carro y las campanas se eliminan,
  el retroceso borra, y se conservan los últimos 100,000 caracteres. Una línea se envía al pulsar Intro.

¿Por qué consultar periódicamente en lugar de llamar a JavaScript cuando el programa escribe? El código C sigue sin saber nada de la página, la compilación de escritorio y la
web comparten el código de dispositivos, y con 50 ms una persona no lo nota.

Un disco es más sencillo: un archivo bajo `/disks`, que el código C lee y escribe directamente. `pageDevices` lo crea a partir del
`storage:FILE` de la página la primera vez (o todas las veces con `,ro`), y `keepCard` lo hace persistente.

## Las tarjetas de memoria en IndexedDB

La consola escribe la tarjeta en `/cards/GAME.memc` como lo haría en un escritorio: `own_card` en `main.c` elige la ruta y
crea una tarjeta en blanco (la firma `V32-MEMC` y 262,144 palabras a cero, 1,048,584 bytes) si no la hay. Eso es una escritura
en memoria. La página la hace duradera:

- cada 2 segundos `keepCard` compara las horas de modificación de la tarjeta y los discos con las del último guardado, y llama a
  `keep` si alguna se ha movido;
- hace lo mismo cuando la página pasa a estar oculta (`visibilitychange`), lo que incluye cerrarse. Un navegador no
  promete terminar el trabajo asíncrono de una página que se cierra, así que un guardado hecho en el último momento no es seguro.

**Guardar tarjeta** lee el archivo y lo entrega como descarga: un `Blob` (bytes en memoria), una dirección para él
(`URL.createObjectURL`) y un clic sintético en un enlace con el atributo `download`. **Cargar tarjeta** comprueba la firma y
el tamaño, escribe el archivo, sincroniza y reinicia. IndexedDB también se puede inspeccionar en las herramientas para desarrolladores, en Storage o
Application.

## El panel del depurador

El depurador es el propio código de v32sim, enlazado en el módulo. La página es solo su terminal.

- `v32web_command('b')` entra en él (detenido) o, una vez dentro, detiene y continúa. Mientras está activo, `emulate` llama a
  `v32dbg_run_frame` en lugar de `v32_run_frame`.
- Lo que imprime el depurador se recoge en C (`hear`). `v32web_debug_text` lo entrega y vacía lo recogido.
- `debugChanged` pide el texto y el estado, muestra u oculta el panel, y habilita la línea de entrada solo en el estado 2. Se ejecuta
  desde el temporizador de 50 ms y después de cada orden.
- Una línea tecleada va a `v32web_debug_line`. La línea guarda un historial (flechas arriba y abajo); F9 y F10 funcionan en ella.
- La salida se recorta a 200,000 caracteres.

Un punto de interrupción que se alcanza mientras el programa corre lo advierte el temporizador. Nada en C llama a la página.

Para los nombres y las líneas de código fuente el depurador abre archivos que están junto al cartucho, y por eso el cartucho se inserta como
`/trace/game.v32` y los archivos de `data-debug` se escriben en `/trace`. El [capítulo 15](15-the-debugger.es.md) explica cómo usarlo.

## Trazas

El grabador V32TRACE ([v32sim](https://github.com/wedge1020/v32sim)) es para cartuchos hechos por un traductor que escribe
un `.v32trace.meta` y un archivo `.labels.txt`. **Grabar traza** pide los dos si la página no los tiene, los coloca
en `/trace` con el nombre del cartucho y llama a `v32web_command('t')`. `trace_folder("/trace/out/")` fijó el
destino al arrancar. Cuando la grabación termina (con el botón o F7), `traceChanged` advierte el cambio de
`v32web_recording` y descarga cada archivo `*_latest.*` de `/trace/out`. F8 pone un marcador.

## window.v32emu, para otras páginas

Una página que quiera algo más que un emulador, el IDE por ejemplo, lo maneja a través de este objeto, definido al final de
`page.js`.

| Miembro | |
|---|---|
| `box` | el elemento del emulador |
| `ready()` | una promesa, resuelta cuando se puede cargar un cartucho |
| `bioses()` | verdadero una vez que hay una BIOS |
| `load(name, bytes, extra)` | vacía `/trace`, escribe allí `extra` (`{ name: Uint8Array }`, los archivos del depurador) e inserta el cartucho |
| `debug.changed` | se le asigna una función que se llama con 0, 1 o 2 cuando cambia el estado. Sustituye a la costumbre del panel de tomar el foco |
| `debug.state()`, `debug.where()` | como las funciones de C |
| `debug.open()` | entrar en el depurador, detenido, si está apagado |
| `debug.stop()` | detener un programa en ejecución |
| `debug.say(line)` | ejecutar una orden como si se tecleara: ella y la respuesta aparecen en el panel |
| `debug.ask(line)` | ejecutar una orden y **devolver** su respuesta, sin mostrársela a nadie. Solo con el programa detenido |
| `debug.key(c)` | una letra de orden: `b`, `x`, `z`, `g` |

`ask` funciona gracias al hilo único: primero recoge el texto pendiente, envía la línea y lee la respuesta dentro de un mismo
callback, así que el temporizador de 50 ms no puede llevarse el texto entretanto.

### Un ejemplo resuelto

Una página que toma del disco del visitante el cartucho y los archivos de depuración de un estudiante, lo detiene en una línea e informa. No se
sube nada a ningún sitio. El cartucho se compiló aquí con `v32cc -g` y `v32as -g` a partir de un `main.c` cuya línea 13 está dentro del bucle
principal y que tiene un array local `digits`.

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Grade one cartridge</title>
<p><input type="file" id="pick" accept=".v32,.debug,.vars,.sym,.c" multiple></p>
<pre id="report">Choose game.v32, its .debug, .vars and .sym files and main.c.</pre>
<div data-v32emu data-features="restart,sound,debugger" data-storage="grading" data-fixed-rng></div>
<script src="/v32emu/embed.js"></script>
<script>
const report = document.getElementById('report');
document.getElementById('pick').onchange = async event => {
  const files = {};
  for (const f of event.target.files) files[f.name] = new Uint8Array(await f.arrayBuffer());
  const cart = Object.keys(files).find(n => n.endsWith('.v32'));
  if (!cart) return;

  await v32emu.ready();
  await v32emu.load(cart, files[cart], files);
  v32emu.debug.changed = state => {
    if (state !== 2) return;                              // 2: detenido
    report.textContent = 'stopped at ' + v32emu.debug.where() + '\n'
      + v32emu.debug.ask('backtrace')
      + v32emu.debug.ask('locals');
  };
  v32emu.debug.open();                                    // empieza detenido
  v32emu.debug.ask('break main.c:13');
  v32emu.debug.say('continue');
};
</script>
```

Tras elegir los archivos el informe dice (la línea larga la acorta el propio v32sim):

```text
stopped at main.c:13 in main
#0  main (main.c:13)
#1  ?? [0x20000002]
#2  ?? [0x10000008]
[2000022B] 4E 00 00 00 MOV   R0,              0xFF000000
[2000022C] FF 00 00 00 
digits = {49, 0, 268436030, 311, 162, 320, 181, 311, 162, 32, 8, 20, 10, 182, 1, 201, ... (20 words)}    (int[20], BP-20)
[2000022B] 4E 00 00 00 MOV   R0,              0xFF000000
[2000022C] FF 00 00 00 
```

La instrucción que aparece bajo cada respuesta es lo que v32sim muestra por sí mismo en una parada. Tres cosas que copiar de aquí:

- `debugger` está en `data-features`. Sin ella `open()` no hace nada en absoluto, porque el lado C rechaza la orden.
- `open()` justo después de `load` detiene la consola antes de su primer fotograma, así que no se puede pasar por alto un punto de interrupción.
- `data-fixed-rng` hace que la misma entrega dé el mismo informe.

El cartucho es un programa de un estudiante. Se ejecuta dentro de la consola emulada, que se ejecuta dentro del aislamiento del navegador; no
llega ni a tus archivos ni a la página.

## Añadir un botón y su función de C

La tarea: un botón **Guardar imagen** (*Save picture* en el código) que descargue la pantalla como PNG.

No se puede hacer bien solo en JavaScript: SDL dibuja el canvas con la tarjeta gráfica, y su contenido no se conserva
para leerlo después. El núcleo tiene la imagen en memoria (`v32_framebuffer`, 640 x 360, cuatro bytes por píxel, el rojo
primero), así que C da a la página la dirección. En `host/main.c`, entre las demás funciones `v32web_`:

```c
EMSCRIPTEN_KEEPALIVE const void *v32web_picture(void) { return v32_framebuffer(); }
```

En `web/page.js`, tres cambios. Añade el nombre a la lista de funciones, para que las páginas puedan dejarlo fuera:

```js
const all = ['open', 'reload', 'restart', 'panel', 'random', 'trace', 'fullscreen', 'sound', 'card', 'devices', 'debugger', 'status', 'pad', 'language', 'picture'];
```

Añade el botón dentro de `<nav>`, antes de Guardar tarjeta:

```js
  ${button('picture', 'picture', tr('Save picture'), tr('The screen, to a .png file'))}
```

Y su acción, entre los demás controles:

```js
click('picture', () => {
  if (!cardName) return;                               // todavía no hay cartucho
  const at = call('v32web_picture', 'number') >>> 0;   // una dirección en la memoria del módulo
  const pixels = new Uint8ClampedArray(Module.HEAPU8.slice(at, at + 640 * 360 * 4).buffer);
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;      // el cuarto byte no es un alfa
  const c = document.createElement('canvas'); c.width = 640; c.height = 360;
  c.getContext('2d').putImageData(new ImageData(pixels, 640, 360), 0, 0);
  c.toBlob(async b => download(stem(cardName) + '.png', new Uint8Array(await b.arrayBuffer())));
  canvas.focus();
});
```

Notas sobre esas líneas:

- `>>> 0` lee el número como sin signo. Un puntero por encima de 2 GB llegaría si no como negativo, y el módulo puede crecer hasta
  4 GB.
- `slice` copia. Si no, la vista cambiaría con el fotograma siguiente, e `ImageData` quiere un array propio.
- El canvas nuevo nunca se pone en la página; solo se usa como codificador de PNG.
- `click` no hace nada si las funciones de la página dejaron el botón fuera.

Los dos textos nuevos necesitan sus traducciones en `lang/page.es.json` y `lang/page.fr.json`, o aparecen en inglés y
la comprobación protesta:

```text
"Save picture": "Guardar imagen",
"The screen, to a .png file": "La pantalla, a un archivo .png",
```

```text
"Save picture": "Enregistrer l'image",
"The screen, to a .png file": "L'écran, dans un fichier .png",
```

```sh
$ make langcheck          # antes de añadir las dos líneas, informaba para cada idioma:
page.es.json: 2 of 72 texts have no translation
$ make web V32SIM=../v32sim
```

No hace falta cambiar el Makefile: `EMSCRIPTEN_KEEPALIVE` exporta la función, y `embed.js` se vuelve a generar porque `main.c` y
`page.js` están entre sus prerrequisitos. Compilado así y pulsado en Chromium con un cartucho en marcha, el botón guardó
`game.png`, de 640 x 360, con el texto del programa. (El cambio no está en el repositorio.)

Para que quede completo habría que añadir además el nombre a las listas de funciones de [docs/WEB.md](../docs/WEB.es.md) y de la ayuda de
`tools/v32page.py`.

## El estilo

`page.js` añade su hoja de estilo al final del `<head>` del documento cuando se ejecuta, limitada a la clase `v32emu`. Los
colores son **propiedades personalizadas** de CSS, variables que leen las demás reglas:

| Propiedad | Se usa para |
|---|---|
| `--ground` | el fondo |
| `--line` | los bordes |
| `--text`, `--dim` | el texto, el texto secundario |
| `--mark` | los contornos de foco, el botón principal, la barra de progreso |

Cuando dos reglas CSS coinciden igual de bien, gana la posterior, y las del emulador van después de las tuyas. Así que escribe las tuyas más
específicas repitiendo la clase:

```html
<style>
.v32emu.v32emu { --mark: #7cf; }
.v32emu.v32emu nav { justify-content: center; }
</style>
```

| Selector | Elemento |
|---|---|
| `.screen` | la imagen y lo que hay sobre ella (`.start`, `.loading`, `.quiet`) |
| `nav`, `.status` | la fila de botones, el texto de fps |
| `.pad` | el mando táctil |
| `.devices` | los menús de dispositivos |
| `.terminal`, `.debugger` | los terminales y el panel del depurador (que tiene las dos clases) |
| `.v32emu.whole` | una página que el emulador llena (`data-whole`) |

Sin `whole`, la imagen mantiene una forma de 16:9 en el ancho que se le da, así que pon el `<div>` dentro de un padre más estrecho para hacerla
más pequeña. El canvas se escala con `image-rendering: pixelated`, así que los píxeles mantienen sus bordes rectos.

## Pruébalo

1. En una página en marcha, abre la consola del navegador (F12) y teclea
   `Module.ccall('v32web_frames', 'number', [], [])` dos veces, con un segundo de diferencia. El número crece en unos 60.
2. `Module.FS.readdir('/cards')` lista las tarjetas de este cajón. `await indexedDB.databases()` muestra la base de datos que lleva el nombre de
   la carpeta de la página.
3. Sirve un cartucho grande, limita la velocidad de la red en las herramientas para desarrolladores (pestaña Network) y cárgalo con
   `data-bios="StandardBios.v32"`. El logotipo se reproduce mientras la barra cuenta, y después la imagen espera con la barra en el centro.
4. Teclea en la consola `v32emu.debug.open()` y después `v32emu.debug.ask('help')`. La segunda devuelve la ayuda del depurador
   como cadena.
5. Añade el botón Guardar imagen, compila y guarda una imagen. Después abre una página con `data-features="-picture"`: el botón
   ha desaparecido.

Anterior: [Desplegarlo en un servidor](08-deploying.es.md) · Arriba: [Índice](README.es.md) · Siguiente: [El IDE: compilarlo y trabajar en él](10-the-ide.es.md)
