[English](WEB.md) | **Español** | [Français](WEB.fr.md)

# v32emu en páginas web

`make web` deja esto en `build/web/`:

| archivo | qué es |
|---|---|
| `embed.js` | todo: emulador, controles de la página, StubBios. Cualquier página puede cargarlo, desde cualquier servidor |
| `index.html` | la página sencilla del emulador: ponla junto a `embed.js` |
| `v32emu.html` | la misma página con `embed.js` dentro: un solo archivo, que funciona también desde el disco |
| `ide.html`, `ide.js`, `v32ide.html` | el IDE, si se ejecutó `make ide`: consulta [IDE.es.md](IDE.es.md) |

Un servidor web solo tiene que entregar archivos. En él no se ejecuta nada, y no necesita cabeceras especiales.

## Un emulador, muchas páginas

Pon `embed.js` en un sitio del servidor. Una página de otro lugar, por ejemplo en la carpeta de un estudiante, es entonces así de pequeña:

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Project 3</title>
<div data-v32emu data-cart="game.v32" data-features="reload,restart,panel,fullscreen,sound,status"></div>
<script src="/v32emu/embed.js"></script>
```

`game.v32` se busca junto a **esa página**, no junto a `embed.js`. Cuando se actualiza `embed.js`, todas las páginas tienen el
emulador nuevo la próxima vez que se abren. **Recargar** vuelve a leer el cartucho, así que tras `make` un clic muestra la compilación nueva.

`tools/v32page.py` escribe esas páginas (solo necesita python3):

```
v32page.py game.v32 --server /v32emu                        # game.html: pequeña, usa el emulador del servidor
v32page.py game.v32 --server https://HOST/v32emu --js       # lo mismo para una página abierta desde el disco (ver abajo)
v32page.py game.v32                                         # game.html con todo dentro, para repartirla
v32page.py game.v32 --features restart,fullscreen,sound     # ... solo con estos controles
```

### Páginas abiertas desde el disco
Una página abierta como `file://` puede usar el `embed.js` de un servidor, pero los navegadores no le permiten leer los archivos que tiene al lado. Hay tres
maneras de sortearlo:

- `--js` mete el cartucho en `game.v32.js`, que una página así sí puede cargar. Ejecútalo de nuevo tras cada compilación (una línea en el
  Makefile lo hace).
- Una página sin `data-cart`: el estudiante abre el cartucho con el botón. En Chrome y Edge la página conserva el acceso
  al archivo, y Recargar lee la compilación nueva. En Firefox y Safari hay que abrirlo de nuevo.
- La carpeta web del estudiante en lugar del disco, donde todo funciona sin más.

## Lo que una página puede fijar

Atributos del elemento `data-v32emu`:

| atributo | |
|---|---|
| `data-cart="FILE"` | el cartucho que se ejecuta. La página ya no abre otros, salvo que `open` esté entre las funciones |
| `data-features="LIST"` | solo estas; o `-panel,-trace`: todas menos esas |
| `data-bios="FILE"` | una BIOS distinta de StubBios |
| `data-card="FILE"` | la tarjeta de memoria con la que empezar, la primera vez |
| `data-fixed-rng[="N"]` | los mismos números aleatorios (semilla N; si no, 1) y el mismo reloj en cada ejecución |
| `data-host-math` | instrucciones de coma flotante como las hace el equipo del visitante |
| `data-turbo` | hasta 500000 ciclos por fotograma, el doble que la consola |
| `data-lang="LL"` | el idioma de la página, `en`, `es` o `fr`, sin el menú que permite elegir al visitante. Si no, es el que eligió el visitante, o el idioma del navegador |
| `data-whole` | el emulador llena la página y pone su título (`data-title="..."` lo elige) |
| `data-keyboard="N"`, `data-mouse="N"` | el teclado es un v32kbd, el ratón un v32mouse (v32io), en el mando N, de 1 a 4 (sin número: 3 y 4) |
| `data-dev-0="SPEC"` a `data-dev-3` | qué hay en ese canal de v32dev: ver abajo |
| `data-play[="TEXT"]` | primero un botón Jugar (u otro texto). Los navegadores mantienen la página en silencio hasta que el visitante hace clic, así que de este modo se oye la BIOS. Encima están el logotipo V32 y el título del cartucho (o `data-title`), y en la esquina la versión de v32emu. Un cartucho comprimido (más abajo) lleva un pequeño signo más junto al logotipo |
| `data-picture="FILE"` | con `data-play`: una imagen del juego, atenuada detrás del botón. Llena la pantalla (16:9 encaja exactamente); sin ella, o si no se encuentra, el fondo es liso |
| `data-download[="FILE"]` | un botón **Descargar** para el juego: ese archivo o dirección, o sin valor el cartucho que ejecuta la página, siempre como `.v32` corriente. Sin el atributo no hay botón: ver más abajo |
| `data-debug="FILES"` | lo que lee el depurador, junto a la página, separado por comas: `game.vbin.debug,game.asm.debug,game.c` |
| `data-storage="NAME"` | dónde se guardan las tarjetas y la BIOS: las páginas con el mismo nombre las comparten. Sin él, cada carpeta tiene las suyas |
| `data-options` | la dirección también puede fijar todo esto: `index.html?cart=game.v32&features=-panel`. No lo pongas en páginas cuyos ajustes deban quedarse como están |

