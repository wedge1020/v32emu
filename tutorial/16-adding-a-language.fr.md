[English](16-adding-a-language.md) | [Español](16-adding-a-language.es.md) | **Français**

# 16. Ajouter un langage

Ce chapitre ajoute un langage à l’IDE, du premier essai du traducteur jusqu’à la documentation. Le langage est réel et petit : [v32pic](examples/v32pic/v32pic.c), environ 150 lignes de C qui traduisent la description d’une image en C pour v32cc. Toutes les modifications dont il a besoin dans l’arborescence tiennent dans un seul correctif, [examples/v32pic/v32pic.diff](examples/v32pic/v32pic.diff). Le chapitre parcourt le correctif dans l’ordre où ses parties peuvent être testées, dit pourquoi chaque bloc est là et montre ce qui ne marche pas sans lui.

Il suppose connus les chapitres [10](10-the-ide.fr.md) à [12](12-editor-and-projects.fr.md) : comment l’IDE décide de ce qu’est un projet, comment un outil en ligne de commande s’exécute dans un worker, et comment l’éditeur et la page sont assemblés.

## Sommaire

- [Ce qu’un outil doit être avant de pouvoir être ajouté](#ce-quun-outil-doit-être-avant-de-pouvoir-être-ajouté)
  - [La liste de contrôle](#la-liste-de-contrôle)
  - [S’il lance d’autres programmes](#sil-lance-dautres-programmes)
  - [S’il est écrit en C++, ou utilise flex et bison](#sil-est-écrit-en-c-ou-utilise-flex-et-bison)
  - [S’il a besoin de fichiers de données](#sil-a-besoin-de-fichiers-de-données)
  - [S’il n’est pas écrit en C](#sil-nest-pas-écrit-en-c)
- [Trois sortes de langages](#trois-sortes-de-langages)
- [L’exemple : v32pic](#lexemple-v32pic)
- [Appliquer le correctif](#appliquer-le-correctif)
- [Étape 1 : en natif](#étape-1-en-natif)
- [Étape 2 : WebAssembly, essayé dans Node](#étape-2-webassembly-essayé-dans-node)
- [Étape 3 : dans le worker](#étape-3-dans-le-worker)
- [Étape 4 : build.js](#étape-4-buildjs)
  - [Reconnaître le projet](#reconnaître-le-projet)
  - [La branche](#la-branche)
  - [Plusieurs fichiers source et inclusions](#plusieurs-fichiers-source-et-inclusions)
  - [Définitions de ROM et textures](#définitions-de-rom-et-textures)
- [Étape 5 : la page](#étape-5-la-page)
- [Étape 6 : le mode de l’éditeur](#étape-6-le-mode-de-léditeur)
- [Étape 7 : un modèle et ses traductions](#étape-7-un-modèle-et-ses-traductions)
- [Étape 8 : un champ dans la boîte Options](#étape-8-un-champ-dans-la-boîte-options)
- [Étape 9 : le code généré pour les régions et les boucles](#étape-9-le-code-généré-pour-les-régions-et-les-boucles)
- [Étape 10 : les tests](#étape-10-les-tests)
- [Étape 11 : la documentation](#étape-11-la-documentation)
- [Tous les endroits](#tous-les-endroits)
  - [Comment V32BASIC l’a fait](#comment-v32basic-la-fait)
  - [Une liste de contrôle à recopier](#une-liste-de-contrôle-à-recopier)
- [Essayez](#essayez)

## Ce qu’un outil doit être avant de pouvoir être ajouté

L’IDE exécute un outil comme le fait un Makefile : il place des fichiers dans un répertoire, appelle `main()` avec une liste d’arguments, attend, puis relit le répertoire (chapitre [11](11-inside-the-ide.fr.md#run-pas-à-pas)). Il n’a pas de terminal, pas de second processus et pas d’autre système de fichiers que celui qu’il a rempli. Un outil qui vit dans ces limites s’ajoute sans qu’on touche à ses sources.

### La liste de contrôle

| exigence | pourquoi | ce qui ne marche pas sinon |
|---|---|---|
| s’exécute depuis une ligne de commande, `tool [options] FILE -o OUT` | `callMain(args)` est la seule entrée | un outil qui n’a qu’une interface graphique ou de bibliothèque a besoin qu’on lui écrive un `main` |
| lit et écrit des fichiers ordinaires, aux chemins qu’on lui donne, relatifs au répertoire courant | le projet est dans `/p`, le répertoire courant ; rien de votre machine n’existe | un chemin `/usr/share/...` figé ne trouve rien |
| code de sortie 0 en cas de succès, différent de 0 en cas d’échec | `build()` s’arrête sur lui | une traduction ratée continue dans v32cc avec la moitié d’un fichier |
| ne demande jamais rien, ne lit jamais le terminal | il n’y a pas de terminal ; l’entrée standard n’est reliée à rien d’utile | le worker se bloque ou lit une fin de fichier |
| erreurs sous la forme `FILE:LINE:COLUMN: error: TEXT` (colonne facultative), avertissements avec `warning:` | `understand()` dans `ide/build.js` en fait la liste et les soulignements | le texte n’apparaît que dans le journal, et l’IDE ajoute « v32pic failed (1) » |
| s’il écrit du C : `#line N "FILE"` avant ce qui vient de la ligne N | v32cc signale alors *ses* erreurs, et écrit ses fichiers de débogage, pour votre source | les erreurs nomment un fichier généré dans `obj/`, les points d’arrêt ne marchent pas |
| s’il écrit de l’assembleur : ses propres commentaires `;@src FILE:LINE` | `v32as -g` en tire le fichier de débogage (chapitre [15](15-the-debugger.fr.md#les-fichiers-de-débogage)) | le débogueur ne montre que l’assembleur |
| transmet `-g`, ou écrit toujours les informations de ligne | l’IDE compile toujours avec les informations de débogage | pas de débogage au niveau du source |
| `-o` pour nommer la sortie | `build()` met tout ce qu’il fabrique dans `obj/` | la sortie tombe là où sont les fichiers du projet |

`understand()` accepte cette forme de ligne :

```js
    const m = /^(.+?):(\d+)(?::(\d+))?:\s*(fatal error|error|warning|note)?:?\s*(.*)$/i.exec(l);
```

Une ligne de cette forme sans mot de gravité compte comme une erreur, sauf si elle contient `warn`. Un outil qui affiche sa progression sous la forme `pass:2: done` fera apparaître des erreurs fantômes.

Une propriété de plus est offerte : l’outil n’a pas besoin d’être réentrant. L’IDE crée une nouvelle instance à chaque exécution, de sorte que les variables globales et la mémoire non libérée sont aussi inoffensives que dans un processus.

### S’il lance d’autres programmes

v32csharp et V32BASIC lancent eux-mêmes v32cc. Il n’y a pas de processus dans un navigateur. Voici ce qu’Emscripten fait de ces appels, observé avec un programme compilé avec la 4.0.9 et exécuté dans Node :

```text
fork -1 Function not implemented
/bin/sh: 1: v32cc: not found
system 32512
popen NULL Function not implemented
```

`system()` est un piège : **dans Node**, le `system()` d’Emscripten démarre un vrai shell sur votre machine, de sorte qu’un test dans Node peut réussir alors que le même outil échoue dans le navigateur, où il n’y a pas de shell (lu dans le `libcore.js` d’Emscripten ; pas essayé dans un navigateur).

La solution est [ide/handover.c](../ide/handover.c) (chapitre [11](11-inside-the-ide.fr.md#là-où-il-y-avait-des-processus)) : le `Makefile` renomme `fork`, `execvp` et `waitpid` avec `-D`, `ide_execvp` écrit la ligne de commande dans `obj/next` et quitte, et `build()` l’exécute. Cela couvre exactement un schéma : **la dernière chose que fait l’outil est de lancer un seul programme et de transmettre son code de sortie**. Cela ne couvre pas

- deux programmes à la suite (l’outil s’arrêterait au premier) : donnez à l’outil une option qui s’arrête après la traduction, et laissez `build()` appeler le reste, comme il le fait pour v32c++ ;
- la lecture de la sortie de l’autre programme (`popen`, tubes) : il faut réécrire cette partie ;
- `posix_spawn` ou `system()` : renommez-les aussi et écrivez le remplaçant.

En bref, préférez un traducteur qui ne fait que traduire. v32pic ne lance rien.

### S’il est écrit en C++, ou utilise flex et bison

Pour le C++, utilisez `em++` (à côté d’`emcc`) avec les mêmes options, et ajoutez `-fexceptions` si les sources lèvent des exceptions. Emscripten n’attrape pas les exceptions par défaut. Un `throw 3;` avec un `catch` correspondant, compilé sans l’option, termine le programme sur une erreur JavaScript non interceptée ; avec `-fexceptions`, il affiche ce qu’affiche le bloc `catch`.

flex et bison s’exécutent sur votre machine, pas dans le navigateur. Générez d’abord les fichiers `.c` en natif et compilez ceux-là, comme le fait le `Makefile` pour v32as, et faites échouer la règle avec un message clair quand ils manquent :

```makefile
	@test -f $(V32AS)/build/parser.tab.c || { echo "make ide: no v32as, built, at V32AS=$(V32AS)"; exit 2; }
```

Les autres fichiers générés relèvent du même cas. L’assembleur `.incbin` de v32lua, que seul un assembleur natif comprend, est transformé en C par `tools/luaruntime.py`.

### S’il a besoin de fichiers de données

Des en-têtes, un runtime, une bibliothèque : ils vont dans le sdk, le bloc de fichiers que chaque instance d’outil trouve sous `/sdk` (chapitre [11](11-inside-the-ide.fr.md#le-bloc-sdk)). Trois modifications, comme le fait V32BASIC :

1. copiez les fichiers dans la règle `$(I)/sdk.made` : `cp -R $(V32BASIC)/lib/V32BASIC $(I)/sdk/basic`, et ajoutez-les aux prérequis de la règle ;
2. dites à l’outil où ils sont, à la compilation : `-DV32BASIC_LIBDIR='"/sdk/basic"'`, ou par une option ou un environnement que l’outil a déjà ;
3. rien d’autre : `tools/ide.py` empaquette tout le dossier `sdk/`.

Le sdk fait partie du téléchargement de chaque visiteur. Copiez ce qu’il faut pour compiler, pas les exemples du projet.

### S’il n’est pas écrit en C

L’exigence n’est pas le C mais l’interface qu’utilise `build()`. Une fabrique de `tools` est appelée avec `{ print, printErr }` et renvoie, au bout d’un moment, un objet qui a `FS` (`mkdirTree`, `writeFile`, `readFile`, `readdir`, `stat`, `isDir`, `chdir`) et `callMain(args)`. Tout ce qui offre cela peut être un outil. Voici les possibilités, dont aucune n’a été essayée avec cet IDE :

| écrit en | ce qui existe |
|---|---|
| Rust | la cible `wasm32-unknown-emscripten` produit l’interface ci-dessus |
| JavaScript ou TypeScript | pas de WebAssembly : appelez ses fonctions depuis une branche de `build()`, avec des chaînes au lieu de fichiers |
| Go, Zig, tout ce qui a une cible WASI | un `.wasm` qui veut un hôte WASI : un adaptateur doit offrir les fichiers et les arguments et présenter `FS` et `callMain` |
| Python, Ruby, Java, C# | leur environnement d’exécution doit lui aussi être compilé pour le navigateur ; cela représente des mégaoctets et un projet à part entière |

Pour un traducteur court dans un langage interprété, le réécrire en C ou en JavaScript demande d’habitude moins de travail que d’emporter son interpréteur.

## Trois sortes de langages

| le traducteur écrit | l’IDE exécute ensuite | exemples | les erreurs et les lignes viennent de |
|---|---|---|---|
| du C | v32cc, v32as | v32csharp, v32c++, V32BASIC, v32pic | le traducteur, et v32cc grâce à `#line` |
| de l’assembleur | v32as | v32lua | le traducteur, et les commentaires `;@src` |
| le programme lui-même (`.vbin`) | rien | `v32as --hex` (chapitre [17](17-machine-code.fr.md)) | le traducteur, qui doit aussi écrire `NAME.vbin.debug` |

La première demande le moins de travail : l’allocation des registres, la convention d’appel et les fichiers de débogage viennent de v32cc.

## L’exemple : v32pic

Un programme v32pic est une liste d’instructions, une par ligne. Ce qui précède `frame` se produit une fois, ce qui le suit 60 fois par seconde. Voici [examples/v32pic/sunrise.pic](examples/v32pic/sunrise.pic), qui est aussi le modèle que le correctif ajoute à l’IDE :

```text
# the sun rises, and sets
let height = 300
let step = 1

frame
background 20 30 80
color 255 200 40
box 290, height, 60, 60
...
let height = height - step
when height < 60: let step = 0 - 1
when height > 300: let step = 1
```

Le traducteur est écrit pour ce chapitre, et ses choix sont ceux de la liste de contrôle :

- il s’exécute par `v32pic FILE.pic -o FILE.c` et sort avec 0 ou 1 ;
- `wrong()` affiche `FILE:LINE:COLUMN: error: TEXT`, continue pour trouver d’autres erreurs, et `main` supprime le fichier de sortie s’il y en a eu ;
- avant le C de chaque instruction, il écrit `#line` ;
- les expressions passent au C presque telles quelles : seuls les noms sont vérifiés, et ils reçoivent le préfixe `pic_` pour qu’une variable nommée `while` ou `main` ne fasse pas de mal ;
- il n’inclut rien de lui-même : `pic_box` est écrite dans chaque sortie.

Laisser passer les expressions signifie que certaines fautes sont trouvées plus tard, par v32cc. `box a, a, a, 1 2` est accepté par v32pic et refusé par v32cc :

```text
f.pic:3:33: fatal error: expected ','
```

Le fichier et la ligne sont ceux du `.pic`, grâce à `#line`. La colonne est celle du C généré. C’est le prix du raccourci, et tout traducteur vers le C le paie en partie.

## Appliquer le correctif

Dans une arborescence où `make ide` fonctionne (chapitre [10](10-the-ide.fr.md#la-ligne-make)) :

```sh
patch -p1 < tutorial/examples/v32pic/v32pic.diff
sh tools/editor.sh
make ide SDL3_WEB=$HOME/sdl3-web
```

`tools/editor.sh` a besoin de Node, de npm et du registre npm ; le correctif modifie `ide/editor.mjs` et ne contient pas le `ide/editor.js` généré. `patch -R -p1` avec le même fichier le retire. Le correctif du chapitre [17](17-machine-code.fr.md) touche aux mêmes lignes : appliquez donc un seul des deux à une arborescence propre.

Les étapes qui suivent sont la façon d’arriver à ce correctif.

## Étape 1 : en natif

Avant toute chose dans l’IDE, la chaîne doit fonctionner avec les outils natifs. C’est la référence à laquelle l’IDE sera comparé.

```sh
mkdir -p obj
cc -std=gnu99 -Wall -Wextra -O2 ../v32emu/tutorial/examples/v32pic/v32pic.c -o v32pic
cp ../v32emu/tutorial/examples/v32pic/sunrise.pic .
./v32pic sunrise.pic -o obj/sunrise.c
../v32cc/bin/v32cc -g obj/sunrise.c -o obj/sunrise.asm --rom-xml obj/sunrise.xml --rom-xml-ext --no-build-scripts
../v32as/bin/v32as -g obj/sunrise.asm -o obj/sunrise.vbin --no-build-scripts
packrom obj/sunrise.xml -o sunrise.v32
```

Le C généré commence ainsi :

```c
void main( void ) {
#line 2 "sunrise.pic"
int pic_height; pic_height = 300;
#line 3 "sunrise.pic"
int pic_step; pic_step = 1;
```

**Vérifiez** trois choses. Les erreurs, avec un `bad.pic` formé des quatre lignes `let x = 1`, `box x, y, 2`, `frame` et `  colour 1 2 3` :

```text
$ ./v32pic bad.pic -o bad.c; echo $?
bad.pic:2:8: error: there is no `y` yet: let y = 0
bad.pic:2:12: error: a comma and 1 more are missing
bad.pic:4:3: error: `colour` is not a statement: let, color, background, box, text, when, frame
3 errors
1
```

Le fichier de débogage nomme le source :

```text
$ grep sunrise.pic obj/sunrise.vbin.debug | head -3
0x200000DF,sunrise.pic,2,main
0x200000E3,sunrise.pic,3,main
0x200000E7,sunrise.pic,6,main
```

Et le débogueur s’y arrête (chapitre [4](04-headless-and-tests.fr.md)) :

```text
v32sim> break sunrise.pic:8
[break] 0x2000010F (sunrise.pic:8 in main)
...
v32sim> print pic_height
pic_height(0x003FFFED): 0x0000012C
```

**Sans `#line`** (supprimez l’unique `fprintf` qui l’écrit), le programme se compile et s’exécute toujours. Une faute que trouve v32cc est alors signalée en `obj/f.c:10:33`, un fichier que l’utilisateur n’a jamais écrit, et dans l’IDE un clic à côté d’une ligne du `.pic` répond :

```text
no breakpoint at main.pic:7: [ERROR] break: no code at or after main.pic:7
```

## Étape 2 : WebAssembly, essayé dans Node

La partie `Makefile` du correctif :

```diff
+V32PIC   ?= tutorial/examples/v32pic
...
+$(I)/v32pic.js: $(V32PIC)/v32pic.c | $(I)
+	$(EMCC) -std=gnu99 $(TOOLF) -sEXPORT_NAME=V32PIC -o $@ $<
```

et `v32pic` ajouté à `IDETOOLS`, dont sont tirés les prérequis de `$(W)/ide.js` (voir plus bas). `TOOLF` est l’ensemble des options communes à tous les outils (chapitre [11](11-inside-the-ide.fr.md#les-options-de-compilation)). `-sEXPORT_NAME` est le nom de la fonction fabrique ; il doit être unique, puisque tous les chargeurs finissent dans un seul script. Un outil qui a son propre projet reçoit `V32PIC ?= ../v32pic` et une ligne `test -f` qui nomme la variable quand les sources manquent.

Dans `ide/node-tools.js`, une entrée, pour que Node puisse le charger :

```js
pic: tool('v32pic'),
```

**Vérifiez** : exécutez le module à la main, avant que `build()` n’en sache quoi que ce soit. Voici ce que fait `run()`, écrit en toutes lettres :

```js
const tools = require('./ide/node-tools.js').load('build/ide'), fs = require('fs');
(async () => {
  const M = await tools.pic({ print: console.log, printErr: console.log });
  M.FS.mkdirTree('/p/obj'); M.FS.writeFile('/p/sunrise.pic', fs.readFileSync(process.argv[2])); M.FS.chdir('/p');
  console.log('status', M.callMain(['sunrise.pic', '-o', 'obj/sunrise.c']));
  process.stdout.write(Buffer.from(M.FS.readFile('/p/obj/sunrise.c')));
})();
```

Il affiche `status 0` puis le même C, octet pour octet, que celui qu’a écrit le programme natif. Les erreurs apparaissent par `printErr`. Le résultat est petit : `v32pic.wasm` fait 25 Ko, et environ 16 Ko dans `ide.js` après gzip et base64.

**Prérequis oublié** : la règle existe mais `$(W)/ide.js` n’en dépend pas. Le correctif ajoute l’outil à la liste dont sont tirés les
prérequis :

```make
$(if $(filter c,$(LANGS)),v32pic)
```

C’est un terme de plus d’`IDETOOLS` : v32pic y entre quand C fait partie des `LANGS`, puisqu’il lui faut v32cc. Sans ce terme, une arborescence neuve
ne compile aucun module, et la dernière étape s’arrête :

```text
FileNotFoundError: [Errno 2] No such file or directory: 'build/ide/v32pic.wasm'
```

Dans une arborescence où il a été compilé une fois, l’échec est plus discret : un traducteur modifié n’est pas recompilé, et la page garde l’ancien.

## Étape 3 : dans le worker

Une seule entrée porte l’outil jusque dans le navigateur. `tools/ide.py` a une table de tous les outils, `all_tools`, et le correctif ajoute une ligne à la fin :

```python
'pic': ('v32pic', 'V32PIC', 'c', ())
```

Les champs sont la clé sous laquelle `build()` trouve l’outil, le nom de ses fichiers, le nom de sa fabrique, les langages qui en ont
besoin et ses dossiers dans le sdk (aucun). À partir des lignes dont les langages font partie des `LANGS`, `ide.py` empaquette les modules, ajoute les
chargeurs au programme du worker, et y écrit une liste de clés et de fabriques, `V32IDE_MAKE`. `ide/worker.js` compile les modules et
construit `tools` à partir de cette liste ; il n’a donc besoin d’aucune ligne pour un nouvel outil. Le troisième champ et la condition dans `IDETOOLS` doivent dire la
même chose.

**Vérifiez** : faites `make ide`, ouvrez la page avec sa console de développement (F12) et cherchez des erreurs. L’outil n’est pas appelé avant l’étape 4.

Si la ligne manque et que le reste du correctif est en place, seuls les projets v32pic échouent : `Non compilé : 1 erreur`, `tool is not a function`.
Le même message apparaît dans Node quand l’entrée manque dans `node-tools.js`.

## Étape 4 : build.js

### Reconnaître le projet

`sources()` décide du langage d’après les noms de fichiers (chapitre [10](10-the-ide.fr.md#comment-lide-décide-de-ce-quest-un-projet)). Un nouveau langage a besoin d’une place dans cet ordre :

```diff
+  const pic = cs.length || cxx.length || bas.length || c.length ? [] : kind('pic');
+  const lua = cs.length || cxx.length || bas.length || c.length || pic.length ? [] : [...kind('lua'), ...kind('p8'), ...kind('tic')];
-  return { ..., c, lua, language: ... : c.length ? 'c' : lua.length ? 'lua' : kind('asm').length ? 'asm' : '' };
+  return { ..., c, pic, lua, language: ... : c.length || pic.length ? 'c' : lua.length ? 'lua' : kind('asm').length ? 'asm' : '' };
```

La position dit ce qui l’emporte dans un dossier mélangé. v32pic vient après le C : un projet avec `main.pic` et un `x.c` est un projet C, et rien ne dit que le `.pic` a été ignoré. Cela se défend, puisqu’on garde souvent la sortie d’un traducteur à côté de son source. L’autre solution est le classement qu’emploie le C++ contre le C (`first()` compare le fichier le mieux classé de chacun), avec une ligne dans le journal, comme le fait le C++.

`language` est ce que demande le reste de la page quand il doit *écrire* du source (étape 9) et quand il dispose la boîte Options. Le correctif répond `'c'` pour v32pic.

`build()` doit aussi extraire `pic` de ce que renvoie `sources()` :

```diff
-    const { all, kind, own, main, plusplus, cs, cxx, bas, c, lua, language } = sources(files, name);
+    const { all, kind, own, main, plusplus, cs, cxx, bas, c, pic, lua, language } = sources(files, name);
```

### La branche

Chaque langage est une branche d’une chaîne de `if` qui aboutit à un texte assembleur dans `obj/`. Voici la totalité de celle de v32pic :

```js
    } else if (pic.length) {
      const top = pic.sort((a, b) => main(a) - main(b) || (a < b ? -1 : 1));
      if (top.length > 1 && main(top[0]) === 3) throw new Wrong(tr('several .pic files: call the one to build main.pic'));
      const args = [top[0], '-o', `obj/${base}.c`];
      log.push('v32pic ' + args.join(' '));
      let r = await run(tools.pic, args, input, tools.sdk);
      log.push(...r.said); messages.push(...understand(r.said));
      if (r.status !== 0) { if (!messages.some(m => m.kind === 'error')) fail(`v32pic failed (${r.status})`); return result; }
      const then = ['-g', ...hints, ...free(options.cc), `obj/${base}.c`, '-o', `obj/${base}.asm`, '--rom-xml', `obj/${base}.xml`, '--rom-xml-ext', '--no-build-scripts'];
      log.push('v32cc ' + then.join(' '));
      r = await run(tools.cc, then, r.files, tools.sdk);
      log.push(...r.said); messages.push(...understand(r.said));
      if (r.status !== 0) { if (!messages.some(m => m.kind === 'error')) fail(`v32cc failed (${r.status})`); return result; }
      made = r.files; assembly = `obj/${base}.asm`;
```

Les parties que possède toute branche :

- **Choisir le fichier.** Ici, `main()` n’est pas celle du C : elle classe un nom (0 pareil au `<binary>` de la définition de ROM, 1 `main`, 2 pareil au projet, 3 autre). Triez par rang, puis par nom. Si le meilleur est de rang 3 et qu’il y en a plusieurs, demandez plutôt que de deviner. `throw new Wrong(...)` termine la compilation par un message dans la liste.
- **Transmettre les options tapées.** `free()` découpe en mots un champ de la boîte Options et retire les niveaux `-O`. `hints` vaut `--emit-hints` quand l’optimiseur va s’exécuter, et rien sinon. v32opt travaille alors sur l’assembleur de cette branche comme sur tout autre (chapitre [11](11-inside-the-ide.fr.md#létape-doptimisation)).
- **Inscrire la ligne de commande dans le journal** avant de l’exécuter. C’est ainsi qu’un utilisateur reproduit la compilation dans un terminal, et que le test de l’étape 10 obtient ses commandes.
- **Exécuter**, sur `input` : les fichiers du projet plus les cartes Tiled converties.
- **Recueillir** les lignes de sortie et les diagnostics.
- **S’arrêter en cas d’échec**, et dire quelque chose si l’outil n’a rien dit que `understand()` ait reconnu.
- **Transmettre** `r.files`, en entier, à l’outil suivant.
- Fixer `made` et `assembly`. Le code commun qui suit la chaîne exécute v32as, trouve les ressources et empaquette.

Le message `several .pic files: ...` est à l’intérieur de `tr()` : il lui faut donc des traductions (étape 7). Les deux lignes « failed » du correctif sont de simples chaînes et restent en anglais ; les autres branches utilisent `tr('{0} failed ({1})', 'v32cc', r.status)`, qui a déjà ses traductions, et le nouveau code devrait le faire aussi.

Le message pour un projet qui n’a rien à compiler énumère les extensions (`nothing to build: the project has no .c, .cpp, ...`, soit en français « rien à compiler : ... »). Le correctif n’y ajoute pas `.pic` ; une modification achevée le fait, aux trois endroits (le texte et les deux traductions).

**Vérifiez** dans Node, avec le constructeur complet :

```sh
node ../v32emu/tutorial/examples/v32build.js sunrise      # un dossier avec sunrise.pic
```

```text
v32pic sunrise.pic -o obj/sunrise.c
v32cc -g obj/sunrise.c -o obj/sunrise.asm --rom-xml obj/sunrise.xml --rom-xml-ext --no-build-scripts
v32as -g obj/sunrise.asm -o obj/sunrise.vbin --no-build-scripts
sunrise.v32: 399 words of program, 0 textures, 0 sounds, 2 KB, in 0.2 s
```

Avec `a.pic` et `b.pic`, le résultat est la demande d’un `main.pic` ; avec `a.pic` et `main.pic`, c’est `main.pic` qui est compilé.

### Plusieurs fichiers source et inclusions

v32pic lit un seul fichier et n’a pas d’instruction d’inclusion. Un langage qui en a une doit le dire à `build()`, sinon un fichier inclus passe pour un second programme. Les branches C, C++, BASIC et Lua écartent chacune les fichiers qu’un autre fichier nomme. Celle de BASIC est représentative :

```js
      const basic = all.filter(f => /\.(bas|bi)$/i.test(f)), top = bas.filter(f => !basic.some(g => g !== f && new RegExp("\\$include[ \\t]*:[ \\t]*'[^'\\n]*" + nameOf(f).replace(/[.+]/g, '\\$&') + "'", 'i').test(text(files[g])))).sort((a, b) => main(a) - main(b) || (a < b ? -1 : 1));
```

Le traducteur lui-même n’a besoin de rien de particulier : tous les fichiers sont dans le système de fichiers, il les ouvre donc par leur chemin relatif. Un langage dont le compilateur prend toutes les unités à la fois (C++, C#) passe la liste entière dans `args` au lieu de `top[0]`.

### Définitions de ROM et textures

La définition de ROM propre au projet l’emporte sur celle qu’écrit le compilateur, dans le code commun. Ainsi un projet v32pic dont le `sunrise.xml` nomme une texture reçoit cette texture dans la cartouche, convertie depuis le PNG comme d’habitude, bien que v32pic n’ait aucune instruction qui puisse la dessiner. Un langage qui a des ressources a besoin d’instructions qui deviennent des lignes `#texture` et `#sound` dans le C (V32BASIC : `TEXTURE("ship.png")`), après quoi `--rom-xml-ext` et le code des ressources font le reste.

La branche C passe aussi `-b` à v32cc pour une définition de type `bios` (`...bios` dans ses `args`). La branche v32pic l’omet, elle ne peut donc pas compiler un BIOS. Ajoutez `...bios` à `then` si votre langage doit le faire.

## Étape 5 : la page

Quatre petits blocs dans `ide/ide.js`, et un dans `ide/worker.js`.

**De quel langage est un fichier.** Une page peut n’offrir que certains langages (chapitre [21](21-configuring-the-ide.fr.md)). `kindOf` dit auquel appartient un fichier, et le correctif ajoute `pic: 'c'` : une page sans C refuse les fichiers `.pic`. Sans cette entrée, une telle page accepte le fichier, et seule la compilation le refuse.

**Quels fichiers sont du texte.** `pic` rejoint le motif `textual` :

```diff
-const textual = /^(c|h|cs|cpp|cc|cxx|hpp|hh|hxx|bas|bi|asm|inc|p8|...
+const textual = /^(c|h|cs|cpp|cc|cxx|hpp|hh|hxx|bas|bi|pic|asm|inc|p8|...
```

Sans cela, les projets v32pic fonctionnent quand même, parce que `isText()` regarde dans les fichiers de type inconnu et y trouve du texte. La différence se voit avec un fichier que cette estimation rejette : un fichier contenant un caractère de contrôle, ou dont la première ligne dépasse 4000 octets.

**Quel fichier s’ouvre en premier.** `pic` est ajouté aux deux motifs de `first()`. Sans cela, un projet avec `about.txt` et `main.pic` s’ouvre sur le fichier texte. Avec le modèle, qui n’a qu’un fichier, rien ne se voit.

**Les mots pour la complétion.** Le worker envoie une liste par langage quand la page demande `headers` :

```js
pic: 'let color background box text when frame'.split(' ').map(label => ({ label, type: 'keyword' })),
```

et `ide.js` la garde dans `picWords` et la choisit pour les fichiers `.pic`. Pour un langage qui a une bibliothèque, la liste ne devrait pas être tapée ici : lisez-la dans les sources de la bibliothèque, dans le sdk (`csharp()`, `cplusplus()` dans `worker.js`), ou fabriquez un `words.json` à partir de sa documentation à la compilation (`tools/basicwords.py`).

Le correctif n’offre pas de complétion des noms propres à l’utilisateur. La fonction qui les recueille dans `ide.js` (`names`) connaît les définitions de style C, Lua et BASIC ; `let NAME` serait un quatrième motif.

**Vérifiez** : ouvrez un fichier `.pic` et appuyez sur Ctrl+Espace.

## Étape 6 : le mode de l’éditeur

`ide/editor.mjs` reçoit un StreamLanguage (chapitre [12](12-editor-and-projects.fr.md#état-vue-extensions)) :

```js
const picCode = StreamLanguage.define({
  name: 'v32pic',
  token(s) {
    if (s.eatSpace()) return null;
    if (s.match(/^#.*/)) return 'comment';
    if (s.match(/^"[^"]*"?/)) return 'string';
    if (s.match(/^\d+/)) return 'number';
    const w = s.match(/^[A-Za-z]\w*/);
    if (w) return /^(let|color|background|box|text|when|frame)$/.test(w[0]) ? 'keyword' : 'variableName';
    s.next();
    return 'operator';
  },
  languageData: { commentTokens: { line: '#' } }
});
```

`token` est appelée avec un curseur sur une ligne, doit consommer au moins un caractère et renvoie la nature de ce qu’elle a consommé ; `commentTokens` est ce qu’emploie la touche de commentaire (Ctrl+/). Dans `extensions(file)`, l’extension du fichier choisit le mode et entre dans deux conditions qu’il est facile d’oublier : celle qui donne au fichier une **gouttière des points d’arrêt**, et celle qui active la complétion avec les mots de la page.

```diff
-      c || asm || script || cs || basic ? [breaks, gutter({ class: 'cm-breaks', ...
+      c || asm || script || cs || basic || pic ? [breaks, gutter({ class: 'cm-breaks', ...
```

Puis `sh tools/editor.sh` et `make ide`.

**Recompilation oubliée** (l’ancien `editor.js` avec tout le reste neuf) : le programme se compile et s’exécute, le texte n’a pas de couleurs, et il n’y a pas de gouttière des points d’arrêt. Rien ne signale d’erreur. C’est l’oubli qu’on livre le plus facilement.

## Étape 7 : un modèle et ses traductions

`ide/templates.js` reçoit une entrée `pic`, dont la clé est ce qu’énumère la boîte Nouveau :

```js
pic: { language: 'c', get what() { return tr('v32pic: a moving picture'); }, files: async () => ({ 'main.pic': `# ${tr('the sun rises, and sets')}
let height = 300
...
```

`language: 'c'` est ce qui est comparé à la liste des langages de la page. Une entrée qui ne l’a pas compte comme un langage à part, sa propre clé, `pic`, qu’aucune page n’offre ; la boîte Nouveau ne l’énumère donc pas.

Gardez le modèle court et visiblement vivant : c’est la première chose qu’exécute un utilisateur, et le test de l’étape 10 le compile. `get what()` fait traduire la description quand la boîte s’ouvre, et non quand le script se charge (chapitre [18](18-translating.fr.md)).

Chaque nouveau texte demande une entrée dans `lang/ide.es.json` et `lang/ide.fr.json`. Le correctif en ajoute trois : le message sur les fichiers multiples, la description du modèle et le commentaire dans le modèle.

```sh
python3 -I tools/lang.py check -v
```

Si la description française est omise :

```text
ide.fr.json: 1 of 540 texts have no translation
{
 "v32pic: a moving picture": ""
}
```

`make langcheck` exécute cela ainsi que les vérifications des documents. Une traduction manquante ne casse pas l’IDE : le texte reste en anglais.

**Vérifiez**, cette fois dans le navigateur. [examples/new_language.py](examples/new_language.py) prend le dossier de compilation, la clé du modèle, son fichier, un numéro de ligne et un remplacement fautif pour cette ligne ; il crée un projet à partir du modèle, l’exécute, vérifie que l’erreur est signalée à la ligne, puis y pose un point d’arrêt et l’exécute de nouveau :

```sh
python3 tutorial/examples/new_language.py build/web pic main.pic 7 'color 255 200'
```

```text
ok    it builds and runs
ok    its errors are at their lines
ok    a breakpoint stops it
```

Il écrit `pic.png` et `pic-stopped.png` dans le répertoire courant. Il lui faut Python avec Playwright et Chromium. Choisissez une ligne qui a du code : sur une ligne vide, le débogueur déplace le point d’arrêt à la suivante et la troisième vérification échoue.

## Étape 8 : un champ dans la boîte Options

v32pic n’a pas d’options, le correctif n’ajoute donc aucun champ. La boîte montre quand même des champs pour le `language` du projet, qui est `'c'` : les trois cases concernant le compilateur d’origine et v32c (que la branche v32pic ignore), et « Autres options » pour v32c, v32cc et v32as. Voici ce que demande une option propre à l’outil. Donnez à v32pic `--slow`, 30 images par seconde :

```c
static int   number, errors, count, framed, slow;
...
        else if (!strcmp(argv[i], "--slow")) slow = 1;
...
    if (framed) fputs(slow ? "end_frame(); end_frame(); }\n" : "end_frame(); }\n", out);
```

Dans `build.js`, la branche transmet le texte enregistré :

```js
      const args = [...words(options.pic), top[0], '-o', `obj/${base}.c`];
```

Dans `ide.js`, deux lignes dans le gestionnaire du bouton Options : un champ, avant celui de v32cc,

```js
    ${V32BUILD.sources(files, name).pic.length ? more('pic', 'v32pic', '--slow') : ''}
```

`'pic'` dans la liste `OPTIONS` en haut du fichier, sans quoi `more()` ne dessine rien, et dans la liste des noms qui sont enregistrés quand la boîte est validée :

```js
  for (const n of ['pic', 'cc', 'cxx', 'bas', 'lua', 'cs', 'as']) if (n in v) about.options[n] = v[n].trim();
```

`more(name, tool, hint)` dessine « Autres options pour TOOL » avec l’indication en texte de substitution, à l’aide d’un texte déjà traduit. `words()` découpe aux blancs et respecte les guillemets doubles. Les options sont enregistrées avec le projet dans le navigateur. Avec `--slow` dans le champ, le journal de la compilation suivante commence par `v32pic --slow main.pic -o obj/mine.c`, et le soleil se déplace à demi-vitesse.

Un langage qui constitue sa propre valeur de `language` (étape 9) testerait `has('pic')` au lieu de regarder les fichiers.

## Étape 9 : le code généré pour les régions et les boucles

L’éditeur de textures écrit `NAME_regions.h`, `.hpp`, `.cs`, `.bi`, `.lua` ou `.inc` à partir des régions dessinées, et l’éditeur de sons propose du code pour les points de boucle (chapitres [13](13-textures.fr.md) et [14](14-sound.fr.md)). Les deux interrogent `language()`. Le correctif répond `'c'`, de sorte qu’une image d’un projet v32pic produit un en-tête C qu’un fichier `.pic` n’a aucun moyen d’inclure. C’est acceptable pour un langage qui ne peut pas dessiner de textures, et faux pour un langage qui le peut.

Un langage qui veut son propre code a besoin de ceci :

| endroit | modification |
|---|---|
| `sources()` dans `build.js` | renvoyer sa propre valeur de `language` |
| `regionsChanged()` dans `ide.js` | l’extension de fichier pour cette valeur, dans la table `{ c: 'h', cpp: 'hpp', bas: 'bi', cs: 'cs', lua: 'lua', asm: 'inc' }` |
| `code()` dans `pixels.js` | une branche qui écrit les noms et les appels qui définissent les régions |
| `snippet()` dans `wave.js` | le code de boucle ; sans branche, il propose du C |
| le gestionnaire Options dans `ide.js` | `has('pic')` partout où les champs doivent différer |

Modifiez `sources()` sans `pixels.js`, et le dessin de la première région s’arrête sur `no such language: pic`.

Les nouvelles branches contiennent des commentaires traduisibles (`tr(...)`), que la vérification de l’étape 7 réclamera.

## Étape 10 : les tests

La promesse de l’IDE est qu’il fait ce que fait la ligne de commande. Le test d’un langage compile un corpus deux fois et compare, comme `tests/ide_cxx.js` et `tests/ide_cs.js`. Enregistrez ceci sous `tests/ide_pic.js` :

```js
// ide_pic.js TOOLS V32PIC V32CC V32AS FOLDER : chaque .pic de FOLDER compilé par l’IDE et par les outils natifs : même .vbin, ou refusé par les deux
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const [toolsDir, pic, cc, as, folder] = process.argv.slice(2).map(p => path.resolve(p)), B = require('../ide/build.js'), tools = require('../ide/node-tools.js').load(toolsDir);
(async () => {
  let same = 0, refused = 0, bad = 0;
  for (const f of fs.readdirSync(folder).filter(f => /\.pic$/.test(f))) {
    const n = f.slice(0, -4), w = fs.mkdtempSync(path.join(os.tmpdir(), 'idepic-')), src = fs.readFileSync(path.join(folder, f));
    fs.writeFileSync(path.join(w, f), src); fs.mkdirSync(path.join(w, 'obj'));
    const run = (tool, args) => spawnSync(tool, args, { cwd: w }).status === 0;
    const ok = run(pic, [f, '-o', `obj/${n}.c`]) && run(cc + '/bin/v32cc', ['-g', `obj/${n}.c`, '-o', `obj/${n}.asm`, '--no-build-scripts']) && run(as + '/bin/v32as', ['-g', `obj/${n}.asm`, '-o', `obj/${n}.vbin`, '--no-build-scripts']);
    const x = await B.build({ name: n, files: { [f]: new Uint8Array(src) } }, tools);
    const vbin = x.ok && Buffer.from(x.rom).subarray(128, 128 + (x.words + 3) * 4);
    if (!ok && !x.ok) refused++;
    else if (ok && x.ok && vbin.equals(fs.readFileSync(path.join(w, `obj/${n}.vbin`)))) same++;
    else { bad++; console.log('DIFFERS', f, ok, x.ok, x.log.slice(-3).join(' | ')); }
    fs.rmSync(w, { recursive: true });
  }
  console.log(`v32pic in the IDE: ${same} the same, ${refused} refused by both, ${bad} different`);
  process.exit(bad ? 1 : 0);
})();
```

`x.rom` à partir de l’octet 128 est le bloc programme de la cartouche, c’est-à-dire le fichier `.vbin` : 12 octets d’en-tête et `x.words` mots. Avec un dossier contenant un bon programme et deux programmes fautifs :

```sh
node tests/ide_pic.js build/ide ./v32pic ../v32cc ../v32as corpus
```

```text
v32pic in the IDE: 1 the same, 2 refused by both, 0 different
```

Le `process.exit` de la fin est nécessaire : Emscripten donne au code de sortie de Node celui du dernier outil qu’il a exécuté, de sorte qu’un script qui se contente d’arriver à sa fin signale un échec après une erreur de compilation qu’il attendait.

Compilez les outils natifs avec les sources à partir desquelles l’IDE a été compilé. Pour la page, ajoutez le langage à la boucle de `tests/ide_page.py` qui exécute chaque modèle, lui donne une ligne fautive et s’arrête à un point d’arrêt.

## Étape 11 : la documentation

- [docs/IDE.md](../docs/IDE.fr.md) : une puce sous « Ce qui est compilé » : les extensions, la façon dont le programme est choisi, ce qui n’est pas pris en charge.
- `README.md` : la ligne make et la liste des tests.
- `CHANGES.md`.
- La bannière que `tools/ide.py` écrit en tête d’`ide.js`. Les noms des outils qui y figurent viennent d’`all_tools` ; le texte des licences est écrit à la main, et un outil sous une autre licence change ce que vous pouvez distribuer.
- Le commentaire au-dessus de la règle `ide:` dans le `Makefile`.

## Tous les endroits

| fichier | quoi | en cas d’oubli |
|---|---|---|
| `Makefile` | variable, règle de compilation, terme d’`IDETOOLS`, règle sdk et chemins `-D` s’il a des données | `ide.py` ne trouve pas le `.wasm`, ou en garde un ancien |
| `ide/handover.c` (options de compilation) | seulement s’il lance v32cc lui-même | l’exécution échoue : pas de processus |
| `tools/ide.py` | ligne dans `all_tools`, bannière des licences | `tool is not a function` |
| `ide/worker.js` | mots de complétion | pas de complétion |
| `ide/node-tools.js` | fabrique | les tests ne peuvent pas l’exécuter |
| `ide/build.js` | `sources()`, la branche, le texte « rien à compiler » | « rien à compiler », ou compilé comme autre chose |
| `ide/ide.js` | `kindOf`, `textual`, `first()`, mots, noms propres, Options, régions | une page sans le langage accepte ses fichiers ; le mauvais fichier s’ouvre ; pas de champ |
| `ide/editor.mjs`, puis `tools/editor.sh` | mode, gouttière, condition de complétion | pas de couleurs, **pas de points d’arrêt** |
| `ide/pixels.js`, `ide/wave.js` | code généré, s’il a son propre `language` | `no such language` |
| `ide/templates.js` | un programme de départ, avec son `language` | les utilisateurs n’ont rien pour commencer |
| `lang/ide.es.json`, `lang/ide.fr.json` | chaque nouveau texte `tr()` | `make langcheck` échoue ; l’anglais est affiché |
| `tests/` | comparer avec les outils natifs ; `ide_page.py` | personne ne remarque quand ils divergent |
| `docs/IDE.md`, `README.md`, `CHANGES.md` | ce que les utilisateurs doivent savoir | |

### Comment V32BASIC l’a fait

Un langage qui est dans l’arborescence montre l’ensemble complet, `grep -rn -i basic Makefile ide tools tests` :

| où | la part de V32BASIC |
|---|---|
| `Makefile` | `V32BASIC ?=`, `$(I)/v32basic.js` avec `-DV32BASIC_LIBDIR` et les renommages du relais, son runtime et `words.json` dans `sdk.made` |
| `tools/basicwords.py` | les mots de complétion tirés du `docs/USAGE.md` de V32BASIC |
| `ide/build.js` | `bas` dans `sources()`, une branche qui suit `obj/next` et insère `--rom-xml-ext`, `'$INCLUDE` |
| `ide/ide.js` | `.bas` et `.bi`, noms propres (`SUB`, `FUNCTION`, `DIM`...), son champ dans Options, les régions en `.bi` avec des numéros comptés sur toutes les images |
| `tools/ide.py` | une ligne dans `all_tools` |
| `ide/worker.js` | mots |
| `ide/editor.mjs` | `basicCode`, métacommandes `'$` et étiquettes |
| `ide/pixels.js`, `ide/wave.js` | sous-programme `SPRITEDEF` ; points de boucle avec `ASM` |
| `ide/templates.js`, `lang/` | le programme avec lutin et son |
| `tests/ide_cxx.js`, `tests/ide_page.py` | comparaison avec le natif et test de la page |

### Une liste de contrôle à recopier

```text
[ ] natif : traduit, code de sortie, erreurs FILE:LINE:COL, #line ou ;@src, point d’arrêt dans le débogueur
[ ] Makefile : variable, règle, IDETOOLS, (fichiers du sdk, chemins -D, relais)
[ ] node-tools.js ; exécuter le module à la main dans Node
[ ] tools/ide.py : all_tools, bannière
[ ] ide/worker.js : mots
[ ] ide/build.js : sources(), language, branche, textes d’erreur
[ ] ide/ide.js : kindOf, textual, first(), mots, noms propres, Options
[ ] ide/editor.mjs : mode, gouttière, complétion ; sh tools/editor.sh
[ ] (pixels.js, wave.js)
[ ] templates.js ; lang/*.json ; python3 -I tools/lang.py check
[ ] tests/ide_NAME.js, tests/ide_page.py, new_language.py
[ ] docs/IDE.md, README.md, CHANGES.md
```

## Essayez

1. Appliquez le correctif dans une copie de l’arborescence, compilez et exécutez `new_language.py` comme à l’étape 7. Trois lignes de `ok` ; `pic-stopped.png` montre l’éditeur arrêté à la ligne 7.
2. Retirez la ligne de `v32pic.c` qui écrit `#line`, relancez `make ide` puis le script. Les deux premières vérifications réussissent (l’erreur du test est trouvée par v32pic lui-même), la troisième échoue avec `no code at or after main.pic:7`.
3. Copiez l’`ide/editor.js` de l’arborescence sans correctif par-dessus le nouveau et compilez. Le fichier `.pic` est en noir et blanc et n’a pas de gouttière des points d’arrêt. Relancez `tools/editor.sh`.
4. Ajoutez l’option `--slow` de l’étape 8 et renseignez-la dans la boîte Options. Le journal la montre sur la ligne de commande de `v32pic`.
5. Donnez à v32pic une instruction de votre cru, par exemple `stop` (qui termine le programme). Ajoutez-la à `statement()`, au motif de l’éditeur, aux mots du worker et à un programme de test ; `tests/ide_pic.js` doit toujours signaler `0 different`.

Précédent : [Le débogueur](15-the-debugger.fr.md) · [Sommaire](README.fr.md) · Suivant : [Le code machine en hexadécimal](17-machine-code.fr.md)
