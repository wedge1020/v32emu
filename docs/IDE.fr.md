[English](IDE.md) | [Español](IDE.es.md) | **Français**

# L’IDE

Un éditeur, `v32cc`, `v32c++`, `v32csharp`, `V32BASIC`, `v32lua`, `v32as` et `v32opt`, des éditeurs de textures, de cartes de tuiles, de musique et de sons, un empaqueteur de cartouches, l’émulateur et son débogueur dans une seule page web. Tout s’exécute dans le navigateur : pas de
programme serveur, rien à installer.

| fichier | contenu |
|---|---|
| `ide.html`, `ide.js`, `media.js` | pour un serveur web, à côté de `embed.js`. `media.js` est facultatif : voyez « Ce qui est compilé » |
| `v32ide.html` | tout dans un fichier, qui fonctionne aussi depuis le disque |

```
make ide V32CC=../v32cc V32AS=../v32as V32LUA=../v32lua V32CSHARP=../v32csharp V32CXX=../v32cxx V32BASIC=../V32BASIC V32OPT=../v32opt     # avec les options de `make web` ; v32cc et v32as compilés au préalable (make dans chacun)
```

Un IDE plus petit, ou plusieurs : voyez « Ce qui entre dans ide.js ». Une page peut proposer encore moins de choses : voyez « Ce qu’une page peut décider ».

Pour `media.js`, une fois `tools/ffmpeg-web.sh FFMPEG_SOURCE PREFIX`, puis ajoutez aussi `FFMPEG_WEB=PREFIX MEDIACONV=../MEDIAtoVIRCON`.

`v32cc`, `v32c++`, `v32csharp`, `V32BASIC`, `v32lua`, `v32as` et `v32opt` sont les sources mêmes de ces projets, compilées en WebAssembly ; ce qu’ils acceptent et produisent est donc ce que fait la
ligne de commande.

## Ce qui entre dans ide.js

`make ide` dit à la fin ce que pèse chaque partie. Avec tout, en Ko (les outils sont déjà compressés dans le fichier) :

| partie | Ko | écartée par |
|---|---|---|
| C : v32cc, sa bibliothèque et ses en-têtes | 690 | `LANGS`, s’il ne contient ni C, ni C++, ni C#, ni BASIC |
| Lua | 620 | `LANGS` |
| l’éditeur de texte, CodeMirror | 550 | |
| C++ | 450 | `LANGS` |
| C# | 260 | `LANGS` |
| l’assembleur, dont tous les langages ont besoin | 240 | |
| BASIC | 220 | `LANGS` |
| v32opt | 210 | `V32OPT=` |
| cartouches compressées : v32pack, libvorbis | 350 | `PACK=` ; `VORBIS=` ne retire que libvorbis |
| la page elle-même, le compilateur de projets | 180 | |
| le son : décodeurs et V32SYNTH | 180 | |
| les touches de vi | 120 | `WITHOUT=vi` |
| espagnol, français | 70 chacun | `WITHOUT="es fr"` |
| les éditeurs de musique, de textures, de sons et de cartes de tuiles | 85, 60, 45, 40 | `WITHOUT="tone pixels wave tiles"`, ou certains d’entre eux |
| le lecteur de tutoriels | 30 | `WITHOUT=reader` |
| la visionneuse de ce que produit une compilation | 35 | `WITHOUT=bytes` |

Cela fait 4,6 Mo, ou 2,7 Mo tels qu’un serveur web les envoie avec gzip. `LANGS="c asm" WITHOUT="tone wave" V32OPT= PACK=` donne 2,4 Mo (1,2 avec gzip), et l’assembleur seul sans rien d’autre 1,1 Mo (0,5). `embed.js`, l’émulateur, pèse
2,7 Mo de plus.

Les choix peuvent figurer dans un fichier, un pour chaque IDE distribué, avec son propre dossier. `conf/example.mk` les explique :

```
make ide CONF=conf/cs1320.mk          # LANGS = c cpp / WITHOUT = tone wave / IDEOUT = build/cs1320
```

Ce qui est écarté ici n’est pas dans le fichier. Ce qu’une page masque (plus bas) y est toujours, un seul `ide.js` sert donc des pages différentes.

## Y travailler

**Exécuter** (Ctrl+Entrée, sur Mac Cmd) compile et démarre le programme ; **Compiler** (Ctrl+B) ne fait que compiler. Les erreurs et les avertissements sont soulignés dans
le source, et listés en dessous : un clic mène à la ligne. Ctrl+F recherche, Ctrl+Espace complète : les fonctions des fichiers d’en-tête, vos propres noms, et
en assembleur les codes d’opération. Une fois que l’image a le clavier, cliquez sur le source pour le reprendre.

**Un clic à gauche d’un numéro de ligne pose un point d’arrêt.** Avec des points d’arrêt, Exécuter démarre sous le débogueur (celui de v32sim, sous l’image) ; sans eux, le
programme tourne à pleine vitesse. Là où le programme s’arrête, l’éditeur montre la ligne. F9 arrête et continue, F10 fait `next`, Maj+F10 `step`, Ctrl+F10
`finish`, dans l’éditeur aussi, et la ligne du débogueur accepte toutes ses autres commandes (`print x`, `watch`, `backtrace`...). On peut poser
et retirer des points d’arrêt pendant que le programme tourne ; il est arrêté un instant.

**Les projets** sont conservés dans le navigateur au fil de la frappe. **Exporter** donne un `.zip`, **Importer** (ou déposer des fichiers sur la page) en prend un, ou des fichiers
isolés. Le stockage d’un navigateur se perd avec « effacer les données de site », et il est différent sur chaque ordinateur : exportez ce qui compte, ou utilisez un dossier.

