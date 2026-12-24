[English](IDE.md) | [Español](IDE.es.md) | **Français**

# L’IDE

Un éditeur, `v32cc`, `v32c++`, `v32cs`, `V32BASIC`, `v32lua` et `v32as`, des éditeurs de textures, de musique et de sons, un empaqueteur de cartouches, l’émulateur et son débogueur dans une seule page web. Tout s’exécute dans le navigateur : pas de
programme serveur, rien à installer.

| fichier | contenu |
|---|---|
| `ide.html`, `ide.js`, `media.js` | pour un serveur web, à côté de `embed.js`. `media.js` est facultatif : voyez « Ce qui est compilé » |
| `v32ide.html` | tout dans un fichier, qui fonctionne aussi depuis le disque |

```
make ide V32CC=../v32cc V32AS=../v32as V32LUA=../v32lua V32CS=../v32cs V32CXX=../v32cxx V32BASIC=../V32BASIC     # avec les options de `make web` ; v32cc et v32as compilés au préalable (make dans chacun)
```

Pour `media.js`, une fois `tools/ffmpeg-web.sh FFMPEG_SOURCE PREFIX`, puis ajoutez aussi `FFMPEG_WEB=PREFIX MEDIACONV=../MEDIAtoVIRCON`.

`v32cc`, `v32c++`, `v32cs`, `V32BASIC`, `v32lua` et `v32as` sont les sources mêmes de ces projets, compilées en WebAssembly ; ce qu’ils acceptent et produisent est donc ce que fait la
ligne de commande.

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

**Ouvrir dossier** (Chrome, Edge) travaille au contraire sur un dossier de votre ordinateur : les fichiers y sont lus et enregistrés, et ce qu’un autre
éditeur a modifié entre-temps est lu avant chaque compilation. Les noms commençant par un point, et les dossiers nommés `obj`, `bin`, `build` et
`node_modules`, sont ignorés, de même que les cartouches, les archives et les programmes, et les fichiers de plus de 64 Mo. Tout le reste est lu, quelle que soit la fin de son
nom, puisque le programme peut être compilé à partir de lui. Le navigateur redemande à chaque visite.
Firefox et Safari ne permettent pas à une page de faire cela. Là, le bouton est **Importer dossier** : il fait un projet à partir d’une copie du dossier, comme le fait le dépôt d’un dossier sur la page dans
tous les navigateurs. Les changements restent dans le navigateur jusqu’à ce que vous **Exportiez**.

## Ce qui est compilé

- **C** : tous les fichiers `.c` du projet, ensemble (`v32cc -g -Wall`). Avec *Compiler le C comme le compilateur d’origine* (Options), c’est
  `main.c`, ou l’unique fichier `.c`, et ce qu’il inclut, dans le dialecte d’origine. *Utiliser la bibliothèque C* est le mode hébergé (*hosted*) de `v32cc`.
- **C++** : un projet avec des fichiers `.cpp` passe par `v32c++ -g`, tous ceux qu’aucun autre n’inclut étant compilés ensemble, puis par `v32cc` et `v32as`. Les fichiers d’en-tête `<v32/...>` y sont, et les dossiers
  nommés `inc`, `include` et `src` sont explorés pour les vôtres. v32c++ ne réunit pas C et C++ dans un même programme, les fichiers `.c` à côté des fichiers `.cpp` ne comptent donc que là où ils sont inclus. Ses
  bibliothèques (`.v32a`) ne sont pas disponibles ici. *Compiler le C avec v32c* (Options) prend de la même façon le C de l’ancien Unix, avec la bibliothèque C de v32c++.
