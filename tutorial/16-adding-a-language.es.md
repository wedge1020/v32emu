[English](16-adding-a-language.md) | **Español** | [Français](16-adding-a-language.fr.md)

# 16. Añadir un lenguaje

Este capítulo añade un lenguaje al IDE, desde la primera prueba del traductor hasta la documentación. El lenguaje es real y pequeño: [v32pic](examples/v32pic/v32pic.c), unas 150 líneas de C que traducen la descripción de una imagen a C para v32cc. Todos los cambios que necesita en el árbol están en un solo parche, [examples/v32pic/v32pic.diff](examples/v32pic/v32pic.diff). El capítulo recorre el parche en el orden en que se pueden probar sus partes, dice por qué está cada fragmento y muestra qué falla sin él.

Da por sabidos los capítulos [10](10-the-ide.es.md) a [12](12-editor-and-projects.es.md): cómo decide el IDE qué es un proyecto, cómo se ejecuta una herramienta de línea de órdenes en un worker y cómo están montados el editor y la página.

## Contenido

- [Qué tiene que ser una herramienta para poder añadirla](#qué-tiene-que-ser-una-herramienta-para-poder-añadirla)
  - [La lista de comprobación](#la-lista-de-comprobación)
  - [Si arranca otros programas](#si-arranca-otros-programas)
  - [Si está escrita en C++ o usa flex y bison](#si-está-escrita-en-c-o-usa-flex-y-bison)
  - [Si necesita archivos de datos](#si-necesita-archivos-de-datos)
  - [Si no está escrita en C](#si-no-está-escrita-en-c)
- [Tres clases de lenguaje](#tres-clases-de-lenguaje)
- [El ejemplo: v32pic](#el-ejemplo-v32pic)
- [Aplicar el parche](#aplicar-el-parche)
- [Paso 1: en nativo](#paso-1-en-nativo)
- [Paso 2: WebAssembly, probado en Node](#paso-2-webassembly-probado-en-node)
- [Paso 3: dentro del worker](#paso-3-dentro-del-worker)
- [Paso 4: build.js](#paso-4-buildjs)
  - [Reconocer el proyecto](#reconocer-el-proyecto)
  - [La rama](#la-rama)
  - [Varios archivos fuente e inclusiones](#varios-archivos-fuente-e-inclusiones)
  - [Definiciones de ROM y texturas](#definiciones-de-rom-y-texturas)
- [Paso 5: la página](#paso-5-la-página)
- [Paso 6: el modo del editor](#paso-6-el-modo-del-editor)
- [Paso 7: una plantilla y sus traducciones](#paso-7-una-plantilla-y-sus-traducciones)
- [Paso 8: un campo en el diálogo Opciones](#paso-8-un-campo-en-el-diálogo-opciones)
- [Paso 9: código generado para regiones y bucles](#paso-9-código-generado-para-regiones-y-bucles)
- [Paso 10: pruebas](#paso-10-pruebas)
- [Paso 11: documentación](#paso-11-documentación)
- [Todos los sitios](#todos-los-sitios)
  - [Cómo lo hizo V32BASIC](#cómo-lo-hizo-v32basic)
  - [Una lista de comprobación para copiar](#una-lista-de-comprobación-para-copiar)
- [Pruébalo](#pruébalo)

## Qué tiene que ser una herramienta para poder añadirla

El IDE ejecuta una herramienta como lo hace un Makefile: pone archivos en un directorio, llama a `main()` con una lista de argumentos, espera y vuelve a leer el directorio (capítulo [11](11-inside-the-ide.es.md#run-paso-a-paso)). No tiene terminal, ni un segundo proceso, ni más sistema de archivos que el que él mismo ha llenado. Una herramienta que vive dentro de esos límites se añade sin tocar su código fuente.

### La lista de comprobación

| requisito | por qué | qué falla si no |
|---|---|---|
| se ejecuta desde una línea de órdenes, `herramienta [opciones] ARCHIVO -o SALIDA` | `callMain(args)` es la única entrada | una herramienta que solo tenga interfaz gráfica o de biblioteca necesita que se le escriba un `main` |
| lee y escribe archivos corrientes, en las rutas que se le dan, relativas al directorio actual | el proyecto está en `/p`, el directorio actual; no existe nada de tu máquina | una ruta `/usr/share/...` fija en el código no encuentra nada |
| estado de salida 0 si va bien, distinto de 0 si falla | `build()` se detiene con él | una traducción fallida sigue hasta v32cc con medio archivo |
| nunca pregunta nada, nunca lee el terminal | no hay terminal; la entrada estándar no está conectada a nada útil | el worker se cuelga o lee fin de archivo |
| errores como `ARCHIVO:LÍNEA:COLUMNA: error: TEXTO` (columna opcional), avisos con `warning:` | `understand()`, en `ide/build.js`, los convierte en la lista y los subrayados | el texto solo aparece en el registro, y el IDE añade "v32pic failed (1)" |
| si escribe C: `#line N "ARCHIVO"` antes de lo que sale de la línea N | así v32cc informa de *sus* errores, y escribe sus archivos de depuración, referidos a tu fuente | los errores nombran un archivo generado en `obj/`, los puntos de interrupción no funcionan |
| si escribe ensamblador: sus propios comentarios `;@src ARCHIVO:LÍNEA` | `v32as -g` construye con ellos el archivo de depuración (capítulo [15](15-the-debugger.es.md#los-archivos-de-depuración)) | el depurador solo muestra ensamblador |
| pasa `-g` adelante, o escribe siempre la información de líneas | el IDE siempre compila con información de depuración | no hay depuración a nivel de fuente |
| `-o` para nombrar la salida | `build()` pone en `obj/` todo lo que produce | la salida cae donde están los archivos del proyecto |

`understand()` acepta esta forma de línea:

```js
    const m = /^(.+?):(\d+)(?::(\d+))?:\s*(fatal error|error|warning|note)?:?\s*(.*)$/i.exec(l);
```

Una línea de esta forma sin palabra de gravedad cuenta como error, a no ser que contenga `warn`. Una herramienta que muestre su progreso como `pass:2: done` hará aparecer errores fantasma.

Hay una propiedad más que sale gratis: la herramienta no tiene por qué ser reentrante. El IDE crea una instancia nueva para cada ejecución, así que las variables globales y la memoria sin liberar son tan inofensivas como en un proceso.

### Si arranca otros programas

v32csharp y V32BASIC ejecutan v32cc ellos mismos. En un navegador no hay procesos. Esto es lo que hace Emscripten con esas llamadas, visto con un programa compilado con 4.0.9 y ejecutado en Node:

```text
fork -1 Function not implemented
/bin/sh: 1: v32cc: not found
system 32512
popen NULL Function not implemented
```

`system()` es una trampa: **en Node**, el `system()` de Emscripten arranca un intérprete de órdenes de verdad en tu máquina, así que una prueba en Node puede salir bien mientras la misma herramienta falla en el navegador, donde no hay intérprete (leído en el `libcore.js` de Emscripten; no probado en un navegador).

La salida es [ide/handover.c](../ide/handover.c) (capítulo [11](11-inside-the-ide.es.md#donde-había-procesos)): el `Makefile` cambia el nombre de `fork`, `execvp` y `waitpid` con `-D`, `ide_execvp` escribe la línea de órdenes en `obj/next` y termina, y `build()` la ejecuta. Esto cubre exactamente un patrón: **lo último que hace la herramienta es ejecutar un programa y transmitir su estado**. No cubre

- dos programas seguidos (la herramienta terminaría en el primero): dale a la herramienta una opción que pare después de traducir, y deja que `build()` llame al resto, como hace con v32c++;
- leer la salida del otro programa (`popen`, tuberías): eso hay que reescribirlo;
- `posix_spawn` o `system()`: cámbiales también el nombre y escribe el sustituto.

En resumen, mejor un traductor que solo traduzca. v32pic no ejecuta nada.

### Si está escrita en C++ o usa flex y bison

Para C++, usa `em++` (junto a `emcc`) con las mismas opciones, y añade `-fexceptions` si el código lanza excepciones. Emscripten no captura excepciones por omisión. Un `throw 3;` con su `catch` correspondiente, compilado sin la opción, termina el programa con un error de JavaScript sin capturar; con `-fexceptions` imprime lo que imprima el bloque `catch`.

flex y bison se ejecutan en tu máquina, no en el navegador. Genera primero los archivos `.c` en nativo y compílalos, como hace el `Makefile` con v32as, y haz que la regla falle con un mensaje claro cuando falten:

```makefile
	@test -f $(V32AS)/build/parser.tab.c || { echo "make ide: no v32as, built, at V32AS=$(V32AS)"; exit 2; }
```

Con otros archivos generados pasa lo mismo. El ensamblador con `.incbin` de v32lua, que solo entiende un ensamblador nativo, lo convierte en C `tools/luaruntime.py`.

### Si necesita archivos de datos

Las cabeceras, un runtime, una biblioteca: van al sdk, el bloque de archivos que cada instancia de herramienta encuentra bajo `/sdk` (capítulo [11](11-inside-the-ide.es.md#el-bloque-del-sdk)). Son tres cambios, tal como los tiene V32BASIC:

1. copia los archivos en la regla `$(I)/sdk.made`: `cp -R $(V32BASIC)/lib/V32BASIC $(I)/sdk/basic`, y añádelos a los prerrequisitos de la regla;
2. dile a la herramienta dónde están, al compilar: `-DV32BASIC_LIBDIR='"/sdk/basic"'`, o con una opción o una variable de entorno que la herramienta ya tenga;
3. nada más: `tools/ide.py` empaqueta toda la carpeta `sdk/`.

El sdk va incluido en la descarga de cada visitante. Copia lo que haga falta para compilar, no los ejemplos del proyecto.

### Si no está escrita en C

El requisito no es C, sino la interfaz que usa `build()`. A una factoría de `tools` se la llama con `{ print, printErr }` y devuelve, al cabo de un rato, un objeto con `FS` (`mkdirTree`, `writeFile`, `readFile`, `readdir`, `stat`, `isDir`, `chdir`) y `callMain(args)`. Cualquier cosa que ofrezca eso puede ser una herramienta. Las posibilidades, ninguna de ellas probada con este IDE:

| escrita en | qué hay |
|---|---|
| Rust | el objetivo `wasm32-unknown-emscripten` produce la interfaz de arriba |
| JavaScript o TypeScript | nada de WebAssembly: llama a sus funciones desde una rama de `build()`, con cadenas en lugar de archivos |
| Go, Zig, cualquiera con objetivo WASI | un `.wasm` que quiere un anfitrión WASI: un adaptador tiene que ofrecer archivos y argumentos y presentar `FS` y `callMain` |
| Python, Ruby, Java, C# | su entorno de ejecución también hay que compilarlo para el navegador; eso son megabytes y un proyecto aparte |

Para un traductor corto en un lenguaje interpretado, reescribirlo en C o en JavaScript suele dar menos trabajo que cargar con su intérprete.

## Tres clases de lenguaje

| el traductor escribe | después el IDE ejecuta | ejemplos | los errores y las líneas vienen de |
|---|---|---|---|
| C | v32cc, v32as | v32csharp, v32c++, V32BASIC, v32pic | el traductor, y v32cc a través de `#line` |
| ensamblador | v32as | v32lua | el traductor, y los comentarios `;@src` |
| el propio programa (`.vbin`) | nada | `v32as --hex` (capítulo [17](17-machine-code.es.md)) | el traductor, que además tiene que escribir `NOMBRE.vbin.debug` |

La primera es la que menos trabajo da: la asignación de registros, la convención de llamada y los archivos de depuración vienen de v32cc.

## El ejemplo: v32pic

Un programa v32pic es una lista de sentencias, una por línea. Lo que va antes de `frame` ocurre una vez; lo que lo sigue, 60 veces por segundo. Este es [examples/v32pic/sunrise.pic](examples/v32pic/sunrise.pic), que es también la plantilla del IDE que añade el parche:

```text
# the sun rises, and sets
let height = 300
let step = 1

frame
background 20 30 80
color 255 200 40
box 290, height, 60, 60
...
let height = height - step
when height < 60: let step = 0 - 1
when height > 300: let step = 1
```

El traductor está hecho para este capítulo, y sus decisiones son la lista de comprobación:

- se ejecuta como `v32pic ARCHIVO.pic -o ARCHIVO.c` y sale con 0 o 1;
- `wrong()` imprime `ARCHIVO:LÍNEA:COLUMNA: error: TEXTO`, sigue para encontrar más errores, y `main` borra el archivo de salida si hubo alguno;
- antes del C de cada sentencia escribe `#line`;
- las expresiones pasan a C casi tal como están: solo se comprueban los nombres, y reciben el prefijo `pic_` para que una variable llamada `while` o `main` no haga daño;
- no incluye nada propio: `pic_box` se escribe en cada salida.

Dejar pasar las expresiones significa que algunos errores los encuentra más tarde v32cc. v32pic acepta `box a, a, a, 1 2` y v32cc lo rechaza:

```text
f.pic:3:33: fatal error: expected ','
```

El archivo y la línea son los del `.pic`, gracias a `#line`. La columna es la del C generado. Ese es el precio del atajo, y todo traductor a C lo paga en alguna medida.

## Aplicar el parche

En un árbol donde funcione `make ide` (capítulo [10](10-the-ide.es.md#la-línea-de-make)):

```sh
patch -p1 < tutorial/examples/v32pic/v32pic.diff
sh tools/editor.sh
make ide SDL3_WEB=$HOME/sdl3-web
```

`tools/editor.sh` necesita Node, npm y el registro de npm; el parche modifica `ide/editor.mjs` y no contiene el `ide/editor.js` generado. `patch -R -p1` con el mismo archivo lo quita de nuevo. El parche del capítulo [17](17-machine-code.es.md) toca las mismas líneas, así que aplica uno de los dos a un árbol limpio.

Los pasos que siguen son el camino por el que se llega a ese parche.

## Paso 1: en nativo

Antes de tocar nada del IDE, la cadena de pasos tiene que funcionar con las herramientas nativas. Es la referencia con la que se comparará el IDE.

```sh
mkdir -p obj
cc -std=gnu99 -Wall -Wextra -O2 ../v32emu/tutorial/examples/v32pic/v32pic.c -o v32pic
cp ../v32emu/tutorial/examples/v32pic/sunrise.pic .
./v32pic sunrise.pic -o obj/sunrise.c
../v32cc/bin/v32cc -g obj/sunrise.c -o obj/sunrise.asm --rom-xml obj/sunrise.xml --rom-xml-ext --no-build-scripts
../v32as/bin/v32as -g obj/sunrise.asm -o obj/sunrise.vbin --no-build-scripts
packrom obj/sunrise.xml -o sunrise.v32
```

El C generado empieza así:

```c
void main( void ) {
#line 2 "sunrise.pic"
int pic_height; pic_height = 300;
#line 3 "sunrise.pic"
int pic_step; pic_step = 1;
```

**Comprueba** tres cosas. Los errores, con un `bad.pic` de las cuatro líneas `let x = 1`, `box x, y, 2`, `frame` y `  colour 1 2 3`:

```text
$ ./v32pic bad.pic -o bad.c; echo $?
bad.pic:2:8: error: there is no `y` yet: let y = 0
bad.pic:2:12: error: a comma and 1 more are missing
bad.pic:4:3: error: `colour` is not a statement: let, color, background, box, text, when, frame
3 errors
1
```

El archivo de depuración nombra la fuente:

```text
$ grep sunrise.pic obj/sunrise.vbin.debug | head -3
0x200000DF,sunrise.pic,2,main
0x200000E3,sunrise.pic,3,main
0x200000E7,sunrise.pic,6,main
```

Y el depurador se detiene en ella (capítulo [4](04-headless-and-tests.es.md)):

```text
v32sim> break sunrise.pic:8
[break] 0x2000010F (sunrise.pic:8 in main)
...
v32sim> print pic_height
pic_height(0x003FFFED): 0x0000012C
```

**Sin `#line`** (borra el único `fprintf` que lo escribe) el programa sigue compilando y ejecutándose. Un error que encuentre v32cc aparece ahora como `obj/f.c:10:33`, un archivo que el usuario nunca escribió, y en el IDE un clic junto a una línea del `.pic` responde:

```text
no breakpoint at main.pic:7: [ERROR] break: no code at or after main.pic:7
```

## Paso 2: WebAssembly, probado en Node

La parte del parche que toca el `Makefile`:

```diff
+V32PIC   ?= tutorial/examples/v32pic
...
+$(I)/v32pic.js: $(V32PIC)/v32pic.c | $(I)
+	$(EMCC) -std=gnu99 $(TOOLF) -sEXPORT_NAME=V32PIC -o $@ $<
```

y `v32pic` añadido a `IDETOOLS`, de donde salen los prerrequisitos de `$(W)/ide.js` (más abajo). `TOOLF` es el conjunto de opciones que comparten todas las herramientas (capítulo [11](11-inside-the-ide.es.md#las-opciones-del-compilador)). `-sEXPORT_NAME` es el nombre de la función factoría; tiene que ser único, porque todos los cargadores acaban en un mismo script. Una herramienta que tenga su propio proyecto lleva `V32PIC ?= ../v32pic` y una línea `test -f` que nombre la variable cuando falten las fuentes.

En `ide/node-tools.js`, una entrada para que Node pueda cargarla:

```js
pic: tool('v32pic'),
```

**Comprueba**: ejecuta el módulo a mano, antes de que `build()` sepa nada de él. Esto es lo que hace `run()`, escrito paso a paso:

```js
const tools = require('./ide/node-tools.js').load('build/ide'), fs = require('fs');
(async () => {
  const M = await tools.pic({ print: console.log, printErr: console.log });
  M.FS.mkdirTree('/p/obj'); M.FS.writeFile('/p/sunrise.pic', fs.readFileSync(process.argv[2])); M.FS.chdir('/p');
  console.log('status', M.callMain(['sunrise.pic', '-o', 'obj/sunrise.c']));
  process.stdout.write(Buffer.from(M.FS.readFile('/p/obj/sunrise.c')));
})();
```

Imprime `status 0` y a continuación el mismo C, byte a byte, que escribió el programa nativo. Los errores salen por `printErr`. El resultado es pequeño: `v32pic.wasm` ocupa 25 KB, y unos 16 KB dentro de `ide.js` después de gzip y base64.

**Prerrequisito olvidado**: la regla existe pero `$(W)/ide.js` no depende de ella. El parche añade la herramienta a la lista de la que salen los
prerrequisitos:

```make
$(if $(filter c,$(LANGS)),v32pic)
```

Es un término más de `IDETOOLS`: v32pic entra cuando C está entre los `LANGS`, puesto que necesita v32cc. Sin el término, en un árbol recién sacado
no se construye ningún módulo, y el último paso se detiene:

```text
FileNotFoundError: [Errno 2] No such file or directory: 'build/ide/v32pic.wasm'
```

En un árbol donde ya se construyó una vez, el fallo es más silencioso: un traductor que has editado no se recompila, y la página se queda con el antiguo.

## Paso 3: dentro del worker

Una sola entrada lleva la herramienta al navegador. `tools/ide.py` tiene una tabla de todas las herramientas, `all_tools`, y el parche añade una fila al final:

```python
'pic': ('v32pic', 'V32PIC', 'c', ())
```

Los campos son la clave con la que `build()` encuentra la herramienta, el nombre de sus archivos, el nombre de su factoría, los lenguajes que la
necesitan y sus carpetas en el sdk (ninguna). A partir de las filas cuyos lenguajes están entre los de `LANGS`, `ide.py` empaqueta los módulos, añade los
cargadores al programa del worker y escribe allí una lista de claves y factorías, `V32IDE_MAKE`. `ide/worker.js` compila los módulos y
construye `tools` a partir de esa lista, así que no necesita ninguna línea para una herramienta nueva. El tercer campo de aquí y la condición de `IDETOOLS` tienen que decir lo
mismo.

**Comprueba**: `make ide`, abre la página con la consola de desarrollo (F12) y busca errores. La herramienta no se llama hasta el paso 4.

Si se omite la fila y el resto del parche está en su sitio, solo fallan los proyectos v32pic: `No compilado: 1 error`, `tool is not a function`.
El mismo mensaje aparece en Node cuando a `node-tools.js` le falta la entrada.

## Paso 4: build.js

### Reconocer el proyecto

`sources()` decide el lenguaje por los nombres de los archivos (capítulo [10](10-the-ide.es.md#cómo-decide-el-ide-qué-es-un-proyecto)). Un lenguaje nuevo necesita un puesto en ese orden:

```diff
+  const pic = cs.length || cxx.length || bas.length || c.length ? [] : kind('pic');
+  const lua = cs.length || cxx.length || bas.length || c.length || pic.length ? [] : [...kind('lua'), ...kind('p8'), ...kind('tic')];
-  return { ..., c, lua, language: ... : c.length ? 'c' : lua.length ? 'lua' : kind('asm').length ? 'asm' : '' };
+  return { ..., c, pic, lua, language: ... : c.length || pic.length ? 'c' : lua.length ? 'lua' : kind('asm').length ? 'asm' : '' };
```

La posición dice qué gana en una carpeta mezclada. v32pic va después de C: un proyecto con `main.pic` y un `x.c` es un proyecto en C, y nada dice que el `.pic` se ha ignorado. Se puede defender, ya que la salida de un traductor suele guardarse junto a su fuente. La alternativa es la clasificación que usa C++ frente a C (`first()` compara el mejor archivo de cada uno), y una línea en el registro, como la de C++.

`language` es lo que pregunta el resto de la página cuando tiene que *escribir* código fuente (paso 9) y cuando compone el diálogo Opciones. El parche responde `'c'` para v32pic.

`build()` también tiene que sacar `pic` de lo que devuelve `sources()`:

```diff
-    const { all, kind, own, main, plusplus, cs, cxx, bas, c, lua, language } = sources(files, name);
+    const { all, kind, own, main, plusplus, cs, cxx, bas, c, pic, lua, language } = sources(files, name);
```

### La rama

Cada lenguaje es una rama de una cadena de `if` que termina con texto ensamblador en `obj/`. Esta es toda la de v32pic:

```js
    } else if (pic.length) {
      const top = pic.sort((a, b) => main(a) - main(b) || (a < b ? -1 : 1));
      if (top.length > 1 && main(top[0]) === 3) throw new Wrong(tr('several .pic files: call the one to build main.pic'));
      const args = [top[0], '-o', `obj/${base}.c`];
      log.push('v32pic ' + args.join(' '));
      let r = await run(tools.pic, args, input, tools.sdk);
      log.push(...r.said); messages.push(...understand(r.said));
      if (r.status !== 0) { if (!messages.some(m => m.kind === 'error')) fail(`v32pic failed (${r.status})`); return result; }
      const then = ['-g', ...hints, ...free(options.cc), `obj/${base}.c`, '-o', `obj/${base}.asm`, '--rom-xml', `obj/${base}.xml`, '--rom-xml-ext', '--no-build-scripts'];
      log.push('v32cc ' + then.join(' '));
      r = await run(tools.cc, then, r.files, tools.sdk);
      log.push(...r.said); messages.push(...understand(r.said));
      if (r.status !== 0) { if (!messages.some(m => m.kind === 'error')) fail(`v32cc failed (${r.status})`); return result; }
      made = r.files; assembly = `obj/${base}.asm`;
```

Las partes que tiene cada rama:

- **Elegir el archivo.** Aquí `main()` no es el de C: clasifica un nombre (0 como el `<binary>` de la definición de ROM, 1 `main`, 2 como el proyecto, 3 otro). Ordena por categoría y después por nombre. Si el mejor es de categoría 3 y hay varios, pregunta en vez de adivinar. `throw new Wrong(...)` termina la compilación con un mensaje en la lista.
- **Registrar la línea de órdenes** antes de ejecutarla. Es como un usuario reproduce la compilación en un terminal, y como la prueba del paso 10 obtiene sus órdenes.
- **Pasar las opciones tecleadas.** `free()` separa en palabras un campo del diálogo Opciones y quita los niveles `-O`. `hints` es `--emit-hints` cuando se va a ejecutar el optimizador, y vacío en caso contrario. Después v32opt trabaja sobre el ensamblador de esta rama como sobre cualquier otro (capítulo [11](11-inside-the-ide.es.md#el-paso-del-optimizador)).
- **Ejecutar**, sobre `input`: los archivos del proyecto más los mapas de Tiled convertidos.
- **Recoger** las líneas de salida y los diagnósticos.
- **Parar si falla**, y decir algo si la herramienta no dijo nada que `understand()` reconociera.
- **Pasar** `r.files`, todos, a la herramienta siguiente.
- Fijar `made` y `assembly`. El código común que sigue a la cadena ejecuta v32as, busca los recursos y empaqueta.

El mensaje `several .pic files: ...` está dentro de `tr()`, así que necesita traducciones (paso 7). Las dos líneas "failed" del parche son cadenas sin más y se quedan en inglés; las otras ramas usan `tr('{0} failed ({1})', 'v32cc', r.status)`, que ya tiene sus traducciones, y el código nuevo debería hacer lo mismo.

El mensaje para un proyecto sin nada que compilar enumera las extensiones (`no hay nada que compilar: el proyecto no tiene ningún archivo .c, .cpp, ...`). El parche no le añade `.pic`; un cambio terminado lo hace, en los tres sitios (el texto y dos traducciones).

**Comprueba** en Node, con el constructor entero:

```sh
node ../v32emu/tutorial/examples/v32build.js sunrise      # una carpeta con sunrise.pic
```

```text
v32pic sunrise.pic -o obj/sunrise.c
v32cc -g obj/sunrise.c -o obj/sunrise.asm --rom-xml obj/sunrise.xml --rom-xml-ext --no-build-scripts
v32as -g obj/sunrise.asm -o obj/sunrise.vbin --no-build-scripts
sunrise.v32: 399 words of program, 0 textures, 0 sounds, 2 KB, in 0.2 s
```

Con `a.pic` y `b.pic` el resultado es que te pide un `main.pic`; con `a.pic` y `main.pic`, se compila `main.pic`.

### Varios archivos fuente e inclusiones

v32pic lee un solo archivo y no tiene sentencia de inclusión. Un lenguaje que la tenga debe decírselo a `build()`, o un archivo incluido parecerá un segundo programa. Las ramas de C, C++, BASIC y Lua descartan todas los archivos que otro archivo nombra. La de BASIC es representativa:

```js
      const basic = all.filter(f => /\.(bas|bi)$/i.test(f)), top = bas.filter(f => !basic.some(g => g !== f && new RegExp("\\$include[ \\t]*:[ \\t]*'[^'\\n]*" + nameOf(f).replace(/[.+]/g, '\\$&') + "'", 'i').test(text(files[g])))).sort((a, b) => main(a) - main(b) || (a < b ? -1 : 1));
```

El traductor en sí no necesita nada especial: todos los archivos están en el sistema de archivos, así que los abre por su ruta relativa. Un lenguaje cuyo compilador recibe todas las unidades a la vez (C++, C#) pasa la lista completa en `args` en lugar de `top[0]`.

### Definiciones de ROM y texturas

La definición de ROM propia de un proyecto se impone a la que escribe el compilador, en el código común. Así, un proyecto v32pic con un `sunrise.xml` que nombre una textura consigue esa textura en el cartucho, convertida desde PNG como de costumbre, aunque v32pic no tiene ninguna sentencia que pueda dibujarla. Un lenguaje que tenga recursos necesita sentencias que se conviertan en líneas `#texture` y `#sound` en el C (V32BASIC: `TEXTURE("ship.png")`), y a partir de ahí `--rom-xml-ext` y el código de recursos hacen el resto.

La rama de C pasa además `-b` a v32cc cuando la definición es de tipo `bios` (`...bios` en sus `args`). La rama de v32pic lo omite, así que no puede compilar una BIOS. Añade `...bios` a `then` si tu lenguaje debe poder.

## Paso 5: la página

Cuatro fragmentos pequeños en `ide/ide.js`, y uno en `ide/worker.js`.

**En qué lenguaje está un archivo.** Una página puede ofrecer solo algunos lenguajes (capítulo [21](21-configuring-the-ide.es.md)). `kindOf` dice a cuál pertenece un archivo, y el parche añade `pic: 'c'`: una página sin C rechaza los archivos `.pic`. Sin la entrada, esa página acepta el archivo, y solo la compilación lo rechaza.

**Qué archivos son de texto.** `pic` se une al patrón `textual`:

```diff
-const textual = /^(c|h|cs|cpp|cc|cxx|hpp|hh|hxx|bas|bi|asm|inc|p8|...
+const textual = /^(c|h|cs|cpp|cc|cxx|hpp|hh|hxx|bas|bi|pic|asm|inc|p8|...
```

Sin eso los proyectos v32pic siguen funcionando, porque `isText()` mira dentro de los archivos de clase desconocida y encuentra texto. La diferencia se ve con un archivo que esa suposición rechaza: uno con un carácter de control, o con una primera línea de más de 4000 bytes.

**Qué archivo se abre primero.** `pic` se añade a los dos patrones de `first()`. Sin eso, un proyecto con `about.txt` y `main.pic` se abre en el archivo de texto. Con la plantilla, que tiene un solo archivo, no se nota.

**Palabras para el autocompletado.** El worker envía una lista por lenguaje cuando la página pide `headers`:

```js
pic: 'let color background box text when frame'.split(' ').map(label => ({ label, type: 'keyword' })),
```

e `ide.js` la guarda en `picWords` y la elige para los archivos `.pic`. Un lenguaje con biblioteca no debería tener la lista tecleada aquí: léela del código de la biblioteca en el sdk (`csharp()`, `cplusplus()` en `worker.js`) o genera un `words.json` a partir de su documentación al construir (`tools/basicwords.py`).

El parche no ofrece autocompletado de los nombres del propio usuario. La función de `ide.js` que los recoge (`names`) conoce las definiciones de tipo C, de Lua y de BASIC; `let NOMBRE` sería un cuarto patrón.

**Comprueba**: abre un archivo `.pic` y pulsa Ctrl+Espacio.

## Paso 6: el modo del editor

`ide/editor.mjs` recibe un StreamLanguage (capítulo [12](12-editor-and-projects.es.md#estado-vista-extensiones)):

```js
const picCode = StreamLanguage.define({
  name: 'v32pic',
  token(s) {
    if (s.eatSpace()) return null;
    if (s.match(/^#.*/)) return 'comment';
    if (s.match(/^"[^"]*"?/)) return 'string';
    if (s.match(/^\d+/)) return 'number';
    const w = s.match(/^[A-Za-z]\w*/);
    if (w) return /^(let|color|background|box|text|when|frame)$/.test(w[0]) ? 'keyword' : 'variableName';
    s.next();
    return 'operator';
  },
  languageData: { commentTokens: { line: '#' } }
});
```

A `token` se le llama con un cursor sobre una línea, debe consumir al menos un carácter y devuelve la clase de lo que ha consumido; `commentTokens` es lo que usa la tecla de comentar (Ctrl+/). En `extensions(file)` la extensión del archivo elige el modo, y entra en dos condiciones que es fácil pasar por alto: la que da al archivo un **margen de puntos de interrupción** y la que activa el autocompletado con las palabras de la página.

```diff
-      c || asm || script || cs || basic ? [breaks, gutter({ class: 'cm-breaks', ...
+      c || asm || script || cs || basic || pic ? [breaks, gutter({ class: 'cm-breaks', ...
```

Después, `sh tools/editor.sh` y `make ide`.

**Reconstrucción olvidada** (el `editor.js` antiguo con todo lo demás nuevo): el programa compila y se ejecuta, el texto no tiene colores y no hay margen de puntos de interrupción. Nada informa de un error. Esta es la omisión que más fácilmente llega a publicarse.

## Paso 7: una plantilla y sus traducciones

`ide/templates.js` recibe una entrada `pic`, cuya clave es lo que enumera el diálogo Nuevo:

```js
pic: { language: 'c', get what() { return tr('v32pic: a moving picture'); }, files: async () => ({ 'main.pic': `# ${tr('the sun rises, and sets')}
let height = 300
...
```

`language: 'c'` es lo que se compara con la lista de lenguajes de la página. Una entrada sin él cuenta como un lenguaje con su propia clave, `pic`, que ninguna página ofrece, así que el diálogo Nuevo no la enumera.

Que la plantilla sea corta y se vea viva: es lo primero que ejecuta un usuario, y la prueba del paso 10 la compila. `get what()` hace que la descripción se traduzca al abrir el diálogo, no al cargar el script (capítulo [18](18-translating.es.md)).

Cada texto nuevo necesita una fila en `lang/ide.es.json` y en `lang/ide.fr.json`. El parche añade tres: el mensaje sobre varios archivos, la descripción de la plantilla y el comentario de la plantilla.

```sh
python3 -I tools/lang.py check -v
```

Si se omite la descripción en francés:

```text
ide.fr.json: 1 of 540 texts have no translation
{
 "v32pic: a moving picture": ""
}
```

`make langcheck` ejecuta esto y las comprobaciones de los documentos. Una traducción que falta no estropea el IDE: el texto se queda en inglés.

**Comprueba**, ahora en el navegador. [examples/new_language.py](examples/new_language.py) recibe la carpeta de compilación, la clave de la plantilla, su archivo, un número de línea y un sustituto erróneo para esa línea; crea un proyecto a partir de la plantilla, lo ejecuta, comprueba que el error se indica en esa línea, y después pone ahí un punto de interrupción y vuelve a ejecutar:

```sh
python3 tutorial/examples/new_language.py build/web pic main.pic 7 'color 255 200'
```

```text
ok    it builds and runs
ok    its errors are at their lines
ok    a breakpoint stops it
```

Escribe `pic.png` y `pic-stopped.png` en el directorio actual. Necesita Python con Playwright y Chromium. Elige una línea que tenga código: en una línea en blanco, el depurador traslada el punto de interrupción a la siguiente y la tercera comprobación falla.

## Paso 8: un campo en el diálogo Opciones

v32pic no tiene opciones, así que el parche no añade ningún campo. Aun así, el diálogo muestra campos según el `language` del proyecto, que es `'c'`: las tres casillas sobre el compilador original y v32c (que la rama de v32pic ignora), y "Más opciones para" v32c, v32cc y v32as. Esto es lo que hace falta para una opción propia de la herramienta. Dale a v32pic `--slow`, 30 imágenes por segundo:

```c
static int   number, errors, count, framed, slow;
...
        else if (!strcmp(argv[i], "--slow")) slow = 1;
...
    if (framed) fputs(slow ? "end_frame(); end_frame(); }\n" : "end_frame(); }\n", out);
```

En `build.js`, la rama pasa adelante el texto guardado:

```js
      const args = [...words(options.pic), top[0], '-o', `obj/${base}.c`];
```

En `ide.js`, dos líneas en el manejador del botón Opciones: un campo, antes del de v32cc,

```js
    ${V32BUILD.sources(files, name).pic.length ? more('pic', 'v32pic', '--slow') : ''}
```

`'pic'` en la lista `OPTIONS` casi al principio del archivo, sin lo cual `more()` no dibuja nada, y en la lista de nombres que se guardan al guardar el diálogo:

```js
  for (const n of ['pic', 'cc', 'cxx', 'bas', 'lua', 'cs', 'as']) if (n in v) about.options[n] = v[n].trim();
```

`more(name, tool, hint)` dibuja "Más opciones para HERRAMIENTA" con la pista como texto de ejemplo, usando un texto que ya está traducido. `words()` separa por los blancos y respeta las comillas dobles. Las opciones se guardan con el proyecto en el navegador. Con `--slow` en el campo, el registro de la compilación siguiente empieza por `v32pic --slow main.pic -o obj/mine.c`, y el sol se mueve a la mitad de velocidad.

Un lenguaje que tenga su propio valor de `language` (paso 9) comprobaría `has('pic')` en lugar de mirar los archivos.

## Paso 9: código generado para regiones y bucles

El editor de texturas escribe `NOMBRE_regions.h`, `.hpp`, `.cs`, `.bi`, `.lua` o `.inc` a partir de las regiones dibujadas, y el editor de sonido ofrece código para los puntos de bucle (capítulos [13](13-textures.es.md) y [14](14-sound.es.md)). Los dos preguntan a `language()`. El parche responde `'c'`, así que una imagen en un proyecto v32pic produce una cabecera de C que un archivo `.pic` no tiene forma de incluir. Eso es aceptable en un lenguaje que no puede dibujar texturas, y erróneo en uno que sí puede.

Un lenguaje que quiera su propio código necesita:

| sitio | cambio |
|---|---|
| `sources()` en `build.js` | devolver su propio valor de `language` |
| `TITLES` y `offered()` en `build.js`; `LANGUAGES` en `ide.js`; las dos listas de lenguajes en `tools/ide.py`; `LANGS` en el `Makefile`; `kindOf`; el `language` de la plantilla | el valor nuevo, o el IDE dice que se hizo sin él |
| `regionsChanged()` en `ide.js` | la extensión de archivo para ese valor, en la tabla `{ c: 'h', cpp: 'hpp', bas: 'bi', cs: 'cs', lua: 'lua', asm: 'inc' }` |
| `code()` en `pixels.js` | una rama que escriba los nombres y las llamadas que definen las regiones |
| `snippet()` en `wave.js` | el código del bucle; sin una rama ofrece C |
| el manejador de Opciones en `ide.js` | `has('pic')` allí donde los campos deban ser distintos |

Si cambias `sources()` sin cambiar `pixels.js`, al dibujar la primera región se detiene con `no such language: pic`.

Las ramas nuevas contienen comentarios traducibles (`tr(...)`), que pedirá la comprobación del paso 7.

## Paso 10: pruebas

La promesa del IDE es que hace lo mismo que la línea de órdenes. La prueba de un lenguaje compila un conjunto de programas dos veces y compara, como `tests/ide_cxx.js` y `tests/ide_cs.js`. Guarda esto como `tests/ide_pic.js`:

```js
// ide_pic.js TOOLS V32PIC V32CC V32AS CARPETA: cada .pic de CARPETA, compilado por el IDE y por las herramientas nativas: el mismo .vbin, o rechazado por ambos
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const [toolsDir, pic, cc, as, folder] = process.argv.slice(2).map(p => path.resolve(p)), B = require('../ide/build.js'), tools = require('../ide/node-tools.js').load(toolsDir);
(async () => {
  let same = 0, refused = 0, bad = 0;
  for (const f of fs.readdirSync(folder).filter(f => /\.pic$/.test(f))) {
    const n = f.slice(0, -4), w = fs.mkdtempSync(path.join(os.tmpdir(), 'idepic-')), src = fs.readFileSync(path.join(folder, f));
    fs.writeFileSync(path.join(w, f), src); fs.mkdirSync(path.join(w, 'obj'));
    const run = (tool, args) => spawnSync(tool, args, { cwd: w }).status === 0;
    const ok = run(pic, [f, '-o', `obj/${n}.c`]) && run(cc + '/bin/v32cc', ['-g', `obj/${n}.c`, '-o', `obj/${n}.asm`, '--no-build-scripts']) && run(as + '/bin/v32as', ['-g', `obj/${n}.asm`, '-o', `obj/${n}.vbin`, '--no-build-scripts']);
    const x = await B.build({ name: n, files: { [f]: new Uint8Array(src) } }, tools);
    const vbin = x.ok && Buffer.from(x.rom).subarray(128, 128 + (x.words + 3) * 4);
    if (!ok && !x.ok) refused++;
    else if (ok && x.ok && vbin.equals(fs.readFileSync(path.join(w, `obj/${n}.vbin`)))) same++;
    else { bad++; console.log('DIFFERS', f, ok, x.ok, x.log.slice(-3).join(' | ')); }
    fs.rmSync(w, { recursive: true });
  }
  console.log(`v32pic in the IDE: ${same} the same, ${refused} refused by both, ${bad} different`);
  process.exit(bad ? 1 : 0);
})();
```

`x.rom` a partir del byte 128 es el bloque de programa del cartucho, que es el archivo `.vbin`: 12 bytes de cabecera y `x.words` palabras. Con una carpeta de un programa correcto y dos erróneos:

```sh
node tests/ide_pic.js build/ide ./v32pic ../v32cc ../v32as corpus
```

```text
v32pic in the IDE: 1 the same, 2 refused by both, 0 different
```

El `process.exit` del final es necesario: Emscripten pone como código de salida de Node el de la última herramienta que ejecutó, así que un script que simplemente llega a su final informa de fallo después de un error de compilación que esperaba.

Compila las herramientas nativas con las fuentes con las que se construyó el IDE. Para la página, añade el lenguaje al bucle de `tests/ide_page.py` que ejecuta cada plantilla, le pone una línea errónea y se detiene en un punto de interrupción.

## Paso 11: documentación

- [docs/IDE.md](../docs/IDE.es.md): un punto en el apartado sobre lo que se compila: extensiones, cómo se elige el programa, qué no está soportado.
- `README.md`: la línea de make y la lista de pruebas.
- `CHANGES.md`.
- El rótulo que `tools/ide.py` escribe al principio de `ide.js`, Los nombres de las herramientas que aparecen en él salen de `all_tools`; el texto de las licencias está escrito a mano, y una herramienta con otra licencia cambia lo que puedes distribuir.
- El comentario encima de la regla `ide:` del `Makefile`.

## Todos los sitios

| archivo | qué | si se olvida |
|---|---|---|
| `Makefile` | variable, regla de compilación, término de `IDETOOLS`, regla del sdk y rutas `-D` si tiene datos | `ide.py` no encuentra el `.wasm`, o conserva uno antiguo |
| `ide/handover.c` (opciones de compilación) | solo si ejecuta v32cc ella misma | la ejecución falla: no hay procesos |
| `tools/ide.py` | fila en `all_tools`, rótulo de licencias | `tool is not a function` |
| `ide/worker.js` | palabras de autocompletado | no hay autocompletado |
| `ide/node-tools.js` | factoría | las pruebas no pueden ejecutarla |
| `ide/build.js` | `sources()`, la rama, el texto de "no hay nada que compilar" | "no hay nada que compilar", o se compila como otra cosa |
| `ide/ide.js` | `kindOf`, `textual`, `first()`, palabras, nombres propios, Opciones, regiones | una página sin el lenguaje acepta sus archivos; se abre el archivo que no es; no hay campo |
| `ide/editor.mjs`, y luego `tools/editor.sh` | modo, margen, condición del autocompletado | sin colores, **sin puntos de interrupción** |
| `ide/pixels.js`, `ide/wave.js` | código generado, si tiene su propio `language` | `no such language` |
| `ide/templates.js` | un programa de partida, con su `language` | los usuarios no tienen de dónde empezar |
| `lang/ide.es.json`, `lang/ide.fr.json` | cada texto nuevo de `tr()` | falla `make langcheck`; se muestra el inglés |
| `tests/` | comparar con las herramientas nativas; `ide_page.py` | nadie se da cuenta cuando se separan |
| `docs/IDE.md`, `README.md`, `CHANGES.md` | lo que los usuarios necesitan saber | |

### Cómo lo hizo V32BASIC

Un lenguaje que ya está en el árbol muestra el conjunto completo, `grep -rn -i basic Makefile ide tools tests`:

| dónde | la parte de V32BASIC |
|---|---|
| `Makefile` | `V32BASIC ?=`, `$(I)/v32basic.js` con `-DV32BASIC_LIBDIR` y los cambios de nombre del relevo, su runtime y `words.json` en `sdk.made` |
| `tools/basicwords.py` | palabras de autocompletado sacadas del `docs/USAGE.md` de V32BASIC |
| `ide/build.js` | `bas` en `sources()`, una rama que sigue `obj/next` e inserta `--rom-xml-ext`, `'$INCLUDE` |
| `ide/ide.js` | `.bas` y `.bi`, nombres propios (`SUB`, `FUNCTION`, `DIM`...), su campo en Opciones, regiones como `.bi` con los números contados sobre todas las imágenes |
| `tools/ide.py` | una fila en `all_tools` |
| `ide/worker.js` | palabras |
| `ide/editor.mjs` | `basicCode`, metaórdenes `'$` y etiquetas |
| `ide/pixels.js`, `ide/wave.js` | subrutina `SPRITEDEF`; puntos de bucle con `ASM` |
| `ide/templates.js`, `lang/` | el programa del sprite y el sonido |
| `tests/ide_cxx.js`, `tests/ide_page.py` | comparación con el nativo y prueba de la página |

### Una lista de comprobación para copiar

```text
[ ] nativo: traduce, estado de salida, errores ARCHIVO:LÍNEA:COL, #line o ;@src, parar en el depurador
[ ] Makefile: variable, regla, IDETOOLS, (archivos del sdk, rutas -D, relevo)
[ ] node-tools.js; ejecutar el módulo a mano en Node
[ ] tools/ide.py: all_tools, rótulo
[ ] ide/worker.js: palabras
[ ] ide/build.js: sources(), language, rama, textos de error
[ ] ide/ide.js: kindOf, textual, first(), palabras, nombres propios, Opciones
[ ] ide/editor.mjs: modo, margen, autocompletado; sh tools/editor.sh
[ ] (pixels.js, wave.js)
[ ] templates.js; lang/*.json; python3 -I tools/lang.py check
[ ] tests/ide_NOMBRE.js, tests/ide_page.py, new_language.py
[ ] docs/IDE.md, README.md, CHANGES.md
```

## Pruébalo

1. Aplica el parche en una copia del árbol, compila y ejecuta `new_language.py` como en el paso 7. Tres líneas con `ok`; `pic-stopped.png` muestra el editor detenido en la línea 7.
2. Quita la línea de `v32pic.c` que escribe `#line`, ejecuta `make ide` y otra vez el script. Las dos primeras comprobaciones pasan (el error de la prueba lo encuentra el propio v32pic), la tercera falla con `no code at or after main.pic:7`.
3. Copia el `ide/editor.js` del árbol sin parche sobre el nuevo y compila. El archivo `.pic` se ve en blanco y negro y no tiene margen de puntos de interrupción. Vuelve a ejecutar `tools/editor.sh`.
4. Añade la opción `--slow` del paso 8 y ponla en el diálogo Opciones. El registro la muestra en la línea de órdenes de `v32pic`.
5. Dale a v32pic una sentencia tuya, por ejemplo `stop` (que termina el programa). Añádela a `statement()`, al patrón del editor, a las palabras del worker y a un programa de prueba; `tests/ide_pic.js` debe seguir informando `0 different`.

Anterior: [El depurador](15-the-debugger.es.md) · Arriba: [Contenido](README.es.md) · Siguiente: [Código máquina en hexadecimal](17-machine-code.es.md)
