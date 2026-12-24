[English](17-machine-code.md) | [Español](17-machine-code.es.md) | **Français**

# 17. Le code machine en hexadécimal

v32as a un mode, `--hex`, qui prend un programme écrit sous la forme des mots de 32 bits que lit le CPU. Ce chapitre encode de tels mots à la main, puis donne trois façons de les utiliser avec v32emu, depuis l’absence de toute modification jusqu’à un IDE qui ouvre les fichiers `.hex` et s’y arrête sur des points d’arrêt. Il se termine par une série d’exercices pour une classe, avec leurs solutions et un script de notation.

Le jeu d’instructions lui-même est dans v32ref : [la référence du langage assembleur](https://github.com/wedge1020/v32ref/blob/main/asmref.md) contient la table des codes opération et chaque instruction. Le mode `--hex` est décrit dans le README de [v32as](https://github.com/wedge1020/v32as), à la section « Machine code in hexadecimal ». Les exemples de ce chapitre ont été exécutés avec v32as `20261220-dev`.

## Sommaire

- [Ce qu’accepte v32as --hex](#ce-quaccepte-v32as---hex)
- [Encoder à la main](#encoder-à-la-main)
  - [Une instruction, champ par champ](#une-instruction-champ-par-champ)
  - [Les adresses de saut](#les-adresses-de-saut)
  - [Se vérifier soi-même](#se-vérifier-soi-même)
- [Les messages d’erreur](#les-messages-derreur)
- [Méthode 1 : la ligne de commande et la page de l’émulateur](#méthode-1-la-ligne-de-commande-et-la-page-de-lémulateur)
- [Méthode 2 : les cours d’assembleur tels qu’ils sont](#méthode-2-les-cours-dassembleur-tels-quils-sont)
- [Méthode 3 : un IDE pour les fichiers .hex](#méthode-3-un-ide-pour-les-fichiers-hex)
  - [Le correctif, pièce par pièce](#le-correctif-pièce-par-pièce)
  - [Le fichier de débogage que v32as n’écrit pas](#le-fichier-de-débogage-que-v32as-nécrit-pas)
  - [Ce qui ne marche pas](#ce-qui-ne-marche-pas)
  - [Les textures](#les-textures)
- [En classe](#en-classe)
  - [Une page pour un devoir](#une-page-pour-un-devoir)
  - [Exercice 1 : un écran bleu](#exercice-1-un-écran-bleu)
  - [Exercice 2 : du noir au bleu](#exercice-2-du-noir-au-bleu)
  - [Exercice 3 : un pixel](#exercice-3-un-pixel)
  - [Exercice 4 : le pixel se déplace](#exercice-4-le-pixel-se-déplace)
  - [Exercice 5 : le pixel est piloté](#exercice-5-le-pixel-est-piloté)
  - [Noter automatiquement](#noter-automatiquement)
- [Un mode de coloration pour .hex](#un-mode-de-coloration-pour-hex)
- [Essayez](#essayez)

## Ce qu’accepte v32as --hex

```sh
v32as program.hex                  # écrit program.vbin ; un nom en .hex se passe de --hex
v32as --hex -T -c program.hex      # affiche à la place un listing des mots
```

| dans le fichier | signification |
|---|---|
| un mot | jusqu’à huit chiffres hexadécimaux, avec ou sans `0x` ; `_` peut séparer des chiffres |
| plusieurs sur une ligne | séparés par des blancs ou des virgules |
| `;` `#` `//` | un commentaire jusqu’à la fin de la ligne |
| `instruction:` `immediate:` `data:` | ce que sont les mots qui suivent ; une étiquette seule sur une ligne vaut jusqu’à l’étiquette suivante |
| `OFFSET: ADDRESS` | une vérification : le mot suivant doit être à cette adresse |
| les mots d’en-tête `V32- VBIN` en premier | le texte d’un `.vbin` existant (`od -An -v -tx4`) ; la taille est vérifiée |

Sans étiquette, un mot est une instruction, sauf si l’instruction qui le précède a son bit d’immédiat à 1 ; il est alors la valeur immédiate de cette instruction. Les mots de données doivent être étiquetés, sinon ils sont vérifiés comme des instructions.

`--hex` lit un seul fichier, et aucune des options qui demandent un source assembleur ne fonctionne avec lui, parmi lesquelles `-g`, `-I`, `-D`, `--rom-xml`, `--symbols` et `--pack` :

```text
v32as: --hex (machine code, no source to preprocess) cannot be combined with -g
```

## Encoder à la main

Une instruction est un mot, suivi d’un second quand l’instruction a une valeur immédiate.

| bits | 31-26 | 25 | 24-21 | 20-17 | 16-14 | 13-0 |
|---|---|---|---|---|---|---|
| champ | code opération | un immédiat suit | registre 1 | registre 2 | mode d’adressage (`MOV` seulement) | port d’E/S (`IN`, `OUT`) |

Les champs qu’une instruction n’utilise pas valent zéro.

### Une instruction, champ par champ

Prenons `mov R3, [R1+5]` : charger R3 depuis l’adresse contenue dans R1, plus 5.

| champ | valeur | pourquoi | apporte |
|---|---|---|---|
| code opération | `0x13` | `MOV` dans la table des codes opération | `0x13 << 26` = `0x4C000000` |
| immédiat | 1 | le décalage 5 suit | `1 << 25` = `0x02000000` |
| registre 1 | 3 | la destination, R3 | `3 << 21` = `0x00600000` |
| registre 2 | 1 | la source de l’adresse, R1 | `1 << 17` = `0x00020000` |
| mode | 4 | forme de `MOV` « registre, [registre+décalage] » | `4 << 14` = `0x00010000` |
| port | 0 | inutilisé | `0x00000000` |
| somme | | | `0x4E630000` |

Le texte du programme est donc les deux mots `4E630000 00000005`. La même arithmétique pour les autres formes qu’emploient les exercices ci-dessous :

| instruction | mots | remarque |
|---|---|---|
| `mov R0, 0xFF803000` | `4E000000 FF803000` | mode 0, registre et immédiat |
| `out GPU_ClearColor, R0` | `60000202` | code opération `0x18` ; le port est `0x202`, le registre va dans *registre 2* |
| `out GPU_Command, GPUCommand_ClearScreen` | `62000200 00000010` | forme à immédiat |
| `in R2, INP_GamepadRight` | `5C400403` | le registre est *registre 1* |
| `iadd R1, 1` | `9A200000 00000001` | |
| `iadd R1, R2` | `98240000` | le même code opération, bit d’immédiat à 0 |
| `wait` | `04000000` | |
| `jmp 0x20000003` | `0A000000 20000003` | |
| `hlt` | `00000000` | ainsi un saut dans une mémoire vide arrête la machine |

L’ordre des opérandes est une faute fréquente dans les encodages des étudiants : dans `out port, R0`, le registre est dans les bits 20-17, pas 24-21.

### Les adresses de saut

Le programme d’une cartouche commence à `0x20000000`, et les adresses comptent des mots, pas des octets. La cible d’un saut est `0x20000000` plus le nombre de mots qui précèdent l’instruction visée, immédiats compris. Insérez une instruction au-dessus et tous les sauts au-delà de ce point changent. C’est la leçon de l’assemblage à la main, et la raison pour laquelle les assembleurs ont des étiquettes. Une ligne `OFFSET:` avant la cible d’un saut fait vérifier le compte par v32as :

```text
OFFSET: 0x2000000A
62000200 00000010
```

### Se vérifier soi-même

`v32as -n` énumère les mots d’un source assembleur, et `v32as --hex -T` retraduit des mots en instructions. C’est avec la seconde commande qu’on vérifie un travail fait à la main :

```text
$ v32as --hex -T -c blue.hex
OFFSET:      0x20000000
instruction: 0x4E000000   ; mov R0, 0xFF803000
immediate:   0xFF803000
-----------------------
OFFSET:      0x20000002
instruction: 0x60000202   ; out GPU_ClearColor, R0
-----------------------
...
```

`blue.hex` est [examples/hex/blue.hex](examples/hex/blue.hex). `v32as -i` assemble une ligne tapée à la fois, ce qui en fait une calculatrice d’encodage.

## Les messages d’erreur

v32as refuse des mots qu’un assembleur n’aurait jamais pu écrire, et avertit à propos des mots suspects. Une erreur n’écrit rien ; seules les dix premières erreurs sont montrées.

| entrée | message |
|---|---|
| `4C000000 FF803000` (bit d’immédiat oublié) | `MOV with mode 0 needs an immediate word (the immediate bit is not set)`, puis trois messages à propos de `FF803000`, lu désormais comme une instruction |
| `4E000000` puis la fin | `the immediate word of 0x4E000000 is missing: its immediate bit is set and the input ends` |
| `06000000` | `WAIT takes no immediate word (the immediate bit is set)` |
| `FF80300G` | `'FF80300G' is not a hexadecimal word (up to eight digits, 0x allowed)` |
| `mov R0, 1` | le même, pour `mov` et `R0` |
| `OFFSET: 0x20000003` au mauvais endroit | `OFFSET 0x20000003 is not where these words are (0x20000000): words were added or removed above, or the base is not what -b, -c or -O said` |
| `62000FFF 00000001` | avertissement : `OUT names I/O port 0xFFF, which the console does not have` ; le fichier est écrit |

Chaque message commence par `FILE:LINE:`, de sorte que les éditeurs et l’IDE peuvent s’en servir. La première ligne du tableau montre pourquoi corriger d’abord la première erreur.

## Méthode 1 : la ligne de commande et la page de l’émulateur

Rien n’a besoin de changer dans v32emu. Une cartouche demande une définition de ROM, que `--hex` ne peut pas écrire ; gardez-en donc une à côté du programme :

```xml
<rom-definition version="1.0">
    <rom type="cartridge" title="my program" version="1.0" />
    <binary path="game.vbin" />
    <textures />
    <sounds />
</rom-definition>
```

```makefile
V32AS   ?= ../v32as/bin/v32as
PACKROM ?= packrom

game.v32: game.vbin game.xml
	$(PACKROM) game.xml -o $@

game.vbin: game.hex
	$(V32AS) $< -o $@
```

Pour le navigateur, une page à côté de la cartouche suffit (chapitre [8](08-deploying.fr.md) ; [docs/WEB.md](../docs/WEB.fr.md)) :

```sh
python3 ../v32emu/tools/v32page.py game.v32 --server /v32emu --features reload,restart,debugger
```

L’étudiant modifie, lance `make` et appuie sur **Recharger** dans la page, ce qui relit la cartouche. Une page ouverte depuis le disque peut ne pas avoir le droit de lire les fichiers voisins ; docs/WEB.md énumère les façons de contourner cela. Sur le bureau, `v32emu -B StubBios.v32 game.v32` fait la même chose.

Le débogueur fonctionne ici aussi, sur des adresses : `break 0x2000000A`, `print R1`, le désassemblage à chaque arrêt. Il n’y a pas de lignes source, parce qu’il n’y a pas de fichier de débogage.

## Méthode 2 : les cours d’assembleur tels qu’ils sont

Un cours qui utilise déjà l’assembleur peut demander des encodages sans aucun nouvel outil.

**Vérifier un encodage contre v32as.** L’étudiant assemble à la main un `ex.asm` donné en `answer.hex`. Les deux sont assemblés et comparés :

```sh
v32as ex.asm -o want.vbin
v32as answer.hex -o got.vbin && cmp want.vbin got.vbin && echo correct
```

Pour les quatre programmes des exercices 2 à 5 ci-dessous, les mots écrits à la main et l’assembleur équivalent donnent des fichiers identiques. `v32as -T` sur le source et sur la réponse, puis `diff`, montrent où ils diffèrent.

**Des mots dans un programme assembleur.** La directive `integer` place des mots dans le programme, et le CPU exécute ce qu’il y trouve ; on peut donc écrire du code machine dans l’IDE non modifié :

```text
; du code machine dans un fichier assembleur
    integer 0x4E000000, 0xFF803000
    integer 0x60000202
    integer 0x62000200, 0x00000010
    integer 0x04000000
    integer 0x0A000000, 0x20000003
```

Cela s’assemble en le même `.vbin` que `blue.hex`. Il y a deux inconvénients : rien ne vérifie les mots en tant qu’instructions, et `v32as -g` n’enregistre pas de lignes pour les données, de sorte que le débogueur ne peut pas s’y arrêter.

## Méthode 3 : un IDE pour les fichiers .hex

[examples/hex/hex.diff](examples/hex/hex.diff) apprend à l’IDE l’extension `.hex`. C’est un petit cas du chapitre [16](16-adding-a-language.fr.md) sans nouvel outil, puisque v32as est déjà là. L’IDE de l’arborescence ne l’a pas : par décision de son auteur, cela reste un correctif que vous appliquez à votre propre copie.

```sh
patch -p1 < tutorial/examples/hex/hex.diff
sh tools/editor.sh
make ide SDL3_WEB=$HOME/sdl3-web
python3 tutorial/examples/new_language.py build/web hex main.hex 7 '06000000'
```

```text
ok    it builds and runs
ok    its errors are at their lines
ok    a breakpoint stops it
```

Appliquez-le à une arborescence sans le correctif du chapitre 16 : les deux modifient les mêmes lignes. Pour les pages du chapitre [21](21-configuring-the-ide.fr.md), les fichiers `.hex` sont de l’assembleur : une page dont le `data-languages` omet `asm` ne les crée pas et ne les compile pas.

### Le correctif, pièce par pièce

| fichier | modification | pourquoi |
|---|---|---|
| `ide/build.js` | une branche pour les projets qui ont des fichiers `.hex` et pas de `.asm` | le source va à v32as tel quel |
| `ide/build.js` | d’autres arguments pour v32as dans ce cas | `--hex` refuse `-g`, `-b`, `--rom-xml` |
| `ide/build.js` | `hexLines()` | fabrique le fichier de débogage que v32as ne peut pas faire |
| `ide/build.js` | `.hex` dans le texte « rien à compiler » | |
| `ide/ide.js`, `ide/build.js` | `.hex` compte comme de l’assembleur dans `kindOf` et `sources()` | `data-languages` s’y applique |
| `ide/ide.js` | `hex` dans `textual` et `first()` | le fichier est du texte, et s’ouvre en premier |
| `ide/editor.mjs` | `.hex` compte comme de l’assembleur | coloration, touche de commentaire et gouttière des points d’arrêt |
| `ide/templates.js` | l’entrée `hex`, un écran bleu | son `language: 'asm'` la fait figurer sur les pages qui offrent l’assembleur |
| `lang/ide.es.json`, `lang/ide.fr.json` | les nouveaux textes | |

La branche se place après tous les autres langages, juste avant l’assembleur :

```js
    } else if (!kind('asm').length && kind('hex').length) {
      const a = kind('hex').sort((a, b) => main(a) - main(b) || (a < b ? -1 : 1));
      if (a.length > 1 && main(a[0]) === 3) throw new Wrong(tr('several .hex files: call the one to build main.hex'));
      assembly = a[0]; machine = true;
```

Il n’y a pas d’étape de traduction : le fichier `.hex` est remis à l’assembleur là où les autres branches remettent leur `.asm` généré. Ainsi, un projet qui contient à la fois `main.asm` et `main.hex` compile l’assembleur, et un projet avec un fichier `.c` compile le C.

```js
    const args = machine ? ['--hex', ...words(options.as), assembly, '-o', `obj/${base}.vbin`] : ['-g', ...bios, ...
```

Les erreurs ne demandent rien : v32as écrit `FILE:LINE: error:`, que `understand()` lit déjà.

### Le fichier de débogage que v32as n’écrit pas

Le débogueur veut `NAME.vbin.debug`, des lignes de la forme `address,file,line` (chapitre [15](15-the-debugger.fr.md#les-fichiers-de-débogage)). Dans un fichier `.hex`, l’adresse d’une ligne est le nombre de mots qui la précèdent ; la page peut donc la calculer :

```js
function hexLines(source, file) {
  let at = 0x20000000, out = '';
  source.split(/\r?\n/).forEach((l, i) => {
    const words = l.replace(/(;|#|\/\/).*/, '').replace(/\bOFFSET:\s*\w+/gi, '').replace(/\w+:/g, ' ').split(/[\s,]+/).filter(w => /^(0x)?[0-9a-f_]+$/i.test(w)).length;
    if (words) out += `0x${at.toString(16).toUpperCase()},${file},${i + 1}\n`;
    at += words;
  });
  return bytes(out);
}
```

Pour chaque ligne : retirer le commentaire, l’`OFFSET:` avec son adresse et les autres étiquettes ; compter ce qui reste et ressemble à un mot ; donner à la ligne l’adresse courante. La fonction est appelée après un assemblage réussi, elle n’a donc rien à diagnostiquer :

```js
    if (machine) r.files[`obj/${base}.vbin.debug`] = hexLines(text(files[assembly]), assembly);
```

Le programme du modèle donne :

```text
0x20000000,main.hex,4
0x20000002,main.hex,5
0x20000003,main.hex,6
0x20000005,main.hex,7
0x20000006,main.hex,8
```

ce qui est le format qu’écrit `v32as -g` pour un source assembleur. Avec lui, la gouttière, la ligne marquée, F10 et `break main.hex:8` fonctionnent. Il n’y a pas de noms : pas de fichier `.sym` ni `.vars`, `print` n’accepte donc que des registres et des adresses.

### Ce qui ne marche pas

| limite | détail |
|---|---|
| une ligne qui n’a qu’un mot immédiat | elle reçoit une adresse à l’intérieur d’une instruction. Un point d’arrêt y est accepté et ne se déclenche jamais. Écrivez une instruction et son immédiat sur la même ligne |
| un fichier qui commence par l’en-tête `V32-` `VBIN` | `hexLines()` compte les trois mots d’en-tête comme des mots du programme, et chaque point d’arrêt est donc décalé de trois mots. Retirez les lignes d’en-tête d’un `.vbin` vidé |
| les lignes de données | elles reçoivent une adresse comme toute autre ligne ; un point d’arrêt sur l’une d’elles ne se déclenche jamais |
| plusieurs fichiers `.hex` | un seul est assemblé : `v32as --hex` lit une seule entrée |
| les programmes BIOS | `hexLines()` compte à partir de `0x20000000`, et la branche ne passe pas `-b` |
| symboles, variables | aucun |

Une façon de combler la deuxième lacune : dans `hexLines()`, quand le premier mot du fichier est `2d323356`, sauter trois mots avant de compter.

### Les textures

Un programme `.hex` n’a pas de ligne `%texture`. Il obtient des textures comme n’importe quel projet : par une définition de ROM dans le projet (chapitre [10](10-the-ide.fr.md#textures-sons-et-définition-de-rom)), qui nomme l’image. L’IDE convertit le PNG. Avec `main.hex`, un `square.png` de 16 x 16 et ce `main.xml` :

```xml
<rom-definition version="1.0">
    <rom type="cartridge" title="square" version="1.0" />
    <binary path="obj/main.vbin" />
    <textures>
        <texture path="square.png" />
    </textures>
    <sounds />
</rom-definition>
```

```text
; la texture 0 de la cartouche, une région de 16 x 16 pixels
62000205 00000000       ; out  GPU_SelectedTexture, 0
62000206 00000000       ; out  GPU_SelectedRegion, 0
6200020C 00000000       ; out  GPU_RegionMinX, 0
6200020D 00000000       ; out  GPU_RegionMinY, 0
6200020E 0000000F       ; out  GPU_RegionMaxX, 15
6200020F 0000000F       ; out  GPU_RegionMaxY, 15
62000210 00000000       ; out  GPU_RegionHotSpotX, 0
62000211 00000000       ; out  GPU_RegionHotSpotY, 0
62000207 00000138       ; out  GPU_DrawingPointX, 312
62000208 000000AC       ; out  GPU_DrawingPointY, 172
62000202 FF000000       ; out  GPU_ClearColor, 0xFF000000
62000200 00000010       ; out  GPU_Command, GPUCommand_ClearScreen   <- 0x20000016
62000200 00000011       ; out  GPU_Command, GPUCommand_DrawRegion
04000000                ; wait
0A000000 20000016       ; jmp  0x20000016
```

le journal de compilation est

```text
v32as --hex main.hex -o obj/main.vbin
main.v32: 29 words of program, 1 texture, 0 sounds, 2 KB, in 0.1 s
```

et le carré est au milieu de l’écran. L’éditeur de textures écrit le fichier des régions dans le langage du projet. Un projet `.hex` n’en a pas : il reçoit donc la forme C, `square_regions.h`, que l’hexadécimal ne peut pas inclure ; la région est définie à la main, comme ci-dessus.

## En classe

### Une page pour un devoir

Avec l’IDE corrigé sur le serveur, un devoir est un dossier contenant un fichier de départ et une page (chapitre [10](10-the-ide.fr.md#une-page-pour-un-devoir)) :

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Machine code 4</title>
<body style="margin:0">
<div data-v32ide data-project="hex4" data-files="main.hex"></div>
<script src="/v32emu/ide.js"></script>
```

Le navigateur de l’étudiant reçoit `main.hex` une fois et garde ensuite la version de l’étudiant. **Exécuter** assemble et lance le programme, un clic dans la marge pose un point d’arrêt, et **Exporter** donne le zip à rendre. Donnez à chaque exercice son propre nom `data-project`.

Les solutions ci-dessous ont chacune été assemblées avec v32as, exécutées dans `v32emu-headless` avec le BIOS de substitution (stub) et vérifiées sur une capture d’écran.

### Exercice 1 : un écran bleu

*Rendez l’écran bleu (rouge 0, vert 48, bleu 128). Les couleurs s’écrivent alpha, bleu, vert, rouge.*

```text
4E000000 FF803000       ; mov  R0, 0xFF803000
60000202                ; out  GPU_ClearColor, R0
62000200 00000010       ; out  GPU_Command, GPUCommand_ClearScreen
04000000                ; wait
0A000000 20000003       ; jmp  0x20000003
```

La question à poser : pourquoi le saut va-t-il à la troisième instruction et non à la première ?

### Exercice 2 : du noir au bleu

*À chaque trame, effacez l’écran avec une couleur plus bleue d’un cran. Le bleu occupe les bits 16-23.*

```text
4E000000 FF000000       ; mov  R0, 0xFF000000   (noir opaque)
60000202                ; out  GPU_ClearColor, R0              <- 0x20000002
62000200 00000010       ; out  GPU_Command, GPUCommand_ClearScreen
9A000000 00010000       ; iadd R0, 0x00010000   un cran de bleu
04000000                ; wait
0A000000 20000002       ; jmp  0x20000002
```

À la trame 30, l’écran est (0, 0, 30), à la trame 60 (0, 0, 60). Après 256 trames, la retenue de l’addition passe dans l’octet alpha : demandez ce qu’on voit alors, et pourquoi.

### Exercice 3 : un pixel

*Dessinez un pixel blanc en (320, 180) sur du noir. La région 256 de la texture du BIOS, numéro -1, est un pixel blanc.*

```text
62000202 FF000000       ; out  GPU_ClearColor, 0xFF000000
62000200 00000010       ; out  GPU_Command, GPUCommand_ClearScreen
62000205 FFFFFFFF       ; out  GPU_SelectedTexture, -1         la texture du BIOS
62000206 00000100       ; out  GPU_SelectedRegion, 256         son pixel blanc
62000207 00000140       ; out  GPU_DrawingPointX, 320
62000208 000000B4       ; out  GPU_DrawingPointY, 180
62000200 00000011       ; out  GPU_Command, GPUCommand_DrawRegion
04000000                ; wait                        <- 0x2000000E
0A000000 2000000E       ; jmp  0x2000000E         attendre encore, sans fin
```

Un programme qui se termine plutôt par `hlt` est correct aussi, mais le script de notation ci-dessous prend son image après 60 trames : demandez donc la boucle.

### Exercice 4 : le pixel se déplace

*Le pixel avance d’un pas vers la droite à chaque trame et revient par la gauche.*

```text
62000202 FF000000       ; out  GPU_ClearColor, 0xFF000000
62000205 FFFFFFFF       ; out  GPU_SelectedTexture, -1
62000206 00000100       ; out  GPU_SelectedRegion, 256
62000208 000000B4       ; out  GPU_DrawingPointY, 180
4E200000 00000000       ; mov  R1, 0            R1 est x
62000200 00000010       ; out  GPU_Command, GPUCommand_ClearScreen   <- 0x2000000A
60020207                ; out  GPU_DrawingPointX, R1
62000200 00000011       ; out  GPU_Command, GPUCommand_DrawRegion
9A200000 00000001       ; iadd R1, 1
AA200000 00000280       ; imod R1, 640
04000000                ; wait
0A000000 2000000A       ; jmp  0x2000000A
```

À la trame 60, le pixel est en (60, 180). `imod` remplace une comparaison et un saut conditionnel ; une variante de l’exercice l’interdit.

### Exercice 5 : le pixel est piloté

*Le pixel part du milieu et suit la gauche et la droite de la manette 1.*

```text
62000202 FF000000       ; out  GPU_ClearColor, 0xFF000000
62000205 FFFFFFFF       ; out  GPU_SelectedTexture, -1
62000206 00000100       ; out  GPU_SelectedRegion, 256
62000208 000000B4       ; out  GPU_DrawingPointY, 180
4E200000 00000140       ; mov  R1, 320
5C400403                ; in   R2, INP_GamepadRight                  <- 0x2000000A
26400000 00000000       ; igt  R2, 0            1 si enfoncé, sinon 0
98240000                ; iadd R1, R2
5C400402                ; in   R2, INP_GamepadLeft
26400000 00000000       ; igt  R2, 0
9C240000                ; isub R1, R2
62000200 00000010       ; out  GPU_Command, GPUCommand_ClearScreen
60020207                ; out  GPU_DrawingPointX, R1
62000200 00000011       ; out  GPU_Command, GPUCommand_DrawRegion
04000000                ; wait
0A000000 2000000A       ; jmp  0x2000000A
```

Un port de manette donne à la lecture le nombre de trames depuis lequel le bouton est enfoncé, positif, ou relâché, négatif. `igt R2, 0` le change en 1 ou 0, de sorte que le programme n’a besoin d’aucun saut. Avec le script `RIGHT@0-9` (droite maintenue pendant les dix premières trames), le pixel est en (330, 180) à la trame 60 ; avec `LEFT@5-24`, il est en (300, 180).

### Noter automatiquement

Le programme sans affichage exécute une cartouche pendant un nombre de trames, appuie sur des boutons d’après un script et enregistre une capture d’écran, qui est un fichier PNG (chapitre [4](04-headless-and-tests.fr.md)). Cela suffit pour noter en regardant des pixels :

```sh
#!/bin/sh
# grade.sh FILE.hex X Y [INPUT] : après 60 trames, le pixel en X,Y est-il blanc ? V32AS, V32EMU, PACKROM, BIOS : les outils
V32AS=${V32AS:-v32as} V32EMU=${V32EMU:-v32emu-headless} PACKROM=${PACKROM:-packrom} BIOS=${BIOS:-StubBios.v32}
w=$(mktemp -d) || exit 2
trap 'rm -rf "$w"' EXIT
cp game.xml "$w"
"$V32AS" -w "$1" -o "$w/game.vbin" 2>"$w/err" || { echo "$1: does not assemble: $(head -1 "$w/err")"; exit 1; }
"$PACKROM" "$w/game.xml" -o "$w/game.v32" >/dev/null || exit 2
"$V32EMU" -B "$BIOS" --max-frames=60 --input="${4:--}" --screenshot-at=60 --screenshot-file="$w/shot.png" "$w/game.v32" >/dev/null 2>&1
[ -f "$w/shot.png" ] || { echo "$1: the program ended before frame 60"; exit 1; }
python3 -I -c 'import sys; from PIL import Image
sys.exit(Image.open(sys.argv[1]).convert("RGB").getpixel((int(sys.argv[2]), int(sys.argv[3]))) != (255, 255, 255))' "$w/shot.png" "$2" "$3" ||
    { echo "$1: no white pixel at $2,$3"; exit 1; }
echo "$1: ok"
```

`game.xml` est la définition de la méthode 1, dans le répertoire courant ; `--input=-` signifie aucune entrée. Il faut Python avec Pillow.

```text
$ sh grade.sh ex5.hex 330 180 RIGHT@0-9
ex5.hex: ok
$ sh grade.sh wrong.hex 330 180 RIGHT@0-9          # isub au lieu de iadd
wrong.hex: no white pixel at 330,180
$ sh grade.sh broken.hex 320 180
broken.hex: does not assemble: broken.hex:1: error: the immediate word of 0x4E000000 is missing: its immediate bit is set and the input ends
```

Un point reste une preuve faible : un programme qui dessine un pixel blanc au bon endroit sans lire la manette réussit un test unique. Notez chaque exercice avec deux ou trois entrées ou trames, comme avec les deux scripts de l’exercice 5.

## Un mode de coloration pour .hex

Le correctif colore les fichiers `.hex` avec le mode assembleur, qui a été écrit pour autre chose. Il lit `60000202` comme un nombre, mais `FF803000` comme un nom, et `4E000000` comme le nombre 4 suivi d’un nom. Les mots qui commencent par une lettre ou en contiennent une paraissent différents de leurs voisins sans raison.

**Exercice :** donnez à `.hex` un mode à lui dans `ide/editor.mjs` : commentaires, étiquettes, mots, et du rouge pour ce que v32as refusera.

**Solution.** Ajoutez le mode après les autres définitions de StreamLanguage :

```js
const hexCode = StreamLanguage.define({
  name: 'v32hex',
  token(s) {
    if (s.eatSpace() || s.eat(',')) return null;
    if (s.match(/^(;|#|\/\/).*/)) return 'comment';
    if (s.match(/^(instruction|immediate|data|offset):/i)) return 'keyword';
    if (s.match(/^(0x)?[0-9a-f_]+(?![^\s,;#\/])/i)) return 'number';
    s.match(/^[^\s,;#]+/) || s.next();
    return 'invalid';
  },
  languageData: { commentTokens: { line: ';' } }
});
```

et dans `extensions(file)`, sur une arborescence corrigée : retirez `|hex` du motif de `asm`, ajoutez `hex = /\.hex$/i.test(file)`, ajoutez `|| hex` à la condition de la gouttière des points d’arrêt, et `hex ? hexCode :` au choix du mode après `asm ? assembly :`. La condition de la complétion peut rester sans lui : les codes opération ne servent à rien dans un fichier `.hex`. Puis `sh tools/editor.sh` et `make ide`. Tous les mots ont maintenant la couleur des nombres, les étiquettes celle des mots-clés, et `XYZ` ou `12G4` sont en rouge avant que la compilation ne le dise.

## Essayez

1. Encodez à la main `mov R4, R0` et `or R0, R2` (codes opération dans asmref.md), puis vérifiez avec `v32as --hex -T`. Vous devriez obtenir `4C804000` et `88040000`.
2. Dans `blue.hex`, changez le bit d’immédiat de la première instruction (`4E` en `4C`) et assemblez. Deux erreurs et un avertissement apparaissent ; seule la première erreur est une cause.
3. Appliquez `hex.diff`, ouvrez le modèle `hex`, mettez `06000000` à la place du `wait` et compilez. L’erreur est marquée sur cette ligne.
4. Dans le même projet, coupez `4E000000 FF803000` sur deux lignes et posez un point d’arrêt sur la seconde. Exécutez : il ne s’arrête pas, bien que le débogueur ait accepté le point d’arrêt.
5. Compilez l’exercice 5 dans l’IDE, posez un point d’arrêt sur la ligne `out GPU_DrawingPointX, R1`, exécutez et tapez `print R1`. Il montre `0x00000140`, la position de départ.
6. Faites la modification de `hexLines()` pour un en-tête vidé, videz un `.vbin` avec `od -An -v -tx4`, compilez-le en tant que projet `.hex` et posez un point d’arrêt sur la troisième ligne du vidage, qui commence par le `wait`. Il s’y arrête.

Précédent : [Ajouter un langage](16-adding-a-language.fr.md) · [Sommaire](README.fr.md) · Suivant : [Traduire les pages et le programme](18-translating.fr.md)
