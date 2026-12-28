[English](03-using-the-desktop-program.md) | **Español** | [Français](03-using-the-desktop-program.fr.md)

# 3. Usar el programa de escritorio

Este capítulo es el manual de `v32emu`, el programa de ventana: cómo arrancarlo, sus opciones y teclas, el menú, dónde guarda los
archivos y las tarjetas de memoria, los mandos y los dispositivos adicionales, el panel de depuración, el depurador y el grabador. La mayor parte se aplica también a la página web,
que es el mismo código; donde la página difiere, los capítulos [7](07-building-for-the-web.es.md) a [9](09-inside-the-page.es.md) dicen
cómo.

En Linux, bajo un servidor X virtual (Xvfb), con teclas y clics de ratón simulados, `tests/menu/menu.py`
([capítulo 4](04-headless-and-tests.es.md)) ejecutó el menú, los estados guardados, las tarjetas de memoria, las carpetas y los ajustes;
el panel, el depurador, la tecla del grabador, el dispositivo de teclado y los textos en español se probaron del mismo modo. El resto está
tomado de `host/*.c`. Los mandos físicos eran simulados. El usuario
del proyecto ha compilado el programa en macOS y ha jugado con un mando Bluetooth. No se probaron un ratón real, arrastrar y soltar, el
sonido; Windows, solo bajo Wine.

## Contenido

