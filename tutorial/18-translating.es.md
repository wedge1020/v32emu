[English](18-translating.md) | **Español** | [Français](18-translating.fr.md)

# 18. Traducir las páginas y el programa

Las páginas, el IDE y el programa de escritorio hablan inglés, español y francés, y los documentos también. Este capítulo muestra cómo un texto encuentra su traducción al ejecutarse, cómo se comprueban las tablas, cómo añadir un texto y cómo añadir un idioma, con el alemán como ejemplo desarrollado.

## Contenido

- [La idea: el inglés es la clave](#la-idea-el-inglés-es-la-clave)
- [En el navegador: lang.js](#en-el-navegador-langjs)
  - [Las tablas](#las-tablas)
  - [Qué idioma recibe un visitante](#qué-idioma-recibe-un-visitante)
  - [Cuándo se evalúa un texto](#cuándo-se-evalúa-un-texto)
  - [Por qué los scripts son ASCII](#por-qué-los-scripts-son-ascii)
- [En el programa: host/lang.c](#en-el-programa-hostlangc)
- [Lo que se queda en inglés](#lo-que-se-queda-en-inglés)
- [Comprobar: tools/lang.py](#comprobar-toolslangpy)
- [Añadir un texto](#añadir-un-texto)
- [Añadir un idioma](#añadir-un-idioma)
  - [Las páginas](#las-páginas)
  - [El programa de escritorio](#el-programa-de-escritorio)
  - [Plurales](#plurales)
  - [Anchura y puntuación](#anchura-y-puntuación)
- [Los documentos](#los-documentos)
- [Pruébalo](#pruébalo)

## La idea: el inglés es la clave

Es el esquema de GNU gettext, sin sus herramientas. El código fuente contiene el texto en inglés, envuelto en una función:

| dónde | llamada | tabla |
|---|---|---|
| `web/page.js` (la página del emulador) | `tr('...')`, `many(n, '...', '...')` | `lang/page.es.json`, `lang/page.fr.json` |
| `ide/*.js` | las mismas | `lang/ide.es.json`, `lang/ide.fr.json` |
| `host/*.c` (el programa de escritorio y el emulador dentro de la página) | `T("...")` | un vector de C en `host/lang.c` |

La función busca el texto inglés en la tabla del idioma actual. Un texto que no esté se muestra en inglés, así que una traducción que falta es un defecto estético, no un fallo. No hay números de mensaje ni un archivo aparte para el inglés; el precio es que cambiar un texto inglés, aunque sea en una coma, deja huérfanas sus traducciones hasta que también se renombren. El comprobador lo avisa.

```mermaid
flowchart LR
    json[lang/page.LL.json<br>lang/ide.LL.json] --> py[tools/lang.py js]
    lj[lang/lang.js] --> py
    py --> embed[embed.js]
    py --> ide[ide.js]
    py --> wk[el programa del worker]
    c[host/lang.c] --> exe[v32emu]
    c --> embed
```

## En el navegador: lang.js

`lang/lang.js` tiene 25 líneas y define un único objeto global, `V32LANG`.

| miembro | |
|---|---|
| `tr(text, a, b, ...)` | la traducción, con `{0}`, `{1}` sustituidos por los argumentos siguientes |
| `many(n, single, plural)` | elige uno de dos textos según `n`, y luego `tr()` con `{0}` = `n` |
| `add(lang, name, table)` | registra el nombre de un idioma para el menú y funde los textos en su tabla |
| `use(lang)` | fija el idioma actual; todo lo desconocido es inglés. `fr_CA` cuenta como `fr` |
| `choose(wanted)` | decide el idioma (más abajo) |
| `keep(lang)` | recuerda la elección del visitante |
| `options()` | los elementos `<option>` del menú |
| `now()`, `names` | el idioma actual; los nombres |

```js
const tr = (s, ...v) => ((tables[now] || {})[s] || s).replace(/\{(\d)\}/g, (m, n) => n in v ? v[n] : m);
```

Los marcadores van numerados, así que una traducción puede cambiarlos de orden, cosa que el `%s` de `printf` no permite. Solo se reconocen las cifras del 0 al 9.

### Las tablas

Una tabla es un objeto JSON, del inglés a la traducción:

```text
{
 "Project": "Proyecto",
 "A new project": "Un proyecto nuevo",
 "New…": "Nuevo…",
 ...
```

El navegador nunca carga estos archivos. Al construir, `tools/lang.py js page` (desde `web/embed.sh`) y `tools/lang.py js ide` (desde `tools/ide.py`) imprimen `lang.js` seguido de una llamada `V32LANG.add(...)` por cada idioma, sin las filas vacías, y el resultado se pega en `embed.js`, en `ide.js` y en el programa del worker. Por tanto, cambiar un archivo `.json` requiere volver a construir; el `Makefile` los lista como prerrequisitos con `$(wildcard lang/page.*)` y `$(wildcard lang/ide.*)`.

La página del IDE contiene los dos scripts, `ide.js` y el `embed.js` que carga. La primera línea de `lang.js` es `globalThis.V32LANG = globalThis.V32LANG || ...`: la primera copia se queda, y las llamadas `add` del segundo script funden sus textos en ella. Una consecuencia: un texto inglés que aparezca en las dos tablas tiene en la página del IDE una sola traducción, la que se cargó en último lugar.

### Qué idioma recibe un visitante

`choose()` toma el primero de estos que sea un idioma que tiene:

1. el `data-lang="es"` de la propia página en el `<div>`; esto además oculta el menú;
2. lo que este visitante eligió antes en el menú, guardado en `localStorage` (un pequeño almacén de cadenas por origen, capítulo [10](10-the-ide.es.md#el-almacenamiento-y-sus-límites)) bajo `v32emu:lang`;
3. los idiomas preferidos del navegador (`navigator.languages`, el equivalente de `LANG`), en su orden.

Si no, inglés. El IDE transmite su `data-lang` al emulador que crea, y el menú de las dos páginas guarda la misma clave, así que una elección hecha en una la ven las otras páginas del mismo servidor.

### Cuándo se evalúa un texto

Una llamada a `tr()` se evalúa cuando se ejecuta la línea, con el idioma vigente en ese momento. Eso tiene consecuencias sobre dónde pueden estar las llamadas.

**En una página**, `choose()` se ejecuta cerca del principio de `page.js` y de `ide.js`, antes de montar el HTML. Cada texto de la pantalla se pone ahí una sola vez. Elegir otro idioma en el menú no recorre la página sustituyendo textos: el manejador guarda la elección, salva lo que haya que salvar y recarga.

```js
$('language').onchange = async e => { V32LANG.keep(e.target.value); await settled(); await save(); location.reload(); };
```

La página del emulador escribe antes la tarjeta de memoria por la misma razón, y el juego en marcha vuelve a empezar.

**Una constante evaluada al cargar** tiene que venir después de `choose()`. En una tabla de cosas que se construye cuando se carga su script, antes de eso, aplaza la llamada. Las plantillas lo hacen con un getter:

```js
square: { get what() { return tr('C: a picture that moves'); }, ...
```

**En el worker** hay un segundo `V32LANG`, independiente (capítulo [11](11-inside-the-ide.es.md#el-worker): no hay variables compartidas), y no hay `localStorage` ni `data-lang` entre los que elegir. Está en inglés hasta que un mensaje le diga otra cosa. Cada petición lleva el idioma de la página, `{ id, lang: V32LANG.now(), ... }` (`request()` en `ide.js`), y `worker.js` empieza con `if (m.lang) V32LANG.use(m.lang);`.

**Los textos escritos en archivos** (los comentarios de los archivos `_regions` generados y de las plantillas) están en el idioma de quien los generó, y así se quedan.

### Por qué los scripts son ASCII

`embed.js` e `ide.js` se cargan en páginas que escriben otras personas. Una página sin `<meta charset="utf-8">` la lee el navegador en una antigua codificación de 8 bits, y lo mismo sus scripts cuando el servidor no declara su juego de caracteres: `Español` se vería como `EspaÃ±ol`. Por eso los dos scripts pasan por `tools/lang.py ascii`, que escribe cualquier otro carácter como un escape `\uXXXX`:

```sh
$ printf 'var x = "né";\n' | python3 -I tools/lang.py ascii
var x = "n\u00e9";
```

Un escape significa lo mismo dentro de una cadena de JavaScript, de una cadena de plantilla o de una expresión regular. Los archivos `.json` y los de código fuente siguen en UTF-8 legible; solo se escapa lo que sale de la construcción. Declarar el juego de caracteres en tus propias páginas sigue siendo buena costumbre: es lo que muestra bien *tu* texto.

## En el programa: host/lang.c

Los textos del programa de escritorio son cadenas de C, y la tabla se compila dentro:

```c
static const struct { const char *en, *es, *fr; } texts[] = {
    ...
    { "Gamepad %d: %s",
      "Mando %d: %s",
      "Manette %d : %s" },
```

`T()` la recorre con `strcmp` cuando el idioma no es el inglés. El mismo código está en el emulador en WebAssembly, donde `page.js` le indica el idioma de la página mediante `v32web_language`.

El idioma lo decide lo primero que haya de:

1. `--lang=en|es|fr`;
2. la variable de entorno `V32EMU_LANG`;
3. los idiomas preferidos del equipo, tal como los comunica SDL (el primero que sea uno de los tres).

Las traducciones que se usan como formatos de `printf` deben conservar las mismas conversiones en el mismo orden: C no puede reordenarlas como se hace con `{0}`. El comprobador las compara, y es lo único que hay entre un error ahí y una caída del programa, así que ejecútalo.

## Lo que se queda en inglés

| texto | por qué |
|---|---|
| mensajes de v32cc, v32as, v32lua, v32csharp, v32c++, V32BASIC, MEDIAtoVIRCON | son los programas de esos proyectos, usados sin cambios; el IDE muestra lo que imprimen. Traducirlos corresponde a sus fuentes |
| las órdenes y respuestas del depurador | es el depurador de v32sim, con el mismo texto que en v32sim |
| `v32emu-headless` | es para scripts, que comparan su salida; `host/headless.c` no tiene `T()` |
| líneas de órdenes en el registro de compilación, nombres de archivo, nombres de opciones | son entrada, no prosa |
| el texto provisional "Loading the IDE…" de `ide.html` | lo escribe `tools/ide.py` antes de que se haya ejecutado ningún script |

## Comprobar: tools/lang.py

```sh
$ python3 -I tools/lang.py check
translations: es, fr complete
```

Encuentra por patrones las llamadas en los archivos que enumera `SOURCES`, al principio, y todas las filas de la tabla de C, e informa de:

| mensaje | significado |
|---|---|
| `ide.es.json: 1 of 538 texts have no translation` | añade la fila; `-v` imprime las claves que faltan como JSON para rellenar |
| `ide.es.json: not in the program any more: ...` | el texto inglés se cambió o se quitó; renombra o borra la fila |
| `ide.fr.json: other {0} in: ...` | los marcadores de la traducción difieren de los del inglés |
| `...: other HTML in: ...` | se perdió o se añadió una etiqueta |
| `host/lang.c: no translation of: ... (main.c)` | un `T()` sin fila |
| `host/lang.c: other %s in: ...` | las conversiones de `printf` difieren |
| `ide/build.js: tr() with ${} in it can have no translation: use {0}: ...` | se pasó a `tr()` una cadena de plantilla de JavaScript; su valor no se conoce hasta que se ejecuta |

> [!IMPORTANT]
> Solo se encuentran los textos literales. `tr(message)` con una variable es invisible para el comprobador, y por eso `kindShown` en `build.js` enumera sus textos uno a uno. Un archivo fuente nuevo con textos, un quinto estudio por ejemplo, hay que añadirlo a `SOURCES`, o sus textos no se comprobarán nunca.

`make langcheck` ejecuta esto y las dos comprobaciones de los documentos. El estado de salida es 1 cuando se informa de algo, así que puede ir en un gancho de commit.

## Añadir un texto

1. Escríbelo en inglés, dentro de `tr()` (o `many()`, o `T()`). Usa `{0}` para lo que varía; no construyas una frase a trozos, porque otro idioma los ordena de otra manera.
2. Ejecuta `python3 -I tools/lang.py check -v`:

   ```text
   ide.es.json: 1 of 538 texts have no translation
   {
    "({0} has {1} files)": ""
   }
   ide.fr.json: 1 of 538 texts have no translation
   ...
   ```

3. Pon la fila impresa en cada archivo `.json` y tradúcela. Para `host/lang.c`, añade una fila de tres cadenas.
4. Vuelve a ejecutar la comprobación, y después `make web` o `make ide`.
5. Míralo en pantalla en cada idioma: `data-lang` en la página, el menú, o `--lang=`.

## Añadir un idioma

Lo que sigue añade alemán a una copia del árbol con un puñado de textos, suficientes para ver funcionar cada parte. Una traducción de verdad son los mismos pasos con todas las filas rellenas.

### Las páginas

Dos archivos con las filas que tengas. `lang/ide.de.json`:

```text
{
 "Run": "Ausführen",
 "Build": "Bauen",
 "New…": "Neu…",
 "Files": "Dateien",
 "Built": "Gebaut",
 "Not built: {0}": "Nicht gebaut: {0}",
 "{0} error": "{0} Fehler",
 "{0} errors": "{0} Fehler"
}
```

`lang/page.de.json`, igual (`"Reload": "Neu laden"`, ...). Después, una línea de `tools/lang.py`, que da al menú el nombre del idioma:

```python
NAMES = {'es': 'Español', 'fr': 'Français', 'de': 'Deutsch'}
```

Nada más: los idiomas son los archivos `.json` que existen, y `choose()` acepta todo lo que tenga tabla. `make web ide`, y un navegador cuyo idioma sea `de-DE` muestra **Bauen** y **Ausführen**, el menú enumera `English`, `Deutsch`, `Español`, `Français` con `Deutsch` seleccionado, una compilación termina en `Gebaut`, y todo lo que no tiene fila está en inglés. La comprobación dice ahora lo que falta:

```text
page.de.json: 66 of 70 texts have no translation
ide.de.json: 530 of 538 texts have no translation
```

### El programa de escritorio

C necesita más, porque la tabla tiene una columna por idioma. Cuatro cambios:

**1. Una columna** en `host/lang.c`, rellena donde tengas traducción:

```c
static const struct { const char *en, *es, *fr, *de; } texts[] = {
    ...
    { "Gamepad %d: %s",
      "Mando %d: %s",
      "Manette %d : %s",
      "Gamepad %d: %s" },
```

**2. Un respaldo.** Una fila que se quede en tres cadenas tiene un puntero nulo en `de`, que `printf` no debe recibir jamás como formato. Por tanto, `T()` pasa a ser:

```c
static int now;                                        // 0 inglés, 1 español, 2 francés, 3 alemán

void lang_use(const char *name)
{
    now = !name ? 0 : !strncmp(name, "es", 2) ? 1 : !strncmp(name, "fr", 2) ? 2 : !strncmp(name, "de", 2) ? 3 : 0;
}
...
        for (size_t i = 0; i < sizeof texts / sizeof *texts; i++)
            if (!strcmp(texts[i].en, english)) {
                const char *t = now == 1 ? texts[i].es : now == 2 ? texts[i].fr : texts[i].de;
                return t ? t : english;        // una fila sin este idioma se queda en inglés
            }
```

**3. El idioma del equipo**, en `choose_language()` de `host/main.c`: añade `|| !SDL_strcmp(c, "de")`.

**4. El comprobador.** Su patrón para una fila espera exactamente tres cadenas, así que ya no ve una fila de cuatro y da su texto por sin traducir. En `host()` de `tools/lang.py`, haz opcional una cuarta:

```python
    for m in re.finditer(r'\{\s*' + lit + r',\s*' + lit + r',\s*' + lit + r'(?:,\s*' + lit + r')?\}', text(p)): rows[join(m[1])] = [join(v) for v in m.groups()[1:] if v]
```

Con esto, `lang_use("de_DE.UTF-8")` da la fila alemana de `Gamepad %d: %s` e inglés para una fila que no la tenga, y la comprobación de la tabla de C pasa. Como la cuarta cadena es ahí opcional, el comprobador no enumera los textos del programa que faltan en alemán; hazla obligatoria cuando la columna esté completa. La línea de uso `--lang=en|es|fr` es también una clave de la tabla: si la cambias, cámbiala en todas las columnas.

La ventana del programa dibuja sus propios textos con la fuente de depuración de SDL. En las fuentes de SDL3 usadas aquí, esa fuente tiene ASCII y Latin-1 (hasta U+00FF) y dibuja un carácter de relleno para todo lo que está por encima. El alemán, el portugués o el italiano caben; el griego, el cirílico, la `ł` polaca o la `œ` francesa, no. Las páginas web no tienen ese límite, aparte de las fuentes que tenga el visitante.

### Plurales

`many()` conoce dos formas, y una regla además de la del inglés: el francés cuenta el 0 como singular.

```js
  many: (n, single, plural) => tr(n === 1 || n === 0 && now === 'fr' ? single : plural, n),
```

El alemán, el español y el italiano funcionan como el inglés. Un idioma con más formas (polaco, ruso, árabe) necesita que se cambie `many()` para elegir entre más textos, por ejemplo con el `Intl.PluralRules` del navegador, y que cada llamada a `many()` reciba las formas adicionales. Hasta entonces, rodéalo con la redacción ("errores: 2").

### Anchura y puntuación

- Las traducciones son más largas. En las tablas de aquí, el francés ocupa de media en el IDE cerca de un 20 % más que el inglés, el español cerca de un 17 %, y las palabras sueltas pueden doblar su longitud. Los botones toman la anchura de su texto, así que mira la cabecera en una ventana estrecha y en un teléfono; `tests/ide_page.py` comprueba que nada sea más ancho que un teléfono, en el idioma en que se ejecute. Prefiere una palabra corta y pon la explicación en el `title` del botón (la ayuda emergente), que también se traduce.
- La tipografía francesa pone un espacio de no separación antes de `:` `;` `!` `?` y dentro de `« »`. Los archivos `.json` usan U+00A0 para eso, de modo que ninguna línea empieza por la puntuación. Teclea el propio carácter; `tools/lang.py ascii` lo escapa al construir. En `host/lang.c` se usan espacios corrientes.
- Conserva los puntos suspensivos `…` y `{0}` como en el inglés, y no traduzcas lo que el usuario tiene que teclear: `main.c`, `obj`, nombres de opciones.

## Los documentos

Cada `NAME.md` tiene a su lado `NAME.es.md` y `NAME.fr.md`, con la excepción de `CHANGES.md`. Los tres empiezan con la misma línea para cambiar de idioma, con el suyo en negrita:

```text
**English** | [Español](NAME.es.md) | [Français](NAME.fr.md)
```

Los comprueban dos scripts, que forman parte de `make langcheck`:

| script | comprueba |
|---|---|
| `tools/checki18n.py` | que cada página tenga las dos traducciones; la línea de idiomas; los mismos encabezados, nivel por nivel; el mismo número de bloques de código; que no haya traducciones sin página en inglés |
| `tools/checklinks.py` | que cada enlace relativo nombre un archivo existente, y cada `#ancla` un encabezado que esté en él |

```text
A.es.md:1: language switcher should read: [English](A.md) | **Español** | [Français](A.fr.md)
A.es.md: headings differ from A.md from heading 2 on (1 here, 2 in English)
A.es.md: 0 code blocks, A.md has 1
A.fr.md: missing (the translation of A.md)
```

Las anclas se forman a partir de los encabezados, así que una página traducida tiene anclas traducidas: un enlace `04-headless-and-tests.md#...` pasa a ser un enlace a la página `.es.md` con el ancla del encabezado en español. Los bloques de código no se traducen, salvo los comentarios dirigidos al lector. Lo que los scripts no pueden comprobar es que un párrafo que ha cambiado se haya cambiado en los tres; cuando edites una página, edita sus traducciones en el mismo commit.

Un cuarto idioma para los documentos supone tocar `LANGS` y el patrón `TRANSLATED` de `tools/checki18n.py`, una línea de idiomas nueva en cada página existente, y las páginas mismas. La interfaz y los documentos son independientes: se puede traducir cualquiera de los dos sin el otro.

## Pruébalo

1. Ejecuta `python3 -I tools/lang.py check`. Después cambia una letra de un texto en una copia de `ide/build.js` y ejecútalo de nuevo: obtienes un "no translation" y un "not in the program any more" por cada idioma.
2. Abre el IDE, elige Español en el menú y teclea `speed` en un sitio de `main.c` donde no exista tal variable. El titular de la salida está en español; el mensaje del compilador, en inglés.
3. Pon `data-lang="fr"` en el `<div>` de una página con el emulador. Está en francés y el menú ha desaparecido, sea cual sea el idioma del navegador.
4. Ejecuta `./build/native/v32emu --lang=es --help`, y después `V32EMU_LANG=fr ./build/native/v32emu --help`.
5. Haz los pasos del alemán para las páginas en una copia del árbol, con tres textos que elijas, y búscalos en pantalla. Después ejecuta `make langcheck` y lee lo que dice.

Anterior: [Código máquina en hexadecimal](17-machine-code.es.md) · Arriba: [Contenido](README.es.md) · Siguiente: [Mantenerlo en marcha](19-maintenance.es.md)
