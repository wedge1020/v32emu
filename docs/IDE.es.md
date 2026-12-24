[English](IDE.md) | **Español** | [Français](IDE.fr.md)

# El IDE

Un editor, `v32cc`, `v32c++`, `v32cs`, `V32BASIC`, `v32lua` y `v32as`, editores de texturas, música y sonidos, un empaquetador de cartuchos, el emulador y su depurador en una sola página web. Todo se ejecuta en el navegador: sin
programa de servidor y sin nada que instalar.

| archivo | qué es |
|---|---|
| `ide.html`, `ide.js`, `media.js` | para un servidor web, junto a `embed.js`. `media.js` es opcional: ver «Qué se compila» |
| `v32ide.html` | todo en un archivo, que funciona también desde el disco |

```
make ide V32CC=../v32cc V32AS=../v32as V32LUA=../v32lua V32CS=../v32cs V32CXX=../v32cxx V32BASIC=../V32BASIC     # con las opciones de `make web`; v32cc y v32as compilados antes (make en cada uno)
```

Para `media.js`, una vez `tools/ffmpeg-web.sh FFMPEG_SOURCE PREFIX`, y después además `FFMPEG_WEB=PREFIX MEDIACONV=../MEDIAtoVIRCON`.

`v32cc`, `v32c++`, `v32cs`, `V32BASIC`, `v32lua` y `v32as` son el código fuente propio de esos proyectos, compilado a WebAssembly, así que lo que aceptan y producen es lo mismo que en la
línea de órdenes.

## Cómo se trabaja en él

**Ejecutar** (Ctrl+Intro, en un Mac Cmd) compila y arranca el programa; **Compilar** (Ctrl+B) solo compila. Los errores y avisos aparecen subrayados en el
código fuente y listados debajo: un clic va a la línea. Ctrl+F busca, Ctrl+Espacio completa: las funciones de las cabeceras, tus propios nombres y,
en ensamblador, los códigos de operación. Cuando la imagen tiene el teclado, haz clic en el código fuente para recuperarlo.

**Un clic a la izquierda de un número de línea pone un punto de interrupción.** Con puntos de interrupción, Ejecutar arranca bajo el depurador (el de v32sim, debajo de la imagen); sin ellos, el
programa se ejecuta a toda velocidad. Donde el programa se detiene, el editor muestra la línea. F9 detiene y sigue, F10 es `next`, Shift+F10 `step`, Ctrl+F10
`finish`, también en el editor, y la línea del depurador admite todas sus demás órdenes (`print x`, `watch`, `backtrace`...). Los puntos de interrupción se pueden poner
y quitar mientras el programa se ejecuta; se detiene un instante.

**Los proyectos** se guardan en el navegador a medida que escribes. **Exportar** da un `.zip`, **Importar…** (o soltar archivos sobre la página) toma uno, o archivos
sueltos. El almacenamiento de un navegador se pierde al «borrar los datos del sitio», y es otro en cada equipo: exporta lo que importe, o usa una carpeta.

**Abrir carpeta…** (Chrome, Edge) trabaja en cambio sobre una carpeta de tu equipo: los archivos se leen de ella y se guardan en ella, y lo que otro
editor haya cambiado entretanto se lee antes de cada compilación. Se omiten los nombres que empiezan por punto y las carpetas llamadas `obj`, `bin`, `build` y
`node_modules`, así como los cartuchos, los archivos comprimidos y los programas, y los archivos de más de 64 MB. Todo lo demás se lee, sea cual sea la
terminación de su nombre, ya que el programa puede compilarse a partir de ello. El navegador vuelve a preguntar en cada visita.
Firefox y Safari no permiten que una página haga eso. Allí el botón es **Importar carpeta…**: crea un proyecto a partir de una copia de la carpeta, como hace en
todos los navegadores soltar una carpeta sobre la página. Los cambios se quedan en el navegador hasta que pulses **Exportar**.

## Qué se compila

- **C**: todos los archivos `.c` del proyecto, juntos (`v32cc -g -Wall`). Con *Compilar C como el compilador original* (Opciones) es
  `main.c`, o el único archivo `.c`, y lo que incluya, en el dialecto oficial. *Usar la biblioteca de C* es el modo alojado (*hosted*) de `v32cc`.
- **C++**: un proyecto con archivos `.cpp` pasa por `v32c++ -g`, con todos los que ningún otro incluye, juntos, y después por `v32cc` y `v32as`. Las cabeceras `<v32/...>` están ahí, y las tuyas se buscan en las
  carpetas llamadas `inc`, `include` y `src`. v32c++ no une C y C++ en un mismo programa, así que los archivos `.c` junto a los `.cpp` solo cuentan donde se incluyen. Sus
  bibliotecas (`.v32a`) no están disponibles aquí. *Compilar C con v32c* (Opciones) trata del mismo modo el C del Unix antiguo, con la biblioteca de C de v32c++.
