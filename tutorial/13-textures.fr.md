[English](13-textures.md) | [Español](13-textures.es.md) | **Français**

# 13. L’éditeur de textures et les images

L’IDE a un éditeur d’images pour les textures et leurs régions, écrit entièrement en un seul fichier,
[`ide/pixels.js`](../ide/pixels.js). Ce chapitre montre comment travailler avec, puis comment il est fait : où résident les pixels, pourquoi
il écrit lui-même les fichiers PNG, comment une image devient un `VTEX` dans la cartouche, et comment ajouter un outil de dessin.

Le côté console des textures, des régions et des points d’ancrage est dans [v32ref](https://github.com/wedge1020/v32ref).

## Sommaire

- [Utiliser l’éditeur](#utiliser-léditeur)
  - [Ouvrir, créer et enregistrer](#ouvrir-créer-et-enregistrer)
  - [Outils et touches](#outils-et-touches)
  - [Couleurs et transparence](#couleurs-et-transparence)
  - [La sélection](#la-sélection)
  - [Taille et affichage](#taille-et-affichage)
- [Les régions](#les-régions)
  - [Les créer](#les-créer)
  - [Points d’ancrage, ordre et animation](#points-dancrage-ordre-et-animation)
  - [Le fichier .regions](#le-fichier-regions)
  - [Le source généré](#le-source-généré)
- [Comment il est fait](#comment-il-est-fait)
  - [Les couches de canvas](#les-couches-de-canvas)
  - [Les pixels sont des octets dans un seul tableau](#les-pixels-sont-des-octets-dans-un-seul-tableau)
  - [Pourquoi l’éditeur a son propre code PNG](#pourquoi-léditeur-a-son-propre-code-png)
  - [Événements de pointeur et zoom](#événements-de-pointeur-et-zoom)
  - [L’annulation](#lannulation)
  - [Prévenir l’IDE](#prévenir-lide)
- [Du PNG au VTEX](#du-png-au-vtex)
  - [Les autres formats d’image](#les-autres-formats-dimage)
- [Ajouter un outil de dessin](#ajouter-un-outil-de-dessin)
- [Essayez](#essayez)

## Utiliser l’éditeur

### Ouvrir, créer et enregistrer

Un clic sur un fichier `.png` dans la liste des fichiers de l’IDE l’ouvre dans l’éditeur. **+** avec un nouveau nom terminé par `.png` crée une
image transparente de 64 x 64 pixels. **Élargir** range l’émulateur pour donner toute la largeur à l’éditeur, jusqu’au prochain Exécuter.

Il n’y a pas de bouton d’enregistrement. Environ 0,4 seconde après un changement, l’éditeur encode l’image en PNG et la remet à l’IDE,
qui la stocke dans le projet (ou dans le dossier que vous avez ouvert ; voir le [chapitre 12](12-editor-and-projects.fr.md)).

Une texture de la console fait au plus 1024 x 1024 pixels. L’éditeur refuse d’ouvrir une image plus grande, et ses champs de taille s’arrêtent
à 1024.

### Outils et touches

Les touches agissent tant que le focus est dans l’éditeur (cliquez d’abord sur l’image). Le *focus* est la notion, pour le navigateur, de l’élément
qui reçoit le clavier, comme la fenêtre active d’un gestionnaire de fenêtres, un niveau plus bas.

| Outil | Touche | Ce qu’il fait |
|---|---|---|
| Crayon | `B` | dessine avec le pinceau (1 à 16 pixels, un carré) |
| Gomme | `E` | écrit du noir entièrement transparent, `0,0,0,0` |
| Ligne, Rectangle, Ellipse | `L`, `R`, `O` | faites glisser d’une extrémité ou d’un coin à l’autre. **Plein** remplit les deux formes. Avec Maj : lignes aux multiples de 45 degrés, carrés et cercles |
| Remplissage | `F` | remplissage par diffusion des pixels contigus ayant exactement la même valeur (haut, bas, gauche, droite) |
| Pipette | `I` | prend la couleur sous le pointeur. Alt+clic le fait depuis n’importe quel outil de dessin |
| Sélection | `S` | [la sélection](#la-sélection) |
| Régions | `G` | [les régions](#les-régions) |

| Touches | |
|---|---|
| `X` | échanger les deux couleurs |
| Ctrl+Z ; Ctrl+Y ou Ctrl+Maj+Z | annuler ; rétablir |
| `+` `=` et `-`, ou la molette de la souris | zoom |
| Espace+glisser, ou glisser avec le bouton du milieu | déplacer l’image |
| Ctrl+A, Ctrl+C, Ctrl+X, Ctrl+V | tout sélectionner, copier, couper, coller |
| Suppr ou Retour arrière | effacer la sélection (dans l’outil de régions : supprimer la région) |
| flèches ; avec Maj | déplacer la sélection de 1 pixel ; de 8 |
| Échap | abandonner la sélection |

Sur un Mac, Cmd tient lieu de Ctrl.

### Couleurs et transparence

Il y a deux couleurs. Le bouton gauche dessine avec la première, le bouton droit avec la seconde. Chacune a un alpha de 0
(invisible) à 255 (opaque) ; le champ hexadécimal accepte `#RRGGBB` ou `#RRGGBBAA`. **Dans cette image** énumère jusqu’à 64 des couleurs
visibles qu’utilise l’image, les plus fréquentes d’abord ; **Générales** est une palette fixe de 32. Dans les deux, un clic droit choisit la seconde couleur.

Dessiner remplace les pixels ; il n’y a pas de mélange. Un trait d’alpha 128 laisse des pixels d’alpha 128, quel que soit le nombre de fois où vous
repassez dessus. Une couleur d’alpha 0 peut aussi être dessinée, et son rouge, son vert et son bleu sont conservés dans le fichier. Le fond en damier n’existe
qu’à l’écran.

### La sélection

Faites glisser avec `S` pour sélectionner un rectangle. Faites glisser à l’intérieur pour déplacer ses pixels ; maintenez Ctrl ou Alt au début du glissement pour déplacer une
copie. Les pixels déplacés *flottent* : ce qui était dessous est mis de côté, de sorte qu’un nouveau déplacement le restitue. Les pixels totalement vides
(`0,0,0,0`) de la partie flottante laissent voir ce qui est dessous. La sélection se fixe quand vous choisissez un autre outil, appuyez sur
Échap ou commencez une nouvelle sélection.

Les boutons de retournement et de rotation agissent sur la sélection s’il y en a une, sinon sur toute l’image. Faire pivoter une image qui n’est pas
carrée échange sa largeur et sa hauteur.

### Taille et affichage

**Taille…** change la taille de l’image, soit en gardant les pixels en haut à gauche, soit en les redimensionnant au plus proche voisin (chaque nouveau
pixel copie un ancien pixel, sans mélange). Le redimensionnement déplace les régions avec lui. **Ajuster** choisit le plus grand cran de zoom qui montre
toute l’image ; les crans sont 1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48 et 64. À partir de 8x, une grille de pixels apparaît. **Tuiles** dessine une
seconde grille à la taille de tuile que vous réglez.

## Les régions

Une région est le rectangle d’une texture que dessine le GPU, plus un *point d’ancrage* (hotspot), le point qui tombe sur les coordonnées auxquelles vous
dessinez. Appuyez sur `G`.

### Les créer

| | |
|---|---|
| glisser sur un espace vide | une nouvelle région ; avec **Tuiles** activé, ses bords s’aimantent à la grille des tuiles |
| Maj+glisser | une nouvelle région à l’intérieur d’une région existante |
| glisser une région | la déplacer (son point d’ancrage suit) |
| glisser ses poignées | redimensionner la région choisie |
| glisser sa croix | déplacer le point d’ancrage, y compris hors du rectangle |
| **Trouver les sprites** | une région autour de chaque dessin séparé (les pixels d’alpha supérieur à 0 qui se touchent par un bord ou un coin ; les boîtes séparées par au plus 1 pixel vide sont réunies), numérotées dans l’ordre de lecture |
| **Découper en tuiles** | une région pour chaque tuile non vide |

Les deux derniers demandent confirmation avant de remplacer des régions existantes. Une nouvelle région a son point d’ancrage en haut à gauche, et 4096
régions au plus sont conservées.

### Points d’ancrage, ordre et animation

Les boutons sous **Point d’ancrage** le placent en haut à gauche, au centre (`(x0+x1+1)/2`, arrondi à l’inférieur, et de même pour y) ou en
bas au centre de la région. Les champs acceptent des nombres de -1024 à 2047.

L’ordre de la liste est la numérotation : la première région est la région 0. **Monter** et **Descendre** renumérotent. Les noms sont rendus
uniques sans tenir compte de la casse.

L’aperçu **Animation** joue la région choisie et celles qui la suivent, autant que le dit **Images**, chacune pendant **Trames
chacune** trames de la console (60 par seconde), les points d’ancrage superposés. C’est un aperçu seulement ; rien n’en est enregistré.

### Le fichier .regions

Les régions sont stockées à côté de l’image : `ship.png` a `ship.regions`. C’est un fichier texte du projet, et vous pouvez le modifier
à la main :

```text
# name  minx miny maxx maxy  hotx hoty   (the order of the lines numbers the regions, from 0)
walk_0  0 0 15 15  8 15
walk_1  16 0 31 15  24 15
```

Chaque ligne est un nom et six entiers. `#` commence un commentaire. Une ligne qui n’a pas exactement sept mots, ou dont le nom n’est
pas un identificateur, est ignorée sans message (`parse()` dans `pixels.js`). Le minimum et le maximum font tous deux partie de la région ; une
tuile de 16 pixels va donc de `0 ... 15`. L’éditeur réécrit tout le fichier quand les régions changent ; vos propres commentaires sont donc perdus.

### Le source généré

À chaque changement, l’IDE écrit aussi un fichier source pour votre programme (`regionsChanged()` dans `ide/ide.js`). Le langage
suit les fichiers du projet :

| Le projet a | Fichier écrit | Pour les définir |
|---|---|---|
| `.cs` | `ship_regions.cs` | `ShipRegions.Define(texture)` |
| `.cpp`, `.cc`, `.cxx` | `ship_regions.hpp` | `define_regions_ship( texture );` |
| `.bas` | `ship_regions.bi` | `define_regions_ship TEXTURE("ship.png")` |
| `.c` (et rien de ce qui précède), ou rien d’autre | `ship_regions.h` | `define_regions_ship( texture );` |
| `.lua`, `.p8` | `ship_regions.lua` | `define_regions_ship(texture)` |
| `.asm` seulement | `ship_regions.inc` | `call _define_regions_ship`, numéro de texture dans R0 |

Pour les deux régions ci-dessus, le fichier C est :

```c
// made from ship.regions by the IDE: changes made here will be lost
#ifndef SHIP_REGIONS_H
#define SHIP_REGIONS_H

#include "video.h"

#define SHIP_WALK_0 0
#define SHIP_WALK_1 1

#ifdef __V32CC__              // several source files may include this; the stock compiler has one, and no static
static
#endif
void define_regions_ship( int texture )
{
    select_texture( texture );
    select_region( SHIP_WALK_0 );
    define_region( 0,0, 15,15, 8,15 );
    select_region( SHIP_WALK_1 );
    define_region( 16,0, 31,15, 24,15 );
}

#endif
```

et en assembleur les mêmes données deviennent des instructions `out` :

```text
_define_regions_ship:
  out GPU_SelectedTexture, R0
  out GPU_SelectedRegion, SHIP_WALK_0
  out GPU_RegionMinX, 0
  ...
  ret
```

Les noms sont le nom de l’image et le nom de la région en majuscules (C# utilise à la place des constantes en `PascalCase`). BASIC compte les
sprites de toutes les images dans une seule suite, les constantes de chaque image commencent donc à un multiple de 256. Ce sont des fichiers source
ordinaires : une exportation du projet se compile aussi avec les outils en ligne de commande.

## Comment il est fait

`V32PIXELS.make(parent, callbacks)` construit les boutons et les champs de l’éditeur en HTML à l’intérieur de `parent` et renvoie un objet avec
`show`, `flush`, `hide` et quelques fonctions de lecture. Il ne sait rien des projets ni de l’émulateur, et c’est pourquoi
[`tests/pixels_page.py`](../tests/pixels_page.py) peut le tester sur une page à lui.

### Les couches de canvas

Un élément `<canvas>` est un rectangle de la page dans lequel un script peut peindre, un peu comme un client X peint dans une fenêtre. Son
*contexte 2D* est l’objet qui porte les appels de dessin. Un canvas n’a pas besoin d’être sur la page ; c’est alors un bitmap hors écran,
comme un pixmap. L’éditeur en utilise quatre :

| Canvas | Sur la page | Taille | Contient |
|---|---|---|---|
| visible | oui | la scène, en pixels de l’appareil | le damier, l’image agrandie, les grilles, les cadres des régions, les poignées |
| `off` | non | l’image, 1:1 | une copie des pixels, pour la mise à l’échelle |
| `checker` | non | 16 x 16 | le motif derrière les pixels transparents |
| aperçu | oui | 160 x 112 | l’animation |

`draw()` repeint tout à chaque fois : le damier, puis `off` agrandi avec `imageSmoothingEnabled = false` (pour que
les pixels restent des blocs carrés), puis les grilles et les surimpressions. Les outils ne l’appellent jamais directement. Ils appellent `redraw()`,
qui demande `draw()` avec `requestAnimationFrame`, le « appelle-moi juste avant ton prochain réaffichage » du navigateur. De nombreux changements
entre deux réaffichages coûtent un seul réaffichage, comme des événements expose regroupés.

`devicePixelRatio` est le nombre de pixels physiques par pixel CSS (2 sur un écran à haute densité). Le canvas visible est dimensionné en
pixels physiques, pour qu’un pixel agrandi ait des bords nets.

### Les pixels sont des octets dans un seul tableau

L’image n’est **pas** conservée dans un canvas. C’est un seul `Uint8ClampedArray` de `width * height * 4` octets, dans l’ordre R, V, B, A,
ligne par ligne depuis le haut. (Un *tableau typé* (typed array) est un bloc de mémoire contigu avec un type d’élément, ce que JavaScript a de plus proche d’un
tableau C.) Une seconde vue, `S.u32`, est un `Uint32Array` sur la même mémoire, de sorte qu’un pixel entier peut être comparé ou rangé comme un seul
mot ; les machines qui font tourner les navigateurs sont petit-boutistes, le mot vaut donc `0xAABBGGRR`, ce qui est aussi la façon dont la console écrit
les couleurs.

Tous les outils écrivent dans ce tableau : `stamp()` pour le pinceau, `line()` (Bresenham), `shape()`, `fill()` (un remplissage par lignes de balayage
avec sa propre pile, sans récursion). Ensuite `touch(rectangle)` note ce qui a changé, et `refresh()` ne copie que ce rectangle
dans `off` avec `putImageData`, l’appel qui écrit des octets bruts dans un canvas.

### Pourquoi l’éditeur a son propre code PNG

Un navigateur sait déjà lire et écrire le PNG : dessinez l’image dans un canvas, relisez-la avec `getImageData`. Ce chemin ne
préserve pas les octets. Un canvas peut stocker les couleurs **prémultipliées** par l’alpha (le rouge stocké sous la forme `red * alpha / 255`), et la relecture
divise de nouveau. L’arrondi fait perdre de l’information, et à l’alpha 0 il ne reste plus rien à diviser. Quatre pixels de couleur 200,100,50 avec
un alpha de 255, 128, 3 et 0, écrits avec `putImageData` et relus aussitôt dans Chromium 159 :

```text
200 100 50 255   199 100 50 128   170 85 85 3   0 0 0 0
```

Un navigateur peut aussi convertir les couleurs quand il décode une image portant un profil de couleur ou une valeur de gamma
(*gestion des couleurs*, color management), pour qu’elle paraisse juste sur votre écran. Pour une photographie, c’est correct ; pour des données de sprite, cela change les
nombres que recevra la console. `png2vircon` ne fait ni l’un ni l’autre, et l’IDE doit produire ce qu’il produit. Les canvas de l’éditeur
ne servent donc qu’à l’affichage, et les fichiers passent par deux fonctions propres à l’IDE :

- `encode()` dans `pixels.js` écrit un PNG RGBA à 8 bits : pour chaque ligne, elle essaie les filtres None, Sub et Up et garde celui
  dont la somme est la plus petite, puis compresse avec `CompressionStream('deflate')`, la zlib intégrée au navigateur, et ajoute elle-même les
  en-têtes de blocs et les CRC.
- `png()` dans [`ide/build.js`](../ide/build.js) lit n’importe quel PNG : tous les types de couleur, les profondeurs de 1 à 16, la palette, `tRNS`, les cinq
  filtres et l’entrelacement Adam7, en décompressant avec `DecompressionStream`. Le constructeur utilise la même fonction ; l’éditeur montre donc
  ce qui entre dans la cartouche.

Les deux sont `async`. Une fonction `async` rend aussitôt la main avec une *promesse* (promise), la poignée d’un résultat qui arrive plus tard ; `await`
suspend la fonction jusqu’à son arrivée, et d’autres événements sont traités entre-temps. `encode()` cède aussi le thread toutes les
12 ms (`await new Promise(ok => setTimeout(ok))`, un yield coopératif), parce que la page n’a qu’un thread pour votre script, la
souris et l’écran.

Le prix de cette façon de faire : le décodeur ne lit rien d’autre que les pixels. Les profils de couleur, le gamma et les blocs de texte sont ignorés,
et ne figurent pas dans le fichier que l’éditeur écrit. Une image que vous ne faites que regarder n’est pas touchée ; après la première modification, le fichier est
l’encodage propre à l’éditeur.

### Événements de pointeur et zoom

Les *événements de pointeur* (`pointerdown`, `pointermove`, `pointerup`) forment une seule interface pour la souris, le stylet et le doigt. Un *écouteur d’événements* (event listener)
est un callback enregistré sur un élément, comme un gestionnaire de signal dans une bibliothèque d’interface graphique. Sur `pointerdown`, `down()` appelle
`setPointerCapture`, pour que le canvas continue de recevoir les événements tant que le bouton est maintenu, même quand le pointeur le quitte (l’équivalent
d’un grab de pointeur sous X), et crée un objet `drag` avec `move(point)` et `up()`. Chaque outil est une paire différente de
ces deux fonctions.

`point()` convertit les coordonnées de la fenêtre en coordonnées de l’image : `floor((sx - ox) / zoom)`, où `ox, oy` est la position à l’écran
du coin de l’image. Le zoom à la molette maintient en place le pixel d’image situé sous le pointeur, en calculant la nouvelle
origine à partir de lui. L’écouteur de la molette est enregistré avec `passive: false`, ce qui est nécessaire pour appeler `preventDefault()` et empêcher la
page de défiler ; les incréments de la molette sont cumulés jusqu’à atteindre 40, pour qu’un pavé tactile ne saute pas à travers tous les crans de zoom.

Les outils de ligne, de rectangle et d’ellipse redessinent pendant le glissement : `show()` restaure le rectangle de la dernière tentative à partir d’un
instantané pris au début, puis redessine la forme.

### L’annulation

`begin()` copie toute l’image dans `snap` ; `end()` compare et conserve, pour le seul rectangle modifié, les octets avant
et après. Cette paire constitue une entrée d’historique, un long trait s’annule donc en une fois. Un changement de taille conserve les deux images entières, et un
changement de régions conserve les deux listes de régions. L’historique contient au plus 200 entrées, et abandonne les plus anciennes au-delà de 100 millions
d’octets. Il appartient à l’image ouverte : en ouvrir une autre commence un nouvel historique.

### Prévenir l’IDE

`later()` (re)lance une minuterie de 400 ms ; quand elle expire, `emit()` encode une copie des pixels et appelle `changed(bytes, name)`,
et `regions(text, name)` pour le fichier des régions. Les appels sont enchaînés sur une seule promesse (`queue`), ils arrivent donc dans l’ordre même
quand un encodage dure plus longtemps que l’intervalle avant le changement suivant. `flush()` fait de même immédiatement, et c’est ce que l’IDE attend avant de
compiler ou de changer de fichier.

## Du PNG au VTEX

À la compilation, `texture()` dans `ide/build.js` décode le PNG avec `png()` et enveloppe les octets :

| Décalage | Taille | Contenu |
|---|---|---|
| 0 | 8 | `V32-VTEX` |
| 8 | 4 | largeur, 32 bits petit-boutiste |
| 12 | 4 | hauteur |
| 16 | 4 x largeur x hauteur | pixels R, V, B, A, lignes depuis le haut |

Une image de 2 x 2 avec du rouge, un vert à demi transparent, un pixel transparent de couleur 17,34,51 et du bleu donne ces 32 octets :

```text
5633322d565445580200000002000000
ff0000ff00ff0080112233000000ffff
```

Rien n’est complété jusqu’à 1024 x 1024 et rien n’est prémultiplié. L’empaqueteur du même fichier (`pack()`) place les blocs `VTEX`
après le programme, dans l’ordre de la définition de ROM.

### Les autres formats d’image

L’éditeur modifie le PNG, et les fichiers `.vtex`, qu’il réécrit en `.vtex` ; le constructeur les prend tels quels. Le constructeur accepte aussi comme textures le JPEG, le GIF, le BMP, le WebP, le TGA, le TIFF, le PCX et les familles Netpbm, XPM et
ICO. Pour ceux-là, `texture()` appelle **MEDIAtoVIRCON** compilé en WebAssembly (une forme compilée du C que le navigateur peut
exécuter ; [chapitre 6](06-emscripten.fr.md)), depuis le `media.js` facultatif qu’une page charge quand un projet en a besoin pour la première fois. Sans
ce fichier, `drawn()` demande au navigateur de décoder l’image (`createImageBitmap` avec la prémultiplication et la conversion de couleurs
désactivées), mais les octets sont ensuite relus dans un canvas, avec les pertes montrées ci-dessus pour les pixels translucides. Un JPEG n’a pas de
transparence, cela ne compte donc pas pour lui.

## Ajouter un outil de dessin

Comme exemple détaillé : un outil qui remplace tous les pixels d’une couleur, n’importe où dans l’image, par la couleur du crayon. Un outil à clic
a besoin de trois choses : une entrée dans la table `TOOLS` (identificateur, touche, nom, icône), une fonction qui modifie `S.u32` entre
`begin()` et `end()`, et une branche dans `down()`. Le bouton de la barre d’outils, la touche, l’infobulle et l’état enfoncé viennent de la
table. La touche doit être libre : `B E L R O F I S G` et `X` sont prises.

```text
--- a/ide/pixels.js
+++ b/ide/pixels.js
   ['fill', 'F', () => tr('Fill'), ...], ['pick', 'I', () => tr('Pick a colour'), ...],
+  ['swapfill', 'P', () => tr('Replace a colour'), '<path d="M3 5h9l-3-3M13 11H4l3 3"/>'],
   ['select', 'S', () => tr('Select'), ...], ['regions', 'G', () => tr('Regions'), ...]];

     dirty = union(dirty, changedBox); redraw(); end();
   }
 
+  function recolour(x, y, v) {          // tous les pixels égaux à celui en x, y, partout dans l’image
+    const { w, u32 } = S, from = u32[y * w + x]; if (from === v) return;
+    begin();
+    for (let i = 0; i < u32.length; i++) if (u32[i] === from) {
+      const px = i % w, py = i / w | 0;
+      u32[i] = v; changedBox = union(changedBox, { x0: px, y0: py, x1: px, y1: py });
+    }
+    dirty = union(dirty, changedBox); redraw(); end();
+  }
+
   // ---- the selection ----

     else if (t === 'fill') { if (...) fill(p.x, p.y, word(colour(right))); }
+    else if (t === 'swapfill') { if (p.x >= 0 && p.y >= 0 && p.x < S.w && p.y < S.h) recolour(p.x, p.y, word(colour(right))); }
     else if (t === 'regions') { if (!right) drag = regionDrag(p); }
```

(Les lignes inchangées sont abrégées par `...`.) `begin()`, `end()` et `changedBox` donnent à l’outil l’annulation et l’enregistrement sans
autre code. Le nouveau nom dans `tr()` s’affiche en anglais tant que les autres langues ne l’ont pas
([chapitre 18](18-translating.fr.md)).

Ce correctif a été essayé dans Chromium sur une image de 8 x 8 avec trois pixels rouges et un bleu : touche `P`, un clic sur un pixel rouge :

```text
before      red 3 black 0 blue 1
tool swapfill
after click red 0 black 3 blue 1
after undo  red 3 black 0 blue 1
```

Un outil que l’on fait glisser renvoie plutôt un objet `drag` depuis sa branche ; copiez celui du crayon. Après un changement, exécutez `make ide`
([chapitre 10](10-the-ide.fr.md)) et `python3 tests/pixels_page.py`, et ajoutez vos vérifications à ce script.

## Essayez

1. Créez `ball.png` avec **+**. Appuyez sur `O`, cochez **Plein**, tracez un cercle en faisant glisser. Appuyez sur `G`, puis sur **Trouver les sprites** : une région
   apparaît autour du cercle. Appuyez sur **Centre** : la croix se déplace en son milieu, et `ball_regions.h` (ou le fichier de votre
   langage) contient les nouveaux nombres.
2. Tapez `#11223300` dans le champ hexadécimal et cliquez sur un pixel. Rien de visible ne change. Placez le pointeur sur le pixel : la
   ligne d’état montre `#11223300`, et c’est toujours le cas après être passé à un autre fichier et revenu.
3. Tracez un trait, appuyez sur Ctrl+Z, puis Ctrl+Y. Le trait entier disparaît et revient en une seule étape.
4. Déposez un PNG de 1025 x 16 pixels sur l’IDE et ouvrez-le. Au lieu de l’image, vous obtenez un message disant qu’une texture a au plus
   1024 x 1024 pixels.
5. Appliquez le correctif ci-dessus, exécutez `make ide`, et vérifiez que la barre d’outils a un bouton de plus et que Ctrl+Z annule son travail.

Précédent : [Dans l’IDE, l’éditeur et les projets](12-editor-and-projects.fr.md) · [Sommaire](README.fr.md) · Suivant : [Les éditeurs de sons et les décodeurs](14-sound.fr.md)
