[English](04-headless-and-tests.md) | [Español](04-headless-and-tests.es.md) | **Français**

# 4. Le programme sans affichage et les tests

`v32emu-headless` exécute une cartouche sans fenêtre, aussi vite que l’ordinateur le peut, avec des entrées scriptées, et consigne ce qui
s’est passé. Ce chapitre couvre ses options et ses formats de fichiers, construit autour de lui un petit correcteur automatique, puis passe en revue
les scripts de test du projet lui-même.

Les sorties montrées proviennent de Linux x86-64. Les commandes supposent la disposition du [chapitre 2](02-building.fr.md), avec `v32emu`, `v32sim`,
`v32cc` et `v32as` côte à côte.

## Sommaire

- [Une première exécution](#une-première-exécution)
- [Les options](#les-options)
  - [Statuts de sortie](#statuts-de-sortie)
- [Entrées scriptées](#entrées-scriptées)
  - [Les manettes](#les-manettes)
  - [Clavier et souris](#clavier-et-souris)
- [Ce qu’on peut tirer d’une exécution](#ce-quon-peut-tirer-dune-exécution)
  - [Captures d’écran](#captures-décran)
  - [Le son](#le-son)
  - [La mémoire et les chiffres des trames](#la-mémoire-et-les-chiffres-des-trames)
  - [Le débogueur depuis un fichier](#le-débogueur-depuis-un-fichier)
  - [Comparer des états](#comparer-des-états)
- [Un correcteur automatique](#un-correcteur-automatique)
  - [Le devoir](#le-devoir)
  - [Fabriquer une cartouche sans packrom](#fabriquer-une-cartouche-sans-packrom)
  - [Le script](#le-script)
  - [En intégration continue](#en-intégration-continue)
- [Les scripts de test](#les-scripts-de-test)
  - [Oracles et références](#oracles-et-références)
  - [make test](#make-test)
  - [Les tests de la console](#les-tests-de-la-console)
  - [Les tests de l’IDE et des pages](#les-tests-de-lide-et-des-pages)
- [À vous d’essayer](#à-vous-dessayer)

## Une première exécution

```sh
build/native/v32emu-headless -B ../v32sim/bios/StubBios.v32 --max-frames=600 --time game.v32
```

```text
time: frames=61 seconds=0.009 load=0.001
```

La ligne de `--time`, sur la sortie d’erreur, donne les trames émulées, les secondes qu’elles ont prises et les secondes passées à la mise sous tension.
Cette cartouche s’est terminée par `HLT` après 61 trames, environ une seconde de temps console.

Le programme n’a pas de BIOS par défaut : `-B` est obligatoire, et `V32BIOS` n’est pas lue. Sans `--max-frames`, il s’exécute jusqu’à ce que la
cartouche exécute `HLT`, ce que la plupart des jeux ne font jamais.

## Les options

| option | signification |
|---|---|
| `-B FILE` | le BIOS (obligatoire) |
| `-M FILE` | carte mémoire ; doit exister ; **est modifiée** à mesure que le programme sauvegarde |
| `--max-frames=N` | s’arrêter après `N` trames comptées depuis la mise sous tension |
| `--input=SCRIPT`, `--input2=SCRIPT` | manettes 1 et 2 par script |
| `--input-port=N` | donner `--input` au port `N` (0 à 3) au lieu du premier |
| `--v32io=FILE` | clavier et souris par script |
| `--screenshot-at=FRAMES`, `--screenshot-file=PATTERN` | images PNG de trames de cartouche choisies |
| `--audio=FILE.wav` | tout le son |
| `--dump=FILE` | toute la RAM à la fin |
| `--frame-stats=FILE.csv` | les chiffres de charge, une ligne par trame |
| `--time` | la ligne de chronométrage ci-dessus |
| `--exit-status` | faire dire au statut de sortie comment l’exécution s’est terminée |
| `--fixed-clock[=YEAR,DAY,SECONDS]` | l’horloge part de là (`2026,0,0` par défaut) au lieu de maintenant |
| `--seed=N` | graine initiale du générateur aléatoire |
| `--fixed-rng[=N]` | graine `N` quelle que soit la graine que fixe le programme |
| `--host-math` | résultats flottants comme les donne cet ordinateur |
| `--turbo` | jusqu’à 500000 cycles par trame, le double de la console |
| `--version` | afficher la version et terminer |
| `--paint` | terminer l’image de chaque trame, comme le ferait une fenêtre |
| `--debug=COMMANDS`, `--debug-from=N` | exécuter le débogueur de v32sim avec les commandes d’un fichier, dès la mise sous tension ou après `N` trames |
| `--v32kbd[=PORT]`, `--v32mouse[=PORT]`, `--v32dev-host=N=SPEC` | les périphériques, comme dans le programme à fenêtre |
| `--frame-us=N` | dormir `N` microsecondes après chaque trame, pour laisser à un programme à l’autre bout d’une ligne série le temps de répondre |
| `--v32trace=PREFIX`, `--v32trace-meta=`, `--v32trace-labels=`, `--v32trace-norestart`, `--v32trace-continue` | l’enregistreur |
| `--reload=N` | exécuter d’abord `N` trames, puis rallumer et faire la vraie exécution : montre l’état qui survit à un redémarrage alors qu’il ne devrait pas |
| `--late-cart=N`, `--late-cart=@FRAME` | la cartouche « arrive » après que le BIOS l’a demandée `N` fois, ou à cette trame : teste ce que fait une page web pendant le chargement d’une cartouche |

Les noms et les significations de la plupart des options sont ceux de v32sim, et le code derrière les entrées scriptées, les captures d’écran, le son et l’enregistreur
est aussi celui de v32sim.

### Statuts de sortie

| statut | quand |
|---|---|
| 0 | l’exécution est terminée (sans `--exit-status`, quelle que soit la façon) |
| 1 | une mauvaise option ou un mauvais script, un BIOS ou une cartouche non valide, une carte mémoire impossible à ouvrir |
| 11 | un fichier qui ne peut pas être lu |
| avec `--exit-status` : 0 | le programme a exécuté `HLT` |
| avec `--exit-status` : 2 | il s’exécutait encore à la limite de trames |
| avec `--exit-status` : 3 | une erreur matérielle s’est produite : une division par zéro, une mauvaise adresse, etc. |

> [!NOTE]
> Sur une erreur matérielle, la console ne s’arrête pas : le CPU continue dans le gestionnaire d’erreurs du BIOS, et StubBios comme StandardBios terminent ce gestionnaire
> par `HLT`. v32emu-headless remarque le saut à la fin de la trame, le statut est donc 3 et non 0. Un `HLT` seul dit qu’un programme s’est terminé, pas qu’il a fait son travail : un correcteur doit aussi vérifier
> que le programme *a atteint son but*. Le correcteur ci-dessous le fait.

## Entrées scriptées

### Les manettes

Un script est une liste d’appuis, séparés par des virgules :

```text
A@5,A@10,A@20-25,UP+B@50-60
```

`BUTTON@FRAME` maintient un bouton pendant une trame, `BUTTON@FIRST-LAST` jusqu’à la dernière trame incluse, `+` en presse plusieurs. Les
noms sont `LEFT RIGHT UP DOWN START A B X Y L R` (`SELECT` désigne X). Les trames sont des **trames de cartouche** : la trame 0 est la première
que la cartouche exécute, le même script fonctionne donc avec StubBios et avec StandardBios et son logo.

`--input=@FILE` lit le script dans la ligne `V32_INPUT=` du fichier, ou dans sa première ligne. Sans `--input`, la
variable d’environnement `V32_INPUT` est utilisée si elle est définie (et `V32_INPUT2` pour la seconde manette), avec une note sur la sortie d’erreur. Un correcteur
doit annuler les deux.

### Clavier et souris

`--v32io=FILE` est un fichier texte, une action par ligne, et demande `--v32kbd` ou `--v32mouse` :

```text
frame 30
kbd type Hello\n
kbd key ctrl+c
mouse move 10 -4
mouse click left
mouse wait 5
frame 200
kbd key f1 down
```

`frame N` fait attendre cette trame aux lignes qui suivent. Les numéros de trame comptent ici toutes les trames exécutées, BIOS compris, contrairement aux
scripts de manette. Les lignes commençant par `#` sont ignorées. Une ligne impossible à exécuter termine le programme avec le statut 1.

## Ce qu’on peut tirer d’une exécution

### Captures d’écran

```sh
build/native/v32emu-headless -B ../v32sim/bios/StubBios.v32 --input='A@5,A@10,A@20-25' \
    --screenshot-at=30 --screenshot-file=shot-%d.png game.v32
```

```text
[screenshot] frame 30: wrote shot-30.png
```

`FRAMES` est une liste de trames de cartouche : `30`, `10-20`, `0-600/60` (une sur 60), combinées avec des virgules. Dans le motif, `%d`
ou `%05d` est le numéro de trame. L’exécution se poursuit au moins jusqu’à ce que la dernière image ait été prise, même au-delà de `--max-frames`.
Si la cartouche n’a jamais atteint cette trame, un avertissement le dit et il n’y a pas de fichier.

Comme l’image de la console est calculée de la même façon partout, comparer avec une image enregistrée peut se faire avec `cmp` :
pas de tolérance, pas de bibliothèque d’images. Cela vaut pour des fichiers écrits par le même code.

### Le son

`--audio=out.wav` écrit ce que la console a joué : de la stéréo 16 bits à 44100 Hz, 735 paires d’échantillons pour chaque trame de l’exécution. Deux
exécutions avec les mêmes entrées donnent des fichiers identiques.

### La mémoire et les chiffres des trames

`--dump=ram.bin` écrit les 4194304 mots de la RAM à la fin de l’exécution, en petit-boutiste, 16 Mio. Le mot à l’adresse `A` commence à
l’octet `4 * A` :

```sh
od -A d -t x4 -j $((0x200000 * 4)) -N 8 ram.bin
```

```text
8388608 00000003 0000600d
8388616
```

`--frame-stats=f.csv` :

```text
frame,cycles,cpu_pct,gpu_pixels,gpu_pct,end,draws
1,4587,1.83,115200,5.56,w,0
2,982,0.39,117400,5.66,w,11
3,666,0.27,117400,5.66,w,11
```

`end` vaut `w` si le programme a atteint `WAIT` et `b` si la trame a épuisé ses cycles. Une trame qui se termine par `HLT` n’a pas
de ligne. Ce sont les chiffres bruts derrière la page 4 du panneau ([chapitre 3](03-using-the-desktop-program.fr.md#4-charge)).

### Le débogueur depuis un fichier

```sh
printf 'break 0x20000000\ncontinue\nprint IP\nstep\nquit\n' > cmds.txt
build/native/v32emu-headless -B ../v32sim/bios/StubBios.v32 --debug=cmds.txt game.v32
```

```text
[10000004] 62 00 02 05 OUT   GPU_SelectedTexture, 0xFFFFFFFF 
[10000005] FF FF FF FF 
v32sim> break 0x20000000
...
v32sim> continue
[breakpoint] triggered on 0x20000000
[20000000] 0E 00 00 00 CALL  0x20000205       
[20000001] 20 00 02 05 
v32sim> print IP
IP: 0x20000000
...
```

Chaque fois que le programme s’arrête, la ligne suivante du fichier est lue, répétée après `v32sim>` et exécutée. À la fin du fichier,
`quit` est supposé, ce qui ferme le débogueur ; le programme continue alors de s’exécuter. Avec les fichiers de débogage à côté de la cartouche, `break
main.c:12`, `locals` et le reste fonctionnent ([chapitre 15](15-the-debugger.fr.md)). C’est ainsi qu’on vérifie quelque chose sur une variable
plutôt que sur une adresse.

### Comparer des états

Il n’y a pas d’outil spécial pour cela : une exécution est un ensemble de fichiers, et les exécutions sont répétables. Utilisez `--fixed-clock` et `--seed=1`,
puis `cmp` sur les images de la RAM, les captures d’écran, les fichiers WAV et la carte, ou `diff` sur le CSV. Quand deux images de la RAM diffèrent, `cmp -l a b |
head` donne des positions en octets ; divisez par 4 pour l'adresse du mot. `tests/compare.sh` et `tests/tool.py` font cela pour la suite
de tests et signalent le premier mot, pixel, échantillon et trame qui diffèrent.

## Un correcteur automatique

### Le devoir

Le programme doit compter combien de fois le bouton A est *pressé* (et non pendant combien de trames il est maintenu) au cours de 60 trames, afficher le
compte, et le laisser à l’adresse RAM `0x200000`, suivi de la valeur `0x600D` pour signaler qu’il est arrivé au bout. Une solution
correcte :

```c
#include "video.h"
#include "input.h"
#include "string.h"
#include "time.h"

#define RESULT 0x200000            // là où le correcteur regarde

void main()
{
    int* result = (int*)RESULT;
    int[10] line;
    int presses = 0;
    int frame;

    select_gamepad(0);
    for (frame = 0; frame < 60; frame++)
    {
        if (gamepad_button_a() == 1)        // 1 : pressé à cette trame même
            presses++;
        clear_screen(color_black);
        itoa(presses, line, 10);
        print_at(10, 10, "A presses:");
        print_at(130, 10, line);
        end_frame();
    }
    result[0] = presses;
    result[1] = 0x600D;                     // « arrivé au bout »
}
```

La conception du devoir fait l’essentiel du travail de correction : la réponse va à une **adresse connue** (le milieu de la RAM, loin
des variables globales en bas et de la pile en haut), le programme **se termine**, et un **marqueur** est écrit en dernier.

### Fabriquer une cartouche sans packrom

`v32cc` écrit de l’assembleur et `v32as` un `.vbin` ; une cartouche `.v32` est ce binaire précédé d’un en-tête. La voie d’origine est `packrom`
avec une définition XML. Pour les programmes sans textures ni sons propres, l’utilitaire de test de v32sim le fait :

```sh
v32cc game.c -o game.asm
v32as game.asm -o game.vbin
python3 -I ../v32sim/tests/mkcart.py game.vbin game.v32
```

Pour les projets avec des images ou des sons, utilisez `packrom`.

### Le script

```sh
#!/bin/sh
# grade.sh SUBMISSION.c : le compiler, l'exécuter avec des appuis scriptés, lire deux mots de la RAM.
src=$1
H=${HEADLESS:-../v32emu/build/native/v32emu-headless}
BIOS=${BIOS:-../v32sim/bios/StubBios.v32}
MKCART=${MKCART:-../v32sim/tests/mkcart.py}
W=$(mktemp -d) || exit 2
trap 'rm -rf "$W"' EXIT
unset V32DEV_SERVER V32_INPUT V32_INPUT2

fail() { echo "FAIL $src: $*"; exit 1; }

v32cc "$src" -o "$W/game.asm" 2>"$W/build.log" &&
v32as "$W/game.asm" -o "$W/game.vbin" 2>>"$W/build.log" &&
python3 -I "$MKCART" "$W/game.vbin" "$W/game.v32" ||
    { head -5 "$W/build.log"; fail "does not build"; }

timeout 20 "$H" -B "$BIOS" --fixed-clock --seed=1 --max-frames=600 \
    --input='A@5,A@10,A@20-25' --dump="$W/ram.bin" --exit-status \
    "$W/game.v32" >"$W/run.log" 2>&1
case $? in
    0)   ;;
    2)   fail "still running after 600 frames" ;;
    124) fail "killed after 20 seconds" ;;
    *)   cat "$W/run.log"; fail "the emulator could not run it" ;;
esac

# l'image de la RAM fait 4194304 mots petit-boutistes ; le mot 0x200000 est à l'octet 8388608
set -- $(od -A n -t d4 -j 8388608 -N 8 "$W/ram.bin")
[ "$2" = 24589 ] || fail "did not reach the end (crashed?)"
[ "$1" = 3 ] || fail "counted $1 presses, expected 3"
echo "PASS $src"
```

Le script d’entrées presse deux fois A pendant une trame puis le maintient six trames : trois appuis. Cinq rendus, un correct
et quatre avec des fautes typiques (tester `> 0`, ce qui compte les trames où le bouton est maintenu ; une division par zéro ; une boucle qui ne finit jamais ; une erreur
de syntaxe), donnent :

```text
PASS good.c
FAIL held.c: counted 8 presses, expected 3
FAIL crash.c: did not reach the end (crashed?)
FAIL forever.c: still running after 600 frames
broken.c:1:15: error: 'oops' undeclared
broken.c:1:20: fatal error: expected ';'
v32cc: error: compilation terminated
FAIL broken.c: does not build
```

Le script sort avec 0 en cas de réussite et 1 sinon. Notes sur sa sûreté :

- Le programme rendu s’exécute à l’intérieur de la console émulée et n’a aucun moyen d’atteindre vos fichiers **sauf si vous branchez un périphérique v32dev**.
  Ne passez pas `--v32dev-host` dans un correcteur, et annulez `V32DEV_SERVER`.
- Le *compilateur* s’exécute sur votre machine avec l’entrée d’un étudiant, comme tout compilateur. Corrigez dans un compte qui n’a rien à perdre.
- `--max-frames` borne le temps de la console et `timeout` borne le temps réel ; gardez les deux.
- Donnez à chaque exécution son propre répertoire et, si le devoir sauvegarde des données, une carte vierge neuve ([chapitre
  3](03-using-the-desktop-program.fr.md#cartes-mémoire)) passée avec `-M`.

### En intégration continue

Une tâche d’intégration continue a besoin de `v32emu-headless` (compilé avec `make headless`, sans SDL ni affichage), d’un BIOS, de `v32cc` et de `v32as`. Son étape est la
boucle sur vos tests, qui échoue si l’un d’eux échoue :

```sh
status=0
for f in submissions/*.c; do ./grade.sh "$f" || status=1; done
exit $status
```

Pour tester les graphismes d’un jeu, faites des captures à des trames choisies, regardez-les une fois de vos yeux, versionnez-les, et comparez-les avec `cmp`
à partir de là. Les fichiers de configuration de services d’intégration continue particuliers ne sont pas montrés, car aucun n’a été exécuté.

## Les scripts de test

### Oracles et références

Un **oracle** est un programme dont la réponse est tenue pour juste, de sorte qu’un test n’a pas besoin de valeurs attendues écrites à la main :
on exécute les deux, on compare. La suite a deux oracles. L’un est la logique de console Vircon32 d’origine (*ConsoleLogic*) compilée en outils en ligne
de commande par le `tools/oracle/build.sh` de v32sim ; l’autre est v32sim lui-même. Une **référence** (*baseline*) est l’enregistrement d’une exécution d’un vrai jeu
sur v32sim : captures d’écran, son, RAM, carte mémoire et chiffres des trames.

```sh
# l'oracle, une fois (demande un compilateur C++ et une copie de vircon32/ComputerSoftware)
cd ../v32sim && make && make oracle COMPUTERSOFTWARE=../ComputerSoftware
# une référence, à partir de vos propres cartouches
cd ../v32emu
CARTS="$PWD/game.v32" BIOS=$PWD/StandardBios.v32 bash tests/baseline.sh ../v32sim/bin/v32sim ~/v32base
```

`baseline.sh` prend les entrées de `NAME.v32` dans `tests/input/NAME.txt` (aucune entrée si ce fichier n’existe pas) ; ses cartouches
par défaut sont deux jeux qui ne font pas partie du dépôt, définissez donc `CARTS`. `FRAMES` (2150 par défaut) et `SHOTS` changent la
durée de l’exécution et les trames photographiées.

### make test

`make test` seul lance `tests/smoke.sh`, qui n’a besoin de rien d’autre que v32sim : une cartouche qui est dans le dépôt tourne 400 trames, et ses images, son, RAM, carte mémoire et charge sont comparés à `tests/smoke/smoke.sums` ([chapitre 19](19-maintenance.fr.md#sans-rien-dautre)). Avec `ORACLE=`, il lance tout :

```sh
make test ORACLE=../v32sim/tools/oracle/bin BASELINE=$HOME/v32base V32IO=../v32io TC=$HOME/tc
```

| variable | ce qu’elle doit être | sans elle |
|---|---|---|
| `ORACLE` | le répertoire de l’oracle | seul le test court est lancé |
| `V32SIM` | l’arbre de v32sim, **compilé** (`bin/v32sim` présent) | |
| `V32SIM_BUILT` | une v32sim compilée pour les tests du CPU, du GPU et des traces ; par défaut `V32SIM` | |
| `BASELINE` | ce qu’a fait `baseline.sh` | les exécutions de comparaison et le test du débogueur sont sautés |
| `TC` | un répertoire avec `compile`, `assemble`, `packrom`, `include/` et `v32as` | le test du débogueur est sauté |
| `V32IO` | le projet v32io | les tests des périphériques sont sautés ; avec `V32IO` il vous faut aussi `TC` |
| `WEB=1` | | tester la version WebAssembly au lieu de la version native |

Si l’arbre donné comme `V32SIM_BUILT` n’a pas de `bin/v32sim`, les comparaisons signalent des différences avec tout d’un seul côté : lancez-y `make`.

Avec tout défini, version native, une partie de la sortie :

```text
28 of 28 cases agree; work files in .../tests/build/cpu
seed 1: ok (249 pictures)
...
ok      trap-restart
...
ok      step (64 lines)
ok      NAME through both CPUs (5 files)
v32dev:   real cartridge tests: 98 checks, 0 failures
v32kbd, v32mouse: 8 checks, 0 failures
...
  screenshots  ok
  audio        ok
  ram          ok
  card         ok
  frame-stats  ok
```

(`NAME` tient lieu de chaque cartouche de la référence.) L’ensemble a pris moins de deux minutes
sur deux cœurs. `make test WEB=1` avec les mêmes variables exécute `v32emu-headless.js` sous Node et a aussi réussi ; son test des périphériques
a 80 vérifications, car WebAssembly n’a ni entrée standard ni TCP pour les deux scénarios avec terminal.

### Les tests de la console

| script | ce qu’il fait |
|---|---|
| `tests/cpu.sh` | génère de petits programmes (codes d’opération sur des valeurs étranges, chaque erreur du CPU, code exécuté depuis la RAM et réécrit pendant son exécution) et compare la RAM qu’ils laissent sur l’exécuteur ConsoleLogic `v32orun`, sur v32sim et sur v32emu. Les résultats mis en cache sont dans `tests/build/cpu` ; `SEEDS` fixe les programmes aléatoires |
| `tests/gpu.sh` | `gpu.py` écrit une cartouche qui dessine des régions aléatoires tournées, mises à l’échelle, en miroir et mélangées ; l’image de chaque trame doit être égale à celle de v32sim |
| `tests/trace.sh` | compile de petites cartouches et compare les fichiers V32TRACE à ceux de v32sim, dates et chemins masqués ; on peut ajouter un répertoire de cartouches traduites |
| `tests/debug.sh` | donne les mêmes commandes de débogueur à v32sim et à v32emu et compare les réponses ; puis exécute des jeux qui passent du CPU du cœur à celui du débogueur et retour, et compare chaque sortie |
| `tests/v32io.sh` | compile les cartouches de test du projet v32io et les exécute face au disque et au terminal intégrés ; vérifie les événements du clavier et les vecteurs de la souris (`v32io.py`) |
| `tests/compare.sh` | répète les exécutions de la référence et compare ; lancé deux fois par `make test`, la seconde avec une cartouche qui arrive en retard |

`common.sh` (les arguments d’une exécution de référence) et `tool.py` (comparaison de PNG, de WAV et de RAM, cartes vierges) sont des utilitaires.

### Les tests de l’IDE et des pages

Ils ne font pas partie de `make test`. Les fichiers `.js` s’exécutent sous Node face à `build/ide` (donc après `make ide`,
[chapitre 10](10-the-ide.fr.md)) ; les fichiers `.py` pilotent un vrai navigateur avec la bibliothèque Playwright.

| script et arguments | vérifie |
|---|---|
| `ide.js TOOLS V32CC V32AS FOLDER PACKROM` | chaque projet d’un dossier, compilé par le compilateur de l’IDE et en natif : cartouches identiques |
| `ide_lua.js TOOLS V32LUA V32AS` | les tests et démos de v32lua : sortie identique |
| `ide_cs.js TOOLS V32CSHARP V32CC V32AS` | la même chose pour le C# |
| `ide_cxx.js TOOLS V32CXX V32BASIC V32CC V32AS` | la même chose pour le C++ et le BASIC |
| `ide_libs.js TOOLS V32CC HEADLESS BIOS` | le C à côté du C++, les objets (`.v32o`) et les bibliothèques (`.v32a`) des deux compilateurs, exécutés dans l’émulateur sans écran |
| `ide_asm_opt.js TOOLS V32REF HEADLESS BIOS` | les exemples en assembleur de v32ref avec et sans v32opt, exécutés |
| `ide_paths.js TOOLS` | quelle image ou quel son un fichier de compilation convertit en quel `.vtex` ou `.vsnd` |
| `library.js TOOLS V32REF` | chaque exemple de v32ref, compilé par le compilateur de l’IDE |
| `reader_page.py WEB V32REF` | les tutoriels dans l’IDE et les touches de vi, dans Chromium |
| `site_page.py FOLDER` | les pages du site web de v32ref, dans Chromium |
| `audio.js TOOLS SOUNDS V32LUA` | chaque type de fichier son (`sounds.sh SOUNDS` les fabrique ; demande ffmpeg), et les morceaux `.tone` comparés à `v32tone` |
| `page.py WEB ROMS V32IO DEBUGCART` | la page de l’émulateur dans Chromium : périphériques, disques, terminal, débogueur |
| `pixels_page.py`, `tone_page.py`, `wave_page.py` | les éditeurs de textures, de musique et de sons dans Chromium |
| `ide_page.py WEB` | l’IDE dans Chromium |
| `files_page.py WEB` | la liste des fichiers, les types que propose **+**, les fichiers MIDI |
| `bytes_page.py WEB` | ce que produit une compilation, et la visionneuse qui le montre mot par mot |
| `ide_firefox.py WEB FIREFOX GECKODRIVER` | l’IDE dans Firefox (demande Selenium) |
| `tiles_page.py WEB` | l’éditeur de cartes de tuiles, l’optimiseur et ce qu’une page peut décider, dans Chromium |
| `panes_page.py WEB` | les bords entre les volets, dans Chromium |
| `menu/menu.py V32EMU BIOS TC` | le programme à fenêtre : le menu, les sauvegardes d’état, les réglages, les dossiers et les cartes mémoire |

`TOOLS` est `build/ide` et `WEB` est `build/web`. Certains tests en Python cherchent les projets des outils dans le répertoire désigné
par `V32_TOOLS_SRC` ; sans elle, à côté du dossier de v32emu. Par exemple, après `make ide` :

```sh
node tests/ide_paths.js build/ide
```

```text
ok    Make.bat, paths with backslashes
ok    ... and its compiler is the stock one
ok    Make.sh, with variables
...
```

`menu.py` pilote la vraie fenêtre sur un serveur X à lui, qu’il démarre : il lui faut Xvfb, `import` d’ImageMagick et les paquets
Python python-xlib et Pillow, et le gestionnaire de fenêtres `openbox` pour le plein écran et les tailles de la fenêtre
(sans lui, ces tests sont omis). `TC` est un répertoire avec `compile`, `assemble`, `packrom` et `include/`, avec lequel il construit
sa cartouche de test (`tests/menu/save.c`, un programme qui compte ses exécutions sur la carte mémoire). Il appuie sur des touches,
clique, et lit l’écran et les fichiers. `make pads` construit `build/native/v32emu-pads`, le même programme avec `tests/menu/pads.c`, qui
connecte des contrôleurs qui n’existent pas (les joysticks virtuels de SDL) ; sans lui, ces tests sont omis :

```sh
make pads
python3 tests/menu/menu.py build/native/v32emu StandardBios.v32 $HOME/tc
```

```text
ok    Esc, Quit
ok    a card of its own is made in ~/.local/v32emu/cards
ok    what the program saved is there the next time
...
ok    can be told apart in the menu
all is well
```

Cela a pris environ quatre minutes. De ce second groupe, `ide_paths.js` et `menu.py` ont été lancés pour ce chapitre.

## À vous d’essayer

1. Compilez la cartouche du devoir et exécutez-la avec `--input='A@5,A@10,A@20-25' --dump=ram.bin`. La commande `od` ci-dessus
   montre `00000003 0000600d`.
2. Exécutez-la deux fois avec `--fixed-clock --seed=1 --audio=a.wav`, en renommant le premier fichier. `cmp` ne trouve aucune différence.
3. Ajoutez `--screenshot-at=0-60/20 --screenshot-file=f%02d.png`. Vous obtenez `f00.png`, `f20.png`, `f40.png` et un avertissement
   disant que 3 captures sur 4 ont été faites, car la dernière trame de cartouche est la 59.
4. Changez la condition en `> 0` et lancez `grade.sh` : le compte est 8.
5. Faites un programme avec `while (true) end_frame();` et exécutez-le avec `--exit-status --max-frames=300` ; `echo $?` affiche 2. Sans
   `--exit-status`, il affiche 0.

Précédent : [Utiliser le programme de bureau](03-using-the-desktop-program.fr.md) · Haut : [Sommaire](README.fr.md) · Suivant : [Le navigateur comme plateforme](05-the-browser-as-a-platform.fr.md)