- **BASIC**: un proyecto con archivos `.bas` pasa por `V32BASIC -g`, `v32cc` y `v32as`. El programa es `main.bas`, o el único archivo que ningún otro nombra en `'$INCLUDE`.
- **C#**: un proyecto con archivos `.cs` pasa por `v32cs -g`, con todos juntos, y después por `v32cc` y `v32as`. `--exceptions`, `--alloc=gc` y similares
  van en Opciones. No hay `v32opt` en el IDE, así que `-O2` y similares se omiten.
- **Lua**: un proyecto con archivos `.lua` y ninguno de los anteriores pasa por `v32lua -g`. El programa es `main.lua`, o el único archivo que ningún otro
  nombra en `--#include`. `--#texture`, `--#sound`, `--#tilemap` y `--#tone` funcionan como en la línea de órdenes; las demás opciones (`--int`, `--gc arena`...)
  van en Opciones. También se compilan cartuchos de PICO-8 (`.p8`) y de TIC-80 (`.tic`, o Lua).
- **Ensamblador**: un proyecto sin nada de lo anterior se ensambla a partir de `main.asm`, o del único `.asm`.
- **Texturas y sonidos**: líneas `#title`, `#texture` y `#sound` en el código fuente, o un archivo XML `<rom-definition>` en el proyecto, que entonces
  se usa como lo haría `packrom`. Los `.png` y `.wav` se convierten como lo hacen `png2vircon` y `wav2vircon`. El IDE lee por sí mismo WAV
  de todos los tipos habituales (de 8 a 64 bits, coma flotante, A-law, u-law, ADPCM, cualquier frecuencia de muestreo, más de dos canales), AIFF, MP3, Ogg Vorbis y FLAC, así que
  las muestras son las mismas en todos los navegadores. Opus, M4A, Windows Media, AU y VOC, y las imágenes que no son PNG (JPEG,
  GIF, BMP, WebP, TGA, TIFF, PCX...) pasan por **MEDIAtoVIRCON**, en `media.js` (1,4 MB), que la página carga cuando un proyecto lo necesita por primera vez. Sin ese archivo se le pide
  al navegador, y no todos los navegadores los conocen todos.
- **Mapas de Tiled**: cada capa de un archivo `.tmx` se convierte en `obj/LAYER.vmap`, para inclusiones de estilo `embed`.
- Los Makefile y los scripts de compilación no se ejecutan, pero algunas cosas se leen de `Make.bat`, `Make.sh` y `Makefile`: de qué archivo se convierte
  una textura o un sonido de la definición de la ROM (`png2vircon art\ship\all.png -o obj\ship_all.vtex`), y si el C se compila con el `compile` oficial, cuyo dialecto se usa entonces,
  o a través de `v32c`; y las carpetas dadas con `-I`.

Si un archivo `.c` se llama como el programa (`main.c`) y ningún archivo `.cpp` se llama así, el proyecto es un proyecto de C, y sus archivos `.cpp` no se compilan.

El depurador conoce los archivos por su nombre sin carpeta: dos archivos con el mismo nombre en carpetas distintas son para él el mismo.

## Las imágenes y sus regiones

Un clic en un archivo `.png` lo abre en el editor de texturas; **+** con un nombre que termine en `.png` crea uno nuevo. **Ancho** aparta el
emulador para tener más sitio, hasta el siguiente Ejecutar. Las imágenes se guardan exactamente, incluido el color de los píxeles transparentes.

| herramienta | tecla | |
|---|---|---|
| lápiz, goma, línea, rectángulo, elipse | B E L R O | Shift: recta o cuadrado. El botón derecho dibuja con el segundo color |
| relleno, cuentagotas | F, I | Alt+clic toma el color con cualquier herramienta |
| selección | S | arrastra el interior para moverla, con Ctrl para copiar; flechas, Delete, Ctrl+A, C, X, V. Voltear y girar actúan sobre ella, o si no sobre la imagen |
| regiones | G | ver abajo |
| vista | + - rueda, Espacio+arrastrar | X intercambia los colores, Ctrl+Z y Ctrl+Y deshacen y rehacen |

**Las regiones** son lo que la GPU dibuja de una textura. Arrastra sobre la imagen para crear una, arrastra sus bordes y arrastra su cruz, el punto de referencia (*hotspot*).
**Buscar sprites** crea una por cada dibujo separado, **Cortar en baldosas** una por cada baldosa. El orden de la lista da los números, y la imagen pequeña
reproduce una animación desde la región seleccionada en adelante.

