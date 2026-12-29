[English](IDE.md) | **Español** | [Français](IDE.fr.md)

# El IDE

Un editor, `v32cc`, `v32c++`, `v32csharp`, `V32BASIC`, `v32lua`, `v32as` y `v32opt`, editores de texturas, mapas de baldosas, música y sonidos, un empaquetador de cartuchos, el emulador y su depurador en una sola página web. Todo se ejecuta en el navegador: sin
programa de servidor y sin nada que instalar.

| archivo | qué es |
|---|---|
| `ide.html`, `ide.js`, `media.js` | para un servidor web, junto a `embed.js`. `media.js` es opcional: ver «Qué se compila» |
| `v32ide.html` | todo en un archivo, que funciona también desde el disco |

```
make ide V32CC=../v32cc V32AS=../v32as V32LUA=../v32lua V32CSHARP=../v32csharp V32CXX=../v32cxx V32BASIC=../V32BASIC V32OPT=../v32opt     # con las opciones de `make web`; v32cc y v32as compilados antes (make en cada uno)
```

Un IDE más pequeño, o varios: ver «Qué va en ide.js». Una página puede ofrecer aún menos cosas: ver «Lo que puede decidir una página».

Para `media.js`, una vez `tools/ffmpeg-web.sh FFMPEG_SOURCE PREFIX`, y después además `FFMPEG_WEB=PREFIX MEDIACONV=../MEDIAtoVIRCON`.

`v32cc`, `v32c++`, `v32csharp`, `V32BASIC`, `v32lua`, `v32as` y `v32opt` son el código fuente propio de esos proyectos, compilado a WebAssembly, así que lo que aceptan y producen es lo mismo que en la
línea de órdenes.

## Qué va en ide.js

`make ide` dice al final cuánto pesa cada parte. Con todo, en KB (las herramientas ya van comprimidas en el archivo):

| parte | KB | se deja fuera con |
|---|---|---|
| C: v32cc, su biblioteca y sus cabeceras | 690 | `LANGS`, si no incluye ninguno de C, C++, C# y BASIC |
| Lua | 620 | `LANGS` |
| el editor de texto, CodeMirror | 550 | |
| C++ | 450 | `LANGS` |
| C# | 260 | `LANGS` |
| ensamblador, que todos los lenguajes necesitan | 240 | |
| BASIC | 220 | `LANGS` |
| v32opt | 210 | `V32OPT=` |
| cartuchos comprimidos: v32pack, libvorbis | 350 | `PACK=`; `VORBIS=` quita solo libvorbis |
| la propia página, el compilador de proyectos | 180 | |
| sonido: decodificadores y V32SYNTH | 180 | |
| las teclas de vi | 120 | `WITHOUT=vi` |
| español, francés | 70 cada uno | `WITHOUT="es fr"` |
| los editores de música, texturas, sonido y mapas de baldosas | 85, 60, 45, 40 | `WITHOUT="tone pixels wave tiles"`, o algunos de ellos |
| el lector de tutoriales | 30 | `WITHOUT=reader` |
| el visor de lo que hace una compilación | 35 | `WITHOUT=bytes` |

Son 4,6 MB, o 2,7 MB tal como los envía un servidor web con gzip. `LANGS="c asm" WITHOUT="tone wave" V32OPT= PACK=` da 2,4 MB (1,2 con gzip), y solo ensamblador sin nada más, 1,1 MB (0,5). `embed.js`, el emulador, son
otros 2,7 MB.

Las elecciones pueden estar en un archivo, uno para cada IDE que se reparte, con una carpeta propia. `conf/example.mk` las explica:

```
make ide CONF=conf/cs1320.mk          # LANGS = c cpp / WITHOUT = tone wave / IDEOUT = build/cs1320
```

Lo que se deja fuera aquí no está en el archivo. Lo que una página oculta (más abajo) sigue en él, así que un solo `ide.js` sirve a páginas distintas.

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

**Proyectos…** los muestra todos, para hacer limpieza: márcalos, o deja que **Ejemplos** marque los que vienen de los tutoriales y **Ejemplos sin cambios** solo los que siguen como vinieron, y después **Borrar**. Un proyecto que es una carpeta de tu disco solo sale de la lista; la carpeta se queda.

**Los archivos** se crean con **+**, que muestra los tipos: una fuente en cada lenguaje de la página, una cabecera de C, una imagen, un mapa de baldosas, música, una grabación, un texto, y **Otro**, donde decide el nombre. Un nombre escrito con su terminación elige el tipo por sí mismo. Lo que acaba en **…**
toma un archivo de tu equipo: una imagen, un sonido, o un archivo MIDI, que se convierte en un archivo `.tone`. Un nombre con carpeta (`gfx/ship.png`) lo pone en ella; las carpetas aparecen
y desaparecen con los archivos que contienen. **Renombrar** mueve un archivo del mismo modo.

