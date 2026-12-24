[English](17-machine-code.md) | **Español** | [Français](17-machine-code.fr.md)

# 17. Código máquina en hexadecimal

v32as tiene un modo, `--hex`, que recibe un programa escrito como las palabras de 32 bits que lee la CPU. Este capítulo codifica a mano palabras así, y después da tres formas de usarlas con v32emu, desde no cambiar nada hasta un IDE que abre archivos `.hex` y se detiene en puntos de interrupción dentro de ellos. Termina con una serie de ejercicios para una clase, con soluciones y un script que los califica.

El propio juego de instrucciones está en v32ref: [la referencia del lenguaje ensamblador](https://github.com/wedge1020/v32ref/blob/main/asmref.md) tiene la tabla de códigos de operación y cada instrucción. El modo `--hex` se describe en el README de [v32as](https://github.com/wedge1020/v32as), apartado "Machine code in hexadecimal". Los ejemplos de aquí se ejecutaron con v32as `20261220-dev`.

## Contenido

- [Qué acepta v32as --hex](#qué-acepta-v32as---hex)
- [Codificar a mano](#codificar-a-mano)
  - [Una instrucción, campo a campo](#una-instrucción-campo-a-campo)
  - [Direcciones de salto](#direcciones-de-salto)
  - [Comprobar tu trabajo](#comprobar-tu-trabajo)
- [Mensajes de error](#mensajes-de-error)
- [Forma 1: la línea de órdenes y la página del emulador](#forma-1-la-línea-de-órdenes-y-la-página-del-emulador)
- [Forma 2: los cursos de ensamblador tal como están](#forma-2-los-cursos-de-ensamblador-tal-como-están)
- [Forma 3: un IDE para archivos .hex](#forma-3-un-ide-para-archivos-hex)
  - [El parche, pieza a pieza](#el-parche-pieza-a-pieza)
  - [El archivo de depuración que v32as no escribe](#el-archivo-de-depuración-que-v32as-no-escribe)
  - [Lo que no funciona](#lo-que-no-funciona)
  - [Texturas](#texturas)
- [En clase](#en-clase)
  - [Una página de práctica](#una-página-de-práctica)
  - [Ejercicio 1: una pantalla azul](#ejercicio-1-una-pantalla-azul)
  - [Ejercicio 2: del negro al azul](#ejercicio-2-del-negro-al-azul)
  - [Ejercicio 3: un píxel](#ejercicio-3-un-píxel)
  - [Ejercicio 4: el píxel se mueve](#ejercicio-4-el-píxel-se-mueve)
  - [Ejercicio 5: el píxel se dirige](#ejercicio-5-el-píxel-se-dirige)
  - [Calificar automáticamente](#calificar-automáticamente)
- [Un modo de coloreado para .hex](#un-modo-de-coloreado-para-hex)
- [Pruébalo](#pruébalo)

## Qué acepta v32as --hex

```sh
v32as program.hex                  # escribe program.vbin; un nombre acabado en .hex no necesita --hex
v32as --hex -T -c program.hex      # en su lugar, imprime un listado de las palabras
```

| en el archivo | significado |
|---|---|
| una palabra | hasta ocho dígitos hexadecimales, con o sin `0x`; `_` puede separar dígitos |
| varias en una línea | separadas por blancos o comas |
| `;` `#` `//` | un comentario hasta el final de la línea |
| `instruction:` `immediate:` `data:` | qué son las palabras siguientes; una marca sola en una línea vale hasta la marca siguiente |
| `OFFSET: DIRECCIÓN` | una comprobación: la palabra siguiente debe estar en esta dirección |
| primero las palabras de la cabecera `V32- VBIN` | el texto de un `.vbin` existente (`od -An -v -tx4`); se comprueba el tamaño |

Sin marca, una palabra es una instrucción, a no ser que la instrucción anterior tenga activado su bit de inmediato; entonces es el inmediato de esa instrucción. Las palabras de datos deben llevar marca, o se comprueban como instrucciones.

`--hex` lee un solo archivo, y ninguna de las opciones que necesitan código fuente ensamblador funciona con él, entre ellas `-g`, `-I`, `-D`, `--rom-xml`, `--symbols` y `--pack`:

```text
v32as: --hex (machine code, no source to preprocess) cannot be combined with -g
```

## Codificar a mano

Una instrucción es una palabra, seguida de una segunda cuando la instrucción tiene un valor inmediato.

| bits | 31-26 | 25 | 24-21 | 20-17 | 16-14 | 13-0 |
|---|---|---|---|---|---|---|
| campo | código de operación | sigue un inmediato | registro 1 | registro 2 | modo de direccionamiento (solo `MOV`) | puerto de E/S (`IN`, `OUT`) |

Los campos que una instrucción no usa valen cero.

### Una instrucción, campo a campo

Toma `mov R3, [R1+5]`: cargar en R3 lo que hay en la dirección de R1 más 5.

| campo | valor | por qué | aporta |
|---|---|---|---|
| código de operación | `0x13` | `MOV` en la tabla de códigos de operación | `0x13 << 26` = `0x4C000000` |
| inmediato | 1 | sigue el desplazamiento 5 | `1 << 25` = `0x02000000` |
| registro 1 | 3 | el destino, R3 | `3 << 21` = `0x00600000` |
| registro 2 | 1 | el origen de la dirección, R1 | `1 << 17` = `0x00020000` |
| modo | 4 | la forma de `MOV` "registro, [registro+desplazamiento]" | `4 << 14` = `0x00010000` |
| puerto | 0 | no se usa | `0x00000000` |
| suma | | | `0x4E630000` |

El texto del programa son, por tanto, las dos palabras `4E630000 00000005`. La misma aritmética para las otras formas que usan los ejercicios de más abajo:

| instrucción | palabras | nota |
|---|---|---|
| `mov R0, 0xFF803000` | `4E000000 FF803000` | modo 0, registro e inmediato |
| `out GPU_ClearColor, R0` | `60000202` | código de operación `0x18`; el puerto es `0x202`, el registro va en *registro 2* |
| `out GPU_Command, GPUCommand_ClearScreen` | `62000200 00000010` | forma con inmediato |
| `in R2, INP_GamepadRight` | `5C400403` | el registro es *registro 1* |
| `iadd R1, 1` | `9A200000 00000001` | |
| `iadd R1, R2` | `98240000` | el mismo código de operación, con el bit de inmediato apagado |
| `wait` | `04000000` | |
| `jmp 0x20000003` | `0A000000 20000003` | |
| `hlt` | `00000000` | así, un salto a memoria vacía detiene la máquina |

El orden de los operandos es un error habitual en las codificaciones de los estudiantes: en `out puerto, R0` el registro está en los bits 20-17, no en los 24-21.

### Direcciones de salto

El programa de un cartucho empieza en `0x20000000`, y las direcciones cuentan palabras, no bytes. El destino de un salto es `0x20000000` más el número de palabras que hay antes de la instrucción a la que se salta, inmediatos incluidos. Inserta una instrucción por encima y cambian todos los saltos que van más allá de ese punto. Esa es la lección del ensamblado a mano, y la razón de que los ensambladores tengan etiquetas. Una línea `OFFSET:` delante del destino de un salto hace que v32as compruebe la cuenta:

```text
OFFSET: 0x2000000A
62000200 00000010
```

### Comprobar tu trabajo

`v32as -n` muestra las palabras de un código fuente ensamblador, y `v32as --hex -T` convierte palabras de vuelta en instrucciones. Con el segundo se comprueba el trabajo hecho a mano:

```text
$ v32as --hex -T -c blue.hex
OFFSET:      0x20000000
instruction: 0x4E000000   ; mov R0, 0xFF803000
immediate:   0xFF803000
-----------------------
OFFSET:      0x20000002
instruction: 0x60000202   ; out GPU_ClearColor, R0
-----------------------
...
```

`blue.hex` es [examples/hex/blue.hex](examples/hex/blue.hex). `v32as -i` ensambla las líneas según las tecleas, de una en una, y sirve de calculadora de codificaciones.

## Mensajes de error

v32as rechaza las palabras que un ensamblador nunca podría haber escrito, y avisa de las sospechosas. Con un error no se escribe nada; solo se muestran los diez primeros errores.

| entrada | mensaje |
|---|---|
| `4C000000 FF803000` (olvidado el bit de inmediato) | `MOV with mode 0 needs an immediate word (the immediate bit is not set)`, y después tres mensajes sobre `FF803000`, leída ahora como una instrucción |
| `4E000000` y el final | `the immediate word of 0x4E000000 is missing: its immediate bit is set and the input ends` |
| `06000000` | `WAIT takes no immediate word (the immediate bit is set)` |
| `FF80300G` | `'FF80300G' is not a hexadecimal word (up to eight digits, 0x allowed)` |
| `mov R0, 1` | el mismo para `mov` y para `R0` |
| `OFFSET: 0x20000003` en el sitio equivocado | `OFFSET 0x20000003 is not where these words are (0x20000000): words were added or removed above, or the base is not what -b, -c or -O said` |
| `62000FFF 00000001` | aviso: `OUT names I/O port 0xFFF, which the console does not have`; el archivo se escribe |

Cada mensaje empieza por `ARCHIVO:LÍNEA:`, así que los editores y el IDE pueden aprovecharlo. La primera fila muestra por qué hay que corregir antes el primer error.

## Forma 1: la línea de órdenes y la página del emulador

No hay que cambiar nada en v32emu. Un cartucho necesita una definición de ROM, que `--hex` no puede escribir, así que guarda una junto al programa:

```xml
<rom-definition version="1.0">
    <rom type="cartridge" title="my program" version="1.0" />
    <binary path="game.vbin" />
    <textures />
    <sounds />
</rom-definition>
```

```makefile
V32AS   ?= ../v32as/bin/v32as
PACKROM ?= packrom

game.v32: game.vbin game.xml
	$(PACKROM) game.xml -o $@

game.vbin: game.hex
	$(V32AS) $< -o $@
```

Para el navegador basta una página junto al cartucho (capítulo [8](08-deploying.es.md); [docs/WEB.md](../docs/WEB.es.md)):

```sh
python3 ../v32emu/tools/v32page.py game.v32 --server /v32emu --features reload,restart,debugger
```

El estudiante edita, ejecuta `make` y pulsa **Recargar** en la página, que vuelve a leer el cartucho. Una página abierta desde el disco puede no tener permiso para leer los archivos que tiene al lado; docs/WEB.md enumera las formas de sortearlo. En el escritorio, `v32emu -B StubBios.v32 game.v32` hace lo mismo.

El depurador también funciona aquí, sobre direcciones: `break 0x2000000A`, `print R1`, el desensamblado en cada parada. No hay líneas de código fuente, porque no hay archivo de depuración.

## Forma 2: los cursos de ensamblador tal como están

Un curso que ya usa ensamblador puede pedir codificaciones sin ninguna herramienta nueva.

**Comprobar una codificación contra v32as.** El estudiante ensambla a mano un `ex.asm` dado en `answer.hex`. Se ensamblan los dos y se comparan:

```sh
v32as ex.asm -o want.vbin
v32as answer.hex -o got.vbin && cmp want.vbin got.vbin && echo correct
```

En los cuatro programas de los ejercicios 2 a 5 de más abajo, las palabras escritas a mano y el ensamblador equivalente dan archivos idénticos. `v32as -T` sobre la fuente y sobre la respuesta, y `diff`, muestran en qué se diferencian.

**Palabras dentro de un programa en ensamblador.** La directiva `integer` pone palabras en el programa, y la CPU ejecuta lo que encuentra ahí, así que se puede escribir código máquina en el IDE sin cambios:

```text
; código máquina en un archivo ensamblador
    integer 0x4E000000, 0xFF803000
    integer 0x60000202
    integer 0x62000200, 0x00000010
    integer 0x04000000
    integer 0x0A000000, 0x20000003
```

Esto ensambla al mismo `.vbin` que `blue.hex`. Tiene dos pegas: nada comprueba que las palabras sean instrucciones, y `v32as -g` no registra líneas para los datos, así que el depurador no puede detenerse en ellas.

## Forma 3: un IDE para archivos .hex

[examples/hex/hex.diff](examples/hex/hex.diff) enseña al IDE la extensión `.hex`. Es un caso pequeño del capítulo [16](16-adding-a-language.es.md) sin herramienta nueva, puesto que v32as ya está. El IDE del árbol no tiene esto: por decisión de su autor, sigue siendo un parche que aplicas a tu propia copia.

```sh
patch -p1 < tutorial/examples/hex/hex.diff
sh tools/editor.sh
make ide SDL3_WEB=$HOME/sdl3-web
python3 tutorial/examples/new_language.py build/web hex main.hex 7 '06000000'
```

```text
ok    it builds and runs
ok    its errors are at their lines
ok    a breakpoint stops it
```

Aplícalo a un árbol sin el parche del capítulo 16: los dos cambian las mismas líneas. Para las páginas del capítulo [21](21-configuring-the-ide.es.md), los archivos `.hex` son ensamblador: una página cuyo `data-languages` omite `asm` ni los crea ni los compila.

### El parche, pieza a pieza

| archivo | cambio | por qué |
|---|---|---|
| `ide/build.js` | una rama para los proyectos con archivos `.hex` y sin `.asm` | la fuente va a v32as tal como está |
| `ide/build.js` | otros argumentos para v32as en ese caso | `--hex` rechaza `-g`, `-b`, `--rom-xml` |
| `ide/build.js` | `hexLines()` | genera el archivo de depuración que v32as no puede generar |
| `ide/build.js` | `.hex` en el texto de "no hay nada que compilar" | |
| `ide/ide.js` | `hex` en `textual` y en `first()` | el archivo es de texto y se abre primero |
| `ide/ide.js`, `ide/build.js` | `.hex` cuenta como ensamblador en `kindOf` y en `sources()` | `data-languages` se le aplica |
| `ide/editor.mjs` | `.hex` cuenta como ensamblador | coloreado, tecla de comentar y el margen de puntos de interrupción |
| `ide/templates.js` | la entrada `hex`, una pantalla azul | su `language: 'asm'` la enumera en las páginas que ofrecen ensamblador |
| `lang/ide.es.json`, `lang/ide.fr.json` | los textos nuevos | |

La rama va después de todos los demás lenguajes, justo antes del ensamblador:

```js
    } else if (!kind('asm').length && kind('hex').length) {
      const a = kind('hex').sort((a, b) => main(a) - main(b) || (a < b ? -1 : 1));
      if (a.length > 1 && main(a[0]) === 3) throw new Wrong(tr('several .hex files: call the one to build main.hex'));
      assembly = a[0]; machine = true;
```

No hay paso de traducción: el archivo `.hex` se entrega al ensamblador donde las otras ramas le entregan el `.asm` que han generado. Por eso un proyecto con `main.asm` y `main.hex` compila el ensamblador, y uno con un archivo `.c` compila el C.

```js
    const args = machine ? ['--hex', ...words(options.as), assembly, '-o', `obj/${base}.vbin`] : ['-g', ...bios, ...
```

Los errores no necesitan nada: v32as escribe `ARCHIVO:LÍNEA: error:`, que `understand()` ya lee.

### El archivo de depuración que v32as no escribe

El depurador quiere `NOMBRE.vbin.debug`, líneas de `dirección,archivo,línea` (capítulo [15](15-the-debugger.es.md#los-archivos-de-depuración)). En un archivo `.hex` la dirección de una línea es el número de palabras que hay por encima de ella, así que la página puede calcularla:

```js
function hexLines(source, file) {
  let at = 0x20000000, out = '';
  source.split(/\r?\n/).forEach((l, i) => {
    const words = l.replace(/(;|#|\/\/).*/, '').replace(/\bOFFSET:\s*\w+/gi, '').replace(/\w+:/g, ' ').split(/[\s,]+/).filter(w => /^(0x)?[0-9a-f_]+$/i.test(w)).length;
    if (words) out += `0x${at.toString(16).toUpperCase()},${file},${i + 1}\n`;
    at += words;
  });
  return bytes(out);
}
```

Para cada línea: quita el comentario, el `OFFSET:` con su dirección y las demás marcas; cuenta lo que queda con aspecto de palabra; asigna a la línea la dirección actual. Se llama después de un ensamblado correcto, así que no necesita diagnosticar nada:

```js
    if (machine) r.files[`obj/${base}.vbin.debug`] = hexLines(text(files[assembly]), assembly);
```

El programa de la plantilla da:

```text
0x20000000,main.hex,4
0x20000002,main.hex,5
0x20000003,main.hex,6
0x20000005,main.hex,7
0x20000006,main.hex,8
```

que es el formato que escribe `v32as -g` para un código fuente ensamblador. Con él funcionan el margen, la línea marcada, F10 y `break main.hex:8`. No hay nombres: no existen archivos `.sym` ni `.vars`, así que `print` solo admite registros y direcciones.

### Lo que no funciona

| limitación | detalle |
|---|---|
| una línea que solo tiene una palabra inmediata | recibe una dirección que cae dentro de una instrucción. Un punto de interrupción ahí se acepta y nunca salta. Escribe la instrucción y su inmediato en una sola línea |
| un archivo que empieza por la cabecera `V32-` `VBIN` | `hexLines()` cuenta las tres palabras de cabecera como palabras del programa, así que todos los puntos de interrupción quedan desplazados tres palabras. Quita las líneas de cabecera de un `.vbin` volcado |
| líneas de datos | reciben una dirección como cualquier otra línea; un punto de interrupción en una de ellas nunca salta |
| varios archivos `.hex` | solo se ensambla uno: v32as `--hex` lee una sola entrada |
| programas BIOS | `hexLines()` cuenta desde `0x20000000`, y la rama no pasa `-b` |
| símbolos, variables | ninguno |

Una forma de cerrar el segundo hueco: en `hexLines()`, cuando la primera palabra del archivo sea `2d323356`, salta tres palabras antes de contar.

### Texturas

Un programa `.hex` no tiene línea `%texture`. Consigue texturas como puede hacerlo cualquier proyecto: con una definición de ROM en el proyecto (capítulo [10](10-the-ide.es.md#texturas-sonidos-y-la-definición-de-rom)), que nombra la imagen. El IDE convierte el PNG. Con `main.hex`, un `square.png` de 16 x 16 y este `main.xml`:

```xml
<rom-definition version="1.0">
    <rom type="cartridge" title="square" version="1.0" />
    <binary path="obj/main.vbin" />
    <textures>
        <texture path="square.png" />
    </textures>
    <sounds />
</rom-definition>
```

```text
; textura 0 del cartucho, una región de 16 x 16 píxeles
62000205 00000000       ; out  GPU_SelectedTexture, 0
62000206 00000000       ; out  GPU_SelectedRegion, 0
6200020C 00000000       ; out  GPU_RegionMinX, 0
6200020D 00000000       ; out  GPU_RegionMinY, 0
6200020E 0000000F       ; out  GPU_RegionMaxX, 15
6200020F 0000000F       ; out  GPU_RegionMaxY, 15
62000210 00000000       ; out  GPU_RegionHotSpotX, 0
62000211 00000000       ; out  GPU_RegionHotSpotY, 0
62000207 00000138       ; out  GPU_DrawingPointX, 312
62000208 000000AC       ; out  GPU_DrawingPointY, 172
62000202 FF000000       ; out  GPU_ClearColor, 0xFF000000
62000200 00000010       ; out  GPU_Command, GPUCommand_ClearScreen   <- 0x20000016
62000200 00000011       ; out  GPU_Command, GPUCommand_DrawRegion
04000000                ; wait
0A000000 20000016       ; jmp  0x20000016
```

el registro de la compilación es

```text
v32as --hex main.hex -o obj/main.vbin
main.v32: 29 words of program, 1 texture, 0 sounds, 2 KB, in 0.1 s
```

y el cuadrado está en el centro de la pantalla. El editor de texturas escribe el archivo de las regiones en el lenguaje del proyecto. Un proyecto `.hex` no tiene ninguno, así que recibe la forma de C, `square_regions.h`, que el hexadecimal no puede incluir: la región se define a mano, como arriba.

## En clase

### Una página de práctica

Con el IDE parcheado en el servidor, una práctica es una carpeta con un archivo de partida y una página (capítulo [10](10-the-ide.es.md#una-página-para-una-práctica)):

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Machine code 4</title>
<body style="margin:0">
<div data-v32ide data-project="hex4" data-files="main.hex"></div>
<script src="/v32emu/ide.js"></script>
```

El navegador del estudiante recibe `main.hex` una vez y a partir de entonces conserva la versión del estudiante. **Ejecutar** lo ensambla y lo arranca, un clic en el margen pone un punto de interrupción y **Exportar** da el zip para entregar. Dale a cada ejercicio su propio nombre en `data-project`.

Cada una de las soluciones siguientes se ensambló con v32as, se ejecutó en `v32emu-headless` con la BIOS mínima (stub) y se comprobó en una captura de pantalla.

### Ejercicio 1: una pantalla azul

*Pon la pantalla azul (rojo 0, verde 48, azul 128). Los colores se escriben alfa, azul, verde, rojo.*

```text
4E000000 FF803000       ; mov  R0, 0xFF803000
60000202                ; out  GPU_ClearColor, R0
62000200 00000010       ; out  GPU_Command, GPUCommand_ClearScreen
04000000                ; wait
0A000000 20000003       ; jmp  0x20000003
```

La pregunta que hay que hacer: ¿por qué el salto va a la tercera instrucción y no a la primera?

### Ejercicio 2: del negro al azul

*En cada fotograma, borra la pantalla con un color un paso más azul. El azul son los bits 16-23.*

```text
4E000000 FF000000       ; mov  R0, 0xFF000000   (negro opaco)
60000202                ; out  GPU_ClearColor, R0              <- 0x20000002
62000200 00000010       ; out  GPU_Command, GPUCommand_ClearScreen
9A000000 00010000       ; iadd R0, 0x00010000   un paso de azul
04000000                ; wait
0A000000 20000002       ; jmp  0x20000002
```

En el fotograma 30 la pantalla es (0, 0, 30), en el fotograma 60 (0, 0, 60). Al cabo de 256 fotogramas la suma acarrea al byte de alfa: pregunta qué se ve entonces, y por qué.

### Ejercicio 3: un píxel

*Dibuja un píxel blanco en (320, 180) sobre negro. La región 256 de la textura de la BIOS, la número -1, es un píxel blanco.*

```text
62000202 FF000000       ; out  GPU_ClearColor, 0xFF000000
62000200 00000010       ; out  GPU_Command, GPUCommand_ClearScreen
62000205 FFFFFFFF       ; out  GPU_SelectedTexture, -1         la textura de la BIOS
62000206 00000100       ; out  GPU_SelectedRegion, 256         su píxel blanco
62000207 00000140       ; out  GPU_DrawingPointX, 320
62000208 000000B4       ; out  GPU_DrawingPointY, 180
62000200 00000011       ; out  GPU_Command, GPUCommand_DrawRegion
04000000                ; wait                        <- 0x2000000E
0A000000 2000000E       ; jmp  0x2000000E         wait otra vez, para siempre
```

Un programa que termine con `hlt` también es correcto, pero el script de calificación de más abajo toma su imagen al cabo de 60 fotogramas, así que pide el bucle.

### Ejercicio 4: el píxel se mueve

*El píxel avanza un paso a la derecha en cada fotograma y reaparece por la izquierda.*

```text
62000202 FF000000       ; out  GPU_ClearColor, 0xFF000000
62000205 FFFFFFFF       ; out  GPU_SelectedTexture, -1
62000206 00000100       ; out  GPU_SelectedRegion, 256
62000208 000000B4       ; out  GPU_DrawingPointY, 180
4E200000 00000000       ; mov  R1, 0            R1 es x
62000200 00000010       ; out  GPU_Command, GPUCommand_ClearScreen   <- 0x2000000A
60020207                ; out  GPU_DrawingPointX, R1
62000200 00000011       ; out  GPU_Command, GPUCommand_DrawRegion
9A200000 00000001       ; iadd R1, 1
AA200000 00000280       ; imod R1, 640
04000000                ; wait
0A000000 2000000A       ; jmp  0x2000000A
```

En el fotograma 60 el píxel está en (60, 180). `imod` sustituye a una comparación y un salto condicional; una variante del ejercicio lo prohíbe.

### Ejercicio 5: el píxel se dirige

*El píxel empieza en el centro y sigue izquierda y derecha en el mando 1.*

```text
62000202 FF000000       ; out  GPU_ClearColor, 0xFF000000
62000205 FFFFFFFF       ; out  GPU_SelectedTexture, -1
62000206 00000100       ; out  GPU_SelectedRegion, 256
62000208 000000B4       ; out  GPU_DrawingPointY, 180
4E200000 00000140       ; mov  R1, 320
5C400403                ; in   R2, INP_GamepadRight                  <- 0x2000000A
26400000 00000000       ; igt  R2, 0            1 mientras está pulsado, si no 0
98240000                ; iadd R1, R2
5C400402                ; in   R2, INP_GamepadLeft
26400000 00000000       ; igt  R2, 0
9C240000                ; isub R1, R2
62000200 00000010       ; out  GPU_Command, GPUCommand_ClearScreen
60020207                ; out  GPU_DrawingPointX, R1
62000200 00000011       ; out  GPU_Command, GPUCommand_DrawRegion
04000000                ; wait
0A000000 2000000A       ; jmp  0x2000000A
```

Un puerto de mando se lee como el número de fotogramas que lleva el botón pulsado, positivo, o suelto, negativo. `igt R2, 0` lo convierte en 1 o 0, así que el programa no necesita ningún salto. Con el guion `RIGHT@0-9` (derecha mantenida durante los diez primeros fotogramas) el píxel está en (330, 180) en el fotograma 60; con `LEFT@5-24` está en (300, 180).

### Calificar automáticamente

El programa sin interfaz ejecuta un cartucho durante un número de fotogramas, pulsa botones según un guion y guarda una captura de pantalla, que es un archivo PNG (capítulo [4](04-headless-and-tests.es.md)). Con eso basta para calificar mirando píxeles:

```sh
#!/bin/sh
# grade.sh ARCHIVO.hex X Y [ENTRADA]: tras 60 fotogramas, ¿es blanco el píxel en X,Y? V32AS, V32EMU, PACKROM, BIOS: las herramientas
V32AS=${V32AS:-v32as} V32EMU=${V32EMU:-v32emu-headless} PACKROM=${PACKROM:-packrom} BIOS=${BIOS:-StubBios.v32}
w=$(mktemp -d) || exit 2
trap 'rm -rf "$w"' EXIT
cp game.xml "$w"
"$V32AS" -w "$1" -o "$w/game.vbin" 2>"$w/err" || { echo "$1: does not assemble: $(head -1 "$w/err")"; exit 1; }
"$PACKROM" "$w/game.xml" -o "$w/game.v32" >/dev/null || exit 2
"$V32EMU" -B "$BIOS" --max-frames=60 --input="${4:--}" --screenshot-at=60 --screenshot-file="$w/shot.png" "$w/game.v32" >/dev/null 2>&1
[ -f "$w/shot.png" ] || { echo "$1: the program ended before frame 60"; exit 1; }
python3 -I -c 'import sys; from PIL import Image
sys.exit(Image.open(sys.argv[1]).convert("RGB").getpixel((int(sys.argv[2]), int(sys.argv[3]))) != (255, 255, 255))' "$w/shot.png" "$2" "$3" ||
    { echo "$1: no white pixel at $2,$3"; exit 1; }
echo "$1: ok"
```

`game.xml` es la definición de la forma 1, en el directorio actual; `--input=-` significa sin entrada. Necesita Python con Pillow.

```text
$ sh grade.sh ex5.hex 330 180 RIGHT@0-9
ex5.hex: ok
$ sh grade.sh wrong.hex 330 180 RIGHT@0-9          # isub donde va iadd
wrong.hex: no white pixel at 330,180
$ sh grade.sh broken.hex 320 180
broken.hex: does not assemble: broken.hex:1: error: the immediate word of 0x4E000000 is missing: its immediate bit is set and the input ends
```

Un solo punto es una prueba débil: un programa que dibuje un píxel blanco en el sitio correcto sin leer el mando pasa una prueba única. Califica cada ejercicio con dos o tres entradas o fotogramas, como con los dos guiones del ejercicio 5.

## Un modo de coloreado para .hex

El parche colorea los archivos `.hex` con el modo de ensamblador, que se escribió para otra cosa. Lee `60000202` como un número, pero `FF803000` como un nombre, y `4E000000` como el número 4 seguido de un nombre. Las palabras que empiezan por una letra o contienen alguna se ven distintas de sus vecinas sin motivo.

**Ejercicio:** dale a `.hex` un modo propio en `ide/editor.mjs`: comentarios, marcas, palabras, y en rojo lo que v32as va a rechazar.

**Solución.** Añade el modo después de las otras definiciones de StreamLanguage:

```js
const hexCode = StreamLanguage.define({
  name: 'v32hex',
  token(s) {
    if (s.eatSpace() || s.eat(',')) return null;
    if (s.match(/^(;|#|\/\/).*/)) return 'comment';
    if (s.match(/^(instruction|immediate|data|offset):/i)) return 'keyword';
    if (s.match(/^(0x)?[0-9a-f_]+(?![^\s,;#\/])/i)) return 'number';
    s.match(/^[^\s,;#]+/) || s.next();
    return 'invalid';
  },
  languageData: { commentTokens: { line: ';' } }
});
```

y en `extensions(file)`, sobre un árbol parcheado: quita `|hex` del patrón de `asm`, añade `hex = /\.hex$/i.test(file)`, añade `|| hex` a la condición del margen de puntos de interrupción y `hex ? hexCode :` a la elección del modo después de `asm ? assembly :`. La condición del autocompletado puede quedarse sin él: los códigos de operación no sirven de nada en un archivo `.hex`. Después, `sh tools/editor.sh` y `make ide`. Ahora todas las palabras tienen el color de los números, las marcas el de las palabras clave, y `XYZ` o `12G4` salen en rojo antes de que lo diga la compilación.

## Pruébalo

1. Codifica a mano `mov R4, R0` y `or R0, R2` (códigos de operación en asmref.md) y comprueba con `v32as --hex -T`. Deberías obtener `4C804000` y `88040000`.
2. En `blue.hex`, cambia el bit de inmediato de la primera instrucción (`4E` por `4C`) y ensambla. Aparecen dos errores y un aviso; solo el primer error es una causa.
3. Aplica `hex.diff`, abre la plantilla `hex`, pon `06000000` en lugar del `wait` y compila. El error queda marcado en esa línea.
4. En el mismo proyecto, parte `4E000000 FF803000` en dos líneas y pon un punto de interrupción en la segunda. Ejecuta: no se detiene, aunque el depurador aceptó el punto de interrupción.
5. Compila el ejercicio 5 en el IDE, pon un punto de interrupción en la línea de `out GPU_DrawingPointX, R1`, ejecuta y teclea `print R1`. Muestra `0x00000140`, la posición inicial.
6. Haz el cambio en `hexLines()` para una cabecera volcada, vuelca un `.vbin` con `od -An -v -tx4`, compílalo como proyecto `.hex` y pon un punto de interrupción en la tercera línea del volcado, que empieza por el `wait`. Se detiene ahí.

Anterior: [Añadir un lenguaje](16-adding-a-language.es.md) · Arriba: [Contenido](README.es.md) · Siguiente: [Traducir las páginas y el programa](18-translating.es.md)
