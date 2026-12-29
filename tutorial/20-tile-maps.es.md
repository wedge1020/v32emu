[English](20-tile-maps.md) | **Español** | [Français](20-tile-maps.fr.md)

# 20. Mapas de baldosas y Tiled

Un mapa de baldosas es una matriz bidimensional de enteros pequeños, uno por cada casilla de un nivel, y una imagen que contiene las casillas. Este capítulo da la parte del formato `.tmx` de Tiled que leen las herramientas y el IDE,
los números que recibe un programa, el editor de mapas del IDE, la línea que lleva una capa a un programa en cada lenguaje, los archivos `.vmap` que necesita la forma original y los dos archivos fuente que hay detrás: `ide/tmx.js`, que lee y
escribe el archivo, e `ide/tiles.js`, que es el editor.

## Contenido

- [El archivo](#el-archivo)
  - [Identificadores de baldosa y firstgid](#identificadores-de-baldosa-y-firstgid)
  - [Bits de volteo](#bits-de-volteo)
  - [Cómo se escriben los datos de una capa](#cómo-se-escriben-los-datos-de-una-capa)
  - [Un conjunto de baldosas en su propio archivo](#un-conjunto-de-baldosas-en-su-propio-archivo)
- [Los números que recibe un programa](#los-números-que-recibe-un-programa)
- [El editor](#el-editor)
- [Al programa](#al-programa)
- [Los archivos .vmap](#los-archivos-vmap)
  - [Un .vmap en `#tilemap`](#un-vmap-en-tilemap)
  - [Scripts de construcción y capas con el mismo nombre](#scripts-de-construcción-y-capas-con-el-mismo-nombre)
- [Dentro de tmx.js](#dentro-de-tmxjs)
  - [El árbol XML](#el-árbol-xml)
  - [Volver a escribirlo](#volver-a-escribirlo)
- [Dentro de tiles.js](#dentro-de-tilesjs)
  - [Estado y pinceles](#estado-y-pinceles)
  - [Historial](#historial)
  - [Dibujo](#dibujo)
- [Cómo se engancha el editor](#cómo-se-engancha-el-editor)
- [Pruébalo](#pruébalo)

## El archivo

[Tiled](https://www.mapeditor.org) es un editor de mapas de escritorio. Su archivo `.tmx` es XML, así que se puede leer, comparar y guardar en un control de versiones como cualquier texto. Este es un mapa completo de 8 x 4 casillas:

```text
<?xml version="1.0" encoding="UTF-8"?>
<map version="1.10" orientation="orthogonal" width="8" height="4" tilewidth="16" tileheight="16" infinite="0">
 <tileset firstgid="1" name="tiles" tilewidth="16" tileheight="16" tilecount="4" columns="4">
  <image source="tiles.png" width="64" height="16"/>
 </tileset>
 <layer id="1" name="Walls" width="8" height="4">
  <data encoding="csv">
2,2,2,2,2,2,2,2,
2,0,0,0,0,0,0,2,
2,0,0,0,0,0,0,2,
2,2,2,2,2,2,2,2
</data>
 </layer>
</map>
```

| Elemento | Qué toman de él las herramientas |
|---|---|
| `map` | `width` y `height` en casillas, `tilewidth` y `tileheight` en píxeles |
| `tileset` | `firstgid`; para el editor, además, la imagen, el tamaño de la baldosa, `spacing` y `margin` |
| `image` | `source`, una ruta **relativa al archivo que la nombra** |
| `layer` | `name`, `visible` y su `data` |
| `group` | una carpeta de capas; las capas de dentro cuentan |

Los objetos, los grupos de objetos, las capas de imagen, las propiedades personalizadas y todo lo demás no interesan para la matriz del programa. Se conservan tal como están (véase [Volver a escribirlo](#volver-a-escribirlo)).

### Identificadores de baldosa y firstgid

Un número de una capa es un **gid**, un identificador global de baldosa. `0` significa que ahí no hay nada. Cada conjunto de baldosas de un mapa tiene un `firstgid`, y posee los gid a partir de él: con `firstgid="1"`, el gid 1 es la primera baldosa de la imagen (arriba
a la izquierda), el gid 2 la segunda, fila a fila. Un mapa con dos conjuntos podría tener `firstgid="1"` y `firstgid="65"`; el gid 66 es entonces la segunda baldosa de la segunda imagen.

### Bits de volteo

Tiled puede mostrar una baldosa reflejada o girada sin una segunda copia de su imagen. Lo guarda en los bits altos del gid:

| Bit | Significado |
|---|---|
| `0x80000000` | reflejada de izquierda a derecha |
| `0x40000000` | reflejada de arriba abajo |
| `0x20000000` | reflejada respecto a la diagonal (con uno de los otros: girada 90 grados) |

Así, `2147483650` es la baldosa 2, reflejada de izquierda a derecha. `tmx.js` trata los cuatro bits superiores, `0xF0000000`, como marcas y no como parte del número.

### Cómo se escriben los datos de una capa

La propiedad del mapa "Tile Layer Format" de Tiled decide qué hay dentro de `<data>`:

| `encoding`, `compression` | Contenido | Lo leen el IDE y las v32tools |
|---|---|---|
| `csv` | gid en decimal separados por comas | sí |
| ninguno | un elemento `<tile gid="..."/>` por casilla | sí |
| `base64` | 4 bytes por casilla, little-endian, como texto Base64 | sí |
| `base64` con `zlib` o `gzip` | lo mismo, comprimido antes | sí |
| `base64` con `zstd` | Zstandard | no |
| elementos `<chunk>` | un mapa "infinito" | no |

Para los dos que no se leen, cambia la propiedad en Tiled. El editor escribe como CSV una capa que hayas modificado.

### Un conjunto de baldosas en su propio archivo

Un mapa puede decir `<tileset firstgid="1" source="terrain.tsx"/>`. El archivo `.tsx` es el elemento `<tileset>` solo, con su `<image>`, y se puede compartir entre mapas. La ruta de `source` cuenta desde la carpeta del mapa, y la
ruta de la imagen que hay dentro del `.tsx`, desde la carpeta del archivo `.tsx`. El editor sigue las dos, muestra las baldosas y no ofrece cambiar la imagen ni el tamaño de la baldosa, puesto que eso sería un cambio en el archivo compartido.

## Los números que recibe un programa

El conversor original, `tiled2vircon`, escribe un archivo por capa: 32 bits por casilla, fila a fila, la fila de arriba primero. El número es el gid menos el `firstgid` del mapa, y un gid menor que `firstgid` (por tanto, también 0) cuenta como
`firstgid`. Las v32tools y el IDE usan la misma regla:

```js
const numbers = (map, layer) => { const f = first(map); return layer.tiles.map(t => Math.max((t & ~FLIPS) >>> 0, f) - f); };
```

La consecuencia que hay que recordar: **una casilla vacía y la primera baldosa de la imagen valen 0 las dos.** Deja vacía la primera baldosa de la imagen, y la baldosa *n* de la imagen será el número *n* en el programa.

Cuando un mapa se sale de lo corriente, las dos formas difieren. Esta tabla es para `tiled2vircon` v26.11.05, según su código fuente:

| | `tiled2vircon` | IDE y v32tools |
|---|---|---|
| varios conjuntos de baldosas | resta el `firstgid` del primer elemento `<tileset>` | resta el `firstgid` más pequeño |
| capas dentro de un grupo | se omiten | se leen |
| `<data>` | solo CSV | CSV, XML, Base64 |
| baldosas volteadas o giradas | las marcas no se quitan: de izquierda a derecha dio 0, las otras dos se quedaron en el número | se quitan las marcas, con un aviso del compilador o del ensamblador |

Por eso, un programa construido con las v32tools dibuja sin voltear una baldosa volteada. Un programa que quiera una baldosa reflejada la necesita en la imagen, o dibuja esa región con una escala x negativa.

## El editor

Un clic en un archivo `.tmx` en el IDE abre el editor. **+** con un nombre acabado en `.tmx` crea un mapa de 40 x 23 casillas de 16 x 16 píxeles, que cubre la pantalla de 640 x 360.

1. Elige la imagen a la derecha. Las baldosas están en ella unas al lado de otras; da su ancho y su alto.
2. Haz clic en una baldosa, o arrastra sobre varias, para formar el pincel.
3. Pinta.

| Herramienta | Tecla | |
|---|---|---|
| pincel | B | pinta la baldosa o el bloque elegido; al arrastrar pinta una línea |
| borrador | E | deja las casillas vacías |
| relleno | F | el área conexa de un mismo gid; un pincel de bloque se repite como un patrón |
| rectángulo | R | relleno con el pincel, repetido |
| selección | S | Supr la vacía; Ctrl+C y Ctrl+X la convierten en el pincel, y al cortar además se vacía |
| cuentagotas | I, o el botón derecho | toma del mapa una baldosa, o varias al arrastrar |
| mover la vista | H, Espacio+arrastrar, el botón central | + y - y la rueda amplían y reducen |

**Números** escribe en cada casilla de la capa actual lo que leerá el programa. La línea de estado bajo el mapa dice lo mismo de la casilla que está bajo el ratón, y lo indica cuando la baldosa está volteada.

Las capas se listan tal como están colocadas, la superior primero. Las capas que están por encima de la que pintas se dibujan atenuadas. Una capa oculta no se puede pintar. **Tamaño…** añade o quita casillas a la derecha y abajo; lo que hay se queda
arriba a la izquierda. Deshacer (Ctrl+Z, Ctrl+Y) abarca la pintura, las capas y el tamaño. La casilla que oculta una capa se escribe en el archivo (`visible="0"`) y no es un paso de deshacer.

> [!NOTE]
> Elegir otra imagen, o cambiar el tamaño de la baldosa, cambia atributos del elemento `<tileset>` y de su `<image>`. El resto se queda, incluidos los datos de cada baldosa (propiedades, formas de colisión, animaciones), `spacing` y
> `margin`. Los datos de cada baldosa van por número de baldosa, y después del cambio un número puede corresponder a otra: comprueba un mapa así en Tiled.

Los cambios se guardan solos, como en los demás editores.

## Al programa

Al pie del panel está la línea que lleva la capa actual al programa, en el lenguaje del proyecto, con un botón **Copiar**. El nombre es el del archivo sin `.tmx`, en mayúsculas para C y C++ y tal cual para los demás; para la
segunda capa y las siguientes se le añade el nombre de la capa, y también a la línea.

| | | una baldosa |
|---|---|---|
| C, C++ | `#tilemap LEVEL "level.tmx" "Walls"` | `LEVEL[y][x]` |
| C# | `#tilemap level "level.tmx" "Walls"` | `level[y, x]` |
| BASIC | `TILEMAP level, "level.tmx", "Walls"` | `level(y, x)` |
| Lua | `--#tilemap level "level.tmx" "Walls"` | `tilemap.get(level, x, y)` |
| ensamblador | `%tilemap _level "level.tmx" "Walls"` | `_level + y * _level_WIDTH + x` es su dirección |

Sin el nombre de una capa, se trata de la primera capa de baldosas del mapa. Con la matriz vienen las constantes (aquí para C; toman el nombre de la matriz) `LEVEL_WIDTH` y `LEVEL_HEIGHT` (en casillas) y `LEVEL_TILE_WIDTH` y `LEVEL_TILE_HEIGHT` (en píxeles); en ensamblador empiezan con
el guion bajo del nombre. No hace falta ningún paso de conversión ni ninguna entrada en la definición de ROM: el compilador o el ensamblador lee el propio archivo `.tmx`, también en la línea de órdenes. `v32cc -E` muestra lo que representa una línea `#tilemap` (el mapa de arriba):

```text
$ v32cc -E m.c
# 1 "m.c"
static const __attribute__((__v32cc_rom__)) int LEVEL[4][8] = {{1,1,1,1,1,1,1,1,},{1,0,0,0,0,0,0,1,},{1,0,0,0,0,0,0,1,},{1,1,1,1,1,1,1,1,},};
void main( void ) { int t = LEVEL[1][0]; }
```

Los datos están en la ROM del cartucho. La plantilla "C: un mapa de baldosas por el que andar" de **Nuevo…** es un programa completo alrededor de una línea así: dibuja la capa en cada fotograma y detiene una figura en las baldosas de ladrillo.

## Los archivos .vmap

Un programa escrito para el compilador original no tiene `#tilemap`. Incluye la salida del conversor:

```c
embedded int[ 4 ][ 8 ] level = "obj/level/Walls.vmap";
```

y en ensamblador, `datafile _level "obj/level/Walls.vmap"`. En la línea de órdenes, antes tiene que haberse ejecutado `tiled2vircon`. En el IDE nada ejecuta `tiled2vircon`; `layers()`, en `ide/build.js`, genera los mismos archivos en memoria
antes de que arranque el compilador, a partir de cada `.tmx` del proyecto:

| Ruta | Por qué |
|---|---|
| `obj/CAPA.vmap` | es lo que nombran la mayoría de los fuentes |
| `obj/MAPA/CAPA.vmap` | mantiene separadas las capas del mismo nombre de varios mapas |
| `CARPETA/CAPA.vmap` | cuando un archivo de construcción del proyecto da `tiled2vircon MAPA.tmx -o CARPETA` |

Cuando C se compila en el dialecto original (la casilla de Opciones, o un archivo de construcción que llama a `compile`), el panel del editor muestra la línea `embedded` en lugar de `#tilemap`.

Dos consecuencias:

- Un archivo `.tmx` que no se puede leer (infinito, Zstandard) detiene la construcción, aunque ningún fuente lo nombre.
- Un archivo del proyecto prevalece sobre el generado. Un `obj/Walls.vmap` antiguo que haya llegado con un `.zip` importado se usa en lugar del mapa. Bórralo. (**Abrir carpeta** omite `obj/`.)

### Un .vmap en `#tilemap`

Las directivas también aceptan un `.vmap`, con su tamaño, porque el archivo no lo tiene: `#tilemap LEVEL "ground.vmap" 40 23` (en BASIC, con comas). `line()`, en `ide/tiles.js`, escribe esa línea cuando hay un `.vmap` abierto. El editor
convierte el archivo en un mapa con una sola capa (`V32TMX.raw()`: la baldosa *n* recibe el id *n* + 1, y 0 es un lugar vacío), y de nuevo en números al guardarlo (`V32TMX.words()`). `frameOf()`, en `ide/ide.js`, averigua el ancho y
guarda la imagen y el tamaño de las baldosas con el proyecto. Consulta [IDE.es.md](../docs/IDE.es.md#mapas-de-baldosas-archivos-tmx).

### Scripts de construcción y capas con el mismo nombre

Los archivos de construcción (`Make.bat`, `Make.sh`, `Makefile` y parientes) no se ejecutan. `conversions()` lee sus líneas y, en una línea con un archivo `.tmx` y `-o CARPETA`, recuerda la carpeta.

Si dos mapas tienen una capa `Ground`, `obj/one/Ground.vmap` y `obj/two/Ground.vmap` son correctos cada uno. `obj/Ground.vmap` solo puede ser uno de los dos: el del mapa que va último en orden alfabético, salvo que los mapas tengan sus
propias carpetas según un archivo de construcción. El registro de la construcción nombra los dos.

## Dentro de tmx.js

`tmx.js` no depende de ninguna página. Lo cargan el editor, el compilador de proyectos (en el worker) y las pruebas bajo Node.

### El árbol XML

Un navegador tiene un analizador de XML, `DOMParser`, pero no en un worker ni en Node, y al volver a escribir un documento analizado cambian los espacios y las comillas. `tmx.js` tiene uno propio y pequeño. Un nodo es un objeto `{ name, a, in }`: el nombre
del elemento, sus atributos y su contenido, que es una lista de nodos **y de cadenas**. Todo lo que hay entre etiquetas (sangría, saltos de línea, comentarios, la declaración XML) se queda como cadena en esa lista. Imprimirlo es una línea:

```js
const print = n => typeof n === 'string' ? n : n.name ? `<${n.name}${Object.entries(n.a).map(([k, v]) => ` ${k}="${coded(v)}"`).join('')}${n.in.length ? `>${n.in.map(print).join('')}</${n.name}>` : '/>'}` : n.in.map(print).join('');
```

`read()` devuelve un objeto para los programas (`width`, `height`, `tw`, `th`, `sets`, `layers`) en el que cada capa y cada conjunto de baldosas conservan una referencia a su nodo, siendo `doc` el árbol entero. El `tiles` de una capa es un `Uint32Array` (un
`uint32_t[]` de C) de gid sin tratar, con los bits de volteo incluidos, para que sobrevivan a la edición. Los datos comprimidos se descomprimen con el `DecompressionStream` del navegador, y por eso `read()` es asíncrona: devuelve una promesa, y quien la llama
escribe `await`.

La expresión regular no es un analizador XML con validación. Lee lo que escribe Tiled; un archivo dañado (un elemento cerrado con otro nombre, o sin cerrar) se notifica.

### Volver a escribirlo

`write(map)` cambia el árbol allí donde el objeto difiere de él, y después imprime el árbol. Los datos de una capa se reescriben solo si sus baldosas han cambiado:

```js
    if (!l.was || l.was.length !== l.tiles.length || l.tiles.some((t, i) => t !== l.was[i])) {
      let d = kid(l.node, 'data'); if (!d) l.node.in.push('\n  ', d = { name: 'data', a: {}, in: [] }, '\n ');
      d.a = { encoding: 'csv' }; d.in = [csv(l, map.width)]; l.was = l.tiles.slice();
    }
```

Así, una capa que estaba guardada comprimida, y que no has tocado, sigue comprimida. Además, `write()` fija los atributos de tamaño del mapa, añade o quita elementos `layer` y `tileset`, pone las capas en su orden y
fija `nextlayerid`, que Tiled usa para numerar las capas nuevas. Los valores de los atributos se escriben con comillas dobles y las entidades habituales, así que un archivo que usara otra forma para ellas también difiere en eso.

## Dentro de tiles.js

`V32TILES.make(parent, on)` construye los elementos del editor dentro de `parent` y devuelve `{ show, flush, hide, ... }`. No sabe nada de proyectos: lo que necesita del IDE lo recibe como funciones en `on` (`files()`, `language()`,
`stock()`, `changed(text, name)`, `error(text)`).

### Estado y pinceles

Todo lo que sabe el editor está en un solo objeto, `S`: el nombre del archivo, el `map` de `tmx.js`, la capa actual `at`, la herramienta `tool`, el pincel `brush`, el zoom y el desplazamiento, la selección, y las listas de deshacer y rehacer. Un pincel es
`{ w, h, ids }`, un pequeño mapa propio, tanto si viene de la paleta como si viene de tomarlo del mapa o de Ctrl+C. Un borrador y un pincel de una baldosa solo se diferencian en el gid que escriben. En un pincel de bloque los huecos vacíos se
saltan, así que un bloque con agujeros se puede estampar sobre un fondo:

```js
  function stamp(p) { const [x, y] = corner(p), b = S.brush; for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) if (b.ids[j * b.w + i] || b.w * b.h === 1) set(x + i, y + j, b.ids[j * b.w + i]); }
```

El ratón informa de su posición con menos frecuencia de la que se mueve, así que al arrastrar se pintan las casillas de la línea que va de la anterior a esta (`along()`, el algoritmo de Bresenham).

### Historial

Hay dos clases de paso. Un trazo, un relleno o un rectángulo registran solo las casillas que han cambiado: `{ layer, cells, a, b }`, los índices y los gid de antes y de después. `set()` anota el valor antiguo la primera vez que un trazo
toca una casilla. Un cambio en la estructura (tamaño, capas, conjunto de baldosas) registra la lista completa de capas de antes y de después; las matrices se copian antes, así que las antiguas quedan como estaban. La lista se recorta a 300 pasos o 4 millones de
casillas registradas.

Después de un cambio, `later()` espera 400 ms de calma, y entonces `flush()` llama a `write()` y entrega el texto al IDE. Cambiar a otro archivo, o compilar, lo vuelca enseguida.

### Dibujo

El mapa se dibuja en un `<canvas>`, un rectángulo de píxeles que pinta el script. Nada se vuelve a dibujar en el acto: `redraw()` pide al navegador que llame a `draw()` antes del próximo refresco de pantalla, y las peticiones posteriores hasta entonces se
descartan. `draw()` calcula qué casillas están dentro de la vista, de `x0` a `x1` y de `y0` a `y1`, y dibuja solo esas, con `drawImage`, que copia un rectángulo de la imagen de las baldosas. Un mapa puede tener hasta 2^20 casillas.

Con la vista muy alejada hay más de 30 000 casillas a la vista y un `drawImage` por cada una es demasiado lento. `averages()` reduce cada baldosa a un píxel una sola vez, y entonces cada capa se pinta como una imagen de un píxel por casilla, ampliada.

La paleta de la derecha es un segundo canvas, con todos los conjuntos de baldosas uno debajo de otro. Una baldosa cuya imagen falta se dibuja con un color liso derivado de su número, así que un mapa con la imagen perdida se puede leer igualmente.

## Cómo se engancha el editor

El IDE llama *estudio* a un editor para una clase de archivo ([capítulo 12](12-editor-and-projects.es.md)). El editor de mapas es una entrada de la tabla de `ide/ide.js`:

```js
  tiles: { files: /\.tmx$/i, make: at => V32TILES.make(at, { ...also, files: () => files, stock: () => language() === 'c' && !!chosen().stock }), show: (s, f) => s.show(f, files[f]) },
```

Lo demás está en estos sitios:

| Dónde | Qué |
|---|---|
| `ide/ide.js` | `EDITORS` tiene `tiles`, así que una página puede omitirlo ([capítulo 21](21-configuring-the-ide.es.md)); **+** crea `V32TMX.blank(40, 23, 16, 16)`; `tmx` y `tsx` son archivos de texto |
| `ide/tiles.css` | se añade a la hoja de estilos después de `pixels.css`, cuyas clases reutiliza |
| `ide/build.js` | `maps()` y `layers()` |
| `tools/ide.py` | `tmx.js` va al worker y a la página, `tiles.js` a la página |
| `tests/tiles_page.py` | maneja el editor en Chromium |

Sin el editor (`data-editors` sin `tiles`), un archivo `.tmx` se abre como texto en el editor ordinario.

## Pruébalo

1. **Nuevo…**, "C: un mapa de baldosas por el que andar", **Ejecutar**. Abre `level.tmx` y marca **Números**: la hierba muestra 1 y las paredes de ladrillo 2. Pinta una pared que corte el paso y ejecuta otra vez: la figura se detiene en ella.
2. En `level.tmx` pulsa **+** bajo Capas. La línea del pie nombra ahora la capa nueva y un segundo nombre, `LEVEL_LAYER`. Deshaz, y desaparece.
3. **Exportar**, descomprime el `.zip` y compara `level.tmx` antes y después de pintar una casilla (exporta dos veces). Solo difiere el texto de `<data>`, y en el primer cambio puede añadirse `nextlayerid`.
4. En una página con `data-editors=""`, abre `level.tmx` como texto y cambia un `2` por `2147483650`. **Compilar**: un aviso dice que se han descartado las marcas de volteo, y el programa muestra la baldosa sin voltear.
5. Pon esto en una carpeta `game` junto a `v32emu`, con una copia del mapa de arriba como `level.tmx`, y ejecuta `node n.js`:

   ```js
   const T = require('../v32emu/ide/tmx.js'), fs = require('fs');
   T.read(fs.readFileSync('level.tmx')).then(m => {
     for (const l of m.layers) console.log(l.name, m.width, 'x', m.height, Array.from(T.numbers(m, l).subarray(0, m.width)).join(' '), '...');
   });
   ```

   Imprime `Walls 8 x 4 1 1 1 1 1 1 1 1 ...`: el gid 2 con `firstgid="1"` es la baldosa 1.

Anterior: [Mantenerlo en marcha](19-maintenance.es.md) · Arriba: [Contenido](README.es.md) · Siguiente: [Decidir qué ofrece una página](21-configuring-the-ide.es.md)