La lista está en grupos: **Programa** (fuentes, cabeceras), **Gráficos** (imágenes, regiones, mapas de baldosas), **Sonido**, **Datos** (todo lo demás) y **Archivos del proyecto** (archivos de construcción, una definición de ROM, textos). Se guía por el tipo de archivo, no por las carpetas, y no mueve nada. Los tres primeros están siempre, cada uno con su propio **+**, solo para sus tipos; un clic en el nombre pliega el grupo.

Un archivo `.mid` que se suelta sobre la página o se elige con **Importar** se convierte en música: en un archivo `.tone` propio o, si lo pides, como una canción más de uno que ya está.

Un archivo `.vtex` o `.vsnd`, la forma propia de la consola para una textura y un sonido, se carga como cualquier otro: con **+**, con **Importar** o soltándolo. `#texture SHIP "ship.vtex"` y `#sound HIT "hit.vsnd"` lo ponen en el cartucho byte por byte. Un clic lo abre en el editor de texturas o en el de sonidos, que lo guardan como lo que es.

**Abrir carpeta…** (Chrome, Edge) trabaja en cambio sobre una carpeta de tu equipo: los archivos se leen de ella y se guardan en ella, y lo que otro
editor haya cambiado entretanto se lee antes de cada compilación. Se omiten los nombres que empiezan por punto y las carpetas llamadas `obj`, `bin`, `build` y
`node_modules`, así como los cartuchos, los archivos comprimidos y los programas, y los archivos de más de 64 MB. Todo lo demás se lee, sea cual sea la
terminación de su nombre, ya que el programa puede compilarse a partir de ello. El navegador vuelve a preguntar en cada visita.
Firefox y Safari no permiten que una página haga eso. Allí el botón es **Importar carpeta…**: crea un proyecto a partir de una copia de la carpeta, como hace en
todos los navegadores soltar una carpeta sobre la página. Los cambios se quedan en el navegador hasta que pulses **Exportar**.

