[English](10-the-ide.md) | [Español](10-the-ide.es.md) | **Français**

# 10. L’IDE, le compiler et y travailler

L’IDE est une seule page web qui contient un éditeur, les compilateurs et l’assembleur des v32tools, des éditeurs de textures, de cartes de tuiles, de musiques et de sons, l’optimiseur v32opt, un empaqueteur de cartouches, l’émulateur et le débogueur de v32sim. Tout cela s’exécute dans le navigateur du visiteur. Un serveur ne fait que distribuer des fichiers.

Ce chapitre le compile à partir des sources des projets d’outils, puis l’utilise de bout en bout : un premier projet, une erreur, un point d’arrêt, un projet de plusieurs fichiers, les règles par lesquelles l’IDE décide de ce qu’il est en train de compiler, et l’endroit où votre travail est conservé. La façon dont il fait tout cela à l’intérieur est le sujet des chapitres [11](11-inside-the-ide.fr.md) et [12](12-editor-and-projects.fr.md). La page de référence est [docs/IDE.md](../docs/IDE.fr.md). Ce qu’une page peut omettre, figer ou ajouter est le sujet du chapitre [21](21-configuring-the-ide.fr.md).

## Sommaire

- [Ce qu’il faut pour le compiler](#ce-quil-faut-pour-le-compiler)
  - [Les arbres de sources](#les-arbres-de-sources)
  - [La ligne make](#la-ligne-make)
  - [media.js, le convertisseur facultatif](#mediajs-le-convertisseur-facultatif)
  - [Les fichiers produits](#les-fichiers-produits)
- [Un premier projet](#un-premier-projet)
- [Exécuter, une erreur](#exécuter-une-erreur)
- [Un point d’arrêt](#un-point-darrêt)
- [Un projet de plusieurs fichiers](#un-projet-de-plusieurs-fichiers)
- [À partir de rien : une image, un fichier MIDI, un programme](#à-partir-de-rien-une-image-un-fichier-midi-un-programme)
- [Sur votre propre ordinateur : v32emu --ide](#sur-votre-propre-ordinateur-v32emu---ide)
- [Comment l’IDE décide de ce qu’est un projet](#comment-lide-décide-de-ce-quest-un-projet)
- [Options](#options)
- [Ce qui est lu dans les fichiers de compilation](#ce-qui-est-lu-dans-les-fichiers-de-compilation)
- [Textures, sons et définition de ROM](#textures-sons-et-définition-de-rom)
- [Ouvrir dossier, Importer et Exporter](#ouvrir-dossier-importer-et-exporter)
- [Le stockage et ses limites](#le-stockage-et-ses-limites)
- [Une page pour un devoir](#une-page-pour-un-devoir)
- [Essayez](#essayez)

## Ce qu’il faut pour le compiler

Il vous faut ce que demande `make web` (chapitre [7](07-building-for-the-web.fr.md)) : Emscripten (chapitre [6](06-emscripten.fr.md)), SDL3 compilé pour le web, un arbre de sources de v32sim et Python 3. Il vous faut en plus les arbres de sources des outils qui entrent dans la page. Rien n’est téléchargé pendant la compilation.

L’Emscripten doit être assez récent pour que son clang connaisse la directive C23 `#embed` (clang 19 ou plus récent), parce que le runtime de v32lua est inclus de cette façon. Un `emcc` 3.1.6, tel que le fournissent les paquets de certaines distributions, s’arrête sur `invalid preprocessing directive`. La compilation montrée ici a utilisé Emscripten 4.0.9.

### Les arbres de sources

Le `Makefile` attend les projets côte à côte. Chacun a une variable pour indiquer un autre emplacement.

| variable | valeur par défaut | ce que l’IDE y prend | à compiler là d’abord ? |
|---|---|---|---|
| `V32SIM` | `v32sim/` ou `../v32sim` | le cœur de la console et le débogueur, pour l’émulateur | non |
| `V32CC` | `../v32cc` | sources du compilateur, en-têtes, bibliothèques C (`bin/lib/*.v32a`) | **oui** : les bibliothèques sont produites par sa propre compilation |
| `V32AS` | `../v32as` | sources de l’assembleur, fichiers `.inc` | **oui** : `build/parser.tab.c` et `build/lexer.c` sont produits par bison et flex |
| `V32LUA` | `../v32lua` | sources du compilateur et du runtime, bibliothèques Lua, `doc/API.md`, le synthétiseur `v32synth.c` | non |
| `V32CSHARP` | `../v32csharp` | sources du compilateur, bibliothèque C# | non |
| `V32CXX` | `../v32cxx` | sources de v32c++, ses en-têtes et sa bibliothèque C | `src/parser.c` et `src/lexer.c` doivent exister |
| `V32BASIC` | `../V32BASIC` | sources du traducteur, runtime, `docs/USAGE.md` | non |
| `V32OPT` | `../v32opt` | sources de l’optimiseur ; donnez-lui la valeur vide (`V32OPT=`) pour laisser l’optimiseur de côté | non |
| `MEDIACONV` | `../MEDIAtoVIRCON` | sources du convertisseur, seulement pour `media.js` | non |
| `V32REF` | aucun | les tutoriels et exemples, copiés dans `library/` ; seulement si vous le nommez | non |

Le `Makefile` demande des arbres d’outils datés du 20261224 ou plus récents. `LANGS="c asm"` n’inclut que certains langages, donne un `ide.js` plus petit et ne demande que les arbres de ces langages, plus v32as et v32lua ([chapitre 21](21-configuring-the-ide.fr.md#ce-que-make-ide-y-met)). Les pages de ce chapitre ont été produites avec v32cc et v32as `20261220-dev`, v32lua, v32csharp et v32c++ `20261223-dev`, V32BASIC `20261222-dev` et MEDIAtoVIRCON `20261221-dev`.

La raison pour laquelle deux arbres demandent d’abord une compilation native : les bibliothèques C de v32cc sont des archives d’objets Vircon32, produites en exécutant v32cc lui-même, et l’analyseur syntaxique de v32as est du code généré. La compilation de l’IDE traduit du C en WebAssembly ; elle n’exécute pas les étapes natives des autres projets. C’est pourquoi `make ide` lance d’abord `make` dans ces deux-là, sans aucune des options qu’on lui donne ; `BUILD_TOOLS=` s’en passe.

Un arbre absent ou non préparé est signalé par son nom. Les vérifications sont des lignes comme celle-ci, tirée du `Makefile` :

```makefile
	@test -f $(V32AS)/build/parser.tab.c || { echo "make ide: no v32as, built, at V32AS=$(V32AS)"; exit 2; }
```

### La ligne make

```sh
make ide SDL3_WEB=$HOME/sdl3-web
```

`SDL3_WEB` est le préfixe de la compilation web de SDL3 (chapitre [7](07-building-for-the-web.fr.md)). Sans elle, `~/sdl3-web`. Les autres arbres sont cherchés sous `../NOM` et `../NOM.git` ; s’ils sont ailleurs, nommez-les :

```sh
make ide SDL3_WEB=$HOME/sdl3-web V32CC=/src/v32cc V32AS=/src/v32as V32LUA=/src/v32lua \
         V32CSHARP=/src/v32csharp V32CXX=/src/v32cxx V32BASIC=/src/V32BASIC V32OPT=/src/v32opt
```

`make ide` compile aussi `embed.js`, puisque l’IDE a besoin de l’émulateur. Les fichiers intermédiaires vont dans `build/ide/` : une paire `.js` et `.wasm` par outil (`.wasm` est le programme compilé, `.js` le code qui le charge ; chapitre [6](06-emscripten.fr.md)) et `sdk/`, les en-têtes et les bibliothèques que verront les outils. La dernière étape est un programme Python, `tools/ide.py`, qui assemble le tout et affiche les tailles :

```text
ide.js: 4143 KB
ide.html: 0 KB
v32ide.html: 6833 KB
```

Suit un tableau de ce que pèse chaque partie de `ide.js`. Une compilation avec `FFMPEG_WEB` écrit aussi `media.js`, 1379 Ko, que `v32ide.html` contient alors également.

`LANGS=` choisit les langages, `V32OPT=` écarte l’optimiseur, et `WITHOUT=` écarte des parties : `pixels tiles tone wave` (les éditeurs), `vi`, `reader` (les tutoriels), `es fr`. `CONF=FILE` lit de telles lignes dans un fichier, et `IDEOUT=DIR` met cet IDE dans un dossier à lui, de sorte qu’un seul arbre en produit plusieurs ([`conf/example.mk`](../conf/example.mk)). Les tailles sont dans [docs/IDE.fr.md](../docs/IDE.fr.md#ce-qui-entre-dans-idejs).

### media.js, le convertisseur facultatif

L’IDE lit les images PNG, ainsi que les sons WAV, AIFF, MP3, Ogg Vorbis et FLAC, avec son propre code. Les sons Opus, AAC (M4A), Windows Media, AU et VOC, et les images comme JPEG, GIF, BMP ou TIFF, passent par MEDIAtoVIRCON, qui est construit sur les bibliothèques de FFmpeg. C’est volumineux, c’est donc un fichier à part qu’une page ne charge que lorsqu’un projet en a besoin pour la première fois.

FFmpeg doit être compilé une fois pour WebAssembly. `tools/ffmpeg-web.sh` le configure avec tout désactivé sauf les formats que lit MEDIAtoVIRCON ; le script indique qu’il a été essayé avec FFmpeg 7.1.1 :

```sh
tools/ffmpeg-web.sh ~/src/ffmpeg-7.1.1 $HOME/ffmpeg-web
make ide SDL3_WEB=$HOME/sdl3-web FFMPEG_WEB=$HOME/ffmpeg-web MEDIACONV=../MEDIAtoVIRCON
```

Sans `media.js`, l’IDE demande au navigateur de décoder ce qu’il ne sait pas lire lui-même, et les navigateurs diffèrent dans ce qu’ils connaissent.

> [!NOTE]
> `media.js` n’est écrit que par une compilation avec `FFMPEG_WEB`. Celui d’une compilation antérieure reste dans `build/web/`, sans être mis à jour, jusqu’à `make clean`.

> [!IMPORTANT]
> `media.js` contient des parties de FFmpeg, sous la LGPL 2.1 ou ultérieure. Si vous donnez le fichier à d’autres, cette licence s’y applique. La bannière en tête du fichier le dit.

### Les fichiers produits

Les quatre sont dans `build/web/`.

| fichier | ce que c’est | où il va |
|---|---|---|
| `ide.html` | une page de quelques centaines d’octets qui charge `ide.js` | serveur web |
| `ide.js` | l’IDE entier : éditeur, studios et les outils empaquetés à l’intérieur | le même dossier |
| `media.js` | le convertisseur, facultatif | le même dossier |
| `v32ide.html` | `embed.js`, `ide.js` et `media.js` en un seul fichier | n’importe où, y compris ouvert depuis le disque |

Pour un serveur, copiez `ide.html`, `ide.js`, `media.js` et `embed.js` dans un même répertoire : `ide.js` cherche les deux autres à côté de lui. Le chapitre [8](08-deploying.fr.md) traite du côté serveur. Un petit serveur local suffit pour l’essayer :

```sh
cd build/web && python3 -m http.server 8000      # puis http://localhost:8000/ide.html
```

`v32ide.html` peut être remis à un étudiant qui n’a pas de réseau. Ouvert depuis le disque dans Chromium, il démarre, compile et exécute. L’ouverture depuis le disque n’a pas été essayée avec d’autres navigateurs.

## Un premier projet

Ouvrez `ide.html`. Un projet nommé `hello` est là, créé à partir du modèle C, avec un seul fichier, `main.c`. La page a une rangée de boutons en haut, les fichiers à gauche, l’éditeur au milieu avec la sortie de la compilation en dessous, et l’émulateur à droite.

**Exécuter**, ou Ctrl+Entrée (Cmd sur un Mac), enregistre, compile et démarre le programme. Le panneau de sortie montre les lignes de commande, qui sont celles que vous taperiez en natif :

```text
v32cc -g -Wall main.c -o obj/hello.asm --rom-xml obj/hello.xml --rom-xml-ext --no-build-scripts
v32as -g obj/hello.asm -o obj/hello.vbin --no-build-scripts
hello.v32: 376 words of program, 0 textures, 0 sounds, 2 KB, in 0.8 s
```

Les fichiers n’existent que dans la mémoire de la page ; `obj/` est un répertoire à l’intérieur du système de fichiers privé de chaque outil (chapitre [11](11-inside-the-ide.fr.md#le-dossier-du-projet-en-mémoire)).

**Compiler** (Ctrl+B) compile sans démarrer. **Obtenir .v32** télécharge la dernière cartouche compilée. **Nouveau…** propose les modèles : C (texte et manette, sprite et son, ou une carte de tuiles où se promener), Lua (les deux mêmes), C++, BASIC, C#, assembleur, ou rien.

Une fois que l’image de l’émulateur a le clavier, les touches vont au jeu. Cliquez dans le source pour rendre le clavier à l’éditeur.

La complétion est sur Ctrl+Espace, et apparaît d’elle-même après deux lettres : les fonctions et les `#define` des en-têtes de la console, les noms que vous avez définis dans le projet et, en assembleur, les codes opération. Ctrl+F lance la recherche.

## Exécuter, une erreur

Remplacez `y += 3 * dy;` par `y += 3 * speed;` et exécutez. Rien ne démarre. L’intitulé du panneau de sortie dit `Non compilé : 1 erreur`, la liste en dessous dit `main.c:19 'speed' undeclared`, l’endroit est souligné dans le source et le nom du fichier est marqué dans la liste des fichiers. Un clic sur le message mène à la ligne. Les messages sont ceux de v32cc ; l’IDE ne lit que le `fichier:ligne:colonne` à leur début.

Les avertissements sont listés de la même manière et n’arrêtent pas la compilation.

## Un point d’arrêt

Un clic à gauche d’un numéro de ligne pose un point d’arrêt, un point rouge. Posez-en un sur `x += 3 * dx;` et exécutez. Comme il y a maintenant un point d’arrêt, le programme démarre sous le débogueur : l’émulateur s’arrête à la ligne, l’éditeur la marque, et un panneau sous l’image montre le texte du débogueur. Sa ligne de commande accepte les commandes de v32sim :

```text
[breakpoint] triggered on 0x20000113 (main.c:18 in main)
...
v32sim> print x
x(0x003FFFED): 0x00000118
...
v32sim> backtrace
#0  main (main.c:18)
#1  ?? [0x20000002]
#2  ?? [0x10000008]
```

`0x118` vaut 280, la valeur initiale de `x`. Les deux cadres sans nom sont le code de démarrage de la cartouche et le BIOS.

| touche | commande du débogueur | |
|---|---|---|
| F9 | | arrêter un programme en cours, repartir d’un arrêt |
| F10 | `next` | jusqu’à la ligne suivante |
| Maj+F10 | `step` | entrer dans un appel |
| Ctrl+F10 | `finish` | jusqu’à la fin de la fonction |

Les touches fonctionnent aussi dans l’éditeur. Les points d’arrêt peuvent être posés et retirés pendant que le programme s’exécute ; l’IDE l’arrête un instant pour prévenir le débogueur. Sur une ligne sans code, le débogueur prend la ligne suivante qui en a, et le panneau de sortie le signale. Sans aucun point d’arrêt, Exécuter démarre le programme à pleine vitesse sans débogueur. Le chapitre [15](15-the-debugger.fr.md) est consacré au débogueur.

## Un projet de plusieurs fichiers

**+** à côté de *Fichiers* montre les types de fichier possibles : une source dans chaque langage de la page, un en-tête C, une image, une carte de tuiles ([chapitre 20](20-tile-maps.fr.md)), une musique, un enregistrement, un texte, et **Autre**, dont le nom dit ce que c’est. Le nom peut contenir un dossier, comme `src/square.c`. Les dossiers apparaissent et disparaissent avec les fichiers qu’ils contiennent, et **Renommer** déplace un fichier de l’un à l’autre. Si vous tapez un nom entier, le type suit sa terminaison : `gfx/ship.png` et Entrée suffisent. Les entrées qui finissent par **…** prennent plutôt un fichier de votre ordinateur : une image, un son, ou un fichier MIDI, qui devient une musique.

La liste montre les fichiers par groupes. Les noms des dossiers n’y jouent aucun rôle, et rien ne change sur le disque :

| Groupe | Ce qu’il contient |
|---|---|
| **Programme** | sources et en-têtes, et aussi ce qu’écrit l’éditeur de textures (`ship_regions.h`, en gris) |
| **Graphismes** | images, leurs `.regions`, cartes de tuiles |
| **Son** | `.tone`, enregistrements, fichiers MIDI |
| **Données** | tout le reste : vos niveaux et vos tables |
| **Fichiers du projet** | `Makefile`, scripts de compilation, une définition de ROM en XML, textes |

Les trois premiers sont là aussi dans un projet vide, chacun avec son propre **+**, qui ne propose que ce qui lui revient, et pour Programme aussi **Autre**. Un clic sur le nom d’un groupe le replie.

Prenez un projet organisé ainsi :

```text
art/square.png
src/main.c          #include "square.h", #texture TEX_SQUARE "art/square.png"
src/square.c        définit draw_square()
src/square.h
```

Zippé et déposé sur la page, ou choisi avec **Importer…**, il devient un projet portant le nom du zip. Son journal de compilation :

```text
v32cc -g -Wall src/main.c src/square.c -o obj/game.asm --rom-xml obj/game.xml --rom-xml-ext --no-build-scripts
v32as -g obj/game.asm -o obj/game.vbin --no-build-scripts
game.v32: 147 words of program, 1 texture, 0 sounds, 2 KB, in 0.2 s
```

Les deux fichiers `.c` sont allés à un seul v32cc, qui les lie. Un fichier `.c` qu’un autre inclut par `#include` est laissé hors de la ligne de commande, parce qu’il fait déjà partie de celui-là.

Un fichier déposé seul (pas un zip) est ajouté au projet courant sous son propre nom.

> [!NOTE]
> Le débogueur connaît les fichiers source par leur nom sans le dossier. Deux fichiers appelés `util.c` dans des dossiers différents ne peuvent pas y être distingués.

## À partir de rien : une image, un fichier MIDI, un programme

Un projet n’a pas à commencer par un modèle. **Nouveau…**, le nom `ship`, et pour commencer, rien. Ensuite :

1. Le **+** de **Graphismes**. *Image* est déjà choisi ; tapez `gfx/ship` et appuyez sur Entrée. `gfx/ship.png` s’ouvre dans l’éditeur de textures, avec 64 x 64 pixels : dessinez quelque chose ([chapitre 13](13-textures.fr.md)).
2. Le **+** de **Son**, *Musique d’un fichier MIDI…*, **Choisir…**, et un fichier `.mid` à vous ; ici, c’est `CANYON.MID`, livré avec Windows 3.1. Il devient `CANYON.tone` et s’ouvre dans l’éditeur de musique, qui le joue. Déposer le `.mid` sur la page, ou **Importer…**, revient au même. Quand le projet a déjà un fichier `.tone`, on vous demande si la musique va dans un nouveau fichier ou dans celui-là, comme un morceau de plus.
3. Le **+** de **Programme**, *C*, Entrée. La première source s’appelle `main.c`. Son texte :

```c
#include "video.h"
#include "time.h"

#title "Ship"
#texture SHIP "gfx/ship.png"
#tone tunes "CANYON.tone"

void main( void )
{
    define_region_topleft( 0, 0, 63, 63 );     // region 0 of texture 0
    synth_play( tunes_main );

    while( 1 )
    {
        clear_screen( color_blue );
        select_texture( SHIP );
        select_region( 0 );
        draw_region_at( 288, 148 );
        synth_update();
        end_frame();
    }
}
```

Un morceau qui vient de MIDI s’appelle `main` ; `#tone tunes` en fait `tunes_main`. **Exécuter** :

```text
v32cc -g -Wall main.c -o obj/ship.asm --rom-xml obj/ship.xml --rom-xml-ext --no-build-scripts
v32as -g obj/ship.asm -o obj/ship.vbin --no-build-scripts
ship.v32: 10702 words of program, 1 texture, 9 sounds, 82 KB, in 0.3 s
```

## Sur votre propre ordinateur : v32emu --ide

Le programme de bureau contient le même IDE, pour travailler sur vos propres fichiers avec git et d’autres éditeurs à côté. Il ne faut ni serveur web ni réseau. Après `make && make web ide && make install`, ou avec un paquet publié :

```console
$ mkdir game && cd game && git init -q
$ cp ../v32ref/v32cc/examples/hello/hello.c main.c
$ git add . && git commit -qm "hello"
$ v32emu --ide .
The IDE is at http://127.0.0.1:23232/#key=...
```

Le navigateur s’ouvre sur le projet `game` : le dossier lui-même, pas une copie. Cela marche de la même façon dans Chrome, Firefox et Safari, qui ne savent pas tous ouvrir un dossier par eux-mêmes.

1. **Exécuter**. Le programme démarre dans la page.
2. Laissez v32emu tourner et modifiez le fichier dans un second terminal. En moins d’une seconde l’éditeur montre le rouge :

   ```console
   $ sed -i.bak 's/color_blue/color_red/' main.c && rm main.c.bak
   ```

3. Changez le texte `HELLO, WORLD` dans l’IDE. Il est enregistré pendant que vous tapez, et `git diff` montre les deux modifications.
4. **Exécuter en fenêtre**, ou Ctrl+Maj+Entrée. La cartouche démarre dans la fenêtre de v32emu, avec les manettes, les cartes mémoire et le menu du [chapitre 3](03-using-the-desktop-program.fr.md). Là, Ctrl+2 double sa taille, et Ctrl+F passe en plein écran et en revient. Changez quelque chose et recommencez : la nouvelle cartouche va dans la même fenêtre.
5. Posez un point d’arrêt sur la ligne du `print_at`. Il vaut pour **Exécuter**, dans la page. Dans la fenêtre, F9 ouvre le débogueur, où `break` en pose un ([chapitre 15](15-the-debugger.fr.md)).
6. Ctrl+C dans le terminal y met fin. Le prochain `v32emu --ide`, sans dossier, ouvre le dernier projet utilisé.

Si vous et un autre programme modifiez le même fichier en même temps, l’IDE demande lequel garder. **Ouvrir dossier…** ajoute des dossiers ; les nouveaux projets ont le leur dans `~/.local/v32emu/projects/`. Le menu de la fenêtre mène aussi à l’IDE : **L'IDE, dans le navigateur**. Les options sont dans [docs/IDE.fr.md](../docs/IDE.fr.md#sur-votre-propre-ordinateur--v32emu---ide).

## Comment l’IDE décide de ce qu’est un projet

Aucun réglage de projet ne fixe le langage. À chaque compilation, `build()` dans `ide/build.js` regarde les noms des fichiers. Les fichiers placés sous un dossier `obj/` de premier niveau sont ignorés.

**Quel fichier est le principal.** Plusieurs des règles ci-dessous ont besoin de classer les fichiers. Le rang d’un fichier dépend de son nom sans dossier ni extension, sans tenir compte de la casse :

| rang | le fichier s’appelle |
|---|---|
| 0 | comme le `<binary>` de la définition de ROM, quand le projet en a une |
| 1 | `main` |
| 2 | comme le projet |
| 3 | autrement |

Une définition de ROM est tout fichier `.xml` contenant `<rom-definition`. S’il y en a plusieurs, on utilise celle qui porte le nom du projet, sinon la première dans l’ordre alphabétique.

**Quel langage.** La première règle qui s’applique :

| # | condition | langage |
|---|---|---|
| 1 | il y a un fichier `.cs` | C# |
| 2 | il y a un fichier `.cpp`, `.cc` ou `.cxx`, et aucun fichier `.c` n’est mieux classé qu’eux tous | C++ |
| 3 | il y a un fichier `.bas` | BASIC |
| 4 | il y a un fichier `.c` | C |
| 5 | il y a un fichier `.lua`, `.p8` ou `.tic` | Lua (aussi PICO-8 et TIC-80) |
| 6 | sinon, il y a un fichier `.asm` | assembleur |
| 7 | sinon | la compilation échoue : rien à compiler |

La règle 2 a un cas qu’il est bon de connaître : avec `main.c` et `helper.cpp`, le fichier `.c` est mieux classé (1 contre 3), c’est donc un projet en C et `helper.cpp` n’est pas compilé ; une note dans le journal le dit. Avec `game.cpp` et `helper.c`, c’est un projet en C++, et le journal dit que `helper.c` n’est compilé que là où quelque chose l’inclut.

**Quels fichiers sont compilés.**

| langage | ce qui est donné au compilateur | puis |
|---|---|---|
| C# | tous les fichiers `.cs` | v32csharp, v32cc, v32as |
| C++ | tout fichier `.cpp` qu’aucun autre fichier n’inclut ; les fichiers `.c` sans `main()` passent par v32cc et sont liés | v32c++, v32cc, v32as |
| BASIC | l’unique fichier `.bas` qu’aucun autre ne nomme dans `'$INCLUDE` ; s’il y en a plusieurs, `main.bas` ou le mieux classé | V32BASIC, v32cc, v32as |
| C | tout fichier `.c` qu’aucun autre fichier `.c` n’inclut | v32cc, v32as |
| C, dialecte d’origine | seulement le fichier `.c` le mieux classé (le compilateur d’origine n’en prend qu’un) | v32cc `--stock-mode`, v32as |
| C via v32c | tout fichier `.c` qu’aucun autre fichier n’inclut | v32c, v32cc, v32as |
| Lua | l’unique programme qu’aucun `.lua` ne nomme dans `--#include` ; s’il y en a plusieurs, `main.lua` ou le mieux classé | v32lua, v32as |
| assembleur | le seul fichier `.asm`, sinon `main.asm`, sinon celui qui porte le nom du programme | v32as |

Quand BASIC ou Lua a plusieurs candidats et qu’aucun n’est `main` ni ne porte le nom du projet ou du binaire, la compilation s’arrête et demande :

```text
which file is the program? Call it main.lua, or --#include the others (a.lua, b.lua)
```

Toute carte `.tmx` est convertie avant tout cela, quel que soit le langage : chaque calque devient `obj/LAYER.vmap` et `obj/MAP/LAYER.vmap`, pour les sources qui incluent la sortie du convertisseur. `#tilemap` et ses semblables lisent le `.tmx` lui-même ([chapitre 20](20-tile-maps.fr.md)).

## Options

**Options…** montre les réglages du projet courant. Les champs qui apparaissent dépendent du langage.

| champ | effet |
|---|---|
| Nom du projet | renommer déplace les fichiers vers le nouveau nom |
| Compiler le C comme le compilateur d’origine | `v32cc --stock-mode`, un seul fichier source et ce qu’il inclut |
| Utiliser la bibliothèque C | `v32cc --hosted` |
| Compiler le C avec v32c | le C de l’ancien Unix, avec la bibliothèque C de v32c++ |
| Optimiser avec v32opt | non, `-O1`, `-O2`, `-O3` ou `-Os` : `v32opt` entre le compilateur et `v32as` (pour l’assembleur : entre le préprocesseur de `v32as` et `v32as`) |
| Autres options pour v32c, v32c++, V32BASIC, v32lua, v32csharp, v32cc, v32as, v32opt | ajoutées à la ligne de commande de cet outil ; des guillemets doubles gardent ensemble un mot contenant des espaces |
| touches de vi dans l’éditeur | les touches de l’éditeur, pour tous les projets de ce navigateur ([chapitre 12](12-editor-and-projects.fr.md#les-touches-de-vi)) |
| Supprimer ce projet | le retire avec ses fichiers ; pour un dossier ouvert, seulement l’entrée de la liste |

`-O2` et ses semblables, tapés parmi les options de v32cc, v32csharp, v32c++, V32BASIC ou v32lua, activent aussi l’optimiseur si le menu dit non (sauf si la page fige le niveau). Avec lui, les compilateurs écrivent leurs indications (`--emit-hints`), le panneau de sortie a une ligne `v32opt`, et les points d’arrêt fonctionnent toujours, dans la mesure où les lignes existent encore.

Une page peut ne montrer que certains de ces champs, les régler à l’avance ou les figer ; un champ figé est grisé ([chapitre 21](21-configuring-the-ide.fr.md#data-options-data-defaults-data-fixed)).

Les deux cases du dialecte d’origine et de v32c commencent cochées quand les fichiers de compilation le demandent (section suivante). **Enregistrer** ne mémorise une telle case que si vous l’avez changée ; sinon, ce sont toujours les fichiers de compilation qui décident.

## Ce qui est lu dans les fichiers de compilation

L’IDE n’exécute pas `make`, `Make.sh` ni `Make.bat` : un navigateur n’a ni shell ni processus. Il y lit quelques faits. Un fichier compte comme fichier de compilation quand son nom commence par `make` ou `build`, ou se termine par `.bat`, `.cmd`, `.sh` ou `.mk`, et qu’il n’est pas un fichier source d’un autre genre.

| fait | comment il est reconnu | effet |
|---|---|---|
| écrit pour le compilateur d’origine | une ligne qui exécute `compile ... .c`, dans un fichier qui ne dit jamais `v32cc` | dialecte d’origine |
| passe par v32c | le mot `v32c`, `v32c++` ou `v32cxx` hors des lignes de commentaire | le C est compilé via v32c |
| dossiers d’en-têtes | `-I DOSSIER` (sans `..`) nommant un dossier du projet | `-I` pour v32cc et v32c++ |
| d’où vient un fichier converti | une commande avec une image ou un son et `-o` dont la sortie finit par `.vtex` ou `.vsnd`, ou qui est un `...2vircon` ou un convertisseur semblable | sert à trouver les textures et les sons |
| où vont les calques d’une carte | une telle commande avec un fichier `.tmx` (`tiled2vircon level.tmx -o obj/level`) | les calques sont aussi produits dans ce dossier |

Pour le dernier, les variables définies dans le même fichier sont substituées (`set X=`, `X=`, `X ?=`, `export X=`), `\` continue une ligne, et `&&`, `||`, `;` séparent les commandes. Cette ligne d’un `Make.bat` apprend à l’IDE que le `obj\ship_all.vtex` de la définition est produit à partir de `art\ship\all.png` :

```text
png2vircon art\ship\all.png -o obj\ship_all.vtex
```

Pour les projets C++, les dossiers appelés `inc`, `include` et `src` sont parcourus à la recherche d’en-têtes, même sans aucun `-I`.

## Textures, sons et définition de ROM

Le titre, les textures et les sons d’une cartouche sont nommés à l’un de deux endroits.

1. **Dans le source** : `#title`, `#texture` et `#sound` en C, C++ et C# ; `--#title`, `--#texture`, `--#sound` en Lua ; `'$TITLE`, `TEXTURE("...")` et `SOUNDFILE("...")` en BASIC ; `%title`, `%texture`, `%sound` en assembleur. Le compilateur ou l’assembleur écrit le XML, comme il le fait en natif.
2. **Une définition de ROM** dans le projet, le fichier XML que lit `packrom`. Elle est alors utilisée à la place de ce qu’écrit le compilateur.

En natif, vous exécuteriez d’abord `png2vircon` et `wav2vircon`. Dans l’IDE, la définition peut nommer soit le fichier converti (`.vtex`, `.vsnd`), soit l’original, et l’IDE convertit. Pour chaque chemin, il cherche, dans l’ordre :

1. le chemin tel qu’il est écrit, puis le même chemin avec chaque extension d’image ou de son ;
2. la source nommée par une ligne de conversion d’un fichier de compilation ;
3. un fichier de même nom dans un autre dossier, en préférant celui dont les noms de dossiers concordent le mieux (si plusieurs concordent autant, le premier est pris et un avertissement les nomme tous) ;
4. pour `kenney_all`, un fichier unique comme `graphics/kenney/all.png`.

Les textures font au plus 1024 x 1024 pixels, un titre au plus 63 caractères, et un BIOS a exactement une texture et un son. Un fichier introuvable donne une erreur qui le nomme et dit qu’aucun fichier de compilation n’explique d’où il vient.

Les éditeurs de textures, de cartes de tuiles, de musique et de sons s’ouvrent quand vous cliquez sur un fichier `.png`, `.tmx`, `.tone` ou un fichier son. Les chapitres [13](13-textures.fr.md), [20](20-tile-maps.fr.md) et [14](14-sound.fr.md) en traitent. **Élargir** range l’émulateur pour leur laisser de la place, et les bords entre les volets, à l’intérieur des éditeurs aussi, se font glisser ; un double-clic rend la taille habituelle.

## Ouvrir dossier, Importer et Exporter

**Exporter** télécharge le projet sous la forme `NAME.zip`, non compressé. **Importer…** accepte des fichiers ou des zips ; un dossier unique enveloppant tout le zip est retiré. Déposer un dossier sur la page crée un projet à partir d’une copie de ce dossier.

**Ouvrir dossier…** travaille directement sur un répertoire de votre disque : les fichiers y sont lus et enregistrés. Avant chaque compilation, l’IDE relit ce qui a changé, vous pouvez donc éditer avec vim dans une fenêtre et appuyer sur Exécuter dans l’autre. Cela demande l’interface File System Access, qu’ont les navigateurs Chromium (Chrome, Edge) et que Firefox et Safari n’ont pas. Chez ces derniers, le bouton indique **Importer dossier…** et fait une copie, qui reste dans le navigateur jusqu’à ce que vous l’exportiez. Le navigateur redemande l’autorisation d’accès au dossier à chaque visite.

Sont laissés de côté à la lecture d’un dossier :

| | Ouvrir dossier | dossier déposé, Importer dossier |
|---|---|---|
| noms commençant par `.` ; dossiers `obj`, `bin`, `build`, `node_modules` | oui | oui |
| noms se terminant par `~` | oui | dossier déposé seulement |
| cartouches, archives, exécutables, fichiers objets, vidéos, `.pdf`, `.psd`, `.memc` | oui | non |
| fichiers de plus de 64 Mo | oui | non |

Tous les autres fichiers sont lus, quelle que soit leur extension, parce qu’un programme peut être construit à partir d’eux : un fichier de niveau `level1.lev` que nomme un `#embed`, par exemple. Un fichier d’extension inconnue qui ressemble à du texte UTF-8 s’ouvre dans l’éditeur.

Le test automatisé de l’IDE exerce Ouvrir dossier avec le système de fichiers privé du navigateur en guise de dossier sur disque, et Importer dossier avec l’interface retirée. La véritable boîte de dialogue de dossier n’a pas été essayée pour ce chapitre. Des utilisateurs signalent que l’IDE fonctionne sous Windows, et sous macOS dans Safari et Chrome ; son auteur a essayé Chromium et Firefox sous Linux.

## Le stockage et ses limites

Pour vous défaire des projets dont vous n’avez plus besoin, appuyez sur **Projets…** : il les montre tous, dit lesquels viennent des tutoriels et si vous les avez modifiés, et supprime ceux que vous cochez. Un par un, cela se fait aussi dans **Options…**.

Sans dossier ouvert, les projets résident dans **IndexedDB**, une base de données clé-valeur que le navigateur conserve sur le disque du visiteur, à l’intérieur du profil du navigateur. Ce qui sépare les données d’un site de celles d’un autre est l’**origine** : le schéma, l’hôte et le port de l’adresse de la page. Comparez avec le répertoire personnel d’un utilisateur Unix que les autres utilisateurs ne peuvent pas lire, à cette différence près : il n’existe pas de permissions plus fines que cela. Toute page d’une origine peut ouvrir toute base de données de cette origine.

À l’intérieur d’une origine, l’IDE tient une liste de projets par dossier de pages, de sorte que `/lab3/` et `/lab4/` montrent des listes différentes. C’est pour l’ordre, pas pour la protection.

| ce qui arrive | conséquence |
|---|---|
| « effacer les données du site », ou suppression du profil du navigateur | les projets disparaissent |
| fenêtre privée | certains navigateurs refusent le stockage (l’IDE le dit), d’autres le suppriment à la fermeture de la fenêtre |
| un autre ordinateur, un autre navigateur, une autre adresse pour le même serveur | une liste vide |
| disque sous pression | un navigateur peut évincer le stockage d’un site ; l’IDE ne demande pas de stockage persistant |
| quota | fixé par le navigateur, généralement une fraction du disque ; une écriture qui échoue affiche `échec de l’enregistrement` dans l’en-tête |

Exportez ce qui compte, ou travaillez dans un dossier.

> [!WARNING]
> Sur un serveur où les étudiants publient leurs propres pages sous un même nom d’hôte (`https://lab.example/~ann/` et `/~bob/` forment une seule origine), un script dans la page d’un étudiant peut lire les projets qu’un visiteur a créés dans celle d’un autre.

## Une page pour un devoir

Une page peut démarrer l’IDE avec des fichiers déjà en place :

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Lab 3</title>
<body style="margin:0">
<div data-v32ide data-project="lab3" data-files="main.c,square.h,square.c,square.png"></div>
<script src="/v32emu/ide.js"></script>
```

Les fichiers énumérés sont récupérés à côté de cette page et copiés dans le navigateur du visiteur la première fois. Dès lors, c’est la copie du visiteur qui s’ouvre : modifier les fichiers sur le serveur ne change donc pas ce que voit un étudiant qui revient. Supprimer le projet (dans Options) et recharger fait repartir de zéro ; un nouveau nom de projet dans `data-project` a le même effet pour tout le monde.

| attribut | signification |
|---|---|
| `data-project`, `data-files` | le projet de départ |
| `data-stock` | compiler ce projet dans le dialecte d’origine |
| `data-storage="NAME"` | les pages portant le même nom partagent une liste de projets |
| `data-features` | les commandes de l’émulateur, comme dans [docs/WEB.md](../docs/WEB.fr.md) ; par défaut `-open,-reload` |
| `data-bios`, `data-fixed-rng`, `data-lang` | fichier BIOS, nombres aléatoires reproductibles, langue de la page |

D’autres attributs omettent des langages, des boutons et des éditeurs, figent des options du compilateur et verrouillent des fichiers donnés : chapitre [21](21-configuring-the-ide.fr.md), avec des pages complètes.

`data-files` demande un serveur : une page ouverte depuis le disque n’a pas forcément le droit de lire les fichiers voisins. Une page peut à la place définir `window.v32files["main.c"]` avec le fichier en base64 dans un script placé avant `ide.js`, que l’IDE consulte en premier.

Pour ramasser les travaux, demandez aux étudiants d’utiliser **Exporter** et de rendre le zip.

## Essayez

1. Compilez avec `make ide`, servez `build/web`, ouvrez `ide.html` et appuyez sur Exécuter. La sortie montre deux lignes de commande et une taille ; un « Hello! » déplaçable apparaît.
2. Dans le projet `hello`, ajoutez un fichier `extra.lua` avec un texte quelconque. Exécutez. Il est toujours compilé comme du C : la règle 4 vient avant la règle 5.
3. Ajoutez `twice.cpp` contenant `int twice(int x) { return 2 * x; }`. Exécutez. Le journal ne montre toujours `v32cc` que sur `main.c`, parce que `main.c` est mieux classé. Renommez `main.c` en `start.c` : le journal commence désormais par une note disant que `start.c` n’est pas compilé, car il a son propre `main()`, et v32c++ échoue avec `no 'main' function found in twice.cpp`.
4. Créez un projet à partir du modèle assembleur, posez un point d’arrêt sur la ligne `WAIT`, exécutez et tapez `print R1` dans le débogueur. La valeur est la position x de la lettre, `0x0000013C` (316) avant qu’aucune touche ne soit enfoncée.
5. Exportez un projet, supprimez-le dans Options et importez le zip. Il revient sous le nom du zip, sans ses points d’arrêt : ceux-ci ne font pas partie des fichiers.

Précédent : [À l’intérieur de la page de l’émulateur](09-inside-the-page.fr.md) · [Sommaire](README.fr.md) · Suivant : [Dans l’IDE, les outils dans un worker](11-inside-the-ide.fr.md)
