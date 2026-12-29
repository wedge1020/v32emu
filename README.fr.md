[English](README.md) | [Español](README.es.md) | **Français**

# v32emu

Un émulateur Vircon32 pour l’ordinateur de bureau (Linux, macOS, Windows, OpenBSD) et le navigateur web, sur SDL3.
La console elle-même est `v32core`, la bibliothèque qui se trouve dans le `core/` de v32sim ; elle se comporte donc comme v32sim.

**Essayez-le :** [wedge1020.github.io/v32emu](https://wedge1020.github.io/v32emu/), l’émulateur, et [son IDE](https://wedge1020.github.io/v32emu/ide.html) ; ou [l’IDE avec un tutoriel pour chaque langage](https://wedge1020.github.io/v32ref/).

**État : les phases 1 à 7 du plan.** Il joue des cartouches en natif et dans un navigateur, avec le clavier et la souris de v32io,
les périphériques de stockage et série de v32dev, et le débogueur de v32sim. Un **IDE** s’exécute dans le navigateur, pour le C, le C++, le C#, le BASIC, le Lua et l’assembleur, avec v32opt et des éditeurs de textures, de cartes de tuiles, de musique et de sons :
[docs/IDE.fr.md](docs/IDE.fr.md). Le programme et les pages parlent anglais, espagnol et français. L’IDE peut afficher les tutoriels de v32ref à côté du programme. **`v32emu --ide`** ouvre le même IDE depuis le programme de bureau, sur des dossiers de votre disque. Voyez « Ce qui a été testé » pour savoir ce qui a été exécuté et où.

**[Le tutoriel](tutorial/README.fr.md)** explique tout depuis le début : la compilation, l’hébergement pour une classe, le fonctionnement interne de la partie web et de l’IDE, et la façon d’y ajouter un langage.

## L’obtenir

[Les publications](https://github.com/wedge1020/v32emu/releases) ont un zip pour chaque système. Décompressez-le dans le dossier de vos v32tools (`/usr/local/Vircon32/v32tools`, ou `C:\Program Files\Vircon32\v32tools` sous Windows), ou n’importe où ailleurs : `v32emu` ne demande rien à installer, et trouve le
BIOS de l’émulateur d’origine s’il est là. `v32emu-VERSION-web.zip` est un dossier pour un serveur web, avec la page de l’émulateur, l’IDE et les tutoriels.

## Compilation

Il faut un arbre de sources de v32sim, version 20261226 ou ultérieure : dans `v32sim/` (un sous-module git convient bien), à côté, ou avec `V32SIM=DIR`.

```
git submodule add https://github.com/wedge1020/v32sim      # une fois, dans le dépôt
git clone --recurse-submodules ...                         # pour tout le monde ensuite
```

```
make                        # build/native/v32emu, v32emu-headless      (SDL3 par pkg-config, ou SDL3=PREFIX)
make headless               # seulement le programme de test : pas besoin de SDL
sudo make sysinstall        # pour tout le monde : /usr/local/bin et /usr/local/Vircon32/v32tools/v32emu/
make install                # ou pour vous seulement : ~/bin et ~/.local/lib/v32emu/
make test                   # un test court qui n’a besoin de rien d’autre
make dist                   # un zip comme ceux des publications
make release-build          # le paquet de ce système du début à la fin, testé, comme le fait le workflow de publication
make release-build TARGET=all   # les paquets pour Windows et Linux, compilés ici avec Zig (docs/BUILD.fr.md)
make dist-all archive       # tous les paquets que cet ordinateur peut faire (web et IDE, macOS sur un Mac, Windows, Linux), et tous à côté de ce dossier (docs/BUILD.fr.md)
cmake -S . -B build/cmake && cmake --build build/cmake     # les programmes avec CMake (docs/BUILD.fr.md)

make sdl3-web               # une fois : SDL3 pour le web, avec Emscripten, dans ~/sdl3-web (SDL3_WEB=PRÉFIXE : ailleurs). La SDL3 de Homebrew ou du système ne convient pas
make web                    # build/web/
```

`build/web/v32emu.html` est l’émulateur entier en un seul fichier, qu’on peut ouvrir depuis le disque. `index.html` et `embed.js` sont destinés à un
serveur web. **Des pages pour une seule cartouche, des pages avec moins de commandes, un seul émulateur pour les pages de nombreuses personnes :
[docs/WEB.fr.md](docs/WEB.fr.md)**, et `tools/v32page.py` les fabrique.

```
make ide V32CC=../v32cc V32AS=../v32as V32LUA=../v32lua V32CSHARP=../v32csharp V32CXX=../v32cxx V32BASIC=../V32BASIC V32OPT=../v32opt     # avec les mêmes options : ide.html, ide.js, v32ide.html (tout dans un fichier)
```

Sous **Windows**, utilisez le terminal UCRT64 de MSYS2, avec `mingw-w64-ucrt-x86_64-gcc`, `-cmake`, `-ninja`, `-pkgconf` et `make` : `sh tools/sdl3-native.sh SDL_SOURCE PREFIX`, puis `make CC=gcc SDL3=PREFIX`. Le programme contient SDL3. La même chose vaut sur tous les systèmes, pour un programme qui s’exécute
là où aucune SDL3 n’est installée. `tools/fetch.sh` clone v32sim et ce dont l’IDE est fait, côte à côte.

**[docs/BUILD.fr.md](docs/BUILD.fr.md)** énumère tous les composants et bibliothèques, avec leur version, leur licence et la commande qui en a besoin (SDL3, CodeMirror, FFmpeg, les outils v32...).

Utilisez Emscripten 4.0 ou ultérieur (essayé : 4.0.9). La version 3.1.6 d’Ubuntu est trop ancienne pour SDL3 et pour `make ide`.

`install` et `sysinstall` copient ce qui est compilé et ne compilent rien. À côté des programmes, ils placent StubBios (utilisé quand aucune StandardBios n’est trouvée), les documents et le tutoriel, `v32page.py`, et
les pages de `make web` et de `make ide` si elles sont là. `PREFIX=`, `DESTDIR=` et `V32SIM=` fonctionnent comme dans v32sim ; `uninstall` et `sysuninstall` retirent le tout. Aucune de ces commandes ne touche aux cartes mémoire ni aux réglages de qui que ce soit.

## Utilisation

```
v32emu [-B BIOS.v32] [-M CARD.memc] [options] [GAME.v32]

  --ide [DOSSIER...]    l’IDE dans le navigateur, avec ces dossiers comme projets (docs/IDE.fr.md). --no-browser montre seulement son adresse,
                        --ide-port=N prend ce port (23232 par défaut), --ide-files=DIR contient ide.js et embed.js
  --panel               démarrer avec le panneau de débogage ouvert
  --lang=en|es|fr       la langue du programme (par défaut : $V32EMU_LANG, sinon celle du système)
  --features=LIST       seulement celles-ci parmi open,restart,panel,random,trace,fullscreen,devices,debugger,menu ; ou -panel,-trace : toutes sauf celles-là
  --fixed-rng[=N]       les mêmes nombres aléatoires (graine N, 1 par défaut) et la même horloge à chaque exécution (F6)
  --host-math           instructions flottantes comme les calcule cet ordinateur, pas identiques partout
  --turbo               jusqu’à 500000 cycles par trame, le double de la console
  --version             afficher la version et terminer
  --v32kbd[=PORT]       un clavier v32io sur le port de manette PORT (0-3, 2 par défaut : manette 3)
  --v32mouse[=PORT]     une souris v32io sur le port PORT (3 par défaut : manette 4)
  --mouse-counts=N      déplacement de la souris pour un pas, 1-16 (2 par défaut)
  --v32dev-host=N=SPEC  canal N (0-3) de v32dev dans la carte mémoire
  --v32trace[=PREFIX]   enregistrer dès le début (F7 active et désactive, F8 place un marqueur)
  --v32trace-meta=FILE  --v32trace-labels=FILE  --v32trace-norestart  --v32trace-continue
```

Le BIOS est celui de `-B`, sinon de `$V32BIOS`, sinon celui des réglages (`bios=` dans `~/.local/v32emu/settings` : celui choisi dans le menu, ou le premier trouvé), sinon `StandardBios.v32` à côté du programme, dans `~/.local/v32emu/bios/`, ou là où l’émulateur d’origine le range
(`/usr/local/Vircon32/Emulator/Bios/`), sinon le StubBios installé avec v32emu. On peut aussi déposer des ROM sur la fenêtre.
Chaque cartouche reçoit sa propre carte mémoire, créée toute seule (voyez « Vos fichiers » ; dans un navigateur, elle est conservée dans son IndexedDB, avec des boutons pour l’enregistrer dans un
fichier et la recharger). La page du navigateur démarre avec StubBios, et se souvient d’un autre BIOS une fois que vous en avez ouvert un.

| Manette 1 | touche | | |
|---|---|---|---|
| directions | flèches | Start | Entrée |
| A, B | X, Z | X, Y | S, A |
| L, R | Q, W | | |

Les contrôleurs prennent les manettes 1 à 4 dans l’ordre où ils sont trouvés ; le menu donne à chacun la sienne, et v32emu s’en souvient. F2 ou Ctrl+R redémarre, **F3 affiche la charge du CPU et du GPU sur l’image** (pas dans un navigateur), F6 à F8 sont décrites plus bas, F11 ou Ctrl+F passe en plein écran et en revient, Ctrl+1, Ctrl+2, Ctrl+3 (jusqu’à 9) donnent à la fenêtre autant de fois les 640 x 360 de la console, **Échap ouvre le menu** (pas dans un navigateur, dont la page a ses boutons).

## Le menu

Échap, ou le bouton Back d’un contrôleur, arrête le jeu et ouvre le menu ; Échap à nouveau, et le jeu continue. **Ctrl+Échap** l’ouvre même quand le programme ou le débogueur a le clavier (Windows garde Ctrl+Échap pour lui : là,
c’est Ctrl+Alt+Échap). Il se manie avec les flèches et Entrée, à la souris, ou avec un contrôleur. Sans cartouche, v32emu démarre sur ce menu.

| | |
|---|---|
| Redémarrer, Cartouche | en charger une, les dernières jouées, la retirer |
| Carte mémoire | à chaque jeu sa carte, un autre fichier, une nouvelle carte vide, ou aucune. La carte change aussitôt et le jeu continue, comme sur la console : le programme le voit dans `MEM_Connected` |
| Enregistrer l’état, Charger l’état | neuf emplacements par cartouche (gauche et droite pour choisir). Les fichiers sont ceux de v32sim : `restore FILE` les lit là aussi. Un état contient la carte mémoire : en charger un remet donc aussi la carte en place |
| Commandes | quelle manette joue le clavier, quel contrôleur est quelle manette, les touches et les boutons du contrôleur, le clavier et la souris v32io |
| Image et son | plein écran, taille, lissage, volume |
| Options | CPU et GPU sur l’image, langue, BIOS (un autre redémarre la console, avec la même cartouche), panneau de débogage et débogueur, nombres aléatoires fixes, calcul flottant de cet ordinateur, V32TRACE |
| Enregistrer une image de l’écran | 640 x 360, telle que la console la dessine |
| L’IDE, dans le navigateur | l’ouvre ([docs/IDE.fr.md](docs/IDE.fr.md#sur-votre-propre-ordinateur--v32emu---ide)) ; fermer ensuite la fenêtre le laisse en marche |

Les réglages sont conservés, sauf ceux qui rendent une exécution différente (nombres aléatoires, calcul flottant, trace, périphériques v32io, autre carte) : ceux-là durent jusqu’à la fin de v32emu. Ce que dit la ligne de commande passe avant et n’est pas conservé.
`--features=-menu` retire le menu, et Échap quitte.

## Vos fichiers

Ils sont dans `~/.local/v32emu/` (sous Windows `%APPDATA%\v32tools\v32emu\`), ou dans `$V32EMU_HOME` :

| | |
|---|---|
| `~/.local/v32emu/bios/` | vos propres BIOS ; le menu les montre |
| `~/.local/v32emu/cards/GAME.memc` | la carte mémoire de `GAME.v32`, créée vide la première fois, et écrite pendant qu’on joue, à la fin de chaque trame au cours de laquelle le jeu y a sauvegardé |
| `~/.local/v32emu/states/GAME-N.state` | l’emplacement N |
| `~/.local/v32emu/screenshots/`, `.../traces/` | les images, et les enregistrements V32TRACE |
| `~/.local/v32emu/projects/`, `.../ide/` | ce que crée l’IDE (`--ide`) : les nouveaux projets ; leurs options et points d’arrêt, la liste des projets, la dernière cartouche exécutée en fenêtre |
| `~/.local/v32emu/settings` | le BIOS, les contrôleurs et tout ce que le menu conserve : des lignes `name=value`, que l’on peut aussi écrire à la main ; les commentaires (`#`) restent |

Rien n’est écrit dans le dossier d’où v32emu est lancé. `/usr/local/Vircon32/v32tools/v32emu/settings` (`PREFIX`), si vous le créez, contient les mêmes lignes pour tous les utilisateurs de l’ordinateur ; celles de chacun passent d’abord. Un contrôleur que SDL ne connaît pas
peut être décrit dans `~/.local/v32emu/gamecontrollerdb.txt`, au format du projet SDL_GameControllerDB.

Si deux cartouches de titres différents ont le même nom de fichier, la seconde reçoit une carte `GAME (TITLE).memc`, pour qu’elles ne lisent pas celle de l’autre. (Le titre est celui de la définition de ROM. Un programme dont vous changez le titre
repart donc avec une carte vide ; l’ancienne peut être choisie dans le menu.) Les cartes des versions de v32emu antérieures au 20261224, dans `~/.local/share/v32tools/v32emu/`, sont copiées la prochaine fois qu’on joue leur cartouche. Un `.memc` qui n’est pas une carte est laissé
tel quel, et le jeu se déroule sans carte.

## v32io : clavier, souris, stockage, série
Pour les programmes écrits avec les bibliothèques du projet v32io. Les périphériques sont ceux de v32sim (`devices/`), les options portent les
mêmes noms, et rien ne nécessite d’émulateur modifié ni d’adaptateur.

**Clavier et souris.** `Ctrl+Alt+K` place un `v32kbd` sur la manette 3, puis, à chaque nouvel appui, sur la 4, la 1, la 2 et aucune ; `Ctrl+Alt+M` place un
`v32mouse` sur la manette 4, puis la 1, la 2, la 3 et aucune. Ou démarrez avec `--v32kbd` et `--v32mouse`. Leurs ports se comptent à partir de 0 :
`--v32kbd` seul vaut `--v32kbd=2`, la troisième manette. (La démo de clavier d’un v32io antérieur au 20261223 regarde la quatrième.)

- Avec un v32kbd, chaque touche va au programme, F2 et Échap comprises. Les touches propres à v32emu demandent alors que Ctrl et Alt, ceux de gauche,
  soient maintenus (`Ctrl+Alt+F2`, `` Ctrl+Alt+` ``, `Ctrl+Alt+P` ...), ou une pause. La disposition du clavier est celle de votre système : `ñ`, `é` et les touches mortes arrivent sous forme de
  caractères saisis, selon les mêmes règles que dans le correctif de DesktopEmulator.
- Avec un v32mouse, cliquez sur l’image pour commencer ; Ctrl+Alt (ou Échap dans un navigateur) rend le pointeur.
- Les contrôleurs se limitent aux ports restants.

**Stockage et série.** `--v32dev-host=N=SPEC` place un périphérique sur le canal N de la boîte aux lettres de la carte mémoire, sur toute carte dont les 64 derniers
Kio sont vides ; rien de tout cela n’est écrit dans le fichier de la carte. `V32DEV_SERVER=1` avec `V32DEV_CH0` à `V32DEV_CH3` fonctionne aussi,
comme dans DesktopEmulator.

| SPEC | ce que le programme reçoit |
|---|---|
| `storage:FILE[,bytes][,ro][,sector=N][,create=SECTORS]` | un disque (`storage.h`) : le fichier, 4 octets par mot, ou un seul avec `bytes` |
| `serial:stdio` | un terminal (`serial.h`) : celui depuis lequel v32emu a été lancé. Pas sous Windows |
| `serial:tcp=PORT` | la même chose par un port TCP de cet ordinateur (127.0.0.1 seulement) : `nc 127.0.0.1 PORT` |
| `serial:echo[,hup=N]` | sa propre sortie en retour |
| `serial:host` | un terminal sous l’image ; seulement dans un navigateur |

Dans un navigateur, le bouton **Périphériques** propose tout cela, et la page s’en souvient pour chaque cartouche. Les disques sont conservés dans le navigateur
(IndexedDB) et peuvent être enregistrés dans un fichier. Il n’y a pas de TCP là.

## Panneau de débogage

La touche à gauche du `1` (`` ` ``) l’ouvre à côté de l’image. `1` à `5` choisissent la page ; avec un v32kbd, `Ctrl+Alt+1` à `5`
(quand le panneau est ouvert, ce sont ses pages et non la taille de la fenêtre) :

1. **CPU** : les registres (ceux qui ont changé sont en jaune), et le code à partir d’IP, désassemblé
2. **Mémoire** : PgUp et PgDn font défiler, Début (Home) va à la région suivante (RAM, BIOS, cartouche, carte mémoire)
3. **Ports** : chaque IOPort par son nom
4. **Charge** : la charge du CPU et du GPU avec leur historique, et pour les cycles, les pixels du GPU, les dessins, les canaux sonores et le temps qu’une trame coûte à cet
   ordinateur : maintenant, moyenne, 95e centile et maximum depuis le démarrage de la cartouche. Ainsi que le nombre de trames qui ont manqué leur WAIT ou
   dont des dessins ont été abandonnés, et dans quelle trame se sont produits les maxima. `R` remet les mesures à zéro
5. **Périphériques** : ce qui est branché sur chaque port de manette : une manette, avec ce qui la joue (le clavier, une manette
   physique) et ses boutons enfoncés allumés, un v32kbd ou un v32mouse, ou rien

`P` met en pause ; puis `N` exécute une trame et `I` une instruction.

## Débogueur
**F9** arrête le programme et ouvre le débogueur de v32sim sous l’image (dans un navigateur : le bouton **Débogueur**, et un volet avec des
boutons). C’est le code même de v32sim, donc ses commandes, abréviations et réponses sont les mêmes : `help`, `break`, `watch`, `step`, `next`,
`finish`, `until`, `list`, `backtrace`, `locals`, `print`, `x`, `display`, `set`, `asm`, `expect`, `stats`, `save`, `restore`, ... Le
manuel de v32sim les décrit.

| touche | |
|---|---|
| F9 | arrêter, ou continuer (`continue`) |
| F10, Maj+F10, Ctrl+F10 | `next`, `step`, `finish` |
| Entrée seule | de nouveau le dernier pas |
| haut, bas ; PgUp, PgDn ; Échap | commandes précédentes ; défilement ; effacer la ligne |

- Tant qu’il est arrêté, ce que vous tapez est destiné au débogueur ; pendant qu’il s’exécute, au programme. `quit` ferme le débogueur et le
  programme continue.
- F2 redémarre le programme et conserve les points d’arrêt, de sorte qu’on peut attraper quelque chose qui se passe tout au début.
- Les noms et les lignes proviennent des fichiers que v32as, v32cc et v32lua écrivent avec `-g` (`NAME.vbin.debug`, `NAME.asm.debug`,
  `NAME.vbin.vars`...), cherchés là où v32sim les cherche : à côté de la cartouche et dans `obj/`. Dans un navigateur, ouvrez-les, ainsi que les sources,
  en même temps que la cartouche. `set mode = src` avance par ligne de source.
- `load`, `save` et les autres commandes avec des fichiers utilisent le dossier de l’émulateur ; dans un navigateur, un dossier en mémoire qui disparaît avec la page.
- Quand le débogueur est ouvert, le programme s’exécute sur le CPU de v32sim, avec les mêmes résultats mais plus lentement : toujours bien plus vite que la console.
- Absents ici : `kbd source`, et les options de ligne de commande de v32sim.

## Des exécutions qui se répètent
Le générateur aléatoire de la console démarre à 1 à chaque fois. Les jeux diffèrent d’une exécution à l’autre parce qu’ils l’initialisent à partir de l’horloge, ou de
la trame dans laquelle un bouton est pressé. F6 ou `--fixed-rng[=N]` leur donne la graine N quoi qu’ils demandent ; avec l’option, ou
après un redémarrage, l’horloge part aussi d’une date fixe.

Les résultats flottants et le dessin avec rotation sont les mêmes sur tous les ordinateurs et navigateurs. `--host-math` les laisse à l’ordinateur, comme le fait la
ConsoleLogic d’origine : pour comparer avec une ConsoleLogic compilée sur la même machine.

## V32TRACE
Pour les cartouches produites par un traducteur (SYStoV32) : avec `NAME.v32trace.meta` et `NAME.labels.txt` à côté de `NAME.v32`, F7 démarre et
arrête un enregistrement et F8 place un marqueur, comme dans le correctif d’enregistrement de DesktopEmulator. L’enregistreur est celui de v32sim (spécification 2.5), et il écrit les
mêmes `.trace.txt`, `.traps.txt` et `.blocks.txt`. Ils vont dans `traces/` parmi vos fichiers, avec une copie nommée `NAME_latest` ; `--v32trace=PREFIX`
permet de les nommer vous-même. Dans un navigateur, ouvrez les trois fichiers ensemble (ou appuyez sur Enregistrer la trace et choisissez-en deux) ; l’arrêt télécharge les résultats.

F7 enregistre à partir de ce moment. Pour un enregistrement dont la ligne `V32_INPUT=` puisse être rejouée, démarrez avec `--v32trace`, ou appuyez sur F2 après F7.

## Tests

`make test` seul lance `tests/smoke.sh` : une petite cartouche qui est ici, dont les images, le son, la RAM, la carte mémoire et la charge doivent être les mêmes sur tous les systèmes. Avec davantage sous la main :
`make test ORACLE=DIR [V32SIM_BUILT=DIR] [BASELINE=DIR] [V32IO=DIR TC=DIR] [WEB=1]`. `ORACLE` est produit par le `tools/oracle/build.sh` de v32sim, `BASELINE`
par `tests/baseline.sh V32SIM_BINARY DIR` à partir de deux jeux.

- `tests/cpu.sh` : des programmes générés (codes d’opération sur des valeurs étranges, erreurs CPU, code en RAM), comparés à v32sim et à la ConsoleLogic d’origine
- `tests/gpu.sh` : des dessins aléatoires, l’image de chaque trame comparée à celle de v32sim
- `tests/trace.sh` : les fichiers V32TRACE comparés à ceux de v32sim, sur de petites cartouches à lui et, s’il y en a, sur des cartouches traduites
- `tests/v32io.sh` : les cartouches de test du projet v32io avec les périphériques de stockage et série intégrés, ses vecteurs de clavier et de souris
- `tests/debug.sh` : les réponses du débogueur comparées à celles de v32sim ; des jeux qui passent d’un CPU à l’autre pendant qu’ils s’exécutent
- `tests/page.py` : la page web dans Chromium : périphériques, disques, terminal, débogueur (nécessite playwright)
- `tests/ide.js` : un dossier de projets compilé par le compilateur de l’IDE et par les outils natifs : les mêmes cartouches
- `tests/ide_lua.js` : les tests et démos de v32lua, compilés par l’IDE et en natif : le même assembleur et le même `.vbin`
- `tests/ide_cs.js` : la même chose pour v32csharp
- `tests/ide_cxx.js` : les démos et tests de v32c++, les exemples et tests de V32BASIC, de même
- `tests/ide_libs.js` : le C à côté du C++, les objets (`.v32o`) et les bibliothèques (`.v32a`) des deux compilateurs, exécutés dans l’émulateur sans écran
- `tests/ide_asm_opt.js` : les exemples en assembleur de v32ref avec et sans v32opt, exécutés
- `tests/ide_paths.js` : quelle image ou quel son un fichier de compilation convertit en quel `.vtex` ou `.vsnd`, les noms identiques dans plusieurs dossiers, les cartes de tuiles, v32opt
- `tests/tiles_page.py` : l’éditeur de cartes de tuiles, v32opt avec un point d’arrêt, et ce qu’une page peut décider, dans Chromium
- `tests/panes_page.py` : les bords entre les volets, dans Chromium
- `tests/menu/menu.py` : le menu du programme de bureau, les dossiers, les cartes et les états, avec de vraies touches et de vrais clics sous Xvfb
- `tests/cards_page.py` : deux onglets d’un même dossier conservent chacun les cartes mémoire de l’autre
- `tests/ide_firefox.py` : l’IDE dans Firefox (nécessite geckodriver)
- `make langcheck` : chaque texte a sa version espagnole et française, et chaque document aussi
- `tests/audio.js`, `tests/sounds.sh` : chaque type de fichier son que l’IDE lit, et les morceaux `.tone` comparés à `v32tone`
- `tests/pixels_page.py`, `tests/tone_page.py`, `tests/wave_page.py` : les éditeurs de textures, de musique et de sons dans Chromium
- `tests/start.sh` : le programme de bureau démarre, avec les pilotes de SDL qui n’ont pas besoin d’écran
- `tests/reader_page.py`, `tests/site_page.py` : les tutoriels dans l’IDE, chacune de leurs pages, et les touches de vi ; les pages web de v32ref
- `tests/library.js` : chaque exemple de v32ref compilé par le compilateur de l’IDE, et comparé aux cartouches des outils natifs
- `tests/ide_page.py` : l’IDE dans Chromium : écriture, erreurs, points d’arrêt, projets, dossiers
- `tests/files_page.py`: la liste des fichiers, les types que propose **+**, les fichiers MIDI
- `tests/bytes_page.py`: ce que produit une compilation, et sa visionneuse
- `tests/local_page.py` : `v32emu --ide` : qui peut s’en servir, dossiers sur le disque, changements d’autres programmes, exécution en fenêtre (Chromium, Xvfb)
- `tests/store_apache.py` : projets sur le serveur web ([docs/STORE.fr.md](docs/STORE.fr.md)), avec Apache, suEXEC et Chromium ; seulement dans un conteneur
- `tests/compare.sh` : deux jeux avec des entrées scriptées : captures d’écran, son, toute la RAM, carte mémoire, charge par trame

### Ce qui a été testé (2026-12-24)
Tout ce qui précède concorde exactement sous Linux x86-64 (gcc) et en WebAssembly sous Node. La version précédente (même code de console, autre
disposition) concordait aussi sur ARM64 (gcc, sous qemu). Le clavier, la souris et le débogueur de la fenêtre ont été essayés sous Xvfb. Les pages ont été exécutées dans Chromium à 60 images/s. L’utilisateur a joué à `v32emu.html` avec le son.
L’IDE a été exécuté dans Chromium et dans Firefox 162 ; des utilisateurs signalent qu’il fonctionne sous Windows, et sous macOS dans Safari et Chrome. L’utilisateur a compilé le programme de bureau sous macOS et y a joué avec un contrôleur Bluetooth. Le programme pour Windows a été compilé de façon croisée avec MinGW et exécuté sous Wine : 25 cartouches ont donné les mêmes images, le même son, la même RAM et les mêmes cartes mémoire que sous Linux, et la fenêtre, le menu et le débogueur ont été essayés. Pas encore exécuté : sous Windows lui-même, sous OpenBSD, sur des téléphones.

## Limites connues
- Les messages des compilateurs et du débogueur (celui de v32sim) sont en anglais dans toutes les langues ; de même que `CHANGES.md` et l’aide de `v32page.py`.

Licence BSD à 3 clauses. La bibliothèque de la console apporte des fonctions mathématiques d’Arm et de Sun (`v32sim/core/math/README.md`). StubBios, intégré aux
pages, contient la texture et le son de la StandardBios de Vircon32 (Copyright 2021-2024 Carra, BSD à 3 clauses). `embed.js` commence par ces mentions.
L’IDE comprend des décodeurs de son de David Reid (dr_libs) et de Sean Barrett (stb_vorbis), dans le domaine public. Le `media.js` facultatif est MEDIAtoVIRCON avec des parties de FFmpeg, LGPL 2.1 ou ultérieure :
qui le transmet doit aussi indiquer où se trouvent ses sources (ffmpeg.org, 7.1.1, compilé par `tools/ffmpeg-web.sh`).