Funciones: `open`, `reload`, `restart`, `panel` (panel de depuración, pausa, avance paso a paso), `random`, `trace`, `fullscreen`, `sound` (el
botón Silenciar), `card` (guardarla y cargarla como archivo), `status` (fotogramas por segundo), `debugger`, `devices`
(elegir teclado, ratón, discos y terminal), `pad` (mando en pantalla en pantallas táctiles;
su botón ⇄ lo recoloca: direcciones en cruz o como W A S D, L y R uno a cada lado o juntos a la izquierda o a la derecha, X Y A B en rombo o en cuadrado.
Desaparece con la primera tecla de un teclado de verdad, y vuelve al tocar la imagen).
Omitir una quita su botón y su tecla. El programa de escritorio tiene lo mismo con `--features=LIST`.

Esto ordena una página; no es un candado. Quien pueda editar la página, o descargar el cartucho, puede hacerlo.

## Mientras carga
El cartucho empieza a cargarse con la página, al lado del emulador. La BIOS no lo espera: su logotipo se ejecuta entretanto, y solo cuando busca el
cartucho se queda quieta la consola hasta que llega. La imagen muestra cuánto ha llegado. El programa no puede notar la diferencia: sus fotogramas,
su reloj y sus números aleatorios son los mismos que con un cartucho que estuviera puesto desde el principio. StubBios, que es lo que tiene una página
salvo que indique otra BIOS, no muestra logotipo, así que ahí la espera es inmediata; `data-bios="StandardBios.v32"` oculta unos cuatro segundos de ella.

**El sonido** empieza con el primer clic o pulsación de tecla del visitante en la página (los navegadores lo exigen, y un mando no cuenta). Hasta entonces, una pequeña nota lo dice.

## Discos y terminales (v32dev)
```html
<div data-v32emu data-cart="shell.v32" data-dev-0="storage:root.img" data-dev-1="serial:host"></div>
```

- `storage:FILE[,bytes][,ro][,sector=N]`: el archivo que está junto a la página es lo que contiene el disco **la primera vez**. A partir de ahí este
  navegador tiene su propia copia, con lo que haya escrito el programa. Con `ro` es de solo lectura, y siempre el archivo actual de la página.
  `storage:NAME,create=SECTORS` empieza en blanco.
- `serial:host`: un terminal bajo la imagen. Las líneas se envían al pulsar Intro; los colores y el movimiento del cursor se omiten.
- `serial:echo`: el programa recibe de vuelta lo que escribe.

`tools/v32page.py` tiene `--keyboard`, `--mouse` y `--dev N=SPEC` para esto.

Lo que fija la página queda fijado. Sin estos atributos, los visitantes eligen con el botón **Dispositivos** (salvo que `data-features` deje
fuera `devices`), y su elección se recuerda para cada cartucho. Un programa que toma el teclado recibe todas las teclas que el navegador
no se reserva: `Ctrl+W`, `Ctrl+T` y `Ctrl+N` siguen cerrando y abriendo pestañas.

## El depurador
El botón **Depurador** (F9) abre el depurador de v32sim bajo la imagen. Para ver líneas de código fuente y nombres, una página indica los archivos
con `data-debug`, o el visitante los abre junto con el cartucho. `v32page.py --debug` los encuentra: los del
cartucho, y los archivos fuente, junto a él y en `obj/`. Los archivos fuente puede entonces leerlos cualquiera que tenga la página.

## Cartuchos comprimidos y descargas
Una página puede ejecutar un cartucho comprimido con `v32pack` de v32sim (su `docs/PACKED-ROM.md`), que se carga mucho antes. Solo v32sim y v32emu conocen esos archivos,
así que ofrece a los visitantes el cartucho corriente para llevárselo. Por defecto una página no ofrece nada.

```html
<div data-v32emu data-cart="game.v32z" data-download="https://HOST/releases/game.v32"></div>     <!-- el archivo que elijas -->
<div data-v32emu data-cart="game.v32z" data-download></div>                                      <!-- hecho a partir de game.v32z en el navegador -->
```

- Con un archivo o una dirección, los visitantes reciben exactamente eso. Úsalo si la música se comprimió con `--lossy`, para que tengan el sonido original.
- Sin valor, la página expande su propio cartucho: no hay que poner nada más en el servidor, y tras una compresión sin pérdidas es el original, byte a byte. Tras
  `--lossy`, su música es la comprimida. Por un momento el navegador necesita tanta memoria como ocupa el cartucho entero.
- La dirección de la página no puede fijarlo, ni siquiera con `data-options`.
- `v32page.py game.v32z --download FILE`, `--download https://...` o `--download cart`. Un FILE no se mete en la página: entrégalo junto a ella.

Sin el botón, el cartucho sigue siendo un archivo del servidor que puede obtener quien lo busque.

## Tarjetas de memoria
La tarjeta de cada cartucho se guarda en el propio navegador del visitante (IndexedDB), no en el servidor: otro equipo u otro navegador
empieza con una en blanco. **Guardar tarjeta** y **Cargar tarjeta** la mueven como archivo `.memc`. Borrar los datos del sitio en el navegador la elimina.

Todas las páginas de un servidor comparten una sola IndexedDB, en lo que respecta al navegador. Cada carpeta tiene su propia parte de ella, así que
`/~ann/` y `/~bob/` no se mezclan, pero una página podría leer a propósito la de otra.
