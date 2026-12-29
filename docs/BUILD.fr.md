[English](BUILD.md) | [Español](BUILD.es.md) | **Français**

# De quoi v32emu est fait, et ce qu’il faut pour le compiler

Tout ce qui n’est pas écrit dans ce dépôt : d’où cela vient, et quelle commande en a besoin. La manière de compiler se trouve dans le [README](../README.fr.md#compilation) et, pas à pas, dans le tutoriel : chapitres
[2](../tutorial/02-building.fr.md) (bureau), [6](../tutorial/06-emscripten.fr.md) et [7](../tutorial/07-building-for-the-web.fr.md) (web), [10](../tutorial/10-the-ide.fr.md) (IDE).

## En un coup d’œil

| commande | produit | nécessite, outre un shell, `make` et `python3` |
|---|---|---|
| `make headless` | `v32emu-headless` | un compilateur C, v32sim |
| `make` | la même chose et `v32emu` | aussi SDL3 et pkg-config |
| `make` pour [Windows](#windows) | `v32emu.exe`, `v32emu-headless.exe` | MinGW-w64 avec son `windres`, v32sim, SDL3 |
| `make test` | lance le test court | ce qu’il faut à `make headless` |
| `make dist` | un zip des programmes, comme ceux des publications | ce que `make` a produit, zip |
| `make dist-web` | un zip des pages web | ce que `make web ide` a produit, zip |
| `make release-build` | [le paquet de ce système](#paquets), du début à la fin | aussi CMake, curl, zip, unzip ; Emscripten ou le zip web de la publication pour l’IDE |
| `make dist-all` | [tous les paquets](#tous-les-paquets-dun-coup) que cet ordinateur peut faire | Emscripten et Zig, et ce qu’il faut à `make release-build` |
| `make release-upload` | le met dans la publication sur GitHub | `gh`, de GitHub |
| [CMake](#cmake) | `v32emu`, `v32emu-headless` | CMake 3.16, SDL3, v32sim |
| `make web-headless` | `v32emu-headless.js` pour Node | Emscripten, v32sim |
| `make web` | les pages de l’émulateur | aussi SDL3 compilé pour le web |
| `make ide` | les pages de l’IDE | aussi les arbres de sources des langages inclus (`LANGS=`), et v32opt sauf avec `V32OPT=` |
| `make ide V32REF=../v32ref` | aussi [les tutoriels](#les-tutoriels-dans-lide), dans `library/` | v32ref 20261224 ou ultérieure |
| `make ide FFMPEG_WEB=... MEDIACONV=...` | aussi `media.js` : les fichiers d’image et de son peu courants | FFmpeg compilé pour le web, MEDIAtoVIRCON |
| `make install`, `make sysinstall` | des copies | ce que `make` a produit, v32sim (pour son StubBios) |
| `tools/editor.sh` | `ide/editor.js` et `ide/vi.js`, qui sont déjà dans le dépôt | Node avec npm, et le réseau |
| `tools/fetch.sh` | des clones de v32sim, des compilateurs et de v32ref, côte à côte | git, et le réseau |

`python3` n’est pas nécessaire pour `make` ni pour `make headless`. Le Makefile télécharge les sources de SDL3, pour `make sdl3-web` et `make release-build`, et pour `TARGET=linux-...` les paquets d’Ubuntu 22.04 qui ont les en-têtes dont SDL3 a besoin.

## Outils

| | version | pour | où l’obtenir |
|---|---|---|---|
| un compilateur C : gcc ou clang | avec `--std=gnu18` | le programme de bureau | le système |
| GNU make (`gmake` sous BSD) | 3.81 ou ultérieure | tout | le système |
| pkg-config | toutes | trouver SDL3 | le système |
| CMake | celle que demande SDL | seulement pour compiler SDL3 vous-même | le système |
| MinGW-w64 : gcc ou clang, `windres` | | les programmes pour Windows | [MSYS2](https://www.msys2.org), ou un compilateur croisé |
| git | n’importe laquelle | `tools/fetch.sh` | le système |
| Python | 3.8 ou ultérieure, bibliothèque standard seulement | assembler les pages, `v32page.py`, les vérifications | le système |
| Emscripten (emcc, avec ses propres clang, musl et binaryen) | 4.0 ou ultérieure ; essayée : 4.0.9. La 3.1.6 d’Ubuntu est trop ancienne | `make web`, `make ide` | [emsdk](https://emscripten.org/docs/getting_started/downloads.html) |
| Node.js | 18 ou ultérieure | exécuter `v32emu-headless.js`, les tests du constructeur de l’IDE, `tools/editor.sh` | emsdk en fournit un |
| zip | toutes | `make archive`, `make dist`, `make dist-web` | le système |
| [Zig](https://ziglang.org) | essayé : 0.17.1 | les paquets pour d’autres systèmes : `make release-build TARGET=` | `brew install zig`, `pip install ziglang`, ou son site |
| zstd | toutes | de même, pour Linux : déballer les paquets d’Ubuntu (Python 3.14 le fait lui-même) | le système |

## Bibliothèques

| | version essayée | licence | où elle se retrouve | dans ce dépôt ? |
|---|---|---|---|---|
| [SDL3](https://libsdl.org) | 3.4.22 ; la 3.2 a ce qui est utilisé | zlib | `v32emu` (fenêtre, dessin, son, contrôleurs, fichiers, la petite police) ; les pages, sous forme de bibliothèque statique produite par `tools/sdl3-web.sh` | non |
| les `core/`, `devices/`, `src/` de v32sim : la console, les périphériques v32io et v32dev, le débogueur, V32TRACE, les états sauvegardés | 20261226 ou ultérieure | BSD à 3 clauses | partout | non : à côté, ou comme sous-module `v32sim/` |
| dedans : sinf, cosf, logf, powf de la bibliothèque [optimized-routines](https://github.com/ARM-software/optimized-routines) d’Arm | v24.05 | MIT | partout | dans v32sim, `core/math/` |
| dedans : acosf, atan2f, atanf de fdlibm de Sun, dans la copie de NetBSD | | licence permissive de Sun | partout | dans v32sim, `core/math/` |
| dedans : StubBios, avec la texture et le son de la StandardBios de Vircon32 | | BSD à 3 clauses (Carra) | les pages ; à côté d’un `v32emu` installé | dans v32sim, `bios/` |
| [CodeMirror 6](https://codemirror.net) et son analyseur Lezer | voir plus bas | MIT | l’IDE : l’éditeur de texte | oui, regroupé : `ide/editor.js`. `ide/editor.mjs` est ce que nous avons écrit autour |
| [@replit/codemirror-vim](https://github.com/replit/codemirror-vim), avec son noyau | 6.4.0, noyau 0.1.0 | MIT | l’IDE : les touches de vi | oui, empaqueté : `ide/vi.js`. `ide/vi.mjs` est ce que nous avons écrit autour |
| [dr_libs](https://github.com/mackron/dr_libs) : dr_wav, dr_mp3, dr_flac | dr_wav 0.14.7 | domaine public ou MIT-0 | l’IDE : lecture des fichiers son | oui : `ide/audio/` |
| [stb_vorbis](https://github.com/nothings/stb) | 1.25 | domaine public ou MIT | l’IDE : Ogg Vorbis | oui : `ide/audio/` |
| [libogg et libvorbis](https://xiph.org/vorbis/), l’encodeur | la version qu’Emscripten en a, `-sUSE_VORBIS` | BSD à 3 clauses | l’IDE : `--lossy=vorbis` de v32pack. `VORBIS=` les laisse de côté | non : Emscripten les prend sur GitHub la première fois. `ide/vorbis.c` est ce que nous avons écrit autour |
| [qoa](https://qoaformat.org), `qoa.h` de Dominic Szablewski | la copie de v32sim | MIT | l’IDE : `--lossy=qoa` de v32pack | dans v32sim, `tools/qoa/` |
| [FFmpeg](https://ffmpeg.org) (libavformat, libavcodec, libswscale, libswresample, libavutil), réduit par `tools/ffmpeg-web.sh` | 7.1.1 | LGPL 2.1 ou ultérieure | seulement `media.js`, un fichier à part que l’IDE charge quand il en a besoin | non |

Le programme de bureau est lié à SDL3, à libm et à la bibliothèque C, et à rien d’autre (sous Windows aussi à `ws2_32` et `pthread`, le tout statique). SDL3 trouve lui-même X11, Wayland, PipeWire, PulseAudio et d’autres quand il démarre. **readline, flex et bison**, avec lesquels le programme propre à v32sim est compilé,
ne sont pas nécessaires ici : v32sim contient les analyseurs déjà générés, et les bibliothèques destinées à v32emu laissent readline de côté.

Ce qui accompagne les pages : qui transmet `media.js` indique aussi où se trouvent les sources de FFmpeg (le fichier commence par cela). Les mentions des autres sont en tête d’`embed.js` et d’`ide.js`.

### Ce que contient `ide/editor.js`

`tools/editor.sh` va chercher ceci sur npm et le regroupe ; seul quelqu’un qui modifie `ide/editor.mjs` ou `ide/vi.mjs` a besoin de l’exécuter.

| paquet | version demandée |
|---|---|
| `@codemirror/state`, `view`, `commands`, `language`, `autocomplete`, `search`, `lint` | 6 |
| `@codemirror/lang-cpp` (C et C++) | 6 |
| `@codemirror/legacy-modes` (Lua et C#) | 6 |
| `@lezer/highlight`, et avec lui `@lezer/common`, `lr`, `cpp` | 1 |
| `style-mod`, `w3c-keyname`, `crelt`, `@marijn/find-cluster-break` | viennent avec |
| `esbuild`, l’outil de regroupement | ne fait pas partie du résultat |

L’assembleur et le BASIC sont colorés par de petits analyseurs lexicaux dans `editor.mjs`. Les autres éditeurs (textures, cartes de tuiles, musique, sons) n’utilisent aucune bibliothèque.

### Ce que contient `ide/vi.js`

`@replit/codemirror-vim` 6.4.0 et `@replit/codemirror-vim-core` 0.1.0, tous deux MIT ; la licence est en tête du fichier. Les modules de CodeMirror qu’ils importent ne sont pas empaquetés une seconde fois : `vi.js` les prend dans `editor.js`. `WITHOUT=vi` laisse le fichier hors de `ide.js`.

## Windows

Le programme se compile avec MinGW-w64 et n’a besoin de rien à côté de lui : SDL3 est liée dedans. Dans le terminal UCRT64 de [MSYS2](https://www.msys2.org) :

```
pacman -S mingw-w64-ucrt-x86_64-gcc mingw-w64-ucrt-x86_64-cmake mingw-w64-ucrt-x86_64-ninja mingw-w64-ucrt-x86_64-pkgconf make
sh tools/sdl3-native.sh SDL_SOURCE PREFIX -DCMAKE_C_COMPILER=gcc
make CC=gcc SDL3=PREFIX
```

SDL3 peut aussi être le paquet de MSYS2, ce qui évite la deuxième ligne : `pacman -S mingw-w64-ucrt-x86_64-sdl3`, puis `make CC=gcc`. Il est lui aussi inclus dans le programme.

Depuis un autre système, avec le compilateur croisé de mingw-w64 :

```
sh tools/sdl3-native.sh SDL_SOURCE PREFIX -DCMAKE_TOOLCHAIN_FILE=SDL_SOURCE/build-scripts/cmake-toolchain-mingw64-x86_64.cmake
make CC=x86_64-w64-mingw32-gcc SDL3=PREFIX
```

L’icône, les informations de version et le manifeste viennent de `host/windows/`, compilés par `windres`. Le Makefile prend celui qui va avec un compilateur `...-gcc` ; avec un compilateur d’un autre nom, indiquez-le avec `WINDRES=`.

## Linux : ce qu’il faut à SDL3

Pour compiler SDL3 vous-même sous Linux, installez les paquets de développement de tout ce qu’elle doit pouvoir utiliser. La configuration de SDL écarte ce dont elle ne trouve pas les en-têtes, sans s’arrêter. Les publications sont compilées sur Debian 12 avec [`.github/linux-packages.txt`](../.github/linux-packages.txt) :

| pour | paquets Debian |
|---|---|
| compiler | `build-essential cmake ninja-build pkg-config zip unzip python3` |
| le son | `libasound2-dev libpulse-dev libpipewire-0.3-dev libsndio-dev` |
| X11 | `libx11-dev libxext-dev libxrandr-dev libxcursor-dev libxfixes-dev libxi-dev libxss-dev libxtst-dev` |
| Wayland | `libxkbcommon-dev libwayland-dev wayland-protocols libdecor-0-dev` |
| le dessin | `libdrm-dev libgbm-dev libgl1-mesa-dev libgles2-mesa-dev libegl1-mesa-dev` |
| manettes, méthodes de saisie, le bureau | `libdbus-1-dev libibus-1.0-dev libudev-dev libusb-1.0-0-dev` |

Les bibliothèques sont chargées au démarrage du programme, si elles sont là. Avec une SDL3 venant des paquets du système, rien de tout cela n’est nécessaire.

## Paquets

```
make SDL3=PREFIX && make dist SDL3=PREFIX                      # build/dist/v32emu-VERSION-SYSTEM-CPU.zip
make web ide V32REF=../v32ref && make dist-web                 # build/dist/v32emu-VERSION-web.zip
```

`make dist` copie ce que `make` a produit, retire les symboles des programmes et dispose le zip comme les autres v32tools, à décompresser dans `Vircon32/v32tools/` : les deux programmes, `StubBios.v32` et `v32page.py` dans `library/v32emu/`, les documents dans `docs/v32emu/`, les licences (celle de SDL3 aussi, quand elle est dedans). `make dist-web` fait un dossier pour un serveur web, avec `library/` si les tutoriels sont dans `build/web/`. Donnez à `make web` et `make ide` les variables qu’il leur faut toujours (`SDL3_WEB=`, etc.). `DISTNAME=` et `WEBNAME=` donnent d’autres noms aux zips.

**`make release-build`** fait le paquet du système où il tourne du début à la fin, comme le workflow de publication, qui lance le même script (`tools/release-build.sh`). Il met SDL3 dans le programme (compilée une fois, gardée dans `~/.cache/v32emu`), passe les tests, regarde ce qu’il faut à côté du programme, fait le zip et essaie ce qu’il contient. Ses objets sont dans `build/release` : ce que `make` a construit reste tel quel.

- Les pages de l’IDE : `make web ide` les fait, ou `WEBFILES=v32emu-VERSION-web.zip` les prend dans le paquet web de la publication, ce qui donne les mêmes fichiers que dans les autres paquets. `WITHOUT_IDE=1` s’en passe.
- Sur un Mac Apple silicon, `MAC_ARCH=x86_64` fait le paquet pour Intel (ses tests demandent Rosetta). Les deux demandent macOS 11 ou plus récent.
- Sous Linux, le programme demande la bibliothèque C du système où il a été fait, ou une plus récente. C’est pourquoi le workflow prend Debian 12.

**`make release-upload`** met les paquets de cette version présents dans `build/dist` (ou `FILES=`) dans la publication sur GitHub, même si c’est un brouillon, et leurs sommes dans son `SHA256SUMS.txt`. Il demande d’abord, et a besoin de [`gh`](https://cli.github.com), connecté.

## Des paquets pour d’autres systèmes, avec Zig

```
make release-build TARGET=windows-x86_64                       # ou windows-arm64, linux-x86_64, linux-arm64, linux-armv7-rpi, plusieurs entre guillemets, all
```

compile sur ce système, un Mac par exemple, le paquet d’un autre, avec `zig cc`. Il faut `zig` (ou `ZIG="python3 -m ziglang"`), CMake, curl, pkg-config et Python, et zstd pour Linux. Le tutoriel l’explique pas à pas : [Autres systèmes, avec Zig](../tutorial/02-building.fr.md#autres-systèmes-avec-zig).

| fichier | rôle |
|---|---|
| `tools/cross.sh TARGET FOLDER` | le compilateur et SDL3 pour une cible ; `make release-build` l’appelle |
| `tools/zig-tools.sh FOLDER TRIPLE` | Zig sous les noms d’un compilateur croisé ordinaire : `TRIPLE-gcc`, `-ar`, `-ranlib`, `-windres`, `-strip` |
| `tools/linux-headers.py FOLDER ARCH` | les en-têtes dont SDL3 a besoin pour Linux, des paquets d’Ubuntu 22.04 avec des sommes fixes |

- Tout est gardé dans `~/.cache/v32emu/cross` ; les objets sont dans `build/release-TARGET`.
- Les tests ne passent que si cet ordinateur peut exécuter le programme : Wine pour `windows-x86_64`, `qemu-user` pour l’autre sorte de Linux. Sinon le script finit par NOT TRIED OUT.
- `GLIBC=` est la plus ancienne glibc pour les programmes Linux, 2.31 par défaut (2.36 pour `linux-armv7-rpi`).
- Les programmes macOS ne peuvent être faits que sur un Mac. Le workflow de publication n’utilise pas Zig : il compile et teste chaque paquet sur son propre système.

## Tous les paquets d’un coup

```
make dist-all archive
```

**`make dist-all`** fait tous les paquets que cet ordinateur peut faire, dans `build/dist` : d’abord les pages web avec l’IDE, qui vont dans tous les autres ; sur un Mac, ceux de macOS, Apple silicon et Intel ; et ceux de Windows et de Linux avec Zig, comme ci-dessus. Sous Linux, il n’y a pas de paquet macOS. Il faut ce qu’il faut aux parties : Emscripten, Zig, CMake, curl, pkg-config, zstd ; sur Apple silicon aussi Rosetta, pour les tests du paquet Intel. Le SDL3 pour le web est fait s’il manque.

- Ce qui ne marche pas est dit, et les autres sont faits quand même. La fin les énumère, et c’est une erreur s’il en manque un. Ce que chaque étape a dit est dans `build/dist-all/`.
- `TARGETS="web windows-x86_64"` : seulement ceux-là, parmi `web`, `macos-arm64`, `macos-x86_64`, `windows-x86_64`, `windows-arm64`, `linux-x86_64`, `linux-arm64`, `linux-armv7-rpi`, et `native` pour un système qui n’a pas de nom ici, OpenBSD par exemple. `WEBFILES=` et `WITHOUT_IDE=1` sont ceux de `release-build`.
- OpenBSD et Haiku sont laissés au workflow de publication : Zig n’a pas de bibliothèque C pour Haiku, et sous OpenBSD SDL3 vient des paquets du système lui-même.

**`make archive`** met les paquets de cette version qui sont dans `build/dist` à côté du dossier du projet, près de l’archive des sources, avant de supprimer `build/`. Si `make web ide` a fait des pages qui ne sont encore dans aucun paquet, ce paquet est fait aussi. Un paquet plus ancien disparaît quand un nouveau pour le même système prend sa place ; un `-release` reste jusqu’à la publication suivante.

## CMake

```
cmake -S . -B build/cmake
cmake --build build/cmake
ctest --test-dir build/cmake
cmake --install build/cmake
```

Une alternative au Makefile, sans rien de commun que les sources. Il compile les deux programmes, avec le noyau de v32sim ; images, son et mémoire sont les mêmes au dernier bit. SDL3 est trouvée par ses propres fichiers CMake ou par pkg-config ; `-DCMAKE_PREFIX_PATH=PREFIX` en nomme une faite par `tools/sdl3-native.sh`. Sans SDL3, ou avec `-DV32EMU_DESKTOP=OFF`, seul `v32emu-headless` est construit. `-DV32SIM_DIR=DIR` dit où est v32sim. Sous Windows, prenez MSYS2, comme [plus haut](#windows).

Ce qui se fait avec Emscripten et Python reste au Makefile. Les cibles `web`, `ide`, `sdl3-web` et `release-build` l’appellent, avec les options de `-DV32EMU_MAKE_ARGS="V32REF=../v32ref"`.

## Les tutoriels dans l’IDE

`make ide V32REF=../v32ref` exécute `tools/library.py` de v32ref et met les pages, les images et les exemples dans `library/` à côté de `ide.html`. Il faut v32ref 20261224 ou ultérieure. Ce sont les fichiers de v32ref, ils ne font pas partie de `ide.js` ; voyez [IDE.fr.md](IDE.fr.md#lire-à-côté-du-programme).


## Les outils v32 dans l’IDE

Leurs sources sont compilées en WebAssembly par `make ide`, pour les langages de `LANGS`. Les arbres sont à côté de v32emu, ou sont nommés : `V32CC=DIR` et ainsi de suite. Prenez la version 20261224 ou ultérieure de chacun.

| arbre | ce qui est utilisé | à compiler au préalable ? |
|---|---|---|
| `V32CC` v32cc (C, C++, C#, BASIC) | le compilateur ; ses fichiers d’en-tête et la bibliothèque C, compilée par le v32cc natif | oui ; `make ide` le fait |
| `V32AS` v32as (tous les IDE) | l’assembleur, et ses fichiers inclus | oui, pour son analyseur généré ; `make ide` le fait |
| `V32LUA` v32lua | le compilateur et `lib/` ; `v32synth.c`, pour le son dans **tous** les IDE ; son document d’API, pour la complétion | non, mais son analyseur généré doit être là (`src/parser.c`, `src/lexer.c` : un `make` dedans, une fois) |
| `V32CSHARP` v32csharp | le compilateur et `lib/v32csharp/` | non |
| `V32CXX` v32c++ et v32c | le compilateur, `v32/` et `libc/` | de même |
| `V32BASIC` | le compilateur et `lib/V32BASIC/` | non |
| `V32OPT` v32opt | l’optimiseur | non |
| `MEDIACONV` MEDIAtoVIRCON | le convertisseur, seulement pour `media.js` | non |

Pour les fichiers d’en-tête de la console, l’arbre de v32cc contient ceux des DevTools de Vircon32 (Copyright 2021-2024 Carra, BSD à 3 clauses).

## Seulement pour les tests

| | pour |
|---|---|
| rien de plus que `make headless`, ou `make` | `make test` seul (`tests/smoke.sh`), `tests/start.sh` |
| les paquets Python [Playwright](https://playwright.dev/python/) avec son Chromium, Pillow | `tests/*_page.py` |
| Node.js et un arbre de v32ref | `tests/library.js` |
| le paquet Python Selenium, Firefox, geckodriver | `tests/ide_firefox.py` |
| le paquet Python NumPy | `tests/wave_page.py` |
| le paquet Python python-xlib ; Xvfb ; `import` d’ImageMagick | `tests/menu/menu.py` |
| les DevTools de Vircon32 (`compile`, `assemble`, `packrom`, `wav2vircon`), ou v32cc et v32as à leur place | compiler les cartouches de test |
| le `tools/oracle/` de v32sim : la ConsoleLogic d’origine, compilée comme référence | `make test ORACLE=DIR` |

## Ce que contient chaque fichier que vous distribuez

| fichier | propre à v32emu | venant d’ailleurs |
|---|---|---|
| `v32emu`, `v32emu.exe` | `host/` | les bibliothèques de v32sim ; SDL3 (lié, ou à l’intérieur s’il était statique) |
| `v32emu-headless` | `host/headless.c` | les bibliothèques de v32sim |
| `embed.js`, `v32emu.html` | `host/`, `web/`, `lang/` | les bibliothèques de v32sim, SDL3, StubBios, le runtime d’Emscripten (MIT) et sa bibliothèque C musl (MIT) |
| `ide.js` | `ide/`, `lang/` | CodeMirror, codemirror-vim, dr_libs, stb_vorbis, les outils v32 avec leurs bibliothèques, V32SYNTH, le runtime d’Emscripten et musl |
| `v32ide.html` | | `embed.js`, `ide.js`, et `media.js` s’il a été compilé |
| `media.js` | | MEDIAtoVIRCON, FFmpeg |
| `library/` | | les pages, images et exemples de v32ref |
