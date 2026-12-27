[English](06-emscripten.md) | **Español** | [Français](06-emscripten.fr.md)

# 6. Emscripten, un compilador de C para el navegador

Emscripten convierte C y C++ en WebAssembly, junto con el JavaScript que un módulo WebAssembly necesita para hacer cualquier cosa. Este capítulo empieza desde cero: qué hay en la cadena de herramientas, cómo instalar una versión fija, qué sale de ella, cómo se llaman C y JavaScript entre sí, qué hace las veces de los archivos, los procesos y el bucle principal, qué hace cada opción de enlazado de v32emu y cómo depurar el resultado. Termina con una pequeña biblioteca en C y una página que la usa.

Da por sabido el vocabulario del [capítulo 5](05-the-browser-as-a-platform.es.md): módulo, instancia, memoria lineal, promesa, origen, IndexedDB. Las salidas que se muestran son de Emscripten 4.0.9 en Linux x86-64.

## Contenido

- [Qué es](#qué-es)
- [Instalarlo](#instalarlo)
  - [El emsdk con versión fija](#el-emsdk-con-versión-fija)
  - [El paquete de la distribución](#el-paquete-de-la-distribución)
  - [La caché y Node](#la-caché-y-node)
- [Hola, mundo](#hola-mundo)
  - [En Node](#en-node)
  - [En el navegador](#en-el-navegador)
- [Un compilador cruzado para make, autotools y cmake](#un-compilador-cruzado-para-make-autotools-y-cmake)
- [Llamar a C desde JavaScript](#llamar-a-c-desde-javascript)
- [Llamar a JavaScript desde C](#llamar-a-javascript-desde-c)
- [El sistema de archivos](#el-sistema-de-archivos)
- [Lo que falta: procesos y bloqueo](#lo-que-falta-procesos-y-bloqueo)
- [El bucle principal es un callback](#el-bucle-principal-es-un-callback)
- [Las opciones que usa v32emu](#las-opciones-que-usa-v32emu)
  - [Memoria](#memoria)
  - [Forma de la salida](#forma-de-la-salida)
  - [La vida del programa](#la-vida-del-programa)
  - [Lo que JavaScript puede alcanzar](#lo-que-javascript-puede-alcanzar)
  - [Dónde se ejecuta, y los archivos](#dónde-se-ejecuta-y-los-archivos)
  - [Generación de código](#generación-de-código)
- [Coma flotante y determinismo](#coma-flotante-y-determinismo)
- [Depuración](#depuración)
- [Un ejemplo completo: una biblioteca y su página](#un-ejemplo-completo-una-biblioteca-y-su-página)
- [Pruébalo](#pruébalo)

## Qué es

`emcc` es un programa conductor, como `gcc`, que coordina estas partes:

| Parte | Función |
|---|---|
| **clang** | compila C a archivos objeto para el destino `wasm32-unknown-emscripten` |
| **wasm-ld** (lld) | enlaza objetos y archivos de biblioteca en un solo `.wasm` |
| **Binaryen** (`wasm-opt`) | optimiza y reescribe el módulo enlazado |
| una **libc** | musl, con libc++ y compiler-rt, compiladas para wasm |
| **código de enlace en JavaScript** (*glue*) | carga el módulo y le suministra sus importaciones: el papel que en nativo hacen el núcleo y `crt0` |
| scripts de Python | el propio conductor y herramientas como `emar`, `emmake`, `emcmake` |

El destino es una máquina de 32 bits: `int`, `long` y los punteros ocupan 4 bytes, `long long` 8, el orden de bytes es *little-endian* y `char` tiene signo por defecto. El código que da por hechos punteros de 64 bits o un `long` de 8 bytes se rompe aquí primero.

El código de enlace es lo que distingue a Emscripten de un simple `clang --target=wasm32`. Un módulo por sí solo no puede imprimir. El código de enlace implementa las pocas «llamadas al sistema» que hace la libc (`fd_write` para `printf`, un sistema de archivos para `fopen`) y convierte las llamadas de SDL u OpenGL en llamadas a canvas, WebAudio y WebGL.

## Instalarlo

### El emsdk con versión fija

**emsdk** es el instalador propio de Emscripten: un repositorio git con un script que descarga en su propio directorio un conjunto concordante de clang, Binaryen, Node y Emscripten. Sin root, nada fuera de ese directorio.

```sh
git clone https://github.com/emscripten-core/emsdk
cd emsdk
./emsdk install 4.0.9
./emsdk activate 4.0.9
. ./emsdk_env.sh                 # en cada intérprete de órdenes nuevo
emcc --version
```

Indica una versión. `install latest` te da lo más nuevo que haya ese día (`./emsdk list` muestra las opciones), y Emscripten cambia valores por defecto y elimina ajustes de una versión a otra. v32emu se compiló con **4.0.9**; el proyecto pide 4.0 o posterior, y 4.0.9 es lo que se probó.

`activate` escribe `emsdk/.emscripten`, el archivo de configuración que dice dónde están clang, Binaryen y Node. `emsdk_env.sh` pone las herramientas en el `PATH` y define `EMSDK` en el intérprete de órdenes actual, como al activar un entorno virtual de Python. Pon la línea en el archivo de arranque de tu intérprete solo si quieres que `emcc` sea siempre este.

> [!NOTE]
> Las descargas vienen de los servidores de almacenamiento de Google, a los que la máquina usada para este capítulo no podía llegar, así que las órdenes `emsdk install` de arriba **no se ejecutaron aquí**. Las salidas que siguen son de Emscripten 4.0.9 empaquetado por conda-forge. Es el mismo compilador; las rutas cambian.

### El paquete de la distribución

Ubuntu 24.04 tiene `apt install emscripten`, versión **3.1.6**. Es demasiado antigua para SDL3: CMake configura SDL 3.4.22 sin rechistar, y la compilación se detiene después.

```text
SDL/src/main/emscripten/SDL_sysmain_runapp.c:29:23: error: expected identifier
EM_JS_DEPS(sdlrunapp, "$dynCall,$stringToNewUTF8");
```

Además es peligroso cuando los dos están instalados: se encuentra `/usr/bin/emcc` siempre que no se haya cargado el entorno de emsdk en ese intérprete de órdenes. `which emcc` y `emcc --version` van primero en cualquier diagnóstico. La configuración del paquete define además `FROZEN_CACHE`, así que se niega a compilar bibliotecas en una caché propia.

### La caché y Node

La biblioteca de C no se entrega compilada en todas sus variantes. Se compila la primera vez que un enlazado la necesita, y se guarda en la **caché** (`upstream/emscripten/cache` en un emsdk; `EM_CACHE` indica otro directorio). Por eso el primer `hello world` con la caché vacía dice:

```text
cache:INFO: generating system library: sysroot/lib/wasm32-emscripten/libc.a... (this will be cached in ...)
system_libs:INFO: compiled 1044 inputs in 18.38s
```

Esto vuelve a ocurrir con las variantes de depuración, de *sanitizers* y otras. Si vas a lanzar varias compilaciones en paralelo en una instalación nueva, ejecuta antes una compilación pequeña, o precompila con `embuilder build libc`.

Partes del compilador son JavaScript y se ejecutan bajo **Node**, un motor de JavaScript para la línea de órdenes. `NODE_JS`, en la configuración, dice cuál. El mismo Node puede ejecutar los programas que compiles, y así es como las pruebas de v32emu ejecutan la compilación de WebAssembly sin navegador (`make test WEB=1`; la variable `NODE` del Makefile elige el binario).

## Hola, mundo

```c
#include <stdio.h>
int main(int argc, char **argv)
{
    printf("hello from C, %d argument(s), a pointer is %zu bytes\n", argc - 1, sizeof argv);
    return 0;
}
```

Es [`examples/emcc/hello.c`](examples/emcc/hello.c).

### En Node

```text
$ emcc -O2 hello.c -o hello.js
$ ls -l hello.js hello.wasm
-rw-r--r-- 1 ... 11052 ... hello.js
-rwxr-xr-x 1 ... 6595 ... hello.wasm
$ node hello.js a b
hello from C, 2 argument(s), a pointer is 4 bytes
```

El sufijo del nombre de salida elige qué se genera:

| `-o` | Archivos | Para |
|---|---|---|
| `x.js` | `x.js` (código de enlace) y `x.wasm` | Node, o una página propia |
| `x.html` | `x.html`, `x.js`, `x.wasm` | un vistazo rápido en un navegador: una página generada con un cuadro de texto para la salida |
| `x.wasm` | el módulo solo | anfitriones que suministran ellos las importaciones |
| `x.o` con `-c` | un archivo objeto de wasm | enlazar más tarde |

### En el navegador

```sh
emcc -O2 hello.c -o hello.html
python3 -m http.server 8000 --bind 127.0.0.1     # abre http://127.0.0.1:8000/hello.html
```

Hay que servirlo: el código de enlace obtiene `hello.wasm` con fetch, y una página abierta desde el disco no puede hacerlo. El `printf` aparece en el cuadro de texto de la página y en la consola. v32emu nunca usa el HTML generado; enlaza un `.js` y escribe su propia página.

## Un compilador cruzado para make, autotools y cmake

Trátalo como cualquier cadena de compilación cruzada: otro `CC` y otro `AR`.

| Nativo | Emscripten |
|---|---|
| `cc`, `c++` | `emcc`, `em++` |
| `ar`, `ranlib` | `emar`, `emranlib` |
| `make` | `emmake make` |
| `./configure` | `emconfigure ./configure` |
| `cmake -S src -B build` | `emcmake cmake -S src -B build` |

`emmake` ejecuta su orden con `CC`, `AR`, `RANLIB` y lo demás definidos en el entorno. Con un Makefile de tres líneas que usa `$(CC)` y `$(AR)`:

```text
$ emmake make
.../emcc    -c -o m.o m.c
.../emcc    -c -o l.o l.c
.../emar rcs libl.a l.o
.../emcc -o app.js m.o libl.a
```

Un Makefile que asigna `CC = gcc` no hace caso del entorno; pasa en su lugar `make CC=emcc AR=emar`, que es lo que hace el Makefile de v32emu cuando compila la biblioteca de v32sim. Usa `emar` para los archivos de biblioteca: escribe el índice de símbolos que lee `wasm-ld`.

`emcmake` pasa a CMake un archivo de *toolchain*; [tools/sdl3-web.sh](../tools/sdl3-web.sh) es un uso real y breve. `emconfigure` hace lo mismo para scripts del estilo de autotools (aquí no se ha usado). Se aplica la trampa habitual de la compilación cruzada: una compilación que compila un generador y después lo ejecuta necesita compilar el generador con el compilador del **anfitrión**. Los archivos objeto son wasm, así que un `.o` nativo antiguo que quede en el árbol da un error de enlazado sobre un tipo de archivo desconocido.

## Llamar a C desde JavaScript

El enlazador elimina lo que `main` no alcanza, y los nombres de C no son visibles desde JavaScript a menos que se pida. Hay dos formas de pedirlo.

```c
#include <emscripten.h>
EMSCRIPTEN_KEEPALIVE int twice(int x) { return 2 * x; }     // conservarla y exportarla
```

o al enlazar, `-sEXPORTED_FUNCTIONS=_length,_malloc,_free`. Allí y en JavaScript los nombres llevan un guion bajo delante (`_twice`).

Una función exportada solo recibe y devuelve números. Un puntero es un número: un desplazamiento dentro de la memoria lineal. Así que una cadena o un buffer hay que copiarlos antes a esa memoria:

```js
const p = Module._malloc(bytes.length);           // sitio, del propio malloc de C
Module.HEAPU8.set(bytes, p);                      // HEAPU8: un Uint8Array sobre toda la memoria lineal
Module.ccall('use', null, ['number', 'number'], [p, bytes.length]);
Module._free(p);
```

`ccall(name, returnType, argTypes, args)` es una comodidad sobre `Module._name(...)`: con el tipo `'string'` copia la cadena a la pila de C mientras dura la llamada, y convierte de vuelta un `char *` devuelto.

```text
ccall("twice", "number", ["number"], [21])      -> 42
ccall("length", "number", ["string"], ["héllo"]) -> 6      (UTF-8: é is two bytes)
```

`ccall` es un **método del runtime**, parte del código de enlace, y también queda fuera a menos que se pida con `-sEXPORTED_RUNTIME_METHODS=ccall`. Con `-sASSERTIONS`, usar uno que quedó fuera lo dice:

```text
Aborted('ccall' was not exported. add it to EXPORTED_RUNTIME_METHODS (see the Emscripten FAQ))
```

Dos trampas. Una vista `HEAPU8` se sustituye cuando la memoria crece, así que lee `Module.HEAPU8` después de la llamada que pueda reservar memoria, y no la guardes en una variable. Y el módulo no está listo cuando el script se ha cargado: la compilación es asíncrona. No llames a nada antes de `onRuntimeInitialized`, o usa `MODULARIZE` y `await`.

La página de v32emu hace exactamente esto en `insert()` de [web/page.js](../web/page.js): `_malloc`, `HEAPU8.set`, `ccall('v32web_insert', ...)`, `_free`. Todas las funciones que llama se llaman `v32web_*` y están marcadas con `EMSCRIPTEN_KEEPALIVE` en [host/main.c](../host/main.c), donde la compilación de escritorio define la macro como nada.

## Llamar a JavaScript desde C

`EM_ASM` pone sentencias de JavaScript en mitad de una función de C; `EM_ASM_INT` devuelve un valor desde ellas. host/main.c lo usa una vez, para preguntar al documento algo que SDL no sabe:

```c
    return SDL_GetWindowRelativeMouseMode(window) && EM_ASM_INT({ return document.pointerLockElement ? 1 : 0; });
```

`EM_JS` declara una función de C entera cuyo cuerpo es JavaScript. [`examples/emcc/crc.c`](examples/emcc/crc.c):

```c
EM_JS(void, report, (int percent), { Module.onProgress?.(percent); });
```

Son el ensamblador en línea del navegador: el texto se pega en el código de enlace, el compilador no lo comprueba, y `$0`, `$1` o los nombres de los parámetros llevan los argumentos.

Una llamada a JavaScript se ejecuta en el mismo hilo, dentro de la llamada de C. Si cambia la página, no se repinta nada hasta que C haya retornado al bucle de eventos. Una barra de progreso movida desde un bucle largo de C en el hilo principal nunca avanza; ejecuta el módulo en un worker y envía mensajes.

## El sistema de archivos

`open`, `read` y `fopen` de la libc funcionan sobre un sistema de archivos que el código de enlace implementa en JavaScript. Está en memoria, empieza casi vacío y desaparece cuando desaparece la página. Los *backends* se eligen montándolos:

| Backend | Dónde están los bytes | Sobrevive a una recarga | Necesita |
|---|---|---|---|
| **MEMFS** | en memoria; el de `/` por defecto | no | nada |
| **IDBFS** | en memoria, copiados a IndexedDB y desde ella cuando se pide | sí, tras `syncfs` | `-lidbfs.js` |
| **NODERAWFS** | el disco real, a través de Node | sí | `-sNODERAWFS`, solo Node |

`IDBFS` no es un disco. Es MEMFS más una orden que lo sincroniza con una base de datos: `FS.syncfs(true, done)` carga en memoria los archivos guardados, `FS.syncfs(false, done)` guarda lo que hay en memoria. Ambas son asíncronas. Olvida la segunda y los datos se pierden al recargar; llama a `main` antes de que la primera haya terminado y el programa no encuentra ningún archivo. La página resuelve el segundo problema con una **dependencia de arranque** (*run dependency*), un contador que retiene `main` ([web/page.js](../web/page.js), en `preRun`):

```js
    FS.mkdirTree(keepAt); FS.mount(IDBFS, {}, keepAt);
    Module.addRunDependency('keep');
    FS.syncfs(true, err => {
      ...
      Module.removeRunDependency('keep');
    });
```

Desde C no hay nada especial: la tarjeta de memoria se escribe con llamadas de archivo corrientes en `/cards/`, y `keepCard()` en page.js compara las marcas de tiempo cada dos segundos, y cuando la pestaña se oculta, y llama a `keep()` cuando alguna ha cambiado. `keep()` no usa `syncfs(false)`: eso además borra de la base de datos lo que esta pestaña no tiene, y puede que otra pestaña lo haya puesto allí ([capítulo 9](09-inside-the-page.es.md)).

Para entregar archivos con el programa, `--preload-file` los pone en un archivo `.data` aparte y `--embed-file dir@/path` los mete en el módulo. v32emu no hace ninguna de las dos cosas; la página lleva ella misma la BIOS y la entrega como bytes.

> [!IMPORTANT]
> `--embed-dir`, en la compilación del IDE, es otra cosa con un nombre parecido. Es la ruta de búsqueda de clang para la directiva `#embed` de C23, que pega los bytes de un archivo en un array en tiempo de compilación. No añade nada al sistema de archivos. v32lua lleva así su *runtime* ([tools/luaruntime.py](../tools/luaruntime.py) escribe las líneas `#embed`).

## Lo que falta: procesos y bloqueo

```c
pid_t p = fork();
printf("fork: %d, %s\n", (int)p, p < 0 ? strerror(errno) : "");
```

```text
fork: -1, Function not implemented
```

Compila y enlaza, y falla al ejecutarse. Lo mismo vale para `exec` y las tuberías entre programas. Un conductor de compilador que ejecute otros programas necesita cambios. El IDE compila v32csharp y V32BASIC, que arrancan v32cc cuando terminan, con `-Dfork=ide_fork -Dexecvp=ide_execvp -Dwaitpid=ide_waitpid`, e [ide/handover.c](../ide/handover.c) escribe la línea de órdenes en un archivo para que JavaScript la ejecute después. No se edita ningún fuente de las herramientas.

La entrada bloqueante es la otra ausencia. El hilo de la página no puede esperar ([capítulo 5](05-the-browser-as-a-platform.es.md#por-qué-nada-puede-bloquear)), así que un `scanf` en una página pregunta con el diálogo modal del navegador (`window.prompt`), que no es interfaz alguna. Bajo Node, la entrada estándar desde una tubería funciona. A un programa interactivo hay que darle la vuelta: JavaScript llama a una función de C con cada línea. Eso es `debug_line()` en host/main.c para el depurador.

## El bucle principal es un callback

Un programa en C con `while (running) { ... }` nunca retornaría al navegador. La respuesta de Emscripten es entregar el cuerpo del bucle:

```c
static void frame(void)
{
    if (++frames == 3) { puts("three frames, stopping"); emscripten_cancel_main_loop(); }
}
int main(void)
{
    emscripten_set_main_loop(frame, 60, 0);
    puts("main returns");
    return 0;
}
```

```text
main returns
three frames, stopping
```

Con 0 como segundo argumento las llamadas siguen a `requestAnimationFrame`, que es lo que quiere un juego. `main` retorna y el programa sigue vivo. El estado que estaba en las variables locales de `main` tiene que pasar a ser estático o pasarse de un lado a otro (`emscripten_set_main_loop_arg`).

SDL3 ofrece la misma forma de manera portable, y v32emu la usa, así que en el código fuente no hay ningún `emscripten_set_main_loop`. Con `#define SDL_MAIN_USE_CALLBACKS 1` escribes cuatro funciones:

| Función | Se llama | v32emu hace |
|---|---|---|
| `SDL_AppInit` | una vez | opciones, ventana, textura, audio |
| `SDL_AppEvent` | por cada evento | teclas, ratón, mandos, archivos soltados |
| `SDL_AppIterate` | una vez por refresco de pantalla | ejecutar los fotogramas que tocan, dibujar |
| `SDL_AppQuit` | al final | cerrar la traza, apagar |

En el escritorio SDL pone el `main` con el bucle; en un navegador registra por ti el bucle principal de Emscripten.

## Las opciones que usa v32emu

`-sNAME=VALUE` es un **ajuste** (*setting*) del código de enlace de JavaScript y del enlazado; `-sNAME` solo significa 1. Los ajustes pertenecen a la orden de enlazado (unos pocos, como las opciones de generación de código, también a la de compilación). Las listas son `WEBC`, `WEBL`, `PAGEL` y `TOOLF` en el [Makefile](../Makefile). `WEBL` es común a la página y al programa sin interfaz, `PAGEL` añade las de la página, `TOOLF` es para las herramientas del IDE.

### Memoria

| Opción | Qué hace | Sin ella |
|---|---|---|
| `-sINITIAL_MEMORY=64MB` | memoria lineal al arrancar (32 MB para las herramientas del IDE) | 16 MB; entonces tiene que crecer mientras se carga una ROM grande |
| `-sALLOW_MEMORY_GROWTH` | `malloc` puede ampliar la memoria | la memoria es fija, y quedarse sin ella aborta el programa |
| `-sMAXIMUM_MEMORY=4GB` | el techo del crecimiento; 4 GB es todo un espacio de 32 bits | el techo son 2 GB |
| `-sSTACK_SIZE=1MB` | la pila de C (4 MB para las herramientas) | **64 KB**, y el desbordamiento no se detecta |

El efecto de una memoria fija, con un programa que reserva 8, 16, 32 MB y así sucesivamente:

```text
8 MB ok
16 MB ok
Aborted(OOM)
```

Con crecimiento llega a 256 MB. Con crecimiento y `-sMAXIMUM_MEMORY=128MB`, `malloc` devuelve `NULL` a los 128 MB y el programa puede decirlo.

La pila merece una advertencia. Está en la memoria lineal, no hay páginas de guarda, y 64 KB por defecto es diminuto para los criterios de Linux (8 MB). Una recursión que usa 80 KB de ella se compiló de tres maneras:

```text
-O2                              before: hello
                                 RuntimeError: table index is out of bounds
-O1 -sSTACK_OVERFLOW_CHECK=2     Aborted(stack overflow (Attempt to set SP to 0x00010b60,
                                 with stack limits [0x00010b90 - 0x00020b90]). ...)
-O2 -sSTACK_SIZE=1MB             before: hello
                                 after: hello
```

La primera ejecución sobrescribió datos estáticos situados bajo la pila, entre ellos algo que `printf` necesitaba, y murió lejos de la causa.

### Forma de la salida

| Opción | Qué hace | Sin ella |
|---|---|---|
| `-sSINGLE_FILE` | el `.wasm` va dentro del `.js`, en base64 | dos archivos, que deben viajar juntos y obtenerse con fetch (así que no desde el disco) |
| `-sMODULARIZE` | el `.js` define una función fábrica que devuelve una promesa de una instancia nueva | el script ejecuta una sola instancia, al cargarse, en el objeto global `Module` |
| `-sEXPORT_NAME=V32CC` | el nombre de la fábrica | `Module`; seis herramientas en una página chocarían |

```js
const make = require("./m.js");
const a = await make(), b = await make({ print: t => console.log("b says:", t) });
a.callMain(["x"]); b.callMain(["x", "y"]);
```

```text
hello from C, 1 argument(s), a pointer is 4 bytes
b says: hello from C, 2 argument(s), a pointer is 4 bytes
```

El objeto que se pasa a la fábrica se convierte en el módulo: así se le dan `print`, `preRun`, `canvas` e `instantiateWasm`. La página del emulador no usa `MODULARIZE`; hay un solo emulador, configurado mediante `window.Module` antes de que se ejecute su código.

### La vida del programa

| Opción | Qué hace | Sin ella |
|---|---|---|
| `-sINVOKE_RUN=0` | `main` no se llama al cargar; llamas tú a `callMain(args)` | `main` se ejecuta una vez, sin argumentos, antes de que puedas colocar los archivos |
| `-sEXIT_RUNTIME` | retornar de `main` termina el runtime de C: se ejecutan los manejadores de `atexit` y se vacía stdio | el programa se mantiene vivo para callbacks posteriores, y la salida almacenada puede quedarse en el buffer |

```c
atexit(bye); printf("no newline here"); return 3;
```

```text
without:  (nothing printed, exit status 3)
with:     no newline hereatexit ran   (exit status 3)
```

El programa sin interfaz y las herramientas son órdenes y la usan. La página no: su `main` retorna (dentro de SDL) y los callbacks siguen. page.js pone además `noExitRuntime: true`.

### Lo que JavaScript puede alcanzar

| Opción | Se usa para | Sin ella |
|---|---|---|
| `-sEXPORTED_FUNCTIONS=_main,_malloc,_free` | la página reserva y libera en el montón de C. Dar esta lista sustituye a la de por defecto, así que `_main` debe estar en ella | no hay `_malloc` al que llamar |
| `-sEXPORTED_RUNTIME_METHODS=FS,IDBFS,ccall,HEAPU8,addRunDependency,removeRunDependency` | lo que page.js e ide.js toman de `Module` | cada uno es `undefined`, o con *assertions* aborta con el mensaje «was not exported» |
| (herramientas) `...=FS,callMain` | meter los fuentes, ejecutar, leer los resultados | el worker no puede manejar el compilador |

### Dónde se ejecuta, y los archivos

| Opción | Qué hace | Sin ella |
|---|---|---|
| `-sENVIRONMENT=web` (página), `node` (sin interfaz), `worker,node` (herramientas) | solo se conserva el código de carga para esos anfitriones | todos se detectan en tiempo de ejecución, y la salida es mayor. El valor equivocado falla al cargar: una compilación `web` bajo Node aborta intentando obtener su `.wasm` con fetch |
| `-sNODERAWFS` | las llamadas de archivo de C van directas al sistema de archivos real | `fopen("game.v32")` busca en MEMFS y falla con `No such file or directory` |
| `-sFORCE_FILESYSTEM` | se incluye todo el soporte del sistema de archivos, lo use o no el código C | solo lo que se ve que el programa necesita, mientras page.js llama a `FS` desde fuera |
| `-lidbfs.js` | enlaza el *backend* IDBFS | con `IDBFS` entre los métodos exportados, el enlazado falla: `undefined exported symbol: "IDBFS"` |

La compilación sin interfaz lleva además `--pre-js web/node.js`, que pega un archivo delante del código de enlace. Ese copia las variables de entorno `V32...` al entorno del programa en C; si no, `getenv` ve uno sintético (`HOME=/home/web_user`).

El módulo de sonido del IDE añade `-sFILESYSTEM=0` para dejar fuera el sistema de archivos por completo.

### Generación de código

| Opción | Qué hace | Sin ella |
|---|---|---|
| `-msimd128` | usar las instrucciones vectoriales de 128 bits de WebAssembly, para que clang pueda vectorizar bucles sobre píxeles | código escalar |
| `-mno-nontrapping-fptoint` | la conversión de flotante a entero da `0x80000000` fuera de rango, como en x86 | satura: véase la sección siguiente |

Ambas se dan al compilar (también a la biblioteca de v32sim, mediante `CORE_CFLAGS`) y al enlazar, donde Binaryen debe estar de acuerdo. En un bucle que suma dos arrays de flotantes, el archivo objeto tiene dos instrucciones `f32x4` con `-msimd128` y ninguna sin ella. Todos los navegadores actuales tienen SIMD; uno muy antiguo rechazaría el módulo entero.

## Coma flotante y determinismo

El objetivo de v32emu es que un cartucho calcule los mismos bits en nativo y en un navegador. WebAssembly ayuda: la aritmética `f32` y `f64` es IEEE con redondeo al más cercano, no hay el exceso de precisión de x87 ni multiplicación y suma fusionadas. Tres cosas sí difieren entre anfitriones.

**La conversión fuera de rango.** C la deja sin definir, y los anfitriones no están de acuerdo:

```c
volatile float big = 3e10f, nan = NAN;
printf("(int)3e10f = 0x%08x  (int)NAN = 0x%08x\n", (unsigned)(int)big, (unsigned)(int)nan);
```

```text
emcc -O2                             (int)3e10f = 0x7fffffff  (int)NAN = 0x00000000
emcc -O2 -mno-nontrapping-fptoint    (int)3e10f = 0x80000000  (int)NAN = 0x80000000
cc -O2, x86-64                       (int)3e10f = 0x80000000  (int)NAN = 0x80000000
```

**La biblioteca matemática.** `sinf` de musl, de glibc y de la biblioteca de Apple pueden diferir en el último bit. El núcleo de la consola no llama a la del anfitrión: lleva sus propias `sinf`, `cosf`, `logf`, `powf`, `acosf` y `atan2f` (`core/math/` en v32sim). `--host-math` y `data-host-math` desactivan eso.

**El compilador.** `-ffp-contract=off` prohíbe fusionar `a * b + c`, lo que importa en ARM, y `-fwrapv`, `-funsigned-char` y `-fno-strict-aliasing` fijan comportamientos que C dejaría al compilador. Están en `CFLAGS_`, que se usa en las dos compilaciones.

Las comprobaciones están en el [capítulo 4](04-headless-and-tests.es.md): el programa sin interfaz escribe en archivos la memoria y la pantalla de la consola, y la compilación nativa y la de Node deben dar los mismos.

## Depuración

| Opción (al compilar y enlazar) | Da |
|---|---|
| `-sASSERTIONS` | comprobaciones en el código de enlace con mensajes legibles; activada por defecto con `-O0` |
| `-sSTACK_OVERFLOW_CHECK=2` | la comprobación de la pila mostrada arriba |
| `-sSAFE_HEAP` | comprueba cada carga y almacenamiento contra punteros nulos y alineación |
| `-g` | DWARF y nombres de función en el módulo |
| `-gsource-map` | `x.wasm.map`, para que el navegador muestre los fuentes en C y sus líneas |
| `-fsanitize=address` | AddressSanitizer |
| `-fsanitize=undefined` | UndefinedBehaviorSanitizer |

Una excepción de ejecución sin `-g` nombra las funciones por número; con ella, por su nombre:

```text
RuntimeError: divide by zero
    at wasm://wasm/2e4752c6:wasm-function[2]:0x19d

RuntimeError: divide by zero
    at tr2.wasm.divide (wasm://wasm/tr2.wasm-0004e0b2:wasm-function[2]:0x199)
    at tr2.wasm.__original_main (wasm://wasm/tr2.wasm-0004e0b2:wasm-function[3]:0x1c2)
```

Los *sanitizers* funcionan y se leen como los nativos (probados bajo Node):

```text
==42==ERROR: AddressSanitizer: heap-buffer-overflow on address 0x138007c0 ...
WRITE of size 4 at 0x138007c0 thread T0
...
ub.c:3:61: runtime error: signed integer overflow: 2147483647 + 1 cannot be represented in type 'int'
ub.c:3:103: runtime error: load of null pointer of type 'int'
```

Recuerda que una compilación normal lee la dirección 0 sin quejarse, así que UBSan o `SAFE_HEAP` encuentran punteros nulos con los que solo se habría estrellado la compilación nativa. AddressSanitizer necesita mucha más memoria (añade `-sALLOW_MEMORY_GROWTH`). En la práctica: busca el fallo en la compilación nativa con `gdb` o `valgrind` si también ocurre allí, que es lo habitual.

En el panel **Sources** del navegador, un módulo compilado con `-gsource-map` muestra los archivos de C, y los puntos de interrupción funcionan sobre sus líneas. Los mapas nombran los archivos fuente por su ruta, así que el servidor tiene que poder entregarlos. Esto no se probó para este capítulo; Chrome tiene además una extensión que lee DWARF.

## Un ejemplo completo: una biblioteca y su página

[`examples/emcc/`](examples/emcc/) tiene una pequeña biblioteca en C: un CRC-32 sobre un archivo que elige el usuario, con avisos de progreso a JavaScript y una cuenta de archivos guardada en IndexedDB.

| Archivo | Es |
|---|---|
| [`crc.c`](examples/emcc/crc.c) | la biblioteca: `EM_JS`, dos funciones exportadas, `stdio` corriente sobre un archivo |
| [`page.html`](examples/emcc/page.html), [`page.js`](examples/emcc/page.js) | un selector de archivos; crea el módulo, monta IDBFS, copia los bytes dentro |
| [`test.js`](examples/emcc/test.js) | el mismo módulo bajo Node, sin página |
| [`Makefile`](examples/emcc/Makefile) | las opciones |

```makefile
FLAGS  = -O2 -sMODULARIZE -sEXPORT_NAME=createCrc -sENVIRONMENT=web,node -sALLOW_MEMORY_GROWTH \
         -lidbfs.js -sFORCE_FILESYSTEM \
         -sEXPORTED_FUNCTIONS=_main,_malloc,_free \
         -sEXPORTED_RUNTIME_METHODS=FS,IDBFS,ccall,HEAPU8,addRunDependency,removeRunDependency
```

El corazón de la página:

```js
const bytes = new Uint8Array(await file.arrayBuffer());
const p = crc._malloc(bytes.length);            // room in the module's memory
if (!p) { say('out of memory'); continue; }
crc.HEAPU8.set(bytes, p);                       // copy the file into it
seen = [];
say(crc.ccall('describe', 'string', ['string', 'number', 'number'], [file.name, p, bytes.length]));
say('  progress reports: ' + seen.join(' '));
crc._free(p);
```

```text
$ make
$ printf 123456789 > nine
$ node test.js nine
nine: 9 bytes, CRC-32 cbf43926 (file number 1)
$ python3 -m http.server 8000 --bind 127.0.0.1
```

En `http://127.0.0.1:8000/page.html`, elegir `nine` y `hello.c` imprime:

```text
crc: ready
nine: 9 bytes, CRC-32 cbf43926 (file number 1)
  progress reports: 0 11 22 33 44 55 66 77 88
hello.c: 162 bytes, CRC-32 97c1dc70 (file number 2)
  progress reports: 0 10 20 31 41 52 62 73 83 94
```

Tras una recarga, el siguiente archivo es el número 3: la cuenta volvió de IndexedDB. Bajo Node es 1 cada vez, porque allí no se monta nada y `/keep` es memoria sin más.

## Pruébalo

1. Compila `hello.c` para Node con `-O2` y otra vez con `-O2 -sSINGLE_FILE -o one.js`. La segunda no genera ningún `.wasm`; `node one.js` imprime la misma línea.
2. Quita `ccall` de `EXPORTED_RUNTIME_METHODS` en el Makefile del ejemplo, añade `-sASSERTIONS`, `make`, `node test.js nine`: aborta con el mensaje «was not exported».
3. Quita `-lidbfs.js` y ejecuta `make`: el enlazado falla nombrando `IDBFS`.
4. En `page.js`, borra la línea final `syncfs(false, ...)`. La cuenta sigue subiendo mientras la página está abierta, y empieza otra vez en 1 tras una recarga.
5. Compila el fragmento de flotantes de [Coma flotante](#coma-flotante-y-determinismo) con tu compilador nativo y con `emcc`, con y sin `-mno-nontrapping-fptoint`. Deberías ver la tabla de arriba (en un anfitrión ARM la línea nativa difiere).

Anterior: [El navegador como plataforma](05-the-browser-as-a-platform.es.md) · Arriba: [Índice](README.es.md) · Siguiente: [Compilar v32emu para la web](07-building-for-the-web.es.md)