Se guardan en `NAME.regions`, un archivo de texto con una región por línea. A partir de él se genera `NAME_regions.h` (`.hpp` en un proyecto de C++, `.cs` en uno de C#, `.bi` en uno de BASIC, `.lua` en uno de Lua, `.inc` en uno de ensamblador),
que se escribe de nuevo con cada cambio:

```c
#include "ship_regions.h"

define_regions_ship( TEX_SHIP );        // una vez, al principio
select_region( SHIP_WALK_1 );           // los nombres del editor
```

Son archivos corrientes del proyecto, así que la línea de órdenes lo compila igual.

## Música y efectos: archivos `.tone`

Un clic en un archivo `.tone` abre el editor de música; **+** con un nombre que termine en `.tone` crea una pequeña canción para empezar. Son archivos de V32SYNTH, para `#tone`, `--#tone`
y `%tone`, y lo que se oye es lo que produce `v32tone render`; en la consola las mismas notas difieren de ello en unos pocos pasos de 65.536 como máximo.

- Las canciones, los efectos y los instrumentos aparecen listados a la izquierda. Un instrumento tiene su onda, envolvente, vibrato, deslizamiento y arpegio, y un teclado para probarlo (también Z S X D C... y Q 2 W 3 E...).
- Una canción es un **piano roll** o el texto **MML** de sus canales. En el piano roll, haz clic para añadir una nota, arrástrala para moverla, arrastra su extremo para fijar su duración. Un canal con repeticiones u
  otras cosas que no caben en un piano roll se escribe primero desarrollado, tras preguntar.
- Solo se escriben las líneas que cambian; los comentarios y el espaciado se conservan. **Texto** abre el archivo como texto; un clic en la lista recupera el editor.
- **Importar MIDI** crea canciones a partir de un archivo `.mid`, **Guardar WAV** convierte una en sonido.

## Sonidos grabados

Los `.wav` y otros archivos de sonido se abren en el editor de sonido: selecciona arrastrando y después recorta, corta y pega, aplica fundidos, cambia el volumen o la velocidad, invierte, convierte a mono. **Grabar** toma el micrófono
(las páginas de un servidor necesitan https). **Bucle aquí** da el código de los puntos de bucle en la selección. Un `.wav` editado se guarda como estéreo de 16 bits a 44100 Hz; un `.mp3` u otro
formato editado se queda como está, y el resultado es un `.wav` nuevo.

## Una página para una tarea

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Lab 3</title>
<body style="margin:0">
<div data-v32ide data-project="lab3" data-files="main.c,ball.png,bounce.wav"></div>
<script src="/v32emu/ide.js"></script>
```

Los archivos se buscan junto a esa página y se copian en el navegador del visitante la primera vez; a partir de entonces se abre la copia
propia del visitante. Borrar el proyecto (Opciones) y recargar la página empieza de nuevo. La carpeta de la página tiene su propia lista de proyectos.

| atributo | |
|---|---|
| `data-project="NAME"`, `data-files="LIST"` | el proyecto con el que empezar |
| `data-stock` | ese proyecto se compila en el dialecto del compilador oficial |
| `data-storage="NAME"` | las páginas con el mismo nombre comparten sus proyectos, en lugar de las que están en la misma carpeta |
| `data-features="LIST"` | los controles del emulador, como en [WEB.es.md](WEB.es.md) (por defecto `-open,-reload`) |
| `data-bios="FILE"`, `data-fixed-rng[="N"]`, `data-lang="LL"` | como en WEB.es.md |

`ide.js` encuentra `embed.js` en su propia carpeta. Los proyectos pertenecen a la dirección web en la que está la *página*. En un servidor, las páginas de personas distintas
comparten esa dirección, así que un script de una página podría leer los proyectos creados en otra, como ocurre con todo tipo de almacenamiento del navegador.

## Por dentro

`ide/build.js` crea un cartucho a partir de un conjunto de archivos y no sabe de ninguna página (`tests/ide.js` lo ejecuta en Node); `ide/worker.js` lo ejecuta fuera del hilo de la página;
`ide/pixels.js`, `ide/tone.js` e `ide/wave.js` son los editores de texturas, música y sonido, sin dependencias; `ide/audio.js` e
`ide/audio/` decodifican sonidos y ejecutan V32SYNTH en WebAssembly; `ide/editor.mjs` es CodeMirror 6, empaquetado por `tools/editor.sh` en el `editor.js` incluido en el repositorio; `ide/ide.js` es la página. Maneja el emulador a través de
`window.v32emu` (el final de `web/page.js`), que otras páginas pueden usar igualmente.
