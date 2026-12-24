[English](05-the-browser-as-a-platform.md) | [Español](05-the-browser-as-a-platform.es.md) | **Français**

# 5. Le navigateur comme plateforme

La version web de v32emu est un programme C compilé pour une machine que vous n’avez peut-être jamais programmée : le navigateur. Ce chapitre décrit cette machine à quelqu’un qui connaît le C et Unix, et seulement autant que v32emu et son IDE s’en servent : ce qu’est une page, comment son code est chargé et ordonnancé, comment elle voit les octets, d’où elle a le droit de lire, ce qu’elle peut conserver, comment elle exécute des choses en parallèle, et quels outils vous montrent ce qu’elle est en train de faire.

Chaque idée est comparée à sa plus proche parente dans Unix ou en C, avec le point où la comparaison cesse de fonctionner. Les exemples sont dans [examples/browser/](examples/browser/) ; il leur faut un navigateur et `python3`, aucun compilateur.

## Sommaire

- [Une page est un processus](#une-page-est-un-processus)
- [Trois langages : HTML, CSS, JavaScript](#trois-langages-html-css-javascript)
- [Le chargement des scripts, et la portée](#le-chargement-des-scripts-et-la-portée)
- [Le DOM](#le-dom)
- [Les événements et la boucle d’événements](#les-événements-et-la-boucle-dévénements)
  - [Pourquoi rien ne doit bloquer](#pourquoi-rien-ne-doit-bloquer)
  - [Promesses et async](#promesses-et-async)
- [Les octets : les tableaux typés](#les-octets-les-tableaux-typés)
- [Obtenir des fichiers : fetch](#obtenir-des-fichiers-fetch)
- [Les origines](#les-origines)
  - [La règle de même origine et CORS](#la-règle-de-même-origine-et-cors)
  - [file:// contre http://](#file-contre-http)
  - [Les contextes sécurisés](#les-contextes-sécurisés)
- [Conserver des données : localStorage et IndexedDB](#conserver-des-données-localstorage-et-indexeddb)
- [Les workers](#les-workers)
- [WebAssembly](#webassembly)
- [L’image et le son](#limage-et-le-son)
  - [canvas, 2D et WebGL](#canvas-2d-et-webgl)
  - [WebAudio et la règle de lecture automatique](#webaudio-et-la-règle-de-lecture-automatique)
- [Les fichiers de l’utilisateur](#les-fichiers-de-lutilisateur)
- [Les outils de développement](#les-outils-de-développement)
- [À vous d’essayer](#à-vous-dessayer)

## Une page est un processus

Servez les exemples et ouvrez-en un :

```sh
cd tutorial/examples/browser
python3 -m http.server 8000 --bind 127.0.0.1
# puis ouvrez http://127.0.0.1:8000/scope.html
```

`http.server` distribue les fichiers du répertoire courant et ne fait rien d’autre. C’est aussi tout ce qu’un serveur a à faire pour v32emu : le programme s’exécute dans le navigateur du visiteur.

Quand le navigateur ouvre une URL, il va chercher un document HTML, puis tout ce que ce document nomme (feuilles de style, scripts, images). Le résultat, le document plus le code en cours d’exécution, est une **page**. Voyez-la comme un processus :

| Unix | Navigateur | Où la comparaison s’arrête |
|---|---|---|
| un processus | une page (un onglet) | elle n’a pas d’`argv`, pas d’environnement, pas de répertoire de travail |
| son espace d’adressage | le tas JavaScript de la page | vous ne voyez jamais d’adresses et n’appelez jamais `free` ; il y a un ramasse-miettes |
| l’exécutable | HTML, CSS et scripts, obtenus par URL | obtenus de nouveau (ou depuis un cache) à chaque visite ; rien n’est installé |
| les appels système du noyau | les objets qu’offre le navigateur (`document`, `fetch`, `indexedDB`...) | il n’y a aucun moyen de passer en dessous : pas de descripteurs de fichiers, pas de sockets, pas de `fork`, pas de `mmap` |
| l’uid et les permissions | l’**origine** de la page ([ci-dessous](#les-origines)) | elle dit d’où vient le code, pas qui l’exécute |
| `exit` | fermer ou recharger l’onglet | le code n’en est averti d’aucune façon sur laquelle il puisse compter ; enregistrez au fur et à mesure |

La page est un bac à sable. Elle ne peut pas lire votre disque, démarrer un programme ni ouvrir une connexion TCP. Tout ce qui y ressemble dans l’IDE (des fichiers, un compilateur, une carte mémoire) est construit à partir de ce qui se trouve dans ce chapitre.

## Trois langages : HTML, CSS, JavaScript

| Langage | Ce qu’il dit | Le plus proche parent |
|---|---|---|
| **HTML** | ce qu’il y a sur la page, sous forme d’arbre d’éléments : un titre, un bouton, un canvas | un fichier de données qui est analysé pour donner une structure |
| **CSS** | l’apparence des éléments : des règles de la forme *sélecteur* `{` *propriété*`:` *valeur* `}` | un fichier de configuration appliqué par correspondance de motifs |
| **JavaScript** | ce que fait la page | le programme |

[`examples/browser/scope.html`](examples/browser/scope.html) a les trois :

```html
<style>
  body  { font: 16px/1.5 system-ui, sans-serif; }
  #log  { background: #12181f; color: #d8e0e8; padding: 8px; }
  .warn { color: #ffd060; }
</style>
</head>
<body>
<h1>Scripts and scope</h1>
<pre id="log"></pre>
<script src="one.js"></script>
<script src="two.js"></script>
</body>
```

Le sélecteur CSS `body` désigne les éléments par leur balise, `#log` le seul élément portant `id="log"`, `.warn` tous les éléments portant `class="warn"`. Les mêmes sélecteurs servent en JavaScript à trouver des éléments (`document.querySelector`) ; ils valent donc la peine d’être connus même si vous ne mettez jamais rien en forme.

La page de v32emu a son CSS dans [web/page.css](../web/page.css) et son script dans [web/page.js](../web/page.js). Son HTML est en grande partie écrit par ce script à l’exécution, et c’est pourquoi [web/index.html](../web/index.html) fait une douzaine de lignes.

JavaScript se lit comme du C dont on aurait retiré les types. Ce qui compte ici : les valeurs ont des types et les variables n’en ont pas ; `const` et `let` déclarent des variables de portée de bloc ; les fonctions sont des valeurs, on peut les stocker et les passer, et elles gardent l’accès aux variables qui entouraient l’endroit où elles ont été écrites (une **fermeture**, *closure* : un pointeur de fonction qui transporte son environnement, à la place de votre `void *userdata`) ; `x => x + 1` est une fonction courte ; `` `a ${b} c` `` est une interpolation de chaîne ; `{ a: 1, f() {} }` crée un objet sur place.

## Le chargement des scripts, et la portée

Un `<script src="...">` est obtenu et exécuté à l’endroit où l’analyseur le rencontre, dans l’ordre du document. `two.js` peut utiliser ce que `one.js` a défini, et pas l’inverse, comme des fichiers objets résolus par un éditeur de liens en une passe. Un script qui cherche un élément doit venir après cet élément dans le fichier.

Ce sont des **scripts classiques**, et ils partagent une seule portée globale : un `var`, `const`, `let` ou `function` au niveau supérieur de l’un est visible de tous les autres. Il n’y a pas de `static`. (JavaScript a aussi des **modules**, `<script type="module">`, avec `import` et `export` et une portée par fichier. v32emu ne les utilise pas : les modules sont obtenus selon les règles CORS, ils ne se chargent donc pas depuis une page ouverte du disque, et un seul fichier concaténé est plus facile à distribuer.)

La façon d’obtenir une portée privée dans un script classique est une fonction, appelée aussitôt définie : une **IIFE** (*immediately invoked function expression*, expression de fonction immédiatement invoquée). [`one.js`](examples/browser/one.js) :

```js
(() => {
  const secret = 42;                    // comme un static de portée fichier
  window.counterAPI = { peek: () => secret };      // la seule chose qui sort
})();
```

`window` est l’objet global. Affecter une de ses propriétés est la manière dont un code exporte un nom. `scope.html` affiche :

```text
one.js has run
two.js sees counter = 1
two.js sees secret: undefined
through the exported object: 42
window.counter = 1, window.say is a function
```

Tout [web/page.js](../web/page.js) est à l’intérieur de `(() => { ... })();`, et il pose exprès deux globales : `window.Module`, que lit le code de liaison de l’émulateur, et `window.v32emu`, que l’IDE utilise pour piloter l’émulateur. Une page qui inclut `embed.js` ne reçoit donc pas de globales surprises appelées `set`, `box` ou `open`.

Il n’y a ni gestionnaire de paquets ni **bundler** dans ce dépôt (un bundler est l’éditeur de liens du monde web : il suit les lignes `import` et écrit un seul fichier). `embed.js` est fabriqué par `cat`, dans [web/embed.sh](../web/embed.sh) ; le [chapitre 7](07-building-for-the-web.fr.md) le parcourt.

## Le DOM

Le navigateur analyse le HTML et en fait un arbre d’objets, le **Document Object Model** (DOM). Le code n’écrit pas à l’écran ; il change l’arbre, et le navigateur redessine ce qui a changé, plus tard, quand votre code a rendu la main. Comparez avec curses : vous modifiez une structure en mémoire et `refresh()` la montre, sauf qu’ici ce n’est pas à vous d’appeler le rafraîchissement.

| Opération | Appel |
|---|---|
| trouver un élément | `document.getElementById('log')`, `document.querySelector('[data-id="open"]')` |
| en créer un et l’attacher | `const e = document.createElement('span'); parent.append(e)` |
| définir son texte | `e.textContent = 'text'` |
| remplacer son contenu par du HTML analysé | `e.innerHTML = '<b>bold</b>'` |
| le cacher | `e.hidden = true` |
| y réagir | `e.onclick = () => ...` ou `addEventListener('click', ...)` |

`innerHTML` analyse sa chaîne ; y mettre du texte non fiable est donc la même catégorie de bogue que de passer une saisie de l’utilisateur à `system()`. Le texte entre par `textContent`.

Les attributs commençant par `data-` sont libres pour l’usage propre d’une page, et apparaissent en JavaScript sous la forme `element.dataset` : `data-cart="game.v32"` est `dataset.cart`, `data-fixed-rng` est `dataset.fixedRng`. C’est ainsi qu’une page configure v32emu sans écrire de JavaScript.

## Les événements et la boucle d’événements

Une page a un seul fil d’exécution pour son code, et ce fil exécute la boucle que vous avez écrite bien des fois avec `poll` :

```c
int main(void)
{
    setup();                            /* les scripts, exécutés une fois, de haut en bas */
    for (;;) {
        task = next_task();             /* un clic, une touche, une minuterie, des données arrivées */
        task.handler(task.data);        /* votre code : doit rendre la main */
        run_microtasks();               /* les réactions aux promesses, jusqu'à épuisement */
        if (time_to_repaint()) {
            run_animation_frame_callbacks();
            repaint();
        }
    }
}
```

La différence est que la boucle appartient au navigateur. Vous n’écrivez pas `main` ; vous enregistrez des gestionnaires et vous rendez la main. Il n’y a pas de `read` bloquant : vous dites quoi appeler quand les données sont là.

`requestAnimationFrame(f)` demande un appel de `f` avant le prochain réaffichage, normalement à la fréquence de rafraîchissement de l’écran, et beaucoup moins souvent ou pas du tout tant que l’onglet est caché. Une boucle de trames redemande depuis l’intérieur d’elle-même ([`loop.html`](examples/browser/loop.html)) :

```js
let frames = 0;
function frame() {                       // le corps de la boucle principale
  $('frames').textContent = ++frames;
  requestAnimationFrame(frame);          // « rappelle-moi avant le prochain réaffichage »
}
requestAnimationFrame(frame);
```

C’est pourquoi [host/main.c](../host/main.c) n’a pas de boucle dans un `main`. Il utilise les callbacks de SDL3 (`SDL_AppInit`, `SDL_AppEvent`, `SDL_AppIterate`), et SDL fait tourner `SDL_AppIterate` depuis `requestAnimationFrame` dans un navigateur et depuis une vraie boucle sur un ordinateur de bureau. Un écran peut se rafraîchir à 144 Hz alors que la console tourne à 60 ; `emulate()`, dans le même fichier, décide donc d’après l’horloge combien de trames de la console sont dues.

### Pourquoi rien ne doit bloquer

Tant que votre gestionnaire s’exécute, la boucle ne tourne pas. Ni clics, ni minuteries, ni réaffichage. Changez le DOM puis calculez pendant trois secondes, et le changement apparaît après les trois secondes. Le deuxième bouton de `loop.html` fait cela :

```js
$('block').onclick = () => {
  say('busy...');                        // vous ne le verrez pas avant la fin de la boucle ci-dessous
  const end = performance.now() + 3000;
  while (performance.now() < end) {}
  say('done');
};
```

Le compteur de trames s’arrête, et `busy...` et `done` apparaissent ensemble. Un gestionnaire qui ne rend jamais la main vaut à l’onglet la boîte de dialogue « la page ne répond pas ». Il n’y a pas de `sleep()` à appeler, et aucun moyen d’attendre un événement au milieu d’une fonction tout en faisant traiter d’autres événements entre-temps, sauf celui de la section suivante. Les longs travaux vont dans un [worker](#les-workers).

### Promesses et async

Une **promesse** (*promise*) est un objet qui représente un résultat pas encore là : un *future*. Elle se termine une fois, *tenue* (*fulfilled*) avec une valeur ou *rejetée* (*rejected*) avec une erreur. `p.then(f)` enregistre `f` pour qu’elle s’exécute, comme microtâche, quand cela arrive. `async` et `await` sont la syntaxe qui donne à une chaîne de ces objets l’air d’un code bloquant :

```js
const sleep = ms => new Promise(done => setTimeout(done, ms));
$('sleep').onclick = async () => {
  say('going to sleep');
  await sleep(3000);                     // retourne ici à la boucle d’événements
  say('awake');
};
```

`await` ne bloque pas. Le compilateur découpe la fonction à cet endroit : elle retourne à la boucle d’événements, et le reste s’exécute plus tard, comme une continuation. C’est plus proche d’une coroutine que d’un appel système. Une fonction `async` renvoie toujours une promesse ; son appelant n’a donc pas non plus le résultat au retour, et doit à son tour l’attendre avec `await`. Les erreurs voyagent de la même façon : une promesse rejetée devient une exception à l’endroit du `await`, et celle que personne n’attend est signalée dans la console comme non gérée, et sinon perdue.

Le troisième bouton de `loop.html` montre l’ordre :

```text
1: the handler itself
2: still the handler
3: a promise reaction (a microtask)
4: a timer (a new task)
```

## Les octets : les tableaux typés

Les nombres de JavaScript sont des doubles IEEE, et ses tableaux ordinaires ne sont pas de la mémoire. Pour les données binaires il y a les **tableaux typés** : un bloc d’octets (`ArrayBuffer`) et des vues qui lui donnent un type d’élément.

| C | JavaScript |
|---|---|
| `calloc(16, 1)` | `new ArrayBuffer(16)` |
| `uint8_t *` avec sa longueur | `Uint8Array` |
| `uint32_t *` | `Uint32Array` |
| `p + 8` | `a.subarray(8)` (même mémoire) |
| `malloc` + `memcpy` du reste | `a.slice(8)` (une copie) |
| `memcpy(dst + k, src, n)` | `dst.set(src, k)` |
| lire un champ de structure avec un ordre des octets donné | `new DataView(buffer).getUint32(offset, true)` |

[`bytes.js`](examples/browser/bytes.js) s’exécute dans Node (JavaScript sans navigateur) ou collé dans la console d’un navigateur :

```text
$ node bytes.js
V32-CART
44 33 22 11 11 22 33 44
words[2] = 0x11223344  words[3] = 0x44332211
subarray sees 255  slice sees 68
past the end: undefined  length: 16
300 -> 44  -1 -> 255
```

Deux choses à en retenir. `Uint32Array` utilise l’ordre des octets de la machine, qui est petit-boutiste sur tout ce qui fait tourner un navigateur actuel ; `DataView` est par défaut **gros-boutiste**, et ne lit en petit-boutiste que si vous passez `true`. Les fichiers Vircon32 sont petit-boutistes : un appel de `DataView` sans ce dernier argument est donc un bogue. Deuxièmement, il n’y a pas de corruption de mémoire : lire après la fin donne `undefined`, écrire après la fin ne fait rien, et une valeur trop grande pour l’élément est tronquée comme le ferait une conversion en C.

page.js travaille partout avec des `Uint8Array` : une cartouche en est un, et `signature()` change ses huit premiers octets en `V32-CART` pour décider de ce qui a été ouvert.

## Obtenir des fichiers : fetch

`fetch(url)` est un client HTTP qui renvoie une promesse. Il y a un `await` pour le statut et les en-têtes et un autre pour le corps ([`fetch.html`](examples/browser/fetch.html)) :

```js
const r = await fetch(url);                      // les en-têtes sont arrivés
if (!r.ok) return say(url + ': HTTP ' + r.status);
const bytes = new Uint8Array(await r.arrayBuffer());           // le corps est arrivé
```

Un 404 n’est pas une erreur : la promesse est tenue et `r.ok` est faux. Elle n’est rejetée que lorsqu’il n’y a aucune réponse HTTP dont parler (pas de réseau, ou refus du navigateur). Une URL relative est résolue par rapport à la **page**, et non par rapport au script qui appelle `fetch`. C’est pourquoi `data-cart="game.v32"` désigne un fichier à côté de la page, même quand `embed.js` vient d’un autre serveur.

`fetch` obéit au cache HTTP. page.js passe `{ cache: 'no-cache' }`, qui veut dire « demande au serveur si cela a changé », pour que **Recharger** obtienne la nouvelle version compilée d’une cartouche.

## Les origines

L’**origine** d’une URL est son schéma, son hôte et son port : `http://127.0.0.1:8000`. Le chemin ne compte pas. `http://lab46/~ann/` et `http://lab46/~bob/` sont une seule origine ; `http://lab46` et `https://lab46` en sont deux.

L’origine est l’unité de confiance du navigateur, comme l’uid est celle du noyau. Le stockage appartient à une origine, les permissions sont accordées à une origine, et le code d’une origine est limité dans ce qu’il peut lire d’une autre.

### La règle de même origine et CORS

Une page peut *utiliser* beaucoup de choses d’autres origines : montrer leurs images, et exécuter leurs scripts. Un `<script src="https://server/v32emu/embed.js">` fonctionne depuis n’importe quelle page, et le script s’exécute alors **comme partie de cette page**, avec l’origine de la page, pas celle du serveur. Charger un script, c’est comme lire un fichier shell avec `source` : vous lui faites entièrement confiance.

Une page ne peut pas *lire* les données d’une autre origine à moins que ce serveur ne l’autorise par un en-tête de réponse, `Access-Control-Allow-Origin`. Le mécanisme s’appelle **CORS** (*cross-origin resource sharing*, partage de ressources entre origines). `fetch.html` demande un fichier sur le port 8001, qui est une autre origine. Démarrez-y un second serveur (`python3 -m http.server 8001 --bind 127.0.0.1`) et rechargez. Le journal du second serveur montre la requête et l’envoi du fichier, et pourtant la page obtient :

```text
http://127.0.0.1:8001/bytes.js: TypeError: Failed to fetch
```

et la console dit pourquoi :

```text
Access to fetch at 'http://127.0.0.1:8001/bytes.js' from origin 'http://127.0.0.1:8000' has been
blocked by CORS policy: No 'Access-Control-Allow-Origin' header is present on the requested resource.
```

La vérification se fait dans le navigateur, sur la réponse. Elle protège les utilisateurs contre des pages qui liraient avec les cookies de l’utilisateur ; elle n’empêche pas qu’on interroge le serveur. Pour v32emu, cela signifie : `embed.js` peut se trouver sur un serveur et les pages sur un autre sans aucune configuration, mais une cartouche sur un troisième serveur exige que ce serveur envoie l’en-tête ([chapitre 8](08-deploying.fr.md)).

### file:// contre http://

Une page ouverte depuis le disque a une URL en `file:`, et le navigateur donne à une telle page une origine opaque (`null`) qui ne correspond à rien, pas même au fichier voisin. Dans Chromium :

| Depuis une page ouverte en `file://` | Résultat |
|---|---|
| `<script src="one.js">`, un script à côté d’elle | se charge |
| `fetch('bytes.js')`, un fichier à côté d’elle | refusé : `URL scheme "file" is not supported.` |
| `fetch` depuis un serveur HTTP sans l’en-tête CORS | bloqué, origine `'null'` |
| `new Worker('worker.js')` | refusé : `cannot be accessed from origin 'null'` |

Cette seule règle façonne la version web. L’IDE et la page en un seul fichier `v32emu.html` emportent tout avec eux. `tools/v32page.py --js` change une cartouche en script, parce que les scripts peuvent être chargés et pas les données. L’IDE crée son worker à partir d’une chaîne en mémoire au lieu d’un fichier. Firefox et Safari ont leurs propres variantes de ces règles ; seul Chromium a été essayé ici.

### Les contextes sécurisés

Certaines fonctions n’existent que dans un **contexte sécurisé** : une page venue de `https:`, de `localhost` ou `127.0.0.1`, ou (dans Chromium) du disque. Une page en `http://` simple venant d’une autre machine n’en est pas un, et là l’objet manque ou l’appel échoue. `isSecureContext` vous dit dans quel cas vous êtes.

Dans v32emu, cela touche deux choses : l’enregistrement au micro dans l’éditeur de sons de l’IDE, qui le dit quand la page est en http simple, et les sélecteurs de fichiers de [Les fichiers de l’utilisateur](#les-fichiers-de-lutilisateur). Jouer des cartouches n’en a pas besoin. Testez sur `127.0.0.1` puis servez en http depuis une machine de salle de classe, et vous aurez testé un ensemble de fonctions différent de celui qu’obtiennent vos étudiants.

## Conserver des données : localStorage et IndexedDB

Une page n’a pas de fichiers. Elle a deux magasins qui survivent à un rechargement, qui appartiennent tous deux à l’origine et sont conservés dans le profil de navigateur du visiteur.

| | `localStorage` | IndexedDB |
|---|---|---|
| Forme | clés chaînes, valeurs chaînes | des bases de données de magasins d’objets : des clés vers des valeurs, y compris des `Uint8Array` |
| Appels | synchrones | asynchrones, dans des transactions |
| Taille | quelques mégaoctets | beaucoup plus grande, une part du disque libre |
| Le plus proche parent | un minuscule fichier caché | un fichier dbm |
| Utilisé par v32emu pour | la langue choisie ; le dernier projet de l’IDE | cartes mémoire, BIOS, disques (page) ; projets (IDE) |

[`keep.html`](examples/browser/keep.html) utilise les deux. La moitié IndexedDB montre la forme de l’API, antérieure aux promesses : vous demandez, et vous définissez `onsuccess`.

```js
const request = indexedDB.open('demo', 1);                          // une base de données : clés et valeurs, asynchrone
request.onupgradeneeded = () => request.result.createObjectStore('files');     // la première fois : le schéma
request.onsuccess = () => {
  const db = request.result;
  const t = db.transaction('files', 'readwrite'), files = t.objectStore('files');
```

Rechargez la page et les deux compteurs montent. Trois choses à dire aux étudiants. Les données sont propres à un profil de navigateur : un autre ordinateur part de rien. « Effacer les données du site » les supprime, et une fenêtre de navigation privée les oublie à la fermeture. Et toutes les pages d’une même origine les partagent : sur un serveur où chaque étudiant a `/~name/`, la page d’un étudiant peut lire ce que celle d’un autre a stocké. page.js évite que les pages se gênent en utilisant un nom de répertoire par dossier de pages (`keepAt`), ce qui est une affaire d’ordre et non une protection.

## Les workers

Un **Web Worker** est la réponse à « rien ne doit bloquer » : un autre fil d’exécution avec ses propres globales et sa propre boucle d’événements. En termes Unix, c’est un processus fils avec un tube dans chaque sens, pas un pthread. Il ne partage aucune variable avec la page et n’a pas de DOM. Ils s’échangent des messages.

| Unix | Worker |
|---|---|
| `fork` + `exec` | `new Worker('worker.js')` |
| écrire dans le tube | `postMessage(value)` |
| le lire | le gestionnaire `onmessage` |
| `kill` | `worker.terminate()` |

[`worker.html`](examples/browser/worker.html) et [`worker.js`](examples/browser/worker.js) :

```js
const data = new Uint8Array(1 << 20).fill(1);
worker.postMessage({ id: 1, data });                                  // copié
say('after a copy:      the page still has ' + data.length + ' bytes');
worker.postMessage({ id: 2, data }, [data.buffer]);                   // déplacé
say('after a transfer:  the page has ' + data.length + ' bytes');
```

```text
after a copy:      the page still has 1048576 bytes
after a transfer:  the page has 0 bytes
page got: {"id":1,"sum":1048576,"document":"undefined"}
page got: {"id":2,"sum":1048576,"document":"undefined"}
```

Un message est une copie profonde de la valeur, sauf si un buffer est cité dans le second argument : il change alors de propriétaire sans être copié, et la vue de l’expéditeur devient vide. Le compteur « tick » de la page continue de tourner pendant que le worker s’active une seconde sur chaque message.

L’IDE exécute v32cc, v32as et les autres outils dans un seul worker ([ide/worker.js](../ide/worker.js)), si bien que l’éditeur reste utilisable pendant une compilation. Chaque requête porte un `id` que la réponse répète, et c’est ainsi que les réponses sont associées aux promesses. Le [chapitre 11](11-inside-the-ide.fr.md) traite ce sujet.

(De vrais fils à mémoire partagée existent, par `SharedArrayBuffer`, mais une page ne les obtient que si le serveur envoie deux en-têtes de sécurité supplémentaires. v32emu n’en utilise aucun, pour que n’importe quel serveur statique fasse l’affaire.)

## WebAssembly

**WebAssembly** (wasm) est un jeu d’instructions binaire pour une machine virtuelle à pile, que le navigateur compile en code natif. C’est en lui que le C est compilé ici. Quatre mots sont employés dans un sens précis :

| Terme | Ce que c’est | Parent Unix |
|---|---|---|
| **module** | le code compilé, avec la liste de ce dont il a besoin et de ce qu’il offre | un exécutable ou un objet partagé sur le disque |
| **instance** | un module avec sa mémoire et ses globales, prêt à être appelé | un processus |
| **mémoire linéaire** | un tableau d’octets contigu et extensible, adressé à partir de 0 | l’espace d’adressage (tas, données et une partie de la pile) |
| **imports / exports** | les fonctions et objets passés au module / rendus disponibles par lui | les symboles non définis / la table des symboles |

Là où cela diffère d’un processus : une instance ne peut rien faire que ses imports ne lui donnent. Elle n’a pas d’appels système. Un `printf` dans un programme wasm aboutit à un appel d’une fonction JavaScript importée. Le code n’est pas dans la mémoire linéaire : un pointeur de fonction est donc un indice dans une table, la pile d’appels avec ses adresses de retour ne peut pas être écrasée par un débordement de buffer, et lire l’adresse 0 est une lecture ordinaire, pas une erreur de segmentation. Un accès hors de la mémoire arrête l’appel avec une exception.

[`wasm.js`](examples/browser/wasm.js) construit un module octet par octet, une quarantaine d’octets d’instructions qui additionnent des octets en mémoire et passent le total à une fonction importée :

```js
const imports = { env: { put: v => console.log('the module calls put(' + v + ')') } };
const a = await WebAssembly.instantiate(module, imports);             // un processus qui l'exécute
const b = await WebAssembly.instantiate(module, imports);             // un autre

const memory = new Uint8Array(a.exports.memory.buffer);               // tout son espace d'adressage
memory.set([10, 20, 30], 100);
console.log('sum(100, 3) in a =', a.exports.sum(100, 3));
console.log('sum(100, 3) in b =', b.exports.sum(100, 3));
```

```text
$ node wasm.js
imports: env.put
exports: memory sum
the module calls put(60)
sum(100, 3) in a = 60
the module calls put(0)
sum(100, 3) in b = 0
memory of a: 65536 bytes
RuntimeError: memory access out of bounds
```

Les deux instances partagent le code et rien d’autre. L’IDE s’appuie là-dessus : un outil est compilé une fois (`WebAssembly.compile`) puis instancié à neuf pour chaque fichier, ce qui donne à chaque exécution des variables globales propres, comme le ferait `exec`.

Le JavaScript de la page voit la mémoire linéaire comme un seul `ArrayBuffer`. Passer une cartouche au C signifie donc : demander de la place au C (`malloc`, une fonction exportée), copier les octets dans le buffer à ce décalage, appeler avec le décalage en guise de pointeur. Le [chapitre 6](06-emscripten.fr.md#appeler-du-c-depuis-javascript) le fait pas à pas.

## L’image et le son

### canvas, 2D et WebGL

Un élément `<canvas>` est une image bitmap sur laquelle vous dessinez. Vous lui demandez un **contexte** d’une seule sorte, et il garde cette sorte :

- `getContext('2d')` : des appels de dessin, et `putImageData` pour copier vos propres pixels RGBA. Un tampon d’image ([`av.html`](examples/browser/av.html)). Les éditeurs d’images et de sons de l’IDE l’utilisent.
- `getContext('webgl')` ou `'webgl2'` : OpenGL ES, en JavaScript.

L’image de v32emu est calculée en C, sous forme d’un tableau de 640 sur 360 pixels. `SDL_AppIterate` l’envoie dans une texture SDL et la dessine, et dans cette version le moteur de rendu de SDL demande au canvas un contexte `webgl`. C’est donc le GPU qui met l’image à l’échelle ; le GPU de la console, lui, est émulé sur le CPU.

Un canvas a deux tailles : les attributs `width` et `height` sont les pixels du bitmap, et le CSS décide de la taille à laquelle il apparaît. `image-rendering: pixelated` garde un agrandissement net.

### WebAudio et la règle de lecture automatique

**WebAudio** est un graphe de nœuds, des sources à travers des effets jusqu’à `audioContext.destination`, traité sur le fil audio du navigateur. SDL utilise un nœud qui appelle un callback pour chaque bloc d’échantillons (`ScriptProcessorNode`, que Chromium signale dans la console comme obsolète ; l’avertissement vient de SDL et est sans conséquence aujourd’hui).

La règle qui surprend tout le monde : une page ne peut pas émettre de son tant que le visiteur n’a pas cliqué, touché l’écran ou appuyé sur une touche dans cette page. Un contexte créé avant cela existe dans l’état `suspended`, et `resume()` fonctionne depuis l’intérieur d’un tel gestionnaire. `av.html` affiche `audio: suspended` jusqu’à ce que vous appuyiez sur **Beep**. Un bouton de manette ne compte pas.

page.js écoute `pointerdown`, `pointerup`, `keydown` et `touchend` et relance alors le contexte de SDL, et il affiche **Cliquez pour le son** tant que celui-ci est suspendu. L’attribut `data-play` place un bouton devant la cartouche, pour que le clic vienne avant le carillon du logo.

## Les fichiers de l’utilisateur

Une page ne peut accéder à un fichier que si l’utilisateur le lui remet.

| Moyen | Ce que la page obtient | Où cela fonctionne |
|---|---|---|
| `<input type="file">` ou glisser-déposer | une copie, lue une fois | partout |
| **File System Access** : `showOpenFilePicker`, `showDirectoryPicker` | un **handle** que l’on peut relire, et un handle de répertoire dans lequel on peut écrire après autorisation | navigateurs basés sur Chromium, contextes sécurisés |

Un handle est ce qui ressemble le plus à un descripteur de fichier ouvert, sauf que le relire montre le fichier tel qu’il est maintenant, par son nom. C’est ce que fait **Recharger** dans Chrome et Edge : lancez `make`, cliquez, et la nouvelle version compilée se charge. Là où l’API manque, `pick()` dans page.js se rabat sur l’élément input, et l’**Ouvrir dossier** de l’IDE devient **Importer dossier**, une copie. Les handles peuvent être stockés dans IndexedDB, et c’est ainsi que l’IDE se souvient de quel dossier est un projet.

Écrire dans l’autre sens, c’est un téléchargement : `download()` dans page.js enveloppe des octets dans un `Blob` (un bloc de données immuable), en fait une URL `blob:` temporaire avec `URL.createObjectURL`, et clique sur un lien vers elle.

## Les outils de développement

F12 (Ctrl+Shift+I ; dans Safari il faut d’abord les activer dans les réglages) ouvre les outils. Les noms ci-dessous sont ceux de Chromium ; ceux de Firefox sont proches.

| Panneau | Ce qu’il montre | Pensez à |
|---|---|---|
| **Console** | les messages, les erreurs non interceptées, une invite qui évalue du JavaScript dans la page | stderr plus une boucle interactive attachée au processus |
| **Network** | chaque requête avec statut, taille, en-têtes et durées | `tcpdump` plus le journal d’accès du serveur, vus du côté client |
| **Sources** | les fichiers, les points d’arrêt, l’exécution pas à pas, la pile d’appels, les variables ; le wasm sous forme de texte | `gdb` |
| **Performance** | un enregistrement de là où est passé le temps, trame par trame et fil par fil | `perf`, `strace -tt` |
| **Application** | localStorage, IndexedDB, et **Clear site data** | `ls` de l’état de la page, et `rm` |
| **Memory** | la taille du tas JavaScript et ce qui l’occupe | `valgrind --tool=massif` |
| le gestionnaire de tâches du navigateur (Maj+Échap dans Chrome) | CPU et mémoire de chaque onglet et de chaque worker | `top` |

Des habitudes qui sauvent une après-midi :

- Ouvrez la console **avant** de signaler qu’une page « ne fait rien ». Une erreur au chargement y est affichée et nulle part ailleurs.
- Dans Network, cochez **Disable cache** pendant que vous développez. Sinon, vous regardez peut-être le `embed.js` d’hier. L’option ne vaut que tant que les outils sont ouverts.
- Ce qu’une page a de global dans ses entrailles peut être tapé à l’invite. Dans la page de v32emu, `Module.ccall('v32web_frames', 'number', [], [])` renvoie le nombre de trames que la console a exécutées.
- Il n’y a pas de `strace`. Ce qui s’en approche le plus : tout effet passe par une fonction JavaScript, donc un point d’arrêt dessus, ou un `console.log` juste avant, voit l’appel.

## À vous d’essayer

1. Servez `examples/browser/` et ouvrez `scope.html`, puis ouvrez le même fichier depuis le disque avec `file://`. Les deux affichent les mêmes cinq lignes : les scripts classiques fonctionnent dans les deux cas. Tapez `secret` puis `counter` à l’invite de la console : une `ReferenceError`, puis `1`.
2. Dans `loop.html`, appuyez sur le bouton d’attente active. Le compteur se fige pendant trois secondes et les deux messages apparaissent d’un coup. Appuyez sur le bouton de mise en sommeil : le compteur continue.
3. Ouvrez `fetch.html` par http, puis depuis le disque. Par http, la première ligne réussit et la deuxième dit `HTTP 404` ; depuis le disque les trois échouent avec `TypeError`, et la console donne une raison différente pour chaque sorte.
4. Ouvrez `worker.html` depuis le disque. La page ne signale rien et la console dit que l’on ne peut pas accéder au script du worker. Servez-le par http et il fonctionne.
5. Dans `keep.html`, rechargez quelques fois, puis cherchez la base `demo` dans le panneau Application, appuyez sur **Clear site data**, et rechargez : les deux compteurs sont de nouveau à 1.
6. Dans `av.html`, observez le texte d’état. Il est `suspended` jusqu’au premier clic sur **Beep**, puis `running`.

Précédent : [Le programme sans affichage et les tests](04-headless-and-tests.fr.md) · Haut : [Sommaire](README.fr.md) · Suivant : [Emscripten, un compilateur C pour le navigateur](06-emscripten.fr.md)
