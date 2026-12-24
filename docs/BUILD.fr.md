[English](BUILD.md) | [Español](BUILD.es.md) | **Français**

# De quoi v32emu est fait, et ce qu’il faut pour le compiler

Tout ce qui n’est pas écrit dans ce dépôt : d’où cela vient, et quelle commande en a besoin. La manière de compiler se trouve dans le [README](../README.fr.md#compilation) et, pas à pas, dans le tutoriel : chapitres
[2](../tutorial/02-building.fr.md) (bureau), [6](../tutorial/06-emscripten.fr.md) et [7](../tutorial/07-building-for-the-web.fr.md) (web), [10](../tutorial/10-the-ide.fr.md) (IDE).

## En un coup d’œil

| commande | produit | nécessite, outre un shell, `make` et `python3` |
|---|---|---|
| `make headless` | `v32emu-headless` | un compilateur C, v32sim |
| `make` | la même chose et `v32emu` | aussi SDL3 et pkg-config |
| `make web-headless` | `v32emu-headless.js` pour Node | Emscripten, v32sim |
| `make web` | les pages de l’émulateur | aussi SDL3 compilé pour le web |
| `make ide` | les pages de l’IDE | aussi les arbres de sources des langages inclus (`LANGS=`), et v32opt sauf avec `V32OPT=` |
| `make ide FFMPEG_WEB=... MEDIACONV=...` | aussi `media.js` : les fichiers d’image et de son peu courants | FFmpeg compilé pour le web, MEDIAtoVIRCON |
| `make install`, `make sysinstall` | des copies | ce que `make` a produit, v32sim (pour son StubBios) |
| `tools/editor.sh` | `ide/editor.js`, qui est déjà dans le dépôt | Node avec npm, et le réseau |

`python3` n’est pas nécessaire pour `make` ni pour `make headless`. Le Makefile ne télécharge rien.

## Outils

| | version | pour | où l’obtenir |
|---|---|---|---|
| un compilateur C : gcc ou clang | avec `--std=gnu18` | le programme de bureau | le système |
| GNU make (`gmake` sous BSD) | 3.81 ou ultérieure | tout | le système |
| pkg-config | toutes | trouver SDL3 | le système |
| CMake | celle que demande SDL | seulement pour compiler SDL3 vous-même | le système |
| Python | 3.8 ou ultérieure, bibliothèque standard seulement | assembler les pages, `v32page.py`, les vérifications | le système |
| Emscripten (emcc, avec ses propres clang, musl et binaryen) | 4.0 ou ultérieure ; essayée : 4.0.9. La 3.1.6 d’Ubuntu est trop ancienne | `make web`, `make ide` | [emsdk](https://emscripten.org/docs/getting_started/downloads.html) |
| Node.js | 18 ou ultérieure | exécuter `v32emu-headless.js`, les tests du constructeur de l’IDE, `tools/editor.sh` | emsdk en fournit un |
| zip | toutes | `make archive` | le système |

## Bibliothèques

| | version essayée | licence | où elle se retrouve | dans ce dépôt ? |
|---|---|---|---|---|
| [SDL3](https://libsdl.org) | 3.4.22 ; la 3.2 a ce qui est utilisé | zlib | `v32emu` (fenêtre, dessin, son, contrôleurs, fichiers, la petite police) ; les pages, sous forme de bibliothèque statique produite par `tools/sdl3-web.sh` | non |
| les `core/`, `devices/`, `src/` de v32sim : la console, les périphériques v32io et v32dev, le débogueur, V32TRACE, les états sauvegardés | 20261224 ou ultérieure | BSD à 3 clauses | partout | non : à côté, ou comme sous-module `v32sim/` |
| dedans : sinf, cosf, logf, powf de la bibliothèque [optimized-routines](https://github.com/ARM-software/optimized-routines) d’Arm | v24.05 | MIT | partout | dans v32sim, `core/math/` |
| dedans : acosf, atan2f, atanf de fdlibm de Sun, dans la copie de NetBSD | | licence permissive de Sun | partout | dans v32sim, `core/math/` |
| dedans : StubBios, avec la texture et le son de la StandardBios de Vircon32 | | BSD à 3 clauses (Carra) | les pages ; à côté d’un `v32emu` installé | dans v32sim, `bios/` |
| [CodeMirror 6](https://codemirror.net) et son analyseur Lezer | voir plus bas | MIT | l’IDE : l’éditeur de texte | oui, regroupé : `ide/editor.js`. `ide/editor.mjs` est ce que nous avons écrit autour |
| [dr_libs](https://github.com/mackron/dr_libs) : dr_wav, dr_mp3, dr_flac | dr_wav 0.14.7 | domaine public ou MIT-0 | l’IDE : lecture des fichiers son | oui : `ide/audio/` |
| [stb_vorbis](https://github.com/nothings/stb) | 1.25 | domaine public ou MIT | l’IDE : Ogg Vorbis | oui : `ide/audio/` |
| [FFmpeg](https://ffmpeg.org) (libavformat, libavcodec, libswscale, libswresample, libavutil), réduit par `tools/ffmpeg-web.sh` | 7.1.1 | LGPL 2.1 ou ultérieure | seulement `media.js`, un fichier à part que l’IDE charge quand il en a besoin | non |

Le programme de bureau est lié à SDL3, à libm et à la bibliothèque C, et à rien d’autre. SDL3 trouve lui-même X11, Wayland, PipeWire, PulseAudio et d’autres quand il démarre. **readline, flex et bison**, avec lesquels le programme propre à v32sim est compilé,
ne sont pas nécessaires ici : v32sim contient les analyseurs déjà générés, et les bibliothèques destinées à v32emu laissent readline de côté.

Ce qui accompagne les pages : qui transmet `media.js` indique aussi où se trouvent les sources de FFmpeg (le fichier commence par cela). Les mentions des autres sont en tête d’`embed.js` et d’`ide.js`.

### Ce que contient `ide/editor.js`

`tools/editor.sh` va chercher ceci sur npm et le regroupe ; seul quelqu’un qui modifie `ide/editor.mjs` a besoin de l’exécuter.

| paquet | version demandée |
|---|---|
| `@codemirror/state`, `view`, `commands`, `language`, `autocomplete`, `search`, `lint` | 6 |
| `@codemirror/lang-cpp` (C et C++) | 6 |
| `@codemirror/legacy-modes` (Lua et C#) | 6 |
| `@lezer/highlight`, et avec lui `@lezer/common`, `lr`, `cpp` | 1 |
| `style-mod`, `w3c-keyname`, `crelt`, `@marijn/find-cluster-break` | viennent avec |
| `esbuild`, l’outil de regroupement | ne fait pas partie du résultat |

L’assembleur et le BASIC sont colorés par de petits analyseurs lexicaux dans `editor.mjs`. Les autres éditeurs (textures, cartes de tuiles, musique, sons) n’utilisent aucune bibliothèque.

## Les outils v32 dans l’IDE

Leurs sources sont compilées en WebAssembly par `make ide`, pour les langages de `LANGS`. Les arbres sont à côté de v32emu, ou sont nommés : `V32CC=DIR` et ainsi de suite. Prenez la version 20261224 ou ultérieure de chacun.

| arbre | ce qui est utilisé | à compiler au préalable ? |
|---|---|---|
| `V32CC` v32cc (C, C++, C#, BASIC) | le compilateur ; ses fichiers d’en-tête et la bibliothèque C, compilée par le v32cc natif | oui, en natif |
| `V32AS` v32as (tous les IDE) | l’assembleur, et ses fichiers inclus | seulement pour la bibliothèque de v32cc : elle nécessite le v32as natif |
| `V32LUA` v32lua | le compilateur et `lib/` ; `v32synth.c`, pour le son dans **tous** les IDE ; son document d’API, pour la complétion | non, mais son analyseur généré doit être là (`src/parser.c`, `src/lexer.c` : un `make` dedans, une fois) |
| `V32CS` v32cs | le compilateur et `lib/v32cs/` | non |
| `V32CXX` v32c++ et v32c | le compilateur, `v32/` et `libc/` | de même |
| `V32BASIC` | le compilateur et `lib/V32BASIC/` | non |
| `V32OPT` v32opt | l’optimiseur | non |
| `MEDIACONV` MEDIAtoVIRCON | le convertisseur, seulement pour `media.js` | non |

Pour les fichiers d’en-tête de la console, l’arbre de v32cc contient ceux des DevTools de Vircon32 (Copyright 2021-2024 Carra, BSD à 3 clauses).

## Seulement pour les tests

| | pour |
|---|---|
| les paquets Python [Playwright](https://playwright.dev/python/) avec son Chromium, Pillow | `tests/*_page.py` |
| le paquet Python Selenium, Firefox, geckodriver | `tests/ide_firefox.py` |
| le paquet Python NumPy | `tests/wave_page.py` |
| le paquet Python python-xlib ; Xvfb ; `import` d’ImageMagick | `tests/menu/menu.py` |
| les DevTools de Vircon32 (`compile`, `assemble`, `packrom`, `wav2vircon`), ou v32cc et v32as à leur place | compiler les cartouches de test |
| le `tools/oracle/` de v32sim : la ConsoleLogic d’origine, compilée comme référence | `make test` |

## Ce que contient chaque fichier que vous distribuez

| fichier | propre à v32emu | venant d’ailleurs |
|---|---|---|
| `v32emu` | `host/` | les bibliothèques de v32sim ; SDL3 (lié, ou à l’intérieur s’il était statique) |
| `v32emu-headless` | `host/headless.c` | les bibliothèques de v32sim |
| `embed.js`, `v32emu.html` | `host/`, `web/`, `lang/` | les bibliothèques de v32sim, SDL3, StubBios, le runtime d’Emscripten (MIT) et sa bibliothèque C musl (MIT) |
| `ide.js` | `ide/`, `lang/` | CodeMirror, dr_libs, stb_vorbis, les outils v32 avec leurs bibliothèques, V32SYNTH, le runtime d’Emscripten et musl |
| `v32ide.html` | | `embed.js`, `ide.js`, et `media.js` s’il a été compilé |
| `media.js` | | MEDIAtoVIRCON, FFmpeg |
