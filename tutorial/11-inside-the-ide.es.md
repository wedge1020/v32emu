[English](11-inside-the-ide.md) | **Español** | [Français](11-inside-the-ide.fr.md)

# 11. Dentro del IDE: las herramientas en un worker

v32cc, v32as y las demás herramientas son programas de línea de órdenes escritos en C que leen archivos, escriben archivos, imprimen diagnósticos y terminan. Este capítulo muestra cómo el IDE los ejecuta sin cambios en un navegador: cómo se compilan, cómo cada ejecución recibe algo parecido a un proceso nuevo y un sistema de archivos, cómo se sustituye `fork()`, cómo se mete el optimizador en la cadena de pasos, cómo habla la página con el hilo que hace el trabajo y cómo un conjunto de archivos se convierte en un cartucho.

Todo el constructor está en `ide/build.js`, que no sabe nada de páginas web. El mismo archivo se ejecuta en Node, y el capítulo termina usándolo desde una línea de órdenes.

## Contenido

- [Un programa de línea de órdenes como módulo](#un-programa-de-línea-de-órdenes-como-módulo)
  - [Las opciones del compilador](#las-opciones-del-compilador)
  - [Una instancia por ejecución](#una-instancia-por-ejecución)
  - [El bloque del sdk](#el-bloque-del-sdk)
  - [Qué herramientas entran](#qué-herramientas-entran)
  - [La carpeta del proyecto en memoria](#la-carpeta-del-proyecto-en-memoria)
  - [run, paso a paso](#run-paso-a-paso)
- [Donde había procesos](#donde-había-procesos)
- [El runtime de v32lua](#el-runtime-de-v32lua)
- [El worker](#el-worker)
  - [El arranque](#el-arranque)
  - [Los mensajes](#los-mensajes)
- [build, la cadena de pasos](#build-la-cadena-de-pasos)
  - [Diagnósticos](#diagnósticos)
  - [El paso del optimizador](#el-paso-del-optimizador)
  - [Encontrar texturas y sonidos](#encontrar-texturas-y-sonidos)
  - [El empaquetador y la disposición del cartucho](#el-empaquetador-y-la-disposición-del-cartucho)
  - [Mapas y archivos de depuración](#mapas-y-archivos-de-depuración)
  - [media.js bajo demanda](#mediajs-bajo-demanda)
- [Partes que solo tiene la página](#partes-que-solo-tiene-la-página)
  - [El lector de tutoriales](#el-lector-de-tutoriales)
  - [Las teclas de vi](#las-teclas-de-vi)
- [El constructor en Node](#el-constructor-en-node)
- [Cómo se comprueba la igualdad con las herramientas nativas](#cómo-se-comprueba-la-igualdad-con-las-herramientas-nativas)
- [Pruébalo](#pruébalo)

## Un programa de línea de órdenes como módulo

**WebAssembly** es un juego de instrucciones para una máquina virtual que ejecutan los navegadores y Node. Un archivo `.wasm` es comparable a un ejecutable: código más datos iniciales. Un **módulo** compilado es ese archivo después de que el motor lo haya traducido a código de la máquina anfitriona, como el segmento de texto de un programa, cargado y listo. Una **instancia** es un módulo más su propia **memoria lineal** (un vector plano de bytes: los datos, el montón y la pila de un programa en C) y sus variables globales. Es comparable a un proceso. La comparación se acaba en el sistema operativo: no hay ninguno. Una instancia no puede hacer nada salvo calcular y llamar a las funciones de JavaScript que se le hayan dado. Cada `open`, `write` o `exit` es una de esas llamadas, que atiende el código cargador que Emscripten escribe en el archivo `.js` que acompaña al `.wasm` (capítulo [6](06-emscripten.es.md)).

### Las opciones del compilador

El `Makefile` compila cada herramienta a partir de los fuentes de su proyecto con estas opciones comunes:

```makefile
TOOLF   = -O2 -w -sMODULARIZE -sINVOKE_RUN=0 -sEXIT_RUNTIME -sEXPORTED_RUNTIME_METHODS=FS,callMain -sALLOW_MEMORY_GROWTH -sENVIRONMENT=worker,node -sSTACK_SIZE=4MB -sINITIAL_MEMORY=32MB
```

| opción | significado | por qué |
|---|---|---|
| `-sMODULARIZE` | el `.js` define una función que crea una instancia, en lugar de ejecutarse de inmediato | muchas instancias, bajo demanda |
| `-sEXPORT_NAME=V32CC` | el nombre de la función (uno por herramienta) | todas se concatenan en un solo script |
| `-sINVOKE_RUN=0` | no llamar a `main()` al crear | antes deben estar los archivos en su sitio |
| `-sEXIT_RUNTIME` | en `exit()`, ejecutar los manejadores de `atexit` y vaciar stdio | la salida está completa, como con un proceso |
| `-sEXPORTED_RUNTIME_METHODS=FS,callMain` | hacer accesibles desde JavaScript el sistema de archivos y `main()` | esa es toda la interfaz |
| `-sALLOW_MEMORY_GROWTH` | la memoria lineal puede crecer | los compiladores reservan según lo necesitan |
| `-sSTACK_SIZE=4MB` | la pila de C en la memoria lineal | descenso recursivo sobre árboles sintácticos profundos |
| `-sENVIRONMENT=worker,node` | el cargador solo admite estos anfitriones | las herramientas nunca se ejecutan en el hilo de la página |

Las rutas que una compilación nativa fija con `-D` apuntan a un directorio `/sdk` que solo existe dentro de una instancia: `-DV32CC_INCDIR='"/sdk/include"'`, `-DV32AS_LIBDIR='"/sdk/aslib"'`, etcétera. Por lo demás, los fuentes no se tocan.

### Una instancia por ejecución

Crear una instancia devuelve una **promesa** (*promise*): un objeto que representa un resultado que aún no existe, al que le enganchas lo que hay que hacer cuando exista, más o menos el identificador de un trabajo y su `wait` combinados. `await` en el código suspende la función hasta que llega el resultado.

El constructor crea una instancia nueva para cada invocación de cada herramienta y la desecha después. Una segunda compilación de un proyecto en C crea un v32cc nuevo y un v32as nuevo. La razón es que estos programas están escritos para ejecutarse una sola vez:

- las variables globales y `static` conservan sus valores, así que una segunda llamada a `main()` empezaría con la tabla de símbolos, la cuenta de errores y las opciones de la primera;
- no liberar la memoria antes del final es el estilo normal de un compilador, porque el núcleo la recupera;
- `exit()` ha ejecutado los manejadores de `atexit` y ha cerrado el runtime de C.

Esto se puede ver en Node con el v32cc construido. Llamando dos veces a `callMain` sobre una misma instancia:

```text
call 1 status 0 output file true
call 2 status 1 output file false
```

La segunda llamada falla y no imprime nada. La alternativa sería hacer reentrantes todas las herramientas, en siete proyectos, para siempre. Una instancia nueva cuesta mucho menos: el módulo se compila una vez (`WebAssembly.compile`), y volver a instanciarlo solo reserva e inicializa memoria. Es la diferencia entre cargar un programa desde el disco y hacer `fork` de uno ya cargado.

### El bloque del sdk

Una herramienta necesita sus cabeceras y bibliotecas. La regla del `Makefile` para `build/ide/sdk.made` las reúne:

| directorio | contenido | de |
|---|---|---|
| `include/` | las cabeceras de v32cc, las de la consola bajo `vircon32/` | `V32CC/inc` |
| `lib/` | las bibliotecas de C de v32cc (`.v32a`), sin las del dialecto original ni las de v32nix | `V32CC/bin/lib` |
| `aslib/` | archivos `.inc` de v32as | `V32AS/lib` |
| `lua/` | las bibliotecas de Lua de v32lua, y `words.json` para el autocompletado | `V32LUA/lib`, `doc/API.md` |
| `cs/` | la biblioteca y el runtime de C# | `V32CSHARP/lib/v32csharp` |
| `cxx/` | las cabeceras `<v32/...>` y la biblioteca de C de v32c++ | `V32CXX` |
| `basic/` | el runtime de BASIC y `words.json` | `V32BASIC` |

En la construcción usada aquí son 144 archivos y unos 3 MB. Viajan como un solo bloque, que genera `tools/ide.py`: una longitud de 32 bits *little-endian*, una lista JSON de pares `[path, size]` de esa longitud y a continuación los contenidos de los archivos, uno tras otro. Es un archivo tar reducido a lo necesario. El bloque se comprime con gzip y se escribe en el script como texto **base64**, ya que un script puede contener texto y no bytes en bruto. Los archivos `.wasm` se guardan de la misma forma. El worker deshace los dos pasos:

```js
const unpack = async s => new Uint8Array(await new Response(new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
```

`atob` decodifica base64; `DecompressionStream` es el zlib integrado en el navegador, usado como un filtro en una tubería.

### Qué herramientas entran

`make ide LANGS="c asm"` construye un IDE más pequeño ([capítulo 21](21-configuring-the-ide.es.md#qué-mete-make-ide)). A `tools/ide.py` se le dan los lenguajes, y `opt` para el optimizador, y tiene una tabla, `all_tools`: para cada herramienta, sus archivos, la
función que generó Emscripten, los lenguajes que la necesitan y sus directorios del sdk. En `ide.js` solo se escriben las herramientas elegidas y sus partes del sdk. Además escribe dos listas en el script: `V32IDE_HAS`, los
lenguajes para la página, y `V32IDE_MAKE`, las funciones de las herramientas para el worker. Por tanto, `tools.cc` o `tools.opt` sencillamente faltan en un IDE construido sin ellas, y `build()` lo comprueba.

### La carpeta del proyecto en memoria

El `FS` de Emscripten es un sistema de archivos mantenido en objetos de JavaScript, **MEMFS**. Para el código C es un sistema de archivos corriente: `fopen`, `readdir` y `stat` funcionan. Es privado de la instancia, empieza casi vacío (`/tmp`, `/home`, `/dev`, `/proc`) y desaparece con ella, como un `tmpfs` montado para un solo proceso.

Antes de que se ejecute `main()`, el constructor escribe el sdk bajo `/sdk/` y los archivos del proyecto bajo `/p/`, crea `/p/obj` y convierte `/p` en el directorio actual. Así, las herramientas ven rutas relativas, `main.c`, `src/square.c`, `obj/hello.asm`, y sus mensajes nombran los archivos como lo hace el proyecto.

### run, paso a paso

Esta es la función entera:

```js
function run(tool, args, files, sdk) {
  const said = [];
  return tool({ print: t => said.push(t), printErr: t => said.push(t) }).then(M => {
    const put = (path, data) => { M.FS.mkdirTree(path.replace(/\/[^/]*$/, '') || '/'); M.FS.writeFile(path, data); };
    for (const p in sdk) put('/sdk/' + p, sdk[p]);
    M.FS.mkdirTree('/p/obj');
    for (const p in files) put('/p/' + p, files[p]);
    M.FS.chdir('/p');
    let status;
    try { status = M.callMain(args); } catch (e) { if (e && e.name === 'ExitStatus') status = e.status; else { status = 99; said.push(tr('{0} stopped: {1}', args[0], e)); } }
    const out = {};
    const walk = d => { for (const n of M.FS.readdir(d)) if (n !== '.' && n !== '..') { const p = d + '/' + n; if (M.FS.isDir(M.FS.stat(p).mode)) walk(p); else out[p.slice(3)] = M.FS.readFile(p); } };
    walk('/p');
    return { status, said, files: out };
  });
}
```

1. `tool(...)` crea una instancia. `print` y `printErr` son lo que Emscripten llama por cada línea en stdout y stderr. Ambas van a una misma lista, `said`, en el orden en que se imprimen, como con `2>&1`.
2. `put` es un `mkdir -p` más una escritura.
3. `callMain(args)` construye `argv` en la memoria lineal y llama a `main`. `argv[0]` lo pone Emscripten; `args` son los demás.
4. El estado de salida. `callMain` lo devuelve, o bien un `exit()` sale a la superficie como una excepción de JavaScript llamada `ExitStatus`. Cualquier otra cosa (un aborto, un desbordamiento de pila, memoria agotada) es un fallo grave de la herramienta; recibe el estado 99 y una línea que dice por qué.
5. `walk` vuelve a leer todos los archivos bajo `/p`, incluidas las entradas, en un objeto simple que va de rutas a bytes. Ese objeto es la entrada de la herramienta siguiente. No hay ninguna tubería entre las herramientas; hay este directorio, que se copia hacia fuera y hacia dentro.

`callMain` es síncrona: vuelve cuando el programa termina. Mientras tanto no ocurre nada más en ese hilo, y por eso esto se ejecuta en un worker.

Memoria: una instancia empieza con 32 MB y puede crecer hasta el límite por defecto de Emscripten, 2 GB. Cuando `run` retorna, ya nada hace referencia a la instancia y el recolector de basura del motor la libera. No hay fugas que perseguir en las herramientas, por la misma razón que con los procesos de verdad.

## Donde había procesos

v32csharp y V32BASIC son traductores: escriben C, después hacen `fork()` y `execvp()` de v32cc y lo esperan. WebAssembly no tiene procesos. El `Makefile` cambia el nombre de las tres llamadas al compilar, para estas dos herramientas:

```makefile
-Dfork=ide_fork -Dexecvp=ide_execvp -Dwaitpid=ide_waitpid
```

y enlaza `ide/handover.c`:

```c
int ide_fork(void) { return 0; }                       // "the child", which goes on to execvp()
int ide_waitpid(int pid, int *status, int options) { (void)pid; (void)options; *status = 0; return 0; }
int ide_execvp(const char *file, char *const *argv)
{
    FILE *f = fopen("obj/next", "w");
    (void)file;
    if (!f) return -1;
    for (argv++; *argv; argv++) fprintf(f, "%s\n", *argv);
    fclose(f);
    exit(0);
}
```

`ide_fork` devuelve 0, así que el programa cree que es el hijo y toma el camino que hace el exec. `ide_execvp` escribe la lista de argumentos, uno por línea, en `obj/next` y termina con éxito. Después el constructor lee ese archivo y ejecuta v32cc exactamente con esos argumentos, sobre los archivos que dejó el traductor. La rama del padre nunca se ejecuta; todo lo que una herramienta hiciera después de que volviera su compilador tendría que hacerlo `build()`.

Como la lista de argumentos es la de la propia herramienta, el IDE no necesita saber cómo llama v32csharp a v32cc. El registro de una compilación de C# lo muestra:

```text
v32csharp -g --no-build-scripts --keep-c main.cs -o obj/game.asm --rom-xml=obj/game.xml
v32cc --hosted -I /sdk/cs -g --rom-xml obj/game.xml --rom-xml-ext --no-build-scripts obj/game.c -o obj/game.asm
v32as -g obj/game.asm -o obj/game.vbin --no-build-scripts
```

El constructor añade a la lista antes de ejecutar v32cc: `--rom-xml-ext`, y `--emit-hints` cuando el programa se va a optimizar.

`ide/handover.c` se enlaza también en v32opt, que llama a `execvp()` sobre **sí mismo**: cuando una de las indicaciones del compilador resulta no cumplirse, vuelve a empezar sin ella. El constructor ejecuta v32opt en un bucle mientras
deje un `obj/next` tras de sí.

v32c++ también se pregunta **a sí mismo** qué archivos de una biblioteca necesita un programa, y lee la respuesta con `popen()`. `ide_popen`, en el mismo archivo, escribe la pregunta en `obj/scan.cmd` y termina la ejecución. El constructor ejecuta v32c++ con esa
línea de órdenes, guarda lo que imprime en `obj/scan.out` y vuelve a lanzar la primera orden; esta vez `ide_popen` encuentra ahí la respuesta. Ninguno de estos archivos aparece entre lo que produce la compilación.

## El runtime de v32lua

v32lua lleva su runtime, fragmentos de ensamblador de Vircon32, dentro de su propio ejecutable. En una compilación nativa lo hace con la directiva de ensamblador `.incbin` en `src/runtime_embed.S`. Ese archivo es ensamblador de la máquina anfitriona, y aquí no existe tal ensamblador para WebAssembly. `tools/luaruntime.py` lee el archivo `.S`, toma cada símbolo y el archivo que incluye, y escribe los mismos símbolos en C con `#embed`:

```c
const char runtime_memory_start[] = {
#embed "runtime/memory.s"
, 0 };
const char runtime_datetime_start[] = {
#embed "runtime/datetime.s"
, 0 };
```

El `, 0` es el `.byte 0` del original. La compilación añade `--embed-dir=$(V32LUA)/src` para que las rutas se resuelvan. Una sección nueva del runtime en v32lua se recoge en el siguiente `make ide` sin editar nada aquí.

## El worker

El JavaScript de una página se ejecuta en un solo hilo, que además dibuja la página y atiende la entrada, en un **bucle de eventos**: toma el siguiente evento, ejecuta su manejador hasta el final y repite. Un cálculo largo en un manejador lo congela todo. Un **Web Worker** es un segundo hilo con su propio bucle de eventos y su propio montón. No comparte variables con la página; los dos intercambian mensajes con `postMessage`, que copia los datos (o, en el caso de un buffer declarado como *transferred*, lo entrega sin copiarlo, tras lo cual el remitente ya no lo tiene). Piensa en un proceso hijo conectado por un par de colas de mensajes, con la diferencia de que los mensajes son valores estructurados, no flujos de bytes.

`ide/worker.js` es el programa del worker. No se descarga de una URL: `ide.js` guarda todo su texto en una cadena (las herramientas, `build.js`, `worker.js`), lo envuelve en un **Blob**, un archivo en memoria con URL propia, y arranca un worker desde él. Esto mantiene el IDE en un solo archivo y permite que funcione desde el disco.

### El arranque

Al crearse, el worker descomprime y compila todos los módulos en paralelo (`Promise.all`, que espera a un conjunto de trabajos), los que nombra `V32IDE_MAKE`, desempaqueta el sdk y construye una tabla `tools`. Cada entrada es una fábrica que instancia el módulo ya compilado:

```js
const tool = (make, m) => o => make({ ...o, instantiateWasm: (imports, done) => { WebAssembly.instantiate(m, imports).then(x => done(x, m)); return {}; } });
```

`instantiateWasm` es el gancho de Emscripten para decir «la instancia la creo yo». Sin él, el cargador iría a buscar un archivo `.wasm`.

### Los mensajes

Cada petición de la página lleva un número `id`, y la respuesta lleva el mismo. `request()`, en `ide.js`, mantiene una tabla que va de números a promesas en espera, un RPC mínimo.

| sentido | mensaje | significado |
|---|---|---|
| de la página al worker | `{ id, build: { name, files, options, only }, lang }` | compila este proyecto; `lang` es el idioma de los mensajes |
| del worker a la página | `{ id, result }` | el resultado, con el buffer del cartucho transferido |
| de la página al worker | `{ id, headers: true }` | envía las palabras de autocompletado |
| del worker a la página | `{ id, result: { c, lua, cxx, bas, cs } }` | leídas de las cabeceras y bibliotecas del sdk |
| de la página al worker | `{ id, convert: bytes, name, to }` | convierte un archivo con MEDIAtoVIRCON (para el editor de sonido) |
| del worker a la página | `{ audio, data }` | decodifica este sonido, por favor; solo la página tiene Web Audio |
| de la página al worker | `{ audio, left, right }` o `{ audio, error }` | las muestras |
| del worker a la página | `{ audio, media: true }` | carga `media.js`, por favor |
| de la página al worker | `{ audio, js, wasm }` o `{ audio, error }` | su contenido |

Así que las peticiones van en los dos sentidos: mientras la página espera una compilación, el worker puede pedirle algo a la página y esperar a que llegue. Ninguno de los dos se bloquea, porque ambos lados solo registran qué hacer cuando llegue una respuesta. Una compilación que falla dentro del constructor responde igualmente, con `ok: false` y el motivo en `log`.

## build, la cadena de pasos

`build({ name, files, options, only }, tools, decodeAudio)` toma un proyecto en forma de objeto que va de rutas a bytes y devuelve:

```js
//     -> { ok, log, messages: [{ file, line, col, kind, text }], rom, debug: { name: Uint8Array }, words, title }
```

La elección del lenguaje se describe en el capítulo [10](10-the-ide.es.md#cómo-decide-el-ide-qué-es-un-proyecto). Un lenguaje para el que no hay herramientas, o que no está en `only` (el `data-languages` de la página), termina ahí la compilación. Lo que viene después:

```mermaid
flowchart TD
    tmx[mapas .tmx] -->|maps| files[archivos del proyecto + obj/*.vmap]
    files --> lang{lenguaje}
    lang -->|.cs| cs[v32csharp] -->|obj/next| cc1[v32cc]
    lang -->|.bas| bas[V32BASIC] -->|obj/next| cc2[v32cc]
    lang -->|.cpp, o C con v32c| cxx[v32c++] -->|obj/NAME.c| cc3[v32cc]
    lang -->|.c| cc4[v32cc]
    lang -->|.lua .p8 .tic| lua[v32lua]
    lang -->|.asm| as
    cc1 --> opt[v32opt, si se pide]
    cc2 --> opt
    cc3 --> opt
    cc4 --> opt
    lua --> opt
    opt --> as[v32as]
    as -->|obj/NAME.vbin| pack[pack]
    xml[definición de ROM] --> res[encontrar y convertir texturas y sonidos]
    res -->|.vtex .vsnd| pack
    pack --> rom[NAME.v32]
```

Cada flecha entre herramientas es texto en ensamblador o en C dentro del objeto de archivos. El registro anota cada línea de órdenes antes de ejecutarla, y así puedes reproducir una compilación en una máquina nativa.

Los errores que encuentra el propio constructor (no hay programa que compilar, un archivo que no aparece, una imagen demasiado grande) se lanzan como una clase `Wrong` y acaban como mensajes iguales a los de los compiladores.

### Diagnósticos

La página quiere `{ file, line, col, kind, text }`. Las herramientas imprimen texto. `understand()` reconoce dos formas:

| forma | la escriben |
|---|---|
| `main.c:12:5: error: ...` (columna opcional) | las herramientas al estilo de gcc |
| `[Semantic Error] on line 3: ...`, con `in FILE` cuando es otro archivo | v32lua |

Las líneas que no encajan con ninguna (resúmenes, contexto) se quedan en el registro y no generan entrada. Cuando una herramienta falla y ninguna línea se reconoció como error, el constructor añade una que dice qué herramienta falló y con qué estado, de modo que un fallo nunca es silencioso.

### El paso del optimizador

El nivel es `options.optimize`, o si no un `-O1`, `-O2`, `-O3` o `-Os` hallado entre las palabras de opciones de v32csharp, v32cc, V32BASIC o v32lua. Se usa si el lenguaje no es ensamblador y existe `tools.opt`. Entonces esas palabras
se quitan de las líneas de los compiladores, v32cc recibe `--emit-hints`, y entre el compilador y el ensamblador el ensamblador generado por el compilador se aparta como `obj/NAME.unopt.asm` y v32opt escribe `obj/NAME.asm` a partir de él:

```text
v32cc -g -Wall --emit-hints main.c -o obj/game.asm --rom-xml obj/game.xml --rom-xml-ext --no-build-scripts
v32opt -O2 obj/game.unopt.asm -o obj/game.asm
v32as -g obj/game.asm -o obj/game.vbin --no-build-scripts
```

Las tablas de líneas de v32cc describen el texto de antes de optimizar, así que el constructor las borra; v32as crea otras nuevas a partir de los comentarios `;@src` que v32opt conserva. Por eso los puntos de interrupción funcionan en el programa optimizado, mientras una línea
siga teniendo código propio.

### Encontrar texturas y sonidos

La definición de ROM la lee `definition()`, un pequeño lector de XML hecho con expresiones regulares, que quita los comentarios y decodifica las entidades. Cada ruta de textura y de sonido pasa entonces a `find()`, que prueba en este orden:

1. la ruta, relativa a la carpeta de la definición y después a la raíz del proyecto: tal como está escrita, y después con cada extensión de su clase;
2. la tabla que `conversions()` construyó a partir de los archivos de construcción: de nombre de salida a nombre de entrada. Una línea `tiled2vircon` con `-o FOLDER` va a una segunda tabla, `.maps`: de mapa a carpeta;
3. cualquier archivo de la clase correcta con el mismo nombre, aquel cuyas carpetas finales coincidan mejor. Cuando varios coinciden igual de bien, `find()` toma el primero y llama a su argumento `unsure` con todos ellos, lo que `build()` convierte en una advertencia;
4. un único archivo cuya ruta, igualando `/`, `_`, `.`, `-` y los espacios, termine en el nombre buscado.

Un `.vtex` o `.vsnd` encontrado se usa tal cual. Cualquier otra cosa se convierte:

- `texture()`: `png()` es un lector de PNG propio, con entrelazado, todos los tipos de color y de 1 a 16 bits, y con zlib a través de `DecompressionStream`. Para PNG no se usa el decodificador de imágenes del navegador porque puede alterar los colores (gestión de color, alfa premultiplicado), y la consola debe recibir los números del archivo, tal como los da `png2vircon`. Los demás formatos van a MEDIAtoVIRCON y, sin él, al decodificador del navegador con las dos alteraciones desactivadas.
- `sound()`: un WAV PCM de 16, 24 o 32 bits a 44100 Hz, de uno o dos canales, se copia muestra a muestra, como hace `wav2vircon`. Las otras clases van a los decodificadores de `ide/audio/` (compilados en `v32sound.wasm`), después a MEDIAtoVIRCON y después al decodificador del propio navegador, en la página.

Otras dos funciones leen los archivos de construcción sin ejecutarlos: `forStock()` y `headerFolders()`, con `forV32c()` a su lado. El capítulo [10](10-the-ide.es.md#qué-se-lee-de-los-archivos-de-construcción) enumera lo que reconocen. Son heurísticas hechas de expresiones regulares; el registro lo dice cuando `forStock` ha cambiado la forma de compilar.

### El empaquetador y la disposición del cartucho

`pack()` es `packrom` en 20 líneas. Un cartucho es una cabecera de 128 bytes seguida de tres bloques, con todos los números de 32 bits *little-endian* y todos los desplazamientos y longitudes en bytes:

| desplazamiento | bytes | contenido |
|---|---|---|
| 0 | 8 | `V32-CART` o `V32-BIOS` |
| 8, 12 | 4, 4 | versión de formato 1, revisión 0 |
| 16 | 64 | título, terminado en cero |
| 80, 84 | 4, 4 | versión del cartucho, revisión |
| 88, 92 | 4, 4 | número de texturas, número de sonidos |
| 96, 100 | 4, 4 | programa: desplazamiento (128), longitud |
| 104, 108 | 4, 4 | ROM de vídeo: desplazamiento, longitud |
| 112, 116 | 4, 4 | ROM de audio: desplazamiento, longitud |
| 120 | 8 | cero |

El bloque de programa es el archivo `.vbin` entero, con su cabecera de 12 bytes (`V32-VBIN`, número de palabras). Cada textura es un archivo `.vtex` (`V32-VTEX`, ancho, alto, píxeles RGBA); cada sonido, un `.vsnd` (`V32-VSND`, número de muestras, 4 bytes por muestra estéreo). Para el proyecto de dos archivos del capítulo 10:

```sh
$ od -A d -t x4 -j 80 -N 48 game.v32
0000080 00000001 00000000 00000001 00000000
0000096 00000080 00000258 000002d8 00000410
0000112 000006e8 00000000 00000000 00000000
```

El programa en 128, 600 bytes (147 palabras y la cabecera); el vídeo en 728, 1040 bytes (16 x 16 píxeles y una cabecera de 16 bytes); el audio en 1768, vacío.

### Mapas y archivos de depuración

`maps()` hace lo que hace `tiled2vircon`: cada capa de baldosas de un `.tmx`, leído por `ide/tmx.js`, pasa a ser `LAYER.vmap`, una palabra por baldosa, restando el `firstgid` del conjunto de baldosas y dejando en 0 las celdas vacías. `layers()` lo hace para todos los mapas del proyecto y coloca cada uno bajo `obj/`, bajo `obj/MAP/` y en la carpeta que un archivo de construcción le dé a `tiled2vircon` ([capítulo 20](20-tile-maps.es.md#los-archivos-vmap)). Estos se añaden a los archivos antes de que se ejecute el compilador, así que la declaración `embedded` de C o `datafile` en ensamblador pueden nombrarlos. (`#embed` también los encuentra, pero da un elemento por byte, no por palabra.) Un archivo de mapa que pongas tú en esa ruta no se sobrescribe. `#tilemap` y sus equivalentes no necesitan nada de esto: el compilador lee el `.tmx`.

Tras un ensamblado con éxito, todos los `obj/*.debug`, `*.vars` y `*.sym` se devuelven en `debug`. La página los escribe, junto con todos los fuentes de texto, en el sistema de archivos del emulador, con sus nombres base, y ahí los lee el depurador de v32sim (capítulo [15](15-the-debugger.es.md)).

### media.js bajo demanda

`media.js` es un script que hace una sola asignación: `window.V32IDE_MEDIA = { js, wasm }`, el cargador como texto y el módulo comprimido. No forma parte de `ide.js`. Cuando `convert()` lo necesita por primera vez, el worker envía `{ media: true }`; la página añade un elemento `<script>` que carga `media.js` de junto a `ide.js` (o lo encuentra ya presente, como en `v32ide.html`) y devuelve las dos cadenas. El worker carga el texto con `importScripts` desde otra URL de Blob y compila el módulo. Si falta el archivo, `tools.media` falla y el constructor recurre al navegador.

## Partes que solo tiene la página

### El lector de tutoriales

`ide/reader.js` es el panel, `ide/markdown.js` convierte Markdown en HTML. Las páginas se dibujan en el navegador, para que los archivos que muestra el lector sean exactamente los que muestra GitHub: no hay nada que generar ni mantener al día, un curso puede poner sus propios `.md` junto a una página, y sirve cualquier servidor web que entregue archivos. Todo lo que hay en un archivo se escapa. Del HTML solo pasan unas pocas etiquetas sencillas sin atributos, como `<kbd>` y `<details>`, y un enlace se sigue solo si es relativo, `http`, `https` o `mailto`, así que una página de una biblioteca no puede ejecutar un script. El lector sabe lo que hay por `library.json`, el índice que escribe `tools/library.py` de v32ref: las páginas por series, los ejemplos con los archivos que necesita cada uno, y las palabras que busca F1. Toma los archivos de una dirección o de un `.zip`.

### Las teclas de vi

`ide/vi.mjs` se empaqueta en `ide/vi.js`, aparte de `editor.js`, para que `WITHOUT=vi` pueda quitarlo. No puede traer su propia copia de CodeMirror: la biblioteca reconoce sus propios objetos por identidad, y una extensión hecha con una segunda copia no funcionaría en el editor. Por eso `editor.mjs` exporta, como `parts`, los nombres de CodeMirror que importan las teclas de vi, y `tools/editor.sh` hace que esbuild sustituya cada importación de un módulo `@codemirror/` en `vi.mjs` por constantes tomadas de `V32EDITOR.parts`. Un codemirror-vim más nuevo que importe otro nombre detiene el empaquetado hasta que se añada el nombre a `parts`.

## El constructor en Node

Node es un motor de JavaScript para la línea de órdenes, con archivos y procesos. También ejecuta WebAssembly. Como `build.js` pide las herramientas a quien lo llama, solo cambian las fábricas: `ide/node-tools.js` las carga desde `build/ide/`, las que estén ahí. Este script, [examples/v32build.js](examples/v32build.js), construye un cartucho a partir de una carpeta de proyecto:

```js
#!/usr/bin/env node
// v32build.js PROJECT_FOLDER: a project folder to NAME.v32, with the IDE's builder. V32EMU: the v32emu tree.
const fs = require('fs'), path = require('path');
const emu = process.env.V32EMU || '../v32emu';
const V32BUILD = require(path.resolve(emu, 'ide/build.js'));
const tools = require(path.resolve(emu, 'ide/node-tools.js')).load(path.resolve(emu, 'build/ide'));

function read(dir, to = '', out = {}) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (/^(\.|obj$|bin$|build$|node_modules$)/.test(e.name)) continue;
    const at = path.join(dir, e.name);
    if (e.isDirectory()) read(at, to + e.name + '/', out);
    else if (!/\.v32$/i.test(e.name)) out[to + e.name] = new Uint8Array(fs.readFileSync(at));
  }
  return out;
}

(async () => {
  const folder = path.resolve(process.argv[2] || '.'), name = path.basename(folder);
  const r = await V32BUILD.build({ name, files: read(folder) }, tools);
  for (const line of r.log) console.log(line);
  if (!r.ok) process.exit(1);
  fs.mkdirSync(path.join(folder, 'obj'), { recursive: true });
  fs.writeFileSync(path.join(folder, r.base + '.v32'), r.rom);
  for (const f in r.debug) fs.writeFileSync(path.join(folder, 'obj', f), r.debug[f]);
})();
```

Sobre el proyecto de dos archivos, en una carpeta `game`, después de `make ide`:

```sh
$ V32EMU=$HOME/v32/v32emu node v32build.js game
v32cc -g -Wall src/main.c src/square.c -o obj/game.asm --rom-xml obj/game.xml --rom-xml-ext --no-build-scripts
v32as -g obj/game.asm -o obj/game.vbin --no-build-scripts
game.v32: 147 words of program, 1 texture, 0 sounds, 2 KB, in 0.4 s
```

No necesita ningún compilador en la máquina, solo Node y `build/ide/`. No hay argumento `decodeAudio`, así que aquí es un error un sonido que no lean ni los decodificadores integrados ni MEDIAtoVIRCON. Ejecuta el cartucho en el emulador sin interfaz (capítulo [4](04-headless-and-tests.es.md)) para comprobarlo:

```sh
$ v32emu-headless -B StubBios.v32 --max-frames=120 --exit-status game/game.v32; echo $?
2
```

2 significa que seguía ejecutándose al llegar al límite de fotogramas.

El mismo proyecto compilado en una máquina nativa, con las dos líneas de órdenes del registro, un `.vtex` con los mismos píxeles y `packrom`, dio un archivo idéntico byte a byte (`cmp`).

## Cómo se comprueba la igualdad con las herramientas nativas

La afirmación de que el IDE acepta y produce lo mismo que la línea de órdenes la comprueban unos scripts de `tests/`, cada uno de los cuales compila un corpus dos veces y compara.

| script | corpus | qué se compara |
|---|---|---|
| `ide.js TOOLS V32CC V32AS FOLDER PACKROM` | todos los proyectos con una definición de ROM bajo FOLDER | cartuchos enteros; necesita Python con Pillow para las texturas nativas |
| `ide_cs.js TOOLS V32CSHARP V32CC V32AS` | los ejemplos y las pruebas de v32csharp | `.vbin` |
| `ide_cxx.js TOOLS V32CXX V32BASIC V32CC V32AS` | las demos, ejemplos y pruebas de ambos | `.vbin`, o que ambos lo rechacen |
| `ide_libs.js TOOLS V32CC HEADLESS BIOS` | C junto a C++, objetos (`.v32o`) y bibliotecas (`.v32a`) de ambos compiladores, ejecutados en el emulador sin pantalla | la respuesta correcta en la RAM, o el error correcto |
| `ide_asm_opt.js TOOLS V32REF HEADLESS BIOS` | los ejemplos en ensamblador de v32ref con y sin v32opt, ejecutados | las mismas imágenes |
| `ide_lua.js TOOLS V32LUA V32AS` | las pruebas y demos de v32lua | ensamblador y `.vbin` |
| `ide_paths.js TOOLS` | creado en el propio script | que se encuentren los archivos convertidos a los que se cambió el nombre |

`ide.js` toma las líneas de órdenes del registro del propio constructor y las ejecuta con los binarios nativos, de modo que la comparación es de las herramientas, no de dos ideas sobre sus opciones.

```sh
$ node tests/ide_cs.js build/ide ../v32csharp ../v32cc ../v32as
v32csharp in the IDE: 36 programs the same, 4 refused by both, 0 different; the slowest took 1531 ms
```

`ide_cs.js` pide que el v32csharp nativo esté compilado con clang, como el de WebAssembly: gcc ordena dos prototipos de otra manera.

## Pruébalo

1. En `build/ide/`, ejecuta `ls -l *.wasm`. Después, `for f in *.wasm; do echo $f $(gzip -9c $f | base64 -w0 | wc -c); done` muestra lo que cada herramienta añade a `ide.js`: aproximadamente la mitad de su tamaño en bruto. El de Lua es el mayor de los compiladores.
2. Guarda el script anterior y compila con él uno de tus proyectos. El registro muestra las líneas de órdenes; ejecútalas en una máquina nativa en la misma carpeta y compara los archivos `.vbin` con `cmp`. Con las mismas versiones de las herramientas son idénticos.
3. Añade `console.error(args, Object.keys(out))` antes del `return` en `run()` y vuelve a compilar con el script. Cada herramienta imprime sus argumentos y todos los archivos que vio y creó. Quita la línea después.
4. Crea una carpeta con `a.c` y `b.c` que definan ambos `main`, y compílala. Aparece el `duplicate definition of 'main'` del enlazador, con archivo y línea, como desde la línea de órdenes.
5. Crea una carpeta con `level.tmx`, un mapa cuya capa `ground` tenga los datos CSV `1,2,0,3` y cuyo conjunto de baldosas tenga `firstgid="1"`, y un `main.c` con `embedded int[ 4 ] map = "obj/ground.vmap";` que imprima `map[ 1 ]`. Se compila sin ningún paso de conversión, y el valor es 1.

Anterior: [El IDE: compilarlo y trabajar en él](10-the-ide.es.md) · Arriba: [Índice](README.es.md) · Siguiente: [Dentro del IDE: el editor y los proyectos](12-editor-and-projects.es.md)
