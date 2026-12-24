[English](09-inside-the-page.md) | [Español](09-inside-the-page.es.md) | **Français**

# 9. À l’intérieur de la page de l’émulateur

Ce chapitre est l’intérieur d’`embed.js` : ce qui se passe entre la balise `<script>` et la première trame, comment le JavaScript
de la page et le C de l’émulateur s’appellent l’un l’autre, où vivent les fichiers, comment fonctionnent le son, la saisie, les terminaux, les cartes mémoire et le
débogueur, et comment une autre page peut piloter l’émulateur. Il se termine par l’ajout d’un bouton et de la fonction C qui est derrière.

Il se lit en parallèle de [web/page.js](../web/page.js), [web/page.css](../web/page.css) et des fonctions `v32web_` de
[host/main.c](../host/main.c). Les notions du navigateur sont présentées au [chapitre 5](05-the-browser-as-a-platform.fr.md) et
celles d’Emscripten au [chapitre 6](06-emscripten.fr.md).

## Sommaire

- [Ce qu’il y a dans embed.js](#ce-quil-y-a-dans-embedjs)
- [De la balise script à la première trame](#de-la-balise-script-à-la-première-trame)
  - [L’objet Module](#lobjet-module)
  - [Charger la cartouche en avance](#charger-la-cartouche-en-avance)
- [Le système de fichiers](#le-système-de-fichiers)
- [Appeler du C depuis la page](#appeler-du-c-depuis-la-page)
  - [Les fonctions v32web_](#les-fonctions-v32web_)
- [Le temps : qui s’exécute quand](#le-temps-qui-sexécute-quand)
- [Le son](#le-son)
- [La manette tactile](#la-manette-tactile)
- [Les terminaux et les canaux v32dev](#les-terminaux-et-les-canaux-v32dev)
- [Les cartes mémoire dans IndexedDB](#les-cartes-mémoire-dans-indexeddb)
- [Le volet du débogueur](#le-volet-du-débogueur)
- [L’enregistrement des traces](#lenregistrement-des-traces)
- [window.v32emu, pour d’autres pages](#windowv32emu-pour-dautres-pages)
  - [Un exemple détaillé](#un-exemple-détaillé)
- [Ajouter un bouton et sa fonction C](#ajouter-un-bouton-et-sa-fonction-c)
- [La mise en forme](#la-mise-en-forme)
- [À vous d’essayer](#à-vous-dessayer)

## Ce qu’il y a dans embed.js

[web/embed.sh](../web/embed.sh) le fabrique par concaténation :

| Partie | Vient de | Quoi |
|---|---|---|
| `const V32EMU_CSS` | `web/page.css` | la feuille de style, sous forme de chaîne |
| `const V32EMU_BIOS` | le `bios/StubBios.v32` de v32sim | le BIOS, compressé avec gzip, en base64 |
| `V32LANG` | `lang/lang.js`, `lang/page.*.json` | les traductions ([chapitre 18](18-translating.fr.md)) |
| la page | `web/page.js` | tout ce qui est dans ce chapitre |
| le code de liaison | `build/web/single.js` | ce qu’a écrit `emcc` : le chargeur, le côté JavaScript de la bibliothèque C, celui de SDL, et le WebAssembly lui-même (`-sSINGLE_FILE`) |

Le tout passe ensuite par `tools/lang.py ascii`, qui écrit chaque lettre non ASCII sous la forme `\uXXXX`, pour qu’une page
qui ne déclare pas de jeu de caractères affiche correctement les textes.

Un seul fichier signifie une seule requête et aucun chemin à configurer. Le prix en est que le WebAssembly est transporté comme du texte à l’intérieur d’un
script, et qu’un changement d’une ligne de `page.js` fait renvoyer tout le fichier.

`page.js` est enveloppé dans `(() => { ... })();`, une fonction appelée là où elle est définie. Ses variables sont alors
privées, comme le sont les `static` dans un fichier C. Ce qu’il publie, il l’affecte à `window`, l’objet qui contient les globales
d’une page.

## De la balise script à la première trame

Le JavaScript d’une page s’exécute sur un seul fil, autour d’une **boucle d’événements** : une file de callbacks, exécutés un à la fois, chacun jusqu’au
bout, comme la boucle de répartition d’un serveur `select()`. Rien ne préempte un callback en cours, et rien ne doit bloquer. Un travail qui
prend du temps (un fetch, une base de données) renvoie une **promesse**, une valeur qui sera là plus tard ; `await` suspend la fonction
jusqu’à ce qu’elle le soit, et laisse la boucle exécuter autre chose. Cela se lit comme un appel bloquant et c’est la cession de contrôle d’une coroutine.

```mermaid
sequenceDiagram
    participant B as Navigateur
    participant P as page.js
    participant G as Code de liaison Emscripten
    participant C as C (WebAssembly)
    participant S as Serveur, IndexedDB
    B->>P: <script src=embed.js> s'exécute
    P->>P: lire les attributs data-, construire le DOM
    P->>S: fetch de la cartouche et du BIOS (sans attendre)
    P->>P: définir window.Module et window.v32emu
    B->>G: le reste du script s'exécute
    G->>G: décoder et compiler le WebAssembly
    G->>P: Module.preRun
    P->>S: monter IDBFS, syncfs (lire les fichiers stockés)
    S-->>G: removeRunDependency("keep")
    G->>P: onRuntimeInitialized (met started en file)
    G->>C: main() : SDL_AppInit, fenêtre, son
    C-->>B: boucle principale enregistrée
    B->>P: started()
    P->>C: v32web_language, v32web_features, v32web_fix_random
    P->>C: v32web_insert("bios.v32")
    P->>C: v32web_expect("/trace/game.v32") si le chargement est en cours
    C-->>B: les trames du BIOS sont dessinées
    S-->>P: la cartouche est arrivée
    P->>C: v32web_insert("/trace/game.v32")
    C-->>B: première trame de la cartouche
```

En clair :

1. Le script trouve l’élément portant `data-v32emu`, ou en crée un à la fin de la page, et copie ses attributs
   `data-` dans `set` (avec `data-options`, les paires `?name=value` de l’adresse sont posées par-dessus).
2. Il ajoute la feuille de style et écrit l’écran, les boutons et les volets dans l’élément. Le **DOM** est l’arbre d’objets
   que le navigateur fait du HTML ; affecter `innerHTML` analyse du texte pour en faire un sous-arbre. Les boutons que les fonctions
   laissent de côté ne sont pas créés.
3. Il lance les fetch de la cartouche et de `data-bios`.
4. Le code de liaison compile le WebAssembly et exécute `preRun`, puis `main`.
5. `started()` met en place les réglages et le BIOS, puis la cartouche.

Le canvas, l’élément dans lequel SDL dessine, a `id="canvas"`, et `window.Module` et `window.v32emu` sont des globales.
Il y a donc **un seul émulateur par page**.

### L’objet Module

`Module` est la manière dont une page configure ce qu’`emcc` a produit. Il est défini comme globale avant que le code de liaison s’exécute, et ce code le
reprend (`var Module = typeof Module != "undefined" ? Module : {}`).

| Membre défini par page.js | Rôle |
|---|---|
| `canvas` | l’élément dans lequel SDL dessine |
| `noExitRuntime` | garder le programme en vie quand `main` retourne |
| `printErr` | où va `stderr` : la console du navigateur (F12) |
| `onAbort` | une assertion échouée ou un manque de mémoire : le montrer dans la page |
| `preRun` | des fonctions à exécuter avant `main` |
| `onRuntimeInitialized` | le module peut être appelé |

`preRun` construit le système de fichiers (section suivante). Lire IndexedDB est asynchrone, mais `main` est sur le point de s’exécuter.
`addRunDependency("keep")` retient `main` jusqu’à `removeRunDependency("keep")` ; c’est un sémaphore à compteur pour le démarrage.

```js
  onRuntimeInitialized: () => setTimeout(started, 0)          // after main() has set the window up
```

Emscripten appelle `onRuntimeInitialized` juste **avant** `main`. `setTimeout(f, 0)` met `f` à la fin de la file de la boucle
d’événements, si bien que `started` s’exécute après le retour de `main`. Avec les callbacks principaux de SDL, `main` retourne aussitôt : le navigateur
rappelle SDL une fois par rafraîchissement de l’écran.

Dans la version web, `SDL_AppInit` ne charge ni BIOS ni cartouche. Il attend la page.

### Charger la cartouche en avance

Une cartouche peut peser des dizaines de mégaoctets. Son fetch commence à l’étape 3, à côté de la compilation de l’émulateur, et la console
ne l’attend pas :

- `fetchCart` garde un petit enregistrement, `{ bytes, done, coming }`, et montre la barre de progression. `follow` lit la réponse
  morceau par morceau (`r.body.getReader()`) et compte les octets. Le total vient de `Content-Length` ; avec une réponse compressée, il
  n’est pas utilisable, et seule la quantité reçue est montrée.
- Si le BIOS est en place et pas la cartouche (`!load.done && haveBios`), la page appelle
  `v32web_expect("/trace/game.v32")`. La console est allumée avec une fente vide marquée comme attendue
  (`v32_expect_cart` dans le cœur), et la carte de ce nom est insérée.
- Le BIOS s’exécute, logo compris. Quand il cherche la cartouche et qu’elle n’est pas là, `v32_run_frame` renvoie
  `V32_NEEDS_CART`, rien n’avance, pas même l’horloge, et `emulate` dans `main.c` met `on_hold`.
- Quand les octets arrivent, `v32web_insert` les remet (`v32_cart_arrived`). Le programme ne peut pas savoir qu’ils étaient
  en retard : les trames, l’horloge et les nombres aléatoires sont ceux d’une console qui avait la cartouche depuis le début.

`v32web_held()` vaut 1 tant que la console reste immobile ; la page l’interroge périodiquement pour déplacer la barre de progression au milieu de
l’image. Le débogueur et l’enregistreur sont refusés tant que la cartouche n’est pas là. Si elle ne vient jamais,
`v32web_expect("")` retire l’attente.

Un compteur, `loads`, protège contre un fetch lent qui se termine après que le visiteur a ouvert autre chose : chaque chargement
prend un numéro, et seul le dernier a le droit d’insérer.

## Le système de fichiers

Le code C utilise `fopen` et ses semblables. Dans un navigateur il n’y a pas de disque ; Emscripten fournit donc un système de fichiers en mémoire, avec
un second type, **IDBFS**, dont le contenu peut être copié depuis et vers IndexedDB.

```text
/                              mémoire (MEMFS) : disparaît quand la page est fermée
/trace/                        la cartouche dans la console, fichiers de débogage et sources, entrée de V32TRACE
/trace/out/                    enregistrements
/keep/  ou  /keep/NAME/        point de montage IDBFS, un par tiroir
/keep/.../cards/GAME.memc      cartes mémoire
/keep/.../disks/               images de disque
/keep/.../bios.v32             un BIOS que le visiteur a déposé
/keep/.../devices.json         clavier, souris et canaux choisis pour chaque cartouche
/cards  -> /keep/.../cards     liens symboliques, pour que le code C ait un seul chemin
/disks  -> /keep/.../disks
```

`NAME` est `data-storage`, ou le dossier de la page, avec `/` écrit `%2F`. IDBFS nomme sa base IndexedDB d’après le
point de montage ; chaque tiroir est donc une base à lui seul (`/keep/%2F~ann%2Flab3%2F`).

`FS.syncfs(true, ...)` copie la base vers la mémoire, dans `preRun` et de nouveau (`renew`) avant qu’une autre cartouche soit insérée. L’autre sens, `FS.syncfs(false, ...)`,
écrit les fichiers dont la date diffère et **supprime** aussi ce que la base a et que la mémoire n’a pas. Avec deux onglets sur un même tiroir, les fichiers du second onglet seraient exactement cela. `keep()` dans
`page.js` ne l’appelle donc pas : il compare lui-même les dates, avec les fonctions mêmes d’IDBFS, `getLocalSet` et `getRemoteSet`, écrit ce qui est plus récent en mémoire, en une seule transaction, et ne supprime rien.

## Appeler du C depuis la page

Un module WebAssembly exporte des fonctions, et sa mémoire est un grand tableau que JavaScript peut voir, sous le nom `Module.HEAPU8`.
JavaScript fait passer des nombres ; un pointeur C est un nombre, un décalage dans ce tableau.

- `EMSCRIPTEN_KEEPALIVE` sur une fonction C l’exporte et empêche l’éditeur de liens de la supprimer. Dans la version de bureau, elle est
  définie comme vide, et les mêmes fonctions y servent le clavier.
- `Module.ccall(name, returnType, argTypes, args)` en appelle une, en convertissant les chaînes : un argument chaîne est copié dans le
  module pour la durée de l’appel, un résultat `'string'` est lu jusqu’au NUL et recopié à l’extérieur.

`page.js` l’enveloppe dans une ligne qui déduit les types des arguments de leurs valeurs :

```js
const call = (name, type, ...args) => Module.ccall(name, type, args.map(a => typeof a === 'string' ? 'string' : 'number'), args);
```

Les données volumineuses passent par `malloc` et le tableau du tas :

```js
  const p = Module._malloc(bytes.length);
  if (!p) return hint(tr('Not enough memory for this cartridge.'));
  Module.HEAPU8.set(bytes, p);
  const ok = call('v32web_insert', 'number', name, p, bytes.length);
  Module._free(p);
```

`Module.HEAPU8` est relu après `_malloc` à dessein. La mémoire peut grandir (`-sALLOW_MEMORY_GROWTH`), ce qui remplace
le tableau ; n’en gardez pas de copie dans une variable.

### Les fonctions v32web_

Toutes sont dans [host/main.c](../host/main.c), au nombre de 26.

| Fonction | Ce qu’elle fait |
|---|---|
| `void v32web_language(const char *name)` | la langue des textes propres au programme |
| `int v32web_insert(const char *name, const void *data, int size)` | un BIOS ou une cartouche, distingués par leur signature ; met sous tension ; 0 si inutilisable |
| `void v32web_expect(const char *name)` | démarrer le BIOS pendant que cette cartouche est en route ; `""` : elle ne viendra pas |
| `int v32web_held(void)` | 1 : le BIOS attend la cartouche |
| `void v32web_button(int b, int down)` | un bouton à l’écran, manette 1 |
| `const char *v32web_error(void)` | le dernier message, par exemple pourquoi une insertion a échoué |
| `void v32web_mute(int on)` | arrêter ou reprendre la mise en file du son |
| `double v32web_ms(void)` | millisecondes par trame, lissées |
| `double v32web_fps(void)` | trames exécutées pendant la dernière seconde |
| `int v32web_recording(void)` | 1 : un enregistrement V32TRACE est en cours |
| `void v32web_host_math(int yes)` | les instructions flottantes de l’hôte |
| `int v32web_frames(void)` | trames depuis la mise sous tension |
| `void v32web_keyboard(int port)` | v32kbd sur le port 0 à 3, ou -1 |
| `void v32web_mouse(int port)` | v32mouse de même |
| `int v32web_keyboard_port(void)` | où est le v32kbd, ou -1 |
| `int v32web_mouse_port(void)` | où est le v32mouse, ou -1 |
| `const char *v32web_channel(int n, const char *spec)` | mettre un disque ou un terminal sur le canal v32dev n, `""` pour rien ; renvoie ce qui ne va pas, ou `""` |
| `int v32web_serial_put(int n, const uint8_t *data, int size)` | de la page au programme ; renvoie combien d’octets ont été pris |
| `int v32web_serial_get(int n, uint8_t *data, int size)` | du programme à la page ; renvoie combien d’octets ont été donnés |
| `int v32web_debug_state(void)` | 0 inactif, 1 en exécution sous le débogueur, 2 arrêté |
| `const char *v32web_debug_where(void)` | `main.c:12 in main`, ou `""` |
| `void v32web_debug_line(const char *text)` | une commande v32sim ; ignorée sauf à l’arrêt |
| `const char *v32web_debug_text(void)` | ce que le débogueur a dit depuis le dernier appel |
| `void v32web_features(const char *list)` | quelles commandes sont autorisées |
| `void v32web_fix_random(int n)` | graine n fixe et horloge fixe |
| `void v32web_command(int c)` | une commande par sa lettre, ci-dessous |

Les lettres de `v32web_command` sont les raccourcis clavier du programme de bureau sous une autre forme : `r` redémarrer, `d` panneau de débogage, `p` pause,
`n` une trame, `i` une instruction, `b` débogueur continuer ou arrêter, `x` suivant, `z` pas, `g` finir, `e` figer le hasard,
`t` enregistrement en marche ou arrêté, `m` marqueur, `k` et `u` déplacent le clavier et la souris vers le port suivant, `f` plein écran,
`s` mise à l’échelle lissée. La fonction vérifie d’abord les bits des fonctions autorisées ; une fonction qu’une page omet est donc refusée à sa
touche autant qu’elle manque de bouton.

## Le temps : qui s’exécute quand

L’émulateur et la page partagent l’unique fil. Une fonction `v32web_` ne s’exécute donc jamais pendant qu’une trame est à moitié faite, et
n’a besoin d’aucun verrou : chaque callback s’exécute jusqu’au bout.

| Callback | Période | Fait |
|---|---|---|
| l’iterate de SDL (`requestAnimationFrame`) | à chaque rafraîchissement de l’écran | exécute les trames dues, met le son en file, dessine |
| minuterie | 50 ms | texte et état du débogueur ; octets des terminaux dans les deux sens |
| minuterie | 200 ms | la note « Cliquez pour le son » ; l’état d’attente de la barre de chargement |
| minuterie | 1 s | état de la trace, menus des périphériques, images par seconde |
| minuterie | 2 s | enregistrer la carte et les disques s’ils ont changé |

`requestAnimationFrame` demande à être appelé avant le prochain réaffichage. Un navigateur cesse de l’appeler pour un onglet qui n’est pas
visible ; un émulateur caché reste donc immobile. `emulate` dans `main.c` exécute au plus trois trames par appel pour rattraper, et
repart à neuf après une longue interruption au lieu de courir après le retard.

## Le son

SDL ouvre son flux audio dans `SDL_AppInit`, et par-dessous il y a un `AudioContext` du navigateur. Un navigateur le crée
**suspendu** jusqu’à ce que le visiteur ait interagi avec la page, pour que les pages ne puissent pas faire du bruit à l’arrivée. SDL ne peut pas
forcer cela ; la page le réveille :

```js
const sound = () => { const s = window.Module.SDL3; return s && s.audioContext; };
const wake = () => { const a = sound(); if (a && a.state !== 'running') a.resume().catch(() => {}); };
for (const e of ['pointerdown', 'pointerup', 'keydown', 'touchend']) addEventListener(e, wake, true);
```

Le troisième argument `true` inscrit le gestionnaire pour la phase de **capture** : il voit l’événement pendant sa descente vers la cible,
avant tout gestionnaire qui pourrait l’arrêter. Les boutons d’une manette ne produisent aucun événement ; ils ne peuvent donc pas le réveiller.

`Module.SDL3.audioContext` n’est pas une interface publique de SDL. Une nouvelle version de SDL pourrait la renommer ; le symptôme serait une
page muette et aucune note « Cliquez pour le son ».

`data-play` résout le cas du BIOS : `started()` attend un clic sur un bouton Jouer avant d’insérer quoi que ce soit ; le contexte
est donc éveillé dès la première trame.

`sound()` dans `main.c` remet à SDL les 735 échantillons stéréo de chaque trame (44100 / 60). L’horloge de l’écran et celle de la carte
son diffèrent légèrement ; le son est donc joué un tout petit peu plus vite ou plus lentement (`SDL_SetAudioStreamFrequencyRatio`, 1 % au plus) pour garder environ
quatre trames en attente. Si elles s’épuisent malgré tout, c’est une coupure : la page Charge du panneau la compte, et une trame de plus attend désormais.

## La manette tactile

La manette est faite de onze boutons HTML avec les numéros de boutons de la console dans `data-b`, montrés seulement là où le pointeur principal est un
doigt (`@media (pointer: coarse)` dans le CSS, une condition évaluée par le navigateur, comme un `#if` l’est par le préprocesseur).

```js
for (const b of box.querySelectorAll('[data-b]')) {
  const press = down => e => { e.preventDefault(); call('v32web_button', null, +b.dataset.b, down); };
  b.onpointerdown = press(1); b.onpointerup = b.onpointercancel = b.onpointerleave = press(0);
}
```

`preventDefault` arrête la réaction propre du navigateur au toucher (faire défiler, sélectionner du texte). Les événements « pointer » couvrent
la souris, le stylet et le doigt. `v32web_button` ne fait que noter l’état dans `touched[]` ; `input()` le fusionne avec le clavier et la
manette physique une fois par trame, pour la manette 1. Les numéros, de 0 à 10 : gauche, droite, haut, bas, Start, A, B, X, Y, L, R.

Le clavier a besoin d’un réglage de plus. SDL prendrait toutes les touches de la page ; l’indication (*hint*)
`SDL_HINT_EMSCRIPTEN_KEYBOARD_ELEMENT` réglée sur `#canvas` la limite aux moments où le canvas a le focus, pour que l’on puisse taper dans
la ligne de saisie du débogueur et dans un terminal.

## Les terminaux et les canaux v32dev

Un programme v32 parle aux disques et aux lignes série à travers une boîte aux lettres dans la carte mémoire
([v32io](https://github.com/wedge1020/v32io)). Sur l’ordinateur de bureau, l’autre bout d’un canal série est stdin et stdout, ou
un port TCP. Une page n’a ni l’un ni l’autre ; le code des périphériques (dans le `devices/devhost.c` de v32sim) a donc une troisième sorte, `serial:host` :
l’autre bout est une paire de tampons que le programme hôte lit et écrit.

```mermaid
flowchart LR
    prog[cartouche] <--> box[boîte aux lettres dans la carte]
    box <-->|"à chaque trame"| buf["tampons de l’hôte en C"]
    buf <-->|"v32web_serial_put / get, toutes les 50 ms"| term["terminal : pre et input"]
```

- Vers le programme, jusqu’à 16384 octets attendent en C ; `v32web_serial_put` renvoie combien il en a accepté, et la page garde
  le reste pour le tour suivant.
- Vers la page, 65536 octets sont retenus. Si personne ne les lit, la moitié la plus ancienne est abandonnée.
- La page déplace 4096 octets à la fois à travers un tampon qu’elle alloue une seule fois.
- La sortie est décodée avec `TextDecoder` en mode continu, qui garde les premiers octets d’un caractère UTF-8 coupé entre
  deux tours.
- Le terminal ne montre que du texte. Les séquences d’échappement pour la couleur et le déplacement du curseur, les retours chariot et les sonneries sont retirés,
  le retour arrière efface, et les 100 000 derniers caractères sont gardés. Une ligne est envoyée avec Entrée.

Pourquoi interroger périodiquement au lieu d’appeler JavaScript quand le programme écrit ? Le code C reste ignorant de la page, les versions de bureau et
web partagent le code des périphériques, et à 50 ms une personne ne remarque rien.

Un disque est plus simple : un fichier sous `/disks`, lu et écrit directement par le code C. `pageDevices` le crée à partir du
`storage:FILE` de la page la première fois (ou à chaque fois pour `,ro`), et `keepCard` le rend persistant.

## Les cartes mémoire dans IndexedDB

La console écrit la carte dans `/cards/GAME.memc` comme elle le ferait sur un ordinateur de bureau : `own_card` dans `main.c` choisit le chemin et
crée une carte vierge (la signature `V32-MEMC` et 262 144 mots à zéro, 1 048 584 octets) s’il n’y en a pas. C’est une écriture
en mémoire. La page la fait durer :

- toutes les 2 secondes, `keepCard` compare les dates de modification de la carte et des disques à celles du dernier enregistrement, et appelle
  `keep` si l’une a bougé ;
- il fait de même quand la page devient cachée (`visibilitychange`), ce qui inclut sa fermeture. Un navigateur ne
  promet pas de terminer le travail asynchrone d’une page qui se ferme ; une sauvegarde faite au dernier moment n’est donc pas certaine.

**Enregistrer la carte** lit le fichier et le remet sous forme de téléchargement : un `Blob` (des octets en mémoire), une adresse pour lui
(`URL.createObjectURL`), et un clic synthétique sur un lien portant un attribut `download`. **Charger une carte** vérifie la signature et la
taille, écrit le fichier, synchronise et redémarre. IndexedDB peut aussi être inspecté dans les outils de développement, sous Storage ou
Application.

## Le volet du débogueur

Le débogueur est le code même de v32sim, lié dans le module. La page n’en est que le terminal.

- `v32web_command('b')` y entre (à l’arrêt) ou, une fois dedans, arrête et continue. Tant qu’il est actif, `emulate` appelle
  `v32dbg_run_frame` à la place de `v32_run_frame`.
- Ce que le débogueur affiche est recueilli en C (`hear`). `v32web_debug_text` le remet et vide la collection.
- `debugChanged` va chercher le texte et l’état, montre ou cache le volet, et n’active la ligne de saisie que dans l’état 2. Il s’exécute
  depuis la minuterie de 50 ms et après chaque commande.
- Une ligne tapée va à `v32web_debug_line`. La ligne garde un historique (flèches haut et bas) ; F9 et F10 y fonctionnent.
- La sortie est coupée à 200 000 caractères.

Un point d’arrêt atteint pendant que le programme s’exécute est remarqué par la minuterie. Rien en C n’appelle la page.

Pour les noms et les lignes de source, le débogueur ouvre des fichiers à côté de la cartouche, et c’est pourquoi la cartouche est insérée sous
`/trace/game.v32` et les fichiers de `data-debug` sont écrits dans `/trace`. Le [chapitre 15](15-the-debugger.fr.md) traite de son usage.

## L’enregistrement des traces

L’enregistreur V32TRACE ([v32sim](https://github.com/wedge1020/v32sim)) est destiné aux cartouches faites par un traducteur qui écrit
un fichier `.v32trace.meta` et un fichier `.labels.txt`. **Enregistrer la trace** demande les deux si la page ne les a pas, les place
dans `/trace` sous le nom de la cartouche, et appelle `v32web_command('t')`. `trace_folder("/trace/out/")` a fixé la
destination au démarrage. Quand l’enregistrement s’arrête (le bouton ou F7), `traceChanged` remarque le changement de
`v32web_recording` et télécharge chaque fichier `*_latest.*` de `/trace/out`. F8 place un marqueur.

## window.v32emu, pour d’autres pages

Une page qui veut plus qu’un émulateur, l’IDE par exemple, le pilote par cet objet, défini à la fin de
`page.js`.

| Membre | |
|---|---|
| `box` | l’élément de l’émulateur |
| `ready()` | une promesse, tenue quand une cartouche peut être chargée |
| `bioses()` | vrai une fois qu’un BIOS est en place |
| `load(name, bytes, extra)` | vide `/trace`, y écrit `extra` (`{ name: Uint8Array }`, les fichiers du débogueur), insère la cartouche |
| `debug.changed` | affectez-lui une fonction qui sera appelée avec 0, 1 ou 2 quand l’état change. Elle remplace l’habitude qu’a le volet de prendre le focus |
| `debug.state()`, `debug.where()` | comme les fonctions C |
| `debug.open()` | entrer dans le débogueur, à l’arrêt, s’il est inactif |
| `debug.stop()` | arrêter un programme en cours d’exécution |
| `debug.say(line)` | exécuter une commande comme si on la tapait : elle et la réponse apparaissent dans le volet |
| `debug.ask(line)` | exécuter une commande et **renvoyer** sa réponse, montrée à personne. Seulement à l’arrêt |
| `debug.key(c)` | une lettre de commande : `b`, `x`, `z`, `g` |

`ask` fonctionne grâce au fil unique : il va d’abord chercher le texte en attente, envoie la ligne et lit la réponse à l’intérieur d’un
seul callback ; la minuterie de 50 ms ne peut donc pas prendre le texte entre-temps.

### Un exemple détaillé

Une page qui prend sur le disque du visiteur la cartouche et les fichiers de débogage d’un étudiant, l’arrête à une ligne et fait un rapport. Rien
n’est téléversé. La cartouche a été compilée ici avec `v32cc -g` et `v32as -g` à partir d’un `main.c` dont la ligne 13 est dans la boucle
principale et qui a un tableau local `digits`.

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Grade one cartridge</title>
<p><input type="file" id="pick" accept=".v32,.debug,.vars,.sym,.c" multiple></p>
<pre id="report">Choose game.v32, its .debug, .vars and .sym files and main.c.</pre>
<div data-v32emu data-features="restart,sound,debugger" data-storage="grading" data-fixed-rng></div>
<script src="/v32emu/embed.js"></script>
<script>
const report = document.getElementById('report');
document.getElementById('pick').onchange = async event => {
  const files = {};
  for (const f of event.target.files) files[f.name] = new Uint8Array(await f.arrayBuffer());
  const cart = Object.keys(files).find(n => n.endsWith('.v32'));
  if (!cart) return;

  await v32emu.ready();
  await v32emu.load(cart, files[cart], files);
  v32emu.debug.changed = state => {
    if (state !== 2) return;                              // 2 : arrêté
    report.textContent = 'stopped at ' + v32emu.debug.where() + '\n'
      + v32emu.debug.ask('backtrace')
      + v32emu.debug.ask('locals');
  };
  v32emu.debug.open();                                    // démarre à l'arrêt
  v32emu.debug.ask('break main.c:13');
  v32emu.debug.say('continue');
};
</script>
```

Après le choix des fichiers, le rapport dit (la longue ligne est abrégée par v32sim lui-même) :

```text
stopped at main.c:13 in main
#0  main (main.c:13)
#1  ?? [0x20000002]
#2  ?? [0x10000008]
[2000022B] 4E 00 00 00 MOV   R0,              0xFF000000
[2000022C] FF 00 00 00 
digits = {49, 0, 268436030, 311, 162, 320, 181, 311, 162, 32, 8, 20, 10, 182, 1, 201, ... (20 words)}    (int[20], BP-20)
[2000022B] 4E 00 00 00 MOV   R0,              0xFF000000
[2000022C] FF 00 00 00 
```

L’instruction sous chaque réponse est l’affichage propre de v32sim à un arrêt. Trois choses à en retenir :

- `debugger` est dans `data-features`. Sans lui, `open()` ne fait rien du tout, parce que le côté C refuse la commande.
- `open()` juste après `load` arrête la console avant sa première trame ; un point d’arrêt ne peut donc pas être manqué.
- `data-fixed-rng` fait que le même travail rendu donne le même rapport.

La cartouche est un programme d’étudiant. Elle s’exécute à l’intérieur de la console émulée, qui s’exécute à l’intérieur du bac à sable du navigateur ; elle
n’atteint ni vos fichiers ni la page.

## Ajouter un bouton et sa fonction C

La tâche : un bouton **Enregistrer l’image** qui télécharge l’écran en PNG.

On ne peut pas bien le faire en JavaScript seul : SDL dessine le canvas avec la carte graphique, et son contenu n’est pas conservé
pour être relu ensuite. Le cœur a l’image en mémoire (`v32_framebuffer`, 640 x 360, quatre octets par pixel, le rouge
en premier) ; le C donne donc à la page son adresse. Dans `host/main.c`, parmi les autres fonctions `v32web_` :

```c
EMSCRIPTEN_KEEPALIVE const void *v32web_picture(void) { return v32_framebuffer(); }
```

Dans `web/page.js`, trois changements. Ajoutez le nom à la liste des fonctions, pour que les pages puissent l’omettre :

```js
const all = ['open', 'reload', 'restart', 'panel', 'random', 'trace', 'fullscreen', 'sound', 'card', 'devices', 'debugger', 'status', 'pad', 'language', 'picture'];
```

Ajoutez le bouton dans `<nav>`, avant Enregistrer la carte :

```js
  ${button('picture', 'picture', tr('Save picture'), tr('The screen, to a .png file'))}
```

Et son action, parmi les autres commandes :

```js
click('picture', () => {
  if (!cardName) return;                               // pas encore de cartouche
  const at = call('v32web_picture', 'number') >>> 0;   // une adresse dans la mémoire du module
  const pixels = new Uint8ClampedArray(Module.HEAPU8.slice(at, at + 640 * 360 * 4).buffer);
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;      // le quatrième octet n'est pas un alpha
  const c = document.createElement('canvas'); c.width = 640; c.height = 360;
  c.getContext('2d').putImageData(new ImageData(pixels, 640, 360), 0, 0);
  c.toBlob(async b => download(stem(cardName) + '.png', new Uint8Array(await b.arrayBuffer())));
  canvas.focus();
});
```

Remarques sur ces lignes :

- `>>> 0` lit le nombre comme non signé. Un pointeur au-delà de 2 Go arriverait sinon négatif, et le module peut grandir jusqu’à
  4 Go.
- `slice` copie. La vue changerait sinon avec la trame suivante, et `ImageData` veut un tableau à elle.
- Le nouveau canvas n’est jamais mis dans la page ; il ne sert que d’encodeur PNG.
- `click` ne fait rien si les fonctions de la page ont omis le bouton.

Les deux nouveaux textes ont besoin de leurs traductions dans `lang/page.es.json` et `lang/page.fr.json`, sinon ils apparaissent en anglais et
la vérification se plaint :

```text
"Save picture": "Guardar imagen",
"The screen, to a .png file": "La pantalla, a un archivo .png",
```

```text
"Save picture": "Enregistrer l'image",
"The screen, to a .png file": "L'écran, dans un fichier .png",
```

```sh
$ make langcheck          # avant l'ajout des deux lignes, il signalait pour chaque langue :
page.es.json: 2 of 72 texts have no translation
$ make web V32SIM=../v32sim
```

Aucun changement du Makefile n’est nécessaire : `EMSCRIPTEN_KEEPALIVE` exporte la fonction, et `embed.js` est reconstruit parce que `main.c` et
`page.js` figurent parmi ses prérequis. Compilé ainsi et cliqué dans Chromium avec une cartouche en cours d’exécution, le bouton a enregistré
`game.png`, 640 x 360, avec le texte du programme dedans. (Le changement n’est pas dans le dépôt.)

Pour être complet, vous ajouteriez aussi le nom aux listes de fonctions dans [docs/WEB.md](../docs/WEB.fr.md) et dans l’aide de
`tools/v32page.py`.

## La mise en forme

`page.js` ajoute sa feuille de style à la fin du `<head>` du document quand il s’exécute, limitée à la classe `v32emu`. Les
couleurs sont des **propriétés personnalisées** CSS, des variables que lisent les autres règles :

| Propriété | Sert à |
|---|---|
| `--ground` | le fond |
| `--line` | les bordures |
| `--text`, `--dim` | le texte, le texte secondaire |
| `--mark` | les contours de focus, le bouton principal, la barre de progression |

Quand deux règles CSS correspondent aussi bien l’une que l’autre, la dernière l’emporte, et celles de l’émulateur viennent après les vôtres. Écrivez donc les vôtres de façon plus
spécifique en répétant la classe :

```html
<style>
.v32emu.v32emu { --mark: #7cf; }
.v32emu.v32emu nav { justify-content: center; }
</style>
```

| Sélecteur | Élément |
|---|---|
| `.screen` | l’image et ce qui est posé dessus (`.start`, `.loading`, `.quiet`) |
| `nav`, `.status` | la rangée de boutons, le texte des images par seconde |
| `.pad` | la manette tactile |
| `.devices` | les menus des périphériques |
| `.terminal`, `.debugger` | les terminaux et le volet du débogueur (qui a les deux classes) |
| `.v32emu.whole` | une page que l’émulateur remplit (`data-whole`) |

Sans `whole`, l’image garde une forme 16:9 dans la largeur qu’on lui donne ; mettez donc le `<div>` dans un parent plus étroit pour la rendre
plus petite. Le canvas est mis à l’échelle avec `image-rendering: pixelated`, les pixels gardent donc des bords nets.

## À vous d’essayer

1. Sur une page en cours d’exécution, ouvrez la console du navigateur (F12) et tapez
   `Module.ccall('v32web_frames', 'number', [], [])` deux fois, à une seconde d’intervalle. Le nombre augmente d’environ 60.
2. `Module.FS.readdir('/cards')` énumère les cartes de ce tiroir. `await indexedDB.databases()` montre la base nommée d’après
   le dossier de la page.
3. Servez une grosse cartouche, bridez le réseau dans les outils de développement (onglet Network), et chargez avec
   `data-bios="StandardBios.v32"`. Le logo se déroule pendant que la barre compte, puis l’image attend avec la barre au milieu.
4. Tapez `v32emu.debug.open()` puis `v32emu.debug.ask('help')` dans la console. La seconde renvoie l’aide du débogueur
   sous forme de chaîne.
5. Ajoutez le bouton Enregistrer l’image, compilez, et enregistrez une image. Ouvrez ensuite une page avec `data-features="-picture"` : le bouton
   a disparu.

Précédent : [Le déployer sur un serveur](08-deploying.fr.md) · Haut : [Sommaire](README.fr.md) · Suivant : [L’IDE, le compiler et y travailler](10-the-ide.fr.md)
