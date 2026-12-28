[English](03-using-the-desktop-program.md) | [Español](03-using-the-desktop-program.es.md) | **Français**

# 3. Utiliser le programme de bureau

Ce chapitre est le manuel de `v32emu`, le programme à fenêtre : comment le démarrer, ses options et ses touches, le menu, où il conserve ses
fichiers et ses cartes mémoire, les
contrôleurs et les périphériques supplémentaires, le panneau de débogage, le débogueur et l’enregistreur. La plus grande partie vaut aussi pour la page web,
qui est le même code ; là où la page diffère, les chapitres [7](07-building-for-the-web.fr.md) à [9](09-inside-the-page.fr.md) disent
comment.

Sous Linux, avec un serveur X virtuel (Xvfb), des frappes et des clics simulés, le menu, les sauvegardes d’état, les cartes mémoire,
les dossiers et les réglages ont été exécutés par `tests/menu/menu.py` ([chapitre 4](04-headless-and-tests.fr.md)) ; le panneau,
le débogueur, la touche de l’enregistreur, le périphérique clavier et les textes espagnols ont été essayés de la même façon. Le reste
est tiré de `host/*.c`. Les contrôleurs étaient simulés. L’utilisateur du projet a compilé le
programme sous macOS et y a joué avec un contrôleur Bluetooth. Une vraie souris, le glisser-déposer, le son n’ont pas été essayés, et Windows seulement sous Wine.

## Sommaire

