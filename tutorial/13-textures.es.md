[English](13-textures.md) | **Español** | [Français](13-textures.fr.md)

# 13. El editor de texturas y las imágenes

El IDE tiene un editor de imágenes para las texturas y sus regiones, escrito desde cero en un solo archivo,
[`ide/pixels.js`](../ide/pixels.js). Este capítulo muestra cómo trabajar con él y después cómo está hecho: dónde viven los píxeles, por qué
escribe él mismo los archivos PNG, cómo una imagen se convierte en un `VTEX` del cartucho y cómo añadir una herramienta de dibujo.

La parte de la consola sobre texturas, regiones y puntos de anclaje está en [v32ref](https://github.com/wedge1020/v32ref).

## Contenido

- [Usar el editor](#usar-el-editor)
  - [Abrir, crear y guardar](#abrir-crear-y-guardar)
  - [Herramientas y teclas](#herramientas-y-teclas)
  - [Colores y transparencia](#colores-y-transparencia)
  - [La selección](#la-selección)
  - [Tamaño y vista](#tamaño-y-vista)
- [Regiones](#regiones)
  - [Cómo crearlas](#cómo-crearlas)
  - [Puntos de anclaje, orden y animación](#puntos-de-anclaje-orden-y-animación)
  - [El archivo .regions](#el-archivo-regions)
  - [El código fuente generado](#el-código-fuente-generado)
- [Cómo está hecho](#cómo-está-hecho)
  - [Las capas de canvas](#las-capas-de-canvas)
  - [Los píxeles son bytes en un solo vector](#los-píxeles-son-bytes-en-un-solo-vector)
  - [Por qué el editor tiene su propio código PNG](#por-qué-el-editor-tiene-su-propio-código-png)
  - [Eventos de puntero y zoom](#eventos-de-puntero-y-zoom)
  - [Deshacer](#deshacer)
  - [Avisar al IDE](#avisar-al-ide)
- [De PNG a VTEX](#de-png-a-vtex)
  - [Otros formatos de imagen](#otros-formatos-de-imagen)
- [Añadir una herramienta de dibujo](#añadir-una-herramienta-de-dibujo)
- [Pruébalo](#pruébalo)

## Usar el editor

### Abrir, crear y guardar

Un clic en un archivo `.png` de la lista de archivos del IDE lo abre en el editor. **+** con un nombre nuevo terminado en `.png` crea una
imagen transparente de 64 x 64 píxeles. **Ancho** oculta el emulador para dar al editor toda la anchura, hasta el siguiente Ejecutar.

No hay botón de guardar. Unos 0,4 segundos después de un cambio, el editor codifica la imagen como PNG y se la entrega al IDE,
que la almacena en el proyecto (o en la carpeta que abriste; consulta el [capítulo 12](12-editor-and-projects.es.md)).

Una textura de la consola mide como máximo 1024 x 1024 píxeles. El editor se niega a abrir una imagen mayor, y sus campos de tamaño
se paran en 1024.

### Herramientas y teclas

Las teclas funcionan mientras el foco está dentro del editor (haz primero clic en la imagen). El *foco* (*focus*) es la idea que tiene el navegador de qué elemento
recibe el teclado, como la ventana activa de un gestor de ventanas, un nivel más abajo.

| Herramienta | Tecla | Qué hace |
|---|---|---|
| Lápiz | `B` | dibuja con el pincel (de 1 a 16 píxeles, un cuadrado) |
| Goma | `E` | escribe negro totalmente transparente, `0,0,0,0` |
| Línea, rectángulo, elipse | `L`, `R`, `O` | arrastra de un extremo o esquina al otro. **Relleno** rellena las dos figuras. Con Mayús: líneas en múltiplos de 45 grados, cuadrados y círculos |
| Rellenar | `F` | relleno por difusión (*flood fill*) de los píxeles contiguos que tengan exactamente el mismo valor (arriba, abajo, izquierda, derecha) |
| Tomar un color | `I` | toma el color que hay bajo el puntero. Alt+clic lo hace desde cualquier herramienta de dibujo |
| Seleccionar | `S` | [la selección](#la-selección) |
| Regiones | `G` | [regiones](#regiones) |

| Teclas | |
|---|---|
| `X` | intercambiar los dos colores |
| Ctrl+Z; Ctrl+Y o Ctrl+Mayús+Z | deshacer; rehacer |
| `+` `=` y `-`, o la rueda del ratón | zoom |
| Espacio+arrastrar, o arrastrar con el botón central | mover la imagen |
| Ctrl+A, Ctrl+C, Ctrl+X, Ctrl+V | seleccionar todo, copiar, cortar, pegar |
| Supr o Retroceso | vaciar la selección (en la herramienta de regiones: borrar la región) |
| flechas; con Mayús | mover la selección 1 píxel; 8 |
| Esc | soltar la selección |

En un Mac, Cmd hace las veces de Ctrl.

### Colores y transparencia

Hay dos colores. El botón izquierdo dibuja con el primero y el derecho con el segundo. Cada uno tiene un alfa de 0
(invisible) a 255 (opaco); el campo hexadecimal admite `#RRGGBB` o `#RRGGBBAA`. **En esta imagen** lista hasta 64 de los colores
visibles que usa la imagen, los más frecuentes primero; **Generales** es una paleta fija de 32. En las dos, un clic derecho fija el segundo color.

Dibujar sustituye píxeles; no mezcla. Un trazo con alfa 128 deja píxeles de alfa 128, por muchas veces que pases sobre
ellos. También se puede dibujar un color con alfa 0, y su rojo, verde y azul se conservan en el archivo. El fondo a cuadros
solo existe en la pantalla.

### La selección

Arrastra con `S` para seleccionar un rectángulo. Arrastra dentro de él para mover sus píxeles; mantén Ctrl o Alt al empezar a arrastrar para mover una
copia. Los píxeles movidos *flotan*: lo que había debajo se guarda aparte, así que al volver a moverlos se restaura. Los píxeles
completamente vacíos (`0,0,0,0`) de la parte flotante dejan ver lo que hay debajo. La selección se asienta cuando eliges otra herramienta, pulsas
Esc o empiezas una selección nueva.

Los botones de voltear y girar actúan sobre la selección si la hay, y si no, sobre la imagen entera. Girar una imagen que no es
cuadrada intercambia su anchura y su altura.

### Tamaño y vista

**Tamaño…** cambia el tamaño de la imagen, conservando los píxeles arriba a la izquierda o escalándolos por vecino más próximo (cada píxel
nuevo copia un píxel antiguo, sin mezcla). Al escalar, las regiones se mueven con ella. **Ajustar** elige el mayor paso de zoom que muestra la
imagen entera; los pasos son 1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48 y 64. A partir de 8x aparece una rejilla de píxeles. **Baldosas** dibuja una
segunda rejilla con el tamaño de baldosa que fijes.

## Regiones

Una región es el rectángulo de una textura que dibuja la GPU, más un *punto de anclaje* (*hotspot*), el punto que cae en las coordenadas en las que
dibujas. Pulsa `G`.

### Cómo crearlas

| | |
|---|---|
| arrastrar sobre un espacio vacío | una región nueva; con **Baldosas** activado, sus bordes se ajustan a la rejilla de baldosas |
| Mayús+arrastrar | una región nueva dentro de otra existente |
| arrastrar una región | moverla (su punto de anclaje va con ella) |
| arrastrar sus tiradores | cambiar el tamaño de la región elegida |
| arrastrar su cruz | mover el punto de anclaje, también fuera del rectángulo |
| **Buscar sprites** | una región alrededor de cada dibujo separado (píxeles con alfa mayor que 0, que se tocan por un borde o una esquina; las cajas con 1 píxel vacío como máximo entre ellas se unen), numeradas en orden de lectura |
| **Cortar en baldosas** | una región por cada baldosa que no esté vacía |

Las dos últimas preguntan antes de reemplazar regiones existentes. Una región nueva tiene su punto de anclaje arriba a la izquierda, y se
conservan como máximo 4096 regiones.

### Puntos de anclaje, orden y animación

Los botones que hay bajo **Punto de anclaje** lo ponen arriba a la izquierda, en el centro (`(x0+x1+1)/2`, redondeado hacia abajo, e igual para y) o
abajo en el centro de la región. Los campos admiten números de -1024 a 2047.

El orden de la lista es la numeración: la primera región es la región 0. **Subir** y **Bajar** renumeran. Los nombres se hacen
únicos sin distinguir mayúsculas de minúsculas.

La vista previa de **Animación** reproduce la región elegida y las siguientes, tantas como diga **Imágenes**, cada una durante **Fotogramas
c/u** fotogramas de la consola (60 por segundo), con los puntos de anclaje unos sobre otros. Es solo una vista previa; no se guarda nada de ella.

### El archivo .regions

Las regiones se guardan junto a la imagen: `ship.png` tiene `ship.regions`. Es un archivo de texto del proyecto, y puedes editarlo
a mano:

```text
# nombre  minx miny maxx maxy  hotx hoty   (el orden de las líneas numera las regiones, desde 0)
walk_0  0 0 15 15  8 15
walk_1  16 0 31 15  24 15
```

Cada línea es un nombre y seis enteros. `#` empieza un comentario. Una línea que no tenga exactamente siete palabras, o cuyo nombre no
sea un identificador, se salta sin ningún mensaje (`parse()` en `pixels.js`). El mínimo y el máximo están los dos dentro de la región, así que
una baldosa de 16 píxeles es `0 ... 15`. El editor reescribe el archivo entero cuando cambian las regiones, así que tus comentarios se pierden.

### El código fuente generado

Con cada cambio, el IDE escribe además un archivo fuente para tu programa (`regionsChanged()` en `ide/ide.js`). El lenguaje
depende de los archivos del proyecto:

| El proyecto tiene | Archivo que se escribe | Se definen con |
|---|---|---|
| `.cs` | `ship_regions.cs` | `ShipRegions.Define(texture)` |
| `.cpp`, `.cc`, `.cxx` | `ship_regions.hpp` | `define_regions_ship( texture );` |
| `.bas` | `ship_regions.bi` | `define_regions_ship TEXTURE("ship.png")` |
| `.c` (y nada de lo anterior), o ninguna otra cosa | `ship_regions.h` | `define_regions_ship( texture );` |
| `.lua`, `.p8` | `ship_regions.lua` | `define_regions_ship(texture)` |
| solo `.asm` | `ship_regions.inc` | `call _define_regions_ship`, con el número de textura en R0 |

Para las dos regiones anteriores, el archivo de C es:

```c
// made from ship.regions by the IDE: changes made here will be lost
#ifndef SHIP_REGIONS_H
#define SHIP_REGIONS_H

#include "video.h"

#define SHIP_WALK_0 0
#define SHIP_WALK_1 1

#ifdef __V32CC__              // several source files may include this; the stock compiler has one, and no static
static
#endif
void define_regions_ship( int texture )
{
    select_texture( texture );
    select_region( SHIP_WALK_0 );
    define_region( 0,0, 15,15, 8,15 );
    select_region( SHIP_WALK_1 );
    define_region( 16,0, 31,15, 24,15 );
}

#endif
```

y en ensamblador los mismos datos se convierten en instrucciones `out`:

```text
_define_regions_ship:
  out GPU_SelectedTexture, R0
  out GPU_SelectedRegion, SHIP_WALK_0
  out GPU_RegionMinX, 0
  ...
  ret
```

Los nombres son el de la imagen y el de la región en mayúsculas (C# usa en su lugar constantes en `PascalCase`). BASIC cuenta los
sprites de todas las imágenes en una sola secuencia, así que las constantes de cada imagen empiezan en un múltiplo de 256. Son archivos fuente
corrientes: una exportación del proyecto se compila también con las herramientas de línea de órdenes.

## Cómo está hecho

`V32PIXELS.make(parent, callbacks)` construye los botones y campos del editor como HTML dentro de `parent` y devuelve un objeto con
`show`, `flush`, `hide` y unos pocos lectores. No sabe nada de proyectos ni del emulador, y por eso
[`tests/pixels_page.py`](../tests/pixels_page.py) puede probarlo en una página propia.

### Las capas de canvas

Un elemento `<canvas>` es un rectángulo de la página en el que un script puede pintar, de forma muy parecida a como un cliente de X pinta en una ventana. Su
*contexto 2D* (*2D context*) es el objeto que tiene las llamadas de dibujo. Un canvas ni siquiera tiene que estar en la página; entonces es un mapa de bits fuera de pantalla,
como un *pixmap*. El editor usa cuatro:

| Canvas | En la página | Tamaño | Contiene |
|---|---|---|---|
| visible | sí | el escenario, en píxeles del dispositivo | cuadros de fondo, imagen ampliada, rejillas, cajas de las regiones, tiradores |
| `off` | no | la imagen, 1:1 | una copia de los píxeles, para escalar |
| `checker` | no | 16 x 16 | el patrón que hay detrás de los píxeles transparentes |
| vista previa | sí | 160 x 112 | la animación |

`draw()` pinta desde cero cada vez: los cuadros de fondo, después `off` ampliado con `imageSmoothingEnabled = false` (para que
los píxeles sigan siendo bloques cuadrados), y después las rejillas y las superposiciones. Las herramientas nunca lo llaman directamente. Llaman a `redraw()`,
que pide `draw()` con `requestAnimationFrame`, el «llámame justo antes del próximo repintado» del navegador. Muchos cambios
entre dos repintados cuestan un solo repintado, como eventos *expose* agrupados.

`devicePixelRatio` es el número de píxeles físicos por cada píxel de CSS (2 en una pantalla de alta densidad). El canvas visible se dimensiona en
píxeles físicos, para que un píxel ampliado tenga bordes nítidos.

### Los píxeles son bytes en un solo vector

La imagen **no** se guarda en un canvas. Es un `Uint8ClampedArray` de `width * height * 4` bytes, en el orden R, G, B, A,
fila a fila desde arriba. (Un *vector tipado*, *typed array*, es un bloque plano de memoria con un tipo de elemento, lo más parecido que tiene JavaScript a
un vector de C.) Una segunda vista, `S.u32`, es un `Uint32Array` sobre la misma memoria, así que un píxel entero se puede comparar o almacenar como una
palabra; las máquinas que ejecutan navegadores son *little-endian*, así que la palabra es `0xAABBGGRR`, que es además como la consola escribe los
colores.

Todas las herramientas escriben en este vector: `stamp()` para el pincel, `line()` (Bresenham), `shape()`, `fill()` (un relleno por líneas de barrido
con su propia pila, sin recursión). Después, `touch(rectangle)` anota qué ha cambiado, y `refresh()` copia solo ese rectángulo
en `off` con `putImageData`, la llamada que escribe bytes en bruto en un canvas.

### Por qué el editor tiene su propio código PNG

Un navegador ya sabe leer y escribir PNG: dibuja la imagen en un canvas y vuelve a leerla con `getImageData`. Ese camino no
conserva los bytes. Un canvas puede almacenar los colores **premultiplicados** por el alfa (el rojo guardado como `red * alpha / 255`), y al leerlos
divide otra vez. El redondeo pierde información, y con alfa 0 ya no queda nada que dividir. Cuatro píxeles de color 200,100,50 con
alfa 255, 128, 3 y 0, escritos con `putImageData` y leídos de inmediato en Chromium 159:

```text
200 100 50 255   199 100 50 128   170 85 85 3   0 0 0 0
```

Un navegador también puede convertir los colores al decodificar una imagen que lleve un perfil de color o un valor de gamma
(*gestión de color*), para que se vea bien en tu monitor. Para una fotografía eso es correcto; para los datos de un sprite cambia los
números que recibirá la consola. `png2vircon` no hace ninguna de las dos cosas, y el IDE debe producir lo que él produce. Así que los canvas del editor
son solo para mostrar, y los archivos pasan por dos funciones propias del IDE:

- `encode()`, en `pixels.js`, escribe un PNG RGBA de 8 bits: para cada fila prueba los filtros None, Sub y Up y se queda con el
  de menor suma, después comprime con `CompressionStream('deflate')`, el zlib integrado en el navegador, y añade él mismo las
  cabeceras de los bloques (*chunks*) y los CRC.
- `png()`, en [`ide/build.js`](../ide/build.js), lee cualquier PNG: todos los tipos de color, profundidades de 1 a 16, paleta, `tRNS`, los cinco
  filtros y el entrelazado Adam7, descomprimiendo con `DecompressionStream`. El constructor usa la misma función, así que el editor muestra
  lo que entra en el cartucho.

Las dos son `async`. Una función `async` retorna de inmediato con una *promesa*, un identificador de un resultado que llega más tarde; `await`
suspende la función hasta que ha llegado, y entretanto se atienden otros eventos. `encode()` además cede el hilo cada
12 ms (`await new Promise(ok => setTimeout(ok))`, una cesión cooperativa), porque la página tiene un solo hilo para tu script, el
ratón y la pantalla.

El precio de hacerlo así: el decodificador no lee nada más que los píxeles. Los perfiles de color, la gamma y los bloques de texto se ignoran,
y no están en el archivo que escribe el editor. Una imagen que solo miras no se toca; después de la primera edición, el archivo es la codificación
propia del editor.

### Eventos de puntero y zoom

Los *eventos de puntero* (*pointer events*: `pointerdown`, `pointermove`, `pointerup`) son una sola interfaz para ratón, lápiz y dedo. Un *escuchador de eventos* (*event listener*)
es un callback registrado en un elemento, como un manejador de señales en una biblioteca gráfica. En `pointerdown`, `down()` llama a
`setPointerCapture`, para que el canvas siga recibiendo los eventos mientras se mantiene el botón aunque el puntero salga de él (el
equivalente a un *pointer grab* de X), y crea un objeto `drag` con `move(point)` y `up()`. Cada herramienta es un par distinto de
estas dos funciones.

`point()` convierte coordenadas de la ventana en coordenadas de la imagen: `floor((sx - ox) / zoom)`, donde `ox, oy` es la posición en pantalla
de la esquina de la imagen. El zoom con la rueda mantiene donde está el píxel de la imagen que hay bajo el puntero, calculando el nuevo
origen a partir de él. El escuchador de la rueda se registra con `passive: false`, que hace falta para llamar a `preventDefault()` e impedir que la
página se desplace; los incrementos de la rueda se suman hasta llegar a 40, para que un panel táctil no salte por todos los pasos de zoom.

Las herramientas de línea, rectángulo y elipse redibujan mientras arrastras: `show()` restaura el rectángulo del último intento desde una
instantánea tomada al principio, y vuelve a dibujar la figura.

### Deshacer

`begin()` copia la imagen entera en `snap`; `end()` compara y conserva, solo para el rectángulo cambiado, los bytes de antes
y de después. Ese par es una entrada del historial, así que un trazo largo es un solo deshacer. Un cambio de tamaño conserva las dos imágenes enteras, y un
cambio de regiones conserva las dos listas de regiones. El historial guarda como máximo 200 entradas, y descarta las más antiguas a partir de 100 millones
de bytes. Pertenece a la imagen abierta: abrir otra empieza un historial nuevo.

### Avisar al IDE

`later()` (re)inicia un temporizador de 400 ms; cuando vence, `emit()` codifica una copia de los píxeles y llama a `changed(bytes, name)`,
y a `regions(text, name)` para el archivo de regiones. Las llamadas se encadenan en una promesa (`queue`), así que llegan en orden incluso
cuando una codificación tarda más que el siguiente cambio. `flush()` hace lo mismo de inmediato y es lo que el IDE espera antes de
compilar o cambiar de archivo.

## De PNG a VTEX

Al compilar, `texture()`, en `ide/build.js`, decodifica el PNG con `png()` y envuelve los bytes:

| Desplazamiento | Tamaño | Contenido |
|---|---|---|
| 0 | 8 | `V32-VTEX` |
| 8 | 4 | anchura, 32 bits *little-endian* |
| 12 | 4 | altura |
| 16 | 4 x anchura x altura | píxeles R, G, B, A, filas desde arriba |

Una imagen de 2 x 2 con rojo, verde semitransparente, un píxel transparente de color 17,34,51 y azul da estos 32 bytes:

```text
5633322d565445580200000002000000
ff0000ff00ff0080112233000000ffff
```

No se rellena nada hasta 1024 x 1024 ni se premultiplica nada. El empaquetador del mismo archivo (`pack()`) pone los bloques `VTEX`
después del programa, en el orden de la definición de ROM.

### Otros formatos de imagen

El editor edita PNG y archivos `.vtex`, que vuelve a escribir como `.vtex`; el constructor los toma tal como están. El constructor admite además como texturas JPEG, GIF, BMP, WebP, TGA, TIFF, PCX y la familia Netpbm, XPM e ICO.
Para ellos, `texture()` llama a **MEDIAtoVIRCON** compilado a WebAssembly (una forma compilada de C que el navegador puede
ejecutar; [capítulo 6](06-emscripten.es.md)), desde el `media.js` opcional que una página carga cuando un proyecto lo necesita por primera vez. Sin
ese archivo, `drawn()` pide al navegador que decodifique la imagen (`createImageBitmap` con la premultiplicación y la conversión de color
desactivadas), pero los bytes se leen después de un canvas, con las pérdidas mostradas arriba para los píxeles translúcidos. Un JPEG no tiene
transparencia, así que para él eso no importa.

## Añadir una herramienta de dibujo

Como ejemplo desarrollado: una herramienta que sustituye todos los píxeles de un color, en cualquier parte de la imagen, por el color del lápiz. Una herramienta de clic
necesita tres cosas: una entrada en la tabla `TOOLS` (identificador, tecla, nombre, icono), una función que cambie `S.u32` entre
`begin()` y `end()`, y una rama en `down()`. El botón de la barra de herramientas, la tecla, la etiqueta emergente y el estado pulsado salen de la
tabla. La tecla debe estar libre: `B E L R O F I S G` y `X` están ocupadas.

```text
--- a/ide/pixels.js
+++ b/ide/pixels.js
   ['fill', 'F', () => tr('Fill'), ...], ['pick', 'I', () => tr('Pick a colour'), ...],
+  ['swapfill', 'P', () => tr('Replace a colour'), '<path d="M3 5h9l-3-3M13 11H4l3 3"/>'],
   ['select', 'S', () => tr('Select'), ...], ['regions', 'G', () => tr('Regions'), ...]];

     dirty = union(dirty, changedBox); redraw(); end();
   }
 
+  function recolour(x, y, v) {          // todos los píxeles iguales al de x, y, en toda la imagen
+    const { w, u32 } = S, from = u32[y * w + x]; if (from === v) return;
+    begin();
+    for (let i = 0; i < u32.length; i++) if (u32[i] === from) {
+      const px = i % w, py = i / w | 0;
+      u32[i] = v; changedBox = union(changedBox, { x0: px, y0: py, x1: px, y1: py });
+    }
+    dirty = union(dirty, changedBox); redraw(); end();
+  }
+
   // ---- the selection ----

     else if (t === 'fill') { if (...) fill(p.x, p.y, word(colour(right))); }
+    else if (t === 'swapfill') { if (p.x >= 0 && p.y >= 0 && p.x < S.w && p.y < S.h) recolour(p.x, p.y, word(colour(right))); }
     else if (t === 'regions') { if (!right) drag = regionDrag(p); }
```

(Las líneas sin cambios están abreviadas con `...`.) `begin()`, `end()` y `changedBox` dan a la herramienta el deshacer y el guardado sin
más código. El nombre nuevo de `tr()` se muestra en inglés hasta que los demás idiomas lo tengan
([capítulo 18](18-translating.es.md)).

Este parche se probó en Chromium sobre una imagen de 8 x 8 con tres píxeles rojos y uno azul: tecla `P`, un clic en un píxel rojo:

```text
before      red 3 black 0 blue 1
tool swapfill
after click red 0 black 3 blue 1
after undo  red 3 black 0 blue 1
```

Una herramienta que se usa arrastrando devuelve en cambio un objeto `drag` desde su rama; copia la del lápiz. Después de un cambio, ejecuta `make ide`
([capítulo 10](10-the-ide.es.md)) y `python3 tests/pixels_page.py`, y añade tus comprobaciones a ese script.

## Pruébalo

1. Crea `ball.png` con **+**. Pulsa `O`, marca **Relleno** y arrastra un círculo. Pulsa `G` y después **Buscar sprites**: aparece una región
   alrededor del círculo. Pulsa **Centro**: la cruz se mueve a su mitad, y `ball_regions.h` (o el archivo de tu
   lenguaje) contiene los nuevos números.
2. Escribe `#11223300` en el campo hexadecimal y haz clic en un píxel. No cambia nada visible. Mueve el puntero sobre el píxel: la
   línea de estado muestra `#11223300`, y lo sigue mostrando después de pasar a otro archivo y volver.
3. Haz un trazo, pulsa Ctrl+Z y después Ctrl+Y. El trazo entero desaparece y vuelve en un solo paso.
4. Suelta un PNG de 1025 x 16 píxeles sobre el IDE y ábrelo. En lugar de la imagen recibes un mensaje que dice que una textura tiene como máximo
   1024 x 1024 píxeles.
5. Aplica el parche anterior, ejecuta `make ide` y comprueba que la barra de herramientas tiene un botón más y que Ctrl+Z deshace su trabajo.

Anterior: [Dentro del IDE: el editor y los proyectos](12-editor-and-projects.es.md) · Arriba: [Índice](README.es.md) · Siguiente: [Los editores de sonido y los decodificadores](14-sound.es.md)