**Projets…** les montre tous, pour faire le ménage : cochez-les, ou laissez **Exemples** cocher ceux qui viennent des tutoriels et **Exemples non modifiés** seulement ceux qui sont restés tels quels, puis **Supprimer**. Un projet qui est un dossier de votre disque quitte seulement la liste ; le dossier reste.

**Les fichiers** se créent avec **+**, qui montre les types : une source dans chacun des langages de la page, un en-tête C, une image, une carte de tuiles, une musique, un enregistrement, un texte, et **Autre**, où le nom décide. Un nom tapé avec sa terminaison choisit lui-même le type. Ce qui finit par **…**
prend un fichier de votre ordinateur : une image, un son, ou un fichier MIDI, qui devient un fichier `.tone`. Un nom avec un dossier (`gfx/ship.png`) l’y met ; les dossiers apparaissent
et disparaissent avec les fichiers qu’ils contiennent. **Renommer** déplace un fichier de la même façon.

La liste est en groupes : **Programme** (sources, en-têtes), **Graphismes** (images, régions, cartes de tuiles), **Son**, **Données** (tout le reste) et **Fichiers du projet** (fichiers de compilation, une définition de ROM, textes). Elle suit le type de fichier, pas les dossiers, et ne déplace rien. Les trois premiers sont toujours là, chacun avec son propre **+**, pour ses seuls types ; un clic sur le nom replie le groupe.

Un fichier `.mid` déposé sur la page ou choisi avec **Importer** devient une musique : dans un fichier `.tone` à lui ou, si vous le dites, comme un morceau de plus d’un fichier déjà là.

Un fichier `.vtex` ou `.vsnd`, la forme propre à la console d’une texture et d’un son, se charge comme un autre : avec **+**, **Importer** ou en le déposant. `#texture SHIP "ship.vtex"` et `#sound HIT "hit.vsnd"` le mettent dans la cartouche octet pour octet. Un clic l’ouvre dans l’éditeur de textures ou de sons, qui l’enregistre dans ce même format.

**Ouvrir dossier** (Chrome, Edge) travaille au contraire sur un dossier de votre ordinateur : les fichiers y sont lus et enregistrés, et ce qu’un autre
éditeur a modifié entre-temps est lu avant chaque compilation. Les noms commençant par un point, et les dossiers nommés `obj`, `bin`, `build` et
`node_modules`, sont ignorés, de même que les cartouches, les archives et les programmes, et les fichiers de plus de 64 Mo. Tout le reste est lu, quelle que soit la fin de son
nom, puisque le programme peut être compilé à partir de lui. Le navigateur redemande à chaque visite.
Firefox et Safari ne permettent pas à une page de faire cela. Là, le bouton est **Importer dossier** : il fait un projet à partir d’une copie du dossier, comme le fait le dépôt d’un dossier sur la page dans
tous les navigateurs. Les changements restent dans le navigateur jusqu’à ce que vous **Exportiez**.

