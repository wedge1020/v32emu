[English](WEB.md) | [Español](WEB.es.md) | **Français**

# v32emu dans des pages web

`make web` place ceci dans `build/web/` :

| fichier | contenu |
|---|---|
| `embed.js` | tout : l’émulateur, les commandes de la page, StubBios. N’importe quelle page peut le charger, depuis n’importe quel serveur |
| `index.html` | la page simple de l’émulateur : placez-la à côté de `embed.js` |
| `v32emu.html` | la même page avec `embed.js` à l’intérieur : un seul fichier, qui fonctionne aussi depuis le disque |
| `ide.html`, `ide.js`, `v32ide.html` | l’IDE, si `make ide` a été lancé : voyez [IDE.fr.md](IDE.fr.md) |

Un serveur web n’a qu’à distribuer des fichiers. Rien ne s’y exécute, et il n’a pas besoin d’en-têtes particuliers.

## Un seul émulateur, de nombreuses pages

Placez `embed.js` à un seul endroit sur le serveur. Une page située ailleurs, dans le dossier personnel d’un étudiant par exemple, est alors aussi petite que ceci :

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Project 3</title>
<div data-v32emu data-cart="game.v32" data-features="reload,restart,panel,fullscreen,sound,status"></div>
<script src="/v32emu/embed.js"></script>
```

`game.v32` est cherché à côté de **cette page**, et non à côté de `embed.js`. Quand `embed.js` est mis à jour, chaque page dispose du nouvel
émulateur à sa prochaine ouverture. **Recharger** relit la cartouche, donc après `make`, un clic montre la nouvelle compilation.

`tools/v32page.py` écrit de telles pages (il n’a besoin que de python3) :

```
v32page.py game.v32 --server /v32emu                        # game.html : petite, utilise l'émulateur du serveur
v32page.py game.v32 --server https://HOST/v32emu --js       # la même pour une page ouverte depuis le disque (voir plus bas)
v32page.py game.v32                                         # game.html avec tout à l'intérieur, à distribuer
v32page.py game.v32 --features restart,fullscreen,sound     # ... avec seulement ces commandes
```

### Les pages ouvertes depuis le disque
Une page ouverte en `file://` peut utiliser le `embed.js` d’un serveur, mais les navigateurs ne la laissent pas lire les fichiers voisins. Trois façons
de contourner cela :

- `--js` place la cartouche dans `game.v32.js`, qu’une telle page peut charger. Relancez-le après chaque compilation (une ligne dans le
  Makefile s’en charge).
- Une page sans `data-cart` : l’étudiant ouvre la cartouche avec le bouton. Dans Chrome et Edge, la page garde la main sur
  le fichier, et Recharger lit la nouvelle compilation. Firefox et Safari demandent de l’ouvrir de nouveau.
- Le dossier web de l’étudiant au lieu du disque, où tout fonctionne sans rien faire.

## Ce qu’une page peut régler

Les attributs de l’élément `data-v32emu` :

| attribut | |
|---|---|
| `data-cart="FILE"` | la cartouche à exécuter. La page n’en ouvre alors aucune autre, sauf si `open` figure parmi les fonctions |
| `data-features="LIST"` | seulement celles-ci ; ou `-panel,-trace` : toutes sauf celles-là |
| `data-bios="FILE"` | un BIOS autre que StubBios |
| `data-card="FILE"` | la carte mémoire avec laquelle commencer, la première fois |
| `data-fixed-rng[="N"]` | les mêmes nombres aléatoires (graine N, sinon 1) et la même horloge à chaque exécution |
| `data-host-math` | les instructions flottantes comme les calcule l’ordinateur du visiteur |
| `data-turbo` | jusqu’à 500000 cycles par trame, le double de la console |
| `data-lang="LL"` | la langue de la page, `en`, `es` ou `fr`, sans le menu qui permet au visiteur de choisir. Sinon, c’est celle que le visiteur a choisie, ou celle du navigateur |
| `data-whole` | l’émulateur remplit la page et fixe son titre (`data-title="..."` le choisit) |
| `data-keyboard="N"`, `data-mouse="N"` | le clavier est un v32kbd, la souris un v32mouse (v32io), sur la manette N, de 1 à 4 (sans numéro : 3 et 4) |
| `data-dev-0="SPEC"` à `data-dev-3` | ce qui se trouve sur ce canal de v32dev : voir plus bas |
| `data-play[="TEXT"]` | d’abord un bouton Jouer (ou avec un autre texte). Les navigateurs gardent une page muette tant que le visiteur n’a pas cliqué, c’est donc ainsi qu’on entend le BIOS. Au-dessus se trouvent le logo V32 et le titre de la cartouche (ou `data-title`), et dans le coin la version de v32emu. Une cartouche compressée (plus bas) a un petit plus au logo |
| `data-picture="FILE"` | avec `data-play` : une image du jeu, estompée derrière le bouton. Elle remplit l’écran (16:9 convient exactement) ; sans elle, ou si elle est introuvable, le fond est uni |
| `data-download[="FILE"]` | un bouton **Télécharger** pour le jeu : ce fichier ou cette adresse, ou sans valeur la cartouche que joue la page, toujours sous forme de `.v32` ordinaire. Sans l’attribut, pas de bouton : voir plus bas |
| `data-debug="FILES"` | ce que lit le débogueur, à côté de la page, séparé par des virgules : `game.vbin.debug,game.asm.debug,game.c` |
| `data-storage="NAME"` | où sont conservés les cartes et le BIOS : les pages de même nom les partagent. Sans lui, chaque dossier a les siens |
| `data-options` | l’adresse peut aussi régler tout cela : `index.html?cart=game.v32&features=-panel`. Ne le mettez pas dans les pages dont les réglages doivent rester tels quels |

