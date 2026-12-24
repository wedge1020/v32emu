[English](README.md) | [Español](README.es.md) | **Français**

# Le tutoriel de v32emu

Comment installer, configurer, exécuter et modifier **v32emu** : l’émulateur dans une fenêtre, dans une page web et sans l’un ni l’autre, et l’IDE qui s’exécute dans le navigateur, avec ses compilateurs, ses éditeurs et son débogueur.

Il est écrit pour quelqu’un qui connaît la ligne de commande, Linux, le C, make, l’assembleur et l’administration d’un serveur, et qui n’a pas fait de développement web. Tout ce que le navigateur apporte avec lui est expliqué la première fois
qu’on en a besoin, à côté de ce à quoi cela correspond sur un système Unix.

La console elle-même, son CPU, son GPU et son son, est décrite dans [v32ref](https://github.com/wedge1020/v32ref), qui contient aussi les tutoriels des compilateurs et de v32sim, le débogueur utilisé ici.

## Sommaire

| | Chapitre | Ce qu’il couvre |
|---|---|---|
| | **Le programme** | |
| 1 | [Introduction](01-introduction.fr.md) | Les parties, le dépôt, quels chapitres pour quel but, les mots employés |
| 2 | [Compiler le programme de bureau](02-building.fr.md) | Les sources, v32sim en sous-module, SDL3, ce que fait `make` |
| 3 | [Utiliser le programme de bureau](03-using-the-desktop-program.fr.md) | Options, touches, cartes mémoire, périphériques, panneau de débogage, traces |
| 4 | [Le programme sans affichage et les tests](04-headless-and-tests.fr.md) | Entrées scriptées, captures d’écran, notation par un programme, la suite de tests |
| | **Le web, pour des programmeurs C** | |
| 5 | [Le navigateur comme plateforme](05-the-browser-as-a-platform.fr.md) | Pages, événements, workers, stockage, WebAssembly |
| 6 | [Emscripten, un compilateur C pour le navigateur](06-emscripten.fr.md) | Installation, options, systèmes de fichiers, appeler du C depuis JavaScript et inversement |
| 7 | [Compiler v32emu pour le web](07-building-for-the-web.fr.md) | Des sources C à `embed.js` |
| 8 | [Le déployer sur un serveur](08-deploying.fr.md) | nginx et Apache, des pages pour les cartouches et pour une classe, `v32page.py` |
| 9 | [À l’intérieur de la page de l’émulateur](09-inside-the-page.fr.md) | `page.js`, les fonctions du côté C, une page à vous autour |
| | **L’IDE** | |
| 10 | [L’IDE, le compiler et y travailler](10-the-ide.fr.md) | D’un projet vide à une cartouche ; ce qui décide du langage ; les devoirs |
| 11 | [Dans l’IDE, les outils dans un worker](11-inside-the-ide.fr.md) | Comment des compilateurs en ligne de commande s’exécutent dans une page ; la compilation, étape par étape |
| 12 | [Dans l’IDE, l’éditeur et les projets](12-editor-and-projects.fr.md) | CodeMirror, stockage, dossiers, modèles |
| 13 | [L’éditeur de textures et les images](13-textures.fr.md) | Son utilisation, sa construction, de PNG à VTEX |
| 14 | [Les éditeurs de sons et les décodeurs](14-sound.fr.md) | La musique sous forme de notes, les enregistrements, la lecture des fichiers son |
| 15 | [Le débogueur](15-the-debugger.fr.md) | Le débogueur de v32sim dans la fenêtre, dans la page, dans l’IDE ; les fichiers de débogage |
| | **Le modifier** | |
| 16 | [Ajouter un langage](16-adding-a-language.fr.md) | Un nouveau traducteur, de sa ligne de commande au modèle dans l’IDE |
| 17 | [Le code machine en hexadécimal](17-machine-code.fr.md) | `v32as --hex` en classe : trois configurations et des exercices |
| 18 | [Traduire les pages et le programme](18-translating.fr.md) | Textes, langues, documents |
| 19 | [Le maintenir en service](19-maintenance.fr.md) | Quoi recompiler et tester après un changement, les mises à jour, le dépannage |
| | **Les cartes et l’offre de l’IDE** | |
| 20 | [Les cartes de tuiles et Tiled](20-tile-maps.fr.md) | Le format `.tmx`, l’éditeur de cartes, `#tilemap` dans chaque langage |
| 21 | [Décider de ce qu’offre une page](21-configuring-the-ide.fr.md) | Langages, boutons, options, fichiers verrouillés : à la compilation et dans la page |

```mermaid
flowchart LR
    c1[1 Introduction] --> c2[2 Compiler] --> c3[3 Utiliser] --> c4[4 Sans affichage, tests]
    c1 --> c5[5 Le navigateur] --> c6[6 Emscripten] --> c7[7 Compiler pour le web] --> c8[8 Déployer]
    c7 --> c9[9 La page] --> c11
    c8 --> c10[10 L’IDE] --> c11[11 La compilation] --> c12[12 Éditeur, projets]
    c12 --> c13[13 Textures] & c14[14 Son] & c15[15 Débogueur]
    c11 --> c16[16 Un nouveau langage] --> c17[17 Code machine]
    c12 --> c18[18 Traduire]
    c12 --> c20[20 Cartes de tuiles]
    c10 --> c21[21 Ce qu’offre une page]
```

**Si vous êtes pressé :** les chapitres 7, 8 et 10 mettent l’émulateur et l’IDE sur un serveur, et le chapitre 21 décide de ce qu’offrent ses pages ; les chapitres 11 et 16 ajoutent un langage.

## Les exemples

| | |
|---|---|
| [examples/v32pic/](examples/v32pic/) | un petit traducteur, un programme pour lui, et le correctif qui l’ajoute à l’IDE (chapitre 16) |
| [examples/hex/](examples/hex/) | un programme en code machine, et le correctif qui permet à l’IDE de compiler des fichiers `.hex` (chapitre 17) |
| [examples/new_language.py](examples/new_language.py) | essaie un langage qui a été ajouté : il compile, ses erreurs ont des lignes, les points d’arrêt arrêtent |
| [examples/v32build.js](examples/v32build.js) | la compilation de l’IDE en tant que commande dans Node (chapitre 11) |

## Conventions

- Les commandes sont destinées à un shell Unix dans le dossier de v32emu, avec les autres projets à côté : `../v32sim`, `../v32cc`, `../v32as` et ainsi de suite, comme le Makefile les attend.
- `$ ` commence une commande dans un bloc qui montre aussi la sortie. Les longues sorties sont abrégées par `...`.
- La sortie est réelle, obtenue sous Linux avec v32emu `20261224-dev` et Emscripten 4.0.9. Ce qui n’a pas été essayé (autres systèmes, certains navigateurs) est signalé.
- Les fichiers sont désignés avec la fonction à chercher, et non avec des numéros de ligne.

Suivant : [Introduction](01-introduction.fr.md) · Haut : [v32emu](../README.fr.md)