- [Arrancarlo](#arrancarlo)
  - [La BIOS](#la-bios)
  - [Todas las opciones](#todas-las-opciones)
  - [Idioma](#idioma)
- [Teclas](#teclas)
- [Cargar archivos](#cargar-archivos)
- [El menú](#el-menú)
  - [Moverse por él](#moverse-por-él)
  - [Sus páginas](#sus-páginas)
  - [Estados guardados](#estados-guardados)
- [Tus archivos](#tus-archivos)
  - [El archivo de ajustes](#el-archivo-de-ajustes)
- [Tarjetas de memoria](#tarjetas-de-memoria)
  - [Qué tarjeta recibe un juego](#qué-tarjeta-recibe-un-juego)
  - [Cambiar de tarjeta mientras el juego se ejecuta](#cambiar-de-tarjeta-mientras-el-juego-se-ejecuta)
- [Mandos](#mandos)
- [Dispositivos de teclado y ratón](#dispositivos-de-teclado-y-ratón)
- [v32dev: almacenamiento y serie](#v32dev-almacenamiento-y-serie)
- [El panel de depuración](#el-panel-de-depuración)
  - [1 CPU](#1-cpu)
  - [2 Memoria](#2-memoria)
  - [3 Puertos](#3-puertos)
  - [4 Carga](#4-carga)
- [Restringir funciones](#restringir-funciones)
- [Ejecuciones que se repiten](#ejecuciones-que-se-repiten)
  - [Números aleatorios y reloj fijos](#números-aleatorios-y-reloj-fijos)
  - [Matemáticas del anfitrión](#matemáticas-del-anfitrión)
  - [Turbo](#turbo)
- [El depurador en la ventana](#el-depurador-en-la-ventana)
- [Grabación V32TRACE](#grabación-v32trace)
- [Por dentro: el menú y los archivos](#por-dentro-el-menú-y-los-archivos)
- [Pruébalo](#pruébalo)

## Arrancarlo

```sh
build/native/v32emu -B ../v32sim/bios/StubBios.v32 game.v32
```

La ventana se abre al doble de la resolución de la consola, 1280 x 720, y se puede redimensionar. La imagen conserva su forma, con bandas
negras donde haga falta. Se escala como pixel art nítido; en cambio, una ventana menor de 640 x 360 se filtra con suavizado, para que no
se pierdan líneas de píxeles. La emulación va a 60 fotogramas por segundo sea cual sea la frecuencia de refresco de la pantalla; tras un atasco de más
de unos cuatro fotogramas no intenta recuperar el retraso.

El título de la ventana es el nombre del archivo del cartucho. Los avisos breves (un mando encontrado, una grabación empezada, un error)
aparecen durante seis segundos al pie de la imagen. Arrancado sin cartucho, el programa ejecuta la BIOS con el
[menú](#el-menú) abierto. Tras [`make install` o `make sysinstall`](02-building.es.md#instalar), la orden es simplemente `v32emu`.

### La BIOS

Vircon32 no hace nada sin una BIOS. El programa toma la primera de estas:

1. `-B FILE`
2. la variable de entorno `V32BIOS`
3. la de los [ajustes](#el-archivo-de-ajustes), `bios=`: la elegida en el menú, o la primera `StandardBios.v32` que se encontró
4. `StandardBios.v32` en el directorio del propio programa (no en el directorio actual)
5. `StandardBios.v32` en `~/.local/v32emu/bios/`, el lugar para tus propias BIOS; el menú muestra todos los `.v32` que haya allí
6. donde la tiene el emulador oficial: `/usr/local/Vircon32/Emulator/Bios/StandardBios.v32` (con otro `PREFIX` al
   compilar, bajo ese), o lo mismo relativo al programa, `../Vircon32/Emulator/Bios/`
7. la StubBios que se instaló con v32emu

Las dos primeras se toman tal cual: si el archivo no es una BIOS, no se prueba nada más. StubBios no muestra logotipo, así que el
cartucho empieza de inmediato. Un programa compilado y no instalado solo tiene los lugares 1 a 6, así que en un ordenador sin el emulador oficial define

```sh
export V32BIOS=$HOME/projects/v32sim/bios/StubBios.v32
```

En el primer inicio, el archivo encontrado se escribe en los ajustes, así que la BIOS sigue siendo la misma hasta que elijas otra. Si ese
archivo ya no está, la búsqueda empieza de nuevo. **Opciones**, **BIOS** en el menú muestra el archivo en uso, enumera los que hay en los
lugares de arriba y abre cualquier otro. Una BIOS nueva significa empezar de nuevo: la consola se vuelve a encender, con el cartucho que estaba
puesto. Si el archivo no es una BIOS, o no se puede cargar, se queda la anterior.

Sin ninguna BIOS la ventana dice
`Sin BIOS: usa -B, o suelta StandardBios.v32 sobre la ventana` (en inglés, `No BIOS: use -B, or drop StandardBios.v32 on the window`). En ese caso se descarta un cartucho indicado en la línea de órdenes:
suelta la BIOS y después el cartucho.

### Todas las opciones

| opción | significado |
|---|---|
| `-B FILE` | la BIOS |
| `-M FILE` | la tarjeta de memoria, en lugar de la propia de cada juego. Se crea si no existe |
| `--panel` | arrancar con el panel de depuración abierto |
| `--features=LIST` | permitir solo algunas cosas ([más abajo](#restringir-funciones)) |
| `--fixed-rng[=N]` | los mismos números aleatorios (semilla `N`, por defecto 1) y el mismo reloj en cada ejecución |
| `--host-math` | instrucciones de coma flotante como las hace este ordenador |
| `--turbo` | hasta 500000 ciclos por fotograma, el doble que la consola ([turbo](#turbo)) |
| `--ide [CARPETA...]` | el IDE en el navegador, con estas carpetas como proyectos ([docs/IDE.es.md](../docs/IDE.es.md#en-tu-propio-equipo-v32emu---ide)). Con ella: `--no-browser`, `--ide-port=N`, `--ide-files=DIR` |
| `--version` | mostrar las versiones de v32emu, del v32sim que lleva dentro, de SDL3 y del compilador, y terminar. **Opciones** en el menú también las muestra |
| `--v32kbd[=PORT]` | un teclado v32io en el puerto de mando `PORT`, de 0 a 3, por defecto 2 |
| `--v32mouse[=PORT]` | un ratón v32io en el puerto `PORT`, por defecto 3 |
| `--mouse-counts=N` | cuánto se mueve el ratón real para un paso del v32mouse, de 1 a 16, por defecto 2 |
| `--v32dev-host=N=SPEC` | un dispositivo de almacenamiento o serie en el canal `N` de v32dev, de 0 a 3 |
| `--v32trace[=PREFIX]` | grabar desde el principio |
| `--v32trace-meta=FILE`, `--v32trace-labels=FILE` | dónde están los dos archivos de entrada del grabador |
| `--v32trace-norestart`, `--v32trace-continue` | qué hace el grabador ante una trampa |
| `--lang=en\|es\|fr` | el idioma de los textos propios de v32emu, incluido el menú |
| un nombre que no empieza por `-` | el cartucho |

No hay una opción `--help` como tal: cualquier opción que el programa no conozca, `--help` incluida, imprime el texto de uso y sale
con estado 1.

### Idioma

Los textos propios de v32emu (el menú, los avisos, el panel, el texto de uso) existen en inglés, español y francés. La elección es, por
orden: `--lang=es`, la variable de entorno `V32EMU_LANG`, el idioma elegido en el menú, los idiomas que el sistema operativo dice que prefieres (el primero de ellos
que sea uno de los tres). Solo cuentan las dos primeras letras, así que `fr_FR.UTF-8` es francés, y cualquier cosa desconocida es inglés.

```sh
V32EMU_LANG=es build/native/v32emu game.v32
build/native/v32emu --lang=fr --help
```

El depurador es el propio código de v32sim y responde en inglés, como la mayoría de los mensajes sobre un archivo que no se puede cargar.

## Teclas

| tecla | hace |
|---|---|
| flechas, Intro | mando 1: direcciones, Start |
| X, Z | botones A, B |
| S, A | botones X, Y |
| Q, W | botones L, R |
| `` ` `` (a la izquierda del `1`) | mostrar y ocultar el panel de depuración |
| F2, Ctrl+R | reiniciar (apagar y encender) |
| F3 | mostrar u ocultar [CPU y GPU sobre la imagen](#cpu-y-gpu-sobre-la-imagen) |
| F6 | activar y desactivar los números aleatorios fijos |
| F7, F8 | activar y desactivar la grabación; poner un marcador |
| F9 | depurador: detener, o continuar |
| F10, Shift+F10, Ctrl+F10 | depurador: `next`, `step`, `finish` |
| F11, Ctrl+F | pantalla completa, y vuelta a la ventana como estaba |
| Ctrl+1, Ctrl+2, Ctrl+3 ... | la ventana a 640 x 360 por 1, 2, 3 (hasta 9), también desde la pantalla completa. Lo que no cabe en la pantalla pasa a ser lo mayor que cabe. Con un v32kbd: Ctrl+Alt+1, etc.; con el panel de depuración abierto, de Ctrl+Alt+1 a 4 son sus páginas |
| Ctrl+Alt+K, Ctrl+Alt+M | pasar el v32kbd o el v32mouse al puerto siguiente |
| Esc | el [menú](#el-menú); Esc otra vez sigue con el juego |
| Ctrl+Esc | el menú, también mientras el programa o el depurador tienen el teclado |
| con el panel abierto: 1 a 4 | elegir la página |
| con el panel abierto: P, y después N o I | pausar; en pausa, un fotograma o una instrucción |

Las teclas del mando se toman por posición (*scancodes* de SDL: la tecla física, sea cual sea la letra que tu distribución imprima en ella), así que
en un teclado francés AZERTY el botón B es la tecla marcada con W. Las teclas del mando se pueden cambiar en el menú. Para salir del
programa, elige **Salir** en el menú o cierra la ventana.

## Cargar archivos

Se puede soltar un cartucho o una BIOS sobre la ventana. El programa los distingue por sus ocho primeros bytes (`V32-BIOS`),
no por el nombre. En ambos casos la consola se enciende de nuevo con el archivo nuevo. Un cartucho que no se pueda usar se retira,
y se muestra el motivo. También se puede elegir un cartucho en el menú, de la lista de los últimos que se jugaron o de una lista
de archivos.

## El menú

Esc, o el botón Back de un mando físico (también Guide), detiene el juego y abre un menú sobre la imagen.

| página principal | qué hace |
|---|---|
| **Seguir jugando** | cierra el menú (**Cerrar el menú** si no hay cartucho) |
| **Reiniciar (F2, Ctrl+R)** | apagar y encender |
| **Cartucho** | una página: cargar uno, sacarlo, los últimos |
| **Tarjeta de memoria** | una página: [qué tarjeta está puesta](#tarjetas-de-memoria) |
| **Guardar el estado**, **Cargar el estado** | [nueve ranuras](#estados-guardados) por cartucho; Izquierda y Derecha eligen la ranura |
| **Controles**, **Imagen y sonido**, **Opciones** | páginas |
| **Guardar una imagen de la pantalla** | una imagen de 640 x 360, como la dibuja la consola, en `screenshots/` |
| **Salir** | termina el programa |

### Moverse por él

| teclado | mando físico | ratón | qué hace |
|---|---|---|---|
| Arriba, Abajo | cruceta | mover, rueda | elegir una línea |
| Intro, Espacio | botón inferior, Start | clic izquierdo | hacerlo, o abrir la página |
| Izquierda, Derecha | cruceta | | cambiar el valor de una línea que muestra `< >` al estar elegida |
| Esc, Retroceso | botón derecho | clic derecho | atrás; desde la página principal, al juego |
| PgUp, PgDn, Home, End | | | saltar |
| una letra o una cifra | | | la siguiente línea que empiece por ella |
| | Back, Guide | | cerrar el menú desde cualquier página |

Cuando se cierra el menú, las teclas y botones que sigan pulsados no se pasan al juego hasta que se sueltan todos, así que el Intro que
eligió **Seguir jugando** no pulsa Start.

### Sus páginas

| página | líneas |
|---|---|
| **Cartucho** | **Cargar un cartucho** (una lista de archivos), **Sacarlo**, hasta nueve de **Los últimos**, **Olvidar esta lista** |
| **Tarjeta de memoria** | **Ahora:** el archivo en uso; **Cada juego con su tarjeta, creada sola**; **Otra tarjeta**; **Una tarjeta nueva y vacía**; **Sin tarjeta** |
| **Controles** | qué mando toca el teclado; qué mando físico está en cada mando ([se guarda](#mandos)); **Teclas** y **Botones del control** (elige una línea y pulsa lo nuevo); **Teclas y botones como al principio**; el teclado y el ratón v32io, y cuánto se mueve el ratón para un paso |
| **Imagen y sonido** | pantalla completa, tamaño de la ventana, imagen suavizada, sonido, volumen |
| **Opciones** | idioma, [BIOS](#la-bios), [CPU y GPU sobre la imagen](#cpu-y-gpu-sobre-la-imagen), panel de depuración, **Parar en el depurador**, números aleatorios fijos, la coma flotante propia de este equipo, [turbo](#turbo), grabar un V32TRACE; la carpeta de tus archivos y la versión |

Una tecla o un botón que ya tiene otra función se intercambia con ella. Esc, F1 a F12 y la tecla a la izquierda del `1` siguen
siendo de v32emu, y Back y Guide siguen siendo del menú. La lista de archivos muestra carpetas y los archivos del tipo buscado
(`.v32`, `.memc`), no aquellos cuyos nombres empiezan por un punto; `../` sube.

### Estados guardados

Un estado guardado es la consola entera en un archivo, `states/GAME-N.state`, en el formato de v32sim: **Cargar el estado** lo
restaura, y también lo hace `restore FILE` en el depurador. Está ligado a la BIOS y al cartucho que lo escribieron; con otros, el aviso es
`La ranura N no corresponde a este cartucho y esta BIOS` (en inglés, `Slot N does not go with this cartridge and BIOS`). Los archivos
toman su nombre del nombre de archivo del cartucho, así que dos juegos que se llamen ambos `game.v32` usan los mismos nueve nombres.

> [!WARNING]
> Un estado incluye también la tarjeta de memoria. Al cargarlo, la tarjeta vuelve a quedar como estaba en aquel momento, y eso **se
> escribe en el archivo de la tarjeta**: lo que el juego guardó después de crear el estado se pierde.

## Tus archivos

Todo lo que v32emu escribe para ti está en una carpeta, `~/.local/v32emu/` (en Windows `%APPDATA%\v32tools\v32emu\`),
o en la carpeta que indique la variable de entorno `V32EMU_HOME`. Se crea cuando hace falta.

| dentro | qué |
|---|---|
| `~/.local/v32emu/bios/` | tus propias BIOS; el menú las muestra |
| `~/.local/v32emu/cards/` | tarjetas de memoria |
| `~/.local/v32emu/states/` | estados guardados |
| `~/.local/v32emu/screenshots/` | imágenes guardadas desde el menú (`.png`; `.bmp` con una SDL anterior a la 3.4) |
| `~/.local/v32emu/traces/` | grabaciones V32TRACE |
| `~/.local/v32emu/projects/`, `.../ide/` | lo que crea el IDE (`--ide`): proyectos nuevos; sus opciones y puntos de interrupción, la lista de proyectos, el último cartucho ejecutado en la ventana |
| `~/.local/v32emu/settings` | la BIOS, y lo que se ajustó en el menú |
| `~/.local/v32emu/gamecontrollerdb.txt` | solo si lo pones tú: [mandos físicos](#mandos) que SDL no conoce |

Nada va al directorio desde el que se inicia el programa.

`V32EMU_HOME` da a cada una de varias configuraciones su propia copia de todo esto, por ejemplo una para cada estudiante en una cuenta compartida:

```sh
V32EMU_HOME=$HOME/marking/ann v32emu ann/game.v32
```

`make uninstall` y `sysuninstall` no tocan esta carpeta.

### El archivo de ajustes

`~/.local/v32emu/settings` es texto plano, un `name=value` por línea, y se crea en el primer inicio. Se puede cambiar a mano mientras v32emu no
está en marcha; los comentarios y las líneas vacías se conservan. Después de cargar un cartucho una vez y no cambiar nada, debajo de un
comentario (en inglés) con los nombres:

```text
bios=/usr/local/Vircon32/Emulator/Bios/StandardBios.v32
card.game=One
recent.0=/tmp/.../one/game.v32
```

El menú conserva el idioma, la BIOS, la pantalla completa, el tamaño de la ventana, la imagen suavizada, el sonido y el volumen, el panel de
depuración, qué mando toca el teclado, el mando de cada mando físico, las teclas y los botones, la última carpeta examinada y los cartuchos jugados por último. No conserva lo que
hace que una ejecución difiera de otra: números aleatorios fijos, coma flotante, grabación, los dispositivos v32io, una tarjeta que no sea la del propio juego.
Lo que diga la línea de órdenes tiene preferencia y no se conserva.

Un archivo `/usr/local/Vircon32/v32tools/v32emu/settings` (con otro `PREFIX` al compilar, bajo ese) tiene las mismas líneas para todos los
usuarios del equipo, por ejemplo `bios=` en un aula. v32emu solo lo lee, y las líneas propias de cada usuario van primero. `make install`
no lo crea.

## Tarjetas de memoria

### Qué tarjeta recibe un juego

Sin `-M` ni una elección en el menú, cada cartucho tiene su propia tarjeta en `~/.local/v32emu/cards/`, creada vacía la primera vez y
escrita al final de cada fotograma en el que el juego guardó. `game.v32` recibe `game.memc`.

El primer juego que usa un nombre se lo queda: el título de su definición de ROM se anota en los ajustes (`card.game=One` arriba). Si
llega otro cartucho con el mismo nombre de archivo y **otro título**, recibe `game (TITLE).memc`, de modo que las entregas de dos
estudiantes, ambas llamadas `game.v32`, no leen las partidas guardadas de la otra, siempre que sus títulos difieran. Con títulos iguales
comparten la tarjeta; usa entonces `V32EMU_HOME` o `-M`. Un programa cuyo título cambies empieza con una tarjeta vacía; la antigua se puede
elegir en el menú.

Las tarjetas de v32emu anteriores a la 20261224 estaban en `~/.local/share/v32tools/v32emu/` (o bajo `$XDG_DATA_HOME`). Una tarjeta así se
**copia** a `~/.local/v32emu/cards/` la próxima vez que se juega su cartucho, salvo que ya haya una o que `V32EMU_HOME` esté definida.

`-M card.memc` usa un solo archivo para lo que se cargue, y lo crea si no está. Una tarjeta en blanco son los ocho bytes
`V32-MEMC` seguidos de 1 MiB de ceros, así que un script también puede crear una:

```sh
{ printf 'V32-MEMC'; head -c 1048576 /dev/zero; } > card.memc
```

Un archivo que no tenga ese tamaño y ese comienzo se **rechaza y se deja como está**, y el juego funciona sin tarjeta:
`Este archivo no es una tarjeta de memoria: se juega sin ella` (`This file is not a memory card: playing without one`). Un archivo vacío
se convierte en una tarjeta. Si no se puede crear ninguna, el aviso es
`No se pudo crear una tarjeta de memoria: no se guardará el progreso` (`Could not make a memory card: progress will not be saved`).

### Cambiar de tarjeta mientras el juego se ejecuta

En el menú, **Tarjeta de memoria** saca la tarjeta, pone otra o crea una nueva vacía (`game-2.memc`, y así sucesivamente), y el
juego sigue sin reiniciarse. Según la especificación de Vircon32, una tarjeta puede entrar y salir con la consola encendida: el programa lee
el IOPort `MEM_Connected` para saber si hay una. Lo que el juego había escrito se queda en el archivo de la tarjeta anterior. Un programa que
solo mira la tarjeta al arrancar no advierte el cambio, y guarda en la tarjeta nueva lo que tiene en RAM.

Una tarjeta elegida así (o con `-M`) se queda puesta, también para el cartucho siguiente, hasta que v32emu termina o se elige **Cada juego
con su tarjeta, creada sola**.

## Mandos

El teclado toca al principio el mando 1, que por eso está siempre conectado (salvo que un v32kbd haya tomado el teclado). Los mandos físicos que
SDL reconoce toman los mandos 1 a 4 en el orden en que se encuentran, así que el primero comparte el mando 1 con las teclas. Al desenchufar
uno se desconecta su mando, salvo el que toca el teclado; si vuelve, tiene otra vez el mismo mando. Un aviso indica el mando y el nombre
del mando físico. Back y Guide abren el menú.

**Controles**, en el menú, decide quién toca qué:

- **El teclado es el**: el mando 1 a 4, o ninguno (**no**).
- **Control del mando** 1 a 4: Izquierda y Derecha recorren los mandos físicos conectados, y **ninguno**. Uno que estaba en otro mando cambia de sitio con
  el que estaba aquí. Dos con el mismo nombre se distinguen por un número.

Esto se guarda, y la próxima vez está igual: los ajustes tienen entonces una línea por cada mando físico que estaba conectado,

```text
controller.030081b8de2800000112000001000000=2 Xbox Wireless Controller
```

El número tras `=` es el mando, 0 si es ninguno; el nombre es solo para quien lee. El nombre largo de delante es el número de serie del mando físico,
si lo comunica (los Bluetooth suelen hacerlo), y si no su tipo; un segundo del mismo tipo recibe `-2`, en el orden en que se encuentran. Un mando
físico que tiene su propio mando lo toma aunque esté en él otro que no tiene ninguno asignado: ese pasa al siguiente mando libre. Se pueden
conectar hasta ocho; los que no tienen mando esperan.

Un mando físico que SDL no conoce no hace nada. Pon una línea para él, como las que reúne el proyecto SDL_GameControllerDB, en
`~/.local/v32emu/gamecontrollerdb.txt`.

Al principio, los botones se asignan **por posición**, como en un mando de SNES, no por las letras impresas en tu mando:

| Vircon32 | mando físico |
|---|---|
| A | botón frontal derecho |
| B | botón frontal inferior |
| X | botón frontal superior |
| Y | botón frontal izquierdo |
| L, R | botones superiores (hombros) |
| Start | Start |
| direcciones | cruceta, o *stick* izquierdo empujado hasta la mitad aproximadamente |

## Dispositivos de teclado y ratón

Vircon32 tiene cuatro puertos de mando y ningún teclado. El proyecto v32io define un teclado (**v32kbd**) y un ratón
(**v32mouse**) que ocupan puertos de mando y envían sus datos como estados de botones, así que los programas escritos con sus bibliotecas no necesitan
ningún cambio en la consola. Los puertos se numeran desde 0 en las opciones y los avisos cuentan los mandos desde 1: `--v32kbd` a secas es
`--v32kbd=2`, el tercer mando. El ratón va por defecto al puerto 3, el cuarto.

`Ctrl+Alt+K` hace rotar el teclado por los mandos 3, 4, 1, 2 y ninguno; `Ctrl+Alt+M` hace rotar el ratón por 4, 1, 2, 3 y
ninguno. Un puerto ocupado por el otro dispositivo se salta, y los mandos físicos se mueven a los puertos que quedan libres.

Con un teclado conectado, todas las teclas van al programa, F2 y Esc incluidas. Las teclas propias de v32emu funcionan entonces con Ctrl y Alt
**izquierdos** mantenidos (`Ctrl+Alt+F2`, `` Ctrl+Alt+` ``, `Ctrl+Alt+P`), o en pausa. El menú se abre con Ctrl+Esc; Windows
se reserva esa combinación, y allí es Ctrl+Alt+Esc. Los caracteres tecleados siguen la distribución
de teclado de tu sistema, así que `ñ`, `é` y las teclas muertas llegan como caracteres.

Con un ratón conectado, haz clic en la imagen para cederle el puntero (ese clic no se transmite); `Ctrl+Alt` lo devuelve, igual
que cambiar a otra ventana.

## v32dev: almacenamiento y serie

**v32dev** es un protocolo con el que un programa se comunica con el exterior a través de un buzón en los últimos 64 KiB de la tarjeta de memoria.
v32emu proporciona él mismo el otro extremo. Por tanto, tiene que haber una tarjeta, y esos 64 KiB tienen que estar vacíos; si no, un aviso lo dice
y los dispositivos no están. Nada del tráfico del buzón se escribe en el archivo de la tarjeta.

| SPEC | lo que recibe el programa |
|---|---|
| `storage:FILE[,bytes][,ro][,sector=N][,create=SECTORS]` | un disco respaldado por `FILE`: cuatro bytes del archivo por palabra, o uno con `bytes`; `ro` es de solo lectura; `create` crea el archivo si falta |
| `serial:stdio` | el terminal desde el que arrancaste v32emu. No en Windows |
| `serial:tcp=PORT` | un puerto TCP solo en 127.0.0.1, un cliente cada vez |
| `serial:echo[,hup=N]` | la propia salida del programa, de vuelta |
| `serial:host` | un terminal bajo la imagen; solo en la página web |

```sh
build/native/v32emu --v32dev-host=0=storage:disk.img,create=64 --v32dev-host=1=serial:tcp=4000 game.v32
# en otro terminal:
nc 127.0.0.1 4000
```

Las variables `V32DEV_SERVER=1` y `V32DEV_CH0` a `V32DEV_CH3` hacen lo mismo, como en el parche v32io de DesktopEmulator.

## El panel de depuración

`` ` `` abre un panel a la derecha de la imagen; la ventana se ensancha si la pantalla tiene sitio. El panel solo mira: leer
nunca cambia la máquina.

### 1 CPU

Los 16 registros en hexadecimal y en decimal con signo, y como número de coma flotante cuando los bits podrían serlo razonablemente. Un registro que
haya cambiado desde que se movió por última vez el puntero de instrucción se ve en amarillo. Debajo, el puntero de instrucción, el ciclo dentro del fotograma
y el código a partir de esa dirección, desensamblado.

### 2 Memoria

93 palabras, tres por línea. `PgUp` y `PgDn` desplazan una pantalla; `Home` salta al comienzo de la región siguiente: RAM
(`00000000`), BIOS (`10000000`), cartucho (`20000000`), tarjeta de memoria (`30000000`). Los guiones marcan direcciones tras las que no hay
nada.

### 3 Puertos

Todos los IOPort con su número, nombre y valor. `PgUp` y `PgDn` desplazan.

### 4 Carga

Esta página dice lo cerca que está un programa de los límites de la consola. Dos gráficas muestran la carga de CPU y GPU de los últimos 160 fotogramas.
Debajo hay una tabla (entre paréntesis, los rótulos que muestra el programa en español):

| fila | qué cuenta en un fotograma | límite de la consola |
|---|---|---|
| CPU %, cycles (`ciclos`) | instrucciones ejecutadas | 250000 |
| GPU %, pixels (`píxeles`) | píxeles que se le cobraron a la GPU | 2073600 (9 pantallas) |
| draws (`dibujos`) | órdenes de dibujo | |
| sounds (`sonidos`) | canales de sonido sonando | 16 |
| host ms (`ms real`) | milisegundos que **tu ordenador** dedicó a emular y pintar el fotograma | unos 16,6 para mantener 60 fps |

| columna | significado |
|---|---|
| now (`ahora`) | el último fotograma (para ms real, un valor suavizado) |
| avg (`media`) | la media de todos los fotogramas medidos |
| p95 | el percentil 95: 95 de cada 100 fotogramas estuvieron en este valor o por debajo. Sale de un histograma de 1000 intervalos, así que se redondea hacia arriba a una milésima del límite |
| peak (`máx`) | el mayor fotograma individual |

La media te dice el coste normal, p95 qué aspecto tiene un mal momento, y el máximo si hubo alguna vez un pico, como
al cargar un nivel. Un programa puede tener una media del 20 % y aun así dar tirones porque su máximo es del 100 %.

Bajo la tabla: el número de fotogramas medidos; los **fotogramas de arranque** (*start-up frames*), anteriores al primer `WAIT` del programa, cuando se prepara al 100 %: no cuentan en nada de lo de arriba; los **WAIT perdidos** (*missed WAIT*), fotogramas que se quedaron sin ciclos antes de que el programa ejecutara
`WAIT`, es decir, su lógica tardó más de 1/60 de segundo; los **dibujos omitidos** (*dropped draws*), fotogramas en los que se agotó el presupuesto de la GPU y se descartaron órdenes
de dibujo; los fotogramas en los que se dieron los picos de CPU y GPU; el número de fotograma y la frecuencia de fotogramas del anfitrión; cuánto
sonido espera a oírse y cuántas veces se interrumpió (**cortes**); y el número de borrados de pantalla y cambios de textura del último fotograma.

La medición empieza con el primer fotograma del cartucho, así que el logotipo de la BIOS no cuenta, y empieza de nuevo al reiniciar o cuando
pulsas `R`.

### CPU y GPU sobre la imagen

La versión corta, sin el panel. **Opciones** en el menú la pone arriba a la izquierda, arriba a la derecha, abajo a la izquierda o abajo a la
derecha, o en ninguna parte; F3 la muestra y la oculta en la última esquina elegida. Se conserva para la próxima vez.

```text
CPU  34%  máx  71%
GPU  12%  máx  40%
```

El primer número es el fotograma más cargado del último medio segundo; el segundo, el más cargado desde que empezó el cartucho (o desde `R` en la página Carga).
La línea se vuelve ámbar en cuanto un fotograma se quedó sin ciclos o se omitieron dibujos. Otras dos líneas aparecen solo cuando algo va mal del lado
de **tu ordenador**: `48 de 60 fps`, no da abasto, y `cortes de sonido: 2`, el sonido se interrumpió desde que empezó el cartucho.
Si algo parece raro, la página 4 del panel tiene los detalles. Las imágenes guardadas desde el menú no lo muestran. La página web solo tiene el panel.

## Restringir funciones

`--features` admite una lista de nombres: `open`, `restart`, `panel`, `random`, `trace`, `fullscreen`, `devices`, `debugger`, `menu`.

```sh
build/native/v32emu --features=restart,fullscreen,menu game.v32   # solo estas
build/native/v32emu --features=-debugger,-trace game.v32          # todas menos estas
```

Una función que se omite pierde su tecla y sus líneas en el menú: `open` es arrastrar y soltar y, en el menú, **Cartucho**, **Tarjeta de
memoria** y la BIOS; `panel` abarca el panel, la pausa y el avance paso a paso; `devices` las dos rotaciones con `Ctrl+Alt` y las líneas de v32io;
y así sucesivamente. Los estados guardados, las teclas, la imagen, el idioma y **Salir** se quedan en el menú diga lo que diga la lista. Las opciones de la
línea de órdenes siguen funcionando.

| para | lista | resultado |
|---|---|---|
| un aula donde los estudiantes juegan al cartucho que se les da | `-open,-debugger,-trace` | ningún otro cartucho ni tarjeta; el menú sigue teniendo estados y controles |
| un quiosco | `-menu,-open,-restart,-panel,-debugger,-trace` | sin menú; **Esc termina el programa**, igual que cerrar la ventana |

Una lista sin `-` debe nombrar `menu`, o no hay menú. Todo esto ordena un quiosco o una demostración; no es un candado.

## Ejecuciones que se repiten

### Números aleatorios y reloj fijos

El generador aleatorio de la consola empieza en 1 en cada encendido. Los juegos difieren de una ejecución a otra porque lo inicializan a partir del
reloj, o del fotograma en el que pulsas un botón. `--fixed-rng[=N]`, o F6, hace que la consola use la semilla `N` escriba lo que escriba el
programa. Con la opción, o tras un reinicio posterior a F6, el reloj empieza además en una fecha fija (año 2026, día 0,
segundo 0).

### Matemáticas del anfitrión

Por defecto, los resultados en coma flotante y el dibujo con rotación son iguales en todos los ordenadores y navegadores ([capítulo
2](02-building.es.md#opciones-de-compilación-y-determinismo)). `--host-math` los calcula con la biblioteca matemática de tu sistema y el comportamiento
de tu compilador, como hace la ConsoleLogic oficial. Úsala para comparar con una ConsoleLogic compilada en la misma máquina.

### Turbo

La consola ejecuta como mucho 250000 instrucciones por fotograma. Con `--turbo`, o **Turbo** en las Opciones del menú, son hasta 500000, y no cambia
nada más: 60 fotogramas por segundo, el mismo sonido, el mismo límite de la GPU. Un programa que no necesita más se comporta igual, salvo que
cuente ciclos él mismo. Sirve para probar si a un juego que va a tirones solo le faltan ciclos, y para programas que (aún) no son para una consola real.

Un programa que necesita turbo no va igual de bien en una consola real ni en el emulador original. Para que nadie lo olvide, el turbo no se conserva
para la próxima vez, la esquina de la imagen muestra `TURBO`, y los porcentajes siguen refiriéndose a los 250000 de una consola real: por encima
del 100 %, el programa necesita turbo. Al cambiarlo, las mediciones empiezan de nuevo. La opción `--turbo` de v32sim es otra cosa: solo llega antes
al mismo resultado.

## El depurador en la ventana

F9 detiene el programa y abre el depurador de v32sim en una zona de texto bajo la imagen. Las órdenes, sus abreviaturas y
respuestas son las de v32sim: `help`, `break`, `watch`, `step`, `next`, `finish`, `until`, `list`, `backtrace`, `locals`, `print`,
`x`, `set`, `asm`, `save`, `restore` y las demás. El [capítulo 15](15-the-debugger.es.md) lo trata a fondo.

- Mientras el programa está detenido, lo que escribes es para el depurador. Mientras se ejecuta, para el programa.
- Arriba y Abajo recuperan órdenes anteriores, PgUp y PgDn desplazan el texto, Esc borra la línea (Ctrl+Esc abre el menú), Intro en una línea vacía repite el
  último paso.
- F2 reinicia y conserva los puntos de interrupción, así que puedes atrapar algo que ocurre al mismísimo principio.
- `quit` cierra el depurador; el programa continúa.
- Los nombres y las líneas de código fuente vienen de los archivos de depuración que v32as, v32cc y v32lua escriben con `-g`, que se buscan junto al
  cartucho y en `obj/`.

Mientras el depurador está abierto, el programa se ejecuta en la CPU del depurador, con los mismos resultados, más despacio, y aun así mucho más deprisa
que la consola.

## Grabación V32TRACE

Esto es para cartuchos producidos por un traductor como SYStoV32. El grabador necesita dos archivos junto al cartucho,
`NAME.v32trace.meta` y `NAME.labels.txt`, que escribe el traductor. Entonces F7 empieza y detiene una grabación, y F8 pone un
marcador en ella; mientras tanto se muestra `REC` en la esquina. El resultado son `.trace.txt`, `.traps.txt` y `.blocks.txt`, en la
carpeta `traces/` de [tus archivos](#tus-archivos), con el nombre del cartucho y la hora, más una copia llamada `NAME_latest`.
`--v32trace=PREFIX` te deja elegir los nombres (y no hace copia `latest`).

Para un cartucho sin esos archivos, F7 solo muestra `No se graba: ...` (`Not recording: ...`). F7 graba a partir de ese momento. Si quieres una
grabación cuya línea de entrada se pueda reproducir desde el principio, usa `--v32trace`, o pulsa F2 después de F7.

## Por dentro: el menú y los archivos

El menú es `host/menu.c`, que no sabe nada del emulador, y las páginas en `host/main.c` (la sección encabezada «the
menu»). Una página son tres cosas:

```c
typedef struct {
    const char *title;                                 // in English: T() is applied when it is shown
    void (*build)(void);                               // calls menu_add() for each line
    void (*act)(int id, int turn);                     // Enter: turn 0; left and right on a MENU_TURN line: -1, 1
} menu_page;
```

`build()` se llama de nuevo en cada dibujado y en cada evento, así que una página no guarda estado propio y siempre muestra cómo están
las cosas: el **Cargar el estado** de una ranura aparece en gris porque `build` busca el archivo, no porque alguien se acordara de actualizarlo.
`menu_open()` pone una página en una pequeña pila, `menu_back()` la quita. `menu_browse()` es una página que lista una carpeta, y
`menu_capture()` espera la siguiente tecla o botón. Mientras el menú está abierto, `SDL_AppIterate` no ejecuta fotogramas. Para añadir una línea, añade
un `menu_add()` al `build` de una página y un caso a su `act`, y su texto a `host/lang.c` ([capítulo 18](18-translating.es.md)).

La marca `let_up` de `main.c` es lo que impide que un Intro mantenido llegue al juego: `menu_left()` la activa, e `input()` no pasa nada
hasta que todas las teclas y botones asignados estén sueltos.

`host/files.c` responde dónde están las cosas: la carpeta del usuario, la búsqueda de una BIOS (`files_bios`), la tarjeta de un cartucho
(`files_card`, `files_usable_card`) y los ajustes, que se escriben en `settings.new` y después se renombra sobre el archivo antiguo.
La página web no lo usa; guarda las tarjetas en el navegador ([capítulo 9](09-inside-the-page.es.md#las-tarjetas-de-memoria-en-indexeddb)). Una
tarjeta se cambia con `v32_change_card()`, en `core/v32core.c` de v32sim, que descarga la antigua, carga la nueva y fija
`MEM_Connected`.

## Pruébalo

1. Arranca cualquier cartucho con `--panel`, pulsa `4` y observa CPU % mientras juegas. Pulsa `R` y fíjate en cómo el máximo baja hasta el
   nivel actual.
2. Pulsa `P`, después `1`, después `I` unas cuantas veces. El desensamblado baja una instrucción cada vez, y los registros que escribió esa
   instrucción se ponen amarillos. `N` avanza un fotograma entero.
3. Pulsa F9, escribe `backtrace` y después `continue`. La zona de texto muestra dónde estaba el programa, y el juego sigue.
4. Pulsa Esc, guarda el estado en la ranura 1, sigue jugando y cárgalo. Después mira en `~/.local/v32emu/states/`.
5. Ejecuta `V32EMU_HOME=/tmp/h v32emu -B StubBios.v32 game.v32`, sal y compara `/tmp/h/cards/game.memc` con el archivo que crea la
   orden de más arriba (`cmp`). Para un juego que no guarda nada al arrancar, son iguales.
6. Arranca con `--v32kbd` y pulsa F2: nada se reinicia, porque la tecla fue al programa. `Ctrl+Alt+F2` reinicia, y
   `Ctrl+Esc` abre el menú.

Anterior: [Compilar el programa de escritorio](02-building.es.md) · Arriba: [Índice](README.es.md) · Siguiente: [El programa sin interfaz y las pruebas](04-headless-and-tests.es.md)
