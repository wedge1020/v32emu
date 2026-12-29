[English](19-maintenance.md) | [Español](19-maintenance.es.md) | **Français**

# 19. Le maintenir en service

Ce chapitre s’adresse à la personne qui s’occupe d’une installation ou d’une copie des sources : quoi recompiler et tester après un changement, comment remplacer un outil, une bibliothèque ou le compilateur Emscripten, comment publier une version, et que regarder quand quelque chose ne va pas.

Les commandes s’exécutent dans `v32emu/`, avec les autres projets à côté (`../v32sim`, `../v32cc` et ainsi de suite). La ligne de compilation complète est longue ; ce chapitre suppose donc une fonction du shell pour elle :

```sh
build() {
  make web ide SDL3_WEB=$HOME/sdl3-web V32CC=../v32cc V32AS=../v32as V32LUA=../v32lua V32CSHARP=../v32csharp \
       V32CXX=../v32cxx V32BASIC=../V32BASIC V32OPT=../v32opt MEDIACONV=../MEDIAtoVIRCON FFMPEG_WEB=$HOME/ffmpeg-web "$@"
}
```

Le [chapitre 7](07-building-for-the-web.fr.md) explique `SDL3_WEB`, le [chapitre 10](10-the-ide.fr.md) le reste.

## Sommaire

