[English](03-using-the-desktop-program.md) | **Español** | [Français](03-using-the-desktop-program.fr.md)

# 3. Usar el programa de escritorio

Este capítulo es el manual de `v32emu`, el programa de ventana: cómo arrancarlo, sus opciones y teclas, dónde guarda los archivos,
los mandos y los dispositivos adicionales, el panel de depuración, el depurador y el grabador. La mayor parte se aplica también a la página web,
que es el mismo código; donde la página difiere, los capítulos [7](07-building-for-the-web.es.md) a [9](09-inside-the-page.es.md) dicen
cómo.

En Linux, bajo un servidor X virtual (Xvfb), con pulsaciones de teclas simuladas, se probaron el panel, el depurador, la tecla del grabador, el
dispositivo de teclado, los textos en español y una tarjeta de memoria nueva. El resto está tomado de `host/*.c`. No se probaron mandos reales,
un ratón real, arrastrar y soltar, el sonido, macOS ni Windows.

## Contenido

- [Arrancarlo](#arrancarlo)
  - [La BIOS](#la-bios)
  - [Todas las opciones](#todas-las-opciones)
  - [Idioma](#idioma)
- [Teclas](#teclas)
- [Cargar archivos](#cargar-archivos)
- [Tarjetas de memoria](#tarjetas-de-memoria)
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
- [El depurador en la ventana](#el-depurador-en-la-ventana)
- [Grabación V32TRACE](#grabación-v32trace)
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
aparecen durante seis segundos al pie de la imagen.

### La BIOS

Vircon32 no hace nada sin una BIOS. El programa toma la primera de estas:

1. `-B FILE`
2. la variable de entorno `V32BIOS`
3. `StandardBios.v32` en el directorio del propio programa (no en el directorio actual)

No hay nada instalado junto a un programa recién compilado, así que o copias tu `StandardBios.v32` a `build/native/`, o defines

```sh
export V32BIOS=$HOME/projects/v32sim/bios/StubBios.v32
```

StubBios no muestra logotipo, así que el cartucho empieza de inmediato. Sin ninguna BIOS la ventana dice
`Sin BIOS: usa -B, o suelta StandardBios.v32 sobre la ventana` (en inglés, `No BIOS: use -B, or drop StandardBios.v32 on the window`). En ese caso se descarta un cartucho indicado en la línea de órdenes:
suelta la BIOS y después el cartucho.

### Todas las opciones

| opción | significado |
|---|---|
| `-B FILE` | la BIOS |
| `-M FILE` | la tarjeta de memoria, en lugar de la propia de cada cartucho. Se crea si no existe |
| `--panel` | arrancar con el panel de depuración abierto |
| `--features=LIST` | permitir solo algunas cosas ([más abajo](#restringir-funciones)) |
| `--fixed-rng[=N]` | los mismos números aleatorios (semilla `N`, por defecto 1) y el mismo reloj en cada ejecución |
| `--host-math` | instrucciones de coma flotante como las hace este ordenador |
| `--v32kbd[=PORT]` | un teclado v32io en el puerto de mando `PORT`, de 0 a 3, por defecto 2 |
| `--v32mouse[=PORT]` | un ratón v32io en el puerto `PORT`, por defecto 3 |
| `--mouse-counts=N` | cuánto se mueve el ratón real para un paso del v32mouse, de 1 a 16, por defecto 2 |
| `--v32dev-host=N=SPEC` | un dispositivo de almacenamiento o serie en el canal `N` de v32dev, de 0 a 3 |
| `--v32trace[=PREFIX]` | grabar desde el principio |
| `--v32trace-meta=FILE`, `--v32trace-labels=FILE` | dónde están los dos archivos de entrada del grabador |
| `--v32trace-norestart`, `--v32trace-continue` | qué hace el grabador ante una trampa |
| `--lang=en\|es\|fr` | el idioma de los textos propios de v32emu |
| un nombre que no empieza por `-` | el cartucho |

No hay una opción `--help` como tal: cualquier opción que el programa no conozca, `--help` incluida, imprime el texto de uso y sale
con estado 1.

### Idioma

Los textos propios de v32emu (los avisos, el panel, el texto de uso) existen en inglés, español y francés. La elección es, por orden:
`--lang=es`, la variable de entorno `V32EMU_LANG`, los idiomas que el sistema operativo dice que prefieres (el primero de ellos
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
| F2 | reiniciar (apagar y encender) |
| F6 | activar y desactivar los números aleatorios fijos |
| F7, F8 | activar y desactivar la grabación; poner un marcador |
| F9 | depurador: detener, o continuar |
| F10, Shift+F10, Ctrl+F10 | depurador: `next`, `step`, `finish` |
| F11 | activar y desactivar la pantalla completa |
| Ctrl+Alt+K, Ctrl+Alt+M | pasar el v32kbd o el v32mouse al puerto siguiente |
| Esc | salir |
| con el panel abierto: 1 a 4 | elegir la página |
| con el panel abierto: P, y después N o I | pausar; en pausa, un fotograma o una instrucción |

Las teclas del mando se toman por posición (*scancodes* de SDL: la tecla física, sea cual sea la letra que tu distribución imprima en ella), así que
en un teclado francés AZERTY el botón B es la tecla marcada con W.

## Cargar archivos

Se puede soltar un cartucho o una BIOS sobre la ventana. El programa los distingue por sus ocho primeros bytes (`V32-BIOS`),
no por el nombre. En ambos casos la consola se enciende de nuevo con el archivo nuevo. Un cartucho que no se pueda usar se retira,
y se muestra el motivo.

## Tarjetas de memoria

Sin `-M`, cada cartucho recibe su propia tarjeta, con el nombre del archivo del cartucho (`game.v32` recibe `game.memc`), en el
directorio que SDL asigna a una aplicación para sus datos. En Linux:

```text
~/.local/share/v32tools/v32emu/game.memc
```

(`$XDG_DATA_HOME` cambia el comienzo de esa ruta. En macOS y Windows SDL usa los lugares habituales de esos sistemas; no se
ha probado). La tarjeta se crea en blanco la primera vez y se escribe a medida que el programa guarda, al final del fotograma.

> [!IMPORTANT]
> La tarjeta se elige **solo por el nombre del archivo**. Dos cartuchos distintos que se llamen ambos `game.v32`, como las entregas
> de dos estudiantes, comparten una tarjeta. Usa `-M` para mantenerlas separadas.

`-M card.memc` usa un solo archivo para lo que se cargue, y lo crea si no está. Una tarjeta en blanco son los ocho bytes
`V32-MEMC` seguidos de 1 MiB de ceros, así que un script también puede crear una:

```sh
{ printf 'V32-MEMC'; head -c 1048576 /dev/zero; } > card.memc
```

## Mandos

El mando 1 está siempre conectado y responde siempre al teclado (salvo que un v32kbd haya tomado el teclado). Los mandos físicos que
SDL reconoce toman los mandos 1 a 4 en el orden en que se encuentran, así que el primero comparte el mando 1 con las teclas. Al desenchufar
uno se desconecta su mando, salvo el mando 1. Un aviso indica el puerto y el nombre del mando físico.

Los botones se asignan **por posición**, como en un mando de SNES, no por las letras impresas en tu mando:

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
**izquierdos** mantenidos (`Ctrl+Alt+F2`, `` Ctrl+Alt+` ``, `Ctrl+Alt+P`), o en pausa. Los caracteres tecleados siguen la distribución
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

Bajo la tabla: el número de fotogramas medidos; los **WAIT perdidos** (*missed WAIT*), fotogramas que se quedaron sin ciclos antes de que el programa ejecutara
`WAIT`, es decir, su lógica tardó más de 1/60 de segundo; los **dibujos omitidos** (*dropped draws*), fotogramas en los que se agotó el presupuesto de la GPU y se descartaron órdenes
de dibujo; los fotogramas en los que se dieron los picos de CPU y GPU; el número de fotograma y la frecuencia de fotogramas del anfitrión; y
el número de borrados de pantalla y cambios de textura del último fotograma.

La medición empieza con el primer fotograma del cartucho, así que el logotipo de la BIOS no cuenta, y empieza de nuevo al reiniciar o cuando
pulsas `R`.

## Restringir funciones

`--features` admite una lista de nombres: `open`, `restart`, `panel`, `random`, `trace`, `fullscreen`, `devices`, `debugger`.

```sh
build/native/v32emu --features=restart,fullscreen game.v32        # solo estas
build/native/v32emu --features=-debugger,-trace game.v32          # todas menos estas
```

Una función que se omite pierde su tecla: `open` es arrastrar y soltar, `panel` abarca el panel, la pausa y el avance paso a paso, `devices` las dos
rotaciones con `Ctrl+Alt`, y así sucesivamente. Las opciones de la línea de órdenes siguen funcionando. Ordena un quiosco o una demostración; no es un candado.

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

## El depurador en la ventana

F9 detiene el programa y abre el depurador de v32sim en una zona de texto bajo la imagen. Las órdenes, sus abreviaturas y
respuestas son las de v32sim: `help`, `break`, `watch`, `step`, `next`, `finish`, `until`, `list`, `backtrace`, `locals`, `print`,
`x`, `set`, `asm`, `save`, `restore` y las demás. El [capítulo 15](15-the-debugger.es.md) lo trata a fondo.

- Mientras el programa está detenido, lo que escribes es para el depurador. Mientras se ejecuta, para el programa.
- Arriba y Abajo recuperan órdenes anteriores, PgUp y PgDn desplazan el texto, Esc borra la línea, Intro en una línea vacía repite el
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
marcador en ella; mientras tanto se muestra `REC` en la esquina. El resultado son `.trace.txt`, `.traps.txt` y `.blocks.txt`, en el
directorio `Traces/` junto a las tarjetas de memoria, con el nombre del cartucho y la hora, más una copia llamada `NAME_latest`.
`--v32trace=PREFIX` te deja elegir los nombres (y no hace copia `latest`).

Para un cartucho sin esos archivos, F7 solo muestra `No se graba: ...` (`Not recording: ...`). F7 graba a partir de ese momento. Si quieres una
grabación cuya línea de entrada se pueda reproducir desde el principio, usa `--v32trace`, o pulsa F2 después de F7.

## Pruébalo

1. Arranca cualquier cartucho con `--panel`, pulsa `4` y observa CPU % mientras juegas. Pulsa `R` y fíjate en cómo el máximo baja hasta el
   nivel actual.
2. Pulsa `P`, después `1`, después `I` unas cuantas veces. El desensamblado baja una instrucción cada vez, y los registros que escribió esa
   instrucción se ponen amarillos. `N` avanza un fotograma entero.
3. Pulsa F9, escribe `backtrace` y después `continue`. La zona de texto muestra dónde estaba el programa, y el juego sigue.
4. Ejecuta `build/native/v32emu --lang=es --panel game.v32`. Los nombres de las páginas y las cifras de carga están en español.
5. Arranca con `-M new.memc`. El archivo aparece, con 1048584 bytes; compáralo con el que crea la orden de más arriba (`cmp`).
6. Arranca con `--v32kbd` y pulsa F2: nada se reinicia, porque la tecla fue al programa. `Ctrl+Alt+F2` reinicia.

Anterior: [Compilar el programa de escritorio](02-building.es.md) · Arriba: [Índice](README.es.md) · Siguiente: [El programa sin interfaz y las pruebas](04-headless-and-tests.es.md)
