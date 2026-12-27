[English](01-introduction.md) | [Español](01-introduction.es.md) | **Français**

# 1. Introduction

v32emu est un émulateur communautaire, une alternative, pour la console imaginaire [Vircon32](http://www.vircon32.com/). Il exécute des cartouches dans une
fenêtre sur un ordinateur de bureau, dans une page web, et sans aucun affichage pour les tests. Ce chapitre dit de quoi le programme est
fait, quel répertoire contient quoi, comment il se rattache aux autres projets, et quels chapitres lire selon ce que vous voulez faire.

La console elle-même (CPU, registres, IOPorts, jeu d’instructions) n’est pas enseignée ici. Pour cela, voyez
[v32ref](https://github.com/wedge1020/v32ref).

## Sommaire

- [Une console, trois façades](#une-console-trois-façades)
  - [Le cœur de la console](#le-cœur-de-la-console)
  - [La fenêtre](#la-fenêtre)
  - [La page web](#la-page-web)
  - [Le programme sans affichage](#le-programme-sans-affichage)
- [D’où vient le code](#doù-vient-le-code)
- [Une carte du dépôt](#une-carte-du-dépôt)
- [Rapports avec les autres projets](#rapports-avec-les-autres-projets)
- [Glossaire](#glossaire)
  - [La console et l’émulateur](#la-console-et-lémulateur)
  - [Périphériques et enregistrements](#périphériques-et-enregistrements)
  - [Les tests](#les-tests)
  - [Le côté web](#le-côté-web)
- [Quels chapitres lire](#quels-chapitres-lire)
- [À vous d’essayer](#à-vous-dessayer)

## Une console, trois façades

### Le cœur de la console

La machine émulée est une bibliothèque C, **v32core**. Elle se trouve dans le répertoire `core/` de
[v32sim](https://github.com/wedge1020/v32sim), et non dans ce dépôt. Son interface, `core/v32core.h`, est petite :

```c
int  v32_load_bios(const char *name, const void *data, size_t size);
int  v32_load_cart(const char *name, const void *data, size_t size);     // data NULL: no cartridge
```

```c
int  v32_run_frame(void);
```

```c
const uint32_t *v32_framebuffer(void);                  // 640 x 360 words, 0xFFBBGGRR (bytes R, G, B, 255)
const int16_t *v32_sound(void);                         // the last frame's V32_SAMPLES pairs
```

Un programme qui l’utilise charge un BIOS et une cartouche depuis la mémoire, met la console sous tension, puis appelle `v32_run_frame()`
une fois pour chaque trame. Après chaque appel, il peut récupérer l’image (640 x 360 pixels) et le son (735 échantillons stéréo, ce qui à
60 trames par seconde fait 44100 Hz). Le fichier d’en-tête énonce la règle qui rend le reste possible : rien dans la bibliothèque ne bloque,
ne dort ni n’ouvre de fenêtre. C’est l’appelant qui gère le temps, les entrées et les sorties.

Chaque façade (*front end*) est donc une variation d’une même boucle :

```mermaid
flowchart LR
    on[charger le BIOS et la cartouche<br>v32_power_on] --> in[transmettre les entrées<br>v32_button]
    in --> run[v32_run_frame]
    run --> out[v32_framebuffer, v32_sound,<br>v32_get_stats]
    out --> more{une autre trame ?}
    more -->|oui, quand son heure vient| in
    more -->|non| off[v32_power_off]
```

Ce qui diffère, c’est qui décide quand la trame suivante est due. Dans la fenêtre, c’est un calendrier à 60 Hz tenu par `host/main.c` ; dans la
page web, le même code, appelé par le navigateur à chaque rafraîchissement de l’écran ; dans le programme sans affichage, personne : la trame suivante commence
quand la précédente est terminée. La console ne peut pas les distinguer, car sa propre horloge et son compteur de trames avancent par trame, et non
par seconde de votre temps.

La bibliothèque permet aussi à une façade de regarder à l’intérieur sans rien perturber : le panneau de débogage de la fenêtre est fait avec `v32_get_regs`, `v32_peek`, `v32_port` et
`v32_disassemble`.

Cette règle compte pour la version web. Une page web ne peut pas exécuter une boucle `for (;;)` qui dort entre les trames : elle doit rendre
le contrôle au navigateur après chaque tâche ([chapitre 5](05-the-browser-as-a-platform.fr.md)). Un cœur qui fait une trame par
appel s’y adapte sans changement.

Deux autres bibliothèques viennent du même endroit :

- **les périphériques** (`devices/` dans v32sim) : le clavier et la souris v32io, et les canaux de stockage et série de v32dev ;
- **le débogueur** (la plus grande partie de `src/` dans v32sim) : les commandes que vous tapez à l’invite `v32sim>`.

### La fenêtre

`build/native/v32emu` est le programme de bureau. Il utilise [SDL3](https://www.libsdl.org/), une bibliothèque C qui offre une même interface aux
fenêtres, au son, au clavier et aux contrôleurs de jeu sous Linux, macOS, Windows et les BSD. Son source est `host/main.c`, plus
`host/panel.c` (le panneau de débogage), `host/console.c` (la zone de texte du débogueur), `host/devices.c`, `host/trace.c`, `host/menu.c`
(le menu qu’ouvre Échap) et `host/files.c` (votre dossier, les cartes mémoire, les réglages).
Le [chapitre 3](03-using-the-desktop-program.fr.md) traite de son utilisation.

### La page web

Les mêmes fichiers `host/*.c`, compilés par Emscripten (un compilateur C dont la cible est le navigateur), deviennent l’émulateur d’une page
web. SDL3 a un back-end pour le navigateur, la plus grande partie du programme ignore donc où elle se trouve. Ce qu’un navigateur fait différemment
(fichiers, boutons, menus) est écrit en JavaScript dans `web/`. L’**IDE** dans `ide/` est une page de plus : un éditeur, les
compilateurs et l’assembleur des v32tools compilés pour le navigateur, des éditeurs de textures, de cartes de tuiles et de sons,
et cet émulateur. Les chapitres 5 à 15, 20 et 21 couvrent tout cela.

### Le programme sans affichage

`build/native/v32emu-headless` (`host/headless.c`) n’a pas de fenêtre et n’est pas lié à SDL. Il exécute une cartouche aussi vite que
l’ordinateur le permet, prend ses entrées d’un script, et écrit dans des fichiers des captures d’écran, le son, des images de la mémoire et les chiffres de charge de chaque trame.
C’est ce qu’exécute la suite de tests, et ce qu’exécuterait un correcteur automatique. Le [chapitre 4](04-headless-and-tests.fr.md) lui est consacré.

## D’où vient le code

```mermaid
flowchart TB
    subgraph v32sim [arbre de sources de v32sim]
        core[core/<br>la console : v32core]
        dev[devices/<br>v32io, v32dev]
        dbg[src/<br>débogueur, enregistreur, captures d’écran]
    end
    subgraph v32emu [v32emu]
        hostapp[host/main.c, panel.c, console.c,<br>devices.c, trace.c, lang.c,<br>menu.c, files.c]
        headless[host/headless.c]
        web[web/<br>commandes de la page]
        ide[ide/<br>éditeur et compilation]
    end
    sdl[SDL3]
    tools[v32cc, v32as, v32lua, v32csharp,<br>v32c++, V32BASIC, v32opt]

    core --> hostapp
    dev --> hostapp
    dbg --> hostapp
    sdl --> hostapp
    core --> headless
    dev --> headless
    dbg --> headless
    hostapp -->|compilateur C| native([v32emu])
    headless -->|compilateur C| hl([v32emu-headless])
    hostapp -->|Emscripten| embed([embed.js])
    web --> embed
    tools -->|Emscripten| idejs([ide.js])
    ide --> idejs
    embed --> idejs
```

v32emu ne garde aucune copie du code de v32sim. Au moment de la compilation, le Makefile demande au Makefile de v32sim de produire les trois bibliothèques,
à partir d’un arbre de sources de v32sim que vous fournissez ([chapitre 2](02-building.fr.md)). Une correction de la console dans v32sim parvient à v32emu à la
compilation suivante.

La logique de la console se comporte donc comme dans v32sim. v32core a sa propre boucle de CPU (`core/cpu.c`), qui n’est pas la
boucle interactive de v32sim : quand vous ouvrez le débogueur dans v32emu, le programme passe sur le CPU du débogueur, et revient
quand vous le fermez. Le test `tests/debug.sh` exécute des jeux qui passent de l’un à l’autre en cours de route et compare les résultats.

## Une carte du dépôt

| répertoire ou fichier | ce qu’il contient |
|---|---|
| `host/` | le code C de ce projet : `main.c` (fenêtre, son, entrées), `headless.c`, `panel.c`, `console.c`, `devices.c`, `trace.c`, `menu.c`, `files.c`, `lang.c` (textes espagnols et français du programme), `version.h` |
| `web/` | ce qu’ajoute une page web : `page.js` et `page.css` (commandes, fichiers, terminal, volet du débogueur), `embed.sh` (réunit tout dans un seul `embed.js`), `index.html`, `node.js` (pour la version sans affichage sous Node) |
| `ide/` | l’IDE : sa page (`ide.js`), la compilation (`build.js`), le worker qui exécute les compilateurs (`worker.js`), le paquet de l’éditeur (`editor.js`), les éditeurs de textures, de cartes de tuiles, de musique et de sons, le lecteur de cartes Tiled (`tmx.js`), les modèles de projet, et `audio/` (décodeurs de son en C) |
| `lang/` | les tables de traduction des deux pages, et les quelques lignes de JavaScript qui les utilisent |
| `tools/` | des scripts utilisés par la compilation (`ide.py`, `lang.py`, `luawords.py`, ...), par vous (`v32page.py`, `sdl3-web.sh`, `ffmpeg-web.sh`) et par les vérifications (`checklinks.py`, `checki18n.py`) |
| `tests/` | les scripts de test ([chapitre 4](04-headless-and-tests.fr.md)) |
| `docs/` | [WEB.fr.md](../docs/WEB.fr.md) (mettre l’émulateur dans des pages web), [IDE.fr.md](../docs/IDE.fr.md) et [BUILD.fr.md](../docs/BUILD.fr.md) (chaque composant et chaque bibliothèque) |
| `tutorial/` | cette série |
| `v32sim/` | si vous l’ajoutez : les sources de v32sim, en sous-module git. Ne fait pas partie du dépôt lui-même |
| `build/` | créé par `make` ; `make clean` le supprime. `build/native`, `build/web`, `build/ide` |
| `Makefile` | toutes les cibles de compilation et de test |
| [README.fr.md](../README.fr.md) | la référence courte |

## Rapports avec les autres projets

| projet | rapport |
|---|---|
| [v32sim](https://github.com/wedge1020/v32sim) | un simulateur et débogueur en mode texte. v32emu est compilé à partir de ses sources `core/`, `devices/` et de son débogueur. v32sim a sa propre documentation et [sa série de tutoriels](https://github.com/wedge1020/v32ref) |
| l’émulateur Vircon32 d’origine (DesktopEmulator) | l’émulateur de Vircon32 lui-même. Son code de console, *ConsoleLogic*, est l’une des références par rapport auxquelles v32emu est testé. v32emu est une alternative au programme, avec les mêmes fichiers de cartouche, de BIOS et de carte mémoire |
| les v32tools : [v32as](https://github.com/wedge1020/v32as), [v32cc](https://github.com/wedge1020/v32cc), [v32lua](https://github.com/wedge1020/v32lua) et d’autres | assembleur et compilateurs communautaires. Ils fabriquent les cartouches ; v32emu les exécute. L’IDE les contient, compilés pour le navigateur |
| le projet v32io | clavier, souris, périphériques de stockage et série pour les programmes Vircon32, et les bibliothèques pour les utiliser. v32emu a les périphériques intégrés |
| les outils de développement Vircon32 d’origine | `compile`, `assemble`, `packrom` et les autres. Leurs cartouches s’exécutent dans v32emu |

## Glossaire

### La console et l’émulateur

| terme | signification |
|---|---|
| BIOS | la ROM qui s’exécute à la mise sous tension puis démarre la cartouche. Un fichier tel que `StandardBios.v32` |
| StubBios | un BIOS minimal fourni avec v32sim. Pas de logo, la cartouche démarre donc aussitôt. Intégré aux pages web |
| cartouche | un fichier `.v32` : programme, textures et sons |
| carte mémoire | un fichier `.memc`, 256 K mots, où un programme fait ses sauvegardes |
| trame | 1/60 de seconde de temps émulé : au plus 250000 instructions, terminée plus tôt par `WAIT` |
| trame d’allumage, trame de cartouche | trames comptées depuis la mise sous tension, ou depuis la première trame dans laquelle la cartouche s’exécute. Avec StandardBios, les deux diffèrent de la durée de son logo, quelques secondes |
| IOPort | un registre du GPU, du SPU, des manettes, etc., lu et écrit avec `IN` et `OUT` |
| cœur (*core*) | v32core, la console sous forme de bibliothèque |
| façade, hôte (*front end, host*) | le programme autour du cœur : fenêtre, page ou sans affichage. Dans les sources, `host/` |
| fichiers de débogage | `NAME.vbin.debug`, `NAME.asm.debug`, `NAME.vbin.vars` et semblables, écrits par les outils avec `-g` ; ils donnent au débogueur les noms et les lignes de source |
| SDL | Simple DirectMedia Layer, la bibliothèque de portabilité pour la fenêtre, le son et les entrées |
| sous-module git | un répertoire d’un dépôt qui note quel commit d’un autre dépôt doit s’y trouver |

### Périphériques et enregistrements

| terme | signification |
|---|---|
| v32io | le projet qui définit des périphériques supplémentaires pour les programmes Vircon32 |
| v32kbd, v32mouse | un clavier et une souris qui se branchent sur des ports de manette et communiquent par les boutons de la manette |
| v32dev | périphériques de stockage et série derrière une boîte aux lettres dans les 64 derniers Kio de la carte mémoire |
| V32TRACE | un enregistrement de ce qu’a exécuté une cartouche traduite (par exemple par SYStoV32), que le traducteur utilise pour améliorer sa sortie |

### Les tests

| terme | signification |
|---|---|
| sans affichage (*headless*) | sans fenêtre |
| oracle | un programme dont les réponses sont tenues pour justes. Ici : la ConsoleLogic d’origine compilée en outils en ligne de commande, et v32sim |
| référence (*baseline*) | les résultats enregistrés d’une exécution (images, son, mémoire) auxquels on compare les exécutions suivantes |

### Le côté web

Les chapitres 5 et 6 les expliquent correctement. Les comparaisons ci-dessous sont une première prise et cessent vite d’être vraies.

| terme | ce qui s’en rapproche le plus sous Unix et en C | là où la comparaison s’arrête |
|---|---|---|
| WebAssembly (wasm) | un format objet portable pour un CPU virtuel, chargé et exécuté par le navigateur | il n’a pas d’appels système ; il ne peut appeler que ce que le JavaScript de la page lui fournit |
| Emscripten (`emcc`) | un compilateur croisé avec sa propre bibliothèque C | le « système d’exploitation » qu’il vise est du code JavaScript qu’il génère aussi |
| Node (Node.js) | un interpréteur JavaScript pour la ligne de commande, comme `python3` l’est pour Python | le même langage que dans une page, sans la page |
| IndexedDB | une petite base de données par site sur le disque du visiteur | elle est propre à un site web dans un navigateur, et ce n’est pas un répertoire qu’on peut parcourir avec `ls` |

## Quels chapitres lire

| but | à lire |
|---|---|
| **l’utiliser** : jouer ou déboguer des cartouches sur votre ordinateur | 1, [2](02-building.fr.md), [3](03-using-the-desktop-program.fr.md) ; [15](15-the-debugger.fr.md) pour le débogueur |
| **tester et noter** : exécuter des cartouches depuis des scripts | 2, [4](04-headless-and-tests.fr.md) |
| **l’héberger pour une classe** : pages web et IDE sur un serveur | 2, [5](05-the-browser-as-a-platform.fr.md), [6](06-emscripten.fr.md), [7](07-building-for-the-web.fr.md), [8](08-deploying.fr.md), [10](10-the-ide.fr.md), [19](19-maintenance.fr.md), [21](21-configuring-the-ide.fr.md) |
| **faire des cartes** pour un jeu | [10](10-the-ide.fr.md), [20](20-tile-maps.fr.md) |
| **le modifier** | tout ce qui précède et s’applique, puis [9](09-inside-the-page.fr.md), [11](11-inside-the-ide.fr.md), [12](12-editor-and-projects.fr.md), [13](13-textures.fr.md), [14](14-sound.fr.md), [20](20-tile-maps.fr.md), [21](21-configuring-the-ide.fr.md) |
| **ajouter un langage** à l’IDE | 10, 11, puis [16](16-adding-a-language.fr.md) |
| écrire du code machine à la main | [17](17-machine-code.fr.md) |
| le traduire | [18](18-translating.fr.md) |

## À vous d’essayer

Ces exercices ne demandent qu’une copie du dépôt et de v32sim.

1. Ouvrez `core/v32core.h` dans l’arbre de v32sim et trouvez la fonction qu’une façade appelle une fois par trame. Vous devriez trouver
   `v32_run_frame` et quatre résultats possibles, dont `V32_HALTED`.
2. Dans v32emu, lancez `grep -n "v32_run_frame" host/*.c`. `main.c` et `headless.c` apparaissent tous les deux : deux façades, un seul cœur.
3. Lancez `grep -n '#include <SDL3' host/*.c host/*.h`. `headless.c` ne figure pas dans les résultats, c’est pourquoi on peut le compiler sur une
   machine sans SDL.
4. Lancez `wc -l host/*.c web/*.js ide/*.js` et comparez avec `wc -l` sur les `core/*.c` de v32sim : vous voyez quelle part de l’ensemble est
   la console et quelle part la façade.

Précédent : aucun · Haut : [Sommaire](README.fr.md) · Suivant : [Compiler le programme de bureau](02-building.fr.md)
