[English](18-translating.md) | [Español](18-translating.es.md) | **Français**

# 18. Traduire les pages et le programme

Les pages, l’IDE et le programme de bureau parlent anglais, espagnol et français, et les documents aussi. Ce chapitre montre comment un texte trouve sa traduction à l’exécution, comment les tables sont vérifiées, comment ajouter un texte et comment ajouter une langue, avec l’allemand comme exemple détaillé.

## Sommaire

- [L’idée : l’anglais est la clé](#lidée-langlais-est-la-clé)
- [Dans le navigateur : lang.js](#dans-le-navigateur-langjs)
  - [Les tables](#les-tables)
  - [La langue que reçoit un visiteur](#la-langue-que-reçoit-un-visiteur)
  - [Quand un texte est évalué](#quand-un-texte-est-évalué)
  - [Pourquoi les scripts sont en ASCII](#pourquoi-les-scripts-sont-en-ascii)
- [Dans le programme : host/lang.c](#dans-le-programme-hostlangc)
- [Ce qui reste en anglais](#ce-qui-reste-en-anglais)
- [Vérifier : tools/lang.py](#vérifier-toolslangpy)
- [Ajouter un texte](#ajouter-un-texte)
- [Ajouter une langue](#ajouter-une-langue)
  - [Les pages](#les-pages)
  - [Le programme de bureau](#le-programme-de-bureau)
  - [Les pluriels](#les-pluriels)
  - [La largeur et la ponctuation](#la-largeur-et-la-ponctuation)
- [Les documents](#les-documents)
- [Essayez](#essayez)

## L’idée : l’anglais est la clé

C’est le principe de GNU gettext, sans ses outils. Le source contient le texte anglais, enveloppé dans une fonction :

| où | appel | table |
|---|---|---|
| `web/page.js` (la page de l’émulateur) | `tr('...')`, `many(n, '...', '...')` | `lang/page.es.json`, `lang/page.fr.json` |
| `ide/*.js` | la même chose | `lang/ide.es.json`, `lang/ide.fr.json` |
| `host/*.c` (programme de bureau et émulateur à l’intérieur de la page) | `T("...")` | un tableau C dans `host/lang.c` |

La fonction cherche le texte anglais dans la table de la langue courante. Un texte qui n’y est pas est affiché en anglais : une traduction manquante est un défaut d’aspect, pas une panne. Il n’y a ni numéros de messages ni fichier anglais séparé ; le prix à payer est que la modification d’un texte anglais, ne serait-ce que d’une virgule, laisse ses traductions orphelines tant qu’elles ne sont pas renommées elles aussi. Le vérificateur le signale.

```mermaid
flowchart LR
    json[lang/page.LL.json<br>lang/ide.LL.json] --> py[tools/lang.py js]
    lj[lang/lang.js] --> py
    py --> embed[embed.js]
    py --> ide[ide.js]
    py --> wk[le programme du worker]
    c[host/lang.c] --> exe[v32emu]
    c --> embed
```

## Dans le navigateur : lang.js

`lang/lang.js` fait 25 lignes et définit un seul objet global, `V32LANG`.

| membre | |
|---|---|
| `tr(text, a, b, ...)` | la traduction, avec `{0}`, `{1}` remplacés par les arguments suivants |
| `many(n, single, plural)` | choisit l’un des deux textes d’après `n`, puis `tr()` avec `{0}` = `n` |
| `add(lang, name, table)` | enregistre le nom d’une langue pour le menu et fusionne les textes dans sa table |
| `use(lang)` | fixe la langue courante ; tout ce qui est inconnu vaut l’anglais. `fr_CA` compte comme `fr` |
| `choose(wanted)` | décide de la langue (ci-dessous) |
| `keep(lang)` | retient le choix du visiteur |
| `options()` | les éléments `<option>` du menu |
| `now()`, `names` | la langue courante ; les noms |

```js
const tr = (s, ...v) => ((tables[now] || {})[s] || s).replace(/\{(\d)\}/g, (m, n) => n in v ? v[n] : m);
```

Les emplacements sont numérotés, de sorte qu’une traduction peut les réordonner, ce que le `%s` de `printf` ne permet pas. Seuls les chiffres 0 à 9 sont reconnus.

### Les tables

Une table est un objet JSON, de l’anglais à la traduction :

```text
{
 "Project": "Proyecto",
 "A new project": "Un proyecto nuevo",
 "New…": "Nuevo…",
 ...
```

Le navigateur ne charge jamais ces fichiers. À la compilation, `tools/lang.py js page` (depuis `web/embed.sh`) et `tools/lang.py js ide` (depuis `tools/ide.py`) affichent `lang.js` suivi d’un appel `V32LANG.add(...)` par langue, sans les entrées vides, et le résultat est collé dans `embed.js`, `ide.js` et le programme du worker. Un fichier `.json` modifié demande donc une compilation ; le `Makefile` les énumère comme prérequis avec `$(wildcard lang/page.*)` et `$(wildcard lang/ide.*)`.

La page de l’IDE contient les deux scripts, `ide.js` et l’`embed.js` qu’il charge. La première ligne de `lang.js` est `globalThis.V32LANG = globalThis.V32LANG || ...` : la première copie reste, et les appels `add` du second script fusionnent leurs textes dans elle. Une conséquence : un texte anglais qui figure dans les deux tables a une seule traduction dans la page de l’IDE, la dernière chargée.

### La langue que reçoit un visiteur

`choose()` prend la première de celles-ci qui soit une langue qu’il possède :

1. le `data-lang="es"` de la page elle-même sur le `<div>` ; cela masque aussi le menu ;
2. ce que ce visiteur a choisi auparavant dans le menu, conservé dans `localStorage` (un petit magasin de chaînes par origine, chapitre [10](10-the-ide.fr.md#le-stockage-et-ses-limites)) sous `v32emu:lang` ;
3. les langues préférées du navigateur (`navigator.languages`, l’équivalent de `LANG`), dans leur ordre.

Sinon, l’anglais. L’IDE transmet son `data-lang` à l’émulateur qu’il crée, et le menu des deux pages enregistre la même clé, de sorte qu’un choix fait dans l’une est vu par les autres pages du même serveur.

### Quand un texte est évalué

Un appel de `tr()` est évalué quand la ligne s’exécute, avec la langue courante à ce moment. Cela a des conséquences sur les endroits où les appels peuvent se trouver.

**Dans une page**, `choose()` s’exécute près du début de `page.js` et d’`ide.js`, avant que le HTML ne soit assemblé. Chaque texte à l’écran y est placé une seule fois. Choisir une autre langue dans le menu ne parcourt pas la page pour remplacer les textes : le gestionnaire enregistre le choix, sauvegarde ce qui doit l’être et recharge la page.

```js
$('language').onchange = async e => { V32LANG.keep(e.target.value); await settled(); await save(); location.reload(); };
```

La page de l’émulateur écrit d’abord la carte mémoire pour la même raison, et le jeu en cours recommence.

**Une constante évaluée au chargement** doit venir après `choose()`. Dans une table d’éléments construite quand son script se charge, avant cela, différez l’appel. Les modèles le font avec un accesseur (getter) :

```js
square: { get what() { return tr('C: a picture that moves'); }, ...
```

**Dans le worker**, il y a un second `V32LANG`, distinct (chapitre [11](11-inside-the-ide.fr.md#le-worker) : pas de variables partagées), et ni `localStorage` ni `data-lang` pour choisir. Il est en anglais tant qu’un message ne lui dit pas autre chose. Chaque requête porte la langue de la page, `{ id, lang: V32LANG.now(), ... }` (`request()` dans `ide.js`), et `worker.js` commence par `if (m.lang) V32LANG.use(m.lang);`.

**Les textes écrits dans des fichiers** (les commentaires des fichiers `_regions` générés et des modèles) sont dans la langue de la personne qui les a générés, et le restent.

### Pourquoi les scripts sont en ASCII

`embed.js` et `ide.js` sont chargés dans des pages écrites par d’autres. Une page sans `<meta charset="utf-8">` est lue par un navigateur dans un ancien codage sur 8 bits, et ses scripts le sont aussi quand le serveur ne dit pas leur jeu de caractères : `Español` s’afficherait `EspaÃ±ol`. Les deux scripts passent donc par `tools/lang.py ascii`, qui écrit tout autre caractère sous la forme d’un échappement `\uXXXX` :

```sh
$ printf 'var x = "né";\n' | python3 -I tools/lang.py ascii
var x = "n\u00e9";
```

Un échappement signifie la même chose à l’intérieur d’une chaîne, d’un gabarit de chaîne ou d’une expression régulière JavaScript. Les fichiers `.json` et les sources restent en UTF-8 lisible ; seul le produit de la compilation est échappé. Déclarer un jeu de caractères dans vos propres pages reste une bonne pratique : c’est ce qui affiche *votre* texte.

## Dans le programme : host/lang.c

Les textes du programme de bureau sont des chaînes C, et la table est compilée avec lui :

```c
static const struct { const char *en, *es, *fr; } texts[] = {
    ...
    { "Gamepad %d: %s",
      "Mando %d: %s",
      "Manette %d : %s" },
```

`T()` y cherche avec `strcmp` quand la langue n’est pas l’anglais. Le même code est dans l’émulateur WebAssembly, où `page.js` lui indique la langue de la page par `v32web_language`.

La langue est choisie par le premier de ces éléments :

1. `--lang=en|es|fr` ;
2. la variable d’environnement `V32EMU_LANG` ;
3. les langues préférées de l’ordinateur, telles que SDL les rapporte (la première qui soit l’une des trois).

Les traductions employées comme formats de `printf` doivent garder les mêmes conversions dans le même ordre : le C ne peut pas les réordonner comme le permet `{0}`. Le vérificateur les compare, et il est la seule chose entre une erreur à cet endroit et un plantage : exécutez-le donc.

## Ce qui reste en anglais

| texte | pourquoi |
|---|---|
| les messages de v32cc, v32as, v32lua, v32csharp, v32c++, V32BASIC, MEDIAtoVIRCON | ce sont les programmes de ces projets, employés sans modification ; l’IDE montre ce qu’ils affichent. Leur traduction a sa place dans leurs sources |
| les commandes et les réponses du débogueur | c’est le débogueur de v32sim, avec le même texte que dans v32sim |
| `v32emu-headless` | il est destiné aux scripts, qui comparent sa sortie ; `host/headless.c` n’a pas de `T()` |
| les lignes de commande du journal de compilation, les noms de fichiers, les noms d’options | ce sont des entrées, pas de la prose |
| le texte provisoire « Loading the IDE… » dans `ide.html` | écrit par `tools/ide.py` avant qu’aucun script ne se soit exécuté |

## Vérifier : tools/lang.py

```sh
$ python3 -I tools/lang.py check
translations: es, fr complete
```

Il trouve les appels par motif dans les fichiers énumérés dans `SOURCES`, en tête du script, ainsi que chaque entrée du tableau C, et signale ceci :

| message | signification |
|---|---|
| `ide.es.json: 1 of 538 texts have no translation` | ajoutez l’entrée ; `-v` affiche les clés manquantes en JSON à remplir |
| `ide.es.json: not in the program any more: ...` | le texte anglais a été modifié ou retiré ; renommez ou supprimez l’entrée |
| `ide.fr.json: other {0} in: ...` | les emplacements de la traduction diffèrent de ceux de l’anglais |
| `...: other HTML in: ...` | une balise a été perdue ou ajoutée |
| `host/lang.c: no translation of: ... (main.c)` | un `T()` sans entrée |
| `host/lang.c: other %s in: ...` | les conversions de `printf` diffèrent |
| `ide/build.js: tr() with ${} in it can have no translation: use {0}: ...` | un gabarit de chaîne JavaScript a été passé à `tr()` ; sa valeur n’est connue qu’à l’exécution |

> [!IMPORTANT]
> Seuls les textes littéraux sont trouvés. `tr(message)` avec une variable est invisible au vérificateur, et c’est pourquoi `kindShown` dans `build.js` énumère ses textes un à un. Un nouveau fichier source contenant des textes, un cinquième studio par exemple, doit être ajouté à `SOURCES`, sinon ses textes ne sont jamais vérifiés.

`make langcheck` exécute ce script et les deux vérifications des documents. Le code de sortie est 1 dès que quelque chose est signalé ; il peut donc entrer dans un hook de commit.

## Ajouter un texte

1. Écrivez-le en anglais, dans `tr()` (ou `many()`, ou `T()`). Utilisez `{0}` pour ce qui varie ; ne construisez pas une phrase à partir de morceaux, puisqu’une autre langue les ordonne autrement.
2. Exécutez `python3 -I tools/lang.py check -v` :

   ```text
   ide.es.json: 1 of 538 texts have no translation
   {
    "({0} has {1} files)": ""
   }
   ide.fr.json: 1 of 538 texts have no translation
   ...
   ```

3. Placez l’entrée affichée dans chaque fichier `.json` et traduisez-la. Pour `host/lang.c`, ajoutez une ligne de trois chaînes.
4. Exécutez de nouveau la vérification, puis `make web` ou `make ide`.
5. Regardez-le à l’écran dans chaque langue : `data-lang` sur la page, le menu, ou `--lang=`.

## Ajouter une langue

Ce qui suit ajoute l’allemand à une copie de l’arborescence avec une poignée de textes, assez pour voir fonctionner chaque partie. Une vraie traduction suit les mêmes étapes avec toutes les entrées remplies.

### Les pages

Deux fichiers avec les entrées que vous avez. `lang/ide.de.json` :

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

`lang/page.de.json` de même (`"Reload": "Neu laden"`, ...). Puis une ligne de `tools/lang.py`, qui donne au menu son nom :

```python
NAMES = {'es': 'Español', 'fr': 'Français', 'de': 'Deutsch'}
```

Rien d’autre : les langues sont les fichiers `.json` qui existent, et `choose()` accepte tout ce qui a une table. Faites `make web ide`, et un navigateur dont la langue est `de-DE` affiche **Bauen** et **Ausführen**, le menu énumère `English`, `Deutsch`, `Español`, `Français` avec `Deutsch` sélectionné, une compilation se termine par `Gebaut`, et tout ce qui n’a pas d’entrée est en anglais. La vérification dit maintenant ce qui reste :

```text
page.de.json: 66 of 70 texts have no translation
ide.de.json: 530 of 538 texts have no translation
```

### Le programme de bureau

Le C en demande davantage, parce que la table a une colonne par langue. Quatre modifications :

**1. Une colonne** dans `host/lang.c`, remplie là où vous avez une traduction :

```c
static const struct { const char *en, *es, *fr, *de; } texts[] = {
    ...
    { "Gamepad %d: %s",
      "Mando %d: %s",
      "Manette %d : %s",
      "Gamepad %d: %s" },
```

**2. Un repli.** Une ligne qui s’arrête après trois chaînes a un pointeur nul dans `de`, que `printf` ne doit jamais recevoir comme format. `T()` devient donc :

```c
static int now;                                        // 0 anglais, 1 espagnol, 2 français, 3 allemand

void lang_use(const char *name)
{
    now = !name ? 0 : !strncmp(name, "es", 2) ? 1 : !strncmp(name, "fr", 2) ? 2 : !strncmp(name, "de", 2) ? 3 : 0;
}
...
        for (size_t i = 0; i < sizeof texts / sizeof *texts; i++)
            if (!strcmp(texts[i].en, english)) {
                const char *t = now == 1 ? texts[i].es : now == 2 ? texts[i].fr : texts[i].de;
                return t ? t : english;        // une ligne sans cette langue reste en anglais
            }
```

**3. La langue de l’ordinateur**, dans `choose_language()` de `host/main.c` : ajoutez `|| !SDL_strcmp(c, "de")`.

**4. Le vérificateur.** Son motif pour une ligne attend exactement trois chaînes ; il ne voit donc plus une ligne de quatre et signale son texte comme non traduit. Dans `host()` de `tools/lang.py`, rendez la quatrième facultative :

```python
    for m in re.finditer(r'\{\s*' + lit + r',\s*' + lit + r',\s*' + lit + r'(?:,\s*' + lit + r')?\}', text(p)): rows[join(m[1])] = [join(v) for v in m.groups()[1:] if v]
```

Avec cela, `lang_use("de_DE.UTF-8")` donne la ligne allemande pour `Gamepad %d: %s` et l’anglais pour une ligne qui n’en a pas, et la vérification du tableau C réussit. Comme la quatrième chaîne y est facultative, le vérificateur n’énumère pas les textes allemands manquants du programme ; rendez-la obligatoire une fois la colonne pleine. La ligne d’usage `--lang=en|es|fr` est elle-même une clé de la table : si vous la modifiez, modifiez-la dans toutes les colonnes.

La fenêtre du programme dessine ses propres textes avec la police de débogage de SDL. Dans les sources de SDL3 utilisées ici, cette police a l’ASCII et le Latin-1 (jusqu’à U+00FF) et dessine un caractère de remplacement pour tout ce qui est au-delà. L’allemand, le portugais ou l’italien passent ; le grec, le cyrillique, le `ł` polonais ou le `œ` français, non. Les pages web n’ont pas cette limite, hormis les polices du visiteur.

### Les pluriels

`many()` connaît deux formes, et une seule règle en plus de celle de l’anglais : le français compte 0 comme un singulier.

```js
  many: (n, single, plural) => tr(n === 1 || n === 0 && now === 'fr' ? single : plural, n),
```

L’allemand, l’espagnol et l’italien fonctionnent comme l’anglais. Une langue qui a davantage de formes (polonais, russe, arabe) demande que `many()` soit modifiée pour choisir parmi davantage de textes, par exemple avec `Intl.PluralRules` du navigateur, et que chaque appel de `many()` reçoive les formes supplémentaires. En attendant, tournez la phrase autrement (« erreurs : 2 »).

### La largeur et la ponctuation

- Les traductions sont plus longues. Dans les tables de ce projet, le français fait en moyenne environ 20 % de plus que l’anglais dans l’IDE, l’espagnol environ 17 %, et des mots isolés peuvent doubler. Les boutons prennent la largeur de leur texte : regardez donc l’en-tête dans une fenêtre étroite et sur un téléphone ; `tests/ide_page.py` vérifie que rien n’est plus large qu’un téléphone, dans la langue dans laquelle il s’exécute. Préférez un mot court et mettez l’explication dans le `title` du bouton (l’info-bulle), qui est traduit lui aussi.
- La typographie française met une espace insécable avant `:` `;` `!` `?` et à l’intérieur des `« »`. Les fichiers `.json` emploient U+00A0 pour cela, de sorte qu’une ligne ne commence jamais par la ponctuation. Tapez le caractère lui-même ; `tools/lang.py ascii` l’échappe à la compilation. Dans `host/lang.c`, des espaces ordinaires sont employées.
- Gardez les points de suspension `…` et les `{0}` comme dans l’anglais, et ne traduisez pas ce que l’utilisateur doit taper : `main.c`, `obj`, les noms d’options.

## Les documents

Chaque `NAME.md` a à côté de lui `NAME.es.md` et `NAME.fr.md`, `CHANGES.md` excepté. Chacun des trois commence par la même ligne de choix de la langue, la sienne en gras :

```text
**English** | [Español](NAME.es.md) | [Français](NAME.fr.md)
```

Deux scripts les vérifient, tous deux compris dans `make langcheck` :

| script | vérifie |
|---|---|
| `tools/checki18n.py` | chaque page a ses deux traductions ; la ligne de choix de la langue ; les mêmes titres, niveau par niveau ; le même nombre de blocs de code ; pas de traduction sans page anglaise |
| `tools/checklinks.py` | chaque lien relatif nomme un fichier existant, et chaque `#anchor` un titre qui s’y trouve |

```text
A.es.md:1: language switcher should read: [English](A.md) | **Español** | [Français](A.fr.md)
A.es.md: headings differ from A.md from heading 2 on (1 here, 2 in English)
A.es.md: 0 code blocks, A.md has 1
A.fr.md: missing (the translation of A.md)
```

Les ancres sont fabriquées à partir des titres, de sorte qu’une page traduite a des ancres traduites : un lien `04-headless-and-tests.md#...` devient un lien vers la page `.es.md` avec l’ancre du titre espagnol. Les blocs de code ne sont pas traduits, sauf les commentaires destinés au lecteur. Ce que les scripts ne peuvent pas vérifier, c’est qu’un paragraphe modifié l’a été dans les trois ; quand vous modifiez une page, modifiez ses traductions dans le même commit.

Une quatrième langue pour les documents demande de modifier `LANGS` et le motif `TRANSLATED` dans `tools/checki18n.py`, une nouvelle ligne de choix de la langue dans chaque page existante, et les pages elles-mêmes. L’interface et les documents sont indépendants : on peut traduire l’un sans l’autre.

## Essayez

1. Exécutez `python3 -I tools/lang.py check`. Changez ensuite une lettre d’un texte dans une copie d’`ide/build.js` et exécutez-le de nouveau : vous obtenez, pour chaque langue, un « no translation » et un « not in the program any more ».
2. Ouvrez l’IDE, choisissez Français dans le menu et tapez `speed` là où aucune variable de ce nom n’existe dans `main.c`. Le titre de la sortie est en français ; le message du compilateur est en anglais.
3. Mettez `data-lang="fr"` sur le `<div>` d’une page avec l’émulateur. Elle est en français et le menu a disparu, quelle que soit la langue du navigateur.
4. Exécutez `./build/native/v32emu --lang=es --help`, puis `V32EMU_LANG=fr ./build/native/v32emu --help`.
5. Suivez les étapes de l’allemand pour les pages dans une copie de l’arborescence, avec trois textes de votre choix, et retrouvez-les à l’écran. Exécutez ensuite `make langcheck` et lisez ce qu’il dit.

Précédent : [Le code machine en hexadécimal](17-machine-code.fr.md) · [Sommaire](README.fr.md) · Suivant : [Le maintenir en service](19-maintenance.fr.md)
