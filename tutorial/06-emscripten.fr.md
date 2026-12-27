[English](06-emscripten.md) | [Español](06-emscripten.es.md) | **Français**

# 6. Emscripten, un compilateur C pour le navigateur

Emscripten change du C et du C++ en WebAssembly, accompagné du JavaScript dont un module WebAssembly a besoin pour faire quoi que ce soit. Ce chapitre part de zéro : ce que contient la chaîne d’outils, l’installation d’une version fixée, ce qui en sort, comment le C et JavaScript s’appellent l’un l’autre, ce qui tient lieu de fichiers, de processus et de boucle principale, ce que fait chaque option d’édition de liens de v32emu, et comment déboguer le résultat. Il se termine par une petite bibliothèque C et une page qui l’utilise.

Il suppose connu le vocabulaire du [chapitre 5](05-the-browser-as-a-platform.fr.md) : module, instance, mémoire linéaire, promesse, origine, IndexedDB. Les sorties montrées viennent d’Emscripten 4.0.9 sous Linux x86-64.

## Sommaire

- [Ce que c’est](#ce-que-cest)
- [L’installer](#linstaller)
  - [L’emsdk à version fixée](#lemsdk-à-version-fixée)
  - [Le paquet de la distribution](#le-paquet-de-la-distribution)
  - [Le cache et Node](#le-cache-et-node)
- [Bonjour, le monde](#bonjour-le-monde)
  - [Dans Node](#dans-node)
  - [Dans le navigateur](#dans-le-navigateur)
- [Un compilateur croisé pour make, autotools et cmake](#un-compilateur-croisé-pour-make-autotools-et-cmake)
- [Appeler du C depuis JavaScript](#appeler-du-c-depuis-javascript)
- [Appeler du JavaScript depuis C](#appeler-du-javascript-depuis-c)
- [Le système de fichiers](#le-système-de-fichiers)
- [Ce qui manque : les processus et le blocage](#ce-qui-manque-les-processus-et-le-blocage)
- [La boucle principale est un callback](#la-boucle-principale-est-un-callback)
- [Les options qu’emploie v32emu](#les-options-quemploie-v32emu)
  - [La mémoire](#la-mémoire)
  - [La forme de la sortie](#la-forme-de-la-sortie)
  - [La vie du programme](#la-vie-du-programme)
  - [Ce que le JavaScript peut atteindre](#ce-que-le-javascript-peut-atteindre)
  - [Où cela s’exécute, et les fichiers](#où-cela-sexécute-et-les-fichiers)
  - [La génération de code](#la-génération-de-code)
- [La virgule flottante et le déterminisme](#la-virgule-flottante-et-le-déterminisme)
- [Le débogage](#le-débogage)
- [Un exemple complet : une bibliothèque et sa page](#un-exemple-complet-une-bibliothèque-et-sa-page)
- [À vous d’essayer](#à-vous-dessayer)

## Ce que c’est

`emcc` est un pilote, comme `gcc`, au-dessus de ces parties :

| Partie | Rôle |
|---|---|
| **clang** | compile le C en fichiers objets pour la cible `wasm32-unknown-emscripten` |
| **wasm-ld** (lld) | lie les objets et les archives en un seul `.wasm` |
| **Binaryen** (`wasm-opt`) | optimise et réécrit le module lié |
| une **libc** | musl, avec libc++ et compiler-rt, compilées pour wasm |
| le **code de liaison JavaScript** (*glue*) | charge le module et fournit ses imports : le rôle que jouent en natif le noyau et `crt0` |
| des scripts Python | le pilote lui-même, et des outils comme `emar`, `emmake`, `emcmake` |

La cible est une machine 32 bits : `int`, `long` et les pointeurs font 4 octets, `long long` en fait 8, l’ordre des octets est petit-boutiste, et `char` est signé par défaut. Un code qui suppose des pointeurs de 64 bits ou un `long` de 8 octets casse d’abord ici.

Le code de liaison est ce qui distingue Emscripten d’un simple `clang --target=wasm32`. Un module à lui seul ne peut rien afficher. Le code de liaison implémente les quelques « appels système » que fait la libc (`fd_write` pour `printf`, un système de fichiers pour `fopen`), et change les appels SDL ou OpenGL en appels canvas, WebAudio et WebGL.

## L’installer

### L’emsdk à version fixée

**emsdk** est l’installateur propre à Emscripten : un dépôt git avec un script qui télécharge dans son propre répertoire un ensemble assorti de clang, Binaryen, Node et Emscripten. Pas de root, rien en dehors de ce répertoire.

```sh
git clone https://github.com/emscripten-core/emsdk
cd emsdk
./emsdk install 4.0.9
./emsdk activate 4.0.9
. ./emsdk_env.sh                 # dans chaque nouveau shell
emcc --version
```

Nommez une version. `install latest` vous donne ce qu’il y a de plus récent ce jour-là (`./emsdk list` montre les choix), et Emscripten change des valeurs par défaut et retire des réglages d’une version à l’autre. v32emu a été compilé avec la **4.0.9** ; le projet demande la 4.0 ou plus récente, et c’est la 4.0.9 qui a été essayée.

`activate` écrit `emsdk/.emscripten`, le fichier de configuration qui dit où se trouvent clang, Binaryen et Node. `emsdk_env.sh` met les outils dans le `PATH` et définit `EMSDK` dans le shell courant, comme l’activation d’un environnement virtuel Python. Ne mettez cette ligne dans le fichier de démarrage de votre shell que si vous voulez que `emcc` soit toujours celui-là.

> [!NOTE]
> Les téléchargements viennent des serveurs de stockage de Google, que la machine utilisée pour ce chapitre ne pouvait pas atteindre ; les commandes `emsdk install` ci-dessus **n’ont donc pas été exécutées ici**. Les sorties ci-dessous viennent d’Emscripten 4.0.9 empaqueté par conda-forge. C’est le même compilateur ; les chemins diffèrent.

### Le paquet de la distribution

Ubuntu 24.04 a `apt install emscripten`, version **3.1.6**. Elle est trop ancienne pour SDL3 : CMake configure SDL 3.4.22 sans se plaindre, puis la compilation s’arrête.

```text
SDL/src/main/emscripten/SDL_sysmain_runapp.c:29:23: error: expected identifier
EM_JS_DEPS(sdlrunapp, "$dynCall,$stringToNewUTF8");
```

Il est aussi dangereux d’avoir les deux installés : `/usr/bin/emcc` est celui que l’on trouve chaque fois que l’environnement emsdk n’a pas été chargé dans ce shell. `which emcc` et `emcc --version` viennent en premier dans tout diagnostic. La configuration du paquet définit aussi `FROZEN_CACHE`, il refuse donc de compiler des bibliothèques dans un cache à vous.

### Le cache et Node

La bibliothèque C n’est pas livrée compilée dans toutes ses variantes. Elle est compilée la première fois qu’une édition de liens en a besoin, et gardée dans le **cache** (`upstream/emscripten/cache` dans un emsdk ; `EM_CACHE` désigne un autre répertoire). Le premier `hello world` avec un cache vide dit donc :

```text
cache:INFO: generating system library: sysroot/lib/wasm32-emscripten/libc.a... (this will be cached in ...)
system_libs:INFO: compiled 1044 inputs in 18.38s
```

Cela se reproduit pour les variantes de débogage, d’assainisseurs et autres. Si vous lancez plusieurs compilations en parallèle sur une installation neuve, faites d’abord une petite compilation, ou précompilez avec `embuilder build libc`.

Certaines parties du compilateur sont en JavaScript et s’exécutent sous **Node**, un moteur JavaScript pour la ligne de commande. Le `NODE_JS` de la configuration dit lequel. Le même Node peut exécuter les programmes que vous compilez, et c’est ainsi que les tests de v32emu exécutent la version WebAssembly sans navigateur (`make test WEB=1` ; la variable `NODE` du Makefile choisit le binaire).

## Bonjour, le monde

```c
#include <stdio.h>
int main(int argc, char **argv)
{
    printf("hello from C, %d argument(s), a pointer is %zu bytes\n", argc - 1, sizeof argv);
    return 0;
}
```

C’est [`examples/emcc/hello.c`](examples/emcc/hello.c).

### Dans Node

```text
$ emcc -O2 hello.c -o hello.js
$ ls -l hello.js hello.wasm
-rw-r--r-- 1 ... 11052 ... hello.js
-rwxr-xr-x 1 ... 6595 ... hello.wasm
$ node hello.js a b
hello from C, 2 argument(s), a pointer is 4 bytes
```

Le suffixe du nom de sortie choisit ce qui est produit :

| `-o` | Fichiers | Pour |
|---|---|---|
| `x.js` | `x.js` (code de liaison) et `x.wasm` | Node, ou une page à vous |
| `x.html` | `x.html`, `x.js`, `x.wasm` | un coup d’œil rapide dans un navigateur : une page générée avec une zone de texte pour la sortie |
| `x.wasm` | le module seul | les hôtes qui fournissent eux-mêmes les imports |
| `x.o` avec `-c` | un fichier objet wasm | une édition de liens ultérieure |

### Dans le navigateur

```sh
emcc -O2 hello.c -o hello.html
python3 -m http.server 8000 --bind 127.0.0.1     # ouvrez http://127.0.0.1:8000/hello.html
```

La page doit être servie : le code de liaison va chercher `hello.wasm`, et une page venue du disque n’a pas le droit de le faire. Le `printf` apparaît dans la zone de texte de la page et dans la console. v32emu n’utilise jamais le HTML généré ; il lie un `.js` et écrit sa propre page.

## Un compilateur croisé pour make, autotools et cmake

Traitez-le comme n’importe quelle chaîne d’outils croisée : d’autres `CC` et `AR`.

| Natif | Emscripten |
|---|---|
| `cc`, `c++` | `emcc`, `em++` |
| `ar`, `ranlib` | `emar`, `emranlib` |
| `make` | `emmake make` |
| `./configure` | `emconfigure ./configure` |
| `cmake -S src -B build` | `emcmake cmake -S src -B build` |

`emmake` exécute sa commande avec `CC`, `AR`, `RANLIB` et les autres définis dans l’environnement. Avec un Makefile de trois lignes qui utilise `$(CC)` et `$(AR)` :

```text
$ emmake make
.../emcc    -c -o m.o m.c
.../emcc    -c -o l.o l.c
.../emar rcs libl.a l.o
.../emcc -o app.js m.o libl.a
```

Un Makefile qui affecte `CC = gcc` ignore l’environnement ; passez plutôt `make CC=emcc AR=emar`, et c’est ce que fait le Makefile de v32emu quand il compile la bibliothèque de v32sim. Utilisez `emar` pour les archives : il écrit l’index des symboles que lit `wasm-ld`.

`emcmake` passe à CMake un fichier de chaîne d’outils ; [tools/sdl3-web.sh](../tools/sdl3-web.sh) en est un court usage réel. `emconfigure` fait de même pour les scripts de style autotools (pas pratiqué ici). Le piège habituel de la compilation croisée s’applique : une compilation qui compile un générateur puis l’exécute a besoin que le générateur soit compilé avec le compilateur de l’**hôte**. Les fichiers objets sont en wasm, donc un `.o` natif périmé dans l’arbre donne une erreur d’édition de liens à propos d’un type de fichier inconnu.

## Appeler du C depuis JavaScript

L’éditeur de liens retire ce que `main` n’atteint pas, et les noms C ne sont pas visibles depuis JavaScript à moins qu’on le demande. Il y a deux façons de demander.

```c
#include <emscripten.h>
EMSCRIPTEN_KEEPALIVE int twice(int x) { return 2 * x; }     // la garder et l'exporter
```

ou, à l’édition de liens, `-sEXPORTED_FUNCTIONS=_length,_malloc,_free`. Les noms ont là, et en JavaScript, un tiret bas initial (`_twice`).

Une fonction exportée ne prend et ne renvoie que des nombres. Un pointeur est un nombre : un décalage dans la mémoire linéaire. Une chaîne ou un buffer doit donc d’abord être copié dans cette mémoire :

```js
const p = Module._malloc(bytes.length);           // de la place, prise au malloc du C lui-même
Module.HEAPU8.set(bytes, p);                      // HEAPU8 : un Uint8Array sur toute la mémoire linéaire
Module.ccall('use', null, ['number', 'number'], [p, bytes.length]);
Module._free(p);
```

`ccall(name, returnType, argTypes, args)` est une commodité par-dessus `Module._name(...)` : avec le type `'string'`, il copie la chaîne sur la pile C pour la durée de l’appel, et reconvertit un `char *` renvoyé.

```text
ccall("twice", "number", ["number"], [21])      -> 42
ccall("length", "number", ["string"], ["héllo"]) -> 6      (UTF-8 : é fait deux octets)
```

`ccall` est une **méthode d’exécution** (*runtime method*), qui fait partie du code de liaison, et elle aussi est omise à moins d’être demandée avec `-sEXPORTED_RUNTIME_METHODS=ccall`. Avec `-sASSERTIONS`, l’usage d’une méthode omise le dit :

```text
Aborted('ccall' was not exported. add it to EXPORTED_RUNTIME_METHODS (see the Emscripten FAQ))
```

Deux pièges. Une vue `HEAPU8` est remplacée quand la mémoire grandit : lisez donc `Module.HEAPU8` après l’appel qui a pu allouer, et ne la gardez pas dans une variable. Et le module n’est pas prêt quand le script a été chargé : la compilation est asynchrone. N’appelez rien avant `onRuntimeInitialized`, ou utilisez `MODULARIZE` et `await`.

La page de v32emu fait exactement cela dans `insert()` de [web/page.js](../web/page.js) : `_malloc`, `HEAPU8.set`, `ccall('v32web_insert', ...)`, `_free`. Toutes les fonctions qu’elle appelle se nomment `v32web_*` et sont marquées `EMSCRIPTEN_KEEPALIVE` dans [host/main.c](../host/main.c), où la version de bureau définit la macro comme vide.

## Appeler du JavaScript depuis C

`EM_ASM` place des instructions JavaScript au milieu d’une fonction C ; `EM_ASM_INT` en renvoie une valeur. host/main.c s’en sert une fois, pour demander au document une chose que SDL ne sait pas :

```c
    return SDL_GetWindowRelativeMouseMode(window) && EM_ASM_INT({ return document.pointerLockElement ? 1 : 0; });
```

`EM_JS` déclare une fonction C entière dont le corps est du JavaScript. [`examples/emcc/crc.c`](examples/emcc/crc.c) :

```c
EM_JS(void, report, (int percent), { Module.onProgress?.(percent); });
```

C’est l’assembleur en ligne du navigateur : le texte est collé dans le code de liaison, le compilateur ne le vérifie pas, et `$0`, `$1` ou les noms des paramètres transportent les arguments.

Un appel vers JavaScript s’exécute sur le même fil, à l’intérieur de l’appel C. S’il change la page, rien n’est réaffiché avant que le C soit revenu à la boucle d’événements. Une barre de progression pilotée depuis une longue boucle C sur le fil principal ne bouge jamais ; exécutez le module dans un worker et envoyez des messages.

## Le système de fichiers

Les `open`, `read` et `fopen` de la libc travaillent sur un système de fichiers que le code de liaison implémente en JavaScript. Il est en mémoire, il est presque vide au départ, et il disparaît avec la page. Les implémentations se choisissent par montage :

| Implémentation | Où sont les octets | Survit à un rechargement | Nécessite |
|---|---|---|---|
| **MEMFS** | en mémoire ; celle par défaut pour `/` | non | rien |
| **IDBFS** | en mémoire, copiés depuis et vers IndexedDB à la demande | oui, après `syncfs` | `-lidbfs.js` |
| **NODERAWFS** | le vrai disque, à travers Node | oui | `-sNODERAWFS`, Node seulement |

`IDBFS` n’est pas un disque. C’est MEMFS plus une commande qui le synchronise avec une base de données : `FS.syncfs(true, done)` charge les fichiers stockés en mémoire, `FS.syncfs(false, done)` stocke ce qui est en mémoire. Les deux sont asynchrones. Oubliez la seconde et les données sont perdues au rechargement ; appelez `main` avant que la première soit terminée et le programme ne trouve aucun fichier. La page règle le second problème avec une **dépendance d’exécution** (*run dependency*), un compteur qui retient `main` ([web/page.js](../web/page.js), dans `preRun`) :

```js
    FS.mkdirTree(keepAt); FS.mount(IDBFS, {}, keepAt);
    Module.addRunDependency('keep');
    FS.syncfs(true, err => {
      ...
      Module.removeRunDependency('keep');
    });
```

Vu du C, rien de spécial : la carte mémoire est écrite par des appels de fichiers ordinaires dans `/cards/`, et `keepCard()` dans page.js compare les dates de modification toutes les deux secondes, ainsi que lorsque l’onglet est caché, et appelle `keep()` quand l’une a changé. `keep()` n’utilise pas `syncfs(false)` : cela supprime aussi de la base ce que cet onglet n’a pas, et un autre onglet a pu l’y mettre ([chapitre 9](09-inside-the-page.fr.md)).

Pour livrer des fichiers avec le programme, `--preload-file` les place dans un fichier `.data` séparé et `--embed-file dir@/path` les place dans le module. v32emu ne fait ni l’un ni l’autre ; la page transporte elle-même le BIOS et le remet sous forme d’octets.

> [!IMPORTANT]
> Le `--embed-dir` de la compilation de l’IDE est une autre chose au nom semblable. C’est le chemin de recherche de clang pour la directive C23 `#embed`, qui colle les octets d’un fichier dans un tableau à la compilation. Elle n’ajoute rien au système de fichiers. v32lua transporte son runtime de cette façon ([tools/luaruntime.py](../tools/luaruntime.py) écrit les lignes `#embed`).

## Ce qui manque : les processus et le blocage

```c
pid_t p = fork();
printf("fork: %d, %s\n", (int)p, p < 0 ? strerror(errno) : "");
```

```text
fork: -1, Function not implemented
```

Cela se compile et se lie, et échoue à l’exécution. Il en va de même pour `exec` et les tubes entre programmes. Un pilote de compilateur qui exécute d’autres programmes doit être adapté. L’IDE compile v32csharp et V32BASIC, qui démarrent v32cc quand ils ont fini, avec `-Dfork=ide_fork -Dexecvp=ide_execvp -Dwaitpid=ide_waitpid`, et [ide/handover.c](../ide/handover.c) écrit la ligne de commande dans un fichier pour que JavaScript l’exécute ensuite. Aucune source des outils n’est modifiée.

La saisie bloquante est l’autre absence. Le fil de la page ne peut pas attendre ([chapitre 5](05-the-browser-as-a-platform.fr.md#pourquoi-rien-ne-doit-bloquer)) ; un `scanf` dans une page interroge donc avec la boîte de dialogue modale du navigateur (`window.prompt`), qui n’est en rien une interface. Sous Node, l’entrée standard depuis un tube fonctionne. Un programme interactif doit être retourné comme un gant : JavaScript appelle une fonction C avec chaque ligne. C’est à cela que sert `debug_line()` dans host/main.c pour le débogueur.

## La boucle principale est un callback

Un programme C avec `while (running) { ... }` ne rendrait jamais la main au navigateur. La réponse d’Emscripten est de lui remettre le corps de la boucle :

```c
static void frame(void)
{
    if (++frames == 3) { puts("three frames, stopping"); emscripten_cancel_main_loop(); }
}
int main(void)
{
    emscripten_set_main_loop(frame, 60, 0);
    puts("main returns");
    return 0;
}
```

```text
main returns
three frames, stopping
```

Avec 0 comme deuxième argument, les appels suivent `requestAnimationFrame`, et c’est ce que veut un jeu. `main` retourne, et le programme reste en vie. L’état qui était dans les variables locales de `main` doit devenir statique ou être passé à la fonction (`emscripten_set_main_loop_arg`).

SDL3 offre la même forme de façon portable, et v32emu l’utilise ; il n’y a donc aucun `emscripten_set_main_loop` dans les sources. Avec `#define SDL_MAIN_USE_CALLBACKS 1`, vous écrivez quatre fonctions :

| Fonction | Appelée | v32emu y fait |
|---|---|---|
| `SDL_AppInit` | une fois | les options, la fenêtre, la texture, le son |
| `SDL_AppEvent` | pour chaque événement | les touches, la souris, les manettes, les fichiers déposés |
| `SDL_AppIterate` | une fois par rafraîchissement de l’écran | exécuter les trames dues, dessiner |
| `SDL_AppQuit` | à la fin | fermer la trace, éteindre |

Sur l’ordinateur de bureau, SDL fournit le `main` avec la boucle ; dans un navigateur, elle enregistre pour vous la boucle principale d’Emscripten.

## Les options qu’emploie v32emu

`-sNAME=VALUE` est un **réglage** (*setting*) du code de liaison JavaScript et de l’édition de liens ; `-sNAME` seul veut dire 1. Les réglages appartiennent à la commande d’édition de liens (quelques-uns, comme les options de génération de code, à la compilation aussi). Les listes sont `WEBC`, `WEBL`, `PAGEL` et `TOOLF` dans le [Makefile](../Makefile). `WEBL` est commune à la page et au programme sans affichage, `PAGEL` ajoute celles de la page, `TOOLF` est pour les outils de l’IDE.

### La mémoire

| Option | Ce qu’elle fait | Sans elle |
|---|---|---|
| `-sINITIAL_MEMORY=64MB` | mémoire linéaire au démarrage (32 Mo pour les outils de l’IDE) | 16 Mo ; l’agrandissement doit alors se faire pendant le chargement d’une grosse ROM |
| `-sALLOW_MEMORY_GROWTH` | `malloc` peut agrandir la mémoire | la mémoire est fixe, et en manquer interrompt le programme |
| `-sMAXIMUM_MEMORY=4GB` | le plafond de l’agrandissement ; 4 Go est tout un espace de 32 bits | le plafond est de 2 Go |
| `-sSTACK_SIZE=1MB` | la pile C (4 Mo pour les outils) | **64 Ko**, et le débordement n’est pas détecté |

L’effet d’une mémoire fixe, avec un programme qui alloue 8, 16, 32 Mo et ainsi de suite :

```text
8 MB ok
16 MB ok
Aborted(OOM)
```

Avec l’agrandissement, il atteint 256 Mo. Avec l’agrandissement et `-sMAXIMUM_MEMORY=128MB`, `malloc` renvoie `NULL` à 128 Mo et le programme peut le dire.

La pile mérite un avertissement. Elle vit dans la mémoire linéaire, il n’y a pas de pages de garde, et une valeur par défaut de 64 Ko est minuscule selon les habitudes de Linux (8 Mo). Une récursion qui en utilise 80 Ko a été compilée de trois façons :

```text
-O2                              before: hello
                                 RuntimeError: table index is out of bounds
-O1 -sSTACK_OVERFLOW_CHECK=2     Aborted(stack overflow (Attempt to set SP to 0x00010b60,
                                 with stack limits [0x00010b90 - 0x00020b90]). ...)
-O2 -sSTACK_SIZE=1MB             before: hello
                                 after: hello
```

La première exécution a écrasé des données statiques situées sous la pile, dont quelque chose dont `printf` avait besoin, et est morte loin de la cause.

### La forme de la sortie

| Option | Ce qu’elle fait | Sans elle |
|---|---|---|
| `-sSINGLE_FILE` | le `.wasm` va à l’intérieur du `.js`, en base64 | deux fichiers, qui doivent voyager ensemble et être obtenus par fetch (donc pas depuis le disque) |
| `-sMODULARIZE` | le `.js` définit une fonction fabrique qui renvoie la promesse d’une instance neuve | le script exécute une instance, au chargement, dans l’objet global `Module` |
| `-sEXPORT_NAME=V32CC` | le nom de la fabrique | `Module` ; six outils dans une page entreraient en collision |

```js
const make = require("./m.js");
const a = await make(), b = await make({ print: t => console.log("b says:", t) });
a.callMain(["x"]); b.callMain(["x", "y"]);
```

```text
hello from C, 1 argument(s), a pointer is 4 bytes
b says: hello from C, 2 argument(s), a pointer is 4 bytes
```

L’objet passé à la fabrique devient le module : c’est ainsi que sont donnés `print`, `preRun`, `canvas` et `instantiateWasm`. La page de l’émulateur n’utilise pas `MODULARIZE` ; il y a un seul émulateur, configuré par `window.Module` avant que son code s’exécute.

### La vie du programme

| Option | Ce qu’elle fait | Sans elle |
|---|---|---|
| `-sINVOKE_RUN=0` | `main` n’est pas appelée au chargement ; vous appelez `callMain(args)` | `main` s’exécute une fois, sans arguments, avant que vous puissiez mettre des fichiers en place |
| `-sEXIT_RUNTIME` | le retour de `main` met fin au runtime C : les gestionnaires `atexit` s’exécutent et stdio est vidé | le programme est gardé en vie pour des callbacks ultérieurs, et la sortie tamponnée peut rester dans le tampon |

```c
atexit(bye); printf("no newline here"); return 3;
```

```text
sans :    (rien d’affiché, statut de sortie 3)
avec :    no newline hereatexit ran   (statut de sortie 3)
```

Le programme sans affichage et les outils sont des commandes et l’utilisent. La page non : sa `main` retourne (à l’intérieur de SDL) et les callbacks continuent. page.js définit aussi `noExitRuntime: true`.

### Ce que le JavaScript peut atteindre

| Option | Sert à | Sans elle |
|---|---|---|
| `-sEXPORTED_FUNCTIONS=_main,_malloc,_free` | la page alloue et libère dans le tas du C. Nommer cette liste remplace la valeur par défaut, `_main` doit donc y être | `_malloc` n’est pas là pour être appelée |
| `-sEXPORTED_RUNTIME_METHODS=FS,IDBFS,ccall,HEAPU8,addRunDependency,removeRunDependency` | ce que page.js et ide.js prennent dans `Module` | chacun vaut `undefined`, ou avec les assertions interrompt avec le message « was not exported » |
| (outils) `...=FS,callMain` | déposer les sources, exécuter, relire les résultats | le worker ne peut pas piloter le compilateur |

### Où cela s’exécute, et les fichiers

| Option | Ce qu’elle fait | Sans elle |
|---|---|---|
| `-sENVIRONMENT=web` (page), `node` (sans affichage), `worker,node` (outils) | seul le code de chargement pour ces hôtes est gardé | tous sont détectés à l’exécution, et la sortie est plus grosse. La mauvaise valeur échoue au chargement : une version `web` sous Node s’interrompt en essayant d’obtenir son `.wasm` |
| `-sNODERAWFS` | les appels de fichiers du C vont directement au vrai système de fichiers | `fopen("game.v32")` cherche dans MEMFS et échoue avec `No such file or directory` |
| `-sFORCE_FILESYSTEM` | toute la prise en charge du système de fichiers est incluse, que le code C l’utilise ou non | seulement ce que le programme semble utiliser, alors que page.js appelle `FS` de l’extérieur |
| `-lidbfs.js` | lie l’implémentation IDBFS | avec `IDBFS` dans les méthodes exportées, l’édition de liens échoue : `undefined exported symbol: "IDBFS"` |

La version sans affichage a aussi `--pre-js web/node.js`, qui colle un fichier devant le code de liaison. Celui-ci copie les variables d’environnement `V32...` dans l’environnement du programme C ; sinon `getenv` en voit un synthétique (`HOME=/home/web_user`).

Le module de son de l’IDE ajoute `-sFILESYSTEM=0` pour laisser complètement de côté le système de fichiers.

### La génération de code

| Option | Ce qu’elle fait | Sans elle |
|---|---|---|
| `-msimd128` | utiliser les instructions vectorielles 128 bits de WebAssembly, pour que clang puisse vectoriser les boucles sur les pixels | du code scalaire |
| `-mno-nontrapping-fptoint` | la conversion de flottant en entier donne `0x80000000` hors limites, comme sur x86 | elle sature : voir la section suivante |

Les deux sont données à la compilation (aussi à la bibliothèque de v32sim, par `CORE_CFLAGS`) et à l’édition de liens, où Binaryen doit être d’accord. Sur une boucle qui additionne deux tableaux de flottants, le fichier objet a deux instructions `f32x4` avec `-msimd128` et aucune sans. Tous les navigateurs actuels ont SIMD ; un très ancien refuserait le module entier.

## La virgule flottante et le déterminisme

Le but de v32emu est qu’une cartouche calcule les mêmes bits en natif et dans un navigateur. WebAssembly aide : l’arithmétique `f32` et `f64` est IEEE avec arrondi au plus proche, il n’y a ni l’excès de précision du x87 ni de multiplication-addition fusionnée. Trois choses diffèrent bel et bien d’un hôte à l’autre.

**La conversion hors limites.** Le C la laisse indéfinie, et les hôtes ne sont pas d’accord :

```c
volatile float big = 3e10f, nan = NAN;
printf("(int)3e10f = 0x%08x  (int)NAN = 0x%08x\n", (unsigned)(int)big, (unsigned)(int)nan);
```

```text
emcc -O2                             (int)3e10f = 0x7fffffff  (int)NAN = 0x00000000
emcc -O2 -mno-nontrapping-fptoint    (int)3e10f = 0x80000000  (int)NAN = 0x80000000
cc -O2, x86-64                       (int)3e10f = 0x80000000  (int)NAN = 0x80000000
```

**La bibliothèque mathématique.** Le `sinf` de musl, de la glibc et de la bibliothèque d’Apple peuvent différer au dernier bit. Le cœur de la console n’appelle pas celui de l’hôte : il transporte ses propres `sinf`, `cosf`, `logf`, `powf`, `acosf` et `atan2f` (`core/math/` dans v32sim). `--host-math` et `data-host-math` désactivent cela.

**Le compilateur.** `-ffp-contract=off` interdit de fusionner `a * b + c`, ce qui compte sur ARM, et `-fwrapv`, `-funsigned-char` et `-fno-strict-aliasing` fixent des comportements que le C laisserait au compilateur. Elles sont dans `CFLAGS_`, utilisée pour les deux versions.

Les vérifications sont au [chapitre 4](04-headless-and-tests.fr.md) : le programme sans affichage écrit dans des fichiers la mémoire et l’écran de la console, et la version native et la version Node doivent donner les mêmes.

## Le débogage

| Option (à la compilation et à l’édition de liens) | Donne |
|---|---|
| `-sASSERTIONS` | des vérifications dans le code de liaison, avec des messages lisibles ; activées par défaut à `-O0` |
| `-sSTACK_OVERFLOW_CHECK=2` | la vérification de pile montrée plus haut |
| `-sSAFE_HEAP` | vérifie pour chaque lecture et écriture le pointeur nul et l’alignement |
| `-g` | DWARF et les noms de fonctions dans le module |
| `-gsource-map` | `x.wasm.map`, pour que le navigateur montre les sources C et les lignes |
| `-fsanitize=address` | AddressSanitizer |
| `-fsanitize=undefined` | UndefinedBehaviorSanitizer |

Un arrêt (*trap*) sans `-g` désigne les fonctions par leur numéro ; avec, par leur nom :

```text
RuntimeError: divide by zero
    at wasm://wasm/2e4752c6:wasm-function[2]:0x19d

RuntimeError: divide by zero
    at tr2.wasm.divide (wasm://wasm/tr2.wasm-0004e0b2:wasm-function[2]:0x199)
    at tr2.wasm.__original_main (wasm://wasm/tr2.wasm-0004e0b2:wasm-function[3]:0x1c2)
```

Les assainisseurs fonctionnent et se lisent comme les natifs (essayés sous Node) :

```text
==42==ERROR: AddressSanitizer: heap-buffer-overflow on address 0x138007c0 ...
WRITE of size 4 at 0x138007c0 thread T0
...
ub.c:3:61: runtime error: signed integer overflow: 2147483647 + 1 cannot be represented in type 'int'
ub.c:3:103: runtime error: load of null pointer of type 'int'
```

Rappelez-vous qu’une version ordinaire lit l’adresse 0 sans se plaindre : UBSan ou `SAFE_HEAP` trouvent donc des pointeurs nuls sur lesquels seule la version native planterait. AddressSanitizer a besoin de beaucoup plus de mémoire (ajoutez `-sALLOW_MEMORY_GROWTH`). En pratique : cherchez le bogue dans la version native avec `gdb` ou `valgrind` s’il s’y produit aussi, ce qui est généralement le cas.

Dans le panneau **Sources** du navigateur, un module compilé avec `-gsource-map` montre les fichiers C, et les points d’arrêt fonctionnent sur leurs lignes. Les cartes de sources désignent les fichiers par leur chemin, le serveur doit donc pouvoir les distribuer. Cela n’a pas été essayé pour ce chapitre ; Chrome a aussi une extension qui lit DWARF.

## Un exemple complet : une bibliothèque et sa page

[`examples/emcc/`](examples/emcc/) contient une petite bibliothèque C : un CRC-32 sur un fichier que choisit l’utilisateur, avec des rapports de progression vers JavaScript et un compte de fichiers conservé dans IndexedDB.

| Fichier | Est |
|---|---|
| [`crc.c`](examples/emcc/crc.c) | la bibliothèque : `EM_JS`, deux fonctions exportées, `stdio` ordinaire sur un fichier |
| [`page.html`](examples/emcc/page.html), [`page.js`](examples/emcc/page.js) | un sélecteur de fichiers ; crée le module, monte IDBFS, y copie les octets |
| [`test.js`](examples/emcc/test.js) | le même module sous Node, sans page |
| [`Makefile`](examples/emcc/Makefile) | les options |

```makefile
FLAGS  = -O2 -sMODULARIZE -sEXPORT_NAME=createCrc -sENVIRONMENT=web,node -sALLOW_MEMORY_GROWTH \
         -lidbfs.js -sFORCE_FILESYSTEM \
         -sEXPORTED_FUNCTIONS=_main,_malloc,_free \
         -sEXPORTED_RUNTIME_METHODS=FS,IDBFS,ccall,HEAPU8,addRunDependency,removeRunDependency
```

Le cœur de la page :

```js
const bytes = new Uint8Array(await file.arrayBuffer());
const p = crc._malloc(bytes.length);            // de la place dans la mémoire du module
if (!p) { say('out of memory'); continue; }
crc.HEAPU8.set(bytes, p);                       // y copier le fichier
seen = [];
say(crc.ccall('describe', 'string', ['string', 'number', 'number'], [file.name, p, bytes.length]));
say('  progress reports: ' + seen.join(' '));
crc._free(p);
```

```text
$ make
$ printf 123456789 > nine
$ node test.js nine
nine: 9 bytes, CRC-32 cbf43926 (file number 1)
$ python3 -m http.server 8000 --bind 127.0.0.1
```

Sur `http://127.0.0.1:8000/page.html`, choisir `nine` et `hello.c` affiche :

```text
crc: ready
nine: 9 bytes, CRC-32 cbf43926 (file number 1)
  progress reports: 0 11 22 33 44 55 66 77 88
hello.c: 162 bytes, CRC-32 97c1dc70 (file number 2)
  progress reports: 0 10 20 31 41 52 62 73 83 94
```

Après un rechargement, le fichier suivant est le numéro 3 : le compte est revenu d’IndexedDB. Sous Node il vaut 1 à chaque fois, puisque rien n’y est monté et que `/keep` est de la simple mémoire.

## À vous d’essayer

1. Compilez `hello.c` pour Node avec `-O2`, puis de nouveau avec `-O2 -sSINGLE_FILE -o one.js`. La seconde compilation ne produit pas de `.wasm` ; `node one.js` affiche la même ligne.
2. Retirez `ccall` de `EXPORTED_RUNTIME_METHODS` dans le Makefile de l’exemple, ajoutez `-sASSERTIONS`, `make`, `node test.js nine` : le programme s’interrompt avec le message « was not exported ».
3. Retirez `-lidbfs.js` et faites `make` : l’édition de liens échoue en nommant `IDBFS`.
4. Dans `page.js`, supprimez la dernière ligne `syncfs(false, ...)`. Le compte monte toujours tant que la page est ouverte, et repart de 1 après un rechargement.
5. Compilez l’extrait sur les flottants de [La virgule flottante](#la-virgule-flottante-et-le-déterminisme) avec votre compilateur natif et avec `emcc`, avec et sans `-mno-nontrapping-fptoint`. Vous devriez voir le tableau ci-dessus (sur un hôte ARM, la ligne native diffère).

Précédent : [Le navigateur comme plateforme](05-the-browser-as-a-platform.fr.md) · Haut : [Sommaire](README.fr.md) · Suivant : [Compiler v32emu pour le web](07-building-for-the-web.fr.md)
