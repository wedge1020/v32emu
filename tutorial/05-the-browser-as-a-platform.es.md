[English](05-the-browser-as-a-platform.md) | **Español** | [Français](05-the-browser-as-a-platform.fr.md)

# 5. El navegador como plataforma

La compilación web de v32emu es un programa en C compilado para una máquina que quizá no hayas programado: el navegador. Este capítulo describe esa máquina a quien conoce C y Unix, y solo en la medida en que v32emu y su IDE la usan: qué es una página, cómo se carga y se planifica su código, cómo ve los bytes, de dónde puede leer, qué puede conservar, cómo ejecuta cosas en paralelo y qué herramientas te muestran lo que está haciendo.

Cada idea se compara con su pariente más cercano de Unix o de C, señalando el punto en el que la comparación deja de funcionar. Los ejemplos están en [examples/browser/](examples/browser/); necesitan un navegador y `python3`, ningún compilador.

## Contenido

- [Una página es un proceso](#una-página-es-un-proceso)
- [Tres lenguajes: HTML, CSS, JavaScript](#tres-lenguajes-html-css-javascript)
- [La carga de scripts y el ámbito](#la-carga-de-scripts-y-el-ámbito)
- [El DOM](#el-dom)
- [Los eventos y el bucle de eventos](#los-eventos-y-el-bucle-de-eventos)
  - [Por qué nada puede bloquear](#por-qué-nada-puede-bloquear)
  - [Promesas y async](#promesas-y-async)
- [Bytes: arrays tipados](#bytes-arrays-tipados)
- [Obtener archivos: fetch](#obtener-archivos-fetch)
- [Orígenes](#orígenes)
  - [La política del mismo origen y CORS](#la-política-del-mismo-origen-y-cors)
  - [file:// frente a http://](#file-frente-a-http)
  - [Contextos seguros](#contextos-seguros)
- [Conservar datos: localStorage e IndexedDB](#conservar-datos-localstorage-e-indexeddb)
- [Workers](#workers)
- [WebAssembly](#webassembly)
- [Imagen y sonido](#imagen-y-sonido)
  - [canvas, 2D y WebGL](#canvas-2d-y-webgl)
  - [WebAudio y la regla de reproducción automática](#webaudio-y-la-regla-de-reproducción-automática)
- [Los archivos del usuario](#los-archivos-del-usuario)
- [Las herramientas para desarrolladores](#las-herramientas-para-desarrolladores)
- [Pruébalo](#pruébalo)

## Una página es un proceso

Sirve los ejemplos y abre uno:

```sh
cd tutorial/examples/browser
python3 -m http.server 8000 --bind 127.0.0.1
# después abre http://127.0.0.1:8000/scope.html
```

`http.server` entrega los archivos del directorio actual y no hace nada más. Eso es también todo lo que un servidor tiene que hacer para v32emu: el programa se ejecuta en el navegador del visitante.

Cuando el navegador abre una URL obtiene un documento HTML y después todo lo que ese documento nombra (hojas de estilo, scripts, imágenes). El resultado, documento más código en ejecución, es una **página**. Piensa en ella como en un proceso:

| Unix | Navegador | Dónde termina la comparación |
|---|---|---|
| un proceso | una página (una pestaña) | no tiene `argv`, ni entorno, ni directorio de trabajo |
| su espacio de direcciones | el montón de JavaScript de la página | nunca ves direcciones ni llamas a `free`; hay un recolector de basura |
| el ejecutable | HTML, CSS y scripts, obtenidos por URL | se obtienen de nuevo (o de una caché) en cada visita; no se instala nada |
| las llamadas al sistema del núcleo | los objetos que ofrece el navegador (`document`, `fetch`, `indexedDB`...) | no hay forma de bajar por debajo de ellos: ni descriptores de archivo, ni sockets, ni `fork`, ni `mmap` |
| uid y permisos | el **origen** de la página ([más abajo](#orígenes)) | identifica de dónde vino el código, no quién lo ejecuta |
| `exit` | cerrar o recargar la pestaña | al código no se le avisa de ninguna forma en la que pueda confiar; guarda sobre la marcha |

La página es un entorno aislado (*sandbox*). No puede leer tu disco, arrancar un programa ni abrir una conexión TCP. Todo lo que en el IDE parece eso (archivos, un compilador, una tarjeta de memoria) está construido con lo que hay en este capítulo.

## Tres lenguajes: HTML, CSS, JavaScript

| Lenguaje | Qué dice | Pariente más cercano |
|---|---|---|
| **HTML** | qué hay en la página, como un árbol de elementos: un encabezado, un botón, un canvas | un archivo de datos que se analiza y se convierte en una estructura |
| **CSS** | qué aspecto tienen los elementos: reglas de la forma *selector* `{` *propiedad*`:` *valor* `}` | un archivo de configuración que se aplica por coincidencia de patrones |
| **JavaScript** | qué hace la página | el programa |

[`examples/browser/scope.html`](examples/browser/scope.html) tiene los tres:

```html
<style>
  body  { font: 16px/1.5 system-ui, sans-serif; }
  #log  { background: #12181f; color: #d8e0e8; padding: 8px; }
  .warn { color: #ffd060; }
</style>
</head>
<body>
<h1>Scripts and scope</h1>
<pre id="log"></pre>
<script src="one.js"></script>
<script src="two.js"></script>
</body>
```

El selector CSS `body` selecciona elementos por su etiqueta, `#log` el único elemento con `id="log"`, `.warn` todos los elementos con `class="warn"`. Los mismos selectores se usan desde JavaScript para encontrar elementos (`document.querySelector`), así que merece la pena conocerlos aunque nunca des estilo a nada.

La página de v32emu tiene su CSS en [web/page.css](../web/page.css) y su script en [web/page.js](../web/page.js). Su HTML lo escribe en su mayor parte ese script en tiempo de ejecución, y por eso [web/index.html](../web/index.html) tiene una docena de líneas.

JavaScript se lee como C sin los tipos. Lo que importa aquí: los valores tienen tipo y las variables no; `const` y `let` declaran variables con ámbito de bloque; las funciones son valores que se pueden guardar y pasar, y conservan el acceso a las variables que rodean el lugar donde se escribieron (una **clausura**: un puntero a función que lleva consigo su entorno, en lugar de tu `void *userdata`); `x => x + 1` es una función corta; `` `a ${b} c` `` es interpolación de cadenas; `{ a: 1, f() {} }` crea un objeto en el acto.

## La carga de scripts y el ámbito

Un `<script src="...">` se obtiene y se ejecuta en el punto en el que el analizador lo encuentra, en el orden del documento. `two.js` puede usar lo que definió `one.js`, y no al revés, como archivos objeto que resolviera un enlazador de una sola pasada. Un script que busca un elemento debe ir después de ese elemento en el archivo.

Estos son **scripts clásicos**, y comparten un único ámbito global: un `var`, `const`, `let` o `function` de primer nivel en uno es visible para todos los demás. No existe `static`. (JavaScript tiene también **módulos**, `<script type="module">`, con `import` y `export` y un ámbito por archivo. v32emu no los usa: los módulos se obtienen bajo las reglas de CORS, así que no se cargan desde una página abierta desde el disco, y un único archivo concatenado es más fácil de repartir.)

La manera de conseguir un ámbito privado en un script clásico es una función, llamada en cuanto se define: una **IIFE** (*immediately invoked function expression*, expresión de función invocada de inmediato). [`one.js`](examples/browser/one.js):

```js
(() => {
  const secret = 42;                    // like a static at file scope
  window.counterAPI = { peek: () => secret };      // the one thing that gets out
})();
```

`window` es el objeto global. Asignar una propiedad suya es la forma en que el código exporta un nombre. `scope.html` muestra:

```text
one.js has run
two.js sees counter = 1
two.js sees secret: undefined
through the exported object: 42
window.counter = 1, window.say is a function
```

Todo [web/page.js](../web/page.js) está dentro de `(() => { ... })();`, y define dos variables globales a propósito: `window.Module`, que lee el código de enlace del emulador, y `window.v32emu`, que el IDE usa para manejar el emulador. Por eso una página que incluye `embed.js` no se encuentra con variables globales inesperadas llamadas `set`, `box` u `open`.

En este repositorio no hay gestor de paquetes ni **empaquetador de módulos** (*bundler*: es el enlazador del mundo web; sigue las líneas `import` y escribe un solo archivo). `embed.js` se hace con `cat`, en [web/embed.sh](../web/embed.sh); el [capítulo 7](07-building-for-the-web.es.md) lo recorre.

## El DOM

El navegador analiza el HTML y lo convierte en un árbol de objetos, el **Document Object Model** (modelo de objetos del documento). El código no escribe en la pantalla; cambia el árbol, y el navegador redibuja lo que ha cambiado, más tarde, cuando tu código ha retornado. Compáralo con curses: editas una estructura en memoria y `refresh()` la muestra, salvo que aquí no eres tú quien llama al refresco.

| Operación | Llamada |
|---|---|
| encontrar un elemento | `document.getElementById('log')`, `document.querySelector('[data-id="open"]')` |
| crear uno y colocarlo | `const e = document.createElement('span'); parent.append(e)` |
| fijar su texto | `e.textContent = 'text'` |
| sustituir su contenido por HTML analizado | `e.innerHTML = '<b>bold</b>'` |
| ocultarlo | `e.hidden = true` |
| reaccionar a él | `e.onclick = () => ...` o `addEventListener('click', ...)` |

`innerHTML` analiza su cadena, así que meter en él texto que no es de fiar es la misma clase de fallo que pasar entrada del usuario a `system()`. El texto se pone con `textContent`.

Los atributos que empiezan por `data-` están libres para el uso propio de una página, y aparecen en JavaScript como `element.dataset`: `data-cart="game.v32"` es `dataset.cart`, `data-fixed-rng` es `dataset.fixedRng`. Así es como una página configura v32emu sin escribir nada de JavaScript.

## Los eventos y el bucle de eventos

Una página tiene un solo hilo para su código, y ese hilo ejecuta el bucle que has escrito muchas veces con `poll`:

```c
int main(void)
{
    setup();                            /* los scripts, ejecutados una vez, de arriba abajo */
    for (;;) {
        task = next_task();             /* un clic, una tecla, un temporizador, datos que llegaron */
        task.handler(task.data);        /* tu código: tiene que retornar */
        run_microtasks();               /* reacciones de promesas, hasta que no queden */
        if (time_to_repaint()) {
            run_animation_frame_callbacks();
            repaint();
        }
    }
}
```

La diferencia es que el bucle es del navegador. No escribes `main`; registras manejadores y retornas. No hay un `read` que bloquee: dices a qué hay que llamar cuando los datos estén ahí.

`requestAnimationFrame(f)` pide una llamada a `f` antes del siguiente repintado, normalmente a la frecuencia de refresco de la pantalla, y con mucha menos frecuencia o ninguna mientras la pestaña está oculta. Un bucle de fotogramas vuelve a pedirla desde dentro de sí mismo ([`loop.html`](examples/browser/loop.html)):

```js
let frames = 0;
function frame() {                       // the body of the main loop
  $('frames').textContent = ++frames;
  requestAnimationFrame(frame);          // "call me again before the next repaint"
}
requestAnimationFrame(frame);
```

Por eso [host/main.c](../host/main.c) no tiene un bucle en `main`. Usa los callbacks de SDL3 (`SDL_AppInit`, `SDL_AppEvent`, `SDL_AppIterate`), y SDL impulsa `SDL_AppIterate` desde `requestAnimationFrame` en un navegador y desde un bucle de verdad en el escritorio. Una pantalla puede refrescar a 144 Hz mientras la consola funciona a 60, así que `emulate()`, en el mismo archivo, decide según el reloj cuántos fotogramas de consola tocan.

### Por qué nada puede bloquear

Mientras tu manejador se ejecuta, el bucle no gira. Ni clics, ni temporizadores, ni repintado. Cambia el DOM y después calcula durante tres segundos, y el cambio aparece pasados los tres segundos. El segundo botón de `loop.html` hace eso:

```js
$('block').onclick = () => {
  say('busy...');                        // you will not see this until the loop below is over
  const end = performance.now() + 3000;
  while (performance.now() < end) {}
  say('done');
};
```

El contador de fotogramas se para, y `busy...` y `done` aparecen juntos. Un manejador que nunca retorna consigue que la pestaña muestre el diálogo de «la página no responde». No hay un `sleep()` al que llamar, ni forma de esperar un evento en mitad de una función y que entretanto se atiendan otros, salvo la de la sección siguiente. El trabajo largo va a un [worker](#workers).

### Promesas y async

Una **promesa** (*promise*) es un objeto que representa un resultado que todavía no está: un futuro. Termina una sola vez, *cumplida* con un valor o *rechazada* con un error. `p.then(f)` registra `f` para que se ejecute, como microtarea, cuando eso ocurra. `async` y `await` son la sintaxis que hace que una cadena de ellas parezca código bloqueante:

```js
const sleep = ms => new Promise(done => setTimeout(done, ms));
$('sleep').onclick = async () => {
  say('going to sleep');
  await sleep(3000);                     // returns to the event loop here
  say('awake');
};
```

`await` no bloquea. El compilador parte la función en ese punto: retorna al bucle de eventos, y el resto se ejecuta más tarde, como continuación. Se parece más a una corrutina que a una llamada al sistema. Una función `async` siempre devuelve una promesa, así que quien la llama tampoco tiene el resultado al retornar, y debe esperarlo a su vez con `await`. Los errores viajan igual: una promesa rechazada se convierte en una excepción en el `await`, y la que nadie espera se anuncia en la consola como no tratada y por lo demás se pierde.

El tercer botón de `loop.html` muestra el orden:

```text
1: the handler itself
2: still the handler
3: a promise reaction (a microtask)
4: a timer (a new task)
```

## Bytes: arrays tipados

Los números de JavaScript son dobles IEEE, y sus arrays corrientes no son memoria. Para datos binarios hay **arrays tipados**: un bloque de bytes (`ArrayBuffer`) y vistas que le dan un tipo de elemento.

| C | JavaScript |
|---|---|
| `calloc(16, 1)` | `new ArrayBuffer(16)` |
| `uint8_t *` con su longitud | `Uint8Array` |
| `uint32_t *` | `Uint32Array` |
| `p + 8` | `a.subarray(8)` (la misma memoria) |
| `malloc` + `memcpy` del resto | `a.slice(8)` (una copia) |
| `memcpy(dst + k, src, n)` | `dst.set(src, k)` |
| leer un campo de una estructura con un orden de bytes declarado | `new DataView(buffer).getUint32(offset, true)` |

[`bytes.js`](examples/browser/bytes.js) se ejecuta en Node (JavaScript sin navegador) o pegado en la consola de un navegador:

```text
$ node bytes.js
V32-CART
44 33 22 11 11 22 33 44
words[2] = 0x11223344  words[3] = 0x44332211
subarray sees 255  slice sees 68
past the end: undefined  length: 16
300 -> 44  -1 -> 255
```

Dos cosas que sacar de ahí. `Uint32Array` usa el orden de bytes de la máquina, que es *little-endian* en todo lo que ejecuta un navegador actual; `DataView` usa por defecto ***big-endian***, y solo lee en *little-endian* cuando pasas `true`. Los archivos de Vircon32 son *little-endian*, así que una llamada a `DataView` sin ese último argumento es un fallo. Segundo, no hay corrupción de memoria: leer más allá del final da `undefined`, escribir más allá no hace nada, y un valor demasiado grande para el elemento se trunca como lo haría una conversión de C.

page.js trabaja con `Uint8Array` de principio a fin: un cartucho es uno, y `signature()` convierte sus primeros ocho bytes en `V32-CART` para decidir qué se ha abierto.

## Obtener archivos: fetch

`fetch(url)` es un cliente HTTP que devuelve una promesa. Hay un `await` para el estado y las cabeceras y otro para el cuerpo ([`fetch.html`](examples/browser/fetch.html)):

```js
const r = await fetch(url);                      // headers have arrived
if (!r.ok) return say(url + ': HTTP ' + r.status);
const bytes = new Uint8Array(await r.arrayBuffer());           // the body has arrived
```

Un 404 no es un error: la promesa se cumple y `r.ok` es falso. Solo se rechaza cuando no hay ninguna respuesta HTTP de la que hablar (no hay red, o el navegador se niega). Una URL relativa se resuelve respecto a la **página**, no respecto al script que llama a `fetch`. Por eso `data-cart="game.v32"` nombra un archivo que está junto a la página, aunque `embed.js` venga de otro servidor.

`fetch` obedece a la caché HTTP. page.js pasa `{ cache: 'no-cache' }`, que significa «pregunta al servidor si ha cambiado», para que **Recargar** obtenga la nueva compilación de un cartucho.

## Orígenes

El **origen** de una URL es su esquema, su host y su puerto: `http://127.0.0.1:8000`. La ruta no cuenta. `http://lab46/~ann/` y `http://lab46/~bob/` son un solo origen; `http://lab46` y `https://lab46` son dos.

El origen es la unidad de confianza del navegador, como el uid lo es del núcleo. El almacenamiento pertenece a un origen, los permisos se conceden a un origen, y el código de un origen está limitado en lo que puede leer de otro.

### La política del mismo origen y CORS

Una página puede *usar* muchas cosas de otros orígenes: mostrar sus imágenes y ejecutar sus scripts. Un `<script src="https://server/v32emu/embed.js">` funciona desde cualquier página, y el script se ejecuta entonces **como parte de esa página**, con el origen de la página, no el del servidor. Cargar un script es como hacer `source` de un archivo del intérprete de órdenes: confías en él por completo.

Una página no puede *leer* datos de otro origen a menos que ese servidor lo permita con una cabecera de respuesta, `Access-Control-Allow-Origin`. El mecanismo se llama **CORS** (*cross-origin resource sharing*, compartición de recursos entre orígenes). `fetch.html` pide un archivo en el puerto 8001, que es otro origen. Arranca allí un segundo servidor (`python3 -m http.server 8001 --bind 127.0.0.1`) y recarga. El registro del segundo servidor muestra la petición y el envío del archivo, pero la página recibe:

```text
http://127.0.0.1:8001/bytes.js: TypeError: Failed to fetch
```

y la consola dice por qué:

```text
Access to fetch at 'http://127.0.0.1:8001/bytes.js' from origin 'http://127.0.0.1:8000' has been
blocked by CORS policy: No 'Access-Control-Allow-Origin' header is present on the requested resource.
```

La comprobación la hace el navegador, sobre la respuesta. Protege a los usuarios de páginas que leerían con las cookies del usuario; no protege al servidor de que le pidan cosas. Para v32emu significa que `embed.js` puede estar en un servidor y las páginas en otro sin configurar nada, pero un cartucho en un tercer servidor necesita que ese servidor envíe la cabecera ([capítulo 8](08-deploying.es.md)).

### file:// frente a http://

Una página abierta desde el disco tiene una URL `file:`, y el navegador da a esa página un origen opaco (`null`) que no coincide con nada, ni siquiera con el archivo que tiene al lado. En Chromium:

| Desde una página abierta como `file://` | Resultado |
|---|---|
| `<script src="one.js">`, un script junto a ella | se carga |
| `fetch('bytes.js')`, un archivo junto a ella | rechazado: `URL scheme "file" is not supported.` |
| `fetch` a un servidor HTTP sin la cabecera CORS | bloqueado, origen `'null'` |
| `new Worker('worker.js')` | rechazado: `cannot be accessed from origin 'null'` |

Esta sola regla da forma a la compilación web. El IDE y la página de un solo archivo `v32emu.html` lo llevan todo dentro. `tools/v32page.py --js` convierte un cartucho en un script, porque se pueden cargar scripts y no datos. El IDE crea su worker a partir de una cadena en memoria en lugar de un archivo. Firefox y Safari tienen sus propias variaciones de estas reglas; aquí solo se probó Chromium.

### Contextos seguros

Algunas funciones solo existen en un **contexto seguro**: una página de `https:`, de `localhost` o `127.0.0.1`, o (en Chromium) del disco. Una página `http://` corriente de otra máquina no lo es, y allí el objeto no existe o la llamada falla. `isSecureContext` te dice cuál tienes.

En v32emu esto afecta a dos cosas: la grabación desde el micrófono en el editor de ondas del IDE, que lo dice cuando la página es http sin cifrar, y los selectores de archivos de [Los archivos del usuario](#los-archivos-del-usuario). Para jugar a cartuchos no hace falta. Si pruebas en `127.0.0.1` y después sirves por http desde una máquina del aula, habrás probado un conjunto de funciones distinto del que tienen tus estudiantes.

## Conservar datos: localStorage e IndexedDB

Una página no tiene archivos. Tiene dos almacenes que sobreviven a una recarga, ambos pertenecientes al origen y guardados en el perfil del navegador del visitante.

| | `localStorage` | IndexedDB |
|---|---|---|
| Forma | claves de cadena, valores de cadena | bases de datos de almacenes de objetos: de claves a valores, incluido `Uint8Array` |
| Llamadas | síncronas | asíncronas, en transacciones |
| Tamaño | unos pocos megabytes | mucho mayor, una parte del disco libre |
| Pariente más cercano | un diminuto archivo de configuración oculto | un archivo dbm |
| v32emu lo usa para | el idioma elegido; el último proyecto del IDE | tarjetas de memoria, BIOS, discos (página); proyectos (IDE) |

[`keep.html`](examples/browser/keep.html) usa los dos. La mitad de IndexedDB muestra la forma de la API, que es anterior a las promesas: pides, y asignas `onsuccess`.

```js
const request = indexedDB.open('demo', 1);                          // a database: keys and values, asynchronous
request.onupgradeneeded = () => request.result.createObjectStore('files');     // first time: the schema
request.onsuccess = () => {
  const db = request.result;
  const t = db.transaction('files', 'readwrite'), files = t.objectStore('files');
```

Recarga la página y los dos contadores suben. Tres cosas que contar a los estudiantes. Los datos son de cada perfil del navegador: otro ordenador empieza vacío. «Borrar los datos del sitio» los elimina, y una ventana privada los olvida al cerrarse. Y todas las páginas de un origen los comparten: en un servidor en el que cada estudiante tiene `/~nombre/`, la página de un estudiante puede leer lo que guardó la de otro. page.js evita que unas páginas estorben a otras usando un nombre de directorio por cada carpeta de páginas (`keepAt`), lo cual es orden y no protección.

## Workers

Un **Web Worker** es la respuesta a «nada puede bloquear»: otro hilo de ejecución con sus propias variables globales y su propio bucle de eventos. En términos de Unix es un proceso hijo con una tubería en cada sentido, no un hilo de pthread. No comparte variables con la página y no tiene DOM. Intercambian mensajes.

| Unix | Worker |
|---|---|
| `fork` + `exec` | `new Worker('worker.js')` |
| escribir en la tubería | `postMessage(value)` |
| leer de ella | el manejador `onmessage` |
| `kill` | `worker.terminate()` |

[`worker.html`](examples/browser/worker.html) y [`worker.js`](examples/browser/worker.js):

```js
const data = new Uint8Array(1 << 20).fill(1);
worker.postMessage({ id: 1, data });                                  // copied
say('after a copy:      the page still has ' + data.length + ' bytes');
worker.postMessage({ id: 2, data }, [data.buffer]);                   // moved
say('after a transfer:  the page has ' + data.length + ' bytes');
```

```text
after a copy:      the page still has 1048576 bytes
after a transfer:  the page has 0 bytes
page got: {"id":1,"sum":1048576,"document":"undefined"}
page got: {"id":2,"sum":1048576,"document":"undefined"}
```

Un mensaje es una copia profunda del valor, a menos que un buffer figure en el segundo argumento, y entonces cambia de dueño sin copiarse y la vista del remitente queda vacía. El contador «tick» de la página sigue avanzando mientras el worker se pasa un segundo dando vueltas con cada mensaje.

El IDE ejecuta v32cc, v32as y las demás herramientas en un worker ([ide/worker.js](../ide/worker.js)), de modo que el editor sigue siendo utilizable durante una compilación. Cada petición lleva un `id` y la respuesta lo repite, que es como se emparejan las respuestas con las promesas. El [capítulo 11](11-inside-the-ide.es.md) lo explica.

(Existen hilos de verdad con memoria compartida, mediante `SharedArrayBuffer`, pero una página solo los obtiene si el servidor envía dos cabeceras de seguridad adicionales. v32emu no usa ninguno, para que sirva cualquier servidor estático.)

## WebAssembly

**WebAssembly** (wasm) es un conjunto de instrucciones binario para una máquina de pila virtual, que el navegador compila a código nativo. Es a lo que se compila C aquí. Cuatro palabras se usan con un significado exacto:

| Término | Qué es | Pariente en Unix |
|---|---|---|
| **módulo** (*module*) | el código compilado, con las listas de lo que necesita y lo que ofrece | un ejecutable u objeto compartido en disco |
| **instancia** (*instance*) | un módulo con su memoria y sus variables globales, listo para llamarlo | un proceso |
| **memoria lineal** (*linear memory*) | un array de bytes contiguo y ampliable, direccionado desde 0 | el espacio de direcciones (montón, datos y parte de la pila) |
| **importaciones / exportaciones** | funciones y objetos que se le pasan / que pone a disposición | símbolos sin definir / la tabla de símbolos |

En qué se diferencia de un proceso: una instancia no puede hacer nada que no le den sus importaciones. No tiene llamadas al sistema. `printf` en un programa wasm termina en una llamada a una función de JavaScript importada. El código no está en la memoria lineal, así que un puntero a función es un índice en una tabla, la pila de llamadas con sus direcciones de retorno no se puede sobrescribir con un desbordamiento de buffer, y leer la dirección 0 es una lectura corriente, no una violación de segmento. Un acceso fuera de la memoria detiene la llamada con una excepción.

[`wasm.js`](examples/browser/wasm.js) construye un módulo byte a byte, unos cuarenta bytes de instrucciones que suman bytes de la memoria y pasan el total a una función importada:

```js
const imports = { env: { put: v => console.log('the module calls put(' + v + ')') } };
const a = await WebAssembly.instantiate(module, imports);             // a process running it
const b = await WebAssembly.instantiate(module, imports);             // another one

const memory = new Uint8Array(a.exports.memory.buffer);               // its whole address space
memory.set([10, 20, 30], 100);
console.log('sum(100, 3) in a =', a.exports.sum(100, 3));
console.log('sum(100, 3) in b =', b.exports.sum(100, 3));
```

```text
$ node wasm.js
imports: env.put
exports: memory sum
the module calls put(60)
sum(100, 3) in a = 60
the module calls put(0)
sum(100, 3) in b = 0
memory of a: 65536 bytes
RuntimeError: memory access out of bounds
```

Las dos instancias comparten el código y nada más. El IDE se apoya en esto: cada herramienta se compila una vez (`WebAssembly.compile`) y se instancia de nuevo para cada archivo, lo que da a cada ejecución variables globales limpias, como haría `exec`.

El JavaScript de la página ve la memoria lineal como un solo `ArrayBuffer`. Pasar un cartucho a C significa por tanto: pedir sitio a C (`malloc`, una función exportada), copiar los bytes al buffer en ese desplazamiento y llamar con el desplazamiento como puntero. El [capítulo 6](06-emscripten.es.md#llamar-a-c-desde-javascript) lo hace paso a paso.

## Imagen y sonido

### canvas, 2D y WebGL

Un elemento `<canvas>` es un mapa de bits en el que dibujas. Le pides un **contexto** de una clase, y conserva esa clase:

- `getContext('2d')`: llamadas de dibujo, y `putImageData` para copiar tus propios píxeles RGBA. Un *framebuffer* ([`av.html`](examples/browser/av.html)). Los editores de imágenes y de sonido del IDE lo usan.
- `getContext('webgl')` o `'webgl2'`: OpenGL ES, en JavaScript.

La imagen de v32emu se calcula en C, como un array de 640 por 360 píxeles. `SDL_AppIterate` la sube a una textura de SDL y la dibuja, y el renderizador de SDL en esta compilación pide al canvas un contexto `webgl`. Así que la GPU escala la imagen; la GPU de la consola se emula en la CPU.

Un canvas tiene dos tamaños: los atributos `width` y `height` son los píxeles del mapa de bits, y CSS decide lo grande que se ve. `image-rendering: pixelated` mantiene nítida la ampliación.

### WebAudio y la regla de reproducción automática

**WebAudio** es un grafo de nodos, desde las fuentes, pasando por efectos, hasta `audioContext.destination`, que se procesa en el hilo de audio del navegador. SDL usa un nodo que llama de vuelta por cada bloque de muestras (`ScriptProcessorNode`, que Chromium anota en la consola como obsoleto; el aviso viene de SDL y hoy es inofensivo).

La regla que sorprende a todo el mundo: una página no puede hacer ruido hasta que el visitante haya hecho clic, tocado o pulsado una tecla en ella. Un contexto creado antes existe en estado `suspended`, y `resume()` funciona desde dentro de uno de esos manejadores. `av.html` muestra `audio: suspended` hasta que pulsas **Beep**. Un botón de un mando no cuenta.

page.js está a la escucha de `pointerdown`, `pointerup`, `keydown` y `touchend` y entonces reanuda el contexto de SDL, y muestra **Haz clic para oír** mientras está suspendido. El atributo `data-play` pone un botón delante del cartucho, para que el clic llegue antes de la campanilla del logotipo.

## Los archivos del usuario

Una página solo puede llegar a un archivo si el usuario se lo entrega.

| Vía | Qué recibe la página | Dónde funciona |
|---|---|---|
| `<input type="file">` o arrastrar y soltar | una copia, leída una vez | en todas partes |
| **File System Access**: `showOpenFilePicker`, `showDirectoryPicker` | un **manejador** (*handle*) que se puede volver a leer, y un manejador de directorio en el que se escribe tras conceder permiso | navegadores basados en Chromium, contextos seguros |

Un manejador es lo más parecido a un descriptor de archivo abierto, salvo que al volver a leerlo se ve el archivo tal como está ahora, por su nombre. Eso es lo que hace **Recargar** en Chrome y Edge: ejecutas `make`, haces clic y se carga la nueva compilación. Donde la API no existe, `pick()` en page.js recurre al elemento de entrada, y **Abrir carpeta…** del IDE se convierte en **Importar carpeta…**, una copia. Los manejadores se pueden guardar en IndexedDB, y así es como el IDE recuerda qué carpeta es un proyecto.

Escribir en el otro sentido es una descarga: `download()` en page.js envuelve los bytes en un `Blob` (un trozo inmutable de datos), crea para él una URL `blob:` temporal con `URL.createObjectURL` y hace clic en un enlace a ella.

## Las herramientas para desarrolladores

F12 (Ctrl+Shift+I; en Safari primero hay que activarlas en los ajustes) abre las herramientas. Los nombres de abajo son los de Chromium; los de Firefox son parecidos.

| Panel | Qué muestra | Piensa en |
|---|---|---|
| **Console** | mensajes, errores no capturados, un indicador que evalúa JavaScript en la página | stderr más un REPL conectado al proceso |
| **Network** | cada petición con su estado, tamaño, cabeceras y tiempos | `tcpdump` más el registro de accesos del servidor, visto desde el cliente |
| **Sources** | los archivos, puntos de interrupción, ejecución paso a paso, pila de llamadas, variables; wasm como texto | `gdb` |
| **Performance** | una grabación de en qué se fue el tiempo, fotograma a fotograma e hilo a hilo | `perf`, `strace -tt` |
| **Application** | localStorage, IndexedDB y **Clear site data** | `ls` del estado de la página, y `rm` |
| **Memory** | el tamaño del montón de JavaScript y qué lo retiene | `valgrind --tool=massif` |
| el administrador de tareas del navegador (Shift+Esc en Chrome) | CPU y memoria de cada pestaña y worker | `top` |

Costumbres que ahorran una tarde:

- Abre la consola **antes** de informar de que una página «no hace nada». Un error durante la carga se imprime allí y en ningún otro sitio.
- En Network, marca **Disable cache** mientras desarrollas. Si no, puede que estés mirando el `embed.js` de ayer. Solo tiene efecto mientras las herramientas están abiertas.
- Las interioridades de una página que sean globales se pueden teclear en el indicador. En la página de v32emu, `Module.ccall('v32web_frames', 'number', [], [])` devuelve el número de fotogramas que ha ejecutado la consola.
- No hay `strace`. Lo más parecido es que todo efecto pasa por una función de JavaScript, así que un punto de interrupción en ella, o un `console.log` antes de ella, ve la llamada.

## Pruébalo

1. Sirve `examples/browser/` y abre `scope.html`, y después abre el mismo archivo desde el disco con `file://`. Ambos muestran las mismas cinco líneas: los scripts clásicos funcionan de las dos maneras. Teclea `secret` y luego `counter` en el indicador de la consola: un `ReferenceError` y después `1`.
2. En `loop.html`, pulsa el botón de espera activa. El contador se congela tres segundos y los dos mensajes aparecen a la vez. Pulsa el botón de dormir: el contador sigue.
3. Abre `fetch.html` por http y después desde el disco. Por http la primera línea tiene éxito y la segunda dice `HTTP 404`; desde el disco las tres fallan con `TypeError`, y la consola da una razón distinta para cada clase.
4. Abre `worker.html` desde el disco. La página no informa de nada y la consola dice que no se puede acceder al script del worker. Sírvelo por http y funciona.
5. En `keep.html`, recarga unas cuantas veces, después busca en el panel Application la base de datos `demo`, pulsa **Clear site data** y recarga: los dos contadores vuelven a ser 1.
6. En `av.html`, fíjate en el texto de estado. Es `suspended` hasta el primer clic en **Beep**, y después `running`.

Anterior: [El programa sin interfaz y las pruebas](04-headless-and-tests.es.md) · Arriba: [Índice](README.es.md) · Siguiente: [Emscripten, un compilador de C para el navegador](06-emscripten.es.md)
