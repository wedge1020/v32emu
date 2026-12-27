[English](15-the-debugger.md) | [Español](15-the-debugger.es.md) | **Français**

# 15. Le débogueur

Le débogueur de v32emu est celui de v32sim : les mêmes commandes et les mêmes réponses, dans la fenêtre de bureau, dans une page web et dans l’IDE.
Ce chapitre montre comment un programme en ligne de commande qui attend à une invite a été amené à fonctionner à l’intérieur de programmes qui ne doivent jamais attendre,
ce que contiennent les fichiers de débogage et comment une ligne de C devient une adresse, une session à la main, les trois façades, et ce qu’il faut
employer quand le débogueur ne suffit pas, y compris sur l’émulateur lui-même.

v32sim en tant qu’outil a sa propre série dans [v32ref](https://github.com/wedge1020/v32ref/blob/main/v32sim/README.fr.md) ; ses commandes
ne sont pas enseignées de nouveau ici.

## Sommaire

- [D’une invite bloquante à des trames](#dune-invite-bloquante-à-des-trames)
  - [Le problème](#le-problème)
  - [L’interface](#linterface)
  - [La sortie, exit et deux processeurs](#la-sortie-exit-et-deux-processeurs)
- [Les fichiers de débogage](#les-fichiers-de-débogage)
  - [Qui écrit quoi](#qui-écrit-quoi)
  - [D’une ligne à une adresse](#dune-ligne-à-une-adresse)
  - [Les variables et les symboles](#les-variables-et-les-symboles)
  - [Où les fichiers sont cherchés](#où-les-fichiers-sont-cherchés)
- [Une session à la main](#une-session-à-la-main)
- [Dans la fenêtre](#dans-la-fenêtre)
- [Dans une page web](#dans-une-page-web)
- [Dans l’IDE](#dans-lide)
- [Ce que le débogueur ne sait pas faire](#ce-que-le-débogueur-ne-sait-pas-faire)
- [V32TRACE à ses côtés](#v32trace-à-ses-côtés)
- [Déboguer l’émulateur lui-même](#déboguer-lémulateur-lui-même)
- [Essayez](#essayez)

## D’une invite bloquante à des trames

### Le problème

Dans v32sim, la boucle principale exécute des instructions et, quand un point d’arrêt est atteint, elle lit une ligne au terminal et **bloque**
jusqu’à ce que vous l’ayez tapée. Un émulateur avec une fenêtre ne peut pas faire cela : il doit continuer à repeindre et à répondre aux événements. Une page web
le peut encore moins. Le JavaScript, et le code C compilé dedans, s’exécute sur l’unique thread de la page, sous une *boucle d’événements* (event loop) : le
navigateur appelle votre fonction, votre fonction rend la main, le navigateur repeint et remet l’événement suivant. Une fonction qui attend
une touche ne rend jamais la main, la touche n’est donc jamais remise. C’est le modèle d’une boucle `select()` dans laquelle aucun gestionnaire n’a le droit de bloquer.

Le flot de contrôle doit donc être retourné. L’hôte appelle le débogueur une fois par trame, et lui donne une ligne de commande quand
il en a une.

```mermaid
flowchart TB
    subgraph host [hôte : main.c, headless.c ou la page]
        frame[à chaque trame] --> run["v32dbg_run_frame()"]
        run -->|V32DBG_FRAME| show[montrer l’image et la sortie]
        run -->|V32DBG_STOPPED| wait[retour à la boucle d’événements]
        line[une ligne a été tapée] --> cmd["v32dbg_command(line)"]
    end
    cmd -->|step, continue| frame
    cmd -->|print, list| wait
```

### L’interface

Le projet v32sim construit son débogueur sous la forme d’une bibliothèque, `libv32debug.a` (`make core`), et
[`v32debug.h`](https://github.com/wedge1020/v32sim/blob/main/inc/v32debug.h) en est toute l’interface :

```c
int         v32dbg_enter     (void);              // 0, or 1: the console is off. Labels come from the files beside the ROM's name
void        v32dbg_leave     (void);
int         v32dbg_active    (void);
void        v32dbg_restarted (void);              // after v32_power_on(): goes on if it was active, breakpoints included
int         v32dbg_stopped   (void);
int         v32dbg_run_frame (void);              // to the end of the frame, or to a stop within it
void        v32dbg_command   (const char *line);  // while stopped. An empty line repeats the last step
void        v32dbg_stop      (void);              // stop at the next instruction
const char *v32dbg_where    (void);              // while stopped: "main.c:12 in main", or "" if no source is known
const char *v32dbg_output    (size_t *length);    // text since the last call, for the user
```

`v32dbg_run_frame()` renvoie `V32DBG_FRAME` (une trame s’est terminée), `V32DBG_STOPPED` (une commande est attendue), `V32DBG_HALTED` (le
programme a exécuté `HLT` ; vous pouvez encore regarder) ou `V32DBG_LEFT` (le débogueur est désactivé). Le programme peut s’arrêter au milieu d’une trame :
l’appel qui suit `continue` la termine.

À l’intérieur, [`src/simlib.c`](https://github.com/wedge1020/v32sim/blob/main/src/simlib.c) remplace le `main.c` de v32sim : il appelle le
`sim_before()` du simulateur pour chaque instruction et, là où le simulateur afficherait une invite et lirait, il positionne un drapeau
(`wanting`) et rend la main. `v32dbg_command()` passe la ligne à `prompt_line()`, la fonction même qu’utilise le programme en terminal ;
l’analyseur et toutes les commandes sont donc partagés. Une commande qui laisse le processeur continuer efface le drapeau ; une commande qui ne fait que montrer quelque chose
le laisse positionné.

### La sortie, exit et deux processeurs

Le reste de v32sim a été écrit pour être un programme, et deux habitudes devaient être interceptées sans modifier chaque fichier.

- **Il affiche.** Chaque fichier source de la bibliothèque est compilé avec `-include inc/simout.h`, qui redéfinit `stdout`, `stderr`
  et `printf` vers des flux choisis par l’hôte. La bibliothèque les dirige vers un `tmpfile()`, et `v32dbg_output()` le relit
  et revient au début.
- **Il quitte.** `exit()` est redéfini aussi. À l’intérieur d’une commande, il revient par `longjmp` à `v32dbg_command()` ou `v32dbg_run_frame()`, de sorte
  qu’une erreur ne peut pas faire tomber l’émulateur.

Le processeur de l’émulateur lui-même (`core/cpu.c`) n’a pas de place pour les tests de points d’arrêt ; la vitesse y compte. Le débogueur a le processeur du
simulateur (`src/decode.c`), qui vérifie avant chaque instruction. `take()` copie les registres, le compteur de programme et le nombre de cycles depuis
le processeur du cœur quand vous entrez, et `give()` les recopie en sens inverse après chaque exécution et chaque commande, pour que le panneau de débogage et
tout ce qui interroge le cœur voient la vérité. La mémoire, le GPU et le processeur sonore sont partagés. Vous pouvez entrer et sortir
entre deux instructions quelconques ; tant qu’il est actif, le programme calcule les mêmes résultats, plus lentement.

## Les fichiers de débogage

### Qui écrit quoi

| Fichier | Écrit par | Contient |
|---|---|---|
| `NAME.asm.debug` | `v32cc -g`, `v32lua -g`, le `compile -g` d’origine | ligne d’assembleur vers ligne de source |
| `NAME.vbin.debug` | `v32as -g`, le `assemble -g program` d’origine | adresse vers ligne |
| `NAME.asm.sym` | `v32cc -g` | les fonctions et les variables globales du programme C |
| `NAME.vbin.sym` | `v32as -g` | la même chose avec les adresses finales, et les données en ROM |
| `NAME.vbin.vars` | `v32as -g`, à partir des commentaires que `v32cc -g` et `v32lua -g` mettent dans l’assembleur | les variables locales |

`v32c++`, `v32csharp` et `V32BASIC` produisent du C qui passe par `v32cc` ; l’IDE passe `-g` à chacun d’eux.

### D’une ligne à une adresse

Le programme de ce chapitre est `main.c` :

```c
#include "video.h"
#include "input.h"
#include "time.h"

int   bounces = 0;
float speed = 1.5;

void move( int* x, int* dx )
{
    int next = *x + *dx;
    if( next < 0 || next > 624 )
    {
        *dx = -*dx;
        bounces++;
        next = *x + *dx;
    }
    *x = next;
}

void main( void )
{
    int x = 610, y = 180;
    int dx = 4;
    while( true )
    {
        move( &x, &dx );
        clear_screen( color_black );
        print_at( x, y, "o" );
        end_frame();
    }
}
```

Compilez-le avec les fichiers de débogage (`game.xml` est une définition de ROM ordinaire nommant `obj/game.vbin`, avec `<textures />` et
`<sounds />` vides) :

```sh
mkdir -p obj
../v32cc/bin/v32cc -g main.c -o obj/game.asm
../v32as/bin/v32as -g obj/game.asm -o obj/game.vbin
packrom game.xml -o game.v32
ls obj
```

```text
game.asm  game.asm.debug  game.asm.sym  game.vbin  game.vbin.debug  game.vbin.sym  game.vbin.vars
```

`game.asm.debug` dit quelle ligne de l’assembleur commence chaque ligne de C (fichier assembleur, ligne d’assembleur, fichier source, ligne de source,
et la fonction à sa première ligne) :

```text
game.asm,182,main.c,8,move
game.asm,189,main.c,10
game.asm,196,main.c,11
```

L’assembleur porte lui-même les mêmes faits sous forme de commentaires :

```text
__function_move:
;@src main.c:8
  push BP
  mov BP, SP
  isub SP, 1
;@var x loc=BP+2 type=ptr
;@var dx loc=BP+3 type=ptr
;@var next loc=BP-1 type=int
;@src main.c:10
  mov R0, [BP+2]
```

`v32as -g` lit ces commentaires ; son `game.vbin.debug` nomme donc directement le source C, avec des adresses :

```text
0x20000089,main.c,8,move
0x2000008D,main.c,10,move
0x20000096,main.c,11,move
```

Ainsi, avec v32cc et v32as, `break main.c:11` est une seule recherche dans ce fichier : l’adresse `0x20000096`.

Les `compile` et `assemble` d’origine n’écrivent pas de tels commentaires. Leurs deux fichiers doivent être joints : `main.c,11` à une ligne d’assembleur
dans `.asm.debug`, puis cette ligne d’assembleur à une adresse dans `.vbin.debug`. Dans le même programme compilé avec eux :

```text
game.asm.debug:    obj/game.asm,226,main.c,11
game.asm:          226  __if_720_start:
                   227    mov R0, [BP-1]
game.vbin.debug:   0x200000E2,obj/game.asm,227,__if_720_start
```

L’entrée du compilateur pour la ligne 11 désigne une étiquette, l’assembleur enregistre l’adresse à la ligne de l’instruction qui est dessous,
et les deux ne se rejoignent pas. Le débogueur dit alors :

```text
v32sim> break main.c:11
[break] line 11 has no code; using line 13
[break] 0x200000EF (main.c:13 in move)
```

C’est une réponse honnête à ce que disent les fichiers. Les outils d’origine n’écrivent pas non plus d’information sur les variables, `locals` n’est donc pas
disponible avec eux. Utilisez `-g program` avec l’assembleur d’origine : les autres modes de `-g` enregistrent des décalages en octets, et non des adresses.

### Les variables et les symboles

`game.vbin.vars` donne, pour chaque variable locale, l’intervalle d’adresses où elle est visible et l’endroit où elle se trouve :

```text
var,0x2000008D,0x200000C2,x,BP+2,ptr,-,0,move
var,0x2000008D,0x200000C2,dx,BP+3,ptr,-,0,move
var,0x2000008D,0x200000C2,next,BP-1,int,-,0,move
```

L’intervalle de `next` commence à `0x2000008D`, après le prologue de la fonction à `0x20000089` : à la toute première instruction de
`move`, elle n’existe pas encore. `game.asm.sym` et `game.vbin.sym` énumèrent les fonctions et les globales (`kind,name,address,words,file,line`) :

```text
F,move,0x20000089,57,main.c,8
V,bounces,0x00000001,0,,
```

v32lua et `v32as` écrivent les mêmes fichiers pour un programme Lua, sans le `.asm.sym` ; ses variables sont de type `lua`.

### Où les fichiers sont cherchés

Pour `dir/game.v32`, le débogueur essaie `dir`, `dir/obj`, `dir/../obj`, `obj` et le répertoire courant, pour `game.vbin.debug`
et les autres. Les fichiers source sont cherchés d’après les noms que donnent les fichiers de débogage, aussi relativement à l’endroit où ceux-ci ont été trouvés. Dans un
navigateur, il y a un seul dossier plat dans la mémoire de la page ; les fichiers sont donc connus par leur nom sans répertoire : deux sources de
même nom ne peuvent pas s’y trouver toutes les deux.

## Une session à la main

Le programme sans affichage ([chapitre 4](04-headless-and-tests.fr.md)) prend les commandes du débogueur dans un fichier : `--debug=FILE`, et
`--debug-from=N` pour commencer après N trames. Il utilise la même bibliothèque que la fenêtre. Avec ce `session.dbg` :

```text
set mode = src
break main.c:11
continue
backtrace
list
locals
next
finish
unbreak 0
watch bounces > 0
continue
quit
```

exécutez-le sur le BIOS de v32sim lui-même :

```sh
../v32emu/build/native/v32emu-headless -B ../v32sim/bios/StubBios.v32 --debug=session.dbg --max-frames=300 game.v32
```

La sortie, en omettant l’essentiel des deux lignes d’instruction qui suivent chaque réponse :

```text
v32sim> break main.c:11
[break] 0x20000096 (main.c:11 in move)
v32sim> continue
[breakpoint] triggered on 0x20000096 (main.c:11 in move)
[20000096] 4E 1D 00 00 MOV   R0,              [R14-1]
[20000097] FF FF FF FF
v32sim> backtrace
#0  move (main.c:11)
#1  main (main.c:26)  [0x200000DB]
#2  ?? [0x20000009]
#3  ?? [0x10000008]
v32sim> list
      7
      8    void move( int* x, int* dx )
      9    {
     10        int next = *x + *dx;
=>   11        if( next < 0 || next > 624 )
     12        {
...
v32sim> locals
bounces = 0    (int, @0x00000001)
x = 0x003FFFED    (ptr, BP+2)
dx = 0x003FFFEB    (ptr, BP+3)
next = 614    (int, BP-1)
v32sim> next
[next] main.c:17 in move:     *x = next;
v32sim> finish
[finish] running until move (main.c:17) returns
[finish] main.c:27 in main:         clear_screen( color_black );
v32sim> unbreak 0
v32sim> watch bounces > 0
Watchpoint set: [bounces] > 0x00000000
v32sim> continue
[wpoint] triggered: [bounces] > 0x00000000 (current: 0x00000001 vs 0x00000000)
```

À noter :

- **`set mode = src`** fait avancer `step` et `next` par ligne de source. Sans lui, ils avancent par instruction, y compris avec la touche F10.
- Les `#2` et `#3` de la pile d’appels sont le code de démarrage et le BIOS, pour lesquels il n’y a pas de source.
- Le point de surveillance (watchpoint) compare la valeur après chaque instruction et se déclenche quand la condition devient vraie.
- `x` est un pointeur. Il n’y a pas d’expressions C (`print *x` répond `[ERROR] unexpected character '*'`) ; prenez la valeur et demandez
  cette adresse : `x 0x003FFFED` montre `0x003FFFED: 0x00000262`, soit 610. `print/d next` affiche en décimal.

`break` seul énumère les points d’arrêt, `unbreak 0` en retire un, `help` énumère toutes les commandes.

## Dans la fenêtre

Dans le programme de bureau, **F9** arrête le jeu et ouvre la console sous l’image ; F9 de nouveau vaut `continue`. F10, Maj+F10
et Ctrl+F10 sont `next`, `step` et `finish`. Enfoncée quand le débogueur est désactivé, n’importe laquelle l’ouvre, à l’arrêt.

Le côté hôte est petit. `debug_key()` dans [`host/main.c`](../host/main.c) transforme les touches en commandes. Dans `emulate()`, la trame
est exécutée par le débogueur quand il est actif :

```c
if (v32dbg_active()) {
    int how = v32dbg_run_frame();
    debug_changed();
    if (how == V32DBG_STOPPED) { due = 0; break; }
}
```

`debug_changed()` déplace le texte dans la console, redimensionne la fenêtre quand la console apparaît ou disparaît, relâche les boutons et
les touches que tenait le jeu, et donne le clavier au bon côté. [`host/console.c`](../host/console.c) est la console : un anneau
de 1000 lignes dessinées avec la police 8 x 8 intégrée à SDL, une ligne de saisie avec 64 lignes d’historique (haut et bas), PgUp et PgDn pour
faire défiler, Échap pour effacer (Ctrl+Échap ouvre le [menu](03-using-the-desktop-program.fr.md#le-menu)). Avec le panneau de débogage ouvert, ses touches gardent leur sens : `P` arrête, `N` exécute une trame, `I` une
instruction.

Tant que le programme est arrêté, ce que vous tapez va au débogueur ; pendant qu’il s’exécute, au programme, même s’il lit le clavier
(v32kbd). `quit` ferme le débogueur et le programme continue. F2 redémarre la cartouche et conserve les points d’arrêt.
`--features=-debugger` le retire.

## Dans une page web

Le bouton **Débogueur** ou F9 ouvre un panneau sous l’image, avec des boutons Continuer, Pas, Suivant, Finir et Fermer, et une
ligne de saisie. Le panneau est en HTML ; le code de console du bureau n’est pas utilisé. La page appelle des fonctions C que `main.c` exporte :

| fonction C | Pour |
|---|---|
| `v32web_command(c)` | une touche ou un bouton : `b` (F9), `x`, `z`, `g` |
| `v32web_debug_line(text)` | une commande tapée |
| `v32web_debug_text()` | ce que le débogueur a dit depuis la dernière demande |
| `v32web_debug_state()` | 0 désactivé, 1 en exécution, 2 arrêté |
| `v32web_debug_where()` | `main.c:14 in move` |

*Exportée* signifie que JavaScript peut l’appeler ([chapitre 6](06-emscripten.fr.md)). `web/page.js` appelle `debugChanged()` après
chaque commande et toutes les 50 ms, pour qu’un point d’arrêt atteint de lui-même apparaisse.

Les fichiers de débogage doivent être dans le système de fichiers de la page. Deux façons :

1. La page les nomme, et ils sont récupérés sur le serveur à côté d’elle :

   ```html
   <div data-v32emu data-cart="game.v32"
        data-debug="game.vbin.debug,game.asm.debug,game.vbin.vars,game.vbin.sym,game.asm.sym,main.c"></div>
   <script src="embed.js"></script>
   ```

   `python3 tools/v32page.py --debug` les rassemble de lui-même dans les attributs de la page. Quiconque peut lire la page peut alors
   lire les sources.

2. Le visiteur les ouvre ou les dépose **en même temps que la cartouche**. Faites-le avant le premier F9 : les fichiers sont lus quand on
   entre pour la première fois dans le débogueur pour une cartouche (et de nouveau après un redémarrage).

La page du listing ci-dessus, après `set mode = src`, `break main.c:14` et `continue`, rapporte :

```text
v32sim> continue
[breakpoint] triggered on 0x200000AA (main.c:14 in move)
[200000AA] 4E 00 80 00 MOV   R0,              [0x00000001]
```

Une page plus fournie peut piloter le débogueur par `window.v32emu.debug` : `state()`, `where()`, `open()`, `stop()`,
`say(line)`, `key(c)`, `ask(line)` (une commande dont la réponse est renvoyée et non affichée), et le callback `changed`.

## Dans l’IDE

L’IDE utilise exactement cet objet. Un clic à gauche d’un numéro de ligne pose un point d’arrêt ; **Exécuter** remet alors à l’émulateur la
cartouche avec tous les fichiers de débogage de la compilation et les sources du projet (`run()` dans [`ide/ide.js`](../ide/ide.js)).

```mermaid
sequenceDiagram
    participant E as éditeur
    participant I as ide.js
    participant D as v32emu.debug
    E->>I: points d’arrêt (fichier : lignes)
    I->>D: load(rom, fichiers de débogage et sources)
    I->>D: open(), attendre l’état 2
    I->>D: ask("set mode = src"), ask("unbreak 0")...
    I->>D: ask("break main.c:12")
    I->>D: ask("continue")
    D->>I: changed(2) à un arrêt
    I->>E: go(file, line), la marquer
```

- **Synchronisation.** `syncNow()` rend la liste du débogueur égale à celle de l’éditeur : elle retire tous les points d’arrêt et les pose de nouveau. Le
  débogueur ne prend des commandes qu’à l’arrêt, un programme en cours est donc arrêté un instant quand vous cliquez dans la marge.
- **Lignes ajustées.** Un point d’arrêt sur une ligne sans code est déplacé, et le journal de compilation le dit. Sur un `{` dans la fonction ci-dessus :

  ```text
  the breakpoint at main.c:12 stops at line 13, the next one with code
  ```

- **La ligne courante.** `debugState()` découpe `where()` en fichier et ligne, ouvre le fichier et marque la ligne. Un `next` se termine
  à l’arrêt, comme il a commencé ; aucun changement d’état ne l’annonce donc, et l’IDE interroge aussi `where()` toutes les 100 ms.
- Sans point d’arrêt posé, Exécuter n’entre pas dans le débogueur et le programme tourne à pleine vitesse.

Le panneau du débogueur sous l’image est celui de la page elle-même ; `print`, `watch`, `backtrace` et les autres s’y tapent donc.

## Ce que le débogueur ne sait pas faire

- Pas d’expressions : ni `*p`, ni `a[i+1]`, ni `s.x + 1`. Seulement des noms, des registres et des adresses ; `help` montre les formes de `print`,
  `x` et `watch`.
- Pas de points d’arrêt conditionnels. Un point de surveillance est une condition sur une seule valeur.
- Pas de source pour le code sans fichiers de débogage : le BIOS (à moins que vous ne donniez celui de v32sim), les bibliothèques, les variables locales des outils d’origine.
- Le code réarrangé par un optimiseur correspond moins exactement aux lignes. Cela vaut pour les compilations en ligne de commande avec v32opt et pour l’IDE
  avec **Optimiser avec v32opt** dans les Options ([chapitre 10](10-the-ide.fr.md#options)) : les points d’arrêt, l’exécution pas à pas et les variables fonctionnent dans la mesure où
  les lignes existent encore.
- C’est le débogueur de v32sim sans la ligne de commande de v32sim : les options d’exécution telles que `--frame-stats` ou `--input` ne sont pas là, et
  dans la fenêtre le débogueur ne peut pas prendre le clavier d’un terminal pour v32kbd.
- Dans un navigateur, les commandes qui écrivent des fichiers (`screenshot`, `save`) écrivent dans la mémoire de la page, et la page n’offre aucun moyen de
  les récupérer.
- Le son s’arrête tant que le programme est arrêté.

Pour les exécutions qui ont besoin des options du simulateur, utilisez v32sim lui-même sur la même cartouche et les mêmes fichiers de débogage.

## V32TRACE à ses côtés

Un débogueur montre un instant. Pour les cartouches traduites (SYStoV32), v32emu peut aussi enregistrer une exécution entière avec l’enregistreur
**V32TRACE** de v32sim : F7 démarre et arrête, F8 place un marqueur, `--v32trace[=PREFIX]` enregistre dès le début. Il lui faut les fichiers
`NAME.v32trace.meta` et `NAME.labels.txt` du traducteur à côté de la cartouche, et il écrit `.trace.txt`, `.traps.txt` et `.blocks.txt` dans un
dossier `traces/` de vos fichiers (`~/.local/v32emu/traces/`) (dans un navigateur, sous forme de téléchargements). La commande `mark` du débogueur place aussi un marqueur.
[`host/trace.c`](../host/trace.c) n’est que le nommage des fichiers ; l’enregistreur est celui de v32sim, branché sur la console.

## Déboguer l’émulateur lui-même

Quand la faute est dans v32emu et non dans le jeu, utilisez un débogueur pour C. Le programme sans affichage est la cible la plus facile : pas de fenêtre,
des exécutions reproductibles. Les objets ne sont pas reconstruits quand seules les options changent ; partez donc d’un arbre propre :

```sh
rm -rf build/native
make V32SIM=../v32sim OPT='-O0 -g' headless
gdb --args build/native/v32emu-headless -B ../v32sim/bios/StubBios.v32 --debug=session.dbg --max-frames=300 game.v32
```

`OPT` atteint aussi les bibliothèques de v32sim ; vous pouvez donc avancer pas à pas de l’hôte jusque dans la console et le débogueur :

```text
(gdb) break prompt_line
(gdb) run
(gdb) bt
#0  prompt_line (input=0x... "set mode = src", word=...) at src/input.c:213
#1  0x... in v32dbg_command (line=0x... "set mode = src") at src/simlib.c:321
#2  0x... in debug_frame () at host/headless.c:86
#3  0x... in main (...) at host/headless.c:188
```

Pour les erreurs de mémoire, compilez avec les sanitizers. Ils doivent aussi figurer sur la ligne d’édition de liens, mettez-les donc dans `CC` :

```sh
rm -rf build/native
make V32SIM=../v32sim CC='cc -fsanitize=address,undefined' OPT='-O1 -g' headless
ASAN_OPTIONS=detect_leaks=0 build/native/v32emu-headless ...
```

Sans `detect_leaks=0`, le rapport de fuites énumère les allocations que v32sim garde jusqu’à sa sortie.

Dans un navigateur, les outils de développement (F12) montrent la console, où apparaissent les messages de la page et du module, et un débogueur pour
le JavaScript (`web/page.js` à l’intérieur d’`embed.js`, `ide.js`). `window.v32emu` et `window.v32ide` peuvent être appelés depuis cette console.
Avancer pas à pas dans le C à l’intérieur du module WebAssembly demande une compilation avec DWARF (`make web OPT='-O1 -g'`, à partir d’un
`build/web` propre) et l’extension C/C++ DevTools de Chrome ; cela n’a pas été essayé. Une faute qui se produit aussi dans la compilation native est bien
plus facile à y trouver.

Les commandes gdb et des sanitizers ont été exécutées sous Linux. Le débogueur de la fenêtre de bureau n’a pas été piloté pour ce chapitre ; le programme
sans affichage et les pages dans Chromium l’ont été.

## Essayez

1. Compilez le programme ci-dessus et exécutez `session.dbg`. Vous obtenez la sortie montrée ; remplacez `break main.c:11` par `break move` et voyez
   l’arrêt se déplacer à la ligne 8, le début de la fonction, où `locals` n’énumère pas encore `next`.
2. Exécutez `v32emu game.v32`, appuyez sur F9 et tapez `step` quelques fois avant et après `set mode = src`. Avant, une instruction à la
   fois ; après, une ligne.
3. Dans l’IDE, collez le programme dans `main.c`, cliquez à gauche de la ligne 12 (le `{`) et appuyez sur Exécuter. L’arrêt est à la ligne 13, et le
   journal dit pourquoi.
4. Créez une page avec `data-debug` comme ci-dessus, servez le dossier (`python3 -m http.server`), ouvrez-la, appuyez sur F9 et tapez
   `break main.c:14`, `continue`, puis `locals`. Le programme s’arrête au prochain rebond avec `next` inférieur à 0 ou supérieur à 624.
5. Compilez le programme avec les outils d’origine et comparez `break main.c:11`.

Précédent : [Les éditeurs de sons et les décodeurs](14-sound.fr.md) · [Sommaire](README.fr.md) · Suivant : [Ajouter un langage](16-adding-a-language.fr.md)
