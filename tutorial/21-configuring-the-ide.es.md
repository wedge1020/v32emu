[English](21-configuring-the-ide.md) | **Español** | [Français](21-configuring-the-ide.fr.md)

# 21. Decidir qué ofrece una página

El mismo IDE puede ser una página con solo un ensamblador y un depurador, una práctica semanal con archivos dados y avisos fijados, o un taller abierto con todos los lenguajes. Este capítulo da todos los sitios donde eso se
decide, qué prevalece cuando dos sitios no coinciden, qué hace cada opción en cada línea de órdenes, páginas completas para los casos corrientes, de qué no protege nada de esto y el código que lo hace, con un ejemplo resuelto de cómo añadir una opción
propia.

## Contenido

- [Los cuatro sitios](#los-cuatro-sitios)
- [Qué mete make ide](#qué-mete-make-ide)
- [Qué permite una página](#qué-permite-una-página)
  - [Listas](#listas)
  - [data-languages](#data-languages)
  - [data-templates](#data-templates)
  - [data-actions](#data-actions)
  - [data-editors](#data-editors)
  - [data-options, data-defaults, data-fixed](#data-options-data-defaults-data-fixed)
  - [data-readonly](#data-readonly)
  - [data-features](#data-features)
  - [Los demás atributos](#los-demás-atributos)
- [Qué deciden los propios archivos del proyecto](#qué-deciden-los-propios-archivos-del-proyecto)
- [Qué decide el visitante](#qué-decide-el-visitante)
- [Quién prevalece](#quién-prevalece)
- [Las opciones, una a una](#las-opciones-una-a-una)
- [Montajes completos](#montajes-completos)
  - [Un curso de ensamblador cerrado](#un-curso-de-ensamblador-cerrado)
  - [Una práctica semanal en C](#una-práctica-semanal-en-c)
  - [Un taller abierto](#un-taller-abierto)
  - [Una página tipo examen](#una-página-tipo-examen)
  - [Una práctica con sus propias instrucciones](#una-práctica-con-sus-propias-instrucciones)
  - [Muchas páginas, un solo ide.js](#muchas-páginas-un-solo-idejs)
  - [Cambiar el aspecto](#cambiar-el-aspecto)
- [Lo que no hace](#lo-que-no-hace)
- [Por dentro](#por-dentro)
  - [Leer los atributos](#leer-los-atributos)
  - [Añadir una opción propia](#añadir-una-opción-propia)
- [Pruébalo](#pruébalo)

## Los cuatro sitios

```mermaid
flowchart LR
    M["make ide<br>qué herramientas hay en ide.js"] --> P["el div de la página<br>atributos data-"]
    P --> F["los archivos del proyecto<br>fuentes, archivos de construcción, XML"]
    F --> V["el visitante<br>Opciones"]
    V --> B["compilación"]
```

Cada etapa trabaja dentro de lo que dejó la anterior. Un lenguaje que no se compiló dentro de `ide.js` no lo puede ofrecer ninguna página; un lenguaje que una página no ofrece no se compila, sean cuales sean los archivos del proyecto; una opción que una
página ha fijado no la cambia el visitante.

## Qué mete make ide

| Variable del Makefile | Efecto |
|---|---|
| `LANGS` | los lenguajes, de entre `c cpp cs bas lua asm`; todos por omisión |
| `V32OPT=` (vacía) | sin el optimizador. `LANGS=asm` también lo omite, puesto que no hay compilador sobre cuyo resultado trabajar |
| `WITHOUT` | partes que dejar fuera: `pixels tiles tone wave` (los editores), `vi`, `reader` (los tutoriales), `bytes` (el visor de lo que hace una compilación), `es fr` |
| `CONF=FILE` | un archivo con esas líneas, `LANGS = c asm` y demás ([`conf/example.mk`](../conf/example.mk)) |
| `IDEOUT=DIR` | la carpeta a la que va este IDE, con una copia de `embed.js`; `build/web` por defecto |
| `V32REF=DIR` | copia los tutoriales de v32ref en `library/` junto a `ide.html` |
| `FFMPEG_WEB` | con ella se construye `media.js` (MEDIAtoVIRCON, para formatos de sonido y de imagen poco comunes) |
| `SERVER=DIRECCIÓN` | el valor predeterminado de `data-server`: proyectos en el servidor web ([docs/STORE.es.md](../docs/STORE.es.md)) |

Las herramientas que entran se deducen de los lenguajes: `v32as` siempre, `v32cc` para C, C++, C# y BASIC, y el traductor propio de cada lenguaje. Tamaños, tal como se construyó aquí (`gzip -6` en la última columna):

| `make ide ...` | `ide.js` | comprimido |
|---|---|---|
| todo | 4143 KB | 2348 KB |
| `V32OPT=` | 3937 KB | 2222 KB |
| `LANGS="c asm"` | 2604 KB | 1310 KB |
| `LANGS="c asm" V32OPT=` | 2398 KB | 1186 KB |
| `LANGS="lua asm"` | 2528 KB | 1255 KB |
| `LANGS=asm` | 1702 KB | 692 KB |

`embed.js` (2686 KB, 1125 KB comprimido) y `media.js` (1379 KB, 1005 KB) no cambian con `LANGS`. `media.js` es un archivo aparte que una página solo descarga cuando un proyecto lo necesita, así que un servidor sin él pierde esos
formatos y nada más.

Dos cosas que conviene saber:

- Un `LANGS` más pequeño necesita además menos árboles de fuentes: los de los lenguajes listados, v32as y v32lua, de donde toma su código de sonido todo IDE.
- Lista `asm` si quieres proyectos en ensamblador: `LANGS=c` da una página que tiene `v32as` pero no ofrece ensamblador.

Si omites `cpp`, el IDE no tiene `v32c++`, así que tampoco tiene `v32c`. Un proyecto en C que pida `v32c` (un archivo de construcción que lo usa) se rechaza entonces: `este IDE se hizo sin v32c`.

Para servir dos tamaños, ejecuta `make ide` dos veces con carpetas `IDEOUT=` distintas, o da a cada uno su propio archivo `CONF=`. `ide.js` busca `embed.js` y `media.js` en su propia carpeta.

## Qué permite una página

Todo lo que hay aquí es un atributo del único `<div data-v32ide>` de una página. En HTML, los atributos que empiezan por `data-` quedan libres para el autor de la página, y un script los lee como cadenas; son las opciones de línea de
órdenes del IDE. Una página tiene un solo IDE.

### Listas

`data-languages`, `data-actions`, `data-editors` y `data-options` reciben nombres separados por comas, en una de dos formas:

| Valor | Significado |
|---|---|
| atributo ausente | todo |
| `"a,b"` | solo estos |
| `"-a,-b"` | todos menos estos |
| `""` | ninguno |

Una lista es de la segunda forma solo cuando **todas** las entradas empiezan por `-`. En `"c,-lua"`, el `-lua` no nombra nada, y la página tiene solo C. Un nombre mal escrito se ignora sin ningún mensaje.

### data-languages

`c`, `cpp`, `cs`, `bas`, `lua`, `asm`, limitados a aquellos con los que se construyó `ide.js`. Decide:

- qué puntos de partida integrados ofrece **Nuevo…**, y con cuál empieza un visitante nuevo (el orden de la lista importa: el primero va primero);
- que no se puedan crear archivos de otros lenguajes con **+** ni renombrando: "Los programas de esta página se escriben en C.";
- que no se compile un proyecto cuyo lenguaje sea otro: `este es un programa en Lua, y esta página solo compila C`.

No impide que entren esos archivos. **Importar…**, **Abrir carpeta…**, `data-files` y un punto de partida `.zip` pueden traer cualquier archivo; solo la compilación lo rechaza. Tampoco limita las herramientas a las que se llega por una opción: con `data-languages="c"`, la
ruta de `v32c` sigue ejecutando `v32c++`. Un IDE con el parche `.hex` del [capítulo 17](17-machine-code.es.md) cuenta los archivos `.hex` como ensamblador: una página sin `asm` no los compila.

### data-templates

Los puntos de partida de **Nuevo…**: nombres integrados (`c`, `sprite`, `map`, `cxx`, `cs`, `bas`, `lua`, `luasprite`, `asm`) y archivos `.zip`. La ruta de un `.zip` es relativa a la página; su nombre, con `_` mostrado como espacio, es lo que
muestra el diálogo. Uno integrado de un lenguaje que la página no tiene se descarta. Un `.zip` no se comprueba. La primera entrada es lo que un visitante nuevo recibe como primer proyecto. `data-templates=""` deja solo **Nada**, y un
visitante nuevo recibe un proyecto vacío.

### data-actions

| Nombre | Qué desaparece | Qué sigue funcionando sin él |
|---|---|---|
| `projects` | la lista de proyectos | |
| `new` | **Nuevo…** | |
| `import` | **Importar…**, y soltar archivos o carpetas sobre la página | |
| `folder` | **Abrir carpeta…** / **Importar carpeta…** | |
| `export` | **Exportar** | |
| `options` | **Opciones** | las opciones guardadas y fijadas se siguen aplicando |
| `get` | **Bajar .v32** | |
| `build` | **Compilar** | Ctrl+B (en un Mac, Cmd+B) |
| `add` | el **+** de la lista de archivos | |
| `rename`, `delete` | los dos botones de un archivo | |
| `wide` | **Ancho** | |
| `read` | **Tutoriales**, el panel junto al programa, y con él F1, `#read=` y `#open=` | los ejemplos de `data-open` |
| `log` | el texto de salida de las herramientas; la lista de errores y avisos se queda | |
| `about` | la versión debajo de los archivos, y la lista que hay detrás | |

**Ejecutar** no tiene nombre y no se puede omitir.

### data-editors

`pixels`, `tiles`, `tone`, `wave`. Un archivo cuyo editor se omite se muestra o se abre sin más: un `.png` como imagen, un `.tmx` o un `.tone` como texto **que se puede editar**, una grabación solo como su tamaño. **+** sigue creando esos
archivos.

### data-options, data-defaults, data-fixed

Tres cosas distintas sobre los mismos nombres ([la tabla de nombres](#las-opciones-una-a-una)):

| Atributo | Valor | Decide |
|---|---|---|
| `data-options` | lista | qué **muestra** el diálogo Opciones |
| `data-defaults` | JSON | cómo se configura un proyecto **cuando se crea** aquí |
| `data-fixed` | JSON | cómo se **compila** todo proyecto, sea lo que sea lo guardado |

JSON es una forma de texto para escribir valores; aquí es un solo objeto, `{"name":value,...}`, con los nombres y los textos entre comillas dobles. Así que pon el atributo en sí entre comillas simples. `stock`, `hosted` y `v32c` reciben `true` o `false` (también se entienden entre comillas);
`optimize` recibe `""`, `"-O1"`, `"-O2"`, `"-O3"` o `"-Os"`; los demás reciben una cadena.

> [!WARNING]
> Un JSON que no se puede analizar (basta una coma final) se ignora por entero, y la página queda entonces más abierta o configurada de otro modo que el que se quería. La página lo dice, en un diálogo titulado **Esta página tiene un error**, por ejemplo
> `data-fixed: Expected double-quoted property name in JSON at position 16`. Abre una vez cada página nueva.

`data-options` y `data-fixed` son independientes. Una opción fijada que `data-options` muestra aparece en gris en el diálogo; una que no muestra se aplica sin que se vea. `data-options=""` deja un diálogo con solo **Guardar** y
**Cancelar**; quita también `options` de `data-actions`.

`data-defaults` afecta a los proyectos creados después de que el visitante cargue la página con él: desde un punto de partida, una importación, una carpeta o `data-files`. Los proyectos que el visitante ya tiene conservan su configuración.

### data-readonly

Una lista de patrones de archivo separados por comas: `*` representa cualesquiera caracteres, `/` incluida, `?` uno; un patrón debe coincidir con la ruta entera, sin distinguir mayúsculas de minúsculas. `week5.h` es ese archivo en la raíz del proyecto, no
`src/week5.h`; `lib/*` es todo lo que hay bajo `lib`; `*.h` es toda cabecera.

Un archivo bloqueado se muestra con un candado, no se puede escribir en él, no tiene **Renombrar** ni **Borrar**, y no lo sustituye un archivo suelto del mismo nombre que se suelte sobre la página. Los editores de texturas, mapas, sonido y música no se
abren para él.

Sus límites:

- La lista se aplica a **todos** los proyectos de la página. Con `data-readonly="main.c"`, el `main.c` de un proyecto nuevo también queda bloqueado.
- Un `.zip` importado crea un proyecto nuevo con lo que el `.zip` contenga bajo los nombres bloqueados.
- El editor de texturas escribe `NOMBRE.regions` y `NOMBRE_regions.h` cuando se edita `NOMBRE.png`, aunque esos dos coincidan con un patrón. Bloquea la imagen.
- Una versión nueva en el servidor de un archivo dado **no** llega a un visitante que ya tiene el proyecto: se abre su copia. Da a una práctica cambiada otro nombre en `data-project`.

### data-features

Los controles propios del emulador, que se pasan a `embed.js` ([capítulo 8](08-deploying.es.md)): `open`, `reload`, `restart`, `panel`, `random`, `trace`, `fullscreen`, `sound`, `card`, `devices`, `debugger`, `status`, `pad`,
`language`. En el IDE el atributo se comporta de forma distinta de las listas de arriba en dos aspectos:

- Sin él, el valor es `-open,-reload`, y **tu valor sustituye a ese**. `data-features="-panel"` devuelve **Abrir** y **Recargar**, con los que un visitante ejecuta cualquier archivo de cartucho. Escribe `"-open,-reload,-panel"`.
- `data-features=""` es lo mismo que no poner el atributo, no "ninguno".

> [!IMPORTANT]
> Omitir `debugger` desactiva también los puntos de interrupción: un clic a la izquierda de un número de línea sigue marcando la línea, y **Ejecutar** pasa de largo.

### Los demás atributos

| Atributo | |
|---|---|
| `data-project="NAME"`, `data-files="LIST"` | si el navegador no tiene un proyecto `NAME` en el almacenamiento de esta página, los archivos (junto a la página) se copian en uno nuevo. En cualquier caso, es el que se abre |
| `data-stock` | ese proyecto nuevo tiene `stock` puesto. Cuenta su presencia, no su valor |
| `data-storage="NAME"` | dónde se guardan los proyectos. Sin él: la carpeta de la página, así que las páginas de una misma carpeta comparten una sola lista de proyectos |
| `data-server="DIRECCIÓN"`, `data-server-folder="NOMBRE"` | los proyectos se guardan en el servidor web, en la carpeta de cada estudiante, y no en el navegador: [docs/STORE.es.md](../docs/STORE.es.md) |
| `data-library="FOLDER/"` | dónde están los tutoriales, o tus propias páginas: una carpeta con un `library.json` |
| `data-read="PAGE"` | la página de esa biblioteca que está abierta para un visitante nuevo |
| `data-open="PROGRAM"` | el ejemplo de esa biblioteca con el que empieza un visitante nuevo, en lugar de una plantilla: una clave de sus `projects` |
| `data-bios="FILE"` | una BIOS distinta de StubBios |
| `data-fixed-rng[="N"]` | los mismos números aleatorios y el mismo reloj en cada ejecución |
| `data-lang="LL"` | `en`, `es` o `fr`, sin el menú de idiomas |

`data-project` sin `data-files` no crea nada. Si un archivo de `data-files` no se carga, la página lo dice y crea el proyecto con los demás.

## Qué deciden los propios archivos del proyecto

Nada de un proyecto se ejecuta en la máquina del visitante como script, pero una parte sí se lee (`ide/build.js`):

| Qué | Decide |
|---|---|
| las extensiones de los fuentes | el lenguaje, en este orden: C#, C++, BASIC, C, Lua, ensamblador. Pero es C si un archivo `.c` tiene el nombre del programa (`main.c`) y ningún archivo `.cpp` lo tiene |
| `#title`, `#texture`, `#sound`, `#tilemap` y similares, o un archivo XML `<rom-definition>` | qué entra en el cartucho |
| en `Make.bat`, `Make.sh`, `Makefile` y parientes: una llamada a `compile` sobre un archivo `.c`, en un archivo que no menciona `v32cc` | C se compila en el dialecto original (`forStock()`) |
| ahí: una llamada a `v32c`, `v32c++` o `v32cxx` | C pasa por `v32c` (`forV32c()`) |
| ahí: `-I CARPETA` | las cabeceras se buscan también en esa carpeta (las carpetas con `../` no se aceptan) |
| ahí: líneas de conversión (`png2vircon a.png -o obj/x.vtex`, `tiled2vircon m.tmx -o obj/m`) | qué archivo se convierte en cuál |

Las demás opciones de los archivos de construcción, como `-Wall`, `-O2` o `--hosted`, no se leen. Para una práctica esto significa que un `Make.sh` dado puede fijar el dialecto de C sin ningún atributo, y que un visitante que lo edite cambia
el dialecto. `data-fixed` prevalece sobre él.

## Qué decide el visitante

**Opciones** se guarda con el proyecto, en la IndexedDB del navegador (una pequeña base de datos que pertenece a la dirección del servidor), junto con los puntos de interrupción y el archivo que está abierto. No forma parte de los archivos: una
**exportación** no lo contiene, y es distinto en cada equipo.

**teclas de vi en el editor**, también en Opciones, se elige una vez para todos los proyectos y se guarda en localStorage. `data-defaults='{"vi":true}'` las activa para un visitante que no ha elegido, y `data-fixed` decide por todos.

El visitante elige además, en la parte del emulador, los dispositivos y el sonido, y en la cabecera del IDE el idioma de la página.

## Quién prevalece

Para una opción de un proyecto, del más fuerte al más débil:

1. `data-fixed`.
2. El valor guardado con el proyecto: lo que el visitante guardó la última vez en **Opciones**; hasta entonces, aquello con lo que se creó el proyecto, `data-stock` por encima de `data-defaults`.
3. Solo para `stock` y `v32c`, cuando no hay nada guardado: lo que dicen los archivos de construcción.
4. Desactivada, o vacía.

Dos efectos que sorprenden:

- **Guardar** en el diálogo Opciones almacena `stock` y `v32c` solo cuando la casilla difiere de lo que piden los archivos del proyecto, y `hosted` solo cuando está marcada. Guardar sin tocarlas deja el mando a los archivos de construcción.
  Volver a poner una casilla como piden los archivos quita el valor guardado.
- **Ocultar no es fijar.** Una opción que `data-options` omite puede seguir teniendo un valor guardado, procedente de `data-defaults` o de antes de que se cambiara la página.

El nivel del optimizador tiene una regla más. Si `optimize` está vacío, un nivel tecleado entre las opciones de v32cc, v32csharp, v32c++, V32BASIC o v32lua (`-O2`) activa el optimizador. Fijar `optimize`, también a `""`, desactiva esta
regla: con `data-fixed='{"optimize":""}'` no hay optimizador, teclee lo que teclee el visitante.

## Las opciones, una a una

| Nombre | En el diálogo | Se muestra para | Qué hace en las líneas de órdenes |
|---|---|---|---|
| `name` | texto | todos | renombra el proyecto; no afecta a la compilación |
| `delete` | casilla | todos | borra el proyecto (no los archivos de una carpeta abierta); sin ella tampoco hay **Proyectos…** |
| `stock` | casilla | C | `v32cc --stock-mode`, y solo `main.c` o el primer archivo `.c`, con lo que incluya |
| `hosted` | casilla | C | `v32cc --hosted` |
| `v32c` | casilla | C, si se construyó con `cpp` | C va antes a `v32c++`; `stock` y `hosted` no se usan entonces |
| `optimize` | menú | lenguajes compilados, si se construyó con `v32opt` | `v32opt LEVEL` entre el compilador y `v32as`; `--emit-hints` a `v32cc` |
| `cc` | texto | C, C++, BASIC | palabras que se añaden a `v32cc`; para BASIC, cada una como `--cc-opt=` a `V32BASIC`. Los niveles se quitan |
| `cxx` | texto | C++; C | palabras que se añaden a `v32c++` o `v32c`. Los niveles se quitan |
| `bas` | texto | BASIC | palabras que se añaden a `V32BASIC`; los niveles se quitan |
| `lua` | texto | Lua | palabras que se añaden a `v32lua`; los niveles se quitan |
| `cs` | texto | C# | palabras que se añaden a `v32csharp`; los niveles se quitan |
| `as` | texto | todos | palabras que se añaden a `v32as`, en todos los lenguajes |
| `opt` | texto | lenguajes compilados | palabras que se añaden a `v32opt`, solo cuando se ejecuta |
| `pack` | la parte **Avanzado** | todos, si se compiló con `v32pack` | nada para la compilación: `v32pack pack ...` para **Bajar .v32z**, y antes de **Ejecutar** con `packrun`. Sus otros valores son `packq`, `packleast`, `packfrom` ([IDE.es.md](../docs/IDE.es.md#cartuchos-comprimidos)) |
| `vi` | casilla | todos, si `ide.js` tiene las teclas de vi | ninguna: las teclas del editor. `true` o `false` en `data-defaults` y `data-fixed` |
| `products` | casilla | todos | no. Muestra lo que hace una compilación ([IDE.es.md](../docs/IDE.es.md#lo-que-hace-una-compilación-el-ensamblador-el-binario-el-cartucho)). `true` o `false` en `data-defaults` y `data-fixed` |

Las palabras se separan por los espacios; `"..."` mantiene una junta. `cc` no llega a la ejecución de `v32cc` de un programa en C#. La zona de salida muestra todas las líneas de órdenes que se ejecutaron, que es como se comprueba una página.

## Montajes completos

Todos estos se cargaron en Chromium desde un servidor con esta disposición, y compilaron:

```text
/var/www/v32emu/      ide.js  embed.js  media.js
/var/www/cs2650/      index.html  main.asm
/var/www/week5/       index.html  main.c  week5.h  tiles.png  level.tmx
```

Cada página empieza con `<!DOCTYPE html>`, `<meta charset="utf-8">`, un `<title>` y `<body style="margin:0">`.

### Un curso de ensamblador cerrado

Solo ensamblador, un archivo dado, sin editores, sin opciones, el depurador y ninguna manera de cargar otro cartucho.

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Lab 4</title>
<body style="margin:0">
<div data-v32ide
     data-languages="asm"
     data-project="lab04" data-files="main.asm"
     data-templates=""
     data-actions="-folder,-new,-projects,-get,-wide,-options"
     data-editors=""
     data-options=""
     data-features="restart,panel,fullscreen,sound,status,debugger"></div>
<script src="/v32emu/ide.js"></script>
```

La cabecera tiene **Importar…**, **Exportar**, **Compilar**, **Ejecutar** y el menú de idiomas. Importar y Exportar se quedan para que un estudiante pueda llevar su trabajo de un equipo a otro. La única línea de órdenes es:

```text
v32as -g main.asm -o obj/lab04.vbin --rom-xml=obj/lab04.xml --no-build-scripts
```

Sirve esta página con un `ide.js` hecho con `LANGS=asm` y ocupa menos de la mitad.

### Una práctica semanal en C

Un `main.c` de partida, una cabecera y una imagen que se quedan tal como se dan, un mapa que editar y las mismas opciones del compilador para todos.

```html
<div data-v32ide
     data-languages="c"
     data-project="week5" data-files="main.c,week5.h,tiles.png,level.tmx"
     data-readonly="week5.h,tiles.png"
     data-templates=""
     data-actions="-new,-folder,-wide,-options"
     data-editors="tiles"
     data-options=""
     data-fixed='{"cc":"-Wextra -Werror=unused-variable","hosted":false,"stock":false,"v32c":false,"optimize":"","as":"","opt":""}'></div>
<script src="/v32emu/ide.js"></script>
```

```text
v32cc -g -Wall -Wextra -Werror=unused-variable main.c -o obj/week5.asm --rom-xml obj/week5.xml --rom-xml-ext --no-build-scripts
v32as -g obj/week5.asm -o obj/week5.vbin --no-build-scripts
week5.v32: 48 words of program, 1 texture, 0 sounds, 5 KB, in 0.1 s
```

`stock` y `v32c` se fijan aunque estén desactivadas por omisión: de lo contrario, un `Make.sh` soltado en el proyecto cambiaría el dialecto.

### Un taller abierto

Todos los lenguajes, dos puntos de partida propios por delante de algunos integrados, optimizado salvo que alguien lo desactive, y proyectos guardados bajo un nombre, para que la página se pueda mover.

```html
<div data-v32ide
     data-storage="workshop2027"
     data-templates="bounce_game.zip,text_adventure.zip,c,map,cxx,lua,bas"
     data-defaults='{"optimize":"-O2","cc":"-Wextra"}'
     data-features="-open,-reload,-card"></div>
<script src="/v32emu/ide.js"></script>
```

Un punto de partida es un `.zip` de los archivos, hecho con `zip -r ../bounce_game.zip .` en su carpeta y puesto junto a la página. **Nuevo…** enumera "bounce game", "text adventure", "C: texto y un mando", etcétera. La primera visita
crea el proyecto `bounce_game`. Un proyecto llamado `adv`, hecho a partir de `text_adventure.zip`, que contiene Lua, compilado con:

```text
v32lua -g --no-build-scripts --xml-preserve-paths main.lua -o obj/adv.asm
v32opt -O2 obj/adv.unopt.asm -o obj/adv.asm
v32as -g obj/adv.asm -o obj/adv.vbin --no-build-scripts
```

### Una página tipo examen

Lo mínimo que puede ser el IDE: un archivo dado, ninguna manera de crear o traer otro a través de la página, exportar para entregar.

```html
<div data-v32ide
     data-storage="exam-2027-05-12"
     data-languages="c"
     data-project="exam" data-files="main.c"
     data-templates=""
     data-actions="export,build,log"
     data-editors=""
     data-options=""
     data-fixed='{"cc":"-Wextra","hosted":false,"stock":false,"v32c":false,"optimize":""}'
     data-features="restart,sound,status"></div>
<script src="/v32emu/ide.js"></script>
```

La cabecera es **Exportar**, **Compilar**, **Ejecutar** y el menú de idiomas. Un archivo soltado sobre la página se ignora; Ctrl+B sigue compilando; **Exportar** da `exam.zip` con `main.c`.

> [!WARNING]
> Esto no es un sistema de exámenes. El estudiante puede pegar cualquier texto en el editor, puede abrir cualquier otra copia del IDE (o `v32ide.html` desde un disco) en otra pestaña y puede usar las herramientas de desarrollo del navegador para leer y cambiar
> todo lo que la página contiene. Nada registra nada de esto. Lo que mantiene honrado un examen es el aula, y compilar tú mismo los archivos entregados.

### Una práctica con sus propias instrucciones

El texto de la semana está junto al editor, y su programa de partida está ahí en la primera visita. El texto es un archivo Markdown tuyo, y `library.json` dice lo que hay:

```text
/var/www/week3/index.html
/var/www/week3/course/library.json
/var/www/week3/course/week3.md
/var/www/week3/course/week3/main.c
```

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Week 3</title>
<body style="margin:0">
<div data-v32ide data-languages="c" data-actions="-folder"
     data-library="course/" data-read="week3.md" data-open="week3/main.c"></div>
<script src="/v32emu/ide.js"></script>
```

`course/week3.md`:

```markdown
# Week 3: a moving square

Open [the starting program](week3/main.c), press **Run**, and then make the square move with the gamepad.

Hand in `main.c`: **Export**, then submit the `.zip` as usual.
```

`course/library.json`:

```json
{ "format": 1, "name": "CS 1320", "languages": ["en"],
  "shelves": [{ "dir": "", "kind": "", "title": { "en": "Labs" },
                "pages": [{ "file": "week3.md", "title": { "en": "Week 3: a moving square" } }] }],
  "projects": { "week3/main.c": { "name": "week3", "root": "week3", "main": "main.c", "files": ["main.c"] } } }
```

Un enlace en una página a una clave de `projects` abre ese programa como proyecto; `root` es su carpeta y `files` lo que necesita, por debajo de `root`. Con `"languages": ["en", "es", "fr"]` el lector busca `week3.es.md` y `week3.fr.md` cuando el IDE está en español o en francés. `data-open` solo cuenta mientras el visitante no tenga ningún proyecto en esta carpeta, así que cambiar el programa en el servidor no llega a quien ya tiene uno. El formato se describe en `tools/library.py` de v32ref.

### Muchas páginas, un solo ide.js

Mantén una carpeta por práctica con sus archivos dados y genera las páginas. Cada página tiene su propia carpeta en el servidor, y con ello su propia lista de proyectos.

```sh
#!/bin/sh
# mkpages.sh LABS SITE: una página por cada carpeta de LABS (main.c, una cabecera, más), todas con el mismo /v32emu/ide.js
labs=$1 site=$2
for dir in "$labs"/*/; do
    name=$(basename "$dir")
    mkdir -p "$site/$name"
    cp "$dir"* "$site/$name/"
    files=$(cd "$dir" && ls | paste -sd, -)
    cat > "$site/$name/index.html" <<END
<!DOCTYPE html>
<meta charset="utf-8">
<title>CS: $name</title>
<body style="margin:0">
<div data-v32ide
     data-languages="c"
     data-project="$name" data-files="$files"
     data-readonly="*.h"
     data-templates=""
     data-actions="-new,-folder"
     data-options="optimize"></div>
<script src="/v32emu/ide.js"></script>
END
done
```

```text
$ sh mkpages.sh course/labs site/c1
$ find site/c1
site/c1
site/c1/lab01
site/c1/lab01/level.tmx
site/c1/lab01/index.html
site/c1/lab01/tiles.png
site/c1/lab01/main.c
site/c1/lab01/week5.h
site/c1/lab02
site/c1/lab02/index.html
site/c1/lab02/main.c
```

El script solo copia los archivos de la raíz de cada carpeta, y sus nombres no pueden tener espacios ni comas. Un `ide.js` actualizado en `/var/www/v32emu/` llega a todas las páginas.

### Cambiar el aspecto

La hoja de estilos del IDE toma sus colores principales de variables de CSS (valores con nombre a los que se refieren las reglas) en el elemento con la clase `v32ide`:

| Variable | Por omisión | Se usa para |
|---|---|---|
| `--ground` | `#12181f` | el fondo |
| `--line` | `#2c3844` | los bordes |
| `--text`, `--dim` | `#d6dee6`, `#8b98a5` | el texto y el texto secundario |
| `--mark` | `#ffd060` | **Ejecutar**, el contorno del foco, el archivo actual |
| `--red` | `#ff7a6e` | los errores |

La pega es el orden. `ide.js` añade su hoja de estilos al final del `<head>` de la página cuando se ejecuta, y entre dos reglas del mismo peso gana la posterior. Así que un `<style>` en tu `<head>` con `.v32ide { --mark: red; }` no tiene
efecto. Escribe un selector más específico, `div.v32ide`, o pon tu `<style>` después del `<script>`. No hace falta `!important`. El emulador de la mitad derecha tiene su propia copia de las variables, en `.v32emu`.

```html
<style>
div.v32ide, div.v32ide .v32emu { --ground: #16131c; --line: #3b3348; --mark: #8fd8b0; }
div.v32ide .cm-editor, div.v32ide .cm-editor .cm-gutters { background: #110f16; }
div.v32ide [data-id=rom] { display: none; }
</style>
```

Cambia los colores oscuros por otros colores oscuros. Los fondos de los botones, del editor y de los paneles son valores fijos, no variables, así que un `--ground` claro y un `--text` oscuro dan texto oscuro sobre botones oscuros. Un tema claro
supone sustituir esas reglas una a una, entre ellas los colores de sintaxis del editor.

Los valores de `data-id` son los de los nombres de acciones, salvo que `get` es `rom`, `export` es `zip` y `delete` es `remove`. Ocultar un botón con CSS solo lo oculta. La página es tan alta como la ventana; debajo de tu propia
cabecera, da `div.v32ide { height: calc(100vh - 3em); }`.

## Lo que no hace

Los atributos simplifican una página y evitan que un estudiante honrado compile por accidente lo que no debe. Todo ello se ejecuta en el equipo del visitante, a partir de archivos que el visitante tiene:

- El código de la página se puede guardar, editar y volver a abrir con otros atributos.
- En la consola del navegador, `v32ide.files()` es el proyecto. Esto cambió una cabecera bloqueada, y la compilación siguiente la usó:

  ```js
  v32ide.files()['week5.h'] = new TextEncoder().encode('#define CHANGED 1\n'); v32ide.build();
  ```

- Toda página de la misma dirección de servidor puede leer los proyectos de todas las demás.
- Un cartucho, una captura de pantalla o una línea "Compilado" no prueban nada sobre cómo se hizo.

Así que recoge fuentes, no resultados: reúne los `.zip` exportados o los archivos, vuelve a poner los archivos dados desde tu propia copia y compila y ejecuta por tu lado con las opciones que querías. El [capítulo 4](04-headless-and-tests.es.md) ejecuta un
cartucho sin pantalla y prueba lo que hace; [examples/v32build.js](examples/v32build.js) ([capítulo 11](11-inside-the-ide.es.md)) es el compilador de proyectos del IDE bajo Node. No aplica ningún atributo de página, así que pasa lo que fijaste
como `options` a `V32BUILD.build()`.

## Por dentro

### Leer los atributos

Todo está al principio de `ide/ide.js`. `box.dataset` son los atributos `data-` como un objeto (`data-fixed-rng` pasa a ser `fixedRng`), copiado en `set`. Una sola función lee las listas:

```js
const some = (list, all) => { if (list === undefined) return all; const l = list.split(',').map(s => s.trim()).filter(Boolean); return l.length && l.every(s => s[0] === '-') ? all.filter(x => !l.includes('-' + x)) : all.filter(x => l.includes(x)); };
```

Filtra `all`, así que el resultado tiene el orden de `all` y ningún nombre desconocido. `LANGUAGES` se ordena después según el orden del atributo.

| Nombre en el código | Hecho a partir de | Lo usan |
|---|---|---|
| `LANGUAGES` | `data-languages` y lo que se construyó dentro (`V32IDE_HAS`, escrito por `tools/ide.py`) | `barred()`, `beginnings()`, la petición de compilación (`only:`) |
| `may` | `data-actions` | oculta botones al arrancar; `showFile()` para renombrar y borrar; el manejador de soltar para importar |
| `shown` | `data-options` | el diálogo Opciones |
| `FIXED`, `DEFAULTS` | los dos atributos JSON, a través de `settings()` | `chosen()`, `create()` |
| `EDITORS` | `data-editors` | `studioOf()` |
| `LOCKED`, `locked()` | `data-readonly`, cada patrón convertido en una expresión regular | el editor, los botones, `addFile()`, `studioOf()` |

Los valores fijados y por omisión se encuentran con los guardados en dos sitios cortos:

```js
const chosen = () => ({ ...about.options, ...FIXED, typed: !('optimize' in FIXED) });
```

```js
  await kept.keep(free, { breaks: {}, ...more, options: { ...DEFAULTS, ...more.options } });
```

`{ ...a, ...b }` es un objeto nuevo con los miembros de `a` y después los de `b` por encima. `typed` dice si cuenta un nivel tecleado entre las opciones de un compilador. `chosen()` es lo que recibe el compilador de proyectos, así que `build.js` no sabe nada de páginas. Él añade la última capa:

```js
  const options = { ...chosen, stock: chosen.stock ?? forStock(files), v32c: chosen.v32c ?? forV32c(files) };
```

(`??` toma el lado derecho cuando falta el izquierdo.) `beginnings()` hace la lista de **Nuevo…**: las plantillas integradas de los lenguajes de la página en el orden de los lenguajes, o lo que nombre `data-templates`, conservando todos los `.zip`
y las integradas que superen ese filtro.

### Añadir una opción propia

Supón que un curso quiere una casilla **Warnings are errors** (los avisos son errores) que una página pueda fijar. No hay que añadir ningún atributo: una opción con nombre se puede usar enseguida en `data-options`, `data-defaults` y `data-fixed`. En una copia del árbol,
cuatro cambios en `ide/ide.js` y uno en `ide/build.js`:

1. Dale un nombre, en la lista de `ide.js`:

   ```js
   const OPTIONS = ['name', 'delete', 'stock', 'hosted', 'v32c', 'werror', 'optimize', ...
   ```

2. Dibújala, en el manejador `on('options', ...)`, después de la casilla `hosted`: `+ tick('werror', o.werror, tr('Warnings are errors'))`.
3. Guárdala, en el mismo manejador: añade `'werror'` a la lista `['stock', 'hosted', 'v32c']` del bucle que guarda las casillas. El bucle conserva una casilla solo si difiere de lo que piden los archivos del proyecto, que para un nombre nuevo es sin marcar.
4. Úsala, en la rama de C de `build()` en `build.js`, entre los argumentos de `v32cc`:

   ```js
   ...(options.werror ? ['-Werror'] : []),
   ```

5. `make ide` otra vez. El texto nuevo todavía no tiene traducción, así que `make langcheck` lo notifica ([capítulo 18](18-translating.es.md)).

Con `data-languages="c" data-options="werror" data-fixed='{"werror":true}'`, el diálogo muestra la casilla, marcada y en gris, y un programa con una variable sin usar da:

```text
v32cc -Werror -g -Wall main.c -o obj/hello.asm --rom-xml obj/hello.xml --rom-xml-ext --no-build-scripts
main.c:3:9: error: unused variable 'unused' [-Werror=unused-variable]
v32cc: error: parser finished with errors
```

Tal como está escrita solo cubre C; C++, C# y BASIC llegan a `v32cc` por las otras ramas de `build()`.

Un atributo nuevo que no sea una opción de compilación sigue el patrón de `EDITORS`: lee `set.tuNombre` al principio y compruébalo donde ocurra la cosa.

## Pruébalo

1. Haz una página con `data-languages="c,asm"`, ábrela en una carpeta nueva y pulsa **+**: `x.lua` se rechaza con una frase que nombra los lenguajes de la página.
2. En la misma página prueba `data-features="-panel"`. **Abrir** aparece en la parte del emulador. Añade `-open,-reload` al valor.
3. Pon `data-fixed='{"cc":"-Wextra",}'` (fíjate en la coma). La página se abre con un diálogo que nombra el atributo y el error, y no se fija nada.
4. Da a una página `data-readonly="main.c"` y prueba **+** `notes.txt`, y después escribir en `main.c`. Después crea un proyecto nuevo desde un punto de partida: su `main.c` también está bloqueado.
5. Sin ningún `optimize` elegido, teclea `-O2` entre las opciones de v32cc y pulsa **Compilar**: la salida muestra `v32opt -O2`. Ahora añade `data-fixed='{"optimize":""}'`, recarga y compila otra vez: la línea ha desaparecido.

Anterior: [Mapas de baldosas y Tiled](20-tile-maps.es.md) · Arriba: [Contenido](README.es.md)
