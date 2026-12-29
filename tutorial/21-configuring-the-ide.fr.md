[English](21-configuring-the-ide.md) | [Español](21-configuring-the-ide.es.md) | **Français**

# 21. Décider de ce qu’offre une page

Le même IDE peut être une page qui n’a qu’un assembleur et un débogueur, un devoir hebdomadaire avec des fichiers donnés et des avertissements imposés, ou un atelier ouvert avec tous les langages. Ce chapitre donne tous les endroits où cela
se décide, ce qui l’emporte quand deux endroits se contredisent, ce que chaque option fait à quelle ligne de commande, des pages complètes pour les cas courants, ce que rien de tout cela ne protège, et le code qui le fait, avec un exemple entièrement traité d’ajout d’une option
de votre cru.

## Sommaire

- [Les quatre endroits](#les-quatre-endroits)
- [Ce que make ide y met](#ce-que-make-ide-y-met)
- [Ce qu’une page permet](#ce-quune-page-permet)
  - [Les listes](#les-listes)
  - [data-languages](#data-languages)
  - [data-templates](#data-templates)
  - [data-actions](#data-actions)
  - [data-editors](#data-editors)
  - [data-options, data-defaults, data-fixed](#data-options-data-defaults-data-fixed)
  - [data-readonly](#data-readonly)
  - [data-features](#data-features)
  - [Les autres attributs](#les-autres-attributs)
- [Ce que décident les fichiers du projet](#ce-que-décident-les-fichiers-du-projet)
- [Ce que décide le visiteur](#ce-que-décide-le-visiteur)
- [Qui l’emporte](#qui-lemporte)
- [Les options, une par une](#les-options-une-par-une)
- [Des installations toutes faites](#des-installations-toutes-faites)
  - [Un cours d’assembleur verrouillé](#un-cours-dassembleur-verrouillé)
  - [Un devoir de C hebdomadaire](#un-devoir-de-c-hebdomadaire)
  - [Un atelier ouvert](#un-atelier-ouvert)
  - [Une page proche d’un examen](#une-page-proche-dun-examen)
  - [Un TP avec ses propres consignes](#un-tp-avec-ses-propres-consignes)
  - [Beaucoup de pages, un seul ide.js](#beaucoup-de-pages-un-seul-idejs)
  - [Changer l’apparence](#changer-lapparence)
- [Ce que cela ne fait pas](#ce-que-cela-ne-fait-pas)
- [À l’intérieur](#à-lintérieur)
  - [La lecture des attributs](#la-lecture-des-attributs)
  - [Ajouter une option de votre cru](#ajouter-une-option-de-votre-cru)
- [Essayez](#essayez)

## Les quatre endroits

```mermaid
flowchart LR
    M["make ide<br>quels outils sont dans ide.js"] --> P["le div de la page<br>attributs data-"]
    P --> F["les fichiers du projet<br>sources, fichiers de compilation, XML"]
    F --> V["le visiteur<br>Options"]
    V --> B["compilation"]
```

Chaque étage travaille à l’intérieur de ce qu’a laissé le précédent. Un langage qui n’a pas été compilé dans `ide.js` ne peut pas être offert par une page ; un langage qu’une page n’offre pas n’est pas compilé, quels que soient les fichiers du projet ; une option
qu’une page a imposée n’est pas modifiée par le visiteur.

## Ce que make ide y met

| Variable du Makefile | Effet |
|---|---|
| `LANGS` | les langages, parmi `c cpp cs bas lua asm` ; tous par défaut |
| `V32OPT=` (vide) | sans l’optimiseur. `LANGS=asm` l’omet aussi, puisqu’il n’y a aucun compilateur sur lequel il puisse travailler |
| `WITHOUT` | des parties à écarter : `pixels tiles tone wave` (les éditeurs), `vi`, `reader` (les tutoriels), `bytes` (la visionneuse de ce que produit une compilation), `es fr` |
| `CONF=FILE` | un fichier avec de telles lignes, `LANGS = c asm`, etc. ([`conf/example.mk`](../conf/example.mk)) |
| `IDEOUT=DIR` | le dossier où va cet IDE, avec une copie de `embed.js` ; `build/web` par défaut |
| `V32REF=DIR` | copie les tutoriels de v32ref dans `library/` à côté de `ide.html` |
| `FFMPEG_WEB` | avec elle, `media.js` est construit (MEDIAtoVIRCON, pour les formats rares de sons et d’images) |
| `SERVER=ADRESSE` | la valeur par défaut de `data-server` : projets sur le serveur web ([docs/STORE.fr.md](../docs/STORE.fr.md)) |

Les outils qui y entrent découlent des langages : `v32as` toujours, `v32cc` pour le C, le C++, le C# et le BASIC, et le traducteur propre à chaque langage. Les tailles, telles que compilées ici (`gzip -6` dans la dernière colonne) :

| `make ide ...` | `ide.js` | compressé |
|---|---|---|
| tout | 4143 Ko | 2348 Ko |
| `V32OPT=` | 3937 Ko | 2222 Ko |
| `LANGS="c asm"` | 2604 Ko | 1310 Ko |
| `LANGS="c asm" V32OPT=` | 2398 Ko | 1186 Ko |
| `LANGS="lua asm"` | 2528 Ko | 1255 Ko |
| `LANGS=asm` | 1702 Ko | 692 Ko |

`embed.js` (2686 Ko, 1125 Ko compressé) et `media.js` (1379 Ko, 1005 Ko) ne changent pas avec `LANGS`. `media.js` est un fichier à part qu’une page ne va chercher que quand un projet en a besoin ; un serveur qui ne l’a pas perd donc ces
formats et rien d’autre.

Deux choses à savoir :

- Un `LANGS` plus petit demande aussi moins d’arborescences de sources : celles des langages énumérés, v32as, et v32lua, d’où tout IDE tire son code de son.
- Mettez `asm` dans la liste si vous voulez des projets en assembleur : `LANGS=c` donne une page qui a `v32as` mais n’offre pas l’assembleur.

Omettez `cpp` et l’IDE n’a pas de `v32c++`, donc pas non plus de `v32c`. Un projet C qui réclame `v32c` (un fichier de compilation qui l’emploie) est alors refusé : « cet IDE a été fait sans v32c ».

Pour servir deux tailles, lancez `make ide` deux fois avec des dossiers `IDEOUT=` différents, ou donnez à chacun son propre fichier `CONF=`. `ide.js` cherche `embed.js` et `media.js` dans son propre dossier.

## Ce qu’une page permet

Tout ici est un attribut de l’unique `<div data-v32ide>` d’une page. En HTML, les attributs qui commencent par `data-` sont à la disposition de l’auteur de la page, et un script les lit comme des chaînes ; ce sont les options de ligne de commande
de l’IDE. Une page a un seul IDE.

### Les listes

`data-languages`, `data-actions`, `data-editors` et `data-options` prennent des noms séparés par des virgules, sous l’une de deux formes :

| Valeur | Signification |
|---|---|
| attribut absent | tout |
| `"a,b"` | seulement ceux-là |
| `"-a,-b"` | tous sauf ceux-là |
| `""` | aucun |

Une liste n’est de la seconde forme que si **toutes** les entrées commencent par `-`. Dans `"c,-lua"`, le `-lua` ne nomme rien, et la page n’a que le C. Un nom mal orthographié est ignoré sans message.

### data-languages

`c`, `cpp`, `cs`, `bas`, `lua`, `asm`, dans les limites de ceux avec lesquels `ide.js` a été construit. Il décide :

- quels modèles intégrés **Nouveau** propose, et avec lequel commence un nouveau visiteur (l’ordre de la liste compte : le premier est le premier) ;
- que l’on ne peut pas créer de fichiers d’autres langages avec **+** ni en renommant : « Les programmes de cette page sont écrits en C. » ;
- qu’un projet dont le langage est un autre n’est pas compilé : « ce programme est en Lua, et cette page ne compile que C ».

Il n’empêche pas ces fichiers d’entrer. **Importer**, **Ouvrir dossier**, `data-files` et un modèle en `.zip` peuvent apporter n’importe quel fichier ; seule la compilation refuse. Il ne limite pas non plus les outils par option : avec `data-languages="c"`, la
voie `v32c` exécute toujours `v32c++`. Un IDE muni du correctif `.hex` du [chapitre 17](17-machine-code.fr.md) compte les fichiers `.hex` comme de l’assembleur : une page sans `asm` ne les compile pas.

### data-templates

Les modèles de **Nouveau** : des noms intégrés (`c`, `sprite`, `map`, `cxx`, `cs`, `bas`, `lua`, `luasprite`, `asm`) et des fichiers `.zip`. Le chemin d’un `.zip` est relatif à la page ; son nom, où `_` est montré comme une espace, est ce que
montre la boîte. Un modèle intégré d’un langage que la page n’a pas est écarté. Un `.zip` n’est pas vérifié. La première entrée est ce qu’un nouveau visiteur reçoit comme premier projet. `data-templates=""` ne laisse que **Rien**, et un
nouveau visiteur reçoit un projet vide.

### data-actions

| Nom | Ce qui disparaît | Ce qui marche encore sans lui |
|---|---|---|
| `projects` | la liste des projets | |
| `new` | **Nouveau** | |
| `import` | **Importer**, et le dépôt de fichiers ou de dossiers sur la page | |
| `folder` | **Ouvrir dossier** / **Importer dossier** | |
| `export` | **Exporter** | |
| `options` | **Options** | les options enregistrées et imposées s’appliquent toujours |
| `get` | **Obtenir .v32** | |
| `build` | **Compiler** | Ctrl+B (sur un Mac, Cmd+B) |
| `add` | le **+** de la liste des fichiers | |
| `rename`, `delete` | les deux boutons d’un fichier | |
| `wide` | **Élargir** | |
| `read` | **Tutoriels**, le volet à côté du programme, et avec lui F1, `#read=` et `#open=` | les exemples de `data-open` |
| `log` | le texte de sortie des outils ; la liste des erreurs et des avertissements reste | |
| `about` | la version sous les fichiers, et la liste qui est derrière | |

**Exécuter** n’a pas de nom et ne peut pas être omis.

### data-editors

`pixels`, `tiles`, `tone`, `wave`. Un fichier dont l’éditeur est omis est montré ou ouvert tel quel : un `.png` comme une image, un `.tmx` ou un `.tone` comme du texte **que l’on peut modifier**, un enregistrement seulement par sa taille. **+** crée toujours ces
fichiers.

### data-options, data-defaults, data-fixed

Trois choses différentes au sujet des mêmes noms ([le tableau des noms](#les-options-une-par-une)) :

| Attribut | Valeur | Décide |
|---|---|---|
| `data-options` | liste | ce que la boîte Options **montre** |
| `data-defaults` | JSON | comment un projet est réglé **quand il est créé** ici |
| `data-fixed` | JSON | comment tout projet est **compilé**, quoi qu’il y ait d’enregistré |

JSON est une forme textuelle pour des valeurs ; ici, c’est un seul objet, `{"name":value,...}`, avec les noms et les textes entre guillemets doubles. Mettez donc l’attribut lui-même entre apostrophes droites. `stock`, `hosted`, `v32c` prennent `true` ou `false` (compris aussi entre guillemets) ;
`optimize` prend `""`, `"-O1"`, `"-O2"`, `"-O3"` ou `"-Os"` ; les autres prennent une chaîne.

> [!WARNING]
> Un JSON qui ne s’analyse pas (une virgule finale suffit) est ignoré en entier, et la page est alors plus ouverte, ou réglée autrement, que prévu. La page le dit, dans une boîte intitulée **Cette page contient une erreur**, par exemple
> `data-fixed: Expected double-quoted property name in JSON at position 16`. Ouvrez une fois chaque nouvelle page.

`data-options` et `data-fixed` sont indépendants. Une option imposée que `data-options` montre est grisée dans la boîte ; une option qu’il ne montre pas est appliquée sans que cela se voie. `data-options=""` laisse une boîte avec seulement **Enregistrer** et
**Annuler** ; omettez alors aussi `options` de `data-actions`.

`data-defaults` touche les projets créés après que le visiteur a chargé la page qui le porte : à partir d’un modèle, d’une importation, d’un dossier ou de `data-files`. Les projets que le visiteur a déjà gardent leurs réglages.

### data-readonly

Une liste de motifs de fichiers séparés par des virgules : `*` représente des caractères quelconques, `/` compris, `?` un seul ; un motif doit correspondre au chemin entier, sans égard à la casse. `week5.h` est ce fichier à la racine du projet, pas
`src/week5.h` ; `lib/*` est tout ce qui est sous `lib` ; `*.h` est tous les en-têtes.

Un fichier verrouillé est montré avec un cadenas, on ne peut pas y taper, il n’a ni **Renommer** ni **Supprimer**, et un fichier isolé de même nom déposé sur la page ne le remplace pas. Les éditeurs de textures, de cartes, de sons et de musique ne
s’ouvrent pas pour lui.

Ses limites :

- La liste s’applique à **tous** les projets de la page. Avec `data-readonly="main.c"`, le `main.c` d’un nouveau projet est verrouillé lui aussi.
- Un `.zip` importé crée un nouveau projet avec ce que le `.zip` contient sous les noms verrouillés.
- L’éditeur de textures écrit `NAME.regions` et `NAME_regions.h` quand `NAME.png` est modifié, même si ces deux fichiers correspondent à un motif. Verrouillez l’image.
- Une nouvelle version d’un fichier donné sur le serveur n’atteint **pas** un visiteur qui a déjà le projet : c’est sa copie qui est ouverte. Donnez à un devoir modifié un autre nom `data-project`.

### data-features

Les commandes propres à l’émulateur, transmises à `embed.js` ([chapitre 8](08-deploying.fr.md)) : `open`, `reload`, `restart`, `panel`, `random`, `trace`, `fullscreen`, `sound`, `card`, `devices`, `debugger`, `status`, `pad`,
`language`. Dans l’IDE, l’attribut se comporte autrement que les listes ci-dessus sur deux points :

- Sans lui, la valeur est `-open,-reload`, et **votre valeur la remplace**. `data-features="-panel"` ramène **Ouvrir** et **Recharger**, avec lesquels un visiteur exécute n’importe quel fichier de cartouche. Écrivez `"-open,-reload,-panel"`.
- `data-features=""` revient à ne pas mettre l’attribut, et non à « aucun ».

> [!IMPORTANT]
> Omettre `debugger` désactive aussi les points d’arrêt : un clic à gauche d’un numéro de ligne marque toujours la ligne, et **Exécuter** la dépasse sans s’arrêter.

### Les autres attributs

| Attribut | |
|---|---|
| `data-project="NAME"`, `data-files="LIST"` | si le navigateur n’a pas de projet `NAME` dans le stockage de cette page, les fichiers (à côté de la page) sont copiés dans un nouveau projet. Dans les deux cas, c’est celui qui est ouvert |
| `data-stock` | ce nouveau projet a `stock` activé. C’est sa présence qui compte, pas sa valeur |
| `data-storage="NAME"` | où les projets sont conservés. Sans lui : le dossier de la page ; les pages d’un même dossier partagent donc une seule liste de projets |
| `data-server="ADRESSE"`, `data-server-folder="NOM"` | les projets sont gardés sur le serveur web, dans le dossier de chaque étudiant, et non dans le navigateur : [docs/STORE.fr.md](../docs/STORE.fr.md) |
| `data-library="FOLDER/"` | où sont les tutoriels, ou vos propres pages : un dossier avec un `library.json` |
| `data-read="PAGE"` | la page de cette bibliothèque qui est ouverte pour un nouveau visiteur |
| `data-open="PROGRAM"` | l’exemple de cette bibliothèque avec lequel un nouveau visiteur commence, à la place d’un modèle : une clé de ses `projects` |
| `data-bios="FILE"` | un BIOS autre que StubBios |
| `data-fixed-rng[="N"]` | les mêmes nombres aléatoires et la même horloge à chaque exécution |
| `data-lang="LL"` | `en`, `es` ou `fr`, sans le menu des langues |

`data-project` sans `data-files` ne crée rien. Si un fichier de `data-files` ne se charge pas, la page le dit et fait le projet avec les autres.

## Ce que décident les fichiers du projet

Rien dans un projet ne s’exécute sur la machine du visiteur comme un script, mais une partie est lue (`ide/build.js`) :

| Quoi | Décide |
|---|---|
| les extensions des sources | le langage, dans cet ordre : C#, C++, BASIC, C, Lua, assembleur. Mais C, si un fichier `.c` porte le nom du programme (`main.c`) et qu’aucun fichier `.cpp` ne le porte |
| `#title`, `#texture`, `#sound`, `#tilemap` et leurs semblables, ou un fichier XML `<rom-definition>` | ce qui va dans la cartouche |
| dans `Make.bat`, `Make.sh`, `Makefile` et leurs parents : un appel de `compile` sur un fichier `.c`, dans un fichier qui ne mentionne pas `v32cc` | le C est compilé dans le dialecte d’origine (`forStock()`) |
| au même endroit : un appel de `v32c`, `v32c++` ou `v32cxx` | le C passe par `v32c` (`forV32c()`) |
| au même endroit : `-I FOLDER` | les en-têtes sont cherchés aussi dans ce dossier (les dossiers avec `../` ne sont pas pris) |
| au même endroit : des lignes de conversion (`png2vircon a.png -o obj/x.vtex`, `tiled2vircon m.tmx -o obj/m`) | quel fichier est converti en quel autre |

Les autres options des fichiers de compilation, telles que `-Wall`, `-O2` ou `--hosted`, ne sont pas lues. Pour un devoir, cela signifie qu’un `Make.sh` donné peut fixer le dialecte du C sans aucun attribut, et qu’un visiteur qui le modifie change
le dialecte. `data-fixed` passe outre.

## Ce que décide le visiteur

Les **Options** sont enregistrées avec le projet, dans l’IndexedDB du navigateur (une petite base de données qui appartient à l’adresse du serveur), avec les points d’arrêt et le fichier ouvert. Elles ne font pas partie des fichiers : une
**exportation** ne les contient pas, et elles diffèrent d’un ordinateur à l’autre.

Les **touches de vi dans l’éditeur**, aussi dans Options, se choisissent une fois pour tous les projets et sont gardées dans localStorage. `data-defaults='{"vi":true}'` les active pour un visiteur qui n’a pas choisi, et `data-fixed` décide pour tous.

Le visiteur choisit aussi, dans la partie de l’émulateur, les périphériques et le son, et dans l’en-tête de l’IDE la langue de la page.

## Qui l’emporte

Pour une option d’un projet, de la plus forte à la plus faible :

1. `data-fixed`.
2. La valeur enregistrée avec le projet : ce que le visiteur a enregistré en dernier dans les **Options** ; jusque-là, ce avec quoi le projet a été créé, `data-stock` l’emportant sur `data-defaults`.
3. Pour `stock` et `v32c` seulement, quand rien n’est enregistré : ce que disent les fichiers de compilation.
4. Désactivée, ou vide.

Deux effets qui surprennent :

- **Enregistrer** dans la boîte Options n’enregistre `stock` et `v32c` que là où la case diffère de ce que demandent les fichiers du projet, et `hosted` seulement si elle est cochée. Valider sans y toucher laisse la main aux fichiers de compilation.
  Une case remise à ce que demandent les fichiers efface la valeur enregistrée.
- **Masquer n’est pas imposer.** Une option que `data-options` omet peut quand même avoir une valeur enregistrée, venue de `data-defaults` ou d’avant la modification de la page.

Le niveau de l’optimiseur suit une règle de plus. Si `optimize` est vide, un niveau tapé parmi les options de v32cc, v32csharp, v32c++, V32BASIC ou v32lua (`-O2`) met l’optimiseur en marche. Imposer `optimize`, même à `""`, désactive cette
règle : avec `data-fixed='{"optimize":""}'`, il n’y a pas d’optimiseur, quoi que tape le visiteur.

## Les options, une par une

| Nom | Dans la boîte | Montrée pour | Ce qu’elle fait aux lignes de commande |
|---|---|---|---|
| `name` | texte | tous | renomme le projet ; aucun effet sur la compilation |
| `delete` | case | tous | supprime le projet (pas les fichiers d’un dossier ouvert) ; sans elle, pas de **Projets…** non plus |
| `stock` | case | C | `v32cc --stock-mode`, et seulement `main.c` ou le premier fichier `.c`, avec ce qu’il inclut |
| `hosted` | case | C | `v32cc --hosted` |
| `v32c` | case | C, si compilé avec `cpp` | le C passe d’abord par `v32c++` ; `stock` et `hosted` ne sont alors pas employés |
| `optimize` | menu | langages compilés, si compilé avec `v32opt` | `v32opt LEVEL` entre le compilateur et `v32as` ; `--emit-hints` à `v32cc` |
| `cc` | texte | C, C++, BASIC | des mots ajoutés à `v32cc` ; pour le BASIC, chacun sous la forme `--cc-opt=` à `V32BASIC`. Les niveaux sont retirés |
| `cxx` | texte | C++ ; C | des mots ajoutés à `v32c++` ou `v32c`. Les niveaux sont retirés |
| `bas` | texte | BASIC | des mots ajoutés à `V32BASIC` ; niveaux retirés |
| `lua` | texte | Lua | des mots ajoutés à `v32lua` ; niveaux retirés |
| `cs` | texte | C# | des mots ajoutés à `v32csharp` ; niveaux retirés |
| `as` | texte | tous | des mots ajoutés à `v32as`, dans tous les langages |
| `opt` | texte | langages compilés | des mots ajoutés à `v32opt`, seulement quand il s’exécute |
| `pack` | la partie **Avancé** | tous, si construit avec `v32pack` | rien pour la construction : `v32pack pack ...` pour **Obtenir .v32z**, et avant **Exécuter** avec `packrun`. Ses autres valeurs sont `packq`, `packleast`, `packfrom` ([IDE.fr.md](../docs/IDE.fr.md#cartouches-compressées)) |
| `vi` | case | tous, si `ide.js` a les touches de vi | aucune : les touches de l’éditeur. `true` ou `false` dans `data-defaults` et `data-fixed` |
| `products` | case | tous | non. Montre ce que produit une compilation ([IDE.fr.md](../docs/IDE.fr.md#ce-que-produit-une-compilation--lassembleur-le-binaire-la-cartouche)). `true` ou `false` dans `data-defaults` et `data-fixed` |

Les mots sont séparés aux espaces ; `"..."` en garde un d’un seul tenant. `cc` n’atteint pas l’exécution de `v32cc` d’un programme C#. La zone de sortie montre toutes les lignes de commande qui ont été exécutées, et c’est ainsi que l’on vérifie une page.

## Des installations toutes faites

Toutes ont été chargées dans Chromium depuis un serveur ayant cette disposition, puis compilées :

```text
/var/www/v32emu/      ide.js  embed.js  media.js
/var/www/cs2650/      index.html  main.asm
/var/www/week5/       index.html  main.c  week5.h  tiles.png  level.tmx
```

Chaque page commence par `<!DOCTYPE html>`, `<meta charset="utf-8">`, un `<title>` et `<body style="margin:0">`.

### Un cours d’assembleur verrouillé

Assembleur seulement, un fichier donné, pas d’éditeurs, pas d’options, le débogueur et aucun moyen de charger une autre cartouche.

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Lab 4</title>
<body style="margin:0">
<div data-v32ide
     data-languages="asm"
     data-project="lab04" data-files="main.asm"
     data-templates=""
     data-actions="-folder,-new,-projects,-get,-wide,-options"
     data-editors=""
     data-options=""
     data-features="restart,panel,fullscreen,sound,status,debugger"></div>
<script src="/v32emu/ide.js"></script>
```

L’en-tête a **Importer**, **Exporter**, **Compiler**, **Exécuter** et le menu des langues. Importer et Exporter restent pour qu’un étudiant puisse transporter son travail d’un ordinateur à l’autre. L’unique ligne de commande est :

```text
v32as -g main.asm -o obj/lab04.vbin --rom-xml=obj/lab04.xml --no-build-scripts
```

Servez cette page avec un `ide.js` fait avec `LANGS=asm` et il fait moins de la moitié de la taille.

### Un devoir de C hebdomadaire

Un squelette `main.c`, un en-tête et une image qui restent tels qu’ils sont donnés, une carte à modifier, et les mêmes options de compilation pour tout le monde.

```html
<div data-v32ide
     data-languages="c"
     data-project="week5" data-files="main.c,week5.h,tiles.png,level.tmx"
     data-readonly="week5.h,tiles.png"
     data-templates=""
     data-actions="-new,-folder,-wide,-options"
     data-editors="tiles"
     data-options=""
     data-fixed='{"cc":"-Wextra -Werror=unused-variable","hosted":false,"stock":false,"v32c":false,"optimize":"","as":"","opt":""}'></div>
<script src="/v32emu/ide.js"></script>
```

```text
v32cc -g -Wall -Wextra -Werror=unused-variable main.c -o obj/week5.asm --rom-xml obj/week5.xml --rom-xml-ext --no-build-scripts
v32as -g obj/week5.asm -o obj/week5.vbin --no-build-scripts
week5.v32: 48 words of program, 1 texture, 0 sounds, 5 KB, in 0.1 s
```

`stock` et `v32c` sont imposés bien qu’ils soient désactivés par défaut : sinon, un `Make.sh` déposé dans le projet changerait le dialecte.

### Un atelier ouvert

Tous les langages, deux modèles de votre cru avant quelques modèles intégrés, l’optimisation sauf si quelqu’un la désactive, et des projets conservés sous un nom, pour que la page puisse être déplacée.

```html
<div data-v32ide
     data-storage="workshop2027"
     data-templates="bounce_game.zip,text_adventure.zip,c,map,cxx,lua,bas"
     data-defaults='{"optimize":"-O2","cc":"-Wextra"}'
     data-features="-open,-reload,-card"></div>
<script src="/v32emu/ide.js"></script>
```

Un modèle est un `.zip` des fichiers, fait avec `zip -r ../bounce_game.zip .` dans son dossier et placé à côté de la page. **Nouveau** énumère « bounce game », « text adventure », « C : du texte et une manette », etc. La première visite
crée le projet `bounce_game`. Voici comment est compilé un projet nommé `adv`, créé à partir de `text_adventure.zip`, qui contient du Lua :

```text
v32lua -g --no-build-scripts --xml-preserve-paths main.lua -o obj/adv.asm
v32opt -O2 obj/adv.unopt.asm -o obj/adv.asm
v32as -g obj/adv.asm -o obj/adv.vbin --no-build-scripts
```

### Une page proche d’un examen

Aussi peu que l’IDE puisse être : un fichier donné, aucun moyen d’en créer ou d’en apporter un autre par la page, une exportation pour rendre le travail.

```html
<div data-v32ide
     data-storage="exam-2027-05-12"
     data-languages="c"
     data-project="exam" data-files="main.c"
     data-templates=""
     data-actions="export,build,log"
     data-editors=""
     data-options=""
     data-fixed='{"cc":"-Wextra","hosted":false,"stock":false,"v32c":false,"optimize":""}'
     data-features="restart,sound,status"></div>
<script src="/v32emu/ide.js"></script>
```

L’en-tête contient **Exporter**, **Compiler**, **Exécuter** et le menu des langues. Un fichier déposé sur la page est ignoré ; Ctrl+B compile toujours ; **Exporter** donne `exam.zip` avec `main.c`.

> [!WARNING]
> Ce n’est pas un système d’examen. L’étudiant peut coller n’importe quel texte dans l’éditeur, ouvrir une autre copie de l’IDE (ou `v32ide.html` depuis un disque) dans un autre onglet, et employer les outils de développement du navigateur pour lire et modifier
> tout ce que contient la page. Rien n’enregistre tout cela. Ce qui garde un examen honnête, c’est la salle, et le fait de compiler vous-même les fichiers rendus.

### Un TP avec ses propres consignes

Le texte de la semaine se tient à côté de l’éditeur, et son programme de départ est là à la première visite. Le texte est un fichier Markdown à vous, et `library.json` dit ce qu’il y a :

```text
/var/www/week3/index.html
/var/www/week3/course/library.json
/var/www/week3/course/week3.md
/var/www/week3/course/week3/main.c
```

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Week 3</title>
<body style="margin:0">
<div data-v32ide data-languages="c" data-actions="-folder"
     data-library="course/" data-read="week3.md" data-open="week3/main.c"></div>
<script src="/v32emu/ide.js"></script>
```

`course/week3.md` :

```markdown
# Week 3: a moving square

Open [the starting program](week3/main.c), press **Run**, and then make the square move with the gamepad.

Hand in `main.c`: **Export**, then submit the `.zip` as usual.
```

`course/library.json` :

```json
{ "format": 1, "name": "CS 1320", "languages": ["en"],
  "shelves": [{ "dir": "", "kind": "", "title": { "en": "Labs" },
                "pages": [{ "file": "week3.md", "title": { "en": "Week 3: a moving square" } }] }],
  "projects": { "week3/main.c": { "name": "week3", "root": "week3", "main": "main.c", "files": ["main.c"] } } }
```

Un lien dans une page vers une clé de `projects` ouvre ce programme comme un projet ; `root` est son dossier et `files` ce qu’il lui faut, sous `root`. Avec `"languages": ["en", "es", "fr"]`, le lecteur cherche `week3.es.md` et `week3.fr.md` quand l’IDE est en espagnol ou en français. `data-open` ne compte que tant que le visiteur n’a aucun projet dans ce dossier ; changer le programme sur le serveur n’atteint donc pas quelqu’un qui en a un. Le format est décrit dans le `tools/library.py` de v32ref.

### Beaucoup de pages, un seul ide.js

Gardez un dossier par devoir avec ses fichiers donnés, et générez les pages. Chaque page reçoit son propre dossier sur le serveur, et avec lui sa propre liste de projets.

```sh
#!/bin/sh
# mkpages.sh LABS SITE : une page pour chaque dossier de LABS (main.c, un en-tête, etc.), toutes avec un seul /v32emu/ide.js
labs=$1 site=$2
for dir in "$labs"/*/; do
    name=$(basename "$dir")
    mkdir -p "$site/$name"
    cp "$dir"* "$site/$name/"
    files=$(cd "$dir" && ls | paste -sd, -)
    cat > "$site/$name/index.html" <<END
<!DOCTYPE html>
<meta charset="utf-8">
<title>CS: $name</title>
<body style="margin:0">
<div data-v32ide
     data-languages="c"
     data-project="$name" data-files="$files"
     data-readonly="*.h"
     data-templates=""
     data-actions="-new,-folder"
     data-options="optimize"></div>
<script src="/v32emu/ide.js"></script>
END
done
```

```text
$ sh mkpages.sh course/labs site/c1
$ find site/c1
site/c1
site/c1/lab01
site/c1/lab01/level.tmx
site/c1/lab01/index.html
site/c1/lab01/tiles.png
site/c1/lab01/main.c
site/c1/lab01/week5.h
site/c1/lab02
site/c1/lab02/index.html
site/c1/lab02/main.c
```

Le script ne copie que les fichiers à la racine de chaque dossier, et leurs noms ne doivent contenir ni espaces ni virgules. Un `ide.js` mis à jour dans `/var/www/v32emu/` atteint toutes les pages.

### Changer l’apparence

La feuille de style de l’IDE tire ses couleurs principales de variables CSS (des valeurs nommées auxquelles les règles se réfèrent) portées par l’élément de classe `v32ide` :

| Variable | Valeur par défaut | Employée pour |
|---|---|---|
| `--ground` | `#12181f` | le fond |
| `--line` | `#2c3844` | les bordures |
| `--text`, `--dim` | `#d6dee6`, `#8b98a5` | le texte, le texte secondaire |
| `--mark` | `#ffd060` | **Exécuter**, le contour de l’élément actif, le fichier courant |
| `--red` | `#ff7a6e` | les erreurs |

Le piège est l’ordre. `ide.js` ajoute sa feuille de style à la fin du `<head>` de la page quand il s’exécute, et de deux règles de même poids, c’est la dernière qui l’emporte. Ainsi, un `<style>` dans votre `<head>` avec `.v32ide { --mark: red; }` n’a aucun
effet. Écrivez un sélecteur plus précis, `div.v32ide`, ou placez votre `<style>` après le `<script>`. `!important` n’est pas nécessaire. L’émulateur de la moitié droite a sa propre copie des variables, sur `.v32emu`.

```html
<style>
div.v32ide, div.v32ide .v32emu { --ground: #16131c; --line: #3b3348; --mark: #8fd8b0; }
div.v32ide .cm-editor, div.v32ide .cm-editor .cm-gutters { background: #110f16; }
div.v32ide [data-id=rom] { display: none; }
</style>
```

Remplacez des couleurs sombres par d’autres couleurs sombres. Les fonds des boutons, de l’éditeur et des panneaux sont des valeurs fixes, pas des variables ; un `--ground` clair et un `--text` sombre donnent donc du texte sombre sur des boutons sombres. Un thème clair
demande de redéfinir ces règles une à une, les couleurs de la coloration syntaxique de l’éditeur parmi elles.

Les valeurs de `data-id` sont celles des noms d’actions, sauf que `get` est `rom`, `export` est `zip` et `delete` est `remove`. Masquer un bouton avec CSS ne fait que le masquer. La page a la hauteur de la fenêtre ; sous votre propre
en-tête, donnez `div.v32ide { height: calc(100vh - 3em); }`.

## Ce que cela ne fait pas

Les attributs rendent une page plus simple et empêchent des étudiants honnêtes de compiler par accident ce qu’il ne faut pas. Tout s’exécute sur l’ordinateur du visiteur, à partir de fichiers qu’il a :

- Le source de la page peut être enregistré, modifié et rouvert avec d’autres attributs.
- Dans la console du navigateur, `v32ide.files()` est le projet. Ceci a modifié un en-tête verrouillé, et la compilation suivante l’a employé :

  ```js
  v32ide.files()['week5.h'] = new TextEncoder().encode('#define CHANGED 1\n'); v32ide.build();
  ```

- Toute page sur la même adresse de serveur peut lire les projets de toutes les autres.
- Une cartouche, une capture d’écran ou une ligne « Compilé » ne prouvent rien sur la façon dont elles ont été faites.

Ramassez donc des sources, pas des résultats : recueillez les `.zip` exportés ou les fichiers, remettez les fichiers donnés à partir de votre propre copie, puis compilez et exécutez de votre côté avec les options que vous vouliez. Le [chapitre 4](04-headless-and-tests.fr.md) exécute une
cartouche sans écran et teste ce qu’elle fait ; [examples/v32build.js](examples/v32build.js) ([chapitre 11](11-inside-the-ide.fr.md)) est le constructeur de l’IDE sous Node. Il n’applique aucun attribut de page ; passez donc ce que vous aviez imposé
comme `options` à `V32BUILD.build()`.

## À l’intérieur

### La lecture des attributs

Tout se trouve au début d’`ide/ide.js`. `box.dataset` est l’ensemble des attributs `data-` sous forme d’objet (`data-fixed-rng` devient `fixedRng`), copié dans `set`. Une seule fonction lit les listes :

```js
const some = (list, all) => { if (list === undefined) return all; const l = list.split(',').map(s => s.trim()).filter(Boolean); return l.length && l.every(s => s[0] === '-') ? all.filter(x => !l.includes('-' + x)) : all.filter(x => l.includes(x)); };
```

Elle filtre `all` : le résultat a donc l’ordre de `all` et aucun nom inconnu. `LANGUAGES` est ensuite trié selon l’ordre de l’attribut.

| Nom dans le code | Fait à partir de | Employé par |
|---|---|---|
| `LANGUAGES` | `data-languages` et ce qui a été intégré à la compilation (`V32IDE_HAS`, écrit par `tools/ide.py`) | `barred()`, `beginnings()`, la demande de compilation (`only:`) |
| `may` | `data-actions` | masque les boutons au démarrage ; `showFile()` pour renommer et supprimer ; le gestionnaire du dépôt de fichiers pour l’importation |
| `shown` | `data-options` | la boîte Options |
| `FIXED`, `DEFAULTS` | les deux attributs JSON, à travers `settings()` | `chosen()`, `create()` |
| `EDITORS` | `data-editors` | `studioOf()` |
| `LOCKED`, `locked()` | `data-readonly`, chaque motif devenant une expression régulière | l’éditeur, les boutons, `addFile()`, `studioOf()` |

Les valeurs imposées et par défaut rencontrent les valeurs enregistrées en deux courts endroits :

```js
const chosen = () => ({ ...about.options, ...FIXED, typed: !('optimize' in FIXED) });
```

```js
  await kept.keep(free, { breaks: {}, ...more, options: { ...DEFAULTS, ...more.options } });
```

`{ ...a, ...b }` est un nouvel objet avec les membres de `a`, puis ceux de `b` par-dessus. `typed` dit si un niveau tapé parmi les options d’un compilateur compte. `chosen()` est ce que reçoit le constructeur ; `build.js` ne sait donc rien des pages. Il ajoute la dernière couche :

```js
  const options = { ...chosen, stock: chosen.stock ?? forStock(files), v32c: chosen.v32c ?? forV32c(files) };
```

(`??` prend le côté droit quand le gauche manque.) `beginnings()` fait la liste de **Nouveau** : les modèles intégrés des langages de la page dans l’ordre des langages, ou ce que nomme `data-templates`, en gardant tous les `.zip`
et les modèles intégrés qui survivent à ce filtre.

### Ajouter une option de votre cru

Supposons qu’un cours veuille une case **Warnings are errors** qu’une page puisse imposer. Il n’y a pas d’attribut à ajouter : une option qui a un nom peut aussitôt être employée dans `data-options`, `data-defaults` et `data-fixed`. Dans une copie de l’arborescence,
quatre modifications dans `ide/ide.js` et une dans `ide/build.js` :

1. Donnez-lui un nom, dans la liste d’`ide.js` :

   ```js
   const OPTIONS = ['name', 'delete', 'stock', 'hosted', 'v32c', 'werror', 'optimize', ...
   ```

2. Dessinez-la, dans le gestionnaire `on('options', ...)`, après la case `hosted` : `+ tick('werror', o.werror, tr('Warnings are errors'))`.
3. Enregistrez-la, dans le même gestionnaire : ajoutez `'werror'` à la liste `['stock', 'hosted', 'v32c']` de la boucle qui enregistre les cases. La boucle ne garde une case que si elle diffère de ce que demandent les fichiers du projet, ce qui, pour un nouveau nom, est la case non cochée.
4. Employez-la, dans la branche C de `build()` dans `build.js`, parmi les arguments de `v32cc` :

   ```js
   ...(options.werror ? ['-Werror'] : []),
   ```

5. Refaites `make ide`. Le nouveau texte n’a pas encore de traduction ; `make langcheck` le signale donc ([chapitre 18](18-translating.fr.md)).

Avec `data-languages="c" data-options="werror" data-fixed='{"werror":true}'`, la boîte montre la case, cochée et grisée, et un programme qui a une variable inutilisée donne :

```text
v32cc -Werror -g -Wall main.c -o obj/hello.asm --rom-xml obj/hello.xml --rom-xml-ext --no-build-scripts
main.c:3:9: error: unused variable 'unused' [-Werror=unused-variable]
v32cc: error: parser finished with errors
```

Telle qu’elle est écrite, elle ne couvre que le C ; le C++, le C# et le BASIC atteignent `v32cc` par les autres branches de `build()`.

Un nouvel attribut qui n’est pas une option de compilation suit le schéma d’`EDITORS` : lisez `set.yourName` au début, et testez-le là où la chose se passe.

## Essayez

1. Faites une page avec `data-languages="c,asm"`, ouvrez-la dans un nouveau dossier, et appuyez sur **+** : `x.lua` est refusé avec une phrase qui nomme les langages de la page.
2. Sur la même page, essayez `data-features="-panel"`. **Ouvrir** apparaît dans la partie de l’émulateur. Ajoutez `-open,-reload` à la valeur.
3. Mettez `data-fixed='{"cc":"-Wextra",}'` (notez la virgule). La page s’ouvre avec une boîte qui nomme l’attribut et l’erreur, et rien n’est imposé.
4. Donnez à une page `data-readonly="main.c"` et essayez **+** `notes.txt`, puis de taper dans `main.c`. Créez ensuite un nouveau projet à partir d’un modèle : son `main.c` est verrouillé lui aussi.
5. Sans `optimize` choisi, tapez `-O2` parmi les options de v32cc et faites **Compiler** : la sortie montre `v32opt -O2`. Ajoutez maintenant `data-fixed='{"optimize":""}'`, rechargez et compilez de nouveau : la ligne a disparu.

Précédent : [Les cartes de tuiles et Tiled](20-tile-maps.fr.md) · [Sommaire](README.fr.md)