Fonctions : `open`, `reload`, `restart`, `panel` (panneau de débogage, pause, pas à pas), `random`, `trace`, `fullscreen`, `sound` (le
bouton Muet), `card` (l’enregistrer et la charger sous forme de fichier), `status` (images par seconde), `debugger`, `devices`
(choix du clavier, de la souris, des disques et du terminal), `pad` (manette à l’écran sur les écrans tactiles ;
son bouton ⇄ la réarrange : directions en croix ou comme W A S D, L et R de chaque côté ou ensemble à gauche ou à droite, X Y A B en losange ou en carré.
Elle disparaît à la première touche d’un vrai clavier, et revient quand on touche l’image).
En omettre une retire son bouton et sa touche. Le programme de bureau offre la même chose avec `--features=LIST`.

Cela met de l’ordre dans une page ; ce n’est pas un verrou. Qui peut modifier la page, ou télécharger la cartouche, peut le faire.

## Pendant le chargement
La cartouche commence à se charger avec la page, à côté de l’émulateur. Le BIOS ne l’attend pas : son logo défile pendant ce temps, et c’est seulement quand il cherche la
cartouche que la console s’immobilise jusqu’à ce qu’elle soit là. L’image montre combien est arrivé. Le programme ne peut pas faire la différence : ses trames,
son horloge et ses nombres aléatoires sont les mêmes qu’avec une cartouche présente dès le début. StubBios, que possède une page tant
qu’elle n’en nomme pas un autre, n’affiche aucun logo, l’attente est donc immédiate ; `data-bios="StandardBios.v32"` en masque environ quatre secondes.

**Le son** commence au premier clic ou à la première frappe du visiteur dans la page (les navigateurs l’exigent, et un contrôleur ne compte pas). Jusque-là, une petite note le signale.

## Disques et terminaux (v32dev)
```html
<div data-v32emu data-cart="shell.v32" data-dev-0="storage:root.img" data-dev-1="serial:host"></div>
```

- `storage:FILE[,bytes][,ro][,sector=N]` : le fichier à côté de la page est ce que contient le disque **la première fois**. Ensuite, ce
  navigateur a sa propre copie, avec ce que le programme a écrit. Avec `ro`, il est en lecture seule, et c’est toujours le fichier actuel de la page.
  `storage:NAME,create=SECTORS` commence vierge.
- `serial:host` : un terminal sous l’image. Les lignes sont envoyées quand on appuie sur Entrée ; les couleurs et les déplacements du curseur sont ignorés.
- `serial:echo` : le programme reçoit en retour ce qu’il écrit.

`tools/v32page.py` a pour cela `--keyboard`, `--mouse` et `--dev N=SPEC`.

Ce que la page règle reste réglé. Sans ces attributs, les visiteurs choisissent avec le bouton **Périphériques** (à moins que `data-features` n’exclue
`devices`), et leur choix est retenu pour chaque cartouche. Un programme qui prend le clavier reçoit toutes les touches que le navigateur
ne garde pas pour lui : `Ctrl+W`, `Ctrl+T`, `Ctrl+N` ferment et ouvrent toujours des onglets.

## Le débogueur
Le bouton **Débogueur** (F9) ouvre le débogueur de v32sim sous l’image. Pour voir les lignes de source et les noms, une page désigne les fichiers
avec `data-debug`, ou le visiteur les ouvre en même temps que la cartouche. `v32page.py --debug` les trouve : ceux de la
cartouche, et les sources, à côté d’elle et dans `obj/`. Les sources peuvent alors être lues par quiconque a la page.

## Cartouches compressées et téléchargements
Une page peut jouer une cartouche compressée par `v32pack` de v32sim (son `docs/PACKED-ROM.md`), qui se charge bien plus vite. Seuls v32sim et v32emu connaissent ces
fichiers : proposez donc aux visiteurs la cartouche ordinaire à emporter. Par défaut, une page ne propose rien.

```html
<div data-v32emu data-cart="game.v32z" data-download="https://HOST/releases/game.v32"></div>     <!-- un fichier de votre choix -->
<div data-v32emu data-cart="game.v32z" data-download></div>                                      <!-- fait à partir de game.v32z dans le navigateur -->
```

- Avec un fichier ou une adresse, les visiteurs reçoivent exactement cela. À utiliser si la musique a été compressée avec `--lossy`, pour qu’ils aient le son d’origine.
- Sans valeur, la page décompresse sa propre cartouche : rien de plus à mettre sur le serveur, et après une compression sans perte c’est l’original, octet pour octet. Après
  `--lossy`, sa musique est la musique compressée. Le navigateur a besoin un instant d’autant de mémoire que la cartouche entière.
- L’adresse de la page ne peut pas le régler, même avec `data-options`.
- `v32page.py game.v32z --download FILE`, `--download https://...` ou `--download cart`. Un FILE n’est pas mis dans la page : distribuez-le à côté.

Sans le bouton, la cartouche reste un fichier du serveur que peut récupérer celui qui la cherche.

## Cartes mémoire
La carte de chaque cartouche est conservée dans le navigateur du visiteur (IndexedDB), et non sur le serveur : un autre ordinateur ou navigateur
commence avec une carte vierge. **Enregistrer la carte** et **Charger une carte** la déplacent sous forme de fichier `.memc`. Effacer les données de site du navigateur la supprime.

Pour le navigateur, toutes les pages d’un même serveur partagent une seule IndexedDB. Chaque dossier en a sa propre partie, de sorte que
`/~ann/` et `/~bob/` ne se mélangent pas, mais une page pourrait délibérément lire celle d’un autre.
