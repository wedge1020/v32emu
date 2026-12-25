[English](07-building-for-the-web.md) | [Español](07-building-for-the-web.es.md) | **Français**

# 7. Compiler v32emu pour le web

`make web` change le C de v32emu et de la console de v32sim en fichiers qu’un serveur web ordinaire peut distribuer. Ce chapitre le parcourt étape par étape : SDL3 pour le web, les bibliothèques de v32sim, les objets, l’émulateur lié, ce que l’on colle autour pour faire `embed.js`, les pages, et le programme Node qui teste le tout. Puis comment une même source sert au bureau et au navigateur, comment vérifier une version compilée, ce qui est recompilé et quand, et comment changer quelque chose et le voir.

Il utilise les outils du [chapitre 6](06-emscripten.fr.md), et tient pour acquise la compilation native du [chapitre 2](02-building.fr.md). Les commandes ont été exécutées sous Linux avec Emscripten 4.0.9 et SDL 3.4.22, depuis le répertoire de v32emu, avec v32sim à côté dans `../v32sim`.

## Sommaire

- [Ce qui en sort](#ce-qui-en-sort)
- [Avant de commencer](#avant-de-commencer)
- [Étape 1 : SDL3 pour le web](#étape-1-sdl3-pour-le-web)
- [Étape 2 : make web](#étape-2-make-web)
  - [Les bibliothèques de v32sim](#les-bibliothèques-de-v32sim)
  - [Les objets de l’hôte](#les-objets-de-lhôte)
  - [single.js](#singlejs)
  - [embed.js](#embedjs)
  - [index.html et v32emu.html](#indexhtml-et-v32emuhtml)
  - [Le programme sans affichage pour Node](#le-programme-sans-affichage-pour-node)
- [Une seule source, bureau et web](#une-seule-source-bureau-et-web)
- [Vérifier le résultat](#vérifier-le-résultat)
  - [Sous Node](#sous-node)
  - [Dans un navigateur](#dans-un-navigateur)
  - [Quand l’écran est noir](#quand-lécran-est-noir)
- [Ce qui est recompilé, et quand](#ce-qui-est-recompilé-et-quand)
- [Changer quelque chose et le voir](#changer-quelque-chose-et-le-voir)
- [À vous d’essayer](#à-vous-dessayer)

## Ce qui en sort

```mermaid
flowchart LR
    core["../v32sim<br/>core, devices, src"] -->|"emcc, emar"| libs["build/web/lib/*.a"]
    host["host/*.c"] -->|emcc| objs["build/web/*.o"]
    sdl["sources de SDL3"] -->|"tools/sdl3-web.sh"| sdlA["libSDL3.a (wasm)"]
    libs --> single["single.js"]
    objs --> single
    sdlA --> single
    single -->|"web/embed.sh"| embed["embed.js"]
    css["page.css, page.js,<br/>StubBios, lang/"] --> embed
    idx["web/index.html"] -->|cp| index["index.html"]
    embed -->|"tools/v32page.py"| one["v32emu.html"]
    libs --> head["v32emu-headless.js<br/>+ .wasm"]
    objs --> head
```

Dans `build/web/`, avec des tailles approximatives (les traductions dans `embed.js` grossissent à mesure qu’on ajoute des textes) :

| Fichier | Taille | Ce que c’est | Le déployer ? |
|---|---|---|---|
| `embed.js` | 2,7 Mo (1,2 Mo compressé avec gzip) | tout l’émulateur avec ses commandes de page et StubBios | oui |
| `index.html` | 503 octets | une page qui charge `embed.js` | oui |
| `v32emu.html` | 2,7 Mo | cette page avec `embed.js` à l’intérieur ; fonctionne depuis le disque | pour la distribuer |
| `v32emu-headless.js`, `.wasm` | 79 Ko, 464 Ko | le programme de test, pour Node | non |
| `single.js` | 2,1 Mo | l’émulateur lié, un intermédiaire | non |
| `*.o`, `lib/` | | les objets et les bibliothèques | non |

Le [chapitre 8](08-deploying.fr.md) met les deux premiers sur un serveur.

## Avant de commencer

| Il faut | Vérification |
|---|---|
| Emscripten 4.0 ou plus récent | `emcc --version` |
| les **sources** de SDL3 (une version publiée ou un clone de SDL) | elles contiennent `CMakeLists.txt` |
| CMake | `cmake --version` |
| un arbre de sources de v32sim, 20261224 ou plus récent | `../v32sim/core` existe, ou un sous-module `v32sim/`, ou `V32SIM=DIR` |
| Python 3 et un shell POSIX | pour `embed.sh` et les outils |

Aucune SDL3 native n’est nécessaire pour la version web.

Le Makefile prend `emcc` dans la variable `EMCC` (par défaut : `emcc` dans le `PATH`) et en déduit `emar`. Le vieux `/usr/bin/emcc` d’une distribution est la surprise habituelle ([chapitre 6](06-emscripten.fr.md#le-paquet-de-la-distribution)) ; `make web EMCC=/path/to/emsdk/upstream/emscripten/emcc` la règle.

## Étape 1 : SDL3 pour le web

La SDL3 que possède votre système est du code natif. L’édition de liens en a besoin d’une compilée en WebAssembly, en bibliothèque statique, une fois :

```sh
tools/sdl3-web.sh ~/src/SDL3 ~/sdl3-web        # sources de SDL, préfixe d'installation
```

Ou laissez-le chercher lui-même les sources de SDL : `make sdl3-web` exécute le même script vers `~/sdl3-web`, où `make web` regarde quand `SDL3_WEB` n’est pas donné.

L’essentiel du script, ce sont quatre commandes :

```sh
B=$(mktemp -d); trap 'rm -rf "$B"' EXIT
emcmake cmake -S "$1" -B "$B" -DCMAKE_BUILD_TYPE=Release -DSDL_SHARED=OFF -DSDL_STATIC=ON -DSDL_TEST_LIBRARY=OFF -DCMAKE_INSTALL_PREFIX="$2"
cmake --build "$B" --target install --parallel
```

`emcmake` dirige CMake vers le fichier de chaîne d’outils d’Emscripten, la configuration de SDL détecte la cible `Emscripten` et choisit ses implémentations pour navigateur (canvas et WebGL pour la vidéo, WebAudio, les événements du DOM, l’API Gamepad), et le résultat est installé sous le préfixe : `include/SDL3/` et `lib/libSDL3.a`, environ 2 Mo. Ici, elle a compilé 211 fichiers en un peu plus d’une minute sur deux cœurs. `emcmake` doit être dans le `PATH` pour cette étape, quoi que dise `EMCC`.

Emscripten offre aussi des « ports » tout faits de certaines bibliothèques (`-sUSE_SDL=2`) ; v32emu ne les utilise pas.

## Étape 2 : make web

```sh
make web SDL3_WEB=~/sdl3-web                  # ajoutez V32SIM=DIR si v32sim est ailleurs
```

`web` demande `index.html`, `embed.js`, `v32emu.html` et `web-headless`, et make déduit le reste. Sans `SDL3_WEB`, le premier objet échoue avec `fatal error: 'SDL3/SDL.h' file not found`.

### Les bibliothèques de v32sim

La console n’est pas copiée dans v32emu. Le Makefile appelle le makefile même de v32sim et lui dit quel compilateur utiliser et où mettre le résultat :

```makefile
$(W)/$(CORE): FORCE
	@$(MAKE) --no-print-directory -s -C $(V32SIM) core CC="$(EMCC)" AR="$(EMAR)" OPT="$(OPT)" CORE_CFLAGS="-mno-nontrapping-fptoint -msimd128" LIBDIR=$(CURDIR)/$(W)/lib
```

Il est silencieux (`-s`) et fabrique trois archives dans `build/web/lib/` :

| Archive | Vient de | Contient |
|---|---|---|
| `libv32core.a` | `core/` | CPU, GPU, SPU, mémoire, l’API de la console (`v32core.h`) |
| `libv32devices.a` | `devices/` | le clavier et la souris de v32io, le stockage et la liaison série de v32dev |
| `libv32debug.a` | `src/` | le débogueur de v32sim, sans ce qui en fait un programme de terminal |

Le prérequis `FORCE` signifie que le sous-make est interrogé à chaque fois ; il sait lesquels de ses fichiers ont changé. Make compare ensuite la date de l’archive, si bien que rien n’est relié de nouveau quand rien n’a été recompilé. La compilation native fait de même avec `CC` dans `build/native/lib/`, et les deux ne se gênent pas. (v32sim écrit ses analyseurs lexicaux et en-têtes générés dans son propre `obj/`.)

### Les objets de l’hôte

`host/*.c` devient `build/web/*.o` :

```text
emcc --std=gnu18 -O2 -funsigned-char -ffp-contract=off -fwrapv -fno-strict-aliasing
     -mno-nontrapping-fptoint -msimd128 -Wall -Wno-pointer-sign
     -I../v32sim/inc -I../v32sim/core -I$HOME/sdl3-web/include -c host/main.c -o build/web/main.o
```

(sur une seule ligne dans la sortie réelle). Les options sont celles du [chapitre 6](06-emscripten.fr.md#la-génération-de-code). `main.o`, `panel.o`, `console.o` et `trace.o` reçoivent les en-têtes de SDL ; `headless.o`, `devices.o` et `lang.o` non, ce qui tient SDL hors du programme sans affichage.

### single.js

L’édition de liens. C’est une seule commande, découpée ici :

```text
emcc -O2 -mno-nontrapping-fptoint -msimd128
     -sALLOW_MEMORY_GROWTH -sMAXIMUM_MEMORY=4GB -sINITIAL_MEMORY=64MB -sSTACK_SIZE=1MB
     -sENVIRONMENT=web -lidbfs.js -sFORCE_FILESYSTEM
     -sEXPORTED_RUNTIME_METHODS=FS,IDBFS,ccall,HEAPU8,addRunDependency,removeRunDependency
     -sEXPORTED_FUNCTIONS=_main,_malloc,_free
     -sSINGLE_FILE -o build/web/single.js
     build/web/main.o build/web/devices.o build/web/panel.o build/web/console.o
     build/web/trace.o build/web/lang.o
     build/web/lib/libv32debug.a build/web/lib/libv32devices.a build/web/lib/libv32core.a
     $HOME/sdl3-web/lib/libSDL3.a
```

L’ordre des archives est celui d’un éditeur de liens traditionnel : les utilisateurs avant les fournisseurs. Chaque option est expliquée au [chapitre 6](06-emscripten.fr.md#les-options-quemploie-v32emu). Le résultat est du JavaScript avec le WebAssembly à l’intérieur sous forme de chaîne base64. Vous pouvez voir la chaîne :

```sh
grep -o 'base64Decode("AGFzbQ' build/web/single.js      # "AGFzbQ" est "\0asm" en base64
```

### embed.js

[web/embed.sh](../web/embed.sh) est un `cat` avec quelques `printf`, et sa sortie passe par un tube dans un filtre :

| Ordre | Partie | Fabriquée à partir de | Environ |
|---|---|---|---|
| 1 | un commentaire de licence : v32emu, SDL, les fonctions mathématiques d’Arm et de Sun, le matériel de StandardBios | document en ligne (*here-document*) | 0,4 Ko |
| 2 | ``const V32EMU_CSS = `...`;`` | `web/page.css` | 4 Ko |
| 3 | `const V32EMU_BIOS = '...';` | le `gzip` puis `base64` du `bios/StubBios.v32` de v32sim | 0,6 Mo |
| 4 | `V32LANG` et ses tables | `tools/lang.py js page` à partir de `lang/` | 10 Ko |
| 5 | les commandes de la page | `web/page.js` | 33 Ko |
| 6 | l’émulateur | `single.js` | 2,1 Mo |

Le filtre, `tools/lang.py ascii`, remplace chaque caractère non ASCII par un échappement `\uXXXX`, pour qu’`Español` sorte correctement même dans une page qui ne déclare pas son jeu de caractères.

L’ordre compte parce que ce sont des scripts classiques, exécutés de haut en bas ([chapitre 5](05-the-browser-as-a-platform.fr.md#le-chargement-des-scripts-et-la-portée)). page.js utilise `V32EMU_CSS`, `V32EMU_BIOS` et `V32LANG`, ils viennent donc en premier. Il vient aussi **avant** l’émulateur : le code de liaison cherche à son démarrage une globale `Module` existante, et page.js en a alors construit une avec le canvas, les étapes de `preRun` et `onRuntimeInitialized`.

Le BIOS est à l’intérieur parce qu’une page ouverte depuis le disque n’a pas le droit d’aller le chercher, et pour qu’un seul fichier suffise pour jouer. Il est compressé, et page.js le décompresse avec le `DecompressionStream` du navigateur.

### index.html et v32emu.html

`index.html` est copié depuis [web/index.html](../web/index.html) :

```html
<div data-v32emu data-whole data-options data-storage=""><p ...>Loading the emulator…</p></div>
<script src="embed.js"></script>
```

Le paragraphe est ce qui s’affiche jusqu’à ce que le script le remplace. `data-options` permet à l’adresse de définir des attributs (`index.html?cart=game.v32`) ; [docs/WEB.md](../docs/WEB.fr.md) les énumère tous.

`v32emu.html` est écrit par [tools/v32page.py](../tools/v32page.py), le même programme que vous utilisez pour faire une page pour une cartouche :

```sh
python3 -I tools/v32page.py --embed build/web/embed.js -o build/web/v32emu.html
```

Sans cartouche, il produit une page avec `embed.js` en ligne dans un `<script>`, en échappant tout `</script` qui s’y trouve, lequel terminerait sinon l’élément trop tôt.

### Le programme sans affichage pour Node

`web-headless` lie `headless.o`, `devices.o`, `lang.o` et les trois bibliothèques, sans SDL :

```text
emcc ... -sNODERAWFS -sENVIRONMENT=node -sEXIT_RUNTIME --pre-js web/node.js
     -o build/web/v32emu-headless.js ...
```

C’est le programme du [chapitre 4](04-headless-and-tests.fr.md) sous un autre compilateur. `NODERAWFS` lui donne le vrai système de fichiers, `EXIT_RUNTIME` le fait se terminer comme une commande, et `web/node.js` transmet les variables d’environnement `V32...`. `make web-headless` seul le compile et n’a aucun besoin de SDL.

## Une seule source, bureau et web

Il n’y a pas de branche web de l’émulateur. SDL couvre la vidéo, le son, la saisie et la boucle principale (les callbacks du [chapitre 6](06-emscripten.fr.md#la-boucle-principale-est-un-callback)), et `#ifdef __EMSCRIPTEN__` marque le reste. Dans [host/main.c](../host/main.c) :

| Où | Bureau | Web |
|---|---|---|
| les inclusions | `EMSCRIPTEN_KEEPALIVE` définie comme vide | `<emscripten.h>` |
| `captured()` | SDL sait si la souris est capturée | interroge aussi `document.pointerLockElement` : Échap la libère sans le dire à SDL |
| `choose_card()` | `files.c` : `cards/` dans le dossier de l’utilisateur | `own_card()` : `/cards/`, que la page conserve dans IndexedDB |
| le menu, les sauvegardes d’état, les réglages (`menu.c`, `files.c`) | intégrés | non compilés : la page a ses propres commandes |
| la hauteur de la vue, `size_window()` | de la place pour la console du débogueur sous l’image ; la fenêtre est redimensionnée | la page a la console ; pas de fenêtre à redimensionner |
| `hear()`, `debug_line()`, `v32web_debug_text()` | la sortie du débogueur est dessinée dans la fenêtre | recueillie, et allée chercher par la page |
| `choose_language()` | `--lang`, `$V32EMU_LANG`, la locale du système | la page appelle `v32web_language` |
| `SDL_AppInit` | lit le BIOS et la cartouche nommés sur la ligne de commande | règle SDL pour ne prendre les touches que du canvas ; les fichiers arrivent de la page |
| le traitement des touches dans `SDL_AppEvent` | les touches vont à la console dessinée ; Échap ouvre le menu | la ligne de saisie de la page les prend ; on ne quitte pas |

Dans v32sim, `devices/hostio.c` a des bouchons pour le web là où le bureau utilise l’entrée standard et des sockets TCP.

L’autre sens, de la page vers le C, est le bloc de fonctions `EMSCRIPTEN_KEEPALIVE` nommées `v32web_*` : insérer une ROM, appuyer sur un bouton, exécuter une touche de commande, demander le nombre de trames. Elles se compilent aussi en natif, où elles ne servent pas, de sorte que le compilateur les vérifie à chaque compilation de bureau.

Garder les différences petites est ce qui rend les tests possibles : un bogue de la console se reproduit en natif, sous `gdb`.

## Vérifier le résultat

### Sous Node

Le programme sans affichage exécute une cartouche et écrit ce que vous demandez. Prenez n’importe laquelle de vos cartouches comme `game.v32` et comparez avec la version native (`make headless`) :

```sh
B=../v32sim/bios/StubBios.v32
opts="-B $B --max-frames=600 --fixed-rng"
./build/native/v32emu-headless $opts --screenshot-at=300 --screenshot-file=native-%05d.png --dump=native.dump game.v32
node build/web/v32emu-headless.js $opts --screenshot-at=300 --screenshot-file=wasm-%05d.png --dump=wasm.dump game.v32
cmp native.dump wasm.dump && cmp native-00300.png wasm-00300.png && echo identical
```

```text
[screenshot] frame 300: wrote native-00300.png
[screenshot] frame 300: wrote wasm-00300.png
identical
```

`--fixed-rng` fige les nombres aléatoires et l’horloge ; sans cela, deux exécutions peuvent différer pour de bonnes raisons. La comparaison complète est `make test ... WEB=1` ([chapitre 4](04-headless-and-tests.fr.md)).

### Dans un navigateur

```sh
cd build/web && python3 -m http.server 8000 --bind 127.0.0.1
```

Ouvrez `http://127.0.0.1:8000/`. Vous devriez voir **Ouvrir une cartouche (.v32)** et une rangée de boutons. Ouvrez la console (F12) avant de faire quoi que ce soit d’autre. Dans le Chromium utilisé ici, ces lignes sont normales :

- un 404 pour `favicon.ico` (il n’y en a pas),
- `The ScriptProcessorNode is deprecated` (le son de SDL),
- sur certaines machines, des avertissements du pilote graphique au sujet de WebGL.

Pour une page faite pour une cartouche, mettez `game.v32` et `embed.js` dans un même dossier et :

```sh
python3 -I tools/v32page.py DIR/game.v32 --server . -o DIR/game.html
```

`--server .` écrit `<script src="./embed.js">`. Servie par HTTP, la cartouche démarre ; le journal du serveur montre `game.html`, `embed.js`, `game.v32`.

### Quand l’écran est noir

Tapez à l’invite de la console :

```js
Module.ccall('v32web_frames', 'number', [], [])
```

Lancez-le deux fois, à une seconde d’intervalle. C’est le nombre de trames que la console a exécutées.

| Ce que vous trouvez | Où regarder |
|---|---|
| `Module is not defined` | le script ne s’est jamais exécuté : onglet Network, `embed.js` est-il en 404 ? mauvais `src` ? |
| `Loading the emulator…` reste affiché | la première ligne rouge de la console. Un très vieux navigateur refuse le module (WebAssembly, SIMD) |
| `Impossible de charger game.v32. Une page ouverte depuis le disque...` | la page a été ouverte en `file://` ; servez-la, ou faites une page en un seul fichier |
| `Impossible de charger game.v32.` | le nom dans `data-cart` est relatif à la page ; consultez le journal du serveur |
| `... n’est pas une ROM Vircon32.` | le serveur a envoyé autre chose, par exemple une page d’erreur HTML avec le statut 200 |
| `L’émulateur s’est arrêté : ...` | une interruption, le plus souvent par manque de mémoire ; recompilez avec `-sASSERTIONS` pour en lire davantage |
| les trames montent d’environ 60 par seconde, image noire | le programme ne dessine rien : ouvrez le débogueur ou le panneau de débogage. C’est la cartouche, pas le web |
| les trames ne montent pas | l’onglet est caché, la console est en pause, ou le débogueur l’a arrêtée |
| l’image, pas de son | cliquez dans la page ([chapitre 5](05-the-browser-as-a-platform.fr.md#webaudio-et-la-règle-de-lecture-automatique)) ; vérifiez **Muet** |
| ancien comportement après une recompilation | le cache : rechargez avec les outils ouverts et **Disable cache** coché |

Si la même cartouche se comporte mal aussi dans le programme natif, déboguez-la là ([chapitre 15](15-the-debugger.fr.md)).

## Ce qui est recompilé, et quand

| Vous changez | make fait |
|---|---|
| `web/page.js`, `web/page.css`, `lang/`, `tools/lang.py`, le BIOS | `embed.js` et `v32emu.html` ; aucune compilation |
| un `host/*.c` | cet objet, puis les éditions de liens qui l’utilisent |
| un `host/*.h`, un en-tête de v32sim, ou le `Makefile` | tous les objets de l’hôte |
| un fichier source de v32sim | sa bibliothèque, puis les éditions de liens |
| `OPT`, `EMCC`, `SDL3_WEB` sur la ligne de commande | **rien n’est remarqué** : lancez d’abord `make clean` |

La dernière ligne est le piège. Make compare des fichiers, pas des commandes. Après un changement de compilateur ou d’options, les anciens objets dans `build/web/` et dans `build/web/lib/` paraissent à jour. `make clean` supprime `build/`, natif et web.

Un second `make web` sans rien de changé n’affiche rien et prend une fraction de seconde.

## Changer quelque chose et le voir

**La couleur d’accent de la page.** Dans [web/page.css](../web/page.css), la première règle définit des variables, parmi lesquelles `--mark: #ffd060;`. Changez-la en `#60d0ff` et :

```text
$ make web SDL3_WEB=~/sdl3-web
sh web/embed.sh build/web/single.js ../v32sim/bios/StubBios.v32 > build/web/embed.js
python3 -I tools/v32page.py --embed build/web/embed.js -o build/web/v32emu.html
wrote build/web/v32emu.html (2686 KB)
```

Rechargez la page : le bouton **Ouvrir une cartouche** est bleu. Pour des essais rapides en CSS, modifiez d’abord la règle en direct dans le panneau Elements du navigateur.

**Quelque chose dans le C.** Dans [host/main.c](../host/main.c), `SDL_AppIterate` dessine la barre de message au bas de l’image. La couleur de son texte est fixée juste avant le texte :

```c
        SDL_SetRenderDrawColor(renderer, 255, 208, 96, 255);
```

Mettez `96, 255, 144` et relancez make. Cette fois il compile `main.c`, lie `single.js` et refait les deux fichiers qui le contiennent ; ici cela a pris environ 12 secondes. Rechargez, ouvrez une cartouche, appuyez sur **Figer le hasard** : le message est vert. La même modification change le programme de bureau au prochain `make`.

Tant que vous travaillez sur page.js seul, vous n’attendez pas du tout le compilateur. Pour le suivre pas à pas, utilisez le panneau Sources : il se trouve vers le milieu de `embed.js`, après la longue ligne du BIOS et les tables de langues.

## À vous d’essayer

1. Compilez avec `make web`, puis relancez `make web` : la seconde exécution n’affiche rien. `touch web/page.js` et relancez-le encore : seuls `embed.sh` et `v32page.py` s’exécutent.
2. Lancez la comparaison avec Node ci-dessus sur une de vos cartouches. Vous devriez lire `identical`. Ensuite, ne donnez `--host-math` qu’à l’une des deux exécutions : une cartouche qui utilise `sin` ou `pow` peut alors différer.
3. Servez `build/web`, ouvrez la console et tapez deux fois `Module.ccall('v32web_frames','number',[],[])`. Le second nombre est plus grand d’environ 60 par seconde. Passez à un autre onglet pendant dix secondes et réessayez : il a à peine bougé.
4. Copiez `build/web/v32emu.html` ailleurs et ouvrez-le depuis le disque. Il fonctionne seul. Faites de même avec `index.html` sans `embed.js` : le texte de chargement reste, et la console signale le fichier manquant.
5. Faites le changement de couleur dans `page.css`, recompilez, et constatez que `build/web/main.o` a gardé sa date.

Précédent : [Emscripten, un compilateur C pour le navigateur](06-emscripten.fr.md) · Haut : [Sommaire](README.fr.md) · Suivant : [Le déployer sur un serveur](08-deploying.fr.md)