- [Le démarrer](#le-démarrer)
  - [Le BIOS](#le-bios)
  - [Toutes les options](#toutes-les-options)
  - [La langue](#la-langue)
- [Les touches](#les-touches)
- [Charger des fichiers](#charger-des-fichiers)
- [Le menu](#le-menu)
  - [S’y déplacer](#sy-déplacer)
  - [Ses pages](#ses-pages)
  - [Les sauvegardes d’état](#les-sauvegardes-détat)
- [Vos fichiers](#vos-fichiers)
  - [Le fichier des réglages](#le-fichier-des-réglages)
- [Cartes mémoire](#cartes-mémoire)
  - [Quelle carte reçoit un jeu](#quelle-carte-reçoit-un-jeu)
  - [Changer de carte pendant que le jeu tourne](#changer-de-carte-pendant-que-le-jeu-tourne)
- [Manettes](#manettes)
- [Périphériques clavier et souris](#périphériques-clavier-et-souris)
- [v32dev, stockage et série](#v32dev-stockage-et-série)
- [Le panneau de débogage](#le-panneau-de-débogage)
  - [1 CPU](#1-cpu)
  - [2 Mémoire](#2-mémoire)
  - [3 Ports](#3-ports)
  - [4 Charge](#4-charge)
- [Restreindre les fonctions](#restreindre-les-fonctions)
- [Des exécutions qui se répètent](#des-exécutions-qui-se-répètent)
  - [Nombres aléatoires et horloge figés](#nombres-aléatoires-et-horloge-figés)
  - [Les calculs de l’hôte](#les-calculs-de-lhôte)
  - [Turbo](#turbo)
- [Le débogueur dans la fenêtre](#le-débogueur-dans-la-fenêtre)
- [L’enregistrement V32TRACE](#lenregistrement-v32trace)
- [À l’intérieur : le menu et les fichiers](#à-lintérieur-le-menu-et-les-fichiers)
- [À vous d’essayer](#à-vous-dessayer)

## Le démarrer

```sh
build/native/v32emu -B ../v32sim/bios/StubBios.v32 game.v32
```

La fenêtre s’ouvre au double de la résolution de la console, 1280 x 720, et peut être redimensionnée. L’image garde ses proportions, avec des bandes
noires là où il le faut. Elle est mise à l’échelle en pixel art net ; une fenêtre plus petite que 640 x 360 est au contraire filtrée en douceur, pour qu’aucune
ligne de pixels ne se perde. L’émulation tourne à 60 trames par seconde quelle que soit la fréquence de l’écran ; après un arrêt de plus
d’environ quatre trames, elle n’essaie pas de rattraper.

Le titre de la fenêtre est le nom du fichier de la cartouche. De brefs messages (un contrôleur trouvé, un enregistrement lancé, une erreur)
apparaissent pendant six secondes au bas de l’image. Lancé sans cartouche, le programme exécute le BIOS avec le
[menu](#le-menu) ouvert. Après [`make install` ou `make sysinstall`](02-building.fr.md#installer), la commande est tout simplement `v32emu`.

### Le BIOS

Vircon32 ne fait rien sans BIOS. Le programme prend le premier de :

1. `-B FILE`
2. la variable d’environnement `V32BIOS`
3. celui des [réglages](#le-fichier-des-réglages), `bios=` : celui choisi dans le menu, ou le premier `StandardBios.v32` trouvé
4. `StandardBios.v32` dans le répertoire du programme lui-même (et non le répertoire courant)
5. `StandardBios.v32` dans `~/.local/v32emu/bios/`, l’endroit pour vos propres BIOS ; le menu montre tous les `.v32` qui s’y trouvent
6. là où l’émulateur d’origine le place : `/usr/local/Vircon32/Emulator/Bios/StandardBios.v32` (avec un autre `PREFIX` à la
   compilation, sous celui-ci), ou le même endroit relativement au programme, `../Vircon32/Emulator/Bios/`
7. le StubBios installé avec v32emu

Au premier démarrage, le fichier trouvé est écrit dans les réglages : le BIOS reste donc le même jusqu’à ce que vous en choisissiez un autre. Si ce
fichier n’est plus là, la recherche recommence. **Options**, **BIOS** dans le menu montre le fichier utilisé, énumère ceux des emplacements
ci-dessus et en ouvre tout autre. Un nouveau BIOS veut dire un nouveau démarrage : la console est rallumée, avec la cartouche qui était en place.
Si le fichier n’est pas un BIOS, ou ne se charge pas, l’ancien reste.

Les deux premiers sont pris tels quels : si le fichier n’est pas un BIOS, rien d’autre n’est essayé. Un programme compilé et non
installé n’a que les emplacements 1 à 6, donc sur un ordinateur sans l’émulateur d’origine, définissez

```sh
export V32BIOS=$HOME/projects/v32sim/bios/StubBios.v32
```

StubBios n’affiche aucun logo, la cartouche démarre donc aussitôt. Sans aucun BIOS, la fenêtre dit
`Pas de BIOS : utilisez -B, ou déposez StandardBios.v32 sur la fenêtre`. Une cartouche nommée sur la ligne de
commande est alors abandonnée : déposez le BIOS, puis la cartouche.

### Toutes les options

| option | signification |
|---|---|
| `-B FILE` | le BIOS |
| `-M FILE` | la carte mémoire, à la place de celle propre à chaque jeu. Elle est créée si elle n’existe pas |
| `--panel` | démarrer avec le panneau de débogage ouvert |
| `--features=LIST` | ne permettre que certaines choses ([plus bas](#restreindre-les-fonctions)) |
| `--fixed-rng[=N]` | les mêmes nombres aléatoires (graine `N`, 1 par défaut) et la même horloge à chaque exécution |
| `--host-math` | les instructions flottantes comme les calcule cet ordinateur |
| `--turbo` | jusqu’à 500000 cycles par trame, le double de la console ([turbo](#turbo)) |
| `--ide [DOSSIER...]` | l’IDE dans le navigateur, avec ces dossiers comme projets ([docs/IDE.fr.md](../docs/IDE.fr.md#sur-votre-propre-ordinateur--v32emu---ide)). Avec elle : `--no-browser`, `--ide-port=N`, `--ide-files=DIR` |
| `--version` | afficher les versions de v32emu, du v32sim qu’il contient, de SDL3 et du compilateur, et terminer. **Options** dans le menu les montre aussi |
| `--v32kbd[=PORT]` | un clavier v32io sur le port de manette `PORT`, de 0 à 3, 2 par défaut |
| `--v32mouse[=PORT]` | une souris v32io sur le port `PORT`, 3 par défaut |
| `--mouse-counts=N` | de combien la vraie souris se déplace pour un pas du v32mouse, de 1 à 16, 2 par défaut |
| `--v32dev-host=N=SPEC` | un périphérique de stockage ou série sur le canal `N` de v32dev, de 0 à 3 |
| `--v32trace[=PREFIX]` | enregistrer dès le début |
| `--v32trace-meta=FILE`, `--v32trace-labels=FILE` | où se trouvent les deux fichiers d’entrée de l’enregistreur |
| `--v32trace-norestart`, `--v32trace-continue` | ce que fait l’enregistreur sur un piège |
| `--lang=en\|es\|fr` | la langue des textes propres à v32emu, menu compris |
| un nom ne commençant pas par `-` | la cartouche |

Il n’y a pas d’option `--help` à proprement parler : toute option que le programme ne connaît pas, `--help` comprise, affiche le texte d’utilisation et sort
avec le statut 1.

### La langue

Les textes propres à v32emu (menu, messages, panneau, texte d’utilisation) existent en anglais, en espagnol et en français. Le choix se fait, dans l’ordre, par :
`--lang=es`, la variable d’environnement `V32EMU_LANG`, la langue choisie dans le menu, les langues que le système d’exploitation dit que vous préférez (la première d’entre elles
qui soit l’une des trois). Seules les deux premières lettres comptent, `fr_FR.UTF-8` est donc le français, et tout ce qui est inconnu est l’anglais.

```sh
V32EMU_LANG=es build/native/v32emu game.v32
build/native/v32emu --lang=fr --help
```

Le débogueur est le code même de v32sim et répond en anglais, comme la plupart des messages concernant un fichier impossible à charger.

## Les touches

| touche | effet |
|---|---|
| flèches, Entrée | manette 1 : directions, Start |
| X, Z | boutons A, B |
| S, A | boutons X, Y |
| Q, W | boutons L, R |
| `` ` `` (à gauche du `1`) | ouvre et ferme le panneau de débogage |
| F2, Ctrl+R | redémarrer (éteindre puis rallumer) |
| F3 | afficher ou masquer [CPU et GPU sur l’image](#cpu-et-gpu-sur-limage) |
| F6 | active et désactive les nombres aléatoires figés |
| F7, F8 | active et désactive l’enregistrement ; place un marqueur |
| F9 | débogueur : arrêter, ou continuer |
| F10, Maj+F10, Ctrl+F10 | débogueur : `next`, `step`, `finish` |
| F11, Ctrl+F | plein écran, et retour à la fenêtre telle qu’elle était |
| Ctrl+1, Ctrl+2, Ctrl+3 ... | la fenêtre à 640 x 360 fois 1, 2, 3 (jusqu’à 9), depuis le plein écran aussi. Ce qui ne tient pas sur l’écran devient le plus grand qui tient. Avec un v32kbd : Ctrl+Alt+1, etc. ; quand le panneau de débogage est ouvert, Ctrl+Alt+1 à 4 sont ses pages |
| Ctrl+Alt+K, Ctrl+Alt+M | passer le v32kbd ou le v32mouse au port suivant |
| Échap | le [menu](#le-menu) ; Échap de nouveau reprend le jeu |
| Ctrl+Échap | le menu, aussi quand le programme ou le débogueur a le clavier |
| panneau ouvert : 1 à 4 | choisir la page |
| panneau ouvert : P, puis N ou I | pause ; en pause, une trame ou une instruction |

Les touches de la manette sont prises d’après leur position (les *scancodes* de SDL, la touche physique, quelle que soit la lettre que votre disposition y imprime), ainsi
sur un clavier AZERTY français, le bouton B est la touche marquée W. Les touches de la manette peuvent être changées dans le menu. Pour quitter le
programme, choisissez **Quitter** dans le menu ou fermez la fenêtre.

## Charger des fichiers

On peut déposer une cartouche ou un BIOS sur la fenêtre. Le programme les distingue à leurs huit premiers octets (`V32-BIOS`),
et non à leur nom. Dans les deux cas, la console est rallumée avec le nouveau fichier. Une cartouche inutilisable est retirée,
et la raison est affichée. Une cartouche peut aussi être choisie dans le menu, dans la liste des dernières jouées ou dans une
liste de fichiers.

## Le menu

Échap, ou le bouton Back d’un contrôleur (Guide aussi), arrête le jeu et ouvre un menu par-dessus l’image.

| page principale | effet |
|---|---|
| **Continuer à jouer** | ferme le menu (**Fermer le menu** sans cartouche) |
| **Redémarrer (F2, Ctrl+R)** | éteindre puis rallumer |
| **Cartouche** | une page : en charger une, la retirer, les dernières jouées |
| **Carte mémoire** | une page : [quelle carte est en place](#cartes-mémoire) |
| **Enregistrer l’état**, **Charger l’état** | [neuf emplacements](#les-sauvegardes-détat) pour chaque cartouche ; Gauche et Droite choisissent l’emplacement |
| **Commandes**, **Image et son**, **Options** | des pages |
| **Enregistrer une image de l’écran** | une image de 640 x 360, telle que la console la dessine, dans `screenshots/` |
| **Quitter** | termine le programme |

### S’y déplacer

| clavier | contrôleur | souris | effet |
|---|---|---|---|
| Haut, Bas | croix directionnelle | déplacement, molette | choisir une ligne |
| Entrée, Espace | bouton du bas, Start | clic gauche | l’exécuter, ou ouvrir la page |
| Gauche, Droite | croix directionnelle | | changer la valeur d’une ligne qui montre `< >` quand elle est choisie |
| Échap, Retour arrière | bouton de droite | clic droit | revenir ; depuis la page principale, au jeu |
| PgUp, PgDn, Home, End | | | sauter |
| une lettre ou un chiffre | | | la prochaine ligne qui commence par ce caractère |
| | Back, Guide | | fermer le menu depuis n’importe quelle page |

Quand le menu se ferme, les touches et les boutons encore enfoncés ne sont pas transmis au jeu tant que tous ne sont pas relâchés :
l’Entrée qui a choisi **Continuer à jouer** n’appuie donc pas sur Start.

### Ses pages

| page | lignes |
|---|---|
| **Cartouche** | **Charger une cartouche** (une liste de fichiers), **La retirer**, jusqu’à neuf **Les dernières jouées**, **Oublier cette liste** |
| **Carte mémoire** | **Actuellement :** le fichier utilisé ; **À chaque jeu sa carte, créée toute seule** ; **Une autre carte** ; **Une nouvelle carte vide** ; **Sans carte** |
| **Commandes** | quelle manette le clavier joue ; quel contrôleur est sur quelle manette ([c’est conservé](#manettes)) ; **Touches** et **Boutons du contrôleur** (choisissez une ligne, puis appuyez sur la nouvelle) ; **Touches et boutons d’origine** ; le clavier et la souris v32io, et de combien la souris se déplace pour un pas |
| **Image et son** | plein écran, taille de la fenêtre, image lissée, son, volume |
| **Options** | langue, [BIOS](#le-bios), [CPU et GPU sur l’image](#cpu-et-gpu-sur-limage), panneau de débogage, **Arrêter dans le débogueur**, nombres aléatoires figés, les calculs flottants de cet ordinateur, [turbo](#turbo), enregistrer une V32TRACE ; le dossier de vos fichiers et la version |

Une touche ou un bouton qu’une autre fonction possède déjà échange sa place avec elle. Échap, F1 à F12 et la touche à gauche du `1`
restent propres à v32emu, et Back et Guide restent ceux du menu. La liste de fichiers montre les dossiers et les fichiers du genre
voulu (`.v32`, `.memc`), sans ceux dont le nom commence par un point ; `../` remonte.

### Les sauvegardes d’état

Une sauvegarde d’état est la console entière en un seul fichier, `states/GAME-N.state`, au format de v32sim : **Charger l’état** la
remet en place, de même que `restore FILE` dans le débogueur. Elle est liée au BIOS et à la cartouche qui l’ont écrite ; avec
d’autres, le message est `L'emplacement N ne va pas avec cette cartouche et ce BIOS`. Les fichiers sont nommés d’après le nom de
fichier de la cartouche, deux jeux appelés tous deux `game.v32` utilisent donc les neuf mêmes noms.

> [!WARNING]
> Un état contient aussi la carte mémoire. Le charger remet la carte comme elle était à cet instant, et cela est **écrit dans le
> fichier de la carte** : ce que le jeu a sauvegardé après la création de l’état est perdu.

## Vos fichiers

Tout ce que v32emu écrit pour vous est dans un seul dossier, `~/.local/v32emu/` (sous Windows `%APPDATA%\v32tools\v32emu\`),
ou dans le dossier nommé par la variable d’environnement `V32EMU_HOME`. Il est créé au besoin.

| dedans | quoi |
|---|---|
| `~/.local/v32emu/bios/` | vos propres BIOS ; le menu les montre |
| `~/.local/v32emu/cards/` | les cartes mémoire |
| `~/.local/v32emu/states/` | les sauvegardes d’état |
| `~/.local/v32emu/screenshots/` | les images enregistrées depuis le menu (`.png` ; `.bmp` avec une SDL antérieure à la 3.4) |
| `~/.local/v32emu/traces/` | les enregistrements V32TRACE |
| `~/.local/v32emu/projects/`, `.../ide/` | ce que crée l’IDE (`--ide`) : les nouveaux projets ; leurs options et points d’arrêt, la liste des projets, la dernière cartouche exécutée en fenêtre |
| `~/.local/v32emu/settings` | le BIOS, et ce qui a été réglé dans le menu |
| `~/.local/v32emu/gamecontrollerdb.txt` | seulement si vous l’y mettez : les [contrôleurs](#manettes) que SDL ne connaît pas |

Rien ne va dans le répertoire d’où le programme est lancé.

`V32EMU_HOME` donne à chacune de plusieurs installations ses propres exemplaires de tout cela, par exemple un par étudiant sur un
compte partagé :

```sh
V32EMU_HOME=$HOME/marking/ann v32emu ann/game.v32
```

`make uninstall` et `sysuninstall` ne touchent pas à ce dossier.

### Le fichier des réglages

`~/.local/v32emu/settings` est du texte brut, un `nom=valeur` par ligne, créé au premier démarrage. On peut le modifier à la main quand v32emu ne
tourne pas ; les commentaires et les lignes vides restent. Après qu’une cartouche a été chargée une fois, sans rien changer, sous un
commentaire (en anglais) qui donne les noms :

```text
bios=/usr/local/Vircon32/Emulator/Bios/StandardBios.v32
card.game=One
recent.0=/tmp/.../one/game.v32
```

Le menu conserve la langue, le BIOS, le plein écran, la taille de la fenêtre, l’image lissée, le son et le volume, le panneau de
débogage, la manette que joue le clavier, la manette de chaque contrôleur, les touches et les boutons, le dernier dossier parcouru et les dernières cartouches jouées.
Il ne conserve pas ce qui rend une exécution différente d’une autre : nombres aléatoires figés, calculs flottants, enregistrement,
périphériques v32io, une carte autre que celle du jeu. Ce que dit la ligne de commande passe avant et n’est pas conservé.

Un fichier `/usr/local/Vircon32/v32tools/v32emu/settings` (avec un autre `PREFIX` à la compilation, sous celui-ci) contient les mêmes lignes pour
tous les utilisateurs de l’ordinateur, par exemple `bios=` dans une salle de cours. v32emu ne fait que le lire, et les lignes de chaque utilisateur passent
d’abord. `make install` ne le crée pas.

## Cartes mémoire

### Quelle carte reçoit un jeu

Sans `-M` ni choix dans le menu, chaque cartouche a sa propre carte dans `~/.local/v32emu/cards/`, créée vide la première fois et écrite à la fin de
chaque trame dans laquelle le jeu a sauvegardé. `game.v32` reçoit `game.memc`.

Le premier jeu à utiliser un nom le possède : le titre de sa définition de ROM est noté dans les réglages (`card.game=One`
ci-dessus). S’il vient une autre cartouche avec le même nom de fichier et un **autre titre**, elle reçoit `game (TITLE).memc` : les
rendus de deux étudiants, appelés tous deux `game.v32`, ne lisent donc pas les sauvegardes l’un de l’autre, à condition que leurs
titres diffèrent. Avec des titres égaux, ils partagent la carte ; utilisez alors `V32EMU_HOME` ou `-M`. Un programme dont vous
changez le titre commence avec une carte vide ; l’ancienne peut être choisie dans le menu.

Les cartes des v32emu antérieurs à 20261224 étaient dans `~/.local/share/v32tools/v32emu/` (ou sous `$XDG_DATA_HOME`). Une telle
carte est **copiée** dans `~/.local/v32emu/cards/` la prochaine fois que sa cartouche est jouée, sauf s’il y en a déjà une ou si
`V32EMU_HOME` est définie.

`-M card.memc` utilise un seul fichier pour tout ce qui est chargé, et le crée s’il n’existe pas. Une carte vierge est faite des huit octets
`V32-MEMC` suivis de 1 Mio de zéros, un script peut donc aussi en fabriquer une :

```sh
{ printf 'V32-MEMC'; head -c 1048576 /dev/zero; } > card.memc
```

Un fichier qui n’a pas cette taille et ce début est **refusé et laissé tel quel**, et le jeu se joue sans carte :
`Ce fichier n'est pas une carte mémoire : jeu sans carte`. Un fichier vide est transformé en carte. Si aucune ne peut être créée, le
message est `Impossible de créer une carte mémoire : la progression sera perdue`.

### Changer de carte pendant que le jeu tourne

Dans le menu, **Carte mémoire** retire la carte, en met une autre, ou en crée une nouvelle vide (`game-2.memc`, et ainsi de suite),
et le jeu continue sans redémarrage. D’après la spécification de Vircon32, une carte peut aller et venir pendant que la console est
allumée : le programme lit l’IOPort `MEM_Connected` pour savoir s’il y en a une. Ce que le jeu avait écrit reste dans le fichier de
l’ancienne carte. Un programme qui ne regarde la carte qu’à son démarrage ne remarque pas le changement, et sauvegarde ce qu’il a en
RAM sur la nouvelle carte.

Une carte choisie de cette façon (ou avec `-M`) reste en place, aussi pour la cartouche suivante, jusqu’à la fin de v32emu ou jusqu’à
ce que **À chaque jeu sa carte** soit choisi.

## Manettes

Au départ le clavier joue la manette 1, qui est donc toujours connectée (sauf si un v32kbd a pris le clavier). Les contrôleurs que
SDL reconnaît prennent les manettes 1 à 4 dans l’ordre où ils sont trouvés, le premier partage donc la manette 1 avec les touches. En débrancher
un déconnecte sa manette, sauf celle que joue le clavier ; s’il revient, il retrouve la même manette. Un message donne la manette et le nom du
contrôleur. Back et Guide ouvrent le menu.

**Commandes** dans le menu décide qui joue quoi :

- **Le clavier joue la** : la manette 1 à 4, ou aucune (**non**).
- **Contrôleur de la manette** 1 à 4 : Gauche et Droite parcourent les contrôleurs connectés, et **aucun**. Un contrôleur qui était sur une autre manette
  change de place avec celui qui était ici. Deux du même nom se distinguent par un numéro.

C’est conservé, et se retrouve la fois suivante : les réglages ont alors une ligne pour chaque contrôleur qui était connecté,

```text
controller.030081b8de2800000112000001000000=2 Xbox Wireless Controller
```

Le nombre après `=` est la manette, 0 pour aucune ; le nom n’est là que pour le lecteur. Le long nom de devant est le numéro de série du contrôleur s’il en
donne un (ceux en Bluetooth le font souvent), sinon son modèle ; un second du même modèle reçoit `-2`, dans l’ordre où ils sont trouvés. Un
contrôleur qui a sa propre manette la prend même si un autre, qui n’en a pas, s’y trouve : celui-là passe à la prochaine manette libre. Huit
contrôleurs au plus peuvent être connectés ; ceux qui n’ont pas de manette attendent.

Un contrôleur que SDL ne connaît pas ne fait rien. Mettez une ligne pour lui, comme celles que réunit le projet SDL_GameControllerDB, dans
`~/.local/v32emu/gamecontrollerdb.txt`.

Au départ, les boutons sont associés **d’après leur position**, comme sur une manette SNES, et non d’après les lettres imprimées sur votre contrôleur :

| Vircon32 | contrôleur |
|---|---|
| A | bouton de droite |
| B | bouton du bas |
| X | bouton du haut |
| Y | bouton de gauche |
| L, R | gâchettes hautes |
| Start | Start |
| directions | croix directionnelle, ou stick gauche poussé à peu près à mi-course |

## Périphériques clavier et souris

Vircon32 a quatre ports de manette et pas de clavier. Le projet v32io définit un clavier (**v32kbd**) et une souris
(**v32mouse**) qui occupent des ports de manette et envoient leurs données sous forme d’états de boutons, les programmes écrits avec ses bibliothèques n’ont donc besoin
d’aucun changement de la console. Les ports sont numérotés à partir de 0 dans les options et les messages comptent les manettes à partir de 1 : `--v32kbd` seul vaut
`--v32kbd=2`, la troisième manette. La souris va par défaut sur le port 3, la quatrième.

`Ctrl+Alt+K` fait passer le clavier par les manettes 3, 4, 1, 2 et aucune ; `Ctrl+Alt+M` fait passer la souris par les manettes 4, 1, 2, 3 et
aucune. Un port pris par l’autre périphérique est sauté, et les contrôleurs se déplacent vers les ports restants.

Avec un clavier branché, chaque touche va au programme, F2 et Échap comprises. Les touches propres à v32emu fonctionnent alors avec les touches Ctrl et Alt
de **gauche** maintenues (`Ctrl+Alt+F2`, `` Ctrl+Alt+` ``, `Ctrl+Alt+P`), ou en pause. Le menu s’ouvre avec Ctrl+Échap ; Windows
garde cette combinaison pour lui, et là c’est Ctrl+Alt+Échap. Les caractères saisis suivent la disposition de clavier
de votre système, `ñ`, `é` et les touches mortes arrivent donc comme caractères.

Avec une souris branchée, cliquez sur l’image pour lui donner le pointeur (ce clic n’est pas transmis) ; `Ctrl+Alt` le rend, de même
que le passage à une autre fenêtre.

## v32dev, stockage et série

**v32dev** est un protocole par lequel un programme parle à l’extérieur à travers une boîte aux lettres dans les 64 derniers Kio de la carte mémoire.
v32emu fournit lui-même l’autre extrémité. Une carte doit donc être présente, et ces 64 Kio doivent être vides ; sinon un message le dit
et les périphériques sont absents. Aucun trafic de la boîte aux lettres n’est écrit dans le fichier de la carte.

| SPEC | ce que le programme reçoit |
|---|---|
| `storage:FILE[,bytes][,ro][,sector=N][,create=SECTORS]` | un disque adossé à `FILE` : quatre octets du fichier par mot, ou un seul avec `bytes` ; `ro` est en lecture seule ; `create` crée le fichier s’il manque |
| `serial:stdio` | le terminal d’où vous avez lancé v32emu. Pas sous Windows |
| `serial:tcp=PORT` | un port TCP sur 127.0.0.1 seulement, un client à la fois |
| `serial:echo[,hup=N]` | la propre sortie du programme en retour |
| `serial:host` | un terminal sous l’image ; page web seulement |

```sh
build/native/v32emu --v32dev-host=0=storage:disk.img,create=64 --v32dev-host=1=serial:tcp=4000 game.v32
# dans un autre terminal :
nc 127.0.0.1 4000
```

Les variables `V32DEV_SERVER=1` et `V32DEV_CH0` à `V32DEV_CH3` font de même, comme dans le correctif v32io de DesktopEmulator.

## Le panneau de débogage

`` ` `` ouvre un panneau à droite de l’image ; la fenêtre s’élargit si l’écran le permet. Le panneau ne fait que regarder : lire
ne change jamais la machine.

### 1 CPU

Les 16 registres en hexadécimal et en décimal signé, et en flottant quand les bits pourraient vraisemblablement en être un. Un registre qui
a changé depuis le dernier déplacement du pointeur d’instruction est en jaune. En dessous, le pointeur d’instruction, le cycle dans la trame,
et le code à partir de cette adresse, désassemblé.

### 2 Mémoire

93 mots, trois par ligne. `PgUp` et `PgDn` font défiler d’un écran ; `Home` (Début) saute au début de la région suivante : RAM
(`00000000`), BIOS (`10000000`), cartouche (`20000000`), carte mémoire (`30000000`). Des tirets marquent les adresses derrière lesquelles il n’y a
rien.

### 3 Ports

Chaque IOPort avec son numéro, son nom et sa valeur. `PgUp` et `PgDn` font défiler.

### 4 Charge

Cette page dit à quel point un programme est proche des limites de la console. Deux graphes montrent la charge du CPU et du GPU sur les 160 dernières trames.
Sous eux se trouve un tableau :

| ligne | ce qu’elle compte dans une trame | la limite de la console |
|---|---|---|
| CPU %, cycles | les instructions exécutées | 250000 |
| GPU %, pixels | les pixels facturés au GPU | 2073600 (9 écrans) |
| dessins | les commandes de dessin | |
| sons | les canaux sonores en train de jouer | 16 |
| ms hôte | les millisecondes que **votre ordinateur** a passées à émuler et à peindre la trame | environ 16,6 pour tenir 60 images/s |

| colonne | signification |
|---|---|
| actuel | la dernière trame (pour ms hôte, une valeur lissée) |
| moy. | la moyenne sur toutes les trames mesurées |
| p95 | le 95e centile : 95 trames sur 100 étaient à ce niveau ou en dessous. Il vient d’un histogramme de 1000 cases, il est donc arrondi au millième supérieur de la limite |
| max | la plus grosse trame isolée |

La moyenne vous donne le coût normal, p95 à quoi ressemble un mauvais moment, et le maximum s’il y a jamais eu un pic, comme le
chargement d’un niveau. Un programme peut être à 20 % en moyenne et quand même saccader parce que son maximum est à 100 %.

Sous le tableau : le nombre de trames mesurées ; les **trames de départ**, avant le premier `WAIT` du programme, quand il se prépare à 100 % : elles sont exclues de tout ce qui précède ; les **WAIT manqués**, les trames qui ont épuisé leurs cycles avant que le programme n’exécute
`WAIT`, leur logique a donc pris plus de 1/60 de seconde ; les **dessins perdus**, les trames dans lesquelles le budget du GPU s’est épuisé et où des commandes
de dessin ont été abandonnées ; les trames dans lesquelles se sont produits les maxima du CPU et du GPU ; le numéro de trame et la fréquence d’images de l’hôte ; la
quantité de son en attente et le nombre de fois où il a été interrompu (**coupures**) ; et le nombre d’effacements d’écran et de changements de texture dans la dernière trame.

La mesure commence avec la première trame de la cartouche, le logo du BIOS ne compte donc pas, et repart à zéro au redémarrage ou quand
vous appuyez sur `R`.

### CPU et GPU sur l’image

La version courte, sans le panneau. **Options** dans le menu la met en haut à gauche, en haut à droite, en bas à gauche ou en bas à droite, ou
nulle part ; F3 l’affiche et la masque dans le dernier coin choisi. C’est conservé pour la fois suivante.

```text
CPU  34%  max  71%
GPU  12%  max  40%
```

Le premier nombre est la trame la plus chargée de la dernière demi-seconde, le second la plus chargée depuis le début de la cartouche (ou depuis `R` sur la page Charge).
La ligne devient ambre dès qu’une trame a manqué de cycles, ou que des dessins ont été abandonnés. Deux autres lignes n’apparaissent que si quelque chose ne va pas
du côté de **votre ordinateur** : `48 images/s sur 60`, il ne suit pas, et `coupures du son : 2`, le son a été interrompu depuis le début de la cartouche.
Si quelque chose paraît anormal, la page 4 du panneau donne les détails. Les images enregistrées depuis le menu ne le montrent pas. La page web n’a que le panneau.

## Restreindre les fonctions

`--features` prend une liste de noms : `open`, `restart`, `panel`, `random`, `trace`, `fullscreen`, `devices`, `debugger`, `menu`.

```sh
build/native/v32emu --features=restart,fullscreen,menu game.v32   # seulement celles-ci
build/native/v32emu --features=-debugger,-trace game.v32          # toutes sauf celles-ci
```

Une fonction omise perd sa touche et ses lignes dans le menu : `open` est le glisser-déposer et, dans le menu, **Cartouche**,
**Carte mémoire** et le BIOS ; `panel` couvre le panneau, la pause et le pas à pas ; `devices` les deux cycles `Ctrl+Alt` et les
lignes v32io ; et ainsi de suite. Les sauvegardes d’état, les touches, l’image, la langue et **Quitter** restent dans le menu quoi
que dise la liste. Les options sur la ligne de commande fonctionnent toujours.

| pour | liste | résultat |
|---|---|---|
| une salle où les étudiants jouent la cartouche donnée | `-open,-debugger,-trace` | pas d’autre cartouche ni carte ; le menu a toujours les états et les commandes |
| une borne | `-menu,-open,-restart,-panel,-debugger,-trace` | pas de menu ; **Échap termine le programme**, comme la fermeture de la fenêtre |

Une liste sans `-` doit nommer `menu`, sinon il n’y en a pas. Tout cela met de l’ordre dans une borne ou une démonstration ; ce n’est
pas un verrou.

## Des exécutions qui se répètent

### Nombres aléatoires et horloge figés

Le générateur aléatoire de la console démarre à 1 à chaque mise sous tension. Les jeux diffèrent d’une exécution à l’autre parce qu’ils l’initialisent à partir de
l’horloge, ou de la trame dans laquelle vous appuyez sur un bouton. `--fixed-rng[=N]`, ou F6, fait utiliser à la console la graine `N` quoi que le
programme écrive. Avec l’option, ou après un redémarrage suivant F6, l’horloge part aussi d’une date fixe (année 2026, jour 0,
seconde 0).

### Les calculs de l’hôte

Par défaut, les résultats flottants et le dessin avec rotation sont les mêmes sur tous les ordinateurs et navigateurs ([chapitre
2](02-building.fr.md#options-de-compilation-et-déterminisme)). `--host-math` les calcule avec la bibliothèque mathématique de votre système et le comportement de son
compilateur, comme le fait la ConsoleLogic d’origine. Utilisez-la pour comparer avec une ConsoleLogic compilée sur la même machine.

### Turbo

La console exécute au plus 250000 instructions par trame. Avec `--turbo`, ou **Turbo** dans les Options du menu, c’est jusqu’à 500000, et rien d’autre ne
change : 60 trames par seconde, le même son, la même limite pour le GPU. Un programme qui n’a pas besoin de plus se comporte de la même façon, sauf
s’il compte lui-même les cycles. Cela sert à voir si un jeu saccadé ne manque que de cycles, et pour des programmes qui ne sont pas (encore)
destinés à une vraie console.

Un programme qui a besoin du turbo ne tourne pas aussi bien sur une vraie console ni dans l’émulateur d’origine. Pour que personne ne l’oublie, le turbo
n’est pas conservé pour la fois suivante, le coin de l’image affiche `TURBO`, et les pourcentages se rapportent toujours aux 250000 d’une vraie console :
au-delà de 100 %, le programme a besoin du turbo. En le changeant, les mesures recommencent. L’option `--turbo` de v32sim est autre chose : elle
arrive seulement plus vite au même résultat.

## Le débogueur dans la fenêtre

F9 arrête le programme et ouvre le débogueur de v32sim dans une zone de texte sous l’image. Les commandes, leurs abréviations et
leurs réponses sont celles de v32sim : `help`, `break`, `watch`, `step`, `next`, `finish`, `until`, `list`, `backtrace`, `locals`, `print`,
`x`, `set`, `asm`, `save`, `restore` et le reste. Le [chapitre 15](15-the-debugger.fr.md) le traite en entier.

- Tant que le programme est arrêté, ce que vous tapez est destiné au débogueur. Pendant qu’il s’exécute, au programme.
- Haut et Bas rappellent les commandes précédentes, PgUp et PgDn font défiler le texte, Échap efface la ligne (Ctrl+Échap ouvre le menu), Entrée sur une ligne vide répète le
  dernier pas.
- F2 redémarre et conserve les points d’arrêt, vous pouvez ainsi attraper quelque chose qui se passe tout au début.
- `quit` ferme le débogueur ; le programme continue.
- Les noms et les lignes de source viennent des fichiers de débogage que v32as, v32cc et v32lua écrivent avec `-g`, cherchés à côté de la
  cartouche et dans `obj/`.

Quand le débogueur est ouvert, le programme s’exécute sur le CPU du débogueur, avec les mêmes résultats, plus lentement, et toujours bien plus vite
que la console.

## L’enregistrement V32TRACE

Ceci est destiné aux cartouches produites par un traducteur tel que SYStoV32. L’enregistreur a besoin de deux fichiers à côté de la cartouche,
`NAME.v32trace.meta` et `NAME.labels.txt`, que le traducteur écrit. Alors F7 démarre et arrête un enregistrement, et F8 y place un
marqueur ; `REC` s’affiche dans le coin pendant ce temps. Le résultat est `.trace.txt`, `.traps.txt` et `.blocks.txt`, dans le
dossier `traces/` de [vos fichiers](#vos-fichiers), nommés d’après la cartouche et l’heure, plus une copie nommée `NAME_latest`.
`--v32trace=PREFIX` vous laisse choisir les noms (et ne fait pas de copie `latest`).

Pour une cartouche sans ces fichiers, F7 affiche seulement `Pas d'enregistrement : ...`. F7 enregistre à partir de ce moment. Si vous voulez un
enregistrement dont la ligne d’entrées puisse être rejouée depuis le début, utilisez `--v32trace`, ou appuyez sur F2 après F7.

## À l’intérieur : le menu et les fichiers

Le menu est `host/menu.c`, qui ne sait rien de l’émulateur, et les pages dans `host/main.c` (la section intitulée « the
menu »). Une page est faite de trois choses :

```c
typedef struct {
    const char *title;                                 // in English: T() is applied when it is shown
    void (*build)(void);                               // calls menu_add() for each line
    void (*act)(int id, int turn);                     // Enter: turn 0; left and right on a MENU_TURN line: -1, 1
} menu_page;
```

`build()` est rappelée à chaque dessin et à chaque événement, une page ne conserve donc aucun état propre et montre toujours la
réalité du moment : **Charger l’état** d’un emplacement est grisé parce que `build` cherche le fichier, et non parce que quelqu’un a
pensé à le mettre à jour. `menu_open()` pose une page sur une petite pile, `menu_back()` l’en retire. `menu_browse()` est une page
qui liste un dossier, et `menu_capture()` attend la prochaine touche ou le prochain bouton. Tant que le menu est ouvert,
`SDL_AppIterate` n’exécute aucune trame. Pour ajouter une ligne, ajoutez un `menu_add()` au `build` d’une page et un cas à son
`act`, et son texte à `host/lang.c` ([chapitre 18](18-translating.fr.md)).

L’indicateur `let_up` de `main.c` est ce qui empêche une Entrée maintenue d’atteindre le jeu : `menu_left()` le positionne, et
`input()` ne transmet rien tant que toutes les touches et tous les boutons associés ne sont pas relâchés.

`host/files.c` dit où sont les choses : le dossier de l’utilisateur, la recherche d’un BIOS (`files_bios`), la carte d’une cartouche
(`files_card`, `files_usable_card`) et les réglages, écrits dans `settings.new` puis renommés par-dessus l’ancien fichier. La page web
ne s’en sert pas ; elle conserve les cartes dans le navigateur ([chapitre 9](09-inside-the-page.fr.md#les-cartes-mémoire-dans-indexeddb)). Une carte est changée
par `v32_change_card()` de `core/v32core.c` de v32sim, qui décharge l’ancienne, charge la nouvelle et positionne `MEM_Connected`.

## À vous d’essayer

1. Démarrez une cartouche avec `--panel`, appuyez sur `4`, et observez CPU % pendant que vous jouez. Appuyez sur `R` et notez que le maximum retombe au
   niveau actuel.
2. Appuyez sur `P`, puis `1`, puis `I` plusieurs fois. Le désassemblage descend d’une instruction à chaque fois, et les registres que cette
   instruction a écrits passent en jaune. `N` avance d’une trame entière.
3. Appuyez sur F9, tapez `backtrace`, puis `continue`. La zone de texte montre où en était le programme, et le jeu reprend.
4. Appuyez sur Échap, enregistrez l’état dans l’emplacement 1, continuez à jouer, puis chargez-le. Regardez ensuite dans
   `~/.local/v32emu/states/`.
5. Lancez `V32EMU_HOME=/tmp/h v32emu -B StubBios.v32 game.v32`, quittez, et comparez `/tmp/h/cards/game.memc` avec le fichier que
   fabrique la commande ci-dessus (`cmp`). Pour un jeu qui ne sauvegarde rien au démarrage, ils sont égaux.
6. Démarrez avec `--v32kbd` et appuyez sur F2 : rien ne redémarre, car la touche est allée au programme. `Ctrl+Alt+F2` redémarre, et
   `Ctrl+Échap` ouvre le menu.

Précédent : [Compiler le programme de bureau](02-building.fr.md) · Haut : [Sommaire](README.fr.md) · Suivant : [Le programme sans affichage et les tests](04-headless-and-tests.fr.md)
