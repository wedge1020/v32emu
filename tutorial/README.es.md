[English](README.md) | **Español** | [Français](README.fr.md)

# El tutorial de v32emu

Cómo instalar, configurar, ejecutar y modificar **v32emu**: el emulador en una ventana, en una página web y sin ninguna de las dos, y el IDE que se ejecuta en el navegador, con sus compiladores, editores y depurador.

Está escrito para alguien que conoce la línea de órdenes, Linux, C, make, ensamblador y la administración de un servidor, y que no ha hecho desarrollo web. Todo lo que el navegador trae consigo se explica la primera vez
que hace falta, al lado de aquello a lo que corresponde en un sistema Unix.

La consola en sí, su CPU, su GPU y su sonido, se describe en [v32ref](https://github.com/wedge1020/v32ref), que también tiene los tutoriales de los compiladores y de v32sim, el depurador que se usa aquí.

## Contenido

| | Capítulo | Qué trata |
|---|---|---|
| | **El programa** | |
| 1 | [Introducción](01-introduction.es.md) | Las partes, el repositorio, qué capítulos para qué fin, las palabras que se usan |
| 2 | [Compilar el programa de escritorio](02-building.es.md) | El código fuente, v32sim como submódulo, SDL3, qué hace `make` |
| 3 | [Usar el programa de escritorio](03-using-the-desktop-program.es.md) | Opciones, teclas, tarjetas de memoria, dispositivos, el panel de depuración, trazas |
| 4 | [El programa sin interfaz y las pruebas](04-headless-and-tests.es.md) | Entrada programada, capturas de pantalla, calificar con un programa, la batería de pruebas |
| | **La web, para programadores de C** | |
| 5 | [El navegador como plataforma](05-the-browser-as-a-platform.es.md) | Páginas, eventos, workers, almacenamiento, WebAssembly |
| 6 | [Emscripten, un compilador de C para el navegador](06-emscripten.es.md) | Instalación, opciones, sistemas de archivos, llamar a C desde JavaScript y al revés |
| 7 | [Compilar v32emu para la web](07-building-for-the-web.es.md) | De los archivos fuente en C a `embed.js` |
| 8 | [Desplegarlo en un servidor](08-deploying.es.md) | nginx y Apache, páginas para cartuchos y para una clase, `v32page.py` |
| 9 | [Dentro de la página del emulador](09-inside-the-page.es.md) | `page.js`, las funciones del lado de C, una página propia a su alrededor |
| | **El IDE** | |
| 10 | [El IDE: compilarlo y trabajar en él](10-the-ide.es.md) | De un proyecto vacío a un cartucho; qué decide el lenguaje; tareas |
| 11 | [Dentro del IDE: las herramientas en un worker](11-inside-the-ide.es.md) | Cómo se ejecutan en una página compiladores de línea de órdenes; el compilador de proyectos, paso a paso |
| 12 | [Dentro del IDE: el editor y los proyectos](12-editor-and-projects.es.md) | CodeMirror, almacenamiento, carpetas, plantillas |
| 13 | [El editor de texturas y las imágenes](13-textures.es.md) | Cómo usarlo, cómo está hecho, de PNG a VTEX |
| 14 | [Los editores de sonido y los decodificadores](14-sound.es.md) | Música como notas, grabaciones, cómo se leen los archivos de sonido |
| 15 | [El depurador](15-the-debugger.es.md) | El depurador de v32sim en la ventana, en la página, en el IDE; archivos de depuración |
| | **Modificarlo** | |
| 16 | [Añadir un lenguaje](16-adding-a-language.es.md) | Un traductor nuevo, desde su línea de órdenes hasta la plantilla en el IDE |
| 17 | [Código máquina en hexadecimal](17-machine-code.es.md) | `v32as --hex` en clase: tres configuraciones y ejercicios |
| 18 | [Traducir las páginas y el programa](18-translating.es.md) | Textos, idiomas, documentos |
| 19 | [Mantenerlo en marcha](19-maintenance.es.md) | Qué recompilar y probar tras un cambio, actualizaciones, resolución de problemas |
| | **Mapas y lo que ofrece el IDE** | |
| 20 | [Mapas de baldosas y Tiled](20-tile-maps.es.md) | El formato `.tmx`, el editor de mapas, `#tilemap` en cada lenguaje |
| 21 | [Decidir qué ofrece una página](21-configuring-the-ide.es.md) | Lenguajes, botones, opciones, archivos bloqueados: al compilar y en la página |

```mermaid
flowchart LR
    c1[1 Introducción] --> c2[2 Compilación] --> c3[3 Uso] --> c4[4 Sin interfaz, pruebas]
    c1 --> c5[5 El navegador] --> c6[6 Emscripten] --> c7[7 Compilar para la web] --> c8[8 Despliegue]
    c7 --> c9[9 La página] --> c11
    c8 --> c10[10 El IDE] --> c11[11 El compilador de proyectos] --> c12[12 Editor, proyectos]
    c12 --> c13[13 Texturas] & c14[14 Sonido] & c15[15 Depurador]
    c11 --> c16[16 Un lenguaje nuevo] --> c17[17 Código máquina]
    c12 --> c18[18 Traducción]
    c12 --> c20[20 Mapas de baldosas]
    c10 --> c21[21 Qué ofrece una página]
```

**Si tienes prisa:** los capítulos 7, 8 y 10 ponen el emulador y el IDE en un servidor, y el capítulo 21 decide qué ofrecen sus páginas; los capítulos 11 y 16 añaden un lenguaje.

## Los ejemplos

| | |
|---|---|
| [examples/v32pic/](examples/v32pic/) | un pequeño traductor, un programa para él y el parche que lo añade al IDE (capítulo 16) |
| [examples/hex/](examples/hex/) | un programa en código máquina y el parche que permite al IDE compilar archivos `.hex` (capítulo 17) |
| [examples/new_language.py](examples/new_language.py) | prueba un lenguaje que se ha añadido: compila, sus errores tienen líneas, los puntos de interrupción detienen |
| [examples/v32build.js](examples/v32build.js) | el compilador de proyectos del IDE como orden en Node (capítulo 11) |

## Convenciones

- Las órdenes son para un intérprete de órdenes de Unix en la carpeta de v32emu, con los demás proyectos al lado: `../v32sim`, `../v32cc`, `../v32as` y así sucesivamente, como los espera el Makefile.
- `$ ` inicia una orden en un bloque que muestra también la salida. La salida larga se abrevia con `...`.
- La salida es real, obtenida en Linux con v32emu `20261224-dev` y Emscripten 4.0.9. Lo que no se probó (otros sistemas, algunos navegadores) se dice.
- Los archivos se citan con la función que hay que buscar, no con números de línea.

Siguiente: [Introducción](01-introduction.es.md) · Arriba: [v32emu](../README.es.md)