**Teclas de vi**: Opciones, *teclas de vi en el editor*. Es una elección de la persona, para todos los proyectos de este navegador. Los modos, los movimientos, los registros, el modo visual, `/`, `:s` y las macros son los de [codemirror-vim](https://github.com/replit/codemirror-vim). Del
IDE son `:w` (guardar), `:make` (compilar), `:run`, `:e FILE`, `:cn` y `:cp` (mensaje siguiente y anterior), y `K`, que busca la palabra en los tutoriales. Donde Ctrl es la tecla de órdenes, Ctrl con una letra es de vi: Ctrl+B es retroceder una página, y
`:make` compila. Ctrl+Intro sigue ejecutando. Los navegadores se quedan con Ctrl+W, Ctrl+N y Ctrl+T. Los demás editores, el de imágenes y el resto, son como siempre.

**En un servidor web**, los proyectos pueden guardarse en la carpeta de cada estudiante allí en lugar de en el navegador: `data-server`, con el programa `v32store`. Véase [STORE.es.md](STORE.es.md).

## En tu propio equipo: `v32emu --ide`

```
v32emu --ide [CARPETA...]
```

El programa de escritorio sirve el IDE por sí mismo y lo abre en tu navegador. Nada viene de la red, y se diferencia de la página web en esto:

- **Cada proyecto es una carpeta de tu disco**, en todos los navegadores, también Firefox y Safari. Las carpetas nombradas en la línea de órdenes son las primeras de la lista; sin ninguna, se abre el último proyecto usado. **Abrir carpeta**
  muestra el diálogo del propio sistema. **Nuevo**, **Importar** y los ejemplos de los tutoriales crean carpetas en `~/.local/v32emu/projects/`, o donde diga `ide.projects=` en `~/.local/v32emu/settings`.
- **Otros programas pueden trabajar con los mismos archivos.** Lo que cambian git, `make` u otro editor está en el IDE en un segundo. Si un archivo ha cambiado en los dos sitios, el IDE pregunta cuál conservar.
- **Ejecutar en ventana** (Ctrl+Mayús+Intro) arranca el cartucho en la ventana de v32emu, con tus mandos, tarjetas de memoria, menú y depurador. La vez siguiente va a la misma ventana. Los puntos de interrupción del editor valen también
  allí: el depurador está entonces activo desde el principio, y tiene las fuentes. Van con cada arranque; para cambiar uno mientras el programa corre, escribe `break` o `unbreak` en la ventana. Sin ninguno, F9 abre el depurador.

Los puntos de interrupción y las opciones se guardan en `~/.local/v32emu/ide/`, no en el proyecto. De una carpeta se deja fuera lo mismo que en una página web (arriba), y también los enlaces que llevan fuera de ella. Un proyecto tiene como máximo 5000 archivos y 512 MB.

Arrancado en un terminal, v32emu sigue hasta Ctrl+C; si no (desde el menú, por ejemplo: **El IDE, en el navegador**), termina un minuto después de cerrarse su última página y su ventana. Cerrar solo la ventana deja el IDE como está.
`--no-browser` solo muestra la dirección, para otro navegador. `--ide-port=N` elige el puerto; el habitual es 23232, o uno de los diez siguientes. Los archivos del IDE salen de `make web ide` y forman parte de los paquetes publicados.

Quién puede usarlo: solo los programas de tu equipo llegan al puerto, y las carpetas solo se abren con la clave de la dirección, que es otra cada vez que arranca v32emu. La dirección que v32emu da al navegador vale
una vez; la que muestra vale mientras v32emu esté en marcha, así que no es para compartirla. La página llega a las carpetas de su lista y a nada más, y no puede añadir una por sí misma. Para una clase en un servidor, usa las páginas web, no esto.

## Leer junto al programa

**Tutoriales** abre un panel con los tutoriales de [v32ref](https://github.com/wedge1020/v32ref), en el idioma de la página. Son los mismos archivos Markdown que muestra GitHub.

- **Un ejemplo se abre como proyecto**: haz clic en un enlace a uno en el texto, o en su botón bajo el título de la página. El proyecto recibe los archivos que el programa necesita, y nada más. Al abrirlo de nuevo, pregunta si quieres seguir con tu copia.
- Los listados tienen **Copiar**, e **Insertar**, que lo pone en tu programa donde está el cursor.
- **F1** en el editor explica la palabra del cursor: las instrucciones y los puertos de E/S en la referencia de ensamblador, y las funciones de las bibliotecas de Lua.
- El panel recuerda la página y el lugar. Los diagramas se muestran como texto, con un enlace a GitHub, que los dibuja.

De dónde salen: `make ide V32REF=../v32ref` pone una copia en `library/` junto a `ide.html`, unos 12 MB, de los que una página carga solo lo que se abre. Sin eso, y en `v32ide.html` abierto desde un disco, el panel ofrece cargarlos desde GitHub, o desde un
`.zip` que genera `make library-zip` en v32ref y que se queda en el navegador.

`#read=v32cc/07-graphics.md` después de la dirección de la página abre un capítulo, y `#open=v32cc/examples/hello/hello.c` un ejemplo, para que otras páginas puedan enlazarlos.

**Tus propias páginas** funcionan igual: `data-library="FOLDER/"` nombra una carpeta con archivos Markdown y un `library.json`. Este basta para un curso:

```json
{ "format": 1, "name": "CS 1320", "languages": ["en"],
  "shelves": [{ "dir": "", "kind": "", "title": { "en": "Labs" }, "pages": [{ "file": "lab1.md", "title": { "en": "Lab 1" } }] }],
  "projects": { "lab1/main.c": { "name": "lab1", "root": "lab1", "main": "main.c", "files": ["main.c", "ball.png"] } } }
```

Un enlace a `lab1/main.c` en `lab1.md` abre entonces ese proyecto. `tools/library.py` de v32ref describe el formato completo. La carpeta puede estar en otro servidor, si este lo permite (CORS; GitHub Pages lo hace). El HTML de las páginas se muestra como texto, salvo unas pocas etiquetas sencillas.

## Qué se compila

- **C**: todos los archivos `.c` del proyecto, juntos (`v32cc -g -Wall`). Con *Compilar C como el compilador original* (Opciones) es
  `main.c`, o el único archivo `.c`, y lo que incluya, en el dialecto oficial. *Usar la biblioteca de C* es el modo alojado (*hosted*) de `v32cc`.
- **C++**: un proyecto con archivos `.cpp` pasa por `v32c++ -g`, con todos los que ningún otro incluye, juntos, y después por `v32cc` y `v32as`. Las cabeceras `<v32/...>` están ahí, y las tuyas se buscan en las
  carpetas llamadas `inc`, `include` y `src`. Los archivos `.c` junto a los `.cpp` los compila `v32cc` y se unen a
  ellos, en la medida en que el programa los usa; una cabecera no necesita nada especial para ello. Uno que no se compila detiene la compilación y muestra sus errores, aunque nada lo llame. Un archivo `.c` con su propio `main()` se queda fuera. *Compilar C con v32c* (Opciones) trata del mismo modo el C del Unix antiguo, con la biblioteca de C de v32c++.
- **Objetos y bibliotecas**: los archivos `.v32o` y las bibliotecas `.v32a` del proyecto se enlazan con C y con C++. Los de `v32cc` (`v32cc -c`, `v32cc --archive`) sirven para ambos; para un programa de C++, compílalos con `--target-compat=v32cxx`. Una biblioteca de
  `v32c++` o `v32c` (`--mklib`) es una lista de archivos fuente, que deben estar en el proyecto donde ella dice. De una biblioteca solo entra lo que el programa necesita. Un objeto junto a su fuente (`calc.v32o`, `calc.c`) no se usa: la fuente se compila de nuevo. El
  dialecto original no tiene ni unos ni otras.
- **BASIC**: un proyecto con archivos `.bas` pasa por `V32BASIC -g`, `v32cc` y `v32as`. El programa es `main.bas`, o el único archivo que ningún otro nombra en `'$INCLUDE`.
- **C#**: un proyecto con archivos `.cs` pasa por `v32csharp -g`, con todos juntos, y después por `v32cc` y `v32as`. `--exceptions`, `--alloc=gc` y similares
  van en Opciones.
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
- **Optimización**: *Optimizar con v32opt*, en Opciones, pone `v32opt` entre el compilador y `v32as`, con el nivel elegido allí; los compiladores escriben entonces sus indicaciones para él (`--emit-hints`). `-O2` y
  similares escritos entre las opciones de un compilador significan lo mismo. Los puntos de interrupción, la ejecución paso a paso y las variables funcionan también en el programa optimizado, en la medida en que las líneas aún existan. Los scripts de compilación de la línea de órdenes producen los dos
  cartuchos, `NAME.v32` y `NAMEOpt.v32`; el IDE produce el que hayas elegido.
  Un proyecto en ensamblador también se optimiza si eliges un nivel: `v32as` lo ensambla tal como está escrito, para sus mensajes, y después expande sus macros (`v32as -E --keep-locals`) para `v32opt`. No esperes mucho con código escrito a mano. Solo las rutinas
  llamadas `__function_NOMBRE` se eliminan o se ponen en el lugar de sus llamadas, y un programa que mide sus propios ciclos, calcula direcciones de código o se modifica a sí mismo puede comportarse de otro modo.
- **Mapas de baldosas**: `#tilemap` y sus equivalentes nombran una capa de un archivo `.tmx` (ver más abajo). Para las líneas `embedded` y `datafile`, cada capa está también tal como la escribe `tiled2vircon`: `obj/LAYER.vmap`, la
  carpeta que un archivo de compilación del proyecto le dé a `tiled2vircon`, y `obj/MAP/LAYER.vmap`, que mantiene separado lo que varios mapas llaman igual.
- **El mismo nombre en varias carpetas** (`a/ball.png`, `b/ball.png`): el código fuente que nombra los archivos (`#texture A "a/ball.png"`) obtiene siempre los correctos. Una `<rom-definition>` que solo dice `obj/ball.vtex` vale para los dos. Entonces
  deciden las líneas de conversión del `Make.bat`, `Make.sh` o `Makefile` del proyecto (se leen, no se ejecutan), y sin ninguna el IDE toma el primero y avisa, nombrando los demás.
- Los Makefile y los scripts de compilación no se ejecutan, pero algunas cosas se leen de `Make.bat`, `Make.sh` y `Makefile`: de qué archivo se convierte
  una textura o un sonido de la definición de la ROM (`png2vircon art\ship\all.png -o obj\ship_all.vtex`), y si el C se compila con el `compile` oficial, cuyo dialecto se usa entonces,
  o a través de `v32c`; y las carpetas dadas con `-I`.

Si un archivo `.c` se llama como el programa (`main.c`) y ningún archivo `.cpp` se llama así, el proyecto es un proyecto de C, y sus archivos `.cpp` no se compilan.

El depurador conoce los archivos por su nombre sin carpeta: dos archivos con el mismo nombre en carpetas distintas son para él el mismo.

## Una tarjeta de memoria en el proyecto
Sin ella, el navegador guarda una tarjeta para cada proyecto, y el programa encuentra lo que escribió la última vez. Un archivo `.memc` en el proyecto lo cambia: **cada vez que se
ejecuta, empieza con una copia de él**, siempre la misma. Sirve para un programa que necesita datos guardados para probarlo, o para una tarea que los trae.

- **Tarjeta al proyecto**, bajo la imagen, pone en el proyecto la tarjeta tal como la ha dejado el programa. Si ya hay una, pregunta antes.
- **+**, Tarjeta de memoria hace una vacía; Importar toma una de un archivo, también de v32sim. De varias cuenta la que se llama como el cartucho; si no, la primera por nombre.
- Lo que escribe el programa se queda en el emulador. El archivo solo cambia con Tarjeta al proyecto, y la tarjeta que guarda el navegador no se toca.
- **Ejecutar en ventana** también lleva una copia. Tarjeta al proyecto solo funciona con el emulador de la página.
- `data-readonly="*.memc"` impide que los visitantes de una página la reemplacen.

## Lo que hace una compilación: el ensamblador, el binario, el cartucho

Opciones, *Mostrar lo que hace una compilación*, añade un grupo **Productos** debajo de los archivos. Está desactivado hasta que alguien lo activa: es una elección de la persona, para todos los proyectos de este navegador. Después de compilar, el grupo tiene el cartucho (`game.v32`), el binario (`obj/game.vbin`), el
ensamblador que escribió el compilador (también el C que escriben `v32c++`, `v32csharp` y `V32BASIC`, y el ensamblador antes de v32opt), las imágenes y los sonidos convertidos (`.vtex`, `.vsnd`), las capas de los mapas de baldosas (`.vmap`), la definición de ROM y los archivos de depuración. Se pueden leer y guardar
(**Guardar una copia**), no cambiar. No son archivos del proyecto: no se exportan, no se escriben en una carpeta, y la compilación siguiente los reemplaza. Si una compilación falla a medias, lo hecho hasta entonces está ahí, y un error en el ensamblador generado lo abre en su línea.

El texto se abre en el editor. `.v32`, `.vbin`, `.vtex`, `.vsnd` y `.vmap` se abren en un visor que los muestra palabra a palabra, a la manera de `v32ls` y `v32cat`:

- **Las secciones**, arriba, cada una con su lugar y su tamaño; un clic lleva a ella. Las cabeceras se muestran campo a campo.
- **Posiciones**: *en el archivo*, desde su primera palabra; *en la sección*, desde la primera palabra de su propia cabecera (`V32-VBIN` es 0); *en la memoria de la consola*: el programa en `0x20000000` (un BIOS en `0x10000000`), una tarjeta de memoria en `0x30000000`. Las cabeceras no están en ninguna memoria y llevan una raya. Las texturas y
  los sonidos no tienen dirección en el bus de la CPU, así que se nombran por número: `T0+000010` es el píxel diecisiete de la textura 0, `S2+000000` la primera muestra del sonido 2. Las posiciones cuentan palabras, como la consola; la línea de abajo dice también qué byte del archivo es.
- **Mostrar**: *palabras*, como las lee la CPU, o *bytes* en el orden del archivo.
- **Colores**: las instrucciones en azul, sus valores inmediatos en naranja, los datos en blanco, las cabeceras en violeta, y los canales de píxeles y sonidos en sus propios colores.
- **Instrucciones**: una por línea, con los nombres de funciones y variables y la línea del código fuente. Un archivo no dice qué palabras son instrucciones. El visor sigue el programa desde su comienzo y desde las funciones que enumera `v32as -g`; lo que no alcanza se muestra como datos.
- **Un clic en una palabra** dice abajo dónde está en cada forma de contar y qué es: número, float, carácter, los campos de una instrucción en binario, el lugar y el color de un píxel, el tiempo de una muestra. El botón con un archivo y una línea lleva al código fuente. Mayús+clic, o Mayús con las flechas, marca más.
- **Ir a**: una posición como las que se muestran ahora, en hexadecimal; un intervalo (`20-2F`), que queda marcado; o un nombre (`main`).

Con la opción activada, un `.v32` o `.vbin` que se puso en el proyecto con **Importar**, y cualquier otro archivo que no es texto ni tiene editor, también se abre en el visor.

## Los paneles

Arrastra los bordes para dar más o menos sitio a un panel: entre los archivos, el editor, la salida y el emulador, y en los editores de texturas, mapas
de baldosas y música entre el trabajo y sus herramientas (a su lado, o debajo cuando el editor es estrecho). Un doble clic devuelve el tamaño
habitual. Con el teclado: Tab hasta un borde, luego las flechas (con Mayús, pasos mayores), e Intro para el tamaño habitual. El navegador recuerda los
tamaños, para todos los proyectos. En una ventana de menos de 1000 píxeles de ancho los paneles van uno debajo de otro, y solo quedan los bordes de
dentro de los editores.

## Las imágenes y sus regiones

Un clic en un archivo `.png` lo abre en el editor de texturas; **+** con un nombre que termine en `.png` crea uno nuevo. **Ancho** aparta el
emulador para tener más sitio, hasta el siguiente Ejecutar. Los bordes entre los paneles se pueden [mover](#los-paneles). Las imágenes se guardan exactamente, incluido el color de los píxeles transparentes.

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

## Cartuchos comprimidos

Las Opciones tienen al final una parte **Avanzado**: el cartucho se puede comprimir con el `v32pack` de v32sim (su `docs/PACKED-ROM.md`). Entonces aparece **Bajar .v32z** junto a **Bajar .v32**. La compilación produce el cartucho ordinario, como antes.

| elección | |
|---|---|
| sin pérdida | la consola ve el mismo cartucho, byte a byte |
| con pérdida, QOA | los sonidos largos ocupan alrededor de una quinta parte. Un sonido que quedaría con menos decibelios de los que permites (20) se deja sin pérdida |
| con pérdida, Ogg Vorbis | los sonidos largos ocupan alrededor de una décima parte. La calidad va de -1 a 10 (4). Solo en un IDE hecho con libvorbis, como hace `make ide` salvo con `VORBIS=` |

Las dos formas con pérdida no tocan los sonidos de menos de 5 segundos; ese número también se puede cambiar. **Ejecutar también usa el comprimido** sirve para oír lo que queda. v32emu y v32sim reproducen un cartucho así; otros emuladores necesitan el `.v32`. Una página hecha para un `.v32z` ([WEB.es.md](WEB.es.md)) muestra un pequeño signo más en el logotipo V32 de su pantalla de inicio.

## ¿Qué versión es esta?

La versión del IDE está debajo de los archivos. Un clic muestra las de las herramientas que contiene y permite copiar la lista, para informar de algo que ha salido mal. También avisa si el `embed.js` que acompaña a `ide.js` es de otra versión.

## Mapas de baldosas: archivos `.tmx`

Un archivo `.tmx` es un mapa de [Tiled](https://www.mapeditor.org), y se abre en un editor propio; **+** con un nombre que termine en `.tmx` crea uno de 40 x 23 baldosas. Elige la imagen que contiene
las baldosas, unas al lado de otras, y su tamaño; haz clic en una baldosa, o arrastra sobre varias, y pinta.

| | | |
|---|---|---|
| pincel, goma, rellenar, rectángulo | B E F R | con la baldosa o el bloque de baldosas elegido |
| seleccionar | S | Supr la vacía; Ctrl+C, Ctrl+X y Ctrl+V hacen de ella un pincel |
| tomar | I, o el botón derecho | toma una baldosa del mapa, o varias arrastrando |
| vista | + - rueda, H, Espacio+arrastrar | **Números** muestra lo que lee el programa |

Las capas se listan como están apiladas, la de arriba primero; las que quedan por encima de la que se está pintando se ven atenuadas. **Tamaño…** cambia el tamaño del mapa, y Ctrl+Z también deshace eso. Al pie del panel está la línea que lleva la
capa al programa, en el lenguaje del proyecto:

| | | una baldosa |
|---|---|---|
| C, C++ | `#tilemap LEVEL "level.tmx" "Walls"` | `LEVEL[y][x]` |
| C#  | `#tilemap level "level.tmx" "Walls"` | `level[y, x]` |
| BASIC | `TILEMAP level, "level.tmx", "Walls"` | `level(y, x)` |
| Lua | `--#tilemap LEVEL "level.tmx" "Walls"` | `tilemap.get(LEVEL, x, y)` |
| ensamblador | `%tilemap _level "level.tmx" "Walls"` | la etiqueta `_level`, fila a fila |

(En ensamblador los nombres empiezan por `_`, como todas las etiquetas, y la línea va antes del código que usa sus constantes, detrás de un salto que la esquiva.)

Sin el nombre de una capa, es la primera capa del mapa. Con ella vienen `LEVEL_WIDTH`, `LEVEL_HEIGHT` (en baldosas), `LEVEL_TILE_WIDTH` y `LEVEL_TILE_HEIGHT` (en píxeles). Las herramientas leen el `.tmx` por sí mismas, también en
la línea de órdenes. En el dialecto del compilador original, la línea es un array `embedded` del `.vmap`, que en la línea de órdenes produce `tiled2vircon`.

Los números son los de `tiled2vircon`: las baldosas se cuentan desde 0, y un hueco vacío es también 0. Así que deja vacía la primera baldosa de la imagen. Las baldosas volteadas en Tiled se muestran volteadas, pero el programa solo recibe su número.
Todo lo demás que Tiled guarda en el archivo (objetos, propiedades, grupos, más conjuntos de baldosas) se queda como está. Las capas pueden estar guardadas como CSV, XML o Base64, sin comprimir, con zlib o con gzip; lo que se cambia aquí se escribe como CSV. Los mapas infinitos y
Zstandard no se leen.

### Mapas ya convertidos: `.vmap`

Un `.vmap` es lo que `tiled2vircon` hace de una capa: los números de las baldosas y nada más. Se abre en el mismo editor. Como no dice qué ancho tiene, el ancho sale de la línea del programa que lo nombra; si no la hay, del `.tmx` que tenga
una capa con ese nombre; y si no, se estima. El panel tiene una lista para elegir otro. La imagen solo sirve para verlo: cuál se eligió se guarda con el proyecto en este navegador, no en el archivo. Un `.vmap` no tiene capas, y al pintar se
escriben de nuevo los números. Si tiene números que no son baldosas, como -1, se abre en el visor.

Su línea lleva el tamaño, primero el ancho: `#tilemap GROUND "ground.vmap" 40 23`, en BASIC `TILEMAP ground, "ground.vmap", 40, 23`, y de forma parecida en los demás. El alto se puede omitir, pero si está se comprueba, y así se nota un ancho
equivocado. Con ella vienen `GROUND_WIDTH` y `GROUND_HEIGHT`; el tamaño de una baldosa, no. Si el mapa cambia de tamaño en el editor, cambia también la línea. Las capas de los `.tmx` del propio proyecto también se pueden nombrar así
(`"obj/ground.vmap"`), pero es más sencillo nombrar el `.tmx`.

## Música y efectos: archivos `.tone`

Un clic en un archivo `.tone` abre el editor de música; **+** con un nombre que termine en `.tone` crea una pequeña canción para empezar. Son archivos de V32SYNTH, para `#tone`, `--#tone`
y `%tone`, y lo que se oye es lo que produce `v32tone render`; en la consola las mismas notas difieren de ello en unos pocos pasos de 65.536 como máximo.

- Las canciones, los efectos y los instrumentos aparecen listados a la izquierda. Un instrumento tiene su onda, envolvente, vibrato, deslizamiento y arpegio, y un teclado para probarlo (también Z S X D C... y Q 2 W 3 E...).
- Una canción es un **piano roll** o el texto **MML** de sus canales. En el piano roll, haz clic para añadir una nota, arrástrala para moverla, arrastra su extremo para fijar su duración. Un canal con repeticiones u
  otras cosas que no caben en un piano roll se escribe primero desarrollado, tras preguntar.
- Solo se escriben las líneas que cambian; los comentarios y el espaciado se conservan. **Texto** abre el archivo como texto; un clic en la lista recupera el editor.
- **Importar MIDI** crea una canción a partir de un archivo `.mid`, **Guardar WAV** convierte una en sonido. Una canción toca 8 notas a la vez; el editor avisa cuando un archivo MIDI tiene más, y los comentarios del archivo dicen qué falta de cada canal.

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
| `data-library="FOLDER/"`, `data-read="PAGE"` | dónde están los tutoriales, y la página de ellos que está abierta para un visitante nuevo: ver «Leer junto al programa» |
| `data-open="PROGRAM"` | el ejemplo de los tutoriales con el que empieza un visitante nuevo, `v32cc/examples/hello/hello.c`, en lugar de una plantilla |
| `data-languages`, `data-options` y otros | ver el apartado siguiente |
| `data-bios="FILE"`, `data-fixed-rng[="N"]`, `data-lang="LL"` | como en WEB.es.md |

`ide.js` encuentra `embed.js` en su propia carpeta. Los proyectos pertenecen a la dirección web en la que está la *página*. En un servidor, las páginas de personas distintas
comparten esa dirección, así que un script de una página podría leer los proyectos creados en otra, como ocurre con todo tipo de almacenamiento del navegador.

## Lo que puede decidir una página

De entrada todo está abierto. Estos atributos del mismo `<div>` quitan cosas, las fijan o añaden otras:

| atributo | |
|---|---|
| `data-languages="c,asm"` | los lenguajes de esta página, entre `c`, `cpp`, `cs`, `bas`, `lua`, `asm`. El primero es aquel con el que empieza un visitante nuevo. No se pueden crear archivos de los demás, y los proyectos en ellos no se compilan |
| `data-templates="c,lab3.zip"` | lo que ofrece **Nuevo…**: nombres de los comienzos incluidos (`c`, `sprite`, `map`, `cxx`, `cs`, `bas`, `lua`, `luasprite`, `asm`), y archivos `.zip` junto a la página, mostrados con su nombre. El primero es aquel con el que empieza un visitante nuevo |
| `data-actions="-import,-folder"` | los botones: `projects` (la lista), `new`, `import`, `folder`, `export`, `options`, `get` (el cartucho), `build`, `add`, `rename`, `delete`, `wide`, `log` (la salida de las herramientas), `read` (los tutoriales) y `about` (la versión) |
| `data-editors="pixels,tiles"` | los editores: `pixels`, `tiles`, `tone`, `wave`. Un archivo cuyo editor se deja fuera se abre como texto, o solo se muestra |
| `data-options="optimize,cc"` | lo que muestra Opciones: `name`, `delete`, `stock`, `hosted`, `v32c`, `optimize`, `pack`, `vi`, `products` (lo que hace una compilación), y las líneas de opciones `cc`, `cxx`, `bas`, `lua`, `cs`, `as`, `opt` |
| `data-defaults='{"hosted":true}'` | cómo se configura un proyecto nuevo, con los mismos nombres |
| `data-fixed='{"cc":"-Wextra","optimize":"-O2"}'` | cómo se compila todo proyecto, sea lo que sea lo elegido antes. Opciones los muestra en gris, o no los muestra si `data-options` los deja fuera |
| `data-readonly="given.*,lib/*"` | archivos que aquí se pueden leer, pero no cambiar, renombrar ni borrar |
| `data-features="LIST"` | los controles del propio emulador, como en [WEB.es.md](WEB.es.md) |

Una lista es o bien lo que debe haber (`"c,asm"`) o bien, con un signo menos delante de cada elemento, lo que se deja fuera (`"-cs,-bas"`); una vacía lo deja todo fuera (salvo en `data-features`: vacío es su valor por defecto). Dejar `debugger` fuera de `data-features` quita también los puntos de interrupción. `data-options` y `data-fixed` son independientes: una página puede fijar `cc` y no mencionarlo. En
`data-defaults` y `data-fixed`, `stock`, `hosted`, `v32c`, `vi` y `products` son `true` o `false`, `main` es el archivo que es el programa cuando hay varios, `optimize` es `""`, `"-O1"`, `"-O2"`, `"-O3"` o `"-Os"`, y los demás son texto. `pack` es `""`, `"lossless"`, `"qoa"` o `"vorbis"`; lo acompañan los números `packq` (calidad), `packleast` (decibelios) y `packfrom` (segundos), y `packrun`, `true` o `false`.

Tres páginas a partir de un solo `ide.js`:

```html
<!-- curso de nivel máquina: solo ensamblador, sin optimizador, el depurador y nada que distraiga -->
<div data-v32ide data-languages="asm" data-options="name,delete" data-actions="-folder,-get" data-editors=""></div>

<!-- semana 5: se da el esqueleto, su cabecera no se puede cambiar, los avisos están activados para todos -->
<div data-v32ide data-languages="c" data-project="week5" data-files="main.c,week5.h,tiles.png,level.tmx"
     data-readonly="week5.h" data-fixed='{"cc":"-Wall -Wextra","hosted":false}' data-options="optimize"></div>

<!-- un taller abierto: todos los lenguajes, primero los comienzos propios, optimizado salvo que alguien lo desactive -->
<div data-v32ide data-templates="platformer.zip,shooter.zip,c,cxx,lua,bas" data-defaults='{"optimize":"-O2"}'></div>
```

Esto hace la página más sencilla; no la hace segura. Todo se ejecuta en el navegador del visitante: quien quiera puede abrir las herramientas del navegador u otra copia del IDE. Lo que se entrega hay que compilarlo y comprobarlo de nuevo en
tu lado.

## Por dentro

`ide/build.js` crea un cartucho a partir de un conjunto de archivos y no sabe de ninguna página (`tests/ide.js` lo ejecuta en Node); `ide/worker.js` lo ejecuta fuera del hilo de la página;
`ide/panes.js` tiene los bordes que se pueden mover; `ide/bytes.js` es el visor de lo que hace una compilación, con el desensamblador; `ide/reader.js` es el panel con los tutoriales e `ide/markdown.js` lo que los convierte en HTML; `ide/pixels.js`, `ide/tiles.js`, `ide/tone.js` e `ide/wave.js` son los editores de texturas, mapas de baldosas, música y sonido, sin dependencias; `ide/tmx.js` lee y escribe los archivos de Tiled; `ide/audio.js` e
`ide/audio/` decodifican sonidos y ejecutan V32SYNTH en WebAssembly; `ide/editor.mjs` es CodeMirror 6, empaquetado por `tools/editor.sh` en el `editor.js` incluido en el repositorio, con las teclas de vi aparte en `vi.js`; `ide/ide.js` es la página. Maneja el emulador a través de
`window.v32emu` (el final de `web/page.js`), que otras páginas pueden usar igualmente.