- [Quoi recompiler et quoi tester](#quoi-recompiler-et-quoi-tester)
  - [Les changements que make ne remarque pas](#les-changements-que-make-ne-remarque-pas)
- [Remplacer les parties](#remplacer-les-parties)
  - [Un outil de l’IDE](#un-outil-de-lide)
  - [v32sim](#v32sim)
  - [Emscripten](#emscripten)
  - [SDL3](#sdl3)
  - [CodeMirror](#codemirror)
  - [MEDIAtoVIRCON et FFmpeg](#mediatovircon-et-ffmpeg)
- [Les versions dont on sait qu’elles fonctionnent](#les-versions-dont-on-sait-quelles-fonctionnent)
- [Les tests](#les-tests)
  - [Sans rien d’autre](#sans-rien-dautre)
  - [La console](#la-console)
  - [L’IDE dans Node](#lide-dans-node)
  - [Dans Chromium et Firefox](#dans-chromium-et-firefox)
  - [Traductions et liens](#traductions-et-liens)
- [Publier une version](#publier-une-version)
  - [Une publication sur GitHub](#une-publication-sur-github)
- [Mesurer la taille et la vitesse](#mesurer-la-taille-et-la-vitesse)
- [Dépannage](#dépannage)
  - [La compilation](#la-compilation)
  - [La mise en service](#la-mise-en-service)
  - [L’utilisation](#lutilisation)
  - [Les essais](#les-essais)
- [Essayez](#essayez)

## Quoi recompiler et quoi tester

Les noms des tests sont expliqués sous [Les tests](#les-tests). « Tests de l’IDE » désigne les scripts `tests/ide_*.js`.

| Vous avez modifié | Recompilez | Testez |
|---|---|---|
| `host/devices.c`, `host/headless.c` | `make` et `build` | `make test`, `make test WEB=1` |
| `host/main.c`, `console.c`, `panel.c`, `trace.c` | `make` et `build` | à la main dans une fenêtre et une page ; `tests/page.py`, `tests/menu/menu.py` |
| `host/menu.c`, `host/files.c` | `make` | `tests/menu/menu.py` |
| `host/serve.c`, `ide/local.js` | `make` et `build` | `tests/local_page.py` |
| un texte dans `host/*.c` | `make` et `build` | `make langcheck` ; ajoutez-le à `host/lang.c` |
| `web/page.js`, `web/page.css` | `build` (sans rien compiler) | `tests/page.py`, `tests/cards_page.py` |
| `tools/v32page.py` | `build` | écrivez une page et ouvrez-la |
| `ide/build.js` | `build` | tous les tests de l’IDE, `tests/ide_page.py`, `tests/tiles_page.py` |
| `ide/tmx.js`, `ide/tiles.js`, `ide/tiles.css` | `build` | `tests/ide_paths.js`, `tests/tiles_page.py` |
| `ide/panes.js` | `build` | `tests/panes_page.py` |
| les attributs `data-` de l’IDE, `LANGS`, `WITHOUT` | `build` | `tests/tiles_page.py` ; [chapitre 21](21-configuring-the-ide.fr.md) |
| `ide/ide.js`, `ide/ide.css`, `ide/templates.js`, `ide/worker.js` | `build` | `tests/ide_page.py`, `tests/files_page.py`, `tests/ide_firefox.py` |
| `ide/pixels.js`, `ide/tone.js`, `ide/wave.js` | `build` | `pixels_page.py`, `tone_page.py`, `wave_page.py` |
| `ide/editor.mjs` | `sh tools/editor.sh`, puis `build` | `tests/ide_page.py` |
| `ide/vi.mjs` | `sh tools/editor.sh`, puis `build` | `tests/reader_page.py` |
| `ide/bytes.js`, `ide/bytes.css` | `build` | `tests/bytes_page.py` |
| `ide/vorbis.c`, `tools/versions.py` | `build` | `tests/pack_page.py`, `tests/ide_paths.js` |
| `ide/reader.js`, `ide/markdown.js`, `ide/reader.css` | `build` | `tests/reader_page.py` |
| `host/windows/` | `make` pour Windows | regardez les propriétés du `.exe` |
| `ide/handover.c` | `build` (v32csharp, V32BASIC et v32c++ sont recompilés) | `ide_cs.js`, `ide_cxx.js`, `ide_libs.js` |
| `ide/audio/` | `build` | `tests/audio.js`, `wave_page.py`, `tone_page.py` |
| `lang/` | `build` | `make langcheck`, `tests/ide_page.py` |
| un compilateur ou l’assembleur | `build`, voyez [plus bas](#un-outil-de-lide) | le test de l’IDE de cet outil |
| v32sim | `make clean`, `make`, `build` | tout, avec une nouvelle référence |
| Emscripten | `make clean`, SDL3 et FFmpeg de nouveau, `build` | tout |
| un fichier `.md` | rien | `make langcheck` |

### Les changements que make ne remarque pas

`make` compare les dates de modification des fichiers qu’énumère une règle. Quatre choses échappent à cela.

| Changement | Pourquoi il est manqué | Que faire |
|---|---|---|
| `EMCC`, `OPT`, `SDL3_WEB` ou `SDL3` avec une autre valeur | une valeur sur la ligne de commande n’est pas un fichier | `make clean` |
| une nouvelle SDL3 installée sous le même préfixe | `libSDL3.a` n’est pas un prérequis | `rm -rf build/web` |
| les options du compilateur dans le `Makefile` pour les outils de l’IDE (`TOOLF`) | les règles de `build/ide/*.js` n’énumèrent pas le `Makefile` | `rm -rf build/ide` |
| l’arborescence des sources d’un outil remplacée par une dont les fichiers sont **plus anciens** que votre compilation | la sortie paraît plus récente que toutes les entrées | `rm -rf build/ide` |

Le dernier est la surprise habituelle, parce que la décompression d’une archive conserve les dates qu’avaient les fichiers quand l’archive a été faite.

> [!CAUTION]
> Après avoir remplacé un outil, v32sim ou MEDIAtoVIRCON par une archive décompressée, ou par un autre répertoire, supprimez ce qui en avait été compilé. Une compilation qui dit `Nothing to be done` n’a pas compilé votre nouveau compilateur.

## Remplacer les parties

### Un outil de l’IDE

v32cc, v32as, v32lua, v32csharp, v32c++, V32BASIC et v32opt sont compilés à partir de leurs propres arborescences ; v32emu ne détient aucune copie de leurs sources. Pour prendre une nouvelle version :

1. Gardez l’ancienne compilation, pour comparer : `cp -a build/ide /tmp/ide.old`.
2. Décompressez ou récupérez la nouvelle arborescence. Compilez-la en natif (`make` dans son répertoire) : l’IDE a besoin du `libc.v32a` de v32cc et des `parser.tab.c` et `lexer.c` générés de v32as, et les tests de l’IDE ont besoin des programmes natifs.
3. `rm -rf build/ide && build`. Le SDK (en-têtes et bibliothèques, `build/ide/sdk/`) est refait lui aussi.
4. Exécutez le test de l’IDE pour cet outil. Il vérifie que la copie WebAssembly donne ce que donne le programme natif.

L’étape 4 dit que le portage est fidèle. Elle ne dit pas que la nouvelle version produit ce que produisait l’ancienne. Pour cela, compilez les mêmes projets avec les deux et comparez les cartouches. `build.js` et `node-tools.js` peuvent être employés depuis un script, de sorte que cela tient en une page de JavaScript. Enregistrez-la sous `/tmp/same.js` :

```js
// same.js OLD NEW PROJECT... : compile chaque projet avec deux jeux d’outils et compare les cartouches. Dans v32emu/.
const fs = require('fs'), path = require('path');
const B = require(path.resolve('ide/build.js')), { load } = require(path.resolve('ide/node-tools.js'));
const [oldDir, newDir, ...projects] = process.argv.slice(2);
const files = (d, to = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ?
    files(path.join(d, e.name), to + e.name + '/') : [[to + e.name, new Uint8Array(fs.readFileSync(path.join(d, e.name)))]]);
(async () => {
  const [a, b] = [load(oldDir), load(newDir)];
  let bad = 0;
  for (const p of projects) {
    const project = { name: path.basename(path.resolve(p)), files: Object.fromEntries(files(p)) };
    const x = await B.build(project, a, null), y = await B.build(project, b, null);
    const same = x.ok === y.ok && (!x.ok || Buffer.compare(Buffer.from(x.rom), Buffer.from(y.rom)) === 0);
    console.log((same ? x.ok ? 'same     ' : 'neither  ' : 'DIFFERS  ') + p);
    if (!same) { bad++; console.log([...x.log, '---', ...y.log].join('\n')); }
  }
  process.exit(bad ? 1 : 0);
})();
```

```sh
node /tmp/same.js /tmp/ide.old build/ide projects/*/
```

Il affiche une ligne par projet : `same` (cartouches identiques), `neither` (les deux l’ont refusé) ou `DIFFERS`, suivi des deux journaux de compilation. `neither` n’est pas une réussite : voyez pourquoi le projet ne se compile pas. Une modification du générateur de code d’un compilateur montrera bien sûr `DIFFERS` ; comparez alors le comportement, par exemple avec des captures d’écran de `v32emu-headless` ([chapitre 4](04-headless-and-tests.fr.md)).

Si le nouvel outil a de nouveaux messages, options ou sortes de fichiers, `build.js` devra peut-être les apprendre (le [chapitre 16](16-adding-a-language.fr.md) énumère les endroits).

### v32sim

La console de v32emu **est** celle de v32sim : `core/`, `devices/` et le débogueur sont compilés à partir de cette arborescence ([chapitre 2](02-building.fr.md#ce-qui-est-pris-dans-v32sim)). La mettre à jour change l’émulateur.

```sh
git -C v32sim pull          # si v32sim/ est un sous-module de votre dépôt ; puis : git add v32sim
git -C ../v32sim pull       # ou si c’est un clone à côté de v32emu
make -C ../v32sim           # son propre simulateur, avec lequel les tests comparent
make clean && make && build
```

Exécutez ensuite `make test` pour les deux compilations, avec une référence faite par le **nouveau** v32sim ([La console](#la-console)). Une erreur de compilation qui nomme quelque chose de `v32core.h` ou de `v32debug.h` signifie que les deux arborescences ne concordent pas : prenez une version plus récente de celle qui est en retard.

### Emscripten

Emscripten change des valeurs par défaut et retire des réglages d’une version à l’autre ; traitez donc une nouvelle version comme un portage, si petite soit-elle.

```sh
./emsdk install X.Y.Z && ./emsdk activate X.Y.Z && . ./emsdk_env.sh       # dans le répertoire emsdk
emcc --version                                                             # celui que vous vouliez ?
make clean
sh tools/sdl3-web.sh ../SDL $HOME/sdl3-web                                 # les bibliothèques faites par l’ancien compilateur partent
sh tools/ffmpeg-web.sh ../ffmpeg-7.1.1 $HOME/ffmpeg-web
build
```

Supprimez d’abord les anciens répertoires `sdl3-web` et `ffmpeg-web`. Voici les endroits qui s’appuient sur des détails d’Emscripten ou de SDL, et qui sont donc les premiers suspects :

| Où | Ce sur quoi cela repose | Symptôme si cela change |
|---|---|---|
| `sound()` dans `web/page.js` | `Module.SDL3.audioContext`, qui n’est pas une interface publique | page muette, pas de « Cliquez pour le son » |
| `ide/worker.js`, `ide/node-tools.js` | le crochet `instantiateWasm`, pour compiler une seule fois le module d’un outil | aucune compilation ne fonctionne |
| `Makefile`, la règle de v32lua | `--embed-dir`, pour `#embed` (clang 19 ou plus récent) | la compilation de v32lua échoue |
| `Makefile`, toutes les règles web | `-mno-nontrapping-fptoint` | `make test WEB=1` diffère sur les conversions de flottants |
| `Makefile`, `TOOLF` et `PAGEL` | les noms des réglages `-s` et des méthodes exportées | erreurs d’édition de liens, ou `... is not a function` à l’exécution |

Exécutez tout. `make test WEB=1` est celui qui montre un changement d’arithmétique. Ouvrez ensuite une page dans chaque navigateur que vous prenez en charge et écoutez.

### SDL3

Pour le programme de bureau, une SDL3 système plus récente ne demande que `make` ; une SDL3 sous votre propre préfixe demande d’abord `make clean`. Pour le web, recompilez-la avec `tools/sdl3-web.sh`, puis `rm -rf build/web` et `build`. SDL est la couche de la fenêtre, du son et des entrées, qu’aucun test automatisé de la console ne couvre, puisque `v32emu-headless` ne s’en sert pas. Exécutez `tests/page.py`, puis essayez à la main le clavier, une manette, le son et le plein écran.

### CodeMirror

L’éditeur est regroupé dans `ide/editor.js`, qui est versionné ([chapitre 12](12-editor-and-projects.fr.md)). `tools/editor.sh` demande à npm la version 6.x la plus récente de chaque paquet CodeMirror et le plus récent esbuild, et ne tient pas de fichier de verrouillage : deux exécutions à deux jours d’intervalle peuvent donc donner deux fichiers différents. Gardez l’ancien jusqu’à ce que le nouveau ait réussi les tests :

```sh
cp ide/editor.js /tmp/editor.js.old
sh tools/editor.sh            # demande node, npm et le réseau
build && python3 tests/ide_page.py build/web
```

Pour revenir en arrière, recopiez l’ancien fichier sur `ide/editor.js` et lancez `build`. Une nouvelle version majeure (7) demanderait de modifier les numéros de version dans `tools/editor.sh` et de lire les notes de changements de CodeMirror en regard d’`ide/editor.mjs`.

### MEDIAtoVIRCON et FFmpeg

`media.js` est facultatif. Après un nouveau MEDIAtoVIRCON : `rm build/ide/v32media.*`, puis `build`. Après un nouveau FFmpeg, relancez aussi `tools/ffmpeg-web.sh` ; il a été écrit pour la 7.1.1, et ses listes de démultiplexeurs et de décodeurs peuvent demander des ajouts ou des retraits de noms. Testez avec les sons de `tests/sounds.sh` et quelques images qui ne sont pas des PNG. FFmpeg est sous LGPL : si vous transmettez `media.js`, dites quel FFmpeg il contient et où sont ses sources.

## Les versions dont on sait qu’elles fonctionnent

C’est avec elles que les chiffres de ce chapitre ont été mesurés, sous Linux x86-64. D’autres versions peuvent fonctionner aussi.

| Partie | Version |
|---|---|
| v32emu | 20261224-dev |
| v32sim | 20261224-dev |
| v32cc, v32as | 20261224-dev |
| v32lua, v32csharp, v32c++, V32BASIC | 20261224-dev |
| v32opt | 20261219-dev |
| MEDIAtoVIRCON | 20261224-dev |
| Emscripten | 4.0.9 (la 3.1.6 est trop ancienne) |
| SDL3 | 3.4.22 |
| FFmpeg (pour `media.js`) | 7.1.1 |
| gcc, clang (natifs) | 13.3, 18.1 |
| flex, bison | 2.6.4, 3.8.2 |
| Node, Python | 22.24, 3.13 |
| Playwright, Chromium | 1.63, 159 |

Le [README](../README.fr.md) consigne ce qui a été essayé d’autre (ARM64, Firefox, une fenêtre sous Xvfb ; des utilisateurs signalent que l’IDE fonctionne sous Windows, et sous macOS dans Safari et Chrome ; le programme de bureau sous macOS avec un contrôleur Bluetooth) et ce qui ne l’a pas été (les compilations du programme de bureau pour Windows et OpenBSD sur ces systèmes eux-mêmes, les téléphones).

## Les tests

Tous sortent avec un code différent de zéro quand quelque chose échoue. Les durées sont des durées réelles sur deux cœurs d’une machine x86-64 partagée, les compilations étant déjà faites.

### Sans rien d’autre

| Commande | Ce qu’elle fait |
|---|---|
| `make test` | `tests/smoke.sh` : compile `v32emu-headless` au besoin, joue `tests/smoke/smoke.v32` pendant 400 trames, compare trois captures d’écran, le son, toute la RAM, la carte mémoire et la charge de chaque trame avec `tests/smoke/smoke.sums`, et demande quelque chose au débogueur |
| `sh tests/start.sh ../v32sim/bios/StubBios.v32 ./build/native/v32emu` | le programme à fenêtre démarre-t-il, tient-il quatre secondes et crée-t-il sa carte mémoire ? Aucun écran nécessaire |

Les sommes sont les mêmes sur tous les systèmes, une différence sur l’un d’eux est donc une faute à trouver, pas un nombre à remplacer. Ne les renouvelez que quand ce que voit le test doit changer, par exemple après un changement de la console dans v32sim ou de la cartouche elle-même, et après que les tests complets ci-dessous concordent avec la console d’origine :

```sh
sh tests/smoke.sh -w ../v32sim/bios/StubBios.v32 ./build/native/v32emu-headless
```

`-w` écrit `smoke.sums` et l’affiche. Validez-le avec le changement qui l’a causé.

### La console

```sh
make test V32SIM=../v32sim ORACLE=DIR BASELINE=DIR V32IO=../v32io TC=DIR
make test V32SIM=../v32sim ORACLE=DIR BASELINE=DIR V32IO=../v32io TC=DIR WEB=1
```

| Variable | Ce qu’elle nomme |
|---|---|
| `ORACLE` | ce qu’a fabriqué `tools/oracle/build.sh` de v32sim : la ConsoleLogic d’origine sous forme de programme (`v32orun`), `assemble`, `packrom`. Obligatoire |
| `V32SIM_BUILT` | une arborescence v32sim avec `bin/v32sim` compilé ; `V32SIM` si elle n’est pas donnée |
| `BASELINE` | un répertoire écrit par `tests/baseline.sh` |
| `V32IO` | le projet v32io |
| `TC` | un répertoire avec `compile`, `assemble`, `packrom`, `v32as` et `include/` |

| Script | Compare | S’exécute si |
|---|---|---|
| `cpu.sh` | 28 programmes générés sur la console d’origine, v32sim et v32emu | toujours |
| `gpu.sh` | 249 trames de dessin aléatoire pour chacune de 3 graines | toujours |
| `trace.sh` | les trois fichiers de l’enregistreur de traces | toujours |
| `debug.sh` | les réponses du débogueur aux mêmes commandes | `TC` et `BASELINE` |
| `v32io.sh` | disques, terminaux, clavier, souris | `V32IO` (demande `TC`) |
| `compare.sh`, deux fois | captures d’écran, son, RAM, carte et charge de jeux ; la seconde fois avec `--late-cart` | `BASELINE` |

L’exécution native a pris 66 s, la WebAssembly 83 s. La seconde effectue moins de vérifications de v32dev (80 au lieu de 98), parce que le terminal d’une cartouche sur l’entrée standard ou sur TCP n’y existe pas.

Une **référence** (baseline) est un enregistrement de ce que fait v32sim avec des jeux de votre choix. Aucun jeu n’est livré avec v32emu ; nommez les vôtres :

```sh
CARTS="$HOME/games/one.v32 $HOME/games/two.v32" BIOS=$HOME/StandardBios.v32 \
  bash tests/baseline.sh ../v32sim/bin/v32sim ~/baseline
```

`tests/input/NAME.txt`, s’il en existe un pour `NAME.v32`, est le script de manette de ce jeu. L’enregistrement conserve les chemins des cartouches et du BIOS ; `CARTS` et `BIOS` les remplacent lors de la comparaison. Enregistrez de nouveau après avoir mis à jour v32sim ou changé ce qu’affiche une exécution.

### L’IDE dans Node

Chacun compile des projets avec le constructeur de l’IDE sous Node et avec les outils natifs, puis compare. Ils demandent `build/ide/` (issu de `build`) et les arborescences nommées, compilées en natif.

| Commande | Demande | Durée | Résultat ici |
|---|---|---|---|
| `node tests/ide_lua.js build/ide ../v32lua ../v32as` | | 6 min 50 s | 245 identiques, 33 refusés par les deux |
| `node tests/ide_cs.js build/ide ../v32csharp ../v32cc ../v32as` | | 18 s | 36 identiques, 4 refusés par les deux |
| `node tests/ide_cxx.js build/ide ../v32cxx ../V32BASIC ../v32cc ../v32as` | | 75 s | 217 identiques, 49 refusés par les deux |
| `node tests/ide_libs.js build/ide ../v32cc build/native/v32emu-headless ../v32sim/bios/StubBios.v32` | | 10 s | 23 vérifications |
| `node tests/ide.js build/ide ../v32cc ../v32as ../ConsoleSoftware PACKROM` | Pillow ; `PACKROM` est le chemin de `packrom` | 24 s | 46 identiques, 6 compilés seulement par l’IDE, 10 par aucun des deux |
| `node tests/ide_paths.js build/ide` | | 2 s | tout est bon |
| `node tests/library.js build/ide ../v32ref` | un arbre de v32ref ; donnez en troisième argument une copie où `make examples` a été lancé pour comparer les cartouches | | |
| `sh tests/sounds.sh /tmp/sounds` | ffmpeg | 2 s | fabrique les fichiers du suivant |
| `node tests/audio.js build/ide /tmp/sounds ../v32lua` | le `v32tone` de v32lua | 1 s | tout est bon |

### Dans Chromium et Firefox

Les tests en Python pilotent un vrai navigateur au moyen de **Playwright**, une bibliothèque qui démarre un navigateur sans fenêtre et le manœuvre depuis un script, comme `expect` le fait d’un programme de terminal. Installez-la avec `pip install playwright` et `playwright install chromium`. Certains scripts servent eux-mêmes `build/web` sur un port local libre.

Les trois tests des éditeurs cherchent les outils à côté du dossier de v32emu. S’ils sont ailleurs, définissez les variables :

```sh
export V32_TOOLS_SRC=$(cd .. && pwd)          # contient v32cc/, v32as/, v32lua/
export V32CSHARP=$V32_TOOLS_SRC/v32csharp V32SIM=$V32_TOOLS_SRC/v32sim V32_SOUNDS=/tmp/sounds
```

| Commande | Demande aussi | Durée |
|---|---|---|
| `python3 tests/pixels_page.py` | Pillow, les compilateurs natifs | 21 s |
| `python3 tests/tone_page.py` | `build/ide/v32sound.js` | 34 s |
| `python3 tests/wave_page.py` | numpy, les sons, v32csharp | 49 s |
| `python3 tests/ide_page.py build/web` | | 48 s |
| `python3 tests/local_page.py build/native/v32emu ../v32sim/bios/StubBios.v32` | Xvfb, ImageMagick, xwininfo, python-xlib | 60 s |
| `python3 tests/tiles_page.py build/web` | Pillow | 15 s |
| `python3 tests/pack_page.py build/web` | | 30 s |
| `python3 tests/panes_page.py build/web` | Pillow | 20 s |
| `python3 tests/reader_page.py build/web ../v32ref` | un arbre de v32ref | |
| `python3 tests/site_page.py FOLDER` | `FOLDER/v32ref` issu de `make site SITE=FOLDER/v32ref` dans v32ref, et une compilation web dans `FOLDER/v32emu` | |
| `python3 tests/page.py build/web ROMS ../v32io BENCH` | des cartouches faites comme le décrivent les premières lignes du script | 94 s |
| `python3 tests/cards_page.py build/web` | | 16 s |
| `python3 tests/ide_firefox.py build/web FIREFOX GECKODRIVER` | selenium, un Firefox | non exécuté pour ce chapitre |

### Traductions et liens

`make langcheck` prend moins d’une seconde et ne demande aucune compilation ([chapitre 18](18-translating.fr.md)).

## Publier une version

1. Fixez la version : `make version VERSION=YYYYMMDD-dev`. La commande réécrit `host/version.h` ; `make version` seul l’affiche.
2. Ajoutez une section en tête de `CHANGES.md`. Si la version d’un autre outil est désormais requise, dites-le à cet endroit.
3. `make langcheck`, puis les tests ci-dessus.
4. Compilez à partir de rien et installez les fichiers web : `make clean && build`.
5. Fabriquez l’archive des sources : `make archive`.

> [!WARNING]
> `make archive` exécute d’abord `make clean`. Il supprime `build/` et `tests/build/` après avoir mis à côté de l’archive les paquets de cette version qui sont dans `build/dist`, et les pages web dans un zip. Il supprime aussi les archives plus anciennes, `../v32emu-project-` avec huit chiffres ; donnez un autre nom à celle que vous voulez garder.

L’archive est `../v32emu-project-YYYYMMDD.zip`, nommée d’après la partie date de la version. Elle contient les sources, avec l’`ide/editor.js` versionné et ce tutoriel, et laisse de côté `v32sim/`, les zips, les correctifs et les fichiers qui se terminent par `~`. Deux choses à savoir : les noms qui commencent par un point ne sont pas empaquetés, sauf `.gitignore` (donc pas un `.gitmodules`).

Pour un serveur, ne copiez de `build/web/` que `embed.js`, `ide.js`, `media.js`, `index.html` et `ide.html`, plus `tools/v32page.py`. Le reste de ce répertoire, ce sont des fichiers objets, des bibliothèques et le programme Node. `v32emu.html` et `v32ide.html` sont destinés à être distribués. Le [chapitre 8](08-deploying.fr.md#ce-qui-va-sur-le-serveur) donne la disposition : un répertoire nommé d’après la version et un lien symbolique vers lui. L’IDE montre sa version sous les fichiers, et un écran d’accueil dans son coin ; pour les autres pages, ce nom est la façon de savoir ce qu’exécute un serveur. Revenir en arrière, c’est déplacer le lien.

### Une publication sur GitHub

Le workflow [`release-builds.yml`](../.github/workflows/release-builds.yml) fait les paquets. Avant de le lancer :

1. La version dans `host/version.h` (`make version VERSION=...`).
2. Une section `## VERSION` dans `CHANGES.md`, et `.github/release-notes.md`, qui devient le texte de la publication.
3. Les autres projets poussés sur la branche à partir de laquelle vous allez compiler.

Puis, dans les Actions du dépôt, lancez-le avec ces entrées :

| Entrée | Par défaut | |
|---|---|---|
| `build_type` | `test` | `test` compile, teste et garde les zips deux jours, nommés `...-test`. `release` fait en plus la publication. Lancez d’abord `test` |
| `tools_branch` | `main` | la branche de v32sim, des compilateurs et de v32ref ; là où un dépôt n’en a pas de ce nom, sa branche habituelle |
| `publish_release` | désactivée | désactivée, elle laisse un brouillon à relire ; activée, elle publie aussitôt |
| `with_macos` | activée | désactivée, elle omet les paquets macOS : pour les jours où GitHub n’a pas de Mac libre |

Une publication reçoit l’étiquette `v` suivie de la version, sur le commit qui a été compilé, et c’est une pré-publication si la version finit par `-dev`. Relancée pour la même version, elle remplace les zips.

Ce qui arrête une publication :

- pas de version utilisable, pas de section pour elle dans `CHANGES.md`, pas de `release-notes.md`, ou un `make langcheck` qui échoue (lors d’une exécution de test, les trois derniers sont des avertissements)
- un test qui échoue, des pages web ou d’un système obligatoire
- un paquet manquant : web, Windows x86_64, Linux x86_64 et arm64 sont obligatoires

Windows sur ARM, le Raspberry Pi 32 bits, OpenBSD (x86_64, arm64) et Haiku sont facultatifs : s’ils échouent, la publication se fait sans eux.

macOS est facultatif aussi. GitHub a parfois trop peu de Mac : une tâche attend alors, et est annulée sans avoir commencé. La publication se fait sans ces paquets, et l’exécution le dit. Faites-les sur un Mac, depuis le même commit, avec le zip web du brouillon à côté :

```sh
make release-build WEBFILES=v32emu-VERSION-web.zip                      # pour ce type de Mac
make release-build WEBFILES=v32emu-VERSION-web.zip MAC_ARCH=x86_64      # sur Apple silicon : pour Intel
make release-upload                                                     # les deux, et leurs sommes
```

Pour la même raison, le test quotidien sur macOS a son propre workflow, `ci-macos.yml` : sa file d’attente n’annule pas `ci.yml`.

**`make release-build`** fait le paquet du système où vous êtes, du début à la fin, avec le script que lance aussi le workflow. C’est le moyen d’essayer un changement des paquets avant que GitHub le fasse :

```console
$ make release-build SDL3=$HOME/sdl3 V32REF=../v32ref
== v32emu-VERSION-linux-x86_64
...
smoke test: all the same, 7 files, and the debugger answers
start: it runs, and made its memory card
== the package
...
wrote build/dist/v32emu-VERSION-linux-x86_64.zip
build/dist/v32emu-VERSION-linux-x86_64.zip is ready. Into the release on GitHub: make release-upload
```

Il compile dans `build/release` et ne touche pas à ce que `make` a construit. Les tests passent deux fois : sur les nouveaux programmes, et sur ceux qui ressortent du zip. `SDL3=` lui épargne de faire sa propre SDL3, qu’il garde sinon dans `~/.cache/v32emu`. `make release-upload` demande à `gh` la publication `vVERSION`, qui doit exister ; auparavant, `gh auth login`. `WITHOUT_IDE=1` fait un paquet sans l’IDE, pour une machine sans Emscripten.

**Pour d’autres systèmes**, `make release-build TARGET=windows-x86_64` (ou `linux-x86_64`, `linux-arm64`, `windows-arm64`, `all`) compile leurs paquets sur cet ordinateur avec Zig : [chapitre 2](02-building.fr.md#autres-systèmes-avec-zig). Ils ne sont essayés que dans la mesure où cet ordinateur peut les exécuter ; pour une publication, préférez donc les paquets du workflow, chacun testé sur son propre système.

Les deux étapes peuvent se faire une à une, sans ces tests :

```sh
make && make dist
make web ide V32REF=../v32ref && make dist-web
```

`make` et `make web ide` prennent leurs variables habituelles (`SDL3=`, `SDL3_WEB=`) ; les zips sont dans `build/dist/` ([docs/BUILD.fr.md](../docs/BUILD.fr.md#paquets)).

## Mesurer la taille et la vitesse

Les tailles, brutes et telles qu’un serveur les enverrait :

```sh
cd build/web
for f in embed.js ide.js media.js v32emu.html v32ide.html; do
  echo "$f $(stat -c %s $f) $(gzip -9c $f | wc -c) $(brotli -c $f | wc -c)"
done
```

| Fichier | Octets | gzip -9 | brotli |
|---|---|---|---|
| `embed.js` | 2 750 211 | 1 150 514 | 1 002 686 |
| `ide.js` | 4 238 580 | 2 399 108 | 2 165 221 |
| `media.js` | 1 412 950 | 1 034 152 | 1 021 478 |
| `v32emu.html` | 2 750 701 | 1 150 734 | 1 002 788 |
| `v32ide.html`, sans `media.js` | 6 993 179 | 3 549 843 | 3 154 837 |

`ide.js` se compresse mal pour un script, parce qu’il est fait en majeure partie des outils, déjà compressés et écrits sous forme de texte. Comparez le tableau avec celui de la version précédente : un bond signifie en général qu’une bibliothèque a été liée en entier, ou qu’une option de débogage est restée active. `ls -l build/ide/*.wasm` montre quel outil a grossi.

La vitesse se mesure sans fenêtre. `v32emu-headless` s’exécute aussi vite qu’il le peut :

```sh
time ./build/native/v32emu-headless -B StandardBios.v32 --max-frames=2000 --fixed-clock --seed=1 game.v32
time node build/web/v32emu-headless.js -B StandardBios.v32 --max-frames=2000 --fixed-clock --seed=1 game.v32
```

Pour un jeu, 2000 trames (33 s de temps de la console) ont pris de 3,3 à 4,2 s en natif, avec 28 Mo de mémoire, et de 6,3 à 7,8 s dans Node, avec environ 100 Mo. Répétez une mesure plusieurs fois ; sur une machine chargée, la dispersion est aussi grande que ce que vous cherchez. `--frame-stats=frames.csv` écrit la charge de chaque trame, d’où l’on tire la pire :

```sh
awk -F, 'NR>1 && $3>max {max=$3; line=$0} END {print line}' frames.csv
```

```text
251,250000,100.00,0,0.00,b,0
```

Les colonnes sont `frame,cycles,cpu_pct,gpu_pixels,gpu_pct,end,draws`. Dans une page, la ligne d’état montre les trames par seconde et les millisecondes par trame, et la page Charge du **Panneau de débogage** donne les moyennes et les pointes. Une trame dispose de 16,7 ms.

## Dépannage

Avant toute autre chose : `which emcc; emcc --version` pour une compilation, et la console du navigateur (F12) pour une page.

### La compilation

Les messages de la compilation native sont dans le [tableau du chapitre 2](02-building.fr.md#dépannage).

| Symptôme | Cause | Que faire |
|---|---|---|
| `invalid preprocessing directive` à `#embed`, ou d’autres erreurs venant des en-têtes mêmes d’Emscripten | un vieil `emcc`, souvent celui de la distribution dans `/usr/bin` | chargez l’environnement emsdk ; [chapitre 6](06-emscripten.fr.md) |
| `'SDL3/SDL.h' file not found` à la compilation dans `build/web/` | `SDL3_WEB` non défini ou faux | compilez-la avec `tools/sdl3-web.sh` et passez le préfixe |
| `make ide: no v32cc at V32CC=...` (et de même pour les autres outils) | pas d’arborescence à cet endroit | passez le bon répertoire |
| `make ide: no v32opt at V32OPT=...` | pas de v32opt à cet endroit | passez le répertoire, ou `V32OPT=` pour compiler l’IDE sans l’optimiseur |
| `make ide: no v32as, built, at V32AS=...` | v32as n’a pas été compilé en natif | `make -C ../v32as` |
| `No rule to make target '.../bin/lib/libc.v32a', needed by 'build/ide/sdk.made'` | v32cc non compilé, ou `V32CC` faux | `make -C ../v32cc` |
| `No rule to make target '../v32lua/src/v32synth.c'` | pas de v32lua à cet endroit | passez `V32LUA=DIR` |
| une nouvelle version d’un outil ne change rien | ses fichiers sont plus anciens que votre compilation | `rm -rf build/ide` |
| un nouvel `EMCC` ou une nouvelle SDL ne change rien, ou des erreurs d’édition de liens étranges | make ne l’a pas remarqué | `make clean` |
| des formats rares de sons et d’images sont refusés | compilé sans `FFMPEG_WEB`, ou `media.js` non copié | compilez avec, et placez `media.js` à côté d’`ide.js` |

### La mise en service

| Symptôme | Cause | Que faire |
|---|---|---|
| un espace vide là où devrait être l’émulateur ; la console montre 404 pour `embed.js` | mauvais chemin dans `<script src>` | corrigez-le ; [chapitre 8](08-deploying.fr.md) |
| « Impossible de charger game.v32. » | 404 ou 403 : nom, casse, ou droits d’un répertoire sur le chemin | le journal d’erreurs du serveur ; [les permissions](08-deploying.fr.md#les-permissions) |
| « Une page ouverte depuis le disque ne peut pas lire les fichiers voisins » | une page `file://` avec `data-cart` | servez-la, ou fabriquez-la avec `v32page.py` (`--js`, ou tout en un seul fichier) |
| « embed.js ne s’est pas chargé ; sa place est à côté de ide.js. » | seul `ide.js` a été copié | copiez les deux dans un même répertoire |
| « media.js n’est pas à côté de ide.js » | le fichier facultatif manque | copiez-le, ou convertissez en WAV et PNG |
| l’ancienne version s’exécute encore après une mise à jour | mise en cache | [chapitre 8, la mise en cache](08-deploying.fr.md#la-mise-en-cache) |
| page sans mise en forme, ou l’IDE ne compile jamais | une Content-Security-Policy trop stricte | [le tableau de la CSP](08-deploying.fr.md#content-security-policy) nomme le symptôme de chaque jeton |
| pas d’**Ouvrir dossier**, pas d’**Enregistrer** | `http` en clair vers une autre machine | employez HTTPS |
| projets et cartes disparus après un déplacement des pages | le stockage appartient à l’origine et, pour les cartes, au dossier | exportez avant de déplacer ; `data-storage` garde un même nom |
| `/~ann/` et `/%7Eann/` montrent des cartes différentes | deux chaînes différentes | faites les liens avec une seule graphie |

### L’utilisation

| Symptôme | Cause | Que faire |
|---|---|---|
| pas de son ; « Cliquez pour le son » | les navigateurs gardent une page muette jusqu’à un clic ou une touche | cliquez, ou donnez `data-play` à la page |
| « ... n’est pas une ROM Vircon32. » | un mauvais fichier, ou un téléchargement tronqué | comparez les tailles et les sommes de contrôle |
| « ceci n’est pas le son, mais une note de Git LFS » | le dépôt a été cloné sans les gros fichiers | `git lfs pull` |
| « Pas assez de mémoire pour cette cartouche. » | le navigateur a refusé d’agrandir la mémoire de l’émulateur | fermez d’autres onglets ; essayez un navigateur de bureau |
| « L’émulateur s’est arrêté : ... Rechargez la page pour continuer. » | un plantage dans l’émulateur | rechargez ; gardez la cartouche et le message de la console pour un rapport |
| « Ce navigateur ne laisse pas la page stocker des fichiers » | fenêtre privée, ou données du site bloquées | une fenêtre normale |
| Échap ouvre le menu là où vous vouliez quitter | c’est la touche du menu | **Quitter** dans ce menu, ou fermez la fenêtre |
| F2 ou Échap ne font rien | un v32kbd est branché : les touches vont au programme | Ctrl+Alt avec les touches de gauche |
| une démo de clavier ignore la saisie | un v32io antérieur à 20261223 regarde la manette 4 | `--v32kbd=3`, ou mettez v32io à jour |
| Ctrl+W ferme l’onglet | le navigateur se réserve certaines touches | plein écran, ou le programme de bureau |
| « Pas de BIOS : utilisez -B, ou déposez StandardBios.v32 sur la fenêtre » | aucun donné ni trouvé dans [les endroits consultés](03-using-the-desktop-program.fr.md#le-bios) | `-B` ou `$V32BIOS` |
| « Ce fichier n'est pas une carte mémoire : jeu sans carte » | le fichier de la carte a une autre taille ou un autre début ; il a été laissé tel quel | nommez-en un autre, ou déplacez-le |
| les sauvegardes ont disparu après le chargement d’un état | un état contient la carte, et le chargement la réécrit | copiez le fichier de la carte avant d’expérimenter |
| `make install` dit « run make first » | rien n’est encore compilé ; l’installation ne compile rien | `make`, puis installez |
| « video: No available video device » | pas d’écran | `v32emu-headless` |
| « Impossible de créer une carte mémoire : la progression sera perdue » | le répertoire de la carte n’est pas accessible en écriture | vérifiez-le, ou nommez-en un autre avec `-M` |
| IDE : « cet IDE a été fait sans ... », ou « cette page ne compile que ... » | `LANGS` à la compilation, ou `data-languages` sur la page | [chapitre 21](21-configuring-the-ide.fr.md) |
| IDE : « rien à compiler » | aucun source d’un type connu | vérifiez les extensions |
| IDE : « ... ne figure pas dans le projet, ni aucun fichier dont on pourrait le tirer » | la définition de ROM nomme un fichier converti, et aucun source n’est trouvé pour lui | ajoutez l’image ou le son, ou la ligne de conversion dans `Make.sh` |
| IDE : « (ici, le programme est un fichier .c... » | `main.c` en fait un projet C | renommez-le, ou faites un `#include` de ce qu’il faut |
| IDE : « pas de point d’arrêt en FILE:LINE » | pas de code à cet endroit, ou deux fichiers de même nom dans des dossiers différents | [chapitre 15](15-the-debugger.fr.md) |

Des comportements corrigés dans 20261224-dev, et qui signalent donc une ancienne copie : `-M` avec un nouveau fichier laissait la fenêtre noire ; `v32emu-headless --exit-status` donnait 0 après une erreur matérielle ; un onglet pouvait supprimer les cartes qu’un autre onglet avait enregistrées ; l’IDE pouvait écrire du code généré dans un autre langage que celui qu’il compilait.

### Les essais

| Symptôme | Cause | Que faire |
|---|---|---|
| `trace.sh: no .../bin/v32sim` | v32sim non compilé | `make -C ../v32sim` |
| `no baseline in DIR` | `BASELINE` n’est pas un répertoire de `baseline.sh` | enregistrez-en une |
| tous les éléments de `compare.sh` diffèrent après un déplacement | les chemins enregistrés des cartouches ou du BIOS sont périmés | définissez `CARTS` et `BIOS` |
| un test d’éditeur ne trouve pas un compilateur ou un fichier `.tone` | `V32_TOOLS_SRC` non défini | [définissez-le](#dans-chromium-et-firefox) |
| `make langcheck` énumère des fichiers manquants | une page sans ses traductions | [chapitre 18](18-translating.fr.md) |

## Essayez

1. Compilez, puis faites `touch web/page.css` et relancez `build`. Seuls `embed.js`, les pages qui en sont faites et `ide.js` sont réécrits ; rien n’est compilé.
2. `cp -a build/ide /tmp/ide.old`, enregistrez `same.js` et comparez `/tmp/ide.old` avec `build/ide` sur deux de vos projets. Chaque ligne dit `same` (ou `neither`). C’est parce que deux compilations des mêmes sources donnent les mêmes octets que la comparaison est utilisable après une vraie mise à jour.
3. Copiez l’arborescence d’un outil en conservant les dates (`cp -a ../v32cc /tmp/v32cc-copy`) et demandez ce qui serait compilé : `build -n V32CC=/tmp/v32cc-copy | grep -c 'o build/ide/v32cc.js'` affiche 0. Après `touch /tmp/v32cc-copy/src/link.c`, il affiche 1.
4. Dressez le tableau des tailles pour votre compilation et comparez-le avec celui ci-dessus.
5. Exécutez l’un de vos jeux avec `--frame-stats` et trouvez sa trame la plus chargée.
6. `make headless V32SIM=../v32sim` puis `bash tests/cpu.sh ../v32sim ORACLE -- ./build/native/v32emu-headless`. La dernière ligne dit `28 of 28 cases agree`.

Précédent : [Traduire les pages et le programme](18-translating.fr.md) · [Sommaire](README.fr.md) · Suivant : [Les cartes de tuiles et Tiled](20-tile-maps.fr.md)
