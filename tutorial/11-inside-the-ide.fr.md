[English](11-inside-the-ide.md) | [Español](11-inside-the-ide.es.md) | **Français**

# 11. Dans l’IDE, les outils dans un worker

v32cc, v32as et les autres outils sont des programmes C en ligne de commande qui lisent des fichiers, écrivent des fichiers, affichent des diagnostics et se terminent. Ce chapitre montre comment l’IDE les exécute sans modification dans un navigateur : comment ils sont compilés, comment chaque exécution reçoit une sorte de processus neuf et un système de fichiers, comment `fork()` est remplacé, comment l’optimiseur est inséré dans la chaîne, comment la page parle au thread qui fait le travail, et comment un ensemble de fichiers devient une cartouche.

Tout le constructeur est dans `ide/build.js`, qui ne sait rien des pages web. Le même fichier s’exécute dans Node, et le chapitre se termine en l’utilisant depuis une ligne de commande.

## Sommaire

- [Un programme en ligne de commande devenu module](#un-programme-en-ligne-de-commande-devenu-module)
  - [Les options de compilation](#les-options-de-compilation)
  - [Une instance par exécution](#une-instance-par-exécution)
  - [Le bloc sdk](#le-bloc-sdk)
  - [Le dossier du projet en mémoire](#le-dossier-du-projet-en-mémoire)
  - [run, pas à pas](#run-pas-à-pas)
  - [Quels outils sont inclus](#quels-outils-sont-inclus)
- [Là où il y avait des processus](#là-où-il-y-avait-des-processus)
- [Le runtime de v32lua](#le-runtime-de-v32lua)
- [Le worker](#le-worker)
  - [Le démarrage](#le-démarrage)
  - [Les messages](#les-messages)
- [build, la chaîne de compilation](#build-la-chaîne-de-compilation)
  - [L’étape d’optimisation](#létape-doptimisation)
  - [Les diagnostics](#les-diagnostics)
  - [La recherche des textures et des sons](#la-recherche-des-textures-et-des-sons)
  - [L’empaqueteur et la structure de la cartouche](#lempaqueteur-et-la-structure-de-la-cartouche)
  - [Cartes et fichiers de débogage](#cartes-et-fichiers-de-débogage)
  - [media.js à la demande](#mediajs-à-la-demande)
- [Des parties que seule la page possède](#des-parties-que-seule-la-page-possède)
  - [Le lecteur de tutoriels](#le-lecteur-de-tutoriels)
  - [Les touches de vi](#les-touches-de-vi)
- [Le constructeur dans Node](#le-constructeur-dans-node)
- [Comment l’égalité avec les outils natifs est testée](#comment-légalité-avec-les-outils-natifs-est-testée)
- [Essayez](#essayez)

## Un programme en ligne de commande devenu module

**WebAssembly** est un jeu d’instructions pour une machine virtuelle qu’exécutent les navigateurs et Node. Un fichier `.wasm` est comparable à un exécutable : du code plus des données initiales. Un **module** compilé est ce fichier après que le moteur l’a traduit en code de la machine hôte, comme le segment de texte d’un programme chargé et prêt. Une **instance** est un module plus sa propre **mémoire linéaire** (un tableau d’octets plat : les données, le tas et la pile d’un programme C) et ses variables globales. Elle est comparable à un processus. La comparaison s’arrête au système d’exploitation : il n’y en a pas. Une instance ne peut rien faire d’autre que calculer et appeler les fonctions JavaScript qu’on lui a données. Chaque `open`, `write` ou `exit` est un tel appel, auquel répond le code de chargement qu’Emscripten écrit dans le fichier `.js` à côté du `.wasm` (chapitre [6](06-emscripten.fr.md)).

### Les options de compilation

Le `Makefile` compile chaque outil à partir des sources de son projet avec ces options communes :

```makefile
TOOLF   = -O2 -w -sMODULARIZE -sINVOKE_RUN=0 -sEXIT_RUNTIME -sEXPORTED_RUNTIME_METHODS=FS,callMain -sALLOW_MEMORY_GROWTH -sENVIRONMENT=worker,node -sSTACK_SIZE=4MB -sINITIAL_MEMORY=32MB
```

| option | signification | pourquoi |
|---|---|---|
| `-sMODULARIZE` | le `.js` définit une fonction qui crée une instance, au lieu de s’exécuter aussitôt | de nombreuses instances, à la demande |
| `-sEXPORT_NAME=V32CC` | le nom de la fonction (un par outil) | ils sont tous concaténés en un seul script |
| `-sINVOKE_RUN=0` | ne pas appeler `main()` à la création | les fichiers doivent d’abord être en place |
| `-sEXIT_RUNTIME` | à `exit()`, exécuter les gestionnaires `atexit` et vider les tampons de stdio | la sortie est complète, comme avec un processus |
| `-sEXPORTED_RUNTIME_METHODS=FS,callMain` | rendre le système de fichiers et `main()` accessibles depuis JavaScript | c’est là toute l’interface |
| `-sALLOW_MEMORY_GROWTH` | la mémoire linéaire peut grandir | les compilateurs allouent selon leurs besoins |
| `-sSTACK_SIZE=4MB` | la pile C dans la mémoire linéaire | descente récursive sur des arbres syntaxiques profonds |
| `-sENVIRONMENT=worker,node` | le chargeur ne gère que ces hôtes | les outils ne s’exécutent jamais sur le thread de la page |

Les chemins qu’une compilation native fige avec `-D` pointent vers un répertoire `/sdk` qui n’existe qu’à l’intérieur d’une instance : `-DV32CC_INCDIR='"/sdk/include"'`, `-DV32AS_LIBDIR='"/sdk/aslib"'`, et ainsi de suite. Pour le reste, les sources sont intactes.

### Une instance par exécution

Créer une instance renvoie une **promesse** (promise) : un objet représentant un résultat qui n’est pas encore là, auquel vous attachez ce qu’il faudra faire quand il y sera, en gros l’identifiant d’une tâche et son `wait` réunis. `await` dans le code suspend la fonction jusqu’à l’arrivée du résultat.

Le constructeur crée une nouvelle instance pour chaque invocation de chaque outil et la jette ensuite. Une deuxième compilation d’un projet C crée un nouveau v32cc et un nouveau v32as. La raison est que ces programmes sont écrits pour s’exécuter une seule fois :

- les variables globales et `static` gardent leurs valeurs, de sorte qu’un deuxième appel de `main()` démarrerait avec la table des symboles, le compteur d’erreurs et les drapeaux d’options du premier ;
- la mémoire non libérée avant la fin est le style normal d’un compilateur, parce que le noyau la récupère ;
- `exit()` a exécuté les gestionnaires `atexit` et arrêté le runtime C.

Cela se voit dans Node avec le v32cc compilé. En appelant `callMain` deux fois sur une même instance :

```text
call 1 status 0 output file true
call 2 status 1 output file false
```

Le deuxième appel échoue et n’affiche rien. L’autre solution serait de rendre chaque outil réentrant, dans sept projets, pour toujours. Une nouvelle instance coûte beaucoup moins : le module est compilé une seule fois (`WebAssembly.compile`), et l’instancier de nouveau ne fait qu’allouer et initialiser de la mémoire. C’est la différence entre charger un programme depuis le disque et faire un `fork` d’un programme déjà chargé.

### Le bloc sdk

Un outil a besoin de ses en-têtes et de ses bibliothèques. La règle du `Makefile` pour `build/ide/sdk.made` les rassemble :

| répertoire | contenu | provenance |
|---|---|---|
| `include/` | les en-têtes de v32cc, ceux de la console sous `vircon32/` | `V32CC/inc` |
| `lib/` | les bibliothèques C de v32cc (`.v32a`), sans celles du dialecte d’origine ni de v32nix | `V32CC/bin/lib` |
| `aslib/` | les fichiers `.inc` de v32as | `V32AS/lib` |
| `lua/` | les bibliothèques Lua de v32lua, et `words.json` pour la complétion | `V32LUA/lib`, `doc/API.md` |
| `cs/` | la bibliothèque et le runtime C# | `V32CSHARP/lib/v32csharp` |
| `cxx/` | les en-têtes `<v32/...>` et la bibliothèque C de v32c++ | `V32CXX` |
| `basic/` | le runtime de BASIC et `words.json` | `V32BASIC` |

Dans la compilation utilisée ici, cela fait 144 fichiers et environ 3 Mo. Ils voyagent en un seul bloc, fabriqué dans `tools/ide.py` : une longueur de 32 bits en petit-boutiste, une liste JSON de paires `[chemin, taille]` de cette longueur, puis le contenu des fichiers bout à bout. C’est un fichier tar réduit au nécessaire. Le bloc est compressé avec gzip et écrit dans le script sous forme de texte **base64**, puisqu’un script peut contenir du texte mais pas des octets bruts. Les fichiers `.wasm` sont stockés de la même façon. Le worker inverse les deux étapes :

```js
const unpack = async s => new Uint8Array(await new Response(new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
```

`atob` décode le base64 ; `DecompressionStream` est la zlib intégrée au navigateur, utilisée comme un filtre dans un tube.

### Le dossier du projet en mémoire

Le `FS` d’Emscripten est un système de fichiers conservé dans des objets JavaScript, **MEMFS**. Pour le code C, c’est un système de fichiers ordinaire : `fopen`, `readdir` et `stat` fonctionnent. Il est privé à l’instance, commence presque vide (`/tmp`, `/home`, `/dev`, `/proc`) et disparaît avec elle, comme un `tmpfs` monté pour un seul processus.

Avant que `main()` ne s’exécute, le constructeur écrit le sdk sous `/sdk/` et les fichiers du projet sous `/p/`, crée `/p/obj` et fait de `/p` le répertoire courant. Les outils voient donc des chemins relatifs, `main.c`, `src/square.c`, `obj/hello.asm`, et leurs messages nomment les fichiers comme le fait le projet.

### run, pas à pas

Voici la fonction en entier :

```js
function run(tool, args, files, sdk) {
  const said = [];
  return tool({ print: t => said.push(t), printErr: t => said.push(t) }).then(M => {
    const put = (path, data) => { M.FS.mkdirTree(path.replace(/\/[^/]*$/, '') || '/'); M.FS.writeFile(path, data); };
    for (const p in sdk) put('/sdk/' + p, sdk[p]);
    M.FS.mkdirTree('/p/obj');
    for (const p in files) put('/p/' + p, files[p]);
    M.FS.chdir('/p');
    let status;
    try { status = M.callMain(args); } catch (e) { if (e && e.name === 'ExitStatus') status = e.status; else { status = 99; said.push(tr('{0} stopped: {1}', args[0], e)); } }
    const out = {};
    const walk = d => { for (const n of M.FS.readdir(d)) if (n !== '.' && n !== '..') { const p = d + '/' + n; if (M.FS.isDir(M.FS.stat(p).mode)) walk(p); else out[p.slice(3)] = M.FS.readFile(p); } };
    walk('/p');
    return { status, said, files: out };
  });
}
```

1. `tool(...)` crée une instance. `print` et `printErr` sont ce qu’Emscripten appelle pour chaque ligne sur stdout et stderr. Les deux vont dans une même liste, `said`, dans l’ordre d’affichage, comme avec `2>&1`.
2. `put` est un `mkdir -p` suivi d’une écriture.
3. `callMain(args)` construit `argv` en mémoire linéaire et appelle `main`. `argv[0]` est fourni par Emscripten ; `args` est le reste.
4. Le code de sortie. `callMain` le renvoie, ou bien un `exit()` remonte sous forme d’exception JavaScript nommée `ExitStatus`. Tout le reste (un abort, un débordement de pile, la mémoire épuisée) est un plantage de l’outil ; il reçoit le code 99 et une ligne qui dit pourquoi.
5. `walk` relit tous les fichiers sous `/p`, entrées comprises, dans un simple objet allant du chemin aux octets. Cet objet est l’entrée de l’outil suivant. Il n’y a pas de tube entre les outils ; il y a ce répertoire, copié vers l’extérieur puis vers l’intérieur.

`callMain` est synchrone : il rend la main quand le programme se termine. Rien d’autre ne se passe dans ce thread pendant ce temps, et c’est pourquoi cela s’exécute dans un worker.

La mémoire : une instance commence avec 32 Mo et peut grandir jusqu’à la limite par défaut d’Emscripten, 2 Go. Quand `run` se termine, plus rien ne fait référence à l’instance et le ramasse-miettes du moteur la libère. Il n’y a pas de fuites à traquer dans les outils, pour la même raison qu’avec de vrais processus.

### Quels outils sont inclus

`make ide LANGS="c asm"` produit un IDE plus petit ([chapitre 21](21-configuring-the-ide.fr.md#ce-que-make-ide-y-met)). `tools/ide.py` reçoit les
langages, plus `opt` pour l’optimiseur, et possède une table, `all_tools` : pour chaque outil ses fichiers, la fonction qu’Emscripten
a fabriquée, les langages qui en ont besoin et ses répertoires du sdk. Seuls les outils choisis, et leurs parties du sdk, sont écrits
dans `ide.js`. Il écrit aussi deux listes dans le script : `V32IDE_HAS`, les langages pour la page, et `V32IDE_MAKE`, les fonctions
des outils pour le worker. `tools.cc` ou `tools.opt` sont donc tout bonnement absents d’un IDE compilé sans eux, et `build()` vérifie.

## Là où il y avait des processus

v32csharp et V32BASIC sont des traducteurs : ils écrivent du C, puis lancent v32cc par `fork()` et `execvp()` et l’attendent. WebAssembly n’a pas de processus. Le `Makefile` renomme les trois appels à la compilation, pour ces deux outils :

```makefile
-Dfork=ide_fork -Dexecvp=ide_execvp -Dwaitpid=ide_waitpid
```

et lie `ide/handover.c` :

```c
int ide_fork(void) { return 0; }                       // "the child", which goes on to execvp()
int ide_waitpid(int pid, int *status, int options) { (void)pid; (void)options; *status = 0; return 0; }
int ide_execvp(const char *file, char *const *argv)
{
    FILE *f = fopen("obj/next", "w");
    (void)file;
    if (!f) return -1;
    for (argv++; *argv; argv++) fprintf(f, "%s\n", *argv);
    fclose(f);
    exit(0);
}
```

`ide_fork` renvoie 0 : le programme croit donc être le fils et prend le chemin qui fait l’exec. `ide_execvp` écrit la liste des arguments, un par ligne, dans `obj/next` et se termine avec succès. Le constructeur lit ensuite ce fichier et exécute v32cc avec exactement ces arguments, sur les fichiers laissés par le traducteur. La branche du père ne s’exécute jamais ; tout ce qu’un outil ferait après le retour de son compilateur devrait être fait par `build()`.

La liste d’arguments étant celle de l’outil lui-même, l’IDE n’a pas besoin de savoir comment v32csharp appelle v32cc. Le journal d’une compilation C# le montre :

```text
v32csharp -g --no-build-scripts --keep-c main.cs -o obj/game.asm --rom-xml=obj/game.xml
v32cc --hosted -I /sdk/cs -g --rom-xml obj/game.xml --rom-xml-ext --no-build-scripts obj/game.c -o obj/game.asm
v32as -g obj/game.asm -o obj/game.vbin --no-build-scripts
```

Le constructeur ajoute à la liste avant d’exécuter v32cc : `--rom-xml-ext`, et `--emit-hints` quand le programme sera optimisé.

`ide/handover.c` est aussi lié à v32opt, qui appelle `execvp()` sur **lui-même** : quand l’une des indications du compilateur se
révèle fausse, il recommence sans elle. Le constructeur exécute v32opt en boucle tant qu’il laisse un `obj/next` derrière lui.

v32c++ se demande aussi **à lui-même** quels fichiers d’une bibliothèque sont nécessaires à un programme, et lit la réponse par `popen()`. `ide_popen`, dans le même fichier, écrit la question dans `obj/scan.cmd` et met fin à l’exécution. Le constructeur exécute v32c++ avec cette
ligne de commande, garde ce qu’il affiche dans `obj/scan.out` et relance la première commande ; cette fois, `ide_popen` y trouve la réponse. Aucun de ces fichiers n’apparaît parmi ce que produit la compilation.

## Le runtime de v32lua

v32lua transporte son runtime, des morceaux d’assembleur Vircon32, à l’intérieur de son propre exécutable. En natif, il le fait avec la directive d’assembleur `.incbin` dans `src/runtime_embed.S`. Ce fichier est de l’assembleur de la machine hôte, et il n’existe pas ici d’assembleur de ce genre pour WebAssembly. `tools/luaruntime.py` lit le fichier `.S`, prend chaque symbole et le fichier qu’il inclut, et écrit les mêmes symboles en C avec `#embed` :

```c
const char runtime_memory_start[] = {
#embed "runtime/memory.s"
, 0 };
const char runtime_datetime_start[] = {
#embed "runtime/datetime.s"
, 0 };
```

Le `, 0` est le `.byte 0` de l’original. La compilation ajoute `--embed-dir=$(V32LUA)/src` pour que les chemins se résolvent. Une nouvelle section du runtime dans v32lua est prise en compte au prochain `make ide` sans modification ici.

## Le worker

Le JavaScript d’une page s’exécute sur un seul thread, qui dessine aussi la page et traite les entrées, dans une **boucle d’événements** (event loop) : prendre l’événement suivant, exécuter son gestionnaire jusqu’au bout, recommencer. Un long calcul dans un gestionnaire fige tout. Un **Web Worker** est un deuxième thread avec sa propre boucle d’événements et son propre tas. Il ne partage aucune variable avec la page ; les deux échangent des messages avec `postMessage`, qui copie les données (ou, pour un tampon déclaré *transféré*, le remet sans copie, après quoi l’expéditeur ne l’a plus). Pensez à un processus fils relié par une paire de files de messages, à la différence que les messages sont des valeurs structurées, et non des flux d’octets.

`ide/worker.js` est le programme du worker. Il n’est pas récupéré depuis une URL : `ide.js` contient tout son texte dans une chaîne (les outils, `build.js`, `worker.js`), l’enveloppe dans un **Blob**, un fichier en mémoire avec sa propre URL, et démarre un worker à partir de là. Cela garde l’IDE en un seul fichier et lui permet de fonctionner depuis le disque.

### Le démarrage

À sa création, le worker décompresse et compile tous les modules en parallèle (`Promise.all`, qui attend un ensemble de tâches), ceux que nomme `V32IDE_MAKE`, déballe le sdk et construit une table `tools`. Chaque entrée est une fabrique qui instancie le module déjà compilé :

```js
const tool = (make, m) => o => make({ ...o, instantiateWasm: (imports, done) => { WebAssembly.instantiate(m, imports).then(x => done(x, m)); return {}; } });
```

`instantiateWasm` est le crochet d’Emscripten pour dire « je vais créer l’instance moi-même ». Sans lui, le chargeur irait chercher un fichier `.wasm`.

### Les messages

Chaque requête de la page porte un numéro `id`, et la réponse porte le même. `request()` dans `ide.js` tient une table associant les numéros aux promesses en attente, un RPC minimal.

| sens | message | signification |
|---|---|---|
| de la page au worker | `{ id, build: { name, files, options, only }, lang }` | compiler ce projet ; `lang` est la langue des messages |
| du worker à la page | `{ id, result }` | le résultat, avec le tampon de la cartouche transféré |
| de la page au worker | `{ id, headers: true }` | envoyer les mots de complétion |
| du worker à la page | `{ id, result: { c, lua, cxx, bas, cs } }` | lus dans les en-têtes et les bibliothèques du sdk |
| de la page au worker | `{ id, convert: bytes, name, to }` | convertir un fichier avec MEDIAtoVIRCON (pour l’éditeur de sons) |
| du worker à la page | `{ audio, data }` | décodez ce son, s’il vous plaît ; seule la page a Web Audio |
| de la page au worker | `{ audio, left, right }` ou `{ audio, error }` | les échantillons |
| du worker à la page | `{ audio, media: true }` | chargez `media.js`, s’il vous plaît |
| de la page au worker | `{ audio, js, wasm }` ou `{ audio, error }` | son contenu |

Les requêtes vont donc dans les deux sens : pendant que la page attend une compilation, le worker peut demander quelque chose à la page et l’attendre. Aucun des deux ne se bloque, parce que les deux côtés ne font qu’enregistrer ce qu’il faudra faire à l’arrivée d’une réponse. Une compilation qui échoue à l’intérieur du constructeur répond quand même, avec `ok: false` et la raison dans `log`.

## build, la chaîne de compilation

`build({ name, files, options, only }, tools, decodeAudio)` prend un projet sous la forme d’un objet allant du chemin aux octets et renvoie :

```js
//     -> { ok, log, messages: [{ file, line, col, kind, text }], rom, debug: { name: Uint8Array }, words, title }
```

Le choix du langage est décrit au chapitre [10](10-the-ide.fr.md#comment-lide-décide-de-ce-quest-un-projet). Un langage pour lequel il n’y a pas d’outils, ou qui ne figure pas dans `only` (le `data-languages` de la page), arrête la compilation là. Ce qui suit :

```mermaid
flowchart TD
    tmx[cartes .tmx] -->|maps| files[fichiers du projet + obj/*.vmap]
    files --> lang{langage}
    lang -->|.cs| cs[v32csharp] -->|obj/next| cc1[v32cc]
    lang -->|.bas| bas[V32BASIC] -->|obj/next| cc2[v32cc]
    lang -->|.cpp, ou C via v32c| cxx[v32c++] -->|obj/NAME.c| cc3[v32cc]
    lang -->|.c| cc4[v32cc]
    lang -->|.lua .p8 .tic| lua[v32lua]
    lang -->|.asm| as
    cc1 --> opt[v32opt, si demandé]
    cc2 --> opt
    cc3 --> opt
    cc4 --> opt
    lua --> opt
    opt --> as[v32as]
    as -->|obj/NAME.vbin| pack[pack]
    xml[définition de ROM] --> res[trouver et convertir textures et sons]
    res -->|.vtex .vsnd| pack
    pack --> rom[NAME.v32]
```

Chaque flèche entre deux outils représente du texte assembleur ou C dans l’objet des fichiers. Le journal enregistre chaque ligne de commande avant de l’exécuter, et c’est ainsi que vous pouvez reproduire une compilation en natif.

Les erreurs que le constructeur trouve lui-même (aucun programme à compiler, un fichier introuvable, une image trop grande) sont levées sous la forme d’une classe `Wrong` et finissent en messages semblables à ceux des compilateurs.

### L’étape d’optimisation

Le niveau est `options.optimize`, ou à défaut un `-O1`, `-O2`, `-O3` ou `-Os` trouvé parmi les mots d’options de v32csharp, v32cc,
V32BASIC ou v32lua. Il est utilisé si le langage n’est pas l’assembleur et si `tools.opt` existe. Ces mots sont alors retirés des
lignes des compilateurs, v32cc reçoit `--emit-hints`, et entre le compilateur et l’assembleur, l’assembleur produit par le
compilateur est mis de côté sous `obj/NAME.unopt.asm` et v32opt écrit `obj/NAME.asm` à partir de lui :

```text
v32cc -g -Wall --emit-hints main.c -o obj/game.asm --rom-xml obj/game.xml --rom-xml-ext --no-build-scripts
v32opt -O2 obj/game.unopt.asm -o obj/game.asm
v32as -g obj/game.asm -o obj/game.vbin --no-build-scripts
```

Les tables de lignes de v32cc décrivent le texte d’avant l’optimisation, le constructeur les supprime donc ; v32as en fabrique de
nouvelles à partir des commentaires `;@src` que v32opt conserve. C’est pourquoi les points d’arrêt fonctionnent dans le programme
optimisé, dans la mesure où une ligne a encore du code à elle.

### Les diagnostics

La page veut `{ file, line, col, kind, text }`. Les outils affichent du texte. `understand()` reconnaît deux formes :

| forme | écrite par |
|---|---|
| `main.c:12:5: error: ...` (colonne facultative) | les outils à la manière de gcc |
| `[Semantic Error] on line 3: ...`, avec `in FILE` quand il s’agit d’un autre fichier | v32lua |

Les lignes qui ne correspondent à aucune des deux (résumés, contexte) restent dans le journal et ne créent pas d’entrée. Quand un outil échoue et qu’aucune ligne n’a été reconnue comme une erreur, le constructeur en ajoute une disant quel outil a échoué et avec quel code, de sorte qu’un échec n’est jamais silencieux.

### La recherche des textures et des sons

La définition de ROM est lue par `definition()`, un petit lecteur du XML à base d’expressions régulières, commentaires retirés et entités décodées. Chaque chemin de texture et de son passe ensuite à `find()`, qui essaie dans l’ordre :

1. le chemin, relatif au dossier de la définition puis à la racine du projet : tel qu’il est écrit, puis avec chaque extension de son genre ;
2. la table que `conversions()` a construite à partir des fichiers de compilation : du nom de sortie au nom d’entrée. Une ligne `tiled2vircon` avec `-o FOLDER` va dans une seconde table, `.maps` : de la carte au dossier ;
3. tout fichier du bon genre et de même nom, celui dont les derniers dossiers concordent le mieux. Quand plusieurs concordent aussi bien, `find()` prend le premier et appelle son argument `unsure` avec eux tous, ce dont `build()` fait un avertissement ;
4. un fichier unique dont le chemin, une fois `/`, `_`, `.`, `-` et les espaces confondus, se termine par le nom voulu.

Un `.vtex` ou un `.vsnd` trouvé est utilisé tel quel. Tout le reste est converti :

- `texture()` : `png()` est un lecteur PNG à part entière, y compris l’entrelacement, tous les types de couleur et de 1 à 16 bits, avec la zlib de `DecompressionStream`. Le décodeur d’images du navigateur n’est pas utilisé pour le PNG parce qu’il peut altérer les couleurs (gestion des couleurs, alpha prémultiplié), et la console doit recevoir les nombres qui sont dans le fichier, tels que `png2vircon` les donne. Les autres formats vont à MEDIAtoVIRCON et, sans lui, au décodeur du navigateur avec les deux altérations désactivées.
- `sound()` : un WAV PCM de 16, 24 ou 32 bits à 44100 Hz, à une ou deux voies, est copié échantillon par échantillon, comme le fait `wav2vircon`. Les autres genres vont aux décodeurs de `ide/audio/` (compilés dans `v32sound.wasm`), puis à MEDIAtoVIRCON, puis au décodeur du navigateur sur la page.

Deux autres fonctions lisent les fichiers de compilation, sans les exécuter : `forStock()` et `headerFolders()`, avec `forV32c()` à leurs côtés. Le chapitre [10](10-the-ide.fr.md#ce-qui-est-lu-dans-les-fichiers-de-compilation) énumère ce qu’elles reconnaissent. Ce sont des heuristiques faites d’expressions régulières ; le journal signale quand `forStock` a changé la façon de compiler.

### L’empaqueteur et la structure de la cartouche

`pack()` est `packrom` en 20 lignes. Une cartouche est un en-tête de 128 octets suivi de trois blocs, tous les nombres en 32 bits petit-boutiste, tous les décalages et longueurs en octets :

| décalage | octets | contenu |
|---|---|---|
| 0 | 8 | `V32-CART` ou `V32-BIOS` |
| 8, 12 | 4, 4 | version 1 du format, révision 0 |
| 16 | 64 | titre, terminé par zéro |
| 80, 84 | 4, 4 | version de la cartouche, révision |
| 88, 92 | 4, 4 | nombre de textures, nombre de sons |
| 96, 100 | 4, 4 | programme : décalage (128), longueur |
| 104, 108 | 4, 4 | ROM vidéo : décalage, longueur |
| 112, 116 | 4, 4 | ROM audio : décalage, longueur |
| 120 | 8 | zéro |

Le bloc du programme est le fichier `.vbin` en entier, avec son en-tête de 12 octets (`V32-VBIN`, nombre de mots). Chaque texture est un fichier `.vtex` (`V32-VTEX`, largeur, hauteur, pixels RGBA) ; chaque son un `.vsnd` (`V32-VSND`, nombre d’échantillons, 4 octets par échantillon stéréo). Pour le projet à deux fichiers du chapitre 10 :

```sh
$ od -A d -t x4 -j 80 -N 48 game.v32
0000080 00000001 00000000 00000001 00000000
0000096 00000080 00000258 000002d8 00000410
0000112 000006e8 00000000 00000000 00000000
```

Le programme à 128, 600 octets (147 mots et l’en-tête) ; la vidéo à 728, 1040 octets (16 x 16 pixels et un en-tête de 16 octets) ; l’audio à 1768, vide.

### Cartes et fichiers de débogage

`maps()` fait ce que fait `tiled2vircon` : chaque calque de tuiles d’un `.tmx`, lu par `ide/tmx.js`, devient `LAYER.vmap`, un mot
par tuile, le `firstgid` du jeu de tuiles soustrait et les cases vides valant 0. `layers()` fait cela pour chaque carte du projet et
place chacun sous `obj/`, sous `obj/MAP/`, et dans le dossier qu’un fichier de compilation donne à `tiled2vircon`
([chapitre 20](20-tile-maps.fr.md#les-fichiers-vmap)). Ils sont ajoutés aux fichiers avant l’exécution du compilateur, de sorte que la
déclaration `embedded` du C ou `datafile` en assembleur peut les nommer. (`#embed` les trouve aussi, mais donne un élément par
octet, et non par mot.) Un fichier de carte que vous placez vous-même à ce chemin n’est pas écrasé. `#tilemap` et ses semblables
n’ont besoin de rien de tout cela : le compilateur lit le `.tmx`.

Après un assemblage réussi, chaque `obj/*.debug`, `*.vars` et `*.sym` est renvoyé dans `debug`. La page les écrit, avec toutes les sources textuelles, dans le système de fichiers de l’émulateur, sous leurs noms de base, et le débogueur de v32sim les y lit (chapitre [15](15-the-debugger.fr.md)).

### media.js à la demande

`media.js` est un script qui fait une seule affectation : `window.V32IDE_MEDIA = { js, wasm }`, le chargeur sous forme de texte et le module compressé. Il ne fait pas partie de `ide.js`. Quand `convert()` en a besoin pour la première fois, le worker poste `{ media: true }` ; la page ajoute un élément `<script>` qui charge `media.js` à côté de `ide.js` (ou le trouve déjà présent, comme dans `v32ide.html`), et renvoie les deux chaînes. Le worker charge le texte avec `importScripts` depuis une autre URL de Blob et compile le module. Si le fichier manque, `tools.media` échoue et le constructeur se rabat sur le navigateur.

## Des parties que seule la page possède

### Le lecteur de tutoriels

`ide/reader.js` est le volet, `ide/markdown.js` transforme le Markdown en HTML. Les pages sont mises en forme dans le navigateur, pour que les fichiers que montre le lecteur soient exactement ceux que GitHub affiche : il n’y a rien à générer ni à tenir à jour, un cours peut mettre ses propres `.md` à côté d’une page, et n’importe quel serveur web qui distribue des fichiers convient. Tout ce que contient un fichier est échappé. Du HTML ne passent que quelques balises simples sans attributs, comme `<kbd>` et `<details>`, et un lien n’est suivi que s’il est relatif, `http`, `https` ou `mailto` ; une page d’une bibliothèque ne peut donc pas exécuter de script. Le lecteur apprend ce qu’il y a par `library.json`, l’index qu’écrit le `tools/library.py` de v32ref : les pages par séries, les exemples avec les fichiers qu’il faut à chacun, et les mots que cherche F1. Il prend les fichiers à une adresse ou dans un `.zip`.

### Les touches de vi

`ide/vi.mjs` est empaqueté dans `ide/vi.js`, à part d’`editor.js`, pour que `WITHOUT=vi` puisse l’écarter. Il ne peut pas apporter sa propre copie de CodeMirror : la bibliothèque reconnaît ses propres objets à leur identité, et une extension faite avec une seconde copie ne marcherait pas dans l’éditeur. `editor.mjs` exporte donc, sous `parts`, les noms de CodeMirror qu’importent les touches de vi, et `tools/editor.sh` fait remplacer par esbuild chaque import d’un module `@codemirror/` dans `vi.mjs` par des constantes prises dans `V32EDITOR.parts`. Un codemirror-vim plus récent qui importe un autre nom arrête l’empaquetage jusqu’à ce que le nom soit ajouté à `parts`.

## Le constructeur dans Node

Node est un moteur JavaScript pour la ligne de commande, avec des fichiers et des processus. Il exécute aussi WebAssembly. Puisque `build.js` demande les outils à son appelant, seules les fabriques diffèrent : `ide/node-tools.js` les charge depuis `build/ide/`, ceux qui s’y trouvent. Ce script, [examples/v32build.js](examples/v32build.js), compile un dossier de projet en une cartouche :

```js
#!/usr/bin/env node
// v32build.js PROJECT_FOLDER: a project folder to NAME.v32, with the IDE's builder. V32EMU: the v32emu tree.
const fs = require('fs'), path = require('path');
const emu = process.env.V32EMU || '../v32emu';
const V32BUILD = require(path.resolve(emu, 'ide/build.js'));
const tools = require(path.resolve(emu, 'ide/node-tools.js')).load(path.resolve(emu, 'build/ide'));

function read(dir, to = '', out = {}) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (/^(\.|obj$|bin$|build$|node_modules$)/.test(e.name)) continue;
    const at = path.join(dir, e.name);
    if (e.isDirectory()) read(at, to + e.name + '/', out);
    else if (!/\.v32$/i.test(e.name)) out[to + e.name] = new Uint8Array(fs.readFileSync(at));
  }
  return out;
}

(async () => {
  const folder = path.resolve(process.argv[2] || '.'), name = path.basename(folder);
  const r = await V32BUILD.build({ name, files: read(folder) }, tools);
  for (const line of r.log) console.log(line);
  if (!r.ok) process.exit(1);
  fs.mkdirSync(path.join(folder, 'obj'), { recursive: true });
  fs.writeFileSync(path.join(folder, r.base + '.v32'), r.rom);
  for (const f in r.debug) fs.writeFileSync(path.join(folder, 'obj', f), r.debug[f]);
})();
```

Sur le projet à deux fichiers, dans un dossier `game`, après `make ide` :

```sh
$ V32EMU=$HOME/v32/v32emu node v32build.js game
v32cc -g -Wall src/main.c src/square.c -o obj/game.asm --rom-xml obj/game.xml --rom-xml-ext --no-build-scripts
v32as -g obj/game.asm -o obj/game.vbin --no-build-scripts
game.v32: 147 words of program, 1 texture, 0 sounds, 2 KB, in 0.4 s
```

Il ne faut aucun compilateur sur la machine, seulement Node et `build/ide/`. Il n’y a pas d’argument `decodeAudio`, donc un son que ni les décodeurs intégrés ni MEDIAtoVIRCON ne lisent est ici une erreur. Exécutez la cartouche dans l’émulateur sans affichage (chapitre [4](04-headless-and-tests.fr.md)) pour la vérifier :

```sh
$ v32emu-headless -B StubBios.v32 --max-frames=120 --exit-status game/game.v32; echo $?
2
```

2 signifie qu’elle tournait encore à la limite de trames.

Le même projet compilé en natif, avec les deux lignes de commande du journal, un `.vtex` des mêmes pixels et `packrom`, a donné un fichier identique octet pour octet (`cmp`).

## Comment l’égalité avec les outils natifs est testée

L’affirmation que l’IDE accepte et produit ce que fait la ligne de commande est vérifiée par des scripts dans `tests/`, dont chacun compile un corpus deux fois et compare.

| script | corpus | ce qui est comparé |
|---|---|---|
| `ide.js TOOLS V32CC V32AS FOLDER PACKROM` | tout projet avec une définition de ROM sous FOLDER | les cartouches entières ; demande Python avec Pillow pour les textures natives |
| `ide_cs.js TOOLS V32CSHARP V32CC V32AS` | les exemples et les tests de v32csharp | `.vbin` |
| `ide_cxx.js TOOLS V32CXX V32BASIC V32CC V32AS` | les démos, exemples et tests des deux | `.vbin`, ou refusé par les deux |
| `ide_libs.js TOOLS V32CC HEADLESS BIOS` | le C à côté du C++, les objets (`.v32o`) et les bibliothèques (`.v32a`) des deux compilateurs, exécutés dans l’émulateur sans écran | la bonne réponse en RAM, ou la bonne erreur |
| `ide_asm_opt.js TOOLS V32REF HEADLESS BIOS` | les exemples en assembleur de v32ref avec et sans v32opt, exécutés | les mêmes images |
| `ide_lua.js TOOLS V32LUA V32AS` | les tests et les démos de v32lua | l’assembleur et `.vbin` |
| `ide_paths.js TOOLS` | fabriqué dans le script | que des fichiers convertis renommés sont trouvés |

`ide.js` reprend les lignes de commande du journal même du constructeur et les exécute avec les binaires natifs ; la comparaison porte donc sur les outils, et non sur deux idées de leurs options.

```sh
$ node tests/ide_cs.js build/ide ../v32csharp ../v32cc ../v32as
v32csharp in the IDE: 36 programs the same, 4 refused by both, 0 different; the slowest took 1531 ms
```

`ide_cs.js` demande que le v32csharp natif soit compilé avec clang, comme l’est celui en WebAssembly : gcc ordonne différemment deux prototypes.

## Essayez

1. Dans `build/ide/`, exécutez `ls -l *.wasm`. Ensuite, `for f in *.wasm; do echo $f $(gzip -9c $f | base64 -w0 | wc -c); done` montre ce que chaque outil ajoute à `ide.js` : environ la moitié de sa taille brute. Celui de Lua est le plus gros des compilateurs.
2. Enregistrez le script ci-dessus et compilez avec lui l’un de vos propres projets. Le journal montre les lignes de commande ; exécutez-les en natif dans le même dossier et comparez les fichiers `.vbin` avec `cmp`. Avec les mêmes versions des outils, ils sont identiques.
3. Ajoutez `console.error(args, Object.keys(out))` avant le `return` dans `run()` et compilez de nouveau avec le script. Chaque outil affiche ses arguments et tous les fichiers qu’il a vus et créés. Retirez la ligne ensuite.
4. Créez un dossier avec `a.c` et `b.c` qui définissent tous deux `main`, et compilez-le. Le `duplicate definition of 'main'` de l’éditeur de liens apparaît, avec le fichier et la ligne, comme en ligne de commande.
5. Créez un dossier avec `level.tmx`, une carte dont le calque `ground` a les données CSV `1,2,0,3` et dont le jeu de tuiles a `firstgid="1"`, et un `main.c` avec `embedded int[ 4 ] map = "obj/ground.vmap";` qui affiche `map[ 1 ]`. Il se compile sans étape de conversion, et la valeur est 1.

Précédent : [L’IDE, le compiler et y travailler](10-the-ide.fr.md) · [Sommaire](README.fr.md) · Suivant : [Dans l’IDE, l’éditeur et les projets](12-editor-and-projects.fr.md)
