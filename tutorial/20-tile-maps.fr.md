[English](20-tile-maps.md) | [Español](20-tile-maps.es.md) | **Français**

# 20. Les cartes de tuiles et Tiled

Une carte de tuiles est un tableau à deux dimensions de petits entiers, un pour chaque case d’un niveau, accompagné d’une image qui contient les cases. Ce chapitre donne la partie du format `.tmx` de Tiled que lisent les outils et l’IDE,
les nombres qu’un programme reçoit, l’éditeur de cartes de l’IDE, la ligne qui fait entrer un calque dans un programme dans chaque langage, les fichiers `.vmap` dont la méthode d’origine a besoin, et les deux sources qui sont derrière : `ide/tmx.js`, qui lit et
écrit le fichier, et `ide/tiles.js`, qui est l’éditeur.

## Sommaire

- [Le fichier](#le-fichier)
  - [Identifiants de tuiles et firstgid](#identifiants-de-tuiles-et-firstgid)
  - [Les bits de retournement](#les-bits-de-retournement)
  - [Comment sont écrites les données d’un calque](#comment-sont-écrites-les-données-dun-calque)
  - [Un jeu de tuiles dans son propre fichier](#un-jeu-de-tuiles-dans-son-propre-fichier)
- [Les nombres que reçoit un programme](#les-nombres-que-reçoit-un-programme)
- [L’éditeur](#léditeur)
- [Dans le programme](#dans-le-programme)
- [Les fichiers .vmap](#les-fichiers-vmap)
  - [Un .vmap dans `#tilemap`](#un-vmap-dans-tilemap)
  - [Scripts de compilation et calques de même nom](#scripts-de-compilation-et-calques-de-même-nom)
- [À l’intérieur de tmx.js](#à-lintérieur-de-tmxjs)
  - [L’arbre XML](#larbre-xml)
  - [Le réécrire](#le-réécrire)
- [À l’intérieur de tiles.js](#à-lintérieur-de-tilesjs)
  - [L’état et les pinceaux](#létat-et-les-pinceaux)
  - [L’historique](#lhistorique)
  - [Le dessin](#le-dessin)
- [Comment l’éditeur est branché](#comment-léditeur-est-branché)
- [Essayez](#essayez)

## Le fichier

[Tiled](https://www.mapeditor.org) est un éditeur de cartes de bureau. Son fichier `.tmx` est du XML : on peut donc le lire, le comparer et le garder sous gestion de versions comme n’importe quel texte. Voici une carte entière de 8 x 4 cases :

```text
<?xml version="1.0" encoding="UTF-8"?>
<map version="1.10" orientation="orthogonal" width="8" height="4" tilewidth="16" tileheight="16" infinite="0">
 <tileset firstgid="1" name="tiles" tilewidth="16" tileheight="16" tilecount="4" columns="4">
  <image source="tiles.png" width="64" height="16"/>
 </tileset>
 <layer id="1" name="Walls" width="8" height="4">
  <data encoding="csv">
2,2,2,2,2,2,2,2,
2,0,0,0,0,0,0,2,
2,0,0,0,0,0,0,2,
2,2,2,2,2,2,2,2
</data>
 </layer>
</map>
```

| Élément | Ce que les outils en prennent |
|---|---|
| `map` | `width` et `height` en cases, `tilewidth` et `tileheight` en pixels |
| `tileset` | `firstgid` ; pour l’éditeur, aussi l’image, la taille des tuiles, `spacing` et `margin` |
| `image` | `source`, un chemin **relatif au fichier qui le nomme** |
| `layer` | `name`, `visible`, et son `data` |
| `group` | un dossier de calques ; les calques qui sont dedans comptent |

Les objets, les groupes d’objets, les calques d’image, les propriétés personnalisées et tout le reste n’intéressent pas le tableau du programme. Ils sont conservés tels quels (voyez [Le réécrire](#le-réécrire)).

### Identifiants de tuiles et firstgid

Un nombre dans un calque est un **gid**, un identifiant global de tuile (*global tile id*). `0` signifie qu’il n’y a rien. Chaque jeu de tuiles d’une carte a un `firstgid` et possède les gid à partir de là : avec `firstgid="1"`, le gid 1 est la première tuile de l’image (en haut
à gauche), le gid 2 la deuxième, ligne par ligne. Une carte qui a deux jeux de tuiles peut avoir `firstgid="1"` et `firstgid="65"` ; le gid 66 est alors la deuxième tuile de la seconde image.

### Les bits de retournement

Tiled peut montrer une tuile en miroir ou tournée sans seconde copie de son image. Il le note dans les bits de poids fort du gid :

| Bit | Signification |
|---|---|
| `0x80000000` | en miroir de gauche à droite |
| `0x40000000` | en miroir de haut en bas |
| `0x20000000` | en miroir par rapport à la diagonale (avec l’un des autres : tournée de 90 degrés) |

Ainsi, `2147483650` est la tuile 2, en miroir de gauche à droite. `tmx.js` traite les quatre bits de poids fort, `0xF0000000`, comme des marques et non comme une partie du nombre.

### Comment sont écrites les données d’un calque

La propriété de carte « Tile Layer Format » de Tiled décide de ce qui se trouve à l’intérieur de `<data>` :

| `encoding`, `compression` | Contenu | Lu par l’IDE et les v32tools |
|---|---|---|
| `csv` | des gid décimaux séparés par des virgules | oui |
| aucun | un élément `<tile gid="..."/>` par case | oui |
| `base64` | 4 octets par case, petit-boutistes, sous forme de texte Base64 | oui |
| `base64` avec `zlib` ou `gzip` | la même chose, d’abord compressée | oui |
| `base64` avec `zstd` | Zstandard | non |
| des éléments `<chunk>` | une carte « infinie » | non |

Pour les deux qui ne sont pas lus, changez la propriété dans Tiled. L’éditeur écrit en CSV un calque que vous avez modifié.

### Un jeu de tuiles dans son propre fichier

Une carte peut dire `<tileset firstgid="1" source="terrain.tsx"/>`. Le fichier `.tsx` est l’élément `<tileset>` seul, avec son `<image>`, et peut être partagé entre plusieurs cartes. Le chemin de `source` part du dossier de la carte, et le
chemin de l’image à l’intérieur du `.tsx` part du dossier du fichier `.tsx`. L’éditeur suit les deux, montre les tuiles, et ne propose pas de changer l’image ni la taille des tuiles, puisque ce serait une modification du fichier partagé.

## Les nombres que reçoit un programme

Le convertisseur d’origine, `tiled2vircon`, écrit un fichier par calque : 32 bits par case, ligne par ligne, la ligne du haut d’abord. Le nombre est le gid moins le `firstgid` de la carte, et un gid inférieur à `firstgid` (donc aussi 0) compte pour
`firstgid`. Les v32tools et l’IDE suivent la même règle :

```js
const numbers = (map, layer) => { const f = first(map); return layer.tiles.map(t => Math.max((t & ~FLIPS) >>> 0, f) - f); };
```

La conséquence à retenir : **une case vide et la première tuile de l’image valent toutes deux 0.** Laissez vide la première tuile de l’image, et la tuile *n* de l’image est le nombre *n* dans le programme.

Quand une carte sort de l’ordinaire, les deux méthodes diffèrent. Ce tableau vaut pour `tiled2vircon` v26.11.05, d’après son source :

| | `tiled2vircon` | IDE et v32tools |
|---|---|---|
| plusieurs jeux de tuiles | soustrait le `firstgid` du premier élément `<tileset>` | soustrait le plus petit `firstgid` |
| calques à l’intérieur d’un groupe | ignorés | lus |
| `<data>` | CSV seulement | CSV, XML, Base64 |
| tuiles retournées ou tournées | les marques ne sont pas retirées : le miroir gauche-droite a donné 0, les deux autres sont restées dans le nombre | marques retirées, avec un avertissement du compilateur ou de l’assembleur |

Une tuile retournée est donc dessinée non retournée par un programme compilé avec les v32tools. Un programme qui veut une tuile en miroir doit l’avoir dans l’image, ou dessiner cette région avec une échelle en x négative.

## L’éditeur

Un clic sur un fichier `.tmx` dans l’IDE ouvre l’éditeur. **+** avec un nom qui se termine par `.tmx` crée une carte de 40 x 23 cases de 16 x 16 pixels, ce qui couvre l’écran de 640 x 360.

1. Choisissez l’image à droite. Les tuiles y sont côte à côte ; donnez leur largeur et leur hauteur.
2. Cliquez sur une tuile, ou faites glisser sur plusieurs, pour faire le pinceau.
3. Peignez.

| Outil | Touche | |
|---|---|---|
| pinceau | B | peint la tuile ou le bloc choisi ; en faisant glisser, on peint une ligne |
| gomme | E | vide des cases |
| remplissage | F | la zone contiguë d’un même gid ; un pinceau en bloc se répète comme un motif |
| rectangle | R | rempli avec le pinceau, répété |
| sélection | S | Suppr la vide ; Ctrl+C et Ctrl+X en font le pinceau, la coupe la vide en plus |
| prendre une tuile | I, ou le bouton droit | prend une tuile, ou plusieurs en faisant glisser, sur la carte |
| déplacer la vue | H, Espace+glisser, le bouton du milieu | + et - ainsi que la molette zooment |

**Numéros** écrit dans chaque case du calque courant ce que le programme lira. La ligne d’état sous la carte dit la même chose pour la case qui est sous la souris, et le signale quand la tuile est retournée.

Les calques sont énumérés comme ils sont empilés, celui du dessus en premier. Les calques situés au-dessus de celui que vous peignez sont dessinés en pâle. On ne peut pas peindre un calque masqué. **Taille…** ajoute ou retire des cases à droite et en bas ; ce qui est là reste en
haut à gauche. L’annulation (Ctrl+Z, Ctrl+Y) couvre la peinture, les calques et la taille. La case à cocher qui masque un calque est écrite dans le fichier (`visible="0"`) et n’est pas une étape d’annulation.

> [!NOTE]
> Choisir une autre image, ou changer la taille des tuiles, modifie des attributs de l’élément `<tileset>` et de son `<image>`. Le reste demeure, dont les données par tuile (propriétés, formes de collision, animations), `spacing` et
> `margin`. Les données par tuile vont par numéro de tuile, et après le changement un numéro peut désigner une autre tuile : vérifiez une telle carte dans Tiled.

Les modifications sont enregistrées d’elles-mêmes, comme avec les autres éditeurs.

## Dans le programme

Au bas du panneau se trouve la ligne qui fait entrer le calque courant dans le programme, dans le langage du projet, avec un bouton **Copier**. Le nom est le nom du fichier sans `.tmx`, en majuscules pour le C et le C++ et tel quel pour les autres ; pour le
deuxième calque et les suivants, le nom du calque lui est ajouté, ainsi qu’à la ligne.

| | | une tuile |
|---|---|---|
| C, C++ | `#tilemap LEVEL "level.tmx" "Walls"` | `LEVEL[y][x]` |
| C# | `#tilemap level "level.tmx" "Walls"` | `level[y, x]` |
| BASIC | `TILEMAP level, "level.tmx", "Walls"` | `level(y, x)` |
| Lua | `--#tilemap level "level.tmx" "Walls"` | `tilemap.get(level, x, y)` |
| assembleur | `%tilemap _level "level.tmx" "Walls"` | `_level + y * _level_WIDTH + x` est son adresse |

Sans nom de calque, c’est le premier calque de tuiles de la carte. Avec le tableau viennent les constantes (ici pour le C ; elles prennent le nom du tableau) `LEVEL_WIDTH` et `LEVEL_HEIGHT` (en cases) et `LEVEL_TILE_WIDTH` et `LEVEL_TILE_HEIGHT` (en pixels) ; en assembleur, elles commencent par
le tiret bas du nom. Aucune étape de conversion ni aucune entrée dans la définition de ROM ne sont nécessaires : le compilateur ou l’assembleur lit lui-même le fichier `.tmx`, en ligne de commande aussi. `v32cc -E` montre ce que représente une ligne `#tilemap` (la carte ci-dessus) :

```text
$ v32cc -E m.c
# 1 "m.c"
static const __attribute__((__v32cc_rom__)) int LEVEL[4][8] = {{1,1,1,1,1,1,1,1,},{1,0,0,0,0,0,0,1,},{1,0,0,0,0,0,0,1,},{1,1,1,1,1,1,1,1,},};
void main( void ) { int t = LEVEL[1][0]; }
```

Les données sont dans la ROM de la cartouche. Le modèle « C : une carte de tuiles où se promener » de **Nouveau** est un programme complet autour d’une telle ligne : il dessine le calque à chaque trame et arrête un personnage devant les tuiles de brique.

## Les fichiers .vmap

Un programme écrit pour le compilateur d’origine n’a pas de `#tilemap`. Il inclut la sortie du convertisseur :

```c
embedded int[ 4 ][ 8 ] level = "obj/level/Walls.vmap";
```

et en assembleur, `datafile _level "obj/level/Walls.vmap"`. En ligne de commande, `tiled2vircon` doit avoir été exécuté auparavant. Dans l’IDE, rien n’exécute `tiled2vircon` ; `layers()` dans `ide/build.js` produit les mêmes fichiers en mémoire
avant le démarrage du compilateur, à partir de chaque `.tmx` du projet :

| Chemin | Pourquoi |
|---|---|
| `obj/LAYER.vmap` | ce que nomment la plupart des sources |
| `obj/MAP/LAYER.vmap` | sépare les calques de même nom dans plusieurs cartes |
| `FOLDER/LAYER.vmap` | quand un fichier de compilation du projet donne `tiled2vircon MAP.tmx -o FOLDER` |

Quand le C est compilé dans le dialecte d’origine (la case dans les Options, ou un fichier de compilation qui appelle `compile`), le panneau de l’éditeur montre la ligne `embedded` à la place de `#tilemap`.

Deux conséquences :

- Un fichier `.tmx` qui ne peut pas être lu (infini, Zstandard) arrête la compilation, même si aucun source ne le nomme.
- Un fichier du projet l’emporte sur celui qui est généré. Un `obj/Walls.vmap` périmé, arrivé avec un `.zip` importé, est utilisé à la place de la carte. Supprimez-le. (**Ouvrir dossier** laisse `obj/` de côté.)

### Un .vmap dans `#tilemap`

Les directives acceptent aussi un `.vmap`, avec sa taille, car le fichier n’en a pas : `#tilemap LEVEL "ground.vmap" 40 23` (en BASIC, avec des virgules). `line()`, dans `ide/tiles.js`, écrit cette ligne quand un `.vmap` est ouvert.
L’éditeur fait du fichier une carte à un seul calque (`V32TMX.raw()` : la tuile *n* reçoit l’id *n* + 1, et 0 est une place vide), et la remet en nombres à l’enregistrement (`V32TMX.words()`). `frameOf()`, dans `ide/ide.js`, trouve la
largeur et garde l’image et la taille des tuiles avec le projet. Voir [IDE.fr.md](../docs/IDE.fr.md#cartes-de-tuiles--les-fichiers-tmx).

### Scripts de compilation et calques de même nom

Les fichiers de compilation (`Make.bat`, `Make.sh`, `Makefile` et leurs parents) ne sont pas exécutés. `conversions()` lit leurs lignes, et pour une ligne qui a un fichier `.tmx` et `-o FOLDER`, elle retient le dossier.

Si deux cartes ont toutes deux un calque `Ground`, `obj/one/Ground.vmap` et `obj/two/Ground.vmap` sont justes l’un et l’autre. `obj/Ground.vmap` ne peut être que l’un des deux : celui de la carte qui vient en dernier dans l’ordre alphabétique, à moins que les cartes n’aient
leurs propres dossiers d’après un fichier de compilation. Le journal de compilation nomme les deux.

## À l’intérieur de tmx.js

`tmx.js` ne contient aucune page. L’éditeur, le constructeur (dans le worker) et les tests sous Node le chargent tous.

### L’arbre XML

Un navigateur a un analyseur XML, `DOMParser`, mais pas dans un worker ni dans Node, et réécrire un document analysé change les espacements et les guillemets. `tmx.js` a le sien, petit. Un nœud est un objet `{ name, a, in }` : le nom
de l’élément, ses attributs et son contenu, le contenu étant une liste de nœuds **et de chaînes**. Tout ce qui est entre les balises (indentation, sauts de ligne, commentaires, déclaration XML) reste une chaîne dans cette liste. L’impression tient en une ligne :

```js
const print = n => typeof n === 'string' ? n : n.name ? `<${n.name}${Object.entries(n.a).map(([k, v]) => ` ${k}="${coded(v)}"`).join('')}${n.in.length ? `>${n.in.map(print).join('')}</${n.name}>` : '/>'}` : n.in.map(print).join('');
```

`read()` renvoie un objet destiné aux programmes (`width`, `height`, `tw`, `th`, `sets`, `layers`) dans lequel chaque calque et chaque jeu de tuiles garde une référence à son nœud, `doc` étant l’arbre entier. Le `tiles` d’un calque est un `Uint32Array` (un
`uint32_t[]` du C) de gid bruts, bits de retournement compris, pour qu’ils survivent aux modifications. Les données compressées sont décompressées avec le `DecompressionStream` du navigateur, et c’est pourquoi `read()` est asynchrone : elle renvoie une promesse, et l’appelant
écrit `await`.

L’expression régulière n’est pas un analyseur XML validant. Elle lit ce qu’écrit Tiled ; un fichier endommagé (un élément fermé par un autre nom, ou non fermé) est signalé.

### Le réécrire

`write(map)` modifie l’arbre là où l’objet en diffère, puis imprime l’arbre. Les données d’un calque ne sont réécrites que si ses tuiles ont changé :

```js
    if (!l.was || l.was.length !== l.tiles.length || l.tiles.some((t, i) => t !== l.was[i])) {
      let d = kid(l.node, 'data'); if (!d) l.node.in.push('\n  ', d = { name: 'data', a: {}, in: [] }, '\n ');
      d.a = { encoding: 'csv' }; d.in = [csv(l, map.width)]; l.was = l.tiles.slice();
    }
```

Ainsi, un calque qui était stocké compressé, et que vous n’avez pas touché, reste compressé. En dehors de cela, `write()` fixe les attributs de taille de la carte, ajoute ou retire des éléments `layer` et `tileset`, met les calques dans leur ordre et
fixe `nextlayerid`, que Tiled emploie pour numéroter les nouveaux calques. Les valeurs d’attribut sont écrites avec des guillemets doubles et les entités habituelles ; un fichier qui employait pour elles une autre forme diffère donc aussi en cela.

## À l’intérieur de tiles.js

`V32TILES.make(parent, on)` construit les éléments de l’éditeur à l’intérieur de `parent` et renvoie `{ show, flush, hide, ... }`. Il ne sait rien des projets : ce dont il a besoin de la part de l’IDE, il le reçoit sous forme de fonctions dans `on` (`files()`, `language()`,
`stock()`, `changed(text, name)`, `error(text)`).

### L’état et les pinceaux

Tout ce que sait l’éditeur est dans un seul objet, `S` : le nom du fichier, la `map` issue de `tmx.js`, le calque courant `at`, l’outil `tool`, le pinceau `brush`, le zoom et le défilement, la sélection, et les listes d’annulation et de rétablissement. Un pinceau est
`{ w, h, ids }`, une petite carte à lui seul, qu’il vienne de la palette, d’une prise sur la carte ou de Ctrl+C. Une gomme et un pinceau d’une tuile ne diffèrent que par le gid qu’ils écrivent. Dans un pinceau en bloc, les places vides sont
sautées, de sorte qu’un bloc percé de trous peut être tamponné par-dessus un fond :

```js
  function stamp(p) { const [x, y] = corner(p), b = S.brush; for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) if (b.ids[j * b.w + i] || b.w * b.h === 1) set(x + i, y + j, b.ids[j * b.w + i]); }
```

La souris signale des positions moins souvent qu’elle ne bouge ; en faisant glisser, on peint donc les cases situées sur la droite qui va de la dernière à celle-ci (`along()`, l’algorithme de Bresenham).

### L’historique

Il y a deux sortes d’étapes. Un trait, un remplissage ou un rectangle n’enregistre que les cases qui ont changé : `{ layer, cells, a, b }`, les indices et les gid avant et après. `set()` note l’ancienne valeur la première fois qu’un trait
touche une case. Une modification de la structure (taille, calques, jeu de tuiles) enregistre toute la liste des calques avant et après ; les tableaux sont d’abord copiés, de sorte que les anciens restent comme ils étaient. La liste est coupée à 300 étapes ou à 4 millions
de cases enregistrées.

Après une modification, `later()` attend 400 ms de calme, puis `flush()` appelle `write()` et remet le texte à l’IDE. Passer à un autre fichier, ou compiler, déclenche l’écriture tout de suite.

### Le dessin

La carte est dessinée sur un `<canvas>`, un rectangle de pixels que peint le script. Rien n’est redessiné sur-le-champ : `redraw()` demande au navigateur d’appeler `draw()` avant le prochain rafraîchissement de l’écran, et les demandes suivantes sont
abandonnées jusque-là. `draw()` calcule quelles cases sont dans la vue, de `x0` à `x1` et de `y0` à `y1`, et ne dessine que celles-là, avec `drawImage`, qui copie un rectangle de l’image des tuiles. Une carte peut avoir jusqu’à 2^20 cases.

En zoom très éloigné, plus de 30 000 cases sont en vue et un `drawImage` pour chacune est trop lent. `averages()` réduit une fois pour toutes chaque tuile à un pixel, puis chaque calque est peint comme une image d’un pixel par case, agrandie.

La palette de droite est un second canvas, avec tous les jeux de tuiles les uns sous les autres. Une tuile dont l’image manque est dessinée d’une couleur unie tirée de son numéro, de sorte qu’une carte qui a perdu son image reste lisible.

## Comment l’éditeur est branché

L’IDE appelle *studio* un éditeur pour une sorte de fichier ([chapitre 12](12-editor-and-projects.fr.md)). L’éditeur de cartes est une entrée de la table de `ide/ide.js` :

```js
  tiles: { files: /\.tmx$/i, make: at => V32TILES.make(at, { ...also, files: () => files, stock: () => language() === 'c' && !!chosen().stock }), show: (s, f) => s.show(f, files[f]) },
```

Le reste est à ces endroits :

| Où | Quoi |
|---|---|
| `ide/ide.js` | `EDITORS` contient `tiles`, une page peut donc l’omettre ([chapitre 21](21-configuring-the-ide.fr.md)) ; **+** fait `V32TMX.blank(40, 23, 16, 16)` ; `tmx` et `tsx` sont des fichiers texte |
| `ide/tiles.css` | ajoutée à la feuille de style après `pixels.css`, dont elle réemploie les classes |
| `ide/build.js` | `maps()` et `layers()` |
| `tools/ide.py` | `tmx.js` va dans le worker et dans la page, `tiles.js` dans la page |
| `tests/tiles_page.py` | pilote l’éditeur dans Chromium |

Sans l’éditeur (un `data-editors` sans `tiles`), un fichier `.tmx` s’ouvre comme du texte dans l’éditeur ordinaire.

## Essayez

1. **Nouveau**, « C : une carte de tuiles où se promener », **Exécuter**. Ouvrez `level.tmx` et cochez **Numéros** : l’herbe montre 1 et les murs de brique 2. Peignez un mur en travers du chemin, exécutez de nouveau : le personnage s’y arrête.
2. Dans `level.tmx`, appuyez sur **+** sous Calques. La ligne du bas nomme maintenant le nouveau calque et un second nom, `LEVEL_LAYER`. Annulez, et il a disparu.
3. **Exporter**, décompressez le `.zip`, et comparez `level.tmx` avant et après avoir peint une case (exportez deux fois). Seul le texte de `<data>` diffère, et à la première modification `nextlayerid` peut être ajouté.
4. Sur une page avec `data-editors=""`, ouvrez `level.tmx` comme du texte et changez un `2` en `2147483650`. **Compiler** : un avertissement dit que des marques de retournement ont été retirées, et le programme montre la tuile non retournée.
5. Placez ceci dans un dossier `game` à côté de `v32emu`, avec une copie de la carte ci-dessus sous le nom `level.tmx`, et exécutez `node n.js` :

   ```js
   const T = require('../v32emu/ide/tmx.js'), fs = require('fs');
   T.read(fs.readFileSync('level.tmx')).then(m => {
     for (const l of m.layers) console.log(l.name, m.width, 'x', m.height, Array.from(T.numbers(m, l).subarray(0, m.width)).join(' '), '...');
   });
   ```

   Il affiche `Walls 8 x 4 1 1 1 1 1 1 1 1 ...` : le gid 2 avec `firstgid="1"` est la tuile 1.

Précédent : [Le maintenir en service](19-maintenance.fr.md) · [Sommaire](README.fr.md) · Suivant : [Décider de ce qu’offre une page](21-configuring-the-ide.fr.md)