- **BASIC** : un projet avec des fichiers `.bas` passe par `V32BASIC -g`, `v32cc` et `v32as`. Le programme est `main.bas`, ou le seul fichier qu’aucun autre ne nomme dans `'$INCLUDE`.
- **C#** : un projet avec des fichiers `.cs` passe par `v32cs -g`, tous ensemble, puis par `v32cc` et `v32as`. `--exceptions`, `--alloc=gc` et les options du même genre
  se mettent dans Options. Il n’y a pas de `v32opt` dans l’IDE, `-O2` et les options semblables sont donc ignorées.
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
- **Cartes Tiled** : chaque calque d’un fichier `.tmx` devient `obj/LAYER.vmap`, pour des inclusions de type `embed`.
- Les Makefiles et les scripts de compilation ne sont pas exécutés, mais certaines choses sont lues dans `Make.bat`, `Make.sh` et `Makefile` : à partir de quel fichier une texture ou un son de la définition de ROM est
  converti (`png2vircon art\ship\all.png -o obj\ship_all.vtex`), et si le C est compilé avec le `compile` d’origine, dont le dialecte est alors utilisé,
  ou avec `v32c` ; ainsi que les dossiers donnés avec `-I`.

Si un fichier `.c` porte le nom du programme (`main.c`) et qu’aucun fichier `.cpp` ne le porte, le projet est un projet C, et ses fichiers `.cpp` ne sont pas compilés.

Le débogueur connaît les fichiers par leur nom sans leur dossier : deux fichiers de même nom dans des dossiers différents n’en font qu’un pour lui.

## Les images et leurs régions

Un clic sur un fichier `.png` l’ouvre dans l’éditeur de textures ; **+** avec un nom finissant par `.png` en crée un nouveau. **Élargir** range
l’émulateur pour faire de la place, jusqu’au prochain Exécuter. Les images sont enregistrées à l’identique, couleur des pixels transparents comprise.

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

## Musique et effets : les fichiers `.tone`

Un clic sur un fichier `.tone` ouvre l’éditeur de musique ; **+** avec un nom finissant par `.tone` crée un petit morceau pour commencer. Ce sont des fichiers V32SYNTH, pour `#tone`, `--#tone`
et `%tone`, et ce qu’on entend est ce que produit `v32tone render` ; sur la console, les mêmes notes en diffèrent d’au plus quelques pas sur 65 536.

- Les morceaux, les effets et les instruments sont listés à gauche. Un instrument a son onde, son enveloppe, son vibrato, son glissando et son arpège, et un clavier pour l’essayer (aussi Z S X D C... et Q 2 W 3 E...).
- Un morceau est un **piano roll** ou le texte **MML** de ses canaux. Dans le piano roll, cliquez pour ajouter une note, faites-la glisser pour la déplacer, faites glisser sa fin pour sa durée. Un canal avec des répétitions ou
  d’autres éléments qui n’ont pas leur place dans un piano roll est d’abord développé, après vous l’avoir demandé.
- Seules les lignes qui changent sont écrites ; les commentaires et les espacements restent. **Texte** ouvre le fichier sous forme de texte, un clic dans la liste ramène l’éditeur.
- **Importer MIDI** fait des morceaux à partir d’un fichier `.mid`, **Exporter en WAV** en synthétise un.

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
| `data-bios="FILE"`, `data-fixed-rng[="N"]`, `data-lang="LL"` | comme dans WEB.fr.md |

`ide.js` trouve `embed.js` dans son propre dossier. Les projets appartiennent à l’adresse web sur laquelle se trouve la *page*. Sur un même serveur, les pages de différentes personnes
partagent cette adresse, un script d’une page pourrait donc lire les projets créés dans une autre, comme avec toute forme de stockage du navigateur.

## À l’intérieur

`ide/build.js` fabrique une cartouche à partir d’un ensemble de fichiers et ne connaît aucune page (`tests/ide.js` l’exécute dans Node) ; `ide/worker.js` l’exécute hors du thread de la page ;
`ide/pixels.js`, `ide/tone.js` et `ide/wave.js` sont les éditeurs de textures, de musique et de sons, sans dépendances ; `ide/audio.js` et
`ide/audio/` décodent les sons et exécutent V32SYNTH en WebAssembly ; `ide/editor.mjs` est CodeMirror 6, assemblé par `tools/editor.sh` dans le `editor.js` versionné ; `ide/ide.js` est la page. Elle pilote l’émulateur par
`window.v32emu` (fin de `web/page.js`), que d’autres pages peuvent aussi utiliser.
