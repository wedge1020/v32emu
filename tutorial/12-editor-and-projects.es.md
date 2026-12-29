[English](12-editor-and-projects.md) | **Español** | [Français](12-editor-and-projects.fr.md)

# 12. Dentro del IDE: el editor y los proyectos

El capítulo [11](11-inside-the-ide.es.md) era el worker: entran archivos, sale un cartucho. Este es la otra mitad, la página. Muestra cómo muchos archivos fuente se convierten en un solo script, cómo está montado el editor CodeMirror y cómo se reconstruye, dónde se guardan los proyectos y cuándo se salvan, cómo se tratan las carpetas y los archivos zip, cómo se enchufan los editores de texturas, de mapas de baldosas y de sonido, y cómo ampliar todo esto y probarlo.

## Contenido

- [Palabras del desarrollo web](#palabras-del-desarrollo-web)
- [Cómo se hace un solo archivo](#cómo-se-hace-un-solo-archivo)
- [CodeMirror 6](#codemirror-6)
  - [Estado, vista, extensiones](#estado-vista-extensiones)
  - [editor.mjs, función por función](#editormjs-función-por-función)
  - [El margen de puntos de interrupción y la línea marcada](#el-margen-de-puntos-de-interrupción-y-la-línea-marcada)
  - [Marcas de lint](#marcas-de-lint)
  - [Autocompletado](#autocompletado)
  - [Reconstruir editor.js](#reconstruir-editorjs)
  - [Teclas de vi](#teclas-de-vi)
- [El modelo de proyecto](#el-modelo-de-proyecto)
  - [IndexedDB](#indexeddb)
  - [Cuándo se guardan las cosas](#cuándo-se-guardan-las-cosas)
  - [Carpetas en el disco](#carpetas-en-el-disco)
  - [Carpetas soltadas y archivos zip](#carpetas-soltadas-y-archivos-zip)
- [Estudios](#estudios)
  - [El código de regiones generado](#el-código-de-regiones-generado)
- [Los ejemplos de los tutoriales como proyectos](#los-ejemplos-de-los-tutoriales-como-proyectos)
- [Las plantillas, y cómo añadir una](#las-plantillas-y-cómo-añadir-una)
- [window.v32ide](#windowv32ide)
- [Probar la página](#probar-la-página)
- [Pruébalo](#pruébalo)

## Palabras del desarrollo web

| palabra | significado | la idea de Unix o de C más cercana, y dónde deja de valer |
|---|---|---|
| **DOM** | el árbol de objetos que el navegador construye a partir del HTML; cambiar un objeto cambia la pantalla | un árbol de *widgets* en una biblioteca gráfica; no hay redibujado explícito |
| **evento** (*event*) | una tecla, un clic o un temporizador, entregado a una función registrada (un manejador) | un manejador de señales, salvo que los manejadores nunca interrumpen el código en ejecución: se encolan |
| **promesa** (*promise*), `async`, `await` | un resultado que llega más tarde, y la sintaxis para esperarlo sin bloquear | un trabajo y `wait`, dentro de un solo hilo |
| **script** | un archivo de JavaScript que una página carga con `<script>` | todos los scripts comparten un único espacio de nombres global, como archivos objeto enlazados sin `static` |
| **empaquetador** (*bundler*) | un programa que resuelve las líneas `import` de muchos archivos fuente y escribe un solo script | `ld` con una biblioteca estática: las partes sin usar se descartan |
| **debounce** | reiniciar un temporizador con cada evento y actuar cuando venza | esperar a que la entrada lleve n milisegundos quieta, como hace `VTIME` en un terminal |

## Cómo se hace un solo archivo

`ide.js` es una concatenación. No hay ningún sistema de construcción web: `tools/ide.py`, unas 110 líneas de Python, lee las piezas y las escribe una tras otra con un rótulo de licencia arriba.

| parte | de | tamaño en la construcción usada aquí |
|---|---|---|
| el editor | `ide/editor.js` (incluido en el repositorio) | 551 KB |
| las hojas de estilo, como la cadena `V32IDE_CSS` | `ide.css`, `pixels.css`, `tiles.css`, `tone.css`, `wave.css` | 25 KB |
| el programa entero del worker, como la cadena `V32IDE_WORKER` | las herramientas (comprimidas), sus cargadores, las tablas de mensajes, `audio.js`, `build.js`, `worker.js` | 2.6 MB |
| los scripts de la página | las traducciones, `tmx.js`, `build.js`, los cuatro estudios, los decodificadores de sonido, `templates.js`, `ide.js` | 541 KB |

El orden importa como en un archivo de C sin prototipos: cada parte define una global (`V32EDITOR`, `V32TMX`, `V32BUILD`, `V32PIXELS`, `V32TILES`, `V32TONE`, `V32WAVE`, `V32AUDIO`, `V32TEMPLATES`) que usan las partes posteriores. La mayoría de las partes van envueltas en una función que se llama de inmediato y devuelve sus miembros públicos, la forma habitual en JavaScript de conseguir `static`:

```js
const V32PIXELS = (() => {
```

`build.js` se incluye dos veces, en la página (para `forStock`, `extension` y demás) y en el worker (para compilar).

Las hojas de estilo y el worker van dentro del script para que un solo `<script src>` sea todo lo que necesita una página. `ide.js` crea un elemento `<style>` a partir de la cadena, escribe su HTML en el `<div data-v32ide>` y arranca el worker desde un Blob (capítulo [11](11-inside-the-ide.es.md#el-worker)). Para `v32ide.html`, `ide.py` además incrusta `media.js` e `ide.js` en una página, y pone `embed.js` en una variable de tipo cadena, con `</script` escapado para que el analizador de HTML no cierre el elemento antes de tiempo.

El emulador no forma parte de `ide.js`. La página añade un `<div data-v32emu>` y carga `embed.js` (capítulo [9](09-inside-the-page.es.md)). Lo maneja a través de `window.v32emu`, definido al final de `web/page.js`.

## CodeMirror 6

Un navegador tiene un `<textarea>`, que es el `gets()` de los editores: entra texto, sale texto, sin colores y sin margen. CodeMirror es una biblioteca que dibuja un editor de código en el DOM. Es la única dependencia de terceros de la página.

### Estado, vista, extensiones

Tres ideas bastan para leer `ide/editor.mjs`.

- **Estado** (`EditorState`): un valor inmutable que contiene el documento, la selección, el historial de deshacer y lo que hayan añadido las extensiones. Nunca se modifica. Un cambio es una **transacción** que produce un estado nuevo a partir del antiguo.
- **Vista** (`EditorView`): el objeto en pantalla. Muestra un estado; `view.dispatch(...)` aplica una transacción y redibuja lo que difiera.
- **Extensiones**: todo lo demás. Los números de línea, los atajos de teclado, un lenguaje, un margen, un tema de color son valores de una lista que se entrega al estado al crearlo. Sin extensiones, el editor no hace casi nada.

Las extensiones guardan sus propios datos en el estado mediante un **StateField**: una ranura con una función `create` y una función `update(value, transaction)`, un *fold* sobre las transacciones. Para cambiar un campo desde fuera, una transacción lleva un **StateEffect**, un mensaje tipado que el campo busca.

Para el resaltado, un **StreamLanguage** es un analizador léxico escrito a mano: recibe un cursor sobre una línea y un pequeño registro de estado, consume un token y devuelve su clase. Es flex sin el generador. Un analizador sintáctico completo (como el que `cpp()` usa para C) es un mecanismo distinto y más pesado.

### editor.mjs, función por función

| nombre | qué es |
|---|---|
| `opcodes`, `words`, `registers` | los mnemónicos de Vircon32 y un patrón para los nombres de registro |
| `assembly` | StreamLanguage para v32asm: comentarios, cadenas, directivas `%`, números, etiquetas; un mnemónico es palabra clave solo como primera palabra de una línea |
| `basicWords`, `basicCode` | StreamLanguage para V32BASIC, con los metacomandos `'$` y las etiquetas |
| `csCode`, `luaCode` | los modos antiguos de CodeMirror para C# y Lua, envueltos, con sus marcas de comentario |
| C y C++ | el paquete `cpp()`, un analizador sintáctico de verdad |
| `look`, `colors` | el tema oscuro (CSS como objeto) y el color de cada clase de token |
| `setBreaks`, `setHere` | los dos efectos de estado |
| `dot`, `breaks` | la marca de punto de interrupción y el campo que guarda el conjunto de ellas |
| `hereLine`, `here` | la decoración de la línea en la que está el depurador, y su campo |
| `breakLines(state)` | las posiciones del campo convertidas en números de línea |
| `make(parent, on)` | crea el editor y devuelve el objeto que usa la página |

El analizador léxico del ensamblador muestra el estilo. `s` es el flujo, `st` el estado:

```js
  token(s, st) {
    if (s.sol()) st.fresh = true;
    if (s.eatSpace()) return null;
    if (s.eat(';')) { s.skipToEnd(); return 'comment'; }
```

Dentro de `make`:

- `source(ctx)` es la función de autocompletado;
- `extensions(file)` construye la lista para un archivo: el lenguaje se elige por la extensión del archivo, el margen de puntos de interrupción solo en los fuentes de programa, y a las teclas de la página (`Mod-Enter`, F9, etcétera) se les da la máxima precedencia para que ningún atajo por defecto se las quede;
- `fresh(file, text, lines)` crea un estado con sus puntos de interrupción puestos.

El objeto devuelto:

| método | qué hace |
|---|---|
| `show(file, text, lines)` | conserva el estado del archivo actual y después instala el del nuevo. Un estado conservado se reutiliza si su texto sigue coincidiendo, así que cada archivo tiene su propio historial de deshacer y su cursor |
| `forget(file)` | descarta un estado conservado (el archivo se cambió en otro sitio, se renombró o se borró) |
| `text()` | el documento como cadena |
| `messages(list)` | subrayados |
| `go(line, col)` | mueve ahí el cursor, centrado, y toma el teclado |
| `here(line)` | marca la línea del depurador; 0 para ninguna |
| `lock(yes)` | activa o desactiva el modo de solo lectura mediante un `Compartment` (una extensión que se puede intercambiar); la página lo usa para los archivos que nombra `data-readonly` ([capítulo 21](21-configuring-the-ide.es.md#data-readonly)) |
| `focus()`, `view` | el teclado; la vista subyacente, que usan las pruebas |

El escuchador de actualizaciones que está al final de la lista de extensiones llama a `on.changed()` cuando el usuario edita, y a `on.breaksChanged(lines)` cuando una edición ha movido un punto de interrupción.

### El margen de puntos de interrupción y la línea marcada

Un margen (*gutter*) es una columna junto al texto. A este se le da el conjunto de marcas del campo `breaks` y un manejador de `mousedown` en cada línea que pone o quita la línea del conjunto:

```js
const breaks = StateField.define({                      // they move with the text
  create: () => RangeSet.empty,
  update(set, tr) {
    set = set.map(tr.changes);
```

Un `RangeSet` guarda posiciones en el texto, no números de línea, y `map(tr.changes)` las desplaza con cada edición. Inserta diez líneas por encima de un punto de interrupción y este baja con su línea. La página guarda en el proyecto los números de línea de cada archivo (`about.breaks`), y avisa al depurador cuando cambian (capítulo [15](15-the-debugger.es.md)).

### Marcas de lint

En CodeMirror, los mensajes del compilador que se muestran en el texto son **diagnósticos** (*diagnostics*): un intervalo de caracteres, una gravedad y un texto. `messages(list)` convierte en ellos los `{ line, col, kind, text }` del constructor. Con columna, el subrayado abarca la palabra que empieza ahí; sin ella, la línea entera. `setDiagnostics` los sustituye todos de una vez. `ide.js` pasa solo los mensajes del archivo que está en pantalla, y marca los demás archivos en la lista de archivos.

### Autocompletado

La fuente de autocompletado devuelve candidatos cuando se han escrito dos caracteres de una palabra, o con Ctrl+Espacio. En Lua y C#, el punto forma parte de la palabra (`sfx.play`, `Video.ClearScreen`). `completeAnyWord`, de la biblioteca, añade las palabras que ya hay en el archivo.

Las listas salen de los propios archivos de las herramientas, así que siguen las versiones incorporadas:

| tipo de archivo | palabras | las genera |
|---|---|---|
| `.c`, `.h` | las funciones y `#define` de las cabeceras de la consola, más tus nombres | el worker, a partir de `sdk/include/vircon32/*.h` |
| `.cpp`, `.hpp` | lo anterior, las palabras clave de C++, los nombres de `<v32/...>` | `cplusplus()` en `worker.js` |
| `.cs` | las palabras clave, y los tipos y miembros estáticos con sus comentarios `///` | `csharp()` en `worker.js`, a partir del código fuente de la biblioteca |
| `.bas` | las sentencias y funciones del lenguaje | `tools/basicwords.py` al construir, a partir de `docs/USAGE.md` de V32BASIC |
| `.lua`, `.p8` | la API y las palabras clave de v32lua | `tools/luawords.py` al construir, a partir de las tablas «Quick reference» de `doc/API.md` de v32lua |
| `.asm`, `.inc` | los códigos de operación | `opcodes` en `editor.mjs` |

«Tus nombres» se recogen cada vez con expresiones regulares sobre los archivos del proyecto (definiciones de funciones, `#define`, etiquetas, `SUB`, asignaciones de Lua). No es un analizador sintáctico: ofrece nombres sin atender a su ámbito.

Los dos scripts de Python terminan con un error si encuentran sospechosamente pocas palabras (menos de 100 y de 120). Así, un documento de referencia reorganizado detiene `make ide` en lugar de vaciar la lista en silencio.

### Reconstruir editor.js

CodeMirror se publica como muchos paquetes pequeños en **npm**, el archivo de paquetes del mundo de JavaScript, y `editor.mjs` hace `import` de ellos. Una página en un navegador no puede resolver esos nombres por sí sola. **esbuild** es un empaquetador: sigue los import, toma lo que se usa y escribe un solo script. Para mantener Node y la red fuera de la construcción normal, el resultado, `ide/editor.js`, está incluido en el repositorio; solo necesitas `tools/editor.sh` después de editar `editor.mjs` o para tomar un CodeMirror más nuevo.

```sh
$ tools/editor.sh
```

Escribe `editor.js` y `vi.js` y lista los dos. Necesita Node y npm y una conexión con el registro de npm. El script crea un directorio temporal, escribe un `package.json` que nombra los paquetes por su versión mayor (`"6"`), ejecuta `npm install` y empaqueta:

| opción de esbuild | significado |
|---|---|
| `--bundle` | incorporar lo importado |
| `--minify` | acortar nombres y quitar espacios en blanco |
| `--format=iife` | envolver en una función que se llama de inmediato, no un módulo ES, para que funcione un `<script>` corriente |
| `--global-name=V32EDITOR` | lo exportado pasa a ser miembros de esta global; `vi.js` tiene `V32VI` |
| `--legal-comments=none` | se quitan los comentarios de licencia; el script vuelve a poner arriba el texto de la licencia MIT |

Como solo están fijadas las versiones mayores, una reconstrucción en otro momento puede traer versiones menores más nuevas y un archivo distinto. Cuando se escribió esto, la reconstrucción reprodujo exactamente el archivo del repositorio. Prueba la página después de cualquier cambio en él.

### Teclas de vi

**Opciones**, *teclas de vi en el editor*, las activa: una elección de la persona, guardada en localStorage para todos los proyectos, no un ajuste del proyecto. Las teclas son las de codemirror-vim; `ide/vi.mjs` añade `:w`, `:make`, `:run`, `:e FILE`, `:cn`, `:cp` y `K` (buscar la palabra en los tutoriales). Donde Ctrl es la tecla de órdenes, Ctrl con una letra es de vi. Una página puede fijar la elección o darla de antemano ([capítulo 21](21-configuring-the-ide.es.md#data-options-data-defaults-data-fixed)), y `make ide WITHOUT=vi` deja las teclas fuera.

## El modelo de proyecto

`ide.js` mantiene un proyecto abierto, en un puñado de variables:

```js
let name = '', files = {}, about = {}, file = null, folder = null, times = {}, dirty = new Set(), timer = 0, editor, builds = 0;
```

| variable | contenido |
|---|---|
| `name` | el nombre del proyecto |
| `files` | todos los archivos, de ruta a bytes (`Uint8Array`), todos en memoria |
| `about` | la ficha del proyecto: opciones, puntos de interrupción, el último archivo mostrado y el identificador de la carpeta si vive en el disco |
| `file` | el archivo en pantalla |
| `folder`, `times` | el directorio abierto, y la hora de modificación de cada archivo cuando se leyó por última vez |
| `dirty` | las rutas cambiadas y todavía sin escribir |

Un archivo son bytes; el editor lo decodifica como UTF-8 al mostrarlo. Si se muestra como texto lo decide `isText()`: las extensiones conocidas son texto, las binarias conocidas no, y para todo lo demás `looksText()` examina los primeros 4000 bytes en busca de caracteres de control y UTF-8 no válido. Eso es lo que hace editable un `level.lev`.

### IndexedDB

**IndexedDB** es un almacén de clave y valor integrado en el navegador, con transacciones, por origen (capítulo [10](10-the-ide.es.md#el-almacenamiento-y-sus-límites)). Piensa en un conjunto de archivos `dbm` con las claves ordenadas. Su interfaz son todo callbacks; `ide.js` la envuelve en promesas en unas pocas líneas. La base de datos `v32ide` tiene dos almacenes de objetos (tablas):

| almacén | clave | valor |
|---|---|---|
| `projects` | `[drawer, project]` | la ficha `about` |
| `files` | `[drawer, project, path]` | los bytes del archivo |

El ***drawer*** («cajón») es la parte de directorio de la dirección de la página, o `data-storage`. Las claves pueden ser vectores, que se comparan elemento a elemento, así que «todos los archivos del proyecto P» es un intervalo de claves:

```js
const range = (...k) => IDBKeyRange.bound(k, [...k, []]);
```

Un vector se ordena después de cualquier cadena, así que `[drawer, P, []]` está por encima de todo `[drawer, P, path]`.

El nombre del último proyecto se guarda aparte, en `localStorage`, un almacén más pequeño de cadenas a cadenas.

### Cuándo se guardan las cosas

| suceso | qué ocurre |
|---|---|
| una tecla en el editor de texto | los bytes se actualizan en `files` de inmediato; se programa una escritura tras 500 ms de calma |
| un cambio en un estudio | el estudio lo entrega tras sus propios 400 ms; la escritura llega 200 ms después |
| cambiar de archivo, compilar, exportar | antes se vacían los cambios pendientes |
| la pestaña queda oculta | `save()` |
| cerrar la pestaña con cambios sin guardar | `save()`, y el navegador pregunta si quieres salir |

`save()` toma el conjunto `dirty`, escribe cada archivo en la carpeta o en la base de datos y, si falla, vuelve a apuntar los nombres y muestra `no se pudo guardar` en la cabecera. Las dos últimas filas existen porque una página no tiene ninguna oportunidad fiable de terminar un trabajo asíncrono una vez cerrada.

Un estudio nuevo o un script que cambie archivos debe ir por el mismo camino, a través de `changed`, o el cambio se queda solo en memoria.

### Carpetas en el disco

`showDirectoryPicker()` devuelve un **identificador** (*handle*) de un directorio que el usuario ha elegido, comparable a un descriptor de archivo de un directorio abierto limitado a ese subárbol: la página no puede nombrar nada fuera de él. `readFolder()` lo recorre y `toDisk()` escribe un archivo (el navegador sustituye el contenido del archivo cuando se cierra el escritor).

Los identificadores se pueden guardar en IndexedDB, así que la lista de proyectos recuerda las carpetas abiertas. El permiso no persiste de la misma forma: `openProject()` consulta `queryPermission` y, si hace falta, `requestPermission`, que tiene que ir después de un clic.

No hay ninguna notificación de cambios en los archivos. `fromDisk()` se ejecuta antes de cada compilación: vuelve a recorrer la carpeta, releyendo solo los archivos cuya hora de modificación difiere de `times`, y actualiza el editor si ha cambiado el archivo en pantalla. Antes vacía y guarda los cambios de la propia página, así que, si los dos lados editaron el mismo archivo, el texto del IDE se escribe encima del otro. No edites un mismo archivo en dos sitios a la vez.

### Carpetas soltadas y archivos zip

Un evento de soltar (*drop*) da una lista de elementos. Para un directorio, `webkitGetAsEntry()` devuelve una entrada que recorre `readEntry()`; `readEntries` devuelve un directorio por tandas, así que se llama hasta que no devuelva nada. En los navegadores sin selector de directorios, un `<input webkitdirectory>` da una lista plana de archivos con rutas relativas. Los dos crean un proyecto guardado corriente. (Los nombres que empiezan por `webkit` son históricos; otros navegadores también los implementan.)

Los zip los lee y escribe la propia página. `zip()` escribe cada archivo almacenado, sin compresión, con un CRC-32, el indicador de nombre en UTF-8 y la fecha de DOS, y después el directorio central. `unzip()` lee el directorio central desde el final y acepta los métodos 0 (almacenado) y 8 (deflate, a través de `DecompressionStream`). Elimina los archivos que añade macOS (`__MACOSX/`, `._*`, `.DS_Store`) y la carpeta única que envuelva todo. No se admiten archivos cifrados ni Zip64.

Todas las rutas que vienen de fuera pasan por `usable()`, que descarta los componentes `..` y `.` y sustituye los caracteres que rechazan los sistemas de archivos. Es la protección contra un zip que intente escribir fuera de la carpeta.

## Estudios

El editor de texturas, el de mapas de baldosas, el de música y el de sonido se llaman **estudios** (*studios*) en `ide.js`. La página no sabe qué dibujan. Conoce esta tabla:

```js
const studios = {
  pixels: { files: /\.png$/i, make: at => V32PIXELS.make(at, { ...also, regions: regionsChanged }), show: (s, f) => s.show(f, files[f], files[stem(f) + '.regions'] && text(files[stem(f) + '.regions'])) },
  tiles: { files: /\.(tmx|vmap)$/i, make: at => V32TILES.make(at, { ...also, files: () => files, stock: () => language() === 'c' && !!chosen().stock }), show: (s, f) => s.show(f, files[f]) },
  tone: { files: /\.tone$/i, make: at => V32TONE.make(at, { ...also, wav: (data, name) => addFile(folderOf(opened.f) + name, data), edit: (name, line) => { showFile(name, true); editor.go(line || 1); } }), show: (s, f) => s.show(f, text(files[f])) },
  wave: { files: /\.(wav|ogg|mp3|flac|aiff?|opus|m4a|aac|wma|au|voc)$/i, make: at => V32WAVE.make(at, also), show: (s, f) => s.show(f, files[f]) }
};
```

La interfaz son cinco cosas, una clase abstracta por convención:

| miembro | contrato |
|---|---|
| `make(element, hooks)` | construir el editor dentro de un elemento; se llama una vez, en el primer uso |
| `show(...)` | editar este archivo; los argumentos los decide la entrada de la tabla |
| `hide()` | detener temporizadores, sonido y animación |
| `flush()` | entregar ya los cambios pendientes; puede devolver una promesa |
| `hooks.changed(data, name)` | la forma que tiene el estudio de escribir un archivo: bytes o texto |

`hooks` ofrece además `audio()` (los decodificadores), `error(text)` y `language()`; el editor de mapas recibe `files()`, para leer la imagen de las baldosas, y `stock()`. Mostrar un archivo se serializa en una cadena de promesas (`art`), de modo que un vaciado lento de un archivo no pueda escribir en el siguiente. Un quinto estudio, uno que muestre un archivo `.vtex` como imagen, por ejemplo, necesita un objeto con estos miembros, una línea en la tabla, su nombre en la lista `EDITORS` para que una página pueda omitirlo, su script y su hoja de estilo en `tools/ide.py` (y su nombre en `PARTS` allí, para que `WITHOUT=` pueda dejarlo fuera), y nada en el `Makefile`, cuyo `$(wildcard ide/*)` ya los cubre. Qué estudios tiene una página lo decide `data-editors` ([capítulo 21](21-configuring-the-ide.es.md#data-editors)), y ningún estudio se abre para un archivo bloqueado. Los capítulos [13](13-textures.es.md), [20](20-tile-maps.es.md) y [14](14-sound.es.md) describen los cuatro que existen.

### El código de regiones generado

El editor de texturas guarda las regiones en `NAME.regions`, una por línea. `regionsChanged()` escribe además un archivo fuente que las define, en el lenguaje del proyecto, que decide `language()`:

| lenguaje | archivo |
|---|---|
| C | `NAME_regions.h` |
| C++ | `NAME_regions.hpp` |
| C# | `NAME_regions.cs` |
| BASIC | `NAME_regions.bi` |
| Lua | `NAME_regions.lua` |
| ensamblador | `NAME_regions.inc` |

El texto sale de `V32PIXELS.code()`, que también funciona sin página. Para una región llamada `WHOLE` en `ball.png`, la salida en C contiene `#define BALL_WHOLE 0` y una función `define_regions_ball( int texture )`. El archivo se reescribe con cada cambio y lo dice en su primera línea. Como es un archivo de proyecto corriente, una compilación nativa del proyecto exportado no necesita nada del IDE.

`language()` pregunta a `V32BUILD.sources(files, name)`, la misma función con la que empieza `build()` (capítulo [10](10-the-ide.es.md#cómo-decide-el-ide-qué-es-un-proyecto)), así que el código generado está siempre en el lenguaje que se compila. Un proyecto sin ningún fuente cuenta como C.

## Los ejemplos de los tutoriales como proyectos

Con los tutoriales junto al programa ([docs/IDE.es.md](../docs/IDE.es.md#leer-junto-al-programa)), un enlace a un ejemplo lo abre como proyecto. `library.json` nombra los archivos que necesita el programa, y solo se descargan esos. El proyecto recuerda de qué ejemplo salió: al abrirlo de nuevo, el IDE pregunta si quieres seguir con tu copia o crear una nueva. A partir de ahí es un proyecto corriente.

## Las plantillas, y cómo añadir una

`ide/templates.js` es una tabla: una clave, una descripción, una función que devuelve los archivos y, cuando la clave no es ella misma el nombre de un lenguaje, `language`. `beginnings()`, en `ide.js`, hace a partir de ella la lista del cuadro de diálogo **Nuevo…**: las entradas cuyo lenguaje tiene la página, o las que nombra `data-templates` ([capítulo 21](21-configuring-the-ide.es.md#data-templates)). Una entrada sin un lenguaje que conozca no se lista. Las imágenes y los sonidos no se guardan en el archivo; `picture()` dibuja una en un lienzo fuera de pantalla y `wav()` calcula uno.

Para añadir una plantilla, pon una entrada en el objeto que devuelve `V32TEMPLATES`. Esta va antes de la entrada `asm:`:

```js
square: { language: 'c', get what() { return tr('C: a picture that moves'); }, files: async () => ({ 'main.c': `#include "video.h"
#include "input.h"
#include "time.h"

#title "Square"
#texture TEX_SQUARE "square.png"

void main( void )
{
    int x = 312;

    select_texture( TEX_SQUARE );
    define_region( 0,0, 15,15, 0,0 );
    select_gamepad( 0 );

    while( true )
    {
        int dx, dy;
        gamepad_direction( &dx, &dy );
        x += 3 * dx;

        clear_screen( color_black );
        draw_region_at( x, 172 );
        end_frame();
    }
}
`, 'square.png': await picture(16, 16, g => { g.fillStyle = '#ffd060'; g.fillRect(0, 0, 16, 16); }) }) },
```

El código fuente es una cadena de plantilla de JavaScript (entre acentos graves): en el texto de C hay que escapar las barras invertidas y `${`. `tr(...)` marca la descripción para traducirla; añade sus textos en español y en francés a `lang/ide.es.json` y `lang/ide.fr.json`, o `make langcheck` lo señalará (capítulo [18](18-translating.es.md)). Después:

```sh
make ide SDL3_WEB=$HOME/sdl3-web
```

Solo `tools/ide.py` tiene algo que hacer, ya que no cambió ninguna herramienta. El proyecto nuevo se compila:

```text
v32cc -g -Wall main.c -o obj/try.asm --rom-xml obj/try.xml --rom-xml-ext --no-build-scripts
v32as -g obj/try.asm -o obj/try.vbin --no-build-scripts
try.v32: 245 words of program, 1 texture, 0 sounds, 3 KB, in 0.5 s
```

En un curso, esta es una forma de repartir un punto de partida; la otra es una página de práctica (capítulo [10](10-the-ide.es.md#una-página-para-una-práctica)), que no necesita reconstruir nada.

## window.v32ide

`ide.js` publica un objeto para otros scripts y para la consola de desarrollador del navegador (F12):

| miembro | |
|---|---|
| `build()` | compilar; una promesa del resultado del capítulo [11](11-inside-the-ide.es.md#build-la-cadena-de-pasos), o `null` si hay una compilación en marcha |
| `run()` | compilar y arrancar |
| `files()` | los archivos del proyecto abierto, de ruta a bytes |
| `result()` | el resultado de la última compilación |
| `studio(k)` | el estudio `pixels`, `tiles`, `tone` o `wave` |
| `settled()` | una promesa: los cambios pendientes de los estudios ya están en `files()` |
| `stoppedAt()` | `{ file, line }` donde está el depurador, o `null` |
| `editor` | el objeto de `make()` |
| `words(file)` | la lista de autocompletado para un archivo |

```js
(await window.v32ide.build()).words                       // tamaño del programa
new TextDecoder().decode(window.v32ide.files()['main.c'])  // un archivo como texto
```

Aparece cuando ha terminado el arranque, así que un script lo espera. Está pensado para pruebas y añadidos pequeños; son las tripas de la página en ejecución, no una API estable.

## Probar la página

`build.js` se prueba en Node (capítulo [11](11-inside-the-ide.es.md#cómo-se-comprueba-la-igualdad-con-las-herramientas-nativas)). La página necesita un navegador. **Playwright** es una biblioteca que maneja un navegador real desde un script, haciendo clic y leyendo como lo haría un usuario; un `expect` para interfaces gráficas. Las pruebas usan su interfaz para Python con Chromium.

`tests/ide_page.py WEB_BUILD` sirve el directorio en un puerto local libre y recorre la escritura, los errores, la ejecución, los puntos de interrupción, todas las plantillas, los proyectos, zip, las carpetas y `v32ide.html`:

```sh
$ python3 tests/ide_page.py build/web
...
ok    a folder that is dropped becomes a project
ok    ... and builds
...
ok    an assignment page begins with its files
ok    nothing is wider than a phone
ok    v32ide.html, from disk
```

Una prueba de tu propia plantilla es corta. Recibe como argumento el directorio de la construcción:

```python
import functools, http.server, sys, threading
from playwright.sync_api import sync_playwright
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=sys.argv[1]))
threading.Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    browser = pw.chromium.launch(); page = browser.new_page()
    page.on('pageerror', lambda e: print('page error:', e))
    page.goto('http://127.0.0.1:%d/ide.html' % server.server_port)
    page.wait_for_function('window.v32ide')
    page.locator('[data-id=new]').first.click()
    page.locator('dialog [name=name]').fill('try')
    page.locator('dialog [value=square]').check()
    page.locator('dialog button[value=yes]').click()
    page.wait_for_function("window.v32ide.files()['square.png']")
    r = page.evaluate('window.v32ide.build().then(r => [r.ok, r.words, r.log])')
    print(r[0], r[1], 'words'); print('\n'.join(r[2]))
    browser.close()
server.shutdown()
```

Imprime `True 245 words` y el registro. Cada lanzamiento empieza con un perfil de navegador vacío, así que no quedan proyectos de una ejecución anterior. La página hay que servirla por HTTP, como aquí; `file://` solo sirve para `v32ide.html`.

El emulador tiene sus propios elementos con atributos `data-id` dentro de `.machine`; la prueba existente los excluye con `:not(.machine *)` cuando busca un botón del IDE.

`tests/tiles_page.py` hace lo mismo para el editor de mapas, el optimizador y los atributos que restringen una página.

## Pruébalo

1. Abre la consola de desarrollador sobre el IDE y ejecuta `window.v32ide.words('main.c').length`. Añade una función a `main.c` y vuelve a ejecutarlo: el número sube en uno.
2. Pon un punto de interrupción y después inserta tres líneas por encima. El punto baja con su línea, y el siguiente Ejecutar se detiene en el nuevo número de línea.
3. En la vista de almacenamiento de las herramientas de desarrollador, busca la base de datos `v32ide`. Las claves de `files` son vectores de tres elementos que empiezan por el directorio de la página.
4. Añade la plantilla `square`, reconstruye y ejecuta el script de Playwright anterior. Cambia `define_region` para dibujar solo la mitad izquierda de la imagen y mira la diferencia en el emulador.
5. Cambia el color de `.cm-here` en `editor.mjs`, ejecuta `tools/editor.sh` y `make ide`, y detente en un punto de interrupción. La línea marcada tiene tu color. `git diff --stat` (si tu árbol está en git) muestra que `editor.js` ha cambiado.

Anterior: [Dentro del IDE: las herramientas en un worker](11-inside-the-ide.es.md) · Arriba: [Índice](README.es.md) · Siguiente: [El editor de texturas y las imágenes](13-textures.es.md)
