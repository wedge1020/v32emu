[English](14-sound.md) | **Español** | [Français](14-sound.fr.md)

# 14. Los editores de sonido y los decodificadores

El IDE tiene dos editores de sonido: uno para música y efectos escritos como notas (archivos `.tone`, para la biblioteca V32SYNTH) y otro
para grabaciones. Este capítulo muestra cómo trabajar con los dos y después cómo están hechos: los decodificadores en C compilados para el navegador,
cómo un navegador reproduce y graba sonido, cómo se dibuja la forma de onda, el formato `VSND` y sus puntos de bucle, y qué hay que tocar para
añadir un decodificador.

El hardware de sonido de la consola está descrito en [v32ref](https://github.com/wedge1020/v32ref); el formato `.tone`, en
[V32SYNTH.md](https://github.com/wedge1020/v32lua/blob/main/doc/V32SYNTH.md), del proyecto v32lua.

## Contenido

- [El editor de música](#el-editor-de-música)
  - [Canciones, efectos e instrumentos](#canciones-efectos-e-instrumentos)
  - [El rollo de piano](#el-rollo-de-piano)
  - [MML, MIDI y WAV](#mml-midi-y-wav)
- [El editor de sonido](#el-editor-de-sonido)
  - [Seleccionar y editar](#seleccionar-y-editar)
  - [Grabar](#grabar)
  - [Puntos de bucle](#puntos-de-bucle)
- [Cómo está hecho](#cómo-está-hecho)
  - [Un solo módulo de WebAssembly](#un-solo-módulo-de-webassembly)
  - [Qué decodificador lee qué](#qué-decodificador-lee-qué)
  - [A 44100 Hz estéreo](#a-44100-hz-estéreo)
  - [Por qué no el decodificador del navegador](#por-qué-no-el-decodificador-del-navegador)
  - [El texto es la verdad](#el-texto-es-la-verdad)
  - [Reproducir y planificar](#reproducir-y-planificar)
  - [Dibujar la forma de onda](#dibujar-la-forma-de-onda)
- [El archivo VSND](#el-archivo-vsnd)
- [Un caso de estudio: una longitud errónea en una cabecera](#un-caso-de-estudio-una-longitud-errónea-en-una-cabecera)
- [Los otros formatos: media.js](#los-otros-formatos-mediajs)
- [Añadir un decodificador](#añadir-un-decodificador)
- [Pruébalo](#pruébalo)

## El editor de música

Un clic en un archivo `.tone` lo abre; **+** con un nombre terminado en `.tone` crea una pequeña canción inicial con cuatro instrumentos, una
canción y dos efectos. El archivo es el que aceptan `#tone` (C, C++, C#, BASIC), `--#tone` (Lua) y `%tone` (ensamblador).

### Canciones, efectos e instrumentos

La lista de la izquierda tiene canciones, efectos e instrumentos, cada uno con un botón **+**. Elige uno y el lado derecho lo muestra.

Un **instrumento** tiene una onda (17, desde `sine` y `square` hasta `flute` y `choir`), un volumen, una envolvente (ataque,
caída, sostenido, relajación, en fotogramas de 1/60 s), vibrato, deslizamiento, desafinación, un tono fijo opcional (para la percusión) y un arpegio.
Las imágenes pequeñas muestran un periodo de la onda y la forma de la envolvente. El teclado que hay debajo toca el instrumento;
también lo hacen las teclas `Z S X D C V G B H N J M ,` del ordenador (una octava) y `Q 2 W 3 E R 5 T 6 Y 7 U I` (la de encima).

Una **canción** tiene hasta 8 canales, un tempo y puede ir en bucle. Un **efecto** de sonido (`sfx`) es una canción corta que no va en bucle.
**Tocar** (o Espacio) empieza en el cursor; haz clic en la regla para moverlo. **Bucle** repite la reproducción. `M` y `S`, junto a cada
canal, lo silencian o lo tocan solo. La línea que hay encima de la lista dice cuánto dura la canción y cuántos bytes ocupa en el
cartucho, y avisa cuando la mezcla es demasiado fuerte y se desborda, o cuando los canales de una canción en bucle tienen longitudes distintas.

### El rollo de piano

El *rollo de piano* (*piano roll*) es una rejilla: el tiempo hacia la derecha, el tono hacia arriba, una barra por cada nota.

| | |
|---|---|
| clic en un espacio vacío | añadir una nota de la duración elegida en **Nota**, sobre la **Rejilla** |
| arrastrar una nota | moverla en tiempo y en tono |
| arrastrar su extremo derecho | cambiar su duración |
| arrastrar sobre un espacio vacío | seleccionar las notas de un recuadro; Mayús+clic añade o quita una |
| Supr, Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+A | borrar, copiar, cortar, pegar en el cursor, seleccionar el canal |
| flechas; Mayús+arriba o abajo | mover la selección un paso de rejilla o un semitono; una octava |
| Ctrl+rueda, **+**, **-** | zoom en el tiempo |

Un canal cuyas notas pertenecen todas a instrumentos de tono fijo se muestra como una tira en la parte de abajo, como percusión.

### MML, MIDI y WAV

La otra vista muestra cada canal como su texto en **MML** (*Music Macro Language*), por ejemplo `@lead l8 o5 q7 e g >c< g`. Puedes
escribir ahí; los errores se muestran debajo de la línea, tal como los comunica el analizador de la biblioteca de C.

El rollo edita notas, y MML puede decir más de lo que un rollo puede mostrar: repeticiones `[...]4`, ligaduras, cambios de tempo, cuánto suena cada nota. La primera vez
que editas en el rollo un canal así, el editor pregunta antes de **reescribirlo**, lo que significa sustituir el texto del canal por una
forma sencilla de las mismas notas. Solo se reescriben las líneas que cambian; los comentarios y el espaciado se conservan.

Un archivo `.mid` no necesita que haya antes un `.tone`: **+** tiene *Música de un archivo MIDI…*, y uno que se suelta sobre la página o se elige con **Importar…** también se convierte en música.
**Importar MIDI** convierte un archivo `.mid` en canciones e instrumentos (como máximo 64 instrumentos en un archivo). Cuenta con tener que afinar después
los volúmenes y los instrumentos. **Guardar WAV** genera una vez la canción elegida, en un archivo estéreo de 16 bits a 44100 Hz, dentro del proyecto.
**Texto** abre el archivo `.tone` en el editor de texto; un clic en el archivo de la lista devuelve el editor de música.

Cada canal MIDI recibe su propio instrumento y, mientras alcancen los 8 canales de una canción, un canal propio: primero la percusión y el
bajo, después los que más tocan. Donde suenan más de 8 notas a la vez, se omiten primero las notas interiores de los acordes y la percusión
menor; el editor avisa, y los comentarios sobre la canción cuentan las notas de cada canal MIDI. Algunos archivos hechos para Windows 3.x
contienen la misma pieza dos veces, en los canales 1 a 10 y 13 a 16; la segunda se omite. Donde el archivo cambia de tempo, cada canal recibe
una orden `t` (`t90`), en la cuadrícula de semicorcheas; un ritardando lento puede producir muchas.

## El editor de sonido

Un clic en un archivo `.wav`, `.ogg`, `.mp3`, `.flac`, `.aiff` o de otro tipo de sonido lo abre; **+** con un nombre `.wav` crea una décima de
segundo de silencio. Las posiciones son *muestras* (*samples*) tal como las cuenta la consola: un par izquierda y derecha, 44100 por segundo.

Un `.wav` que edites se guarda como estéreo de 16 bits a 44100 Hz, unos 0,4 segundos después de cada cambio. Un archivo de otro tipo se queda como
está: el editor pregunta, y el resultado pasa a ser un `.wav` nuevo junto a él, y tú cambias el nombre en tu programa.

### Seleccionar y editar

Arrastra sobre la forma de onda para seleccionar; Mayús+clic amplía; el doble clic lo selecciona todo. Los cuatro campos que hay debajo dan la selección en
segundos y en muestras. Sin selección, la mayoría de las operaciones actúan sobre el sonido entero.

| Grupo | Botones |
|---|---|
| trozos | **Recortar** (conservar solo la selección), Borrar, Cortar, Copiar, Pegar |
| forma | Silencio, Fundido de entrada, Fundido de salida, Normalizar (la muestra más fuerte a -1 dB), Invertir, Mono |
| extremos | **Quitar silencios** (corta lo que esté por debajo de -50 dB en los dos extremos), **Suavizar extremos** (fundidos de 5 ms, contra los chasquidos) |
| nivel y velocidad | **Volumen %**, **Velocidad %** (el tono cambia con ella), **Silencio (s)** insertado en el cursor |

Teclas: Espacio toca o para, `+` y `-` hacen zoom, Inicio y Fin saltan, las flechas mueven el cursor (con Mayús seleccionan), Supr,
Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+Z, Ctrl+Y. La rueda hace zoom; Mayús+rueda desplaza. La línea de abajo muestra el formato
original, la longitud, el tamaño en el cartucho (4 bytes por muestra) y el nivel de pico de la selección.

### Grabar

**Grabar** toma el micrófono e inserta en el cursor lo que oye (con una selección, al principio de ella); 5 minutos como máximo.
El navegador pide permiso primero. Solo da el micrófono a una página en un *contexto seguro* (*secure context*): una página de `https://`, o de
`localhost`. Desde un servidor `http://` corriente, el botón te lo dice ([capítulo 8](08-deploying.es.md)). La cancelación de eco, la supresión
de ruido y la ganancia automática están desactivadas.

### Puntos de bucle

**Bucle aquí** muestra, y copia en el portapapeles, el código que hace de la selección la parte del sonido que se repite. Para las muestras
1000 a 1999 de `engine.wav` en un proyecto en C:

```c
// engine.wav: repeats samples 1000 to 1999 (1000 samples)
// The console goes back to the sample after the loop start, so the start given is one before.
// Give it this sound's number; call it before playing the sound.
#include "audio.h"

void set_loop_engine( int sound )
{
    select_sound( sound );
    set_sound_loop( true );
    set_sound_loop_start( 999 );
    set_sound_loop_end( 1999 );
}
```

Fíjate en el 999. La consola reproduce hasta `LoopEnd` incluido, y después continúa con la muestra **siguiente** a `LoopStart`: el
bucle tiene `LoopEnd - LoopStart` muestras. Se ve en el código de la consola (`core/spu.c` de v32sim), que lleva una
posición que se pasa del final a `loopstart + fmod(position - loopstart, loopend - loopstart)`. El único caso que no se puede expresar
es un bucle desde la muestra 0: entonces la muestra 0 solo se oye la primera vez. El código se escribe en el lenguaje del proyecto (C,
C#, BASIC, Lua o ensamblador).

## Cómo está hecho

### Un solo módulo de WebAssembly

[`ide/audio/audio.c`](../ide/audio/audio.c) es un archivo de C corriente que incluye cuatro decodificadores como código fuente (`dr_wav.h`,
`dr_mp3.h` y `dr_flac.h`, de David Reid, y `stb_vorbis.c`, de Sean Barrett, todos de dominio público o MIT-0), y se compila junto
con `v32synth.c`, del proyecto v32lua:

```makefile
$(I)/v32sound.js: ide/audio/audio.c $(wildcard ide/audio/*) $(V32LUA)/src/v32synth.c | $(I)
	$(EMCC) -O3 -w -ffp-contract=off -Iide/audio -I$(V32LUA)/inc ... -sFILESYSTEM=0 ... -sEXPORT_NAME=V32SOUND ...
```

El resultado es un *módulo de WebAssembly*, código compilado para la máquina virtual del navegador, más un poco de JavaScript para cargarlo
([capítulo 6](06-emscripten.es.md)). Una *instancia* suya es como un proceso con una memoria plana propia; JavaScript no puede pasarle
un puntero a sus propios datos. Por eso [`ide/audio.js`](../ide/audio.js) copia la entrada en la memoria del módulo con el
`malloc` del módulo, llama a una función de C (`_audio_decode`) y vuelve a copiar fuera las muestras. Los resultados se quedan en buffers estáticos hasta
la siguiente llamada.

`-ffp-contract=off` impide que el compilador funda una multiplicación y una suma en una sola instrucción con otro redondeo, de modo
que el mismo código fuente dé las mismas muestras se compile donde se compile.

La parte del módulo que se ocupa de `.tone` tiene tres puntos de entrada: `tone_check` (analizar; describir las canciones en JSON, o dar la línea del
error), `tone_render` (las muestras de una canción) y `tone_midi`. Como son el `v32synth.c` de v32lua, el IDE acepta lo que
acepta el compilador y genera lo que genera `v32tone render`; [`tests/audio.js`](../tests/audio.js) compara los dos byte a
byte. El sonido que el reproductor del cartucho produce en el procesador de sonido de la consola es una segunda implementación, que según el documento de
V32SYNTH coincide con esta generación con una diferencia de unas pocas unidades de muestra.

### Qué decodificador lee qué

`audio_decode()` mira los primeros bytes, no el nombre del archivo:

| Primeros bytes | Decodificador | Qué abarca |
|---|---|---|
| `RIFF`, `RF64`, `riff`, `RIFX`, `FORM` | dr_wav | WAV, RF64, Wave64, AIFF: PCM de 8 a 64 bits, coma flotante, ley A, ley u, ADPCM de Microsoft e IMA |
| `RIFF` con compresión `0x55` | dr_mp3 | un flujo MP3 envuelto en un archivo WAV |
| `OggS` | stb_vorbis | Ogg Vorbis (aquí se rechaza un archivo Ogg con Opus) |
| `fLaC` | dr_flac | FLAC |
| `ID3` o una cabecera de trama MPEG | dr_mp3 | MP3 |

Responde con un número de pares de muestras, o `-1`. Un texto de error vacío significa entonces «no es de los míos», y quien llama intenta
otra vía.

### A 44100 Hz estéreo

Los decodificadores dan números en coma flotante a la frecuencia y con el número de canales del archivo. Siguen dos pasos. `mix()` reduce más de dos canales a dos
(el central a 0.7071 en los dos lados, los pares traseros y laterales a su lado). `to_console()` remuestrea con un filtro *sinc
con ventana*, 16 cruces por cero a cada lado bajo una ventana de Blackman, con el corte por debajo de la menor de las dos frecuencias para que bajar
la frecuencia no produzca *aliasing*; a 44100 Hz, copia. Después, cada valor se redondea a 16 bits y se recorta.

Hay un caso que no pasa por este módulo. Al compilar, `sound()`, en [`ide/build.js`](../ide/build.js), toma un WAV PCM de 16,
24 o 32 bits a 44100 Hz con uno o dos canales muestra a muestra, como hace `wav2vircon`: conserva los 16 bits superiores y
copia el mono a los dos lados.

### Por qué no el decodificador del navegador

Los navegadores tienen `decodeAudioData`, que decodifica un archivo a números en coma flotante. Dos cosas lo hacen inadecuado para construir un cartucho. El
resultado depende del navegador: qué formatos conoce, qué decodificador usa, cómo trata el relleno que añade un codificador de MP3.
Y remuestrea a la frecuencia del *contexto de audio* en el que se le llama. Comparado aquí, en Chromium 159, con un contexto a
44100 Hz, el canal izquierdo frente a lo que da `audio.c` para los mismos archivos de un segundo:

| Archivo | pares de `audio.c` | pares de Chromium | Muestras que difieren | Mayor diferencia |
|---|---|---|---|---|
| WAV PCM de 16 bits, 44100 Hz | 44100 | 44100 | 0 | 0 |
| MP3 | 44100 | 44100 | 62 | 1 |
| Ogg Vorbis | 44100 | 43972 | 3499 | 1 |
| WAV PCM de 16 bits, 48000 Hz | 44100 | 44099 | 2576 | 6 |

Las diferencias son pequeñas, y bastan: el mismo proyecto daría un cartucho distinto en otro navegador, y distinto
del de las herramientas de línea de órdenes. El navegador se usa solo como último recurso, para un formato que ninguna otra cosa de aquí
lea.

### El texto es la verdad

[`ide/tone.js`](../ide/tone.js) está en dos mitades. La primera no tiene ninguna página dentro: funciones que toman el texto de un archivo `.tone`
y devuelven un texto nuevo (`setChannel`, `setNotes`, `setKey`, `rename`, `addInstrument`, ...), cada una reescribiendo solo las líneas que
debe. El editor guarda el texto, lo vuelve a analizar después de cada cambio, y su deshacer es una pila de textos enteros. No hay un
modelo aparte que pueda desajustarse respecto al archivo, y un cambio que escribas en otra vista aparece en el rollo.

Para dibujar y editar notas, esta mitad lee ella misma el MML, en JavaScript: un segundo analizador junto al de C. Trabaja en *tics*
(valores de nota exactos; una redonda son 322560) y convierte a fotogramas solo para mostrar, de modo que las ediciones repetidas no
acumulan redondeos. `tests/tone_page.py` comprueba que sus eventos son iguales a los del analizador de C.

### Reproducir y planificar

La interfaz **Web Audio** es el sistema de sonido del navegador: un `AudioContext` es un dispositivo de audio abierto con su propio reloj, un
`AudioBuffer` es un bloque de muestras, y un *nodo fuente* reproduce un buffer, conectado a la salida. Los dos editores generan primero y
después entregan un buffer al navegador:

```js
const s = c.createBufferSource(); s.buffer = b;
if (loop) { s.loop = true; s.loopStart = loop[0]; s.loopEnd = loop[1]; }
s.connect(c.destination); s.start(0, at); return s;
```

El navegador lo reproduce en su propio hilo; la página no va suministrando muestras. La posición del cursor se calcula a partir del
reloj del contexto (`ctx.currentTime` menos la hora del comienzo). Una canción en bucle se genera dos veces seguidas y se repite la segunda
pasada, de modo que las colas de las notas se prolonguen más allá del punto de bucle como en la consola. Cuando editas mientras suena,
`rerender()` vuelve a generar tras 180 ms y cambia el buffer en la posición actual.

Los navegadores mantienen una página en silencio hasta que el usuario ha hecho clic o escrito en ella, así que un contexto que esté `suspended` se reanuda con un clic.

### Dibujar la forma de onda

Un canvas ([capítulo 13](13-textures.es.md#las-capas-de-canvas)) se repinta con una línea vertical por cada columna de píxeles, desde el valor
más bajo hasta el más alto de las muestras de esa columna. Leer millones de muestras en cada repintado sería demasiado lento, así que `build()`, en
[`ide/wave.js`](../ide/wave.js), mantiene una *pirámide*: el mínimo y el máximo de cada bloque de 64, 512, 4096 y 32768 muestras.
`range()` cubre una columna con los bloques más grandes que quepan. Una edición reconstruye solo los bloques que ha tocado. Con un zoom de más de una
muestra por píxel, las muestras se unen con líneas, y más adentro cada una recibe un punto.

Las muestras viven en un solo `Int16Array` (izquierda, derecha, izquierda, ...). Las operaciones son funciones puras que devuelven vectores nuevos; el deshacer guarda
el tramo sustituido (como máximo 100 pasos o 200 millones de bytes).

La grabación usa `getUserMedia` para el flujo del micrófono y un **AudioWorklet**, un pequeño script que se ejecuta en el hilo de audio
y envía a la página cada bloque de entrada. Donde eso no es posible, se usa una interfaz más antigua (`ScriptProcessor`).
La toma se remuestrea si el dispositivo funciona a otra frecuencia.

## El archivo VSND

| Desplazamiento | Tamaño | Contenido |
|---|---|---|
| 0 | 8 | `V32-VSND` |
| 8 | 4 | número de pares de muestras, 32 bits *little-endian* |
| 12 | 4 x pares | izquierda, derecha: 16 bits con signo *little-endian* cada una |

El comienzo de un segundo de un tono de 440 Hz, tal como lo empaqueta el constructor:

```text
5633322d56534e4444ac000000000000
b500b500690169011d021d02 ...
```
Un archivo `.vsnd` del proyecto va al cartucho tal como está. El editor de sonidos lo abre y lo vuelve a guardar como `.vsnd`.


`0x0000ac44` es 44100. El primer par es silencio, el siguiente es 181 en los dos lados. El archivo no contiene información de bucle: los
puntos de bucle los fija el programa, a través de los puertos del procesador de sonido.

## Un caso de estudio: una longitud errónea en una cabecera

ADPCM almacena el sonido en bloques, y normalmente solo una parte del último bloque es sonido. Por eso un archivo WAV lleva un bloque (*chunk*) `fact`
con el número real de muestras. Algunos programas escriben ahí un número erróneo; en estéreo, la mitad. `tests/sounds.sh` crea un
archivo así, `ima_wrongfact.wav`: un segundo de IMA ADPCM estéreo con `fact` parcheado a 22050.

Un pequeño programa que lo abra solo con `dr_wav.h` informa:

```text
totalPCMFrameCount 22050
frames read: 22050
```

dr_wav se cree la cabecera, y la mitad del sonido desaparece sin ningún error. El arreglo está en `audio_decode()`, después de
`drwav_init_memory`. Calcula cuántas muestras pueden contener los bloques del bloque de datos, y acepta el número de la cabecera solo si
termina dentro del último bloque, como hace FFmpeg:

```c
int each = w.translatedFormatTag == 0x11 ? (w.fmt.blockAlign - 4 * channels) * 2 / channels + 1 : ...
...
if (w.totalPCMFrameCount > whole || w.totalPCMFrameCount + each <= whole) w.totalPCMFrameCount = whole;
```

En el archivo de prueba, el bloque es de 1024 bytes, `each` es 1017 y hay 44 bloques: `whole` es 44748. 22050 queda muy lejos del
último bloque, así que se usa 44748: el segundo completo, más el relleno del último bloque, ya que la longitud real (44100) ya no se
conoce.

La lección para un decodificador tuyo: la longitud de una cabecera es una afirmación. Contrástala con el tamaño de los datos, y crea un archivo
de prueba que mienta. Unas líneas más abajo hay un caso parecido: un programa que escribe WAV en una tubería no puede volver atrás para rellenar la
longitud, así que el decodificador lee por trozos hasta que no quede más, en lugar de reservar lo que dice la cabecera.

## Los otros formatos: media.js

Opus, M4A/AAC, Windows Media, AU y VOC los lee **MEDIAtoVIRCON**, compilado a WebAssembly con partes de FFmpeg (LGPL),
en el archivo `media.js`. Es opcional al construir (`FFMPEG_WEB` y `MEDIACONV`,
[capítulo 10](10-the-ide.es.md)), y una página lo carga solo cuando un archivo lo necesita. En el editor de sonido, `sounds()`, en `ide/ide.js`,
envuelve a `decode`: si `audio.c` no conoce el formato, pide al worker del IDE que convierta el archivo a `VSND`. Sin
`media.js`, se prueba `decodeAudioData`; un fallo dice de qué tipo parece ser el archivo (también cuando es una página web o un puntero de Git
LFS guardado con el nombre de un sonido).

## Añadir un decodificador

Supón un formato que no lean ni `audio.c` ni MEDIAtoVIRCON. Si lo lee FFmpeg, lo más barato es activarlo en
`tools/ffmpeg-web.sh` y comprobar que MEDIAtoVIRCON lo acepta. Para un decodificador en `audio.c`:

| Archivo | Qué hacer |
|---|---|
| `ide/audio/` | añadir el código fuente del decodificador; mejor un solo archivo, sin dependencias, con una licencia compatible con BSD |
| `ide/audio/audio.c` | incluirlo; añadir en `audio_decode()` una rama que reconozca el archivo por sus primeros bytes y fije `f` (números en coma flotante entrelazados), `n`, `channels`, `rate` y `kind`. La mezcla y el remuestreo vienen solos |
| `ide/audio.js` | un mensaje de error nuevo va en `said()`, para que se pueda traducir |
| `ide/build.js` | añadir la extensión a la lista de clases de sonido de `build()` (donde se llama a `resources(def.sounds, ...)`) y al patrón de `conversions()`; `soundKind()` nombra los archivos que se rechazan |
| `ide/ide.js` | añadirla al patrón `opaque` (no es un archivo de texto) y a `studios.wave.files` (se abre en el editor de sonido) |
| `tests/sounds.sh`, `tests/audio.js` | crear un archivo del formato, y uno que deba rechazarse; comprobar longitud, nivel y ruido |

`make ide` reconstruye `v32sound.js` cuando cambia algo en `ide/audio/`. Después:

```sh
sh tests/sounds.sh /tmp/sounds          # necesita ffmpeg
node tests/audio.js build/ide /tmp/sounds ../v32lua
```

```text
ok    ima.wav: WAV 4 bit IMA ADPCM, 44100 Hz, 44100 samples, level 4082, rest 19.4
ok    ima_wrongfact.wav: WAV 4 bit IMA ADPCM, 44100 Hz, 44748 samples, level 2886, rest 13.5
ok    mp3_in.wav: MP3, 44100 Hz, 46080 samples, level 3891, rest 1.3
ok    t.ogg: Ogg Vorbis, 44100 Hz, 44100 samples, level 4119, rest 23.8
ok    t.opus: refused ()
...
ok    tone: theme as v32tone renders it (14.6 s, in 99 ms)
```

`level` es la intensidad del tono de 440 Hz encontrado; `rest`, lo demás que hay en la señal.

## Pruébalo

1. Crea `tunes.tone` con **+**, toca la canción `theme` y después añade una nota en el rollo. Abre **Texto**: solo ha cambiado el canal que
   editaste (y el editor preguntó antes, porque ese canal usa `q`).
2. Crea los archivos de sonido con `sh tests/sounds.sh /tmp/sounds` y suelta `ima_wrongfact.wav` sobre el IDE. El editor de sonido informa
   de IMA ADPCM y de una longitud de 1.015 s, 44748 muestras.
3. En él, escribe 1000 en **1.ª muestra** y 1999 en **Últ. muestra**, y pulsa **Bucle aquí**. El código tiene 999 y 1999.
4. Marca **Bucle** y toca esa selección, y después mueve su final. El bucle lo sigue.
5. Suelta sobre el IDE `t.opus`, de la misma carpeta, una vez con `media.js` junto a `ide.js` y otra sin él. Con él, el sonido
   se abre a través de MEDIAtoVIRCON; sin él, se pregunta al navegador, y el editor dice «Leído por el navegador» si puede.

Anterior: [El editor de texturas y las imágenes](13-textures.es.md) · Arriba: [Índice](README.es.md) · Siguiente: [El depurador](15-the-debugger.es.md)