**Les touches de vi** : Options, *touches de vi dans l’éditeur*. C’est un choix de la personne, pour tous les projets de ce navigateur. Les modes, les déplacements, les registres, le mode visuel, `/`, `:s` et les macros sont ceux de [codemirror-vim](https://github.com/replit/codemirror-vim). De
l’IDE viennent `:w` (enregistrer), `:make` (compiler), `:run`, `:e FILE`, `:cn` et `:cp` (message suivant et précédent), et `K`, qui cherche le mot dans les tutoriels. Là où Ctrl est la touche de commande, Ctrl avec une lettre appartient à vi : Ctrl+B remonte d’une page, et
`:make` compile. Ctrl+Entrée exécute toujours. Les navigateurs gardent pour eux Ctrl+W, Ctrl+N et Ctrl+T. Les autres éditeurs, pour les images et le reste, sont comme toujours.

**Sur un serveur web**, les projets peuvent être gardés dans le dossier de chaque étudiant sur ce serveur au lieu du navigateur : `data-server`, avec le programme `v32store`. Voir [STORE.fr.md](STORE.fr.md).

## Sur votre propre ordinateur : `v32emu --ide`

```
v32emu --ide [DOSSIER...]
```

Le programme de bureau sert lui-même l’IDE et l’ouvre dans votre navigateur. Rien ne vient du réseau, et il diffère de la page web sur ces points :

- **Chaque projet est un dossier de votre disque**, dans tous les navigateurs, Firefox et Safari compris. Les dossiers nommés sur la ligne de commande sont les premiers de la liste ; sans aucun, c’est le dernier projet utilisé qui s’ouvre. **Ouvrir dossier**
  montre le dialogue du système. **Nouveau**, **Importer** et les exemples des tutoriels créent des dossiers dans `~/.local/v32emu/projects/`, ou là où le dit `ide.projects=` dans `~/.local/v32emu/settings`.
- **D’autres programmes peuvent travailler sur les mêmes fichiers.** Ce que changent git, `make` ou un autre éditeur est dans l’IDE en une seconde. Si un fichier a changé des deux côtés, l’IDE demande lequel garder.
- **Exécuter en fenêtre** (Ctrl+Maj+Entrée) démarre la cartouche dans la fenêtre de v32emu, avec vos manettes, cartes mémoire, menu et débogueur. La fois suivante, c’est dans la même fenêtre. Les points d’arrêt de l’éditeur y valent
  aussi : le débogueur est alors actif dès le début, et a les sources. Ils partent avec chaque démarrage ; pour en changer un pendant que le programme tourne, tapez `break` ou `unbreak` dans la fenêtre. Sans aucun, F9 ouvre le débogueur.

Les points d’arrêt et les options sont gardés dans `~/.local/v32emu/ide/`, pas dans le projet. D’un dossier on laisse de côté la même chose que pour une page web (plus haut), et aussi les liens qui en sortent. Un projet a au plus 5000 fichiers et 512 Mo.

Lancé dans un terminal, v32emu continue jusqu’à Ctrl+C ; sinon (depuis le menu, par exemple : **L’IDE, dans le navigateur**), il s’arrête une minute après la fermeture de sa dernière page et de sa fenêtre. Fermer seulement la fenêtre laisse l’IDE tel quel.
`--no-browser` montre seulement l’adresse, pour un autre navigateur. `--ide-port=N` choisit le port ; l’habituel est 23232, ou l’un des dix suivants. Les fichiers de l’IDE viennent de `make web ide` et font partie des paquets publiés.

Qui peut s’en servir : seuls les programmes de votre ordinateur atteignent le port, et les dossiers ne s’ouvrent qu’avec la clé de l’adresse, une autre à chaque démarrage de v32emu. L’adresse que v32emu donne au navigateur sert
une fois ; celle qu’il affiche sert tant que v32emu tourne, elle n’est donc pas à transmettre. La page atteint les dossiers de sa liste et rien d’autre, et ne peut pas en ajouter un d’elle-même. Pour une classe sur un serveur, prenez les pages web, pas ceci.

## Lire à côté du programme

**Tutoriels** ouvre un volet avec les tutoriels de [v32ref](https://github.com/wedge1020/v32ref), dans la langue de la page. Ce sont les mêmes fichiers Markdown que ceux que GitHub affiche.

- **Un exemple s’ouvre comme un projet** : cliquez sur un lien vers l’un d’eux dans le texte, ou sur son bouton sous le titre de la page. Le projet reçoit les fichiers dont le programme a besoin, et rien d’autre. Rouvert, il demande s’il faut continuer avec votre copie.
- Les listings ont **Copier**, et **Insérer**, qui le place dans votre programme à l’endroit du curseur.
- **F1** dans l’éditeur explique le mot sous le curseur : les instructions et les ports d’E/S dans la référence de l’assembleur, et les fonctions des bibliothèques Lua.
- Le volet se souvient de la page et de l’endroit. Les diagrammes sont affichés comme du texte, avec un lien vers GitHub, qui les dessine.

D’où ils viennent : `make ide V32REF=../v32ref` en met une copie dans `library/` à côté de `ide.html`, environ 12 Mo, dont une page ne charge que ce qu’on ouvre. Sans cela, et dans `v32ide.html` ouvert depuis un disque, le volet propose de les charger depuis GitHub, ou depuis un
`.zip` que `make library-zip` fabrique dans v32ref et qui reste dans le navigateur.

`#read=v32cc/07-graphics.md` après l’adresse de la page ouvre un chapitre, et `#open=v32cc/examples/hello/hello.c` un exemple, pour que d’autres pages puissent pointer vers eux.

**Vos propres pages** fonctionnent de la même façon : `data-library="FOLDER/"` désigne un dossier avec des fichiers Markdown et un `library.json`. Celui-ci suffit pour un cours :

```json
{ "format": 1, "name": "CS 1320", "languages": ["en"],
  "shelves": [{ "dir": "", "kind": "", "title": { "en": "Labs" }, "pages": [{ "file": "lab1.md", "title": { "en": "Lab 1" } }] }],
  "projects": { "lab1/main.c": { "name": "lab1", "root": "lab1", "main": "main.c", "files": ["main.c", "ball.png"] } } }
```

Un lien vers `lab1/main.c` dans `lab1.md` ouvre alors ce projet. `tools/library.py` de v32ref décrit le format en entier. Le dossier peut se trouver sur un autre serveur, si celui-ci le permet (CORS ; GitHub Pages le permet). Le HTML des pages est affiché comme du texte, sauf quelques balises simples.

## Ce qui est compilé

- **C** : tous les fichiers `.c` du projet, ensemble (`v32cc -g -Wall`). Avec *Compiler le C comme le compilateur d’origine* (Options), c’est
  `main.c`, ou l’unique fichier `.c`, et ce qu’il inclut, dans le dialecte d’origine. *Utiliser la bibliothèque C* est le mode hébergé (*hosted*) de `v32cc`.
- **C++** : un projet avec des fichiers `.cpp` passe par `v32c++ -g`, tous ceux qu’aucun autre n’inclut étant compilés ensemble, puis par `v32cc` et `v32as`. Les fichiers d’en-tête `<v32/...>` y sont, et les dossiers
  nommés `inc`, `include` et `src` sont explorés pour les vôtres. Les fichiers `.c` à côté des fichiers `.cpp` sont compilés par `v32cc` et
  réunis avec eux, dans la mesure où le programme s’en sert ; un en-tête n’a besoin de rien de spécial pour cela. Un fichier qui ne se compile pas arrête la compilation et montre ses erreurs, même si rien ne l’appelle. Un fichier `.c` qui a son propre `main()` reste dehors. *Compiler le C avec v32c* (Options) prend de la même façon le C de l’ancien Unix, avec la bibliothèque C de v32c++.
- **Objets et bibliothèques** : les fichiers `.v32o` et les bibliothèques `.v32a` du projet sont liés avec le C et le C++. Ceux de `v32cc` (`v32cc -c`, `v32cc --archive`) servent aux deux ; pour un programme C++, compilez-les avec `--target-compat=v32cxx`. Une bibliothèque de
  `v32c++` ou de `v32c` (`--mklib`) est une liste de fichiers source, qui doivent se trouver dans le projet là où elle le dit. D’une bibliothèque n’entre que ce dont le programme a besoin. Un objet à côté de sa source (`calc.v32o`, `calc.c`) n’est pas utilisé : la source est recompilée. Le
  dialecte d’origine n’a ni les uns ni les autres.
- **BASIC** : un projet avec des fichiers `.bas` passe par `V32BASIC -g`, `v32cc` et `v32as`. Le programme est `main.bas`, ou le seul fichier qu’aucun autre ne nomme dans `'$INCLUDE`.
- **C#** : un projet avec des fichiers `.cs` passe par `v32csharp -g`, tous ensemble, puis par `v32cc` et `v32as`. `--exceptions`, `--alloc=gc` et les options du même genre
  se mettent dans Options.
- **Lua** : un projet avec des fichiers `.lua` et rien de ce qui précède passe par `v32lua -g`. Le programme est `main.lua`, ou le seul fichier qu’aucun autre
  ne nomme dans `--#include`. `--#texture`, `--#sound`, `--#tilemap` et `--#tone` fonctionnent comme sur la ligne de commande ; les autres options (`--int`, `--gc arena`...)
  se mettent dans Options. Les cartouches PICO-8 (`.p8`) et TIC-80 (`.tic`, ou Lua) sont compilées elles aussi.
- **Assembleur** : un projet sans rien de tout cela est assemblé à partir de `main.asm`, ou de l’unique `.asm`.
- **Textures et sons** : les lignes `#title`, `#texture` et `#sound` du source, ou un fichier XML `<rom-definition>` dans le projet, qui est alors
  utilisé comme le ferait `packrom`. Les `.png` et `.wav` sont convertis comme le font `png2vircon` et `wav2vircon`. L’IDE lit par lui-même les WAV
  de tous les types courants (8 à 64 bits, flottants, A-law, u-law, ADPCM, toute fréquence d’échantillonnage, plus de deux canaux), les AIFF, MP3, Ogg Vorbis et FLAC, de sorte
  que les échantillons sont les mêmes dans tous les navigateurs. Opus, M4A, Windows Media, AU et VOC, ainsi que les images autres que PNG (JPEG,
  GIF, BMP, WebP, TGA, TIFF, PCX...), passent par **MEDIAtoVIRCON**, dans `media.js` (1,4 Mo), qu’une page charge quand un projet en a besoin pour la première fois. Sans ce fichier, on s’adresse au
  navigateur, et tous les navigateurs ne les connaissent pas tous.
- **Optimisation** : *Optimiser avec v32opt*, dans Options, place `v32opt` entre le compilateur et `v32as`, au niveau qui y est choisi ; les compilateurs écrivent alors leurs indications pour lui (`--emit-hints`). `-O2` et
  les options semblables tapées parmi les options d’un compilateur veulent dire la même chose. Les points d’arrêt, l’exécution pas à pas et les variables fonctionnent aussi dans le programme optimisé, dans la mesure où les lignes existent encore. Les scripts de compilation de la ligne de commande produisent les deux
  cartouches, `NAME.v32` et `NAMEOpt.v32` ; l’IDE produit celle que vous avez choisie.
  Un projet en assembleur est optimisé lui aussi si vous choisissez un niveau : `v32as` l’assemble tel qu’il est écrit, pour ses messages, puis développe ses macros (`v32as -E --keep-locals`) pour `v32opt`. N’attendez pas beaucoup d’un code écrit à la main. Seules les routines
  nommées `__function_NOM` sont supprimées ou mises à la place de leurs appels, et un programme qui mesure ses propres cycles, calcule des adresses de code ou se modifie lui-même peut se comporter autrement.
- **Cartes de tuiles** : `#tilemap` et ses équivalents nomment un calque d’un fichier `.tmx` (voir plus bas). Pour les lignes `embedded` et `datafile`, chaque calque est aussi là tel que `tiled2vircon` l’écrit : `obj/LAYER.vmap`, le
  dossier qu’un fichier de compilation du projet donne à `tiled2vircon`, et `obj/MAP/LAYER.vmap`, qui tient séparé ce que plusieurs cartes appellent du même nom.
- **Le même nom dans plusieurs dossiers** (`a/ball.png`, `b/ball.png`) : les sources qui nomment les fichiers (`#texture A "a/ball.png"`) obtiennent toujours les bons. Une `<rom-definition>` qui dit seulement `obj/ball.vtex` convient aux deux. Ce sont alors
  les lignes de conversion du `Make.bat`, `Make.sh` ou `Makefile` du projet qui décident (elles sont lues, pas exécutées), et s’il n’y en a aucune, l’IDE prend le premier et avertit, en nommant les autres.
- Les Makefiles et les scripts de compilation ne sont pas exécutés, mais certaines choses sont lues dans `Make.bat`, `Make.sh` et `Makefile` : à partir de quel fichier une texture ou un son de la définition de ROM est
  converti (`png2vircon art\ship\all.png -o obj\ship_all.vtex`), et si le C est compilé avec le `compile` d’origine, dont le dialecte est alors utilisé,
  ou avec `v32c` ; ainsi que les dossiers donnés avec `-I`.

Si un fichier `.c` porte le nom du programme (`main.c`) et qu’aucun fichier `.cpp` ne le porte, le projet est un projet C, et ses fichiers `.cpp` ne sont pas compilés.

Le débogueur connaît les fichiers par leur nom sans leur dossier : deux fichiers de même nom dans des dossiers différents n’en font qu’un pour lui.

## Une carte mémoire dans le projet
Sans elle, le navigateur garde une carte pour chaque projet, et le programme retrouve ce qu’il a écrit la dernière fois. Un fichier `.memc` dans le projet change cela : **chaque
exécution commence avec une copie de ce fichier**, toujours la même. C’est utile pour un programme qui a besoin de données enregistrées pour être essayé, ou pour un devoir qui en fournit.

- **Carte vers le projet**, sous l’image, met dans le projet la carte telle que le programme l’a laissée. S’il y en a déjà une, une question est posée d’abord.
- **+**, Carte mémoire en fait une vide ; Importer en prend une dans un fichier, de v32sim aussi. S’il y en a plusieurs, celle qui porte le nom de la cartouche compte, sinon la première par nom.
- Ce que le programme écrit reste dans l’émulateur. Le fichier ne change qu’avec Carte vers le projet, et la carte que garde le navigateur n’est pas touchée.
- **Exécuter en fenêtre** emporte aussi une copie. Carte vers le projet ne fonctionne qu’avec l’émulateur de la page.
- `data-readonly="*.memc"` empêche les visiteurs d’une page de la remplacer.

## Ce que produit une compilation : l’assembleur, le binaire, la cartouche

Options, *Montrer ce que produit une compilation*, ajoute un groupe **Produits** sous les fichiers. Il est désactivé tant que personne ne l’active : c’est un choix de la personne, pour tous les projets de ce navigateur. Après une compilation, le groupe contient la cartouche (`game.v32`), le binaire (`obj/game.vbin`),
l’assembleur écrit par le compilateur (aussi le C qu’écrivent `v32c++`, `v32csharp` et `V32BASIC`, et l’assembleur avant v32opt), les images et les sons convertis (`.vtex`, `.vsnd`), les couches des cartes de tuiles (`.vmap`), la définition de ROM et les fichiers de débogage. On peut les lire et les enregistrer
(**Enregistrer une copie**), pas les modifier. Ce ne sont pas des fichiers du projet : ils ne sont pas exportés, ils ne sont pas écrits dans un dossier, et la compilation suivante les remplace. Si une compilation échoue en route, ce qui a été produit jusque-là est présent, et une erreur dans l’assembleur produit l’ouvre à la ligne.

Le texte s’ouvre dans l’éditeur. `.v32`, `.vbin`, `.vtex`, `.vsnd` et `.vmap` s’ouvrent dans une visionneuse qui les montre mot par mot, à la manière de `v32ls` et de `v32cat` :

- **Les sections**, en haut, chacune avec sa place et sa taille ; un clic y mène. Les en-têtes sont montrés champ par champ.
- **Positions** : *dans le fichier*, depuis son premier mot ; *dans la section*, depuis le premier mot de son propre en-tête (`V32-VBIN` est à 0) ; *dans la mémoire de la console* : le programme à `0x20000000` (un BIOS à `0x10000000`), une carte mémoire à `0x30000000`. Les en-têtes ne sont dans aucune mémoire et portent un tiret. Les textures et
  les sons n’ont pas d’adresse sur le bus du processeur ; ils sont donc désignés par leur numéro : `T0+000010` est le dix-septième pixel de la texture 0, `S2+000000` le premier échantillon du son 2. Les positions comptent des mots, comme la console ; la ligne du bas dit aussi quel octet du fichier c’est.
- **Afficher** : *mots*, comme le processeur les lit, ou *octets* dans l’ordre du fichier.
- **Couleurs** : les instructions en bleu, leurs valeurs immédiates en orange, les données en blanc, les en-têtes en violet, et les canaux des pixels et des sons dans leurs propres couleurs.
- **Instructions** : une par ligne, avec les noms des fonctions et des variables et la ligne du code source. Un fichier ne dit pas quels mots sont des instructions. La visionneuse suit le programme depuis son début et depuis les fonctions que liste `v32as -g` ; ce qu’elle n’atteint pas est montré comme données.
- **Un clic sur un mot** dit en bas où il se trouve dans chaque façon de compter, et ce qu’il est : nombre, float, caractère, les champs d’une instruction en binaire, la place et la couleur d’un pixel, l’instant d’un échantillon. Le bouton portant un fichier et une ligne mène au code source. Maj+clic, ou Maj avec les flèches, marque davantage.
- **Aller à** : une position telle qu’affichée en ce moment, en hexadécimal ; un intervalle (`20-2F`), qui est marqué ; ou un nom (`main`).

Avec l’option activée, un `.v32` ou `.vbin` mis dans le projet avec **Importer**, et tout autre fichier qui n’est pas du texte et n’a pas d’éditeur, s’ouvre aussi dans la visionneuse.

## Les volets

Faites glisser les bords pour donner plus ou moins de place à un volet : entre les fichiers, l’éditeur, la sortie et l’émulateur, et dans les éditeurs de
textures, de cartes de tuiles et de musique entre le travail et ses outils (à côté, ou dessous quand l’éditeur est étroit). Un double-clic rend la taille
habituelle. Au clavier : Tab jusqu’à un bord, puis les flèches (avec Maj, par plus grands pas), et Entrée pour la taille habituelle. Le navigateur retient
les tailles, pour tous les projets. Dans une fenêtre de moins de 1000 pixels de large, les volets sont l’un sous l’autre, et il ne reste que les bords
à l’intérieur des éditeurs.

## Les images et leurs régions

Un clic sur un fichier `.png` l’ouvre dans l’éditeur de textures ; **+** avec un nom finissant par `.png` en crée un nouveau. **Élargir** range
l’émulateur pour faire de la place, jusqu’au prochain Exécuter. Les bords entre les volets se [déplacent](#les-volets). Les images sont enregistrées à l’identique, couleur des pixels transparents comprise.

| outil | touche | |
|---|---|---|
| crayon, gomme, ligne, rectangle, ellipse | B E L R O | Maj : droit ou carré. Le bouton droit dessine avec la seconde couleur |
| remplissage, pipette | F, I | Alt+clic prélève avec n’importe quel outil |
| sélection | S | glissez l’intérieur pour la déplacer, avec Ctrl pour copier ; flèches, Suppr, Ctrl+A, C, X, V. Retourner et pivoter agissent sur elle, sinon sur l’image |
| régions | G | voir plus bas |
| affichage | + - molette, Espace+glisser | X échange les couleurs, Ctrl+Z et Ctrl+Y annulent et rétablissent |

**Les régions** sont ce que le GPU dessine d’une texture. Faites glisser sur l’image pour en créer une, faites glisser ses bords, et faites glisser sa croix, le point d’ancrage (*hotspot*).
**Trouver les sprites** en crée une pour chaque dessin séparé, **Découper en tuiles** une pour chaque tuile. L’ordre de la liste donne les numéros, et la petite image
joue une animation à partir de la région sélectionnée.

Elles sont conservées dans `NAME.regions`, un fichier texte avec une région par ligne. De là vient `NAME_regions.h` (`.hpp` dans un projet C++, `.cs` dans un projet C#, `.bi` dans un projet BASIC, `.lua` dans un projet Lua, `.inc` dans un projet assembleur),
réécrit à chaque changement :

```c
#include "ship_regions.h"

define_regions_ship( TEX_SHIP );        // une fois, au début
select_region( SHIP_WALK_1 );           // les noms venant de l'éditeur
```

Ce sont des fichiers ordinaires du projet, la ligne de commande le compile donc de la même façon.

## Cartouches compressées

Les Options ont à la fin une partie **Avancé** : la cartouche peut être compressée avec le `v32pack` de v32sim (son `docs/PACKED-ROM.md`). **Obtenir .v32z** apparaît alors à côté d’**Obtenir .v32**. La construction elle-même donne la cartouche ordinaire, comme avant.

| choix | |
|---|---|
| sans perte | la console voit la même cartouche, octet pour octet |
| avec perte, QOA | les sons longs prennent environ un cinquième. Un son qui aurait moins de décibels que vous n’en permettez (20) reste sans perte |
| avec perte, Ogg Vorbis | les sons longs prennent environ un dixième. La qualité va de -1 à 10 (4). Seulement dans un IDE fait avec libvorbis, ce que fait `make ide` sauf avec `VORBIS=` |

Les deux formes avec perte ne touchent pas aux sons de moins de 5 secondes ; ce nombre aussi peut être changé. **Exécuter joue aussi la version compressée** sert à entendre ce qui en reste. v32emu et v32sim jouent une telle cartouche ; les autres émulateurs ont besoin du `.v32`. Une page faite pour un `.v32z` ([WEB.fr.md](WEB.fr.md)) montre un petit plus au logo V32 de son écran d’accueil.

## Quelle version est-ce ?

La version de l’IDE est sous les fichiers. Un clic montre celles des outils qu’il contient et permet de copier la liste, pour signaler un problème. Il est dit aussi quand le `embed.js` à côté de `ide.js` est d’une autre version.

## Cartes de tuiles : les fichiers `.tmx`

Un fichier `.tmx` est une carte de [Tiled](https://www.mapeditor.org), et s’ouvre dans un éditeur à part ; **+** avec un nom finissant par `.tmx` en crée une de 40 x 23 tuiles. Choisissez l’image qui contient
les tuiles, côte à côte, et leur taille ; cliquez sur une tuile, ou faites glisser sur plusieurs, et peignez.

| | | |
|---|---|---|
| pinceau, gomme, remplissage, rectangle | B E F R | avec la tuile ou le bloc de tuiles choisi |
| sélection | S | Suppr la vide ; Ctrl+C, Ctrl+X et Ctrl+V en font un pinceau |
| prélèvement | I, ou le bouton droit | prend une tuile sur la carte, ou plusieurs en faisant glisser |
| affichage | + - molette, H, Espace+glisser | **Numéros** montre ce que lit le programme |

Les calques sont listés comme ils sont empilés, celui du dessus en premier ; ceux qui sont au-dessus de celui qu’on peint sont affichés en pâle. **Taille…** change la taille de la carte, et Ctrl+Z annule cela aussi. Au bas du panneau se trouve la ligne qui fait entrer le
calque dans le programme, dans le langage du projet :

| | | une tuile |
|---|---|---|
| C, C++ | `#tilemap LEVEL "level.tmx" "Walls"` | `LEVEL[y][x]` |
| C#  | `#tilemap level "level.tmx" "Walls"` | `level[y, x]` |
| BASIC | `TILEMAP level, "level.tmx", "Walls"` | `level(y, x)` |
| Lua | `--#tilemap LEVEL "level.tmx" "Walls"` | `tilemap.get(LEVEL, x, y)` |
| assembleur | `%tilemap _level "level.tmx" "Walls"` | l’étiquette `_level`, ligne par ligne |

(En assembleur, les noms commencent par `_`, comme toutes les étiquettes, et la ligne se place avant le code qui utilise ses constantes, derrière un saut qui la contourne.)

Sans nom de calque, c’est le premier calque de la carte. `LEVEL_WIDTH`, `LEVEL_HEIGHT` (en tuiles), `LEVEL_TILE_WIDTH` et `LEVEL_TILE_HEIGHT` (en pixels) viennent avec. Les outils lisent eux-mêmes le `.tmx`, sur la ligne de commande
aussi. Dans le dialecte du compilateur d’origine, la ligne est un tableau `embedded` du `.vmap`, que `tiled2vircon` produit sur la ligne de commande.

Les numéros sont ceux de `tiled2vircon` : les tuiles se comptent à partir de 0, et une case vide vaut 0 elle aussi. Laissez donc vide la première tuile de l’image. Les tuiles retournées dans Tiled sont affichées retournées, mais le programme ne reçoit que leur numéro.
Tout le reste de ce que Tiled garde dans le fichier (objets, propriétés, groupes, autres jeux de tuiles) reste tel quel. Les calques peuvent être enregistrés en CSV, en XML ou en Base64, sans compression, en zlib ou en gzip ; ce qui est modifié ici est écrit en CSV. Les cartes infinies et
Zstandard ne sont pas lus.

### Cartes déjà converties : `.vmap`

Un `.vmap` est ce que `tiled2vircon` fait d’un calque : les numéros des tuiles, et rien d’autre. Il s’ouvre dans le même éditeur. Comme il ne dit pas sa largeur, celle-ci vient de la ligne du programme qui le nomme, sinon du `.tmx` qui a un
calque de ce nom, sinon elle est estimée ; le panneau a une liste pour en choisir une autre. L’image ne sert qu’à le voir : celle qui a été choisie est gardée avec le projet dans ce navigateur, pas dans le fichier. Un `.vmap` n’a pas de calques,
et peindre réécrit les numéros. S’il contient des nombres qui ne sont pas des tuiles, comme -1, il s’ouvre dans la visionneuse.

Sa ligne porte la taille, la largeur d’abord : `#tilemap GROUND "ground.vmap" 40 23`, en BASIC `TILEMAP ground, "ground.vmap", 40, 23`, et de même dans les autres langages. La hauteur peut être omise, mais elle est vérifiée si elle est là, et
une largeur fausse se remarque alors. `GROUND_WIDTH` et `GROUND_HEIGHT` viennent avec ; la taille d’une tuile, non. Si la carte change de taille dans l’éditeur, changez aussi la ligne. Les calques des `.tmx` du projet peuvent aussi être nommés
ainsi (`"obj/ground.vmap"`), mais nommer le `.tmx` est plus simple.

## Musique et effets : les fichiers `.tone`

Un clic sur un fichier `.tone` ouvre l’éditeur de musique ; **+** avec un nom finissant par `.tone` crée un petit morceau pour commencer. Ce sont des fichiers V32SYNTH, pour `#tone`, `--#tone`
et `%tone`, et ce qu’on entend est ce que produit `v32tone render` ; sur la console, les mêmes notes en diffèrent d’au plus quelques pas sur 65 536.

- Les morceaux, les effets et les instruments sont listés à gauche. Un instrument a son onde, son enveloppe, son vibrato, son glissando et son arpège, et un clavier pour l’essayer (aussi Z S X D C... et Q 2 W 3 E...).
- Un morceau est un **piano roll** ou le texte **MML** de ses canaux. Dans le piano roll, cliquez pour ajouter une note, faites-la glisser pour la déplacer, faites glisser sa fin pour sa durée. Un canal avec des répétitions ou
  d’autres éléments qui n’ont pas leur place dans un piano roll est d’abord développé, après vous l’avoir demandé.
- Seules les lignes qui changent sont écrites ; les commentaires et les espacements restent. **Texte** ouvre le fichier sous forme de texte, un clic dans la liste ramène l’éditeur.
- **Importer MIDI** fait un morceau à partir d’un fichier `.mid`, **Exporter en WAV** en synthétise un. Un morceau joue 8 notes à la fois ; l’éditeur prévient quand un fichier MIDI en a davantage, et des commentaires dans le fichier disent ce qui manque de chaque canal.

## Sons enregistrés

Les `.wav` et les autres fichiers son s’ouvrent dans l’éditeur de sons : sélectionnez en faisant glisser, puis rognez, coupez et collez, faites un fondu, changez le volume ou la vitesse, inversez, passez en mono. **Enregistrer** utilise le
microphone (les pages d’un serveur ont besoin de https). **Boucler ici** donne le code des points de boucle pour la sélection. Un `.wav` modifié est enregistré en stéréo 16 bits à 44100 Hz ; un `.mp3` ou un autre
type modifié reste tel quel, et le résultat est un nouveau `.wav`.

## Une page pour un devoir

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Lab 3</title>
<body style="margin:0">
<div data-v32ide data-project="lab3" data-files="main.c,ball.png,bounce.wav"></div>
<script src="/v32emu/ide.js"></script>
```

Les fichiers sont cherchés à côté de cette page et copiés la première fois dans le navigateur du visiteur ; ensuite, c’est la copie du visiteur
qui est ouverte. Supprimer le projet (Options) et recharger la page recommence à zéro. Le dossier de la page a sa propre liste de projets.

| attribut | |
|---|---|
| `data-project="NAME"`, `data-files="LIST"` | le projet de départ |
| `data-stock` | ce projet est compilé dans le dialecte du compilateur d’origine |
| `data-storage="NAME"` | les pages de même nom partagent leurs projets, au lieu de celles d’un même dossier |
| `data-features="LIST"` | les commandes de l’émulateur, comme dans [WEB.fr.md](WEB.fr.md) (par défaut `-open,-reload`) |
| `data-library="FOLDER/"`, `data-read="PAGE"` | où sont les tutoriels, et leur page ouverte pour un nouveau visiteur : voyez « Lire à côté du programme » |
| `data-open="PROGRAM"` | l’exemple des tutoriels avec lequel un nouveau visiteur commence, `v32cc/examples/hello/hello.c`, à la place d’un modèle |
| `data-languages`, `data-options` et d’autres | voyez la section suivante |
| `data-bios="FILE"`, `data-fixed-rng[="N"]`, `data-lang="LL"` | comme dans WEB.fr.md |

`ide.js` trouve `embed.js` dans son propre dossier. Les projets appartiennent à l’adresse web sur laquelle se trouve la *page*. Sur un même serveur, les pages de différentes personnes
partagent cette adresse, un script d’une page pourrait donc lire les projets créés dans une autre, comme avec toute forme de stockage du navigateur.

## Ce qu’une page peut décider

Par défaut, tout est ouvert. Ces attributs du même `<div>` retirent des choses, les fixent ou en ajoutent :

| attribut | |
|---|---|
| `data-languages="c,asm"` | les langages de cette page, parmi `c`, `cpp`, `cs`, `bas`, `lua`, `asm`. Le premier est celui avec lequel un nouveau visiteur commence. On ne peut pas créer de fichiers des autres, et les projets écrits dans ceux-ci ne sont pas compilés |
| `data-templates="c,lab3.zip"` | ce que propose **Nouveau…** : des noms de points de départ intégrés (`c`, `sprite`, `map`, `cxx`, `cs`, `bas`, `lua`, `luasprite`, `asm`), et des fichiers `.zip` à côté de la page, affichés sous leur nom. Le premier est celui avec lequel un nouveau visiteur commence |
| `data-actions="-import,-folder"` | les boutons : `projects` (la liste), `new`, `import`, `folder`, `export`, `options`, `get` (la cartouche), `build`, `add`, `rename`, `delete`, `wide`, `log` (la sortie des outils), `read` (les tutoriels) et `about` (la version) |
| `data-editors="pixels,tiles"` | les éditeurs : `pixels`, `tiles`, `tone`, `wave`. Un fichier dont l’éditeur est écarté s’ouvre comme du texte, ou est seulement affiché |
| `data-options="optimize,cc"` | ce que montre Options : `name`, `delete`, `stock`, `hosted`, `v32c`, `optimize`, `pack`, `vi`, `products` (ce que produit une compilation), et les lignes d’options `cc`, `cxx`, `bas`, `lua`, `cs`, `as`, `opt` |
| `data-defaults='{"hosted":true}'` | comment un nouveau projet est réglé, avec les mêmes noms |
| `data-fixed='{"cc":"-Wextra","optimize":"-O2"}'` | comment tout projet est compilé, quoi qu’on ait choisi auparavant. Options les montre grisés, ou pas du tout si `data-options` les écarte |
| `data-readonly="given.*,lib/*"` | des fichiers qu’on peut lire ici, mais ni modifier, ni renommer, ni supprimer |
| `data-features="LIST"` | les commandes propres à l’émulateur, comme dans [WEB.fr.md](WEB.fr.md) |

Une liste donne soit ce qu’il doit y avoir (`"c,asm"`), soit, avec un signe moins devant chaque élément, ce qui est écarté (`"-cs,-bas"`) ; une liste vide écarte tout (sauf pour `data-features` : vide, c’est sa valeur par défaut). Écarter `debugger` de `data-features` supprime aussi les points d’arrêt. `data-options` et `data-fixed` sont indépendants : une page peut fixer `cc` sans le mentionner. Pour
`data-defaults` et `data-fixed`, `stock`, `hosted`, `v32c`, `vi` et `products` valent `true` ou `false`, `main` est le fichier qui est le programme quand il y en a plusieurs, `optimize` vaut `""`, `"-O1"`, `"-O2"`, `"-O3"` ou `"-Os"`, et les autres sont du texte. `pack` vaut `""`, `"lossless"`, `"qoa"` ou `"vorbis"` ; l’accompagnent les nombres `packq` (qualité), `packleast` (décibels) et `packfrom` (secondes), et `packrun`, `true` ou `false`.

Trois pages à partir d’un seul `ide.js` :

```html
<!-- cours au niveau machine : assembleur seul, pas d’optimiseur, le débogueur et rien qui distraie -->
<div data-v32ide data-languages="asm" data-options="name,delete" data-actions="-folder,-get" data-editors=""></div>

<!-- semaine 5 : le squelette est fourni, son en-tête ne peut pas être modifié, les avertissements sont activés pour tous -->
<div data-v32ide data-languages="c" data-project="week5" data-files="main.c,week5.h,tiles.png,level.tmx"
     data-readonly="week5.h" data-fixed='{"cc":"-Wall -Wextra","hosted":false}' data-options="optimize"></div>

<!-- un atelier libre : tous les langages, nos points de départ d’abord, optimisé sauf si quelqu’un le désactive -->
<div data-v32ide data-templates="platformer.zip,shooter.zip,c,cxx,lua,bas" data-defaults='{"optimize":"-O2"}'></div>
```

Cela rend une page plus simple ; cela ne la rend pas sûre. Tout s’exécute dans le navigateur du visiteur : qui le veut peut ouvrir les outils du navigateur ou une autre copie de l’IDE. Ce qui est rendu doit être compilé et vérifié de nouveau de
votre côté.

## À l’intérieur

`ide/build.js` fabrique une cartouche à partir d’un ensemble de fichiers et ne connaît aucune page (`tests/ide.js` l’exécute dans Node) ; `ide/worker.js` l’exécute hors du thread de la page ;
`ide/panes.js` contient les bords qui se déplacent ; `ide/bytes.js` est la visionneuse de ce que produit une compilation, avec le désassembleur ; `ide/reader.js` est le volet des tutoriels et `ide/markdown.js` ce qui les transforme en HTML ; `ide/pixels.js`, `ide/tiles.js`, `ide/tone.js` et `ide/wave.js` sont les éditeurs de textures, de cartes de tuiles, de musique et de sons, sans dépendances ; `ide/tmx.js` lit et écrit les fichiers de Tiled ; `ide/audio.js` et
`ide/audio/` décodent les sons et exécutent V32SYNTH en WebAssembly ; `ide/editor.mjs` est CodeMirror 6, assemblé par `tools/editor.sh` dans le `editor.js` versionné, avec les touches de vi à part dans `vi.js` ; `ide/ide.js` est la page. Elle pilote l’émulateur par
`window.v32emu` (fin de `web/page.js`), que d’autres pages peuvent aussi utiliser.
