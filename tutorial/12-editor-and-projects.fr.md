[English](12-editor-and-projects.md) | [Español](12-editor-and-projects.es.md) | **Français**

# 12. Dans l’IDE, l’éditeur et les projets

Le chapitre [11](11-inside-the-ide.fr.md) était le worker : des fichiers en entrée, une cartouche en sortie. Celui-ci est l’autre moitié, la page. Il montre comment de nombreux fichiers source deviennent un seul script, comment l’éditeur CodeMirror est assemblé et reconstruit, où les projets sont stockés et quand ils sont enregistrés, comment sont traités les dossiers et les fichiers zip, comment se branchent les éditeurs de textures, de cartes de tuiles et de sons, et comment l’étendre et le tester.

## Sommaire

- [Les mots du développement web](#les-mots-du-développement-web)
- [Comment un seul fichier est fabriqué](#comment-un-seul-fichier-est-fabriqué)
- [CodeMirror 6](#codemirror-6)
  - [État, vue, extensions](#état-vue-extensions)
  - [editor.mjs, fonction par fonction](#editormjs-fonction-par-fonction)
  - [La gouttière des points d’arrêt et la ligne marquée](#la-gouttière-des-points-darrêt-et-la-ligne-marquée)
  - [Les marques de lint](#les-marques-de-lint)
  - [La complétion](#la-complétion)
  - [Reconstruire editor.js](#reconstruire-editorjs)
  - [Les touches de vi](#les-touches-de-vi)
- [Le modèle de projet](#le-modèle-de-projet)
  - [IndexedDB](#indexeddb)
  - [Quand les choses sont enregistrées](#quand-les-choses-sont-enregistrées)
  - [Les dossiers sur disque](#les-dossiers-sur-disque)
  - [Dossiers déposés et fichiers zip](#dossiers-déposés-et-fichiers-zip)
- [Les studios](#les-studios)
  - [Le code de régions généré](#le-code-de-régions-généré)
- [Les exemples des tutoriels comme projets](#les-exemples-des-tutoriels-comme-projets)
- [Les modèles, et comment en ajouter un](#les-modèles-et-comment-en-ajouter-un)
- [window.v32ide](#windowv32ide)
- [Tester la page](#tester-la-page)
- [Essayez](#essayez)

## Les mots du développement web

| mot | signification | idée Unix ou C la plus proche, et là où elle s’arrête |
|---|---|---|
| **DOM** | l’arbre d’objets que le navigateur construit à partir du HTML ; modifier un objet modifie l’écran | l’arbre de widgets d’une bibliothèque d’interface graphique ; il n’y a pas de réaffichage explicite |
| **événement** (event) | une touche, un clic ou une minuterie, remis à une fonction enregistrée (un gestionnaire) | un gestionnaire de signal, sauf que les gestionnaires n’interrompent jamais le code en cours : ils sont mis en file |
| **promise**, `async`, `await` | un résultat qui arrive plus tard, et la syntaxe pour l’attendre sans bloquer | une tâche et `wait`, à l’intérieur d’un seul thread |
| **script** | un fichier JavaScript qu’une page charge avec `<script>` | tous les scripts partagent un même espace de noms global, comme des fichiers objets liés sans `static` |
| **bundler** | un programme qui résout les lignes `import` de nombreux fichiers source et écrit un seul script | `ld` avec une bibliothèque statique : les parties inutilisées sont abandonnées |
| **debounce** (anti-rebond) | relancer une minuterie à chaque événement et agir quand elle expire | attendre que l’entrée soit restée calme pendant n millisecondes, comme le fait `VTIME` pour un terminal |

## Comment un seul fichier est fabriqué

`ide.js` est une concaténation. Il n’y a pas de système de compilation web : `tools/ide.py`, environ 110 lignes de Python, lit les morceaux et les écrit l’un après l’autre avec une bannière de licence en tête.

| partie | provenance | taille dans la compilation utilisée ici |
|---|---|---|
| l’éditeur | `ide/editor.js` (versionné dans le dépôt) | 551 Ko |
| les feuilles de style, sous forme de chaîne `V32IDE_CSS` | `ide.css`, `pixels.css`, `tiles.css`, `tone.css`, `wave.css` | 25 Ko |
| le programme entier du worker, sous forme de chaîne `V32IDE_WORKER` | les outils (compressés), leurs chargeurs, les tables de messages, `audio.js`, `tmx.js`, `build.js`, `worker.js` | 2,9 Mo |
| les scripts de la page | les traductions, `tmx.js`, `build.js`, les quatre studios, les décodeurs de sons, `templates.js`, `ide.js` | 541 Ko |

L’ordre compte comme dans un fichier C sans prototypes : chaque partie définit un nom global (`V32EDITOR`, `V32TMX`, `V32BUILD`, `V32PIXELS`, `V32TILES`, `V32TONE`, `V32WAVE`, `V32AUDIO`, `V32TEMPLATES`) qu’utilisent les parties suivantes. La plupart des parties sont enveloppées dans une fonction appelée aussitôt, qui renvoie ses membres publics : c’est la manière habituelle en JavaScript d’obtenir `static` :

```js
const V32PIXELS = (() => {
```

`build.js` est inclus deux fois, dans la page (pour `forStock`, `extension` et autres) et dans le worker (pour compiler).

Les feuilles de style et le worker sont à l’intérieur du script pour qu’un seul `<script src>` suffise à une page. `ide.js` crée un élément `<style>` à partir de la chaîne, écrit son HTML dans le `<div data-v32ide>` et démarre le worker à partir d’un Blob (chapitre [11](11-inside-the-ide.fr.md#le-worker)). Pour `v32ide.html`, `ide.py` insère aussi `media.js` et `ide.js` dans une page, et met `embed.js` dans une variable chaîne, avec `</script` échappé pour que l’analyseur HTML ne ferme pas l’élément trop tôt.

L’émulateur ne fait pas partie de `ide.js`. La page ajoute un `<div data-v32emu>` et charge `embed.js` (chapitre [9](09-inside-the-page.fr.md)). Elle le pilote par `window.v32emu`, défini à la fin de `web/page.js`.

## CodeMirror 6

Un navigateur a un `<textarea>`, qui est le `gets()` des éditeurs : du texte en entrée, du texte en sortie, pas de couleurs, pas de gouttière. CodeMirror est une bibliothèque qui dessine un éditeur de code dans le DOM. C’est la seule dépendance tierce de la page.

### État, vue, extensions

Trois idées suffisent pour lire `ide/editor.mjs`.

- **L’état** (`EditorState`) : une valeur immuable qui contient le document, la sélection, l’historique d’annulation et tout ce que les extensions ont ajouté. Il n’est jamais modifié. Un changement est une **transaction** qui produit un nouvel état à partir de l’ancien.
- **La vue** (`EditorView`) : l’objet à l’écran. Elle montre un seul état ; `view.dispatch(...)` applique une transaction et redessine ce qui diffère.
- **Les extensions** : tout le reste. Les numéros de ligne, les raccourcis clavier, un langage, une gouttière, un thème de couleurs sont des valeurs dans une liste donnée à l’état à sa création. Sans extensions, l’éditeur ne fait presque rien.

Les extensions conservent leurs propres données dans l’état au moyen d’un **StateField** : un emplacement avec une fonction `create` et une fonction `update(value, transaction)`, un repli (fold) sur les transactions. Pour changer un champ de l’extérieur, une transaction transporte un **StateEffect**, un message typé que le champ recherche.

Pour la coloration, un **StreamLanguage** est un analyseur lexical écrit à la main : on lui donne un curseur sur une ligne et un petit enregistrement d’état, il consomme un lexème et renvoie son genre. C’est flex sans le générateur. Un analyseur syntaxique complet (tel que celui qu’utilise `cpp()` pour le C) est un mécanisme différent et plus lourd.

### editor.mjs, fonction par fonction

| nom | ce que c’est |
|---|---|
| `opcodes`, `words`, `registers` | les mnémoniques de Vircon32 et un motif pour les noms de registres |
| `assembly` | StreamLanguage pour v32asm : commentaires, chaînes, directives `%`, nombres, étiquettes ; un mnémonique n’est un mot-clé que s’il est le premier mot d’une ligne |
| `basicWords`, `basicCode` | StreamLanguage pour V32BASIC, avec les métacommandes `'$` et les étiquettes |
| `csCode`, `luaCode` | les anciens modes C# et Lua de CodeMirror, enveloppés, avec leurs marqueurs de commentaire |
| C et C++ | le paquet `cpp()`, un véritable analyseur syntaxique |
| `look`, `colors` | le thème sombre (du CSS sous forme d’objet) et la couleur de chaque genre de lexème |
| `setBreaks`, `setHere` | les deux effets d’état |
| `dot`, `breaks` | le marqueur de point d’arrêt et le champ qui en contient l’ensemble |
| `hereLine`, `here` | la décoration de la ligne où se trouve le débogueur, et son champ |
| `breakLines(state)` | les positions du champ converties en numéros de ligne |
| `make(parent, on)` | crée l’éditeur et renvoie l’objet qu’utilise la page |

L’analyseur lexical de l’assembleur en montre le style. `s` est le flux, `st` l’état :

```js
  token(s, st) {
    if (s.sol()) st.fresh = true;
    if (s.eatSpace()) return null;
    if (s.eat(';')) { s.skipToEnd(); return 'comment'; }
```

À l’intérieur de `make` :

- `source(ctx)` est la fonction de complétion ;
- `extensions(file)` construit la liste pour un fichier : le langage est choisi d’après l’extension du fichier, la gouttière des points d’arrêt n’existe que pour les sources de programme, et les touches de la page (`Mod-Enter`, F9 et ainsi de suite) reçoivent la priorité la plus haute pour qu’aucun raccourci par défaut ne les prenne ;
- `fresh(file, text, lines)` crée un état avec ses points d’arrêt posés.

L’objet renvoyé :

| méthode | ce qu’elle fait |
|---|---|
| `show(file, text, lines)` | conserve l’état du fichier courant, puis installe celui du nouveau. Un état conservé est réutilisé si son texte correspond encore, de sorte que chaque fichier a son propre historique d’annulation et son curseur |
| `forget(file)` | abandonne un état conservé (le fichier a été modifié ailleurs, renommé ou supprimé) |
| `text()` | le document sous forme de chaîne |
| `messages(list)` | les soulignements |
| `go(line, col)` | y place le curseur, au centre, et prend le clavier |
| `here(line)` | marque la ligne du débogueur, 0 pour aucune |
| `lock(yes)` | lecture seule activée ou non, au moyen d’un `Compartment` (une extension qu’on peut remplacer) ; la page s’en sert pour les fichiers que nomme `data-readonly` ([chapitre 21](21-configuring-the-ide.fr.md#data-readonly)) |
| `focus()`, `view` | le clavier ; la vue sous-jacente, utilisée par les tests |

L’écouteur de mise à jour à la fin de la liste d’extensions appelle `on.changed()` quand l’utilisateur édite, et `on.breaksChanged(lines)` quand une modification a déplacé un point d’arrêt.

### La gouttière des points d’arrêt et la ligne marquée

Une gouttière est une colonne à côté du texte. Celle-ci reçoit l’ensemble des marqueurs du champ `breaks` et un gestionnaire `mousedown` sur chaque ligne, qui ajoute la ligne à l’ensemble ou l’en retire :

```js
const breaks = StateField.define({                      // they move with the text
  create: () => RangeSet.empty,
  update(set, tr) {
    set = set.map(tr.changes);
```

Un `RangeSet` contient des positions dans le texte, et non des numéros de ligne, et `map(tr.changes)` les décale à chaque modification. Insérez dix lignes au-dessus d’un point d’arrêt et il descend avec sa ligne. La page enregistre les numéros de ligne par fichier dans le projet (`about.breaks`), et prévient le débogueur quand ils changent (chapitre [15](15-the-debugger.fr.md)).

### Les marques de lint

Dans CodeMirror, les messages du compilateur affichés dans le texte sont des **diagnostics** : un intervalle de caractères, une gravité et un texte. `messages(list)` transforme les `{ line, col, kind, text }` du constructeur en diagnostics. Avec une colonne, le soulignement couvre le mot qui commence là ; sans colonne, la ligne entière. `setDiagnostics` les remplace tous d’un coup. `ide.js` ne transmet que les messages du fichier à l’écran, et marque les autres fichiers dans la liste des fichiers.

### La complétion

La source de complétion renvoie des candidats quand deux caractères d’un mot sont tapés, ou sur Ctrl+Espace. En Lua et en C#, le point fait partie du mot (`sfx.play`, `Video.ClearScreen`). `completeAnyWord`, de la bibliothèque, ajoute les mots déjà présents dans le fichier.

Les listes proviennent des fichiers mêmes des outils ; elles suivent donc les versions intégrées :

| type de fichier | mots | produits par |
|---|---|---|
| `.c`, `.h` | les fonctions et les `#define` des en-têtes de la console, plus vos noms | le worker, à partir de `sdk/include/vircon32/*.h` |
| `.cpp`, `.hpp` | ce qui précède, les mots-clés C++, les noms de `<v32/...>` | `cplusplus()` dans `worker.js` |
| `.cs` | les mots-clés, et les types et membres statiques avec leurs commentaires `///` | `csharp()` dans `worker.js`, à partir des sources de la bibliothèque |
| `.bas` | les instructions et les fonctions du langage | `tools/basicwords.py` à la compilation, à partir du `docs/USAGE.md` de V32BASIC |
| `.lua`, `.p8` | l’API et les mots-clés de v32lua | `tools/luawords.py` à la compilation, à partir des tableaux « Quick reference » du `doc/API.md` de v32lua |
| `.asm`, `.inc` | les codes opération | `opcodes` dans `editor.mjs` |

« Vos noms » sont recueillis à chaque fois par des expressions régulières sur les fichiers du projet (définitions de fonctions, `#define`, étiquettes, `SUB`, affectations Lua). Ce n’est pas un analyseur syntaxique : il propose les noms sans tenir compte de leur portée.

Les deux scripts Python se terminent en erreur s’ils trouvent un nombre de mots anormalement faible (moins de 100 et de 120). Un document de référence réorganisé arrête donc `make ide` au lieu de vider la liste en silence.

### Reconstruire editor.js

CodeMirror est publié sous la forme de nombreux petits paquets sur **npm**, l’archive de paquets du monde JavaScript, et `editor.mjs` fait des `import` depuis ces paquets. Une page de navigateur ne peut pas résoudre ces noms toute seule. **esbuild** est un bundler : il suit les imports, prend ce qui est utilisé et écrit un seul script. Pour tenir Node et le réseau à l’écart de la compilation normale, le résultat `ide/editor.js` est versionné dans le dépôt ; vous n’avez besoin de `tools/editor.sh` qu’après avoir modifié `editor.mjs` ou pour prendre un CodeMirror plus récent.

```sh
$ tools/editor.sh
```

Il écrit `editor.js` et `vi.js` et affiche les deux. Il lui faut Node, npm et une connexion au registre npm. Le script crée un répertoire temporaire, écrit un `package.json` qui nomme les paquets par leur version majeure (`"6"`), exécute `npm install` et assemble le tout :

| option d’esbuild | signification |
|---|---|
| `--bundle` | intégrer les imports |
| `--minify` | raccourcir les noms et supprimer les espaces |
| `--format=iife` | envelopper dans une fonction appelée aussitôt, et non en module ES, pour qu’un simple `<script>` fonctionne |
| `--global-name=V32EDITOR` | les exports deviennent des membres de ce nom global ; `vi.js` a `V32VI` |
| `--legal-comments=none` | les commentaires de licence sont retirés ; le script remet le texte de la licence MIT en tête |

Comme seules les versions majeures sont fixées, une reconstruction à un autre moment peut apporter des versions mineures plus récentes et un fichier différent. Au moment de la rédaction, la reconstruction reproduisait exactement le fichier versionné. Testez la page après tout changement de ce fichier.

### Les touches de vi

**Options**, *touches de vi dans l’éditeur*, les active : un choix de la personne, gardé dans localStorage pour tous les projets, pas un réglage du projet. Les touches sont celles de codemirror-vim ; `ide/vi.mjs` ajoute `:w`, `:make`, `:run`, `:e FILE`, `:cn`, `:cp` et `K` (chercher le mot dans les tutoriels). Là où Ctrl est la touche de commande, Ctrl avec une lettre appartient à vi. Une page peut fixer le choix ou le prérégler ([chapitre 21](21-configuring-the-ide.fr.md#data-options-data-defaults-data-fixed)), et `make ide WITHOUT=vi` écarte les touches.

## Le modèle de projet

`ide.js` garde un seul projet ouvert, dans une poignée de variables :

```js
let name = '', files = {}, about = {}, file = null, folder = null, times = {}, dirty = new Set(), timer = 0, editor, builds = 0;
```

| variable | contenu |
|---|---|
| `name` | le nom du projet |
| `files` | tous les fichiers, du chemin aux octets (`Uint8Array`), tous en mémoire |
| `about` | l’enregistrement du projet : options, points d’arrêt, dernier fichier affiché, et l’identifiant du dossier s’il réside sur disque |
| `file` | le fichier à l’écran |
| `folder`, `times` | le répertoire ouvert, et la date de modification de chaque fichier lors de sa dernière lecture |
| `dirty` | les chemins modifiés et pas encore écrits |

Un fichier, ce sont des octets ; l’éditeur les décode en UTF-8 quand il l’affiche. C’est `isText()` qui décide s’il est montré comme du texte : les extensions connues sont du texte, les extensions binaires connues n’en sont pas, et pour tout le reste `looksText()` examine les 4000 premiers octets à la recherche de caractères de contrôle et d’UTF-8 invalide. C’est ce qui rend un `level.lev` modifiable.

### IndexedDB

**IndexedDB** est un magasin clé-valeur intégré au navigateur, avec des transactions, par origine (chapitre [10](10-the-ide.fr.md#le-stockage-et-ses-limites)). Pensez à un ensemble de fichiers `dbm` à clés triées. Son interface n’est faite que de callbacks ; `ide.js` l’enveloppe dans des promesses en quelques lignes. La base de données `v32ide` a deux magasins d’objets (object stores, des tables) :

| magasin | clé | valeur |
|---|---|---|
| `projects` | `[drawer, project]` | l’enregistrement `about` |
| `files` | `[drawer, project, path]` | les octets du fichier |

Le **tiroir** (drawer) est la partie répertoire de l’adresse de la page, ou `data-storage`. Les clés peuvent être des tableaux, comparés élément par élément, de sorte que « tous les fichiers du projet P » est un intervalle de clés :

```js
const range = (...k) => IDBKeyRange.bound(k, [...k, []]);
```

Un tableau se classe après toute chaîne, donc `[drawer, P, []]` est au-dessus de tous les `[drawer, P, path]`.

Le nom du dernier projet est conservé à part, dans `localStorage`, un magasin plus petit de chaîne à chaîne.

### Quand les choses sont enregistrées

| événement | ce qui se passe |
|---|---|
| une touche dans l’éditeur de texte | les octets sont aussitôt mis à jour dans `files` ; une écriture est programmée après 500 ms de calme |
| un changement dans un studio | le studio le transmet après ses propres 400 ms ; l’écriture suit 200 ms plus tard |
| changement de fichier, compilation, exportation | les changements en attente sont d’abord écrits |
| l’onglet est masqué | `save()` |
| fermeture de l’onglet avec des changements non enregistrés | `save()`, et le navigateur demande s’il faut quitter |

`save()` prend l’ensemble `dirty`, écrit chaque fichier dans le dossier ou la base de données et, en cas d’échec, remet les noms et affiche `échec de l’enregistrement` dans l’en-tête. Les deux dernières lignes existent parce qu’une page n’a aucune occasion fiable de terminer un travail asynchrone une fois fermée.

Un nouveau studio ou un script qui modifie des fichiers doit passer par le même chemin, par `changed`, sans quoi le changement reste seulement en mémoire.

### Les dossiers sur disque

`showDirectoryPicker()` renvoie un **identifiant** (handle) d’un répertoire choisi par l’utilisateur, comparable à un descripteur de fichier ouvert sur un répertoire et limité à ce sous-arbre : la page ne peut rien nommer en dehors. `readFolder()` le parcourt, `toDisk()` écrit un fichier (le navigateur remplace le contenu du fichier quand le rédacteur est fermé).

Les identifiants peuvent être stockés dans IndexedDB ; la liste des projets se souvient donc des dossiers ouverts. L’autorisation ne persiste pas de la même façon : `openProject()` interroge `queryPermission` et, au besoin, `requestPermission`, qui doit suivre un clic.

Il n’y a pas de notification de changement de fichier. `fromDisk()` s’exécute avant chaque compilation : il parcourt de nouveau le dossier, en ne relisant que les fichiers dont la date de modification diffère de `times`, et rafraîchit l’éditeur si le fichier à l’écran a changé. Il écrit et enregistre d’abord les changements de la page elle-même ; si les deux côtés ont modifié le même fichier, le texte de l’IDE est donc écrit par-dessus l’autre. Ne modifiez pas un fichier à deux endroits à la fois.

### Dossiers déposés et fichiers zip

Un événement de dépôt donne une liste d’éléments. Pour un répertoire, `webkitGetAsEntry()` renvoie une entrée que parcourt `readEntry()` ; `readEntries` renvoie un répertoire par lots, on l’appelle donc jusqu’à ce qu’il ne renvoie plus rien. Dans les navigateurs sans sélecteur de répertoire, un `<input webkitdirectory>` donne une liste plate de fichiers avec des chemins relatifs. Les deux créent un projet stocké ordinaire. (Les noms commençant par `webkit` sont historiques ; les autres navigateurs les implémentent.)

Le zip est lu et écrit par la page elle-même. `zip()` écrit chaque fichier stocké, sans compression, avec un CRC-32, le drapeau des noms en UTF-8 et la date au format DOS, puis le répertoire central. `unzip()` lit le répertoire central à partir de la fin et accepte les méthodes 0 (stocké) et 8 (deflate, via `DecompressionStream`). Il retire les fichiers qu’ajoute macOS (`__MACOSX/`, `._*`, `.DS_Store`) et un dossier unique enveloppant tout. Les archives chiffrées et Zip64 ne sont pas prises en charge.

Tous les chemins venant de l’extérieur passent par `usable()`, qui supprime les composants `..` et `.` et remplace les caractères que les systèmes de fichiers refusent. C’est la protection contre un zip qui tenterait d’écrire hors du dossier.

## Les studios

L’éditeur de textures, l’éditeur de cartes de tuiles, l’éditeur de musique et l’éditeur de sons sont appelés des **studios** dans `ide.js`. La page ne sait pas ce qu’ils dessinent. Elle connaît cette table :

```js
const studios = {
  pixels: { files: /\.png$/i, make: at => V32PIXELS.make(at, { ...also, regions: regionsChanged }), show: (s, f) => s.show(f, files[f], files[stem(f) + '.regions'] && text(files[stem(f) + '.regions'])) },
  tone: { files: /\.tone$/i, make: at => V32TONE.make(at, { ...also, wav: (data, name) => addFile(folderOf(opened.f) + name, data), edit: (name, line) => { showFile(name, true); editor.go(line || 1); } }), show: (s, f) => s.show(f, text(files[f])) },
  tiles: { files: /\.(tmx|vmap)$/i, make: at => V32TILES.make(at, { ...also, files: () => files, stock: () => language() === 'c' && !!chosen().stock }), show: (s, f) => s.show(f, files[f]) },
  wave: { files: /\.(wav|ogg|mp3|flac|aiff?|opus|m4a|aac|wma|au|voc)$/i, make: at => V32WAVE.make(at, also), show: (s, f) => s.show(f, files[f]) }
};
```

L’interface tient en cinq éléments, une classe abstraite par convention :

| membre | contrat |
|---|---|
| `make(element, hooks)` | construire l’éditeur à l’intérieur d’un élément ; appelé une fois, à la première utilisation |
| `show(...)` | éditer ce fichier ; les arguments sont au choix de l’entrée de la table |
| `hide()` | arrêter les minuteries, le son et l’animation |
| `flush()` | transmettre maintenant les changements en attente ; peut renvoyer une promesse |
| `hooks.changed(data, name)` | la façon pour le studio d’écrire un fichier : octets ou texte |

`hooks` offre aussi `audio()` (les décodeurs), `error(text)` et `language()` ; l’éditeur de cartes reçoit `files()`, pour lire l’image des tuiles, et `stock()`. L’affichage d’un fichier est sérialisé sur une chaîne de promesses (`art`), de sorte qu’un flush lent d’un fichier ne peut pas écrire dans le suivant. Un cinquième studio, qui montrerait un fichier `.vtex` comme une image par exemple, demande un objet avec ces membres, une ligne dans la table, son nom dans la liste `EDITORS` pour qu’une page puisse le laisser de côté, son script et sa feuille de style dans `tools/ide.py` (et son nom dans `PARTS` au même endroit, pour que `WITHOUT=` puisse l’écarter), et rien dans le `Makefile`, dont le `$(wildcard ide/*)` les couvre déjà. Les studios qu’a une page sont fixés par `data-editors` ([chapitre 21](21-configuring-the-ide.fr.md#data-editors)), et aucun studio ne s’ouvre pour un fichier verrouillé. Les chapitres [13](13-textures.fr.md), [20](20-tile-maps.fr.md) et [14](14-sound.fr.md) décrivent les quatre qui existent.

### Le code de régions généré

L’éditeur de textures enregistre les régions dans `NAME.regions`, une par ligne. `regionsChanged()` écrit aussi un fichier source qui les définit, dans le langage du projet, décidé par `language()` :

| langage | fichier |
|---|---|
| C | `NAME_regions.h` |
| C++ | `NAME_regions.hpp` |
| C# | `NAME_regions.cs` |
| BASIC | `NAME_regions.bi` |
| Lua | `NAME_regions.lua` |
| assembleur | `NAME_regions.inc` |

Le texte vient de `V32PIXELS.code()`, qui fonctionne aussi sans page. Pour une région appelée `WHOLE` dans `ball.png`, la sortie en C contient `#define BALL_WHOLE 0` et une fonction `define_regions_ball( int texture )`. Le fichier est réécrit à chaque changement et le dit dans sa première ligne. Comme c’est un fichier de projet ordinaire, une compilation native du projet exporté n’a besoin de rien venant de l’IDE.

`language()` interroge `V32BUILD.sources(files, name)`, la fonction même par laquelle commence `build()` (chapitre [10](10-the-ide.fr.md#comment-lide-décide-de-ce-quest-un-projet)), de sorte que le code généré est toujours dans le langage qui est compilé. Un projet sans aucune source compte comme du C.

## Les exemples des tutoriels comme projets

Avec les tutoriels à côté du programme ([docs/IDE.fr.md](../docs/IDE.fr.md#lire-à-côté-du-programme)), un lien vers un exemple l’ouvre comme un projet. `library.json` nomme les fichiers qu’il faut au programme, et seuls ceux-là sont téléchargés. Le projet se souvient de l’exemple dont il vient : rouvert, l’IDE demande s’il faut continuer avec votre copie ou en faire une nouvelle. Dès lors, c’est un projet ordinaire.

## Les modèles, et comment en ajouter un

`ide/templates.js` est une table : une clé, une description, une fonction renvoyant les fichiers et, quand la clé n’est pas elle-même le nom d’un langage, `language`. `beginnings()` dans `ide.js` en tire la liste de la boîte de dialogue **Nouveau…** : les entrées dont la page a le langage, ou celles que nomme `data-templates` ([chapitre 21](21-configuring-the-ide.fr.md#data-templates)). Une entrée sans langage connu d’elle n’est pas listée. Les images et les sons ne sont pas stockés dans le fichier ; `picture()` en dessine une sur un canvas hors écran et `wav()` en calcule un.

Pour ajouter un modèle, placez une entrée dans l’objet que renvoie `V32TEMPLATES`. Celle-ci va avant l’entrée `asm:` :

```js
square: { language: 'c', get what() { return tr('C: a picture that moves'); }, files: async () => ({ 'main.c': `#include "video.h"
#include "input.h"
#include "time.h"

#title "Square"
#texture TEX_SQUARE "square.png"

void main( void )
{
    int x = 312;

    select_texture( TEX_SQUARE );
    define_region( 0,0, 15,15, 0,0 );
    select_gamepad( 0 );

    while( true )
    {
        int dx, dy;
        gamepad_direction( &dx, &dy );
        x += 3 * dx;

        clear_screen( color_black );
        draw_region_at( x, 172 );
        end_frame();
    }
}
`, 'square.png': await picture(16, 16, g => { g.fillStyle = '#ffd060'; g.fillRect(0, 0, 16, 16); }) }) },
```

La source est une chaîne gabarit JavaScript (accents graves) : une barre oblique inverse ou un `${` dans le texte C doit être échappé. `tr(...)` marque la description pour la traduction ; ajoutez ses textes espagnol et français à `lang/ide.es.json` et `lang/ide.fr.json`, sans quoi `make langcheck` le signale (chapitre [18](18-translating.fr.md)). Ensuite :

```sh
make ide SDL3_WEB=$HOME/sdl3-web
```

Seul `tools/ide.py` a quelque chose à faire, puisqu’aucun outil n’a changé. Le nouveau projet se compile :

```text
v32cc -g -Wall main.c -o obj/try.asm --rom-xml obj/try.xml --rom-xml-ext --no-build-scripts
v32as -g obj/try.asm -o obj/try.vbin --no-build-scripts
try.v32: 245 words of program, 1 texture, 0 sounds, 3 KB, in 0.5 s
```

Pour un cours, c’est une façon de distribuer un point de départ ; l’autre est une page de devoir (chapitre [10](10-the-ide.fr.md#une-page-pour-un-devoir)), qui ne demande aucune recompilation.

## window.v32ide

`ide.js` publie un objet pour les autres scripts et pour la console de développement du navigateur (F12) :

| membre | |
|---|---|
| `build()` | compiler ; une promesse du résultat du chapitre [11](11-inside-the-ide.fr.md#build-la-chaîne-de-compilation), ou `null` si une compilation est en cours |
| `run()` | compiler et démarrer |
| `files()` | les fichiers du projet ouvert, du chemin aux octets |
| `result()` | le résultat de la dernière compilation |
| `studio(k)` | le studio `pixels`, `tiles`, `tone` ou `wave` |
| `settled()` | une promesse : les changements en attente des studios sont dans `files()` |
| `stoppedAt()` | `{ file, line }` là où se trouve le débogueur, ou `null` |
| `editor` | l’objet de `make()` |
| `words(file)` | la liste de complétion d’un fichier |

```js
(await window.v32ide.build()).words                       // size of the program
new TextDecoder().decode(window.v32ide.files()['main.c'])  // a file as text
```

Il apparaît quand le démarrage est terminé ; un script doit donc l’attendre. Il est destiné aux tests et aux petits ajouts ; ce sont les rouages internes de la page en cours d’exécution, pas une API stable.

## Tester la page

`build.js` est testé dans Node (chapitre [11](11-inside-the-ide.fr.md#comment-légalité-avec-les-outils-natifs-est-testée)). La page demande un navigateur. **Playwright** est une bibliothèque qui pilote un vrai navigateur depuis un script, en cliquant et en lisant comme le ferait un utilisateur ; `expect` pour une interface graphique. Les tests utilisent sa liaison Python avec Chromium.

`tests/ide_page.py WEB_BUILD` sert le répertoire sur un port local libre et passe en revue l’écriture, les erreurs, l’exécution, les points d’arrêt, tous les modèles, les projets, le zip, les dossiers et `v32ide.html` :

```sh
$ python3 tests/ide_page.py build/web
...
ok    a folder that is dropped becomes a project
ok    ... and builds
...
ok    an assignment page begins with its files
ok    nothing is wider than a phone
ok    v32ide.html, from disk
```

Un test de votre propre modèle est court. Il prend le répertoire de compilation en argument :

```python
import functools, http.server, sys, threading
from playwright.sync_api import sync_playwright
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=sys.argv[1]))
threading.Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    browser = pw.chromium.launch(); page = browser.new_page()
    page.on('pageerror', lambda e: print('page error:', e))
    page.goto('http://127.0.0.1:%d/ide.html' % server.server_port)
    page.wait_for_function('window.v32ide')
    page.locator('[data-id=new]').first.click()
    page.locator('dialog [name=name]').fill('try')
    page.locator('dialog [value=square]').check()
    page.locator('dialog button[value=yes]').click()
    page.wait_for_function("window.v32ide.files()['square.png']")
    r = page.evaluate('window.v32ide.build().then(r => [r.ok, r.words, r.log])')
    print(r[0], r[1], 'words'); print('\n'.join(r[2]))
    browser.close()
server.shutdown()
```

Il affiche `True 245 words` et le journal. Chaque lancement démarre avec un profil de navigateur vide ; il ne reste donc aucun projet d’une exécution antérieure. La page doit être servie en HTTP, comme ici ; `file://` ne fonctionne que pour `v32ide.html`.

L’émulateur a ses propres éléments avec des attributs `data-id` à l’intérieur de `.machine` ; le test existant les exclut avec `:not(.machine *)` quand il cherche un bouton de l’IDE.

`tests/tiles_page.py` fait de même pour l’éditeur de cartes, l’optimiseur et les attributs qui restreignent une page.

## Essayez

1. Ouvrez la console de développement sur l’IDE et exécutez `window.v32ide.words('main.c').length`. Ajoutez une fonction à `main.c` et exécutez-le de nouveau : le nombre augmente d’une unité.
2. Posez un point d’arrêt, puis insérez trois lignes au-dessus. Le point descend avec sa ligne, et le prochain Exécuter s’arrête au nouveau numéro de ligne.
3. Dans la vue du stockage des outils de développement, trouvez la base de données `v32ide`. Les clés de `files` sont des tableaux de trois éléments commençant par le répertoire de la page.
4. Ajoutez le modèle `square`, recompilez et exécutez le script Playwright ci-dessus. Modifiez `define_region` pour ne dessiner que la moitié gauche de l’image et observez la différence dans l’émulateur.
5. Changez la couleur de `.cm-here` dans `editor.mjs`, exécutez `tools/editor.sh` et `make ide`, et arrêtez-vous sur un point d’arrêt. La ligne marquée a votre couleur. `git diff --stat` (si votre arbre est sous git) montre que `editor.js` a changé.

Précédent : [Dans l’IDE, les outils dans un worker](11-inside-the-ide.fr.md) · [Sommaire](README.fr.md) · Suivant : [L’éditeur de textures et les images](13-textures.fr.md)
