[English](02-building.md) | [Español](02-building.es.md) | **Français**

# 2. Compiler le programme de bureau

Ce chapitre récupère les sources, fournit les deux choses que la compilation demande de l’extérieur (un arbre de v32sim et SDL3), et passe en revue
ce que fait le Makefile, cible par cible et étape par étape, installation comprise. La compilation pour le web est au
[chapitre 7](07-building-for-the-web.fr.md). Chaque composant et chaque bibliothèque, avec sa version et sa licence, est listé dans
[docs/BUILD.fr.md](../docs/BUILD.fr.md).

Les commandes et les sorties montrées ont été exécutées sous Linux x86-64 avec gcc 13 et GNU make 4.3, avec SDL 3.4.22 compilée en bibliothèque
statique. Pour ce chapitre, macOS, Windows et les BSD n’ont pas été essayés ; l’utilisateur du projet a compilé le programme à fenêtre sous macOS. Le programme pour Windows a été compilé de façon croisée et exécuté sous Wine, pas sous Windows lui-même.

## Sommaire

- [Ce qu’il vous faut](#ce-quil-vous-faut)
- [Les sources](#les-sources)
  - [v32sim à côté de v32emu](#v32sim-à-côté-de-v32emu)
  - [v32sim en sous-module](#v32sim-en-sous-module)
  - [Ce qui est pris dans v32sim](#ce-qui-est-pris-dans-v32sim)
  - [tools/fetch.sh](#toolsfetchsh)
- [La première vérification : make test](#la-première-vérification-make-test)
- [SDL3](#sdl3)
  - [Une SDL3 que possède le système](#une-sdl3-que-possède-le-système)
  - [Compiler SDL3 depuis les sources](#compiler-sdl3-depuis-les-sources)
- [Les cibles de make](#les-cibles-de-make)
- [Ce que fait le Makefile](#ce-que-fait-le-makefile)
  - [Les trois bibliothèques](#les-trois-bibliothèques)
  - [Les objets de l’hôte et l’édition de liens](#les-objets-de-lhôte-et-lédition-de-liens)
  - [Options de compilation et déterminisme](#options-de-compilation-et-déterminisme)
  - [Ce qui est recompilé](#ce-qui-est-recompilé)
- [Avec CMake](#avec-cmake)
- [Installer](#installer)
  - [Ce qui va où](#ce-qui-va-où)
  - [Un paquet](#un-paquet)
  - [Désinstaller](#désinstaller)
- [Version, archive, clean, langcheck](#version-archive-clean-langcheck)
- [Windows](#windows)
- [Autres systèmes, avec Zig](#autres-systèmes-avec-zig)
- [macOS et BSD](#macos-et-bsd)
- [Dépannage](#dépannage)
- [À vous d’essayer](#à-vous-dessayer)

## Ce qu’il vous faut

| | pour | obligatoire |
|---|---|---|
| un compilateur C (gcc ou clang) et GNU make | tout | oui |
| un arbre de sources de v32sim, 20261224 ou ultérieur | la console, les périphériques, le débogueur, les sauvegardes d’état | oui |
| SDL3 (fichiers d’en-tête et bibliothèque), pkg-config | le programme à fenêtre | pas pour `make headless` |
| flex et bison | régénérer les analyseurs de v32sim | non : v32sim fournit des copies générées dans `gen/` |
| un fichier de BIOS | exécuter des cartouches | le `bios/StubBios.v32` de v32sim suffit |

GNU readline, dont v32sim a lui-même besoin, n’est **pas** nécessaire : les bibliothèques faites pour v32emu sont compilées sans.

## Les sources

La compilation cherche v32sim dans cet ordre, et vous pouvez passer outre les deux :

```makefile
V32SIM  ?= $(if $(wildcard v32sim/core),v32sim,../v32sim)
```

C’est-à-dire : `v32sim/` dans v32emu s’il a un répertoire `core/`, sinon `../v32sim` à côté. `make V32SIM=DIR` désigne n’importe quel autre
endroit.

### v32sim à côté de v32emu

La disposition utilisée dans le reste de cette série :

```text
projects/
  v32emu/          <- vous lancez make ici
  v32sim/
  v32cc/  v32as/  ...    (seulement pour l'IDE et pour fabriquer des cartouches)
```

```sh
cd projects
git clone https://github.com/wedge1020/v32sim
cd v32emu && make
```

### v32sim en sous-module

Si vous voulez que votre copie de v32emu note avec quelle v32sim elle a été compilée et testée, ajoutez-la en sous-module, une fois :

```sh
cd v32emu
git submodule add https://github.com/wedge1020/v32sim
git commit -m "v32sim as a submodule"
```

Quiconque clone ensuite votre dépôt utilise `git clone --recurse-submodules`, ou, après un clone simple,
`git submodule update --init`. Le sous-module fixe un commit : `git -C v32sim pull` suivi de `git add v32sim` déplace ce repère.
Un sous-module qui n’a pas été récupéré est un répertoire vide, le test `wildcard` ci-dessus échoue donc et la compilation se rabat sur
`../v32sim`.

### Ce qui est pris dans v32sim

| chemin dans v32sim | sert à |
|---|---|
| `Makefile` (sa cible `core`) | compile les bibliothèques |
| `core/`, y compris `core/math/` | la console |
| `devices/` | v32kbd, v32mouse, stockage, série |
| `src/`, et `gen/` ou flex et bison | le débogueur, l’enregistreur, les entrées scriptées, les captures d’écran, l’écriture des WAV |
| `inc/` | les fichiers d’en-tête |
| `bios/StubBios.v32` | intégré aux pages web ; utile partout |
| `tools/oracle/`, `tests/` | seulement pour `make test` |

### tools/fetch.sh

Pour tout avoir d’un coup, clonez v32emu et laissez son script cloner le reste à côté :

```sh
git clone https://github.com/wedge1020/v32emu
cd v32emu && sh tools/fetch.sh
```

Il clone v32sim, v32cc, v32as, v32lua, v32csharp, v32cxx, V32BASIC, v32opt et v32ref dans le dossier du dessus, laisse ce qui est déjà là, et affiche à quel commit est chacun. `sh tools/fetch.sh v32sim` ne prend que ce qu’il faut au programme de bureau ; `-b BRANCH` prend cette branche là où un dépôt l’a, et `-d FOLDER` met les clones ailleurs.

## La première vérification : make test

```sh
make test
```

Il compile `v32emu-headless` et lance `tests/smoke.sh`, qui n’a besoin ni de SDL ni d’aucun autre projet que v32sim : une petite cartouche qui est dans le dépôt tourne 400 trames, et ses images, son, RAM, carte mémoire et charge doivent être ce que dit `tests/smoke/smoke.sums`, la même chose sur tous les systèmes. Il finit par :

```text
smoke test: all the same, 7 files, and the debugger answers
```

Lancez-le après la première compilation sur un nouvel ordinateur. Les tests plus longs sont au [chapitre 4](04-headless-and-tests.fr.md).

## SDL3

Le Makefile demande à pkg-config les options du compilateur et de l’éditeur de liens :

```makefile
ifneq ($(SDL3),)
PCPATH   = PKG_CONFIG_PATH=$(SDL3)/lib/pkgconfig:$(SDL3)/lib64/pkgconfig:$(PKG_CONFIG_PATH)
PCSTATIC = --static
endif
SDLC    = $(shell $(PCPATH) pkg-config --cflags sdl3)
SDLL    = $(shell $(PCPATH) pkg-config $(PCSTATIC) --libs sdl3)
```

Il y a donc deux cas. Sans `SDL3=`, pkg-config trouve la SDL3 du système comme n’importe quelle bibliothèque. Avec `SDL3=PREFIX`, le
répertoire qui a servi de préfixe d’installation à SDL, son fichier `.pc` est cherché en premier et les bibliothèques sont demandées avec `--static`,
qui ajoute ce dont dépend une `libSDL3.a` statique.

Le code n’utilise que les interfaces de SDL 3 ; SDL2 ne convient pas. Une chose demande SDL 3.4 : la mise à l’échelle nette du pixel art
(`SDL_SCALEMODE_PIXELART`) ; avec une SDL 3 plus ancienne, le programme emploie là une mise à l’échelle au plus proche voisin.

### Une SDL3 que possède le système

Les distributions récentes la fournissent en paquet (sur Debian et ses dérivées, le paquet de développement est `libsdl3-dev`, sur Fedora
`SDL3-devel`, avec Homebrew `sdl3`). Les plus anciennes, dont Ubuntu 24.04, ne le font pas. Vérifiez avec :

```sh
pkg-config --modversion sdl3
```

Un numéro de version signifie que `make` seul fonctionnera. Les noms de paquets ci-dessus n’ont pas été essayés pour ce chapitre.

### Compiler SDL3 depuis les sources

Récupérez une version publiée sur <https://github.com/libsdl-org/SDL/releases>. Le fichier `docs/README-linux.md` de SDL liste les paquets de développement
à installer d’abord (les fichiers d’en-tête de X11, Wayland, ALSA, PulseAudio, PipeWire, udev, etc.). Cela compte plus que d’habitude : l’étape
de configuration de SDL laisse de côté tout système vidéo ou audio dont elle ne trouve pas les en-têtes, et la compilation réussit quand même.

```sh
cmake -S SDL3-3.4.22 -B build-sdl -DCMAKE_BUILD_TYPE=Release \
      -DSDL_SHARED=OFF -DSDL_STATIC=ON -DCMAKE_INSTALL_PREFIX=$HOME/sdl3
cmake --build build-sdl --parallel
cmake --install build-sdl

cd v32emu
make SDL3=$HOME/sdl3
```

Ces commandes SDL n’ont pas été relancées pour ce chapitre ; le programme a été lié à une SDL 3.4.22 statique compilée auparavant.

Une compilation statique est ici la plus commode. SDL charge les bibliothèques X11, Wayland et audio à l’exécution avec `dlopen`, le
`v32emu` obtenu n’est donc lié à la compilation à guère plus que libc et libm, et vous pouvez le copier sur d’autres machines de
la même distribution sans y installer SDL. Si vous compilez SDL en bibliothèque partagée, le Makefile n’ajoute aucun
chemin de recherche à l’exécution : définissez `LD_LIBRARY_PATH`, ou installez SDL là où l’éditeur de liens dynamique regarde et lancez `ldconfig`.

## Les cibles de make

| cible | compile | demande |
|---|---|---|
| `make` (`all`) | `build/native/v32emu` et `v32emu-headless` | SDL3 |
| `make headless` | `build/native/v32emu-headless` seulement | pas de SDL |
| `make web` | `build/web/` : `index.html`, `embed.js`, `v32emu.html`, `v32emu-headless.js` | Emscripten, `SDL3_WEB=` |
| `make web-headless` | `build/web/v32emu-headless.js` et `.wasm`, pour Node | Emscripten |
| `make ide` | `build/web/ide.js` et les pages qui l’entourent | Emscripten, les projets des outils |
| `make test` | le test court ; avec `ORACLE=` et plus, tous ([chapitre 4](04-headless-and-tests.fr.md)) | v32sim |
| `make dist`, `make dist-web` | des zips comme ceux des publications ([docs/BUILD.fr.md](../docs/BUILD.fr.md#paquets)) | un `make` terminé, ou `make web ide` ; zip |
| `make dist-all` | tous les paquets que cet ordinateur peut faire ([docs/BUILD.fr.md](../docs/BUILD.fr.md#tous-les-paquets-dun-coup)) | Emscripten, Zig |
| `make version` | affiche ou fixe la version | |
| `make install`, `make sysinstall` | copie ce qui a été compilé ([plus bas](#installer)) | un `make` terminé |
| `make uninstall`, `make sysuninstall` | retire ces copies | |
| `make langcheck` | vérifie les traductions et les liens | python3 |
| `make archive` | un zip des sources | zip |
| `make clean` | supprime `build/` et `tests/build/` | |

Variables que vous pouvez définir sur la ligne de commande :

| variable | par défaut | signification |
|---|---|---|
| `V32SIM` | `v32sim`, sinon `../v32sim` | l’arbre de v32sim |
| `SDL3` | vide (pkg-config) | préfixe d’une SDL3 native |
| `OPT` | `-O2` | options d’optimisation, transmises aussi à la compilation de v32sim |
| `CC` | `cc` | le compilateur natif ; un compilateur MinGW-w64 produit les programmes pour Windows |
| `WINDRES` | le `windres` du compilateur | les ressources Windows |
| `PREFIX` | `/usr/local` | où `sysinstall` place les choses ; aussi compilé dans `v32emu` |
| `DESTDIR` | vide | un répertoire placé devant les emplacements de `sysinstall` |
| `VROOT`, `USRLIB` | `PREFIX/Vircon32/v32tools`, `~/.local/lib/v32emu` | où vont les données (voir plus bas) |
| `SDL3_WEB`, `EMCC`, `EMAR`, `NODE` | vide, `emcc`, à côté d’`emcc`, `node` | compilation pour le web |

## Avec CMake

Le Makefile est la compilation que décrit ce tutoriel. Pour un environnement ou un empaqueteur qui attend CMake, il y a aussi un `CMakeLists.txt`, pour les deux programmes. Il lui faut la même chose : v32sim à côté de ce dossier et SDL3, qu’il cherche dans le système ; `-DCMAKE_PREFIX_PATH` en nomme une faite par [`tools/sdl3-native.sh`](#compiler-sdl3-depuis-les-sources).

```console
$ cmake -S . -B build/cmake -DCMAKE_PREFIX_PATH=$HOME/sdl3
...
-- v32sim: /home/you/v32sim
-- SDL3: 3.4.22
-- Build type: Release
-- Install prefix: /usr/local
--  * programs -> bin: v32emu-headless;v32emu
--  * data     -> Vircon32/v32tools/v32emu
$ cmake --build build/cmake -j4
...
[100%] Built target v32emu
$ ctest --test-dir build/cmake
1/2 Test #1: smoke ............................   Passed    0.15 sec
2/2 Test #2: start ............................   Passed    4.10 sec
$ build/cmake/v32emu CARTRIDGE.v32
$ cmake --install build/cmake --prefix ~/.local
```

Sans SDL3, il le dit et ne compile que `v32emu-headless`. Un dossier de compilation garde ses réglages : effacez `build/cmake` pour recommencer. Les pages web et le paquet publié restent l’affaire du Makefile, et les cibles du même nom l’appellent : `cmake --build build/cmake --target ide`. Les autres options sont dans [docs/BUILD.fr.md](../docs/BUILD.fr.md#cmake).

## Installer

```sh
make                       # première compilation, sous votre propre compte
sudo make sysinstall       # pour tous les utilisateurs de l'ordinateur
make install               # ou : pour vous seul
```

`install` et `sysinstall` ne font que copier. Elles ne dépendent d’aucun fichier objet, elles ne compilent donc rien, et
`sudo make sysinstall` ne laisse dans votre arbre aucun fichier appartenant à root. Sans compilation terminée, elles s’arrêtent sur
`run make first (with the same options)` ; sans v32sim, d’où elles prennent `bios/StubBios.v32`, sur `no v32sim at V32SIM=...`.

### Ce qui va où

| | `make install` | `make sysinstall` |
|---|---|---|
| `v32emu`, `v32emu-headless` | `~/bin/bin.ARCH/` si ce répertoire existe (`ARCH` est `uname -m`), sinon `~/bin/` | `PREFIX/bin/` |
| les données | `~/.local/lib/v32emu/` | `PREFIX/Vircon32/v32tools/v32emu/` |

Les données sont `StubBios.v32`, les README et `CHANGES.md`, `docs/`, `tutorial/`, `tools/v32page.py`, et `web/` avec les pages de
`make web` et `make ide`, si elles ont été produites. Vérifiez que `~/bin` est dans votre `PATH`.

`PREFIX` doit être le même à la compilation, parce que `v32emu` porte le chemin `PREFIX/Vircon32` compilé en dur :

```sh
make clean && make PREFIX=/opt/v32
sudo make sysinstall PREFIX=/opt/v32
```

(Changer `PREFIX` seul ne rend rien périmé.) Le programme installé cherche un StubBios dans `PREFIX/Vircon32/v32tools/v32emu/`, au
même endroit relativement à lui-même, et dans `~/.local/lib/v32emu/` ([chapitre 3](03-using-the-desktop-program.fr.md#le-bios)). Un
autre `VROOT` doit être donné à `make` aussi bien qu’à `sysinstall` : il est compilé dedans. Avec un autre `USRLIB`, les fichiers y
sont copiés, mais le programme n’y cherche pas.

### Un paquet

`DESTDIR` est placé devant chaque emplacement de `sysinstall`, pour l’auteur d’un paquet qui rassemble les fichiers avant qu’ils ne
partent sur leur machine :

```sh
make sysinstall DESTDIR=/tmp/pkg
```

```text
install -d /tmp/pkg/usr/local/bin && install -m 755 build/native/v32emu build/native/v32emu-headless /tmp/pkg/usr/local/bin/
Installed v32emu and v32emu-headless in /tmp/pkg/usr/local/bin, the data in /tmp/pkg/usr/local/Vircon32/v32tools/v32emu
```

```text
/tmp/pkg/usr/local/bin/v32emu
/tmp/pkg/usr/local/bin/v32emu-headless
/tmp/pkg/usr/local/Vircon32/v32tools/v32emu/
    CHANGES.md  README.md  README.es.md  README.fr.md  StubBios.v32
    docs/  tools/  tutorial/  web/
```

`DESTDIR` n’est compilé dans rien.

### Désinstaller

`make uninstall` et `sudo make sysuninstall` retirent les deux programmes et le répertoire des données, avec les mêmes `PREFIX`,
`DESTDIR`, `VROOT` et `USRLIB` qu’à l’installation. Les répertoires au-dessus d’eux restent. Les cartes mémoire, les sauvegardes
d’état et les réglages de personne (`~/.local/v32emu/`) ne sont touchés.

## Ce que fait le Makefile

Une compilation complète à partir de rien :

```sh
make SDL3=$HOME/sdl3
```

```text
cc --std=gnu18 -O2 -funsigned-char -ffp-contract=off -fwrapv -fno-strict-aliasing -DVIRCON32_ROOT='"/usr/local/Vircon32"' -DV32EMU_DATA='"/usr/local/Vircon32/v32tools/v32emu"' -Wall -Wno-pointer-sign -I../v32sim/inc -I../v32sim/core -I.../include  -c host/main.c -o build/native/main.o
...
cc -o build/native/v32emu build/native/main.o build/native/devices.o build/native/panel.o build/native/console.o build/native/trace.o build/native/lang.o build/native/files.o build/native/menu.o build/native/lib/libv32debug.a build/native/lib/libv32devices.a build/native/lib/libv32core.a -L.../lib -lSDL3 -pthread -lm  -lm
...
```

Il a fallu environ une demi-minute sur deux cœurs. Vous voyez la compilation des fichiers de l’hôte, mais pas celle de v32sim : cette étape s’exécute en silence.

### Les trois bibliothèques

```makefile
$(N)/$(CORE): FORCE
	@$(MAKE) --no-print-directory -s -C $(V32SIM) core CC="$(CC)" OPT="$(OPT)" LIBDIR=$(CURDIR)/$(N)/lib
```

C’est un make récursif dans l’arbre de v32sim, avec sa cible `core`. `LIBDIR` renvoie vers le `build/` de v32emu, les
objets et les archives arrivent donc dans `build/native/lib/` et les compilations native et web ne s’écrasent pas. (La seule chose
qui puisse être écrite à l’intérieur de l’arbre de v32sim est son analyseur lexical et syntaxique généré, sous `obj/`.) `FORCE` est une cible qui n’est
jamais à jour : le sous-make s’exécute à chaque fois et décide lui-même de ce qui a changé.

| archive | à partir de | contenu |
|---|---|---|
| `libv32core.a` | `core/` | la console, et des versions vides de ses crochets (`hooks_none.c`) |
| `libv32devices.a` | `devices/` | v32kbd, v32mouse, v32dev |
| `libv32debug.a` | `src/` sans les parties qui n’ont de sens que dans un programme de terminal (`main.c`, `args.c`, ...) | le débogueur, l’enregistreur, les entrées scriptées, les captures d’écran, l’écriture des WAV |

Un *crochet* (*hook*) est ici une fonction que la console appelle pour signaler un événement (un dessin du GPU, le son d’une trame, un piège). Le
cœur en fournit des versions qui ne font rien ; un programme qui lie la bibliothèque du débogueur avant le cœur obtient les vraies, selon les règles ordinaires
de l’édition de liens statique. C’est pourquoi l’ordre sur la ligne d’édition de liens est débogueur, périphériques, cœur, et pourquoi le cœur n’est pas compilé avec
l’optimisation à l’édition de liens.

### Les objets de l’hôte et l’édition de liens

`host/headless.c`, `devices.c` et `lang.c` sont compilés sans les options de SDL ; `main.c`, `panel.c`, `console.c`, `trace.c`,
`files.c` (dossiers, cartes, réglages) et `menu.c` avec, et avec `-DVIRCON32_ROOT` et `-DV32EMU_DATA`, les emplacements où
`files.c` cherche ce qui est installé. La compilation pour le web laisse de côté les deux derniers. Puis deux éditions de liens :
`v32emu` à partir des objets SDL, des trois bibliothèques et de SDL ; `v32emu-headless` à partir de `headless.o`, `devices.o`,
`lang.o`, des bibliothèques et de `-lm`.

### Options de compilation et déterminisme

La même cartouche avec les mêmes entrées doit donner la même mémoire, les mêmes images et le même son sur tous les ordinateurs. Les tests en dépendent,
et le rejeu V32TRACE d’une session enregistrée aussi. Le C laisse au compilateur plusieurs choses qui le mettraient en défaut :

| option | ce qu’elle empêche |
|---|---|
| `-ffp-contract=off` | la fusion de `a * b + c` en une seule instruction multiplication-addition, qui arrondit une fois au lieu de deux. GCC le fait par défaut en mode GNU C sur les cibles qui ont l’instruction (ARM64 entre autres), un résultat flottant différerait donc de x86-64 sur son dernier bit |
| `-fwrapv` | que l’optimiseur suppose que l’arithmétique entière signée ne déborde jamais. Les entiers de la console bouclent ; avec cette option, le code C qui les imite aussi |
| `-fno-strict-aliasing` | que l’optimiseur suppose qu’un mot vu comme `float` et comme `int` sont des objets sans rapport. La console n’a qu’une sorte de mot, et le code le réinterprète |
| `-funsigned-char` | que `char` soit signé sur x86 et non signé sur ARM |
| `--std=gnu18` | un changement de dialecte du langage avec un compilateur plus récent |
| `-mno-nontrapping-fptoint` (web) | qu’un flottant trop grand pour un entier soit converti en la limite entière la plus proche ; sans elle, le résultat est `0x80000000`, comme sur x86 |

Les fonctions mathématiques sont l’autre source de différences : `sin`, `cos`, `log`, `pow`, `acos` et `atan2` dans des bibliothèques C
différentes divergent sur le dernier bit. Le cœur emporte donc ses propres copies dans `core/math/` (issues d’optimized-routines d’Arm
et de fdlibm), dont les résultats sont ceux de glibc 2.39. L’option `--host-math` des programmes revient au comportement de
l’hôte, pour comparer avec une ConsoleLogic d’origine compilée sur la même machine.

La cible `core` de v32sim applique elle-même ces options aux bibliothèques ; les `CFLAGS_` de v32emu les appliquent aux fichiers de l’hôte. Si vous
ajoutez des options par `OPT`, ne les annulez pas : `OPT="-O3 -ffast-math"` mettrait `-ffast-math` sur chaque ligne et ferait perdre la
garantie.

### Ce qui est recompilé

Chaque objet de l’hôte dépend de tous les fichiers d’en-tête de l’hôte, de ceux des `inc/` et `core/` de v32sim, et du Makefile. Changer **les options ou le
compilateur** sur la ligne de commande ne rend rien périmé. Lancez `make clean` entre, par exemple, une compilation avec gcc et une avec
clang, ou avant de changer `OPT` ou `PREFIX`.

## Version, archive, clean, langcheck

```sh
make version
```

```text
v32emu 20261224-dev
```

`make version VERSION=20261225-dev` réécrit `host/version.h`, une seule ligne : `#define VERSION "..."`. Le programme l’affiche dans son
texte d’utilisation.

`make archive` lance d’abord `make clean`, donc elle **supprime votre compilation**, puis écrit `../v32emu-project-YYYYMMDD.zip` avec la
partie date de la version. Elle laisse de côté `v32sim/`, les autres zip, les correctifs et les fichiers de sauvegarde des éditeurs.

Auparavant, ce que `build/dist` contient de cette version, et les pages web si `make web ide` les a faites, est mis à côté de l’archive : `../v32emu-VERSION-SYSTEME-CPU.zip` et `../v32emu-VERSION-web.zip` ; un paquet plus ancien pour le même système disparaît alors.

`make clean` supprime `build` et `tests/build`, ainsi que les archives des jours précédents : `../v32emu-project-` avec huit chiffres et `.zip`. Une archive qui porte un mot à elle après la date (`v32emu-project-20261226-before-sdl.zip`) reste.

`make langcheck` lance trois scripts : `tools/lang.py check` (chaque texte des pages et du programme a ses versions espagnole et
française), `tools/checki18n.py` (chaque page Markdown a ses traductions, avec les mêmes titres et le même nombre de blocs de code)
et `tools/checklinks.py` (les liens relatifs et les ancres mènent quelque part). Le [chapitre 18](18-translating.fr.md) donne les détails.

## Windows

Les programmes pour Windows se compilent avec MinGW-w64, dans le terminal UCRT64 de [MSYS2](https://www.msys2.org) ou avec un compilateur croisé sur un autre système. Le Makefile demande au compilateur pour quoi il compile (`$(CC) -dumpmachine`) ; pour Windows les noms finissent par `.exe`, `host/windows/` ajoute une icône, des informations de version et un manifeste, et l’édition de liens est statique, aucune DLL ne l’accompagne donc.

Dans le terminal UCRT64 :

```sh
pacman -S mingw-w64-ucrt-x86_64-gcc mingw-w64-ucrt-x86_64-cmake mingw-w64-ucrt-x86_64-ninja mingw-w64-ucrt-x86_64-pkgconf make
sh tools/sdl3-native.sh SDL_SOURCE $HOME/sdl3 -DCMAKE_C_COMPILER=gcc
make CC=gcc SDL3=$HOME/sdl3
make test CC=gcc
```

`tools/sdl3-native.sh` compile SDL3 en bibliothèque statique. Depuis Linux, donnez-lui le fichier de chaîne d’outils de SDL, et nommez le compilateur croisé :

```sh
sh tools/sdl3-native.sh SDL_SOURCE $HOME/sdl3-win -DCMAKE_TOOLCHAIN_FILE=SDL_SOURCE/build-scripts/cmake-toolchain-mingw64-x86_64.cmake
make CC=x86_64-w64-mingw32-gcc SDL3=$HOME/sdl3-win
```

Le programme installé cherche le BIOS de l’émulateur d’origine dans `C:/Program Files/Vircon32`, et aussi dans `../Emulator/Bios/` à partir de son propre dossier. Vos fichiers sont dans `%APPDATA%\v32tools\v32emu\`. `serial:stdio` n’y existe pas. Le programme compilé de façon croisée a donné sous Wine les mêmes images, le même son, la même RAM et les mêmes cartes mémoire que sous Linux ; il n’a pas été exécuté sous Windows lui-même.

## Autres systèmes, avec Zig

Sur un ordinateur, vous pouvez faire les paquets pour d’autres : sur un Mac ceux de Windows et de Linux, par exemple. Un compilateur pour un autre système a besoin aussi des en-têtes et des bibliothèques de ce système. [Zig](https://ziglang.org) apporte en un seul téléchargement un compilateur C (clang) avec les bibliothèques C de Windows et de Linux, que l’on appelle par `zig cc`.

```sh
brew install zig cmake pkg-config zstd                   # on a Mac; or: pip install ziglang, and ZIG="python3 -m ziglang" behind make
make release-build TARGET=windows-x86_64
make release-build TARGET="linux-x86_64 linux-arm64"
make release-build TARGET=all WEBFILES=v32emu-VERSION-web.zip
```

`TARGET` est `windows-x86_64`, `windows-arm64`, `linux-x86_64`, `linux-arm64` (aussi un Raspberry Pi avec un système 64 bits) ou `linux-armv7-rpi` (un Raspberry Pi avec un système 32 bits, à partir du Raspberry Pi 2), plusieurs d’entre eux, ou `all`. Les zips arrivent dans `build/dist/`, avec l’IDE comme dans le paquet de ce système ; `make release-upload` les emporte tous.

```console
$ make release-build TARGET=windows-x86_64
== zig and SDL3 for windows-x86_64
SDL3 with zig 0.17.1, once, into ~/.cache/v32emu/cross/sdl3-3.4.22-windows-x86_64-zig0.17.1 (some minutes; ...)
== v32emu-VERSION-windows-x86_64
...
== the tests
NOT RUN: there is no Wine here
...
build/dist/v32emu-VERSION-windows-x86_64.zip is ready. Into the release on GitHub: make release-upload
```

Ce qui se passe, dans l’ordre :

1. `tools/zig-tools.sh` écrit de petits scripts nommés comme un compilateur croisé ordinaire, `x86_64-windows-gnu-gcc`, `-ar`, `-windres` et ainsi de suite, dont chacun appelle Zig. Le Makefile et CMake n’ont donc rien à savoir de Zig.
2. Pour Linux, `tools/linux-headers.py` télécharge les en-têtes de X11, Wayland, PipeWire, ALSA et des autres depuis les paquets d’Ubuntu 22.04, vérifiés par des sommes connues, et compile `wayland-scanner` s’il n’y en a pas. SDL3 n’a besoin que des en-têtes : les bibliothèques elles-mêmes, elle les charge quand le programme s’exécute. Windows n’a besoin de rien ici.
3. `tools/cross.sh` compile SDL3 avec cela, en bibliothèque statique.
4. `tools/release-build.sh` compile v32emu, regarde ce dont il a besoin à côté de lui, et fait le zip.

Les étapes 1 à 3 prennent quelques minutes la première fois. Ce qu’elles produisent reste dans `~/.cache/v32emu/cross` (`SDL3_KEEP=` pour un autre endroit) et est refait pour une autre version de Zig ou de SDL3. Si quelque chose y est défectueux, supprimez ce dossier.

**Un programme pour un autre système n’est pas essayé, sauf si cet ordinateur peut l’exécuter** : Windows x86_64 avec [Wine](https://www.winehq.org), et Linux de l’autre processeur, sous Linux, avec `qemu-user` et la bibliothèque C de ce processeur (Debian : `qemu-user libc6-arm64-cross`). Alors le test rapide passe, sur le programme et sur celui du zip, et compare images, son et mémoire ; le programme avec sa fenêtre n’est pas lancé. Sinon le script dit à la fin **NOT TRIED OUT** (non essayé). Lancez un tel paquet une fois sur son système avant de le donner à d’autres.

- `GLIBC=2.31`, la valeur par défaut, est la plus ancienne bibliothèque C avec laquelle fonctionnent les programmes Linux : Debian 11 et Ubuntu 20.04 l’ont. Pour `linux-armv7-rpi`, c’est la 2.36, celle de Raspberry Pi OS 12. Les paquets du workflow ont besoin de celle de Debian 12.
- Seulement les cinq cibles ci-dessus. Un programme macOS a besoin des en-têtes d’Apple, il faut donc le faire sur un Mac ; OpenBSD et Haiku sont laissés au workflow.
- Les programmes Windows utilisent la bibliothèque C que Windows 10 et les suivants ont en eux.

Pour compiler pour un autre système sans faire de paquet, pour un coup d’œil rapide :

```sh
sh tools/cross.sh windows-x86_64 ~/.cache/v32emu/cross   # its last two lines: CC=... and SDL3=...
make CC=... SDL3=... AR=...-ar N=build/windows           # AR: as CC, with -ar in place of -gcc
```

Essayé avec Zig 0.17.1 sous Linux : Windows x86_64 sous Wine, Linux x86_64 et Linux arm64 sous QEMU ont donné les mêmes images, le même son et la même mémoire que le programme fait avec gcc. Windows arm64 a été compilé, pas exécuté. **Un Mac comme ordinateur qui compile n’a pas été essayé pour ce chapitre.**

## macOS et BSD

**Rien de cette section n’a été testé pour ce chapitre.**

- **macOS** : installez les outils en ligne de commande de Xcode, puis SDL3 et pkg-config (par exemple avec Homebrew). `make` s’applique tel
  quel : l’utilisateur du projet y a compilé le programme à fenêtre et y a joué.
- **OpenBSD, FreeBSD** : le Makefile utilise des constructions de GNU make, employez donc `gmake`, et passez `CC=clang` si `cc` n’est pas ce que vous
  voulez. v32sim a son propre support des BSD.

## Dépannage

| message ou symptôme | cause et remède |
|---|---|
| `Package 'sdl3', required by 'virtual:world', not found`, puis `fatal error: SDL3/SDL.h: No such file or directory` | pas de SDL3 pour pkg-config. Installez-la, ou passez `SDL3=PREFIX`, ou compilez seulement `make headless` |
| `make[1]: *** ../v32sim: No such file or directory.  Stop.` | pas de v32sim là où le Makefile regarde. Clonez-la, ou passez `V32SIM=DIR` |
| `No rule to make target 'core'` | une v32sim trop ancienne |
| des erreurs à propos de noms qui n’existent pas dans `v32core.h` ou `v32debug.h` | v32sim plus ancienne que ce qu’exige ce v32emu : mettez-la à jour |
| `make SDL3=...` ne trouve toujours pas SDL | le préfixe doit contenir `lib/pkgconfig/sdl3.pc` ou `lib64/pkgconfig/sdl3.pc` |
| `error while loading shared libraries: libSDL3.so.0` | une SDL partagée hors du chemin de l’éditeur de liens ; voir plus haut |
| `video: No available video device` au démarrage | pas d’affichage (une session ssh sans redirection), ou SDL compilée sans les en-têtes X11 et Wayland. Sur un serveur, utilisez le programme sans affichage |
| `no sound: ...` | la même chose pour l’audio ; le programme s’exécute sans son |
| des erreurs d’édition de liens étranges après un changement de compilateur ou d’`OPT` | `make clean` |
| des blocs gris à la place des lettres accentuées | v32emu d’avant 20261226 avec SDL 3.4.0 à 3.4.20 : une erreur dans la police de SDL. Un v32emu plus récent dessine lui-même ces lettres |
| `cross.sh: no Zig here` | `brew install zig`, ou `pip install ziglang` et `make ... ZIG="python3 -m ziglang"` |
| `linux-headers.py: ... does not come` | pas de réseau, ou un serveur en panne : `UBUNTU=https://ADRESSE/ubuntu` en nomme un autre |

**Pour dire de quoi un programme est fait**, dans un rapport d’erreur : `--version`, ou **Options** dans le menu, qui l’a aussi sous Windows, où un programme avec une fenêtre n’a pas de sortie standard. Les deux nomment v32sim, SDL3 (celle qui s’exécute, et celle avec laquelle il a été compilé si c’est une autre) et le compilateur ; Options nomme aussi les pilotes que SDL utilise pour la fenêtre, le dessin et le son.

## À vous d’essayer

1. `make headless` sur une machine sans SDL. La compilation doit se terminer et laisser `build/native/v32emu-headless` ; l’exécuter sans
   argument affiche son texte d’utilisation et sort avec le statut 1.
2. `make` une seconde fois sans rien changer. make lance le sous-make de v32sim, en silence, et ne compile rien.
3. `make version VERSION=20300101-test`, puis `make` et `build/native/v32emu --help`. Tous les fichiers de l’hôte sont recompilés (le
   fichier d’en-tête a changé) et la nouvelle version figure à la première ligne. Remettez l’ancienne valeur.
4. `nm -C build/native/lib/libv32core.a | grep -c ' T '` et de même pour les deux autres archives, pour voir combien chacune
   exporte.
5. Cassez-le exprès : `make V32SIM=/nowhere headless`. Vous devez voir le message `No such file or directory` du tableau.

Précédent : [Introduction](01-introduction.fr.md) · Haut : [Sommaire](README.fr.md) · Suivant : [Utiliser le programme de bureau](03-using-the-desktop-program.fr.md)
