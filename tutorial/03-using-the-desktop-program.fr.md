[English](03-using-the-desktop-program.md) | [Español](03-using-the-desktop-program.es.md) | **Français**

# 3. Utiliser le programme de bureau

Ce chapitre est le manuel de `v32emu`, le programme à fenêtre : comment le démarrer, ses options et ses touches, où il conserve ses fichiers, les
contrôleurs et les périphériques supplémentaires, le panneau de débogage, le débogueur et l’enregistreur. La plus grande partie vaut aussi pour la page web,
qui est le même code ; là où la page diffère, les chapitres [7](07-building-for-the-web.fr.md) à [9](09-inside-the-page.fr.md) disent
comment.

Sous Linux, avec un serveur X virtuel (Xvfb) et des frappes simulées, ont été essayés le panneau, le débogueur, la touche de l’enregistreur, le
périphérique clavier, les textes espagnols et une nouvelle carte mémoire. Le reste est tiré de `host/*.c`. Les vrais contrôleurs,
une vraie souris, le glisser-déposer, le son, macOS et Windows n’ont pas été essayés.

## Sommaire

- [Le démarrer](#le-démarrer)
  - [Le BIOS](#le-bios)
  - [Toutes les options](#toutes-les-options)
  - [La langue](#la-langue)
- [Les touches](#les-touches)
- [Charger des fichiers](#charger-des-fichiers)
- [Cartes mémoire](#cartes-mémoire)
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
- [Le débogueur dans la fenêtre](#le-débogueur-dans-la-fenêtre)
- [L’enregistrement V32TRACE](#lenregistrement-v32trace)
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
apparaissent pendant six secondes au bas de l’image.

### Le BIOS

Vircon32 ne fait rien sans BIOS. Le programme prend le premier de :

1. `-B FILE`
2. la variable d’environnement `V32BIOS`
3. `StandardBios.v32` dans le répertoire du programme lui-même (et non le répertoire courant)

Rien n’est installé à côté d’un programme fraîchement compilé, donc soit vous copiez votre `StandardBios.v32` dans `build/native/`, soit vous définissez

```sh
export V32BIOS=$HOME/projects/v32sim/bios/StubBios.v32
```

StubBios n’affiche aucun logo, la cartouche démarre donc aussitôt. Sans aucun BIOS, la fenêtre dit
`Pas de BIOS : utilisez -B, ou déposez StandardBios.v32 sur la fenêtre`. Une cartouche nommée sur la ligne de commande est alors abandonnée :
déposez le BIOS, puis la cartouche.

### Toutes les options

| option | signification |
|---|---|
| `-B FILE` | le BIOS |
| `-M FILE` | la carte mémoire, à la place de celle propre à la cartouche. Elle est créée si elle n’existe pas |
| `--panel` | démarrer avec le panneau de débogage ouvert |
| `--features=LIST` | ne permettre que certaines choses ([plus bas](#restreindre-les-fonctions)) |
| `--fixed-rng[=N]` | les mêmes nombres aléatoires (graine `N`, 1 par défaut) et la même horloge à chaque exécution |
| `--host-math` | les instructions flottantes comme les calcule cet ordinateur |
| `--v32kbd[=PORT]` | un clavier v32io sur le port de manette `PORT`, de 0 à 3, 2 par défaut |
| `--v32mouse[=PORT]` | une souris v32io sur le port `PORT`, 3 par défaut |
| `--mouse-counts=N` | de combien la vraie souris se déplace pour un pas du v32mouse, de 1 à 16, 2 par défaut |
| `--v32dev-host=N=SPEC` | un périphérique de stockage ou série sur le canal `N` de v32dev, de 0 à 3 |
| `--v32trace[=PREFIX]` | enregistrer dès le début |
| `--v32trace-meta=FILE`, `--v32trace-labels=FILE` | où se trouvent les deux fichiers d’entrée de l’enregistreur |
| `--v32trace-norestart`, `--v32trace-continue` | ce que fait l’enregistreur sur un piège |
| `--lang=en\|es\|fr` | la langue des textes propres à v32emu |
| un nom ne commençant pas par `-` | la cartouche |

Il n’y a pas d’option `--help` à proprement parler : toute option que le programme ne connaît pas, `--help` comprise, affiche le texte d’utilisation et sort
avec le statut 1.

### La langue

Les textes propres à v32emu (messages, panneau, texte d’utilisation) existent en anglais, en espagnol et en français. Le choix se fait, dans l’ordre, par :
`--lang=es`, la variable d’environnement `V32EMU_LANG`, les langues que le système d’exploitation dit que vous préférez (la première d’entre elles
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
| F2 | redémarrer (éteindre puis rallumer) |
| F6 | active et désactive les nombres aléatoires figés |
| F7, F8 | active et désactive l’enregistrement ; place un marqueur |
| F9 | débogueur : arrêter, ou continuer |
| F10, Maj+F10, Ctrl+F10 | débogueur : `next`, `step`, `finish` |
| F11 | active et désactive le plein écran |
| Ctrl+Alt+K, Ctrl+Alt+M | passer le v32kbd ou le v32mouse au port suivant |
| Échap | quitter |
| panneau ouvert : 1 à 4 | choisir la page |
| panneau ouvert : P, puis N ou I | pause ; en pause, une trame ou une instruction |

Les touches de la manette sont prises d’après leur position (les *scancodes* de SDL, la touche physique, quelle que soit la lettre que votre disposition y imprime), ainsi
sur un clavier AZERTY français, le bouton B est la touche marquée W.

## Charger des fichiers

On peut déposer une cartouche ou un BIOS sur la fenêtre. Le programme les distingue à leurs huit premiers octets (`V32-BIOS`),
et non à leur nom. Dans les deux cas, la console est rallumée avec le nouveau fichier. Une cartouche inutilisable est retirée,
et la raison est affichée.

## Cartes mémoire

Sans `-M`, chaque cartouche reçoit sa propre carte, nommée d’après le fichier de la cartouche (`game.v32` reçoit `game.memc`), dans le
répertoire que SDL donne à une application pour ses données. Sous Linux :

```text
~/.local/share/v32tools/v32emu/game.memc
```

(`$XDG_DATA_HOME` change le début de ce chemin. Sous macOS et Windows, SDL utilise les emplacements habituels de ces systèmes ; non
essayé.) La carte est créée vierge la première fois et écrite à mesure que le programme sauvegarde, à la fin de la trame.

> [!IMPORTANT]
> La carte est choisie par le **nom de fichier seul**. Deux cartouches différentes appelées toutes deux `game.v32`, comme les rendus de deux
> étudiants, partagent une carte. Utilisez `-M` pour les séparer.

`-M card.memc` utilise un seul fichier pour tout ce qui est chargé, et le crée s’il n’existe pas. Une carte vierge est faite des huit octets
`V32-MEMC` suivis de 1 Mio de zéros, un script peut donc aussi en fabriquer une :

```sh
{ printf 'V32-MEMC'; head -c 1048576 /dev/zero; } > card.memc
```

## Manettes

La manette 1 est toujours connectée et répond toujours au clavier (sauf si un v32kbd a pris le clavier). Les contrôleurs que
SDL reconnaît prennent les manettes 1 à 4 dans l’ordre où ils sont trouvés, le premier partage donc la manette 1 avec les touches. En débrancher
un déconnecte sa manette, sauf la manette 1. Un message donne le port et le nom du contrôleur.

Les boutons sont associés **d’après leur position**, comme sur une manette SNES, et non d’après les lettres imprimées sur votre contrôleur :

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
de **gauche** maintenues (`Ctrl+Alt+F2`, `` Ctrl+Alt+` ``, `Ctrl+Alt+P`), ou en pause. Les caractères saisis suivent la disposition de clavier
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

Sous le tableau : le nombre de trames mesurées ; les **WAIT manqués**, les trames qui ont épuisé leurs cycles avant que le programme n’exécute
`WAIT`, leur logique a donc pris plus de 1/60 de seconde ; les **dessins perdus**, les trames dans lesquelles le budget du GPU s’est épuisé et où des commandes
de dessin ont été abandonnées ; les trames dans lesquelles se sont produits les maxima du CPU et du GPU ; le numéro de trame et la fréquence d’images de l’hôte ; et
le nombre d’effacements d’écran et de changements de texture dans la dernière trame.

La mesure commence avec la première trame de la cartouche, le logo du BIOS ne compte donc pas, et repart à zéro au redémarrage ou quand
vous appuyez sur `R`.

## Restreindre les fonctions

`--features` prend une liste de noms : `open`, `restart`, `panel`, `random`, `trace`, `fullscreen`, `devices`, `debugger`.

```sh
build/native/v32emu --features=restart,fullscreen game.v32        # seulement celles-ci
build/native/v32emu --features=-debugger,-trace game.v32          # toutes sauf celles-ci
```

Une fonction omise perd sa touche : `open` est le glisser-déposer, `panel` couvre le panneau, la pause et le pas à pas, `devices` les deux
cycles `Ctrl+Alt`, et ainsi de suite. Les options sur la ligne de commande fonctionnent toujours. Cela met de l’ordre dans une borne ou une démonstration ; ce n’est pas un verrou.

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

## Le débogueur dans la fenêtre

F9 arrête le programme et ouvre le débogueur de v32sim dans une zone de texte sous l’image. Les commandes, leurs abréviations et
leurs réponses sont celles de v32sim : `help`, `break`, `watch`, `step`, `next`, `finish`, `until`, `list`, `backtrace`, `locals`, `print`,
`x`, `set`, `asm`, `save`, `restore` et le reste. Le [chapitre 15](15-the-debugger.fr.md) le traite en entier.

- Tant que le programme est arrêté, ce que vous tapez est destiné au débogueur. Pendant qu’il s’exécute, au programme.
- Haut et Bas rappellent les commandes précédentes, PgUp et PgDn font défiler le texte, Échap efface la ligne, Entrée sur une ligne vide répète le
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
répertoire `Traces/` à côté des cartes mémoire, nommés d’après la cartouche et l’heure, plus une copie nommée `NAME_latest`.
`--v32trace=PREFIX` vous laisse choisir les noms (et ne fait pas de copie `latest`).

Pour une cartouche sans ces fichiers, F7 affiche seulement `Pas d'enregistrement : ...`. F7 enregistre à partir de ce moment. Si vous voulez un
enregistrement dont la ligne d’entrées puisse être rejouée depuis le début, utilisez `--v32trace`, ou appuyez sur F2 après F7.

## À vous d’essayer

1. Démarrez une cartouche avec `--panel`, appuyez sur `4`, et observez CPU % pendant que vous jouez. Appuyez sur `R` et notez que le maximum retombe au
   niveau actuel.
2. Appuyez sur `P`, puis `1`, puis `I` plusieurs fois. Le désassemblage descend d’une instruction à chaque fois, et les registres que cette
   instruction a écrits passent en jaune. `N` avance d’une trame entière.
3. Appuyez sur F9, tapez `backtrace`, puis `continue`. La zone de texte montre où en était le programme, et le jeu reprend.
4. Lancez `build/native/v32emu --lang=es --panel game.v32`. Les noms des pages et les chiffres de charge sont en espagnol.
5. Démarrez avec `-M new.memc`. Le fichier apparaît, long de 1048584 octets ; comparez-le avec celui que fabrique la commande ci-dessus (`cmp`).
6. Démarrez avec `--v32kbd` et appuyez sur F2 : rien ne redémarre, car la touche est allée au programme. `Ctrl+Alt+F2` redémarre.

Précédent : [Compiler le programme de bureau](02-building.fr.md) · Haut : [Sommaire](README.fr.md) · Suivant : [Le programme sans affichage et les tests](04-headless-and-tests.fr.md)
