[English](14-sound.md) | [Español](14-sound.es.md) | **Français**

# 14. Les éditeurs de sons et les décodeurs

L’IDE a deux éditeurs de sons : l’un pour la musique et les effets écrits en notes (les fichiers `.tone`, pour la bibliothèque V32SYNTH), et l’autre
pour les enregistrements. Ce chapitre montre comment travailler avec les deux, puis comment ils sont faits : les décodeurs en C compilés pour le navigateur,
comment un navigateur joue et enregistre le son, comment la forme d’onde est dessinée, le format `VSND` et ses points de boucle, et ce qu’il faut toucher pour
ajouter un décodeur.

Le matériel sonore de la console est décrit dans [v32ref](https://github.com/wedge1020/v32ref) ; le format `.tone` dans
[V32SYNTH.md](https://github.com/wedge1020/v32lua/blob/main/doc/V32SYNTH.md) du projet v32lua.

## Sommaire

- [L’éditeur de musique](#léditeur-de-musique)
  - [Morceaux, effets et instruments](#morceaux-effets-et-instruments)
  - [Le piano roll](#le-piano-roll)
  - [MML, MIDI et WAV](#mml-midi-et-wav)
- [L’éditeur de sons](#léditeur-de-sons)
  - [Sélectionner et modifier](#sélectionner-et-modifier)
  - [L’enregistrement au micro](#lenregistrement-au-micro)
  - [Les points de boucle](#les-points-de-boucle)
- [Comment c’est fait](#comment-cest-fait)
  - [Un seul module WebAssembly](#un-seul-module-webassembly)
  - [Quel décodeur lit quoi](#quel-décodeur-lit-quoi)
  - [Vers 44100 Hz stéréo](#vers-44100-hz-stéréo)
  - [Pourquoi pas le décodeur du navigateur](#pourquoi-pas-le-décodeur-du-navigateur)
  - [Le texte fait foi](#le-texte-fait-foi)
  - [Lecture et planification](#lecture-et-planification)
  - [Dessiner la forme d’onde](#dessiner-la-forme-donde)
- [Le fichier VSND](#le-fichier-vsnd)
- [Étude de cas, une longueur fausse dans un en-tête](#étude-de-cas-une-longueur-fausse-dans-un-en-tête)
- [Les autres formats, media.js](#les-autres-formats-mediajs)
- [Ajouter un décodeur](#ajouter-un-décodeur)
- [Essayez](#essayez)

## L’éditeur de musique

Un clic sur un fichier `.tone` l’ouvre ; **+** avec un nom terminé par `.tone` crée un court morceau de départ avec quatre instruments, un
morceau et deux effets. Le fichier est ce qu’acceptent `#tone` (C, C++, C#, BASIC), `--#tone` (Lua) et `%tone` (assembleur).

### Morceaux, effets et instruments

La liste à gauche contient les morceaux, les effets et les instruments, chacun avec un bouton **+**. Choisissez-en un et le côté droit le montre.

Un **instrument** a une onde (17 en tout, de `sine` et `square` à `flute` et `choir`), un volume, une enveloppe (attaque,
déclin, maintien, relâchement, en trames de 1/60 s), du vibrato, un glissement, un désaccord, une hauteur fixe facultative (pour les percussions) et un arpège.
Les petites images montrent une période de l’onde et la forme de l’enveloppe. Le clavier placé dessous joue l’instrument ;
les touches de l’ordinateur `Z S X D C V G B H N J M ,` (une octave) et `Q 2 W 3 E R 5 T 6 Y 7 U I` (celle du dessus) aussi.

Un **morceau** a jusqu’à 8 canaux, un tempo et peut boucler. Un **effet** sonore (`sfx`) est un court morceau qui ne boucle pas.
**Jouer** (ou Espace) démarre au curseur ; cliquez dans la règle pour le déplacer. **Boucle** répète la lecture. `M` et `S` à côté de chaque
canal le coupent ou le jouent seul. La ligne au-dessus de la liste dit la durée du morceau et le nombre d’octets qu’il occupe dans la
cartouche, et avertit quand le mixage est trop fort et déborde, ou quand les canaux d’un morceau en boucle ont des durées différentes.

### Le piano roll

Le *piano roll* est une grille : le temps vers la droite, la hauteur vers le haut, une barre pour chaque note.

| | |
|---|---|
| cliquer sur un espace vide | ajouter une note de la durée **Note** choisie, sur la **Grille** |
| glisser une note | la déplacer dans le temps et en hauteur |
| glisser son extrémité droite | changer sa durée |
| glisser sur un espace vide | sélectionner les notes dans un cadre ; Maj+clic en ajoute ou en retire une |
| Suppr, Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+A | supprimer, copier, couper, coller au curseur, sélectionner le canal |
| flèches ; Maj+haut ou bas | déplacer la sélection d’un cran de grille ou d’un demi-ton ; d’une octave |
| Ctrl+molette, **+**, **-** | zoom dans le temps |

Un canal dont toutes les notes appartiennent à des instruments à hauteur fixe est montré comme une bande en bas, à la manière d’une percussion.

### MML, MIDI et WAV

L’autre vue montre chaque canal sous la forme de son texte **MML** (Music Macro Language), comme `@lead l8 o5 q7 e g >c< g`. Vous pouvez
y taper ; les erreurs sont affichées sous la ligne, telles que les signale l’analyseur de la bibliothèque C.

Le piano roll modifie des notes, et le MML peut dire plus qu’un piano roll ne peut montrer : des répétitions `[...]4`, des liaisons, des changements de tempo, des durées sonores (gates). La première fois
que vous modifiez un tel canal dans le piano roll, l’éditeur demande avant de le **réécrire**, c’est-à-dire de remplacer le texte du canal par une
forme simple des mêmes notes. Seules les lignes qui changent sont réécrites ; les commentaires et les espaces restent.

Un fichier `.mid` n’a pas besoin d’un `.tone` au préalable : **+** propose *Musique d’un fichier MIDI…*, et un fichier déposé sur la page ou choisi avec **Importer…** devient lui aussi une musique.
**Importer MIDI** transforme un fichier `.mid` en morceaux et en instruments (au plus 64 instruments dans un fichier). Attendez-vous à régler ensuite les volumes et
les instruments. **Exporter en WAV** produit une fois le morceau choisi, dans un fichier stéréo 16 bits à 44100 Hz, dans le projet.
**Texte** ouvre le fichier `.tone` dans l’éditeur de texte ; un clic sur le fichier dans la liste ramène l’éditeur de musique.

Chaque canal MIDI reçoit son propre instrument et, tant que les 8 canaux d’un morceau suffisent, un canal à lui : d’abord la batterie et la
basse, puis les plus chargés. Là où plus de 8 notes sonnent à la fois, les notes intérieures des accords et les petites percussions sont
omises en premier ; l’éditeur le dit, et des commentaires au-dessus du morceau comptent les notes de chaque canal MIDI. Certains fichiers faits
pour Windows 3.x contiennent deux fois le même morceau, sur les canaux 1 à 10 et 13 à 16 ; le second est omis. Là où le
fichier change de tempo, chaque canal reçoit une commande `t` (`t90`), sur la grille des doubles croches ; un lent ritardando peut en donner beaucoup.

## L’éditeur de sons

Un clic sur un fichier `.wav`, `.ogg`, `.mp3`, `.flac`, `.aiff` ou un autre fichier son l’ouvre ; **+** avec un nom en `.wav` crée un dixième de
seconde de silence. Les positions sont des *échantillons* tels que la console les compte : une paire gauche et droite, 44100 par seconde.

Un `.wav` que vous modifiez est enregistré en stéréo 16 bits à 44100 Hz, environ 0,4 seconde après chaque changement. Un fichier d’un autre genre reste tel
qu’il est : l’éditeur vous demande, le résultat devient un nouveau `.wav` à côté, et vous changez le nom dans votre programme.

### Sélectionner et modifier

Faites glisser sur la forme d’onde pour sélectionner ; Maj+clic étend ; un double clic sélectionne tout. Les quatre champs placés dessous donnent la sélection en
secondes et en échantillons. Sans sélection, la plupart des opérations agissent sur le son entier.

| Groupe | Boutons |
|---|---|
| morceaux | **Rogner** (ne garder que la sélection), Supprimer, Couper, Copier, Coller |
| forme | Silence, Fondu d’entrée, Fondu de sortie, Normaliser (échantillon le plus fort à -1 dB), Inverser, Mono |
| extrémités | **Ôter les silences** (coupe ce qui est sous -50 dB aux deux bouts), **Adoucir les bouts** (fondus de 5 ms, contre les clics) |
| niveau et vitesse | **Volume %**, **Vitesse %** (la hauteur change avec elle), **Silence (s)** inséré au curseur |

Touches : Espace joue ou arrête, `+` et `-` zooment, Origine et Fin sautent, les flèches déplacent le curseur (avec Maj elles sélectionnent), Suppr,
Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+Z, Ctrl+Y. La molette zoome ; Maj+molette fait défiler. La ligne du bas montre le format
d’origine, la durée, la taille dans la cartouche (4 octets par échantillon) et le niveau de crête de la sélection.

### L’enregistrement au micro

**Enregistrer** prend le micro et insère ce qu’il entend au curseur (avec une sélection, à son début) ; 5 minutes au plus.
Le navigateur demande d’abord l’autorisation. Il ne donne le micro à une page que dans un *contexte sécurisé* (secure context) : une page en `https://`, ou de
`localhost`. Depuis un serveur en simple `http://`, le bouton vous le dit ([chapitre 8](08-deploying.fr.md)). L’annulation d’écho, la suppression du
bruit et le gain automatique sont désactivés.

### Les points de boucle

**Boucler ici** montre, et copie dans le presse-papiers, le code qui fait de la sélection la partie en boucle du son. Pour les échantillons
1000 à 1999 de `engine.wav` dans un projet en C :

```c
// engine.wav: repeats samples 1000 to 1999 (1000 samples)
// The console goes back to the sample after the loop start, so the start given is one before.
// Give it this sound's number; call it before playing the sound.
#include "audio.h"

void set_loop_engine( int sound )
{
    select_sound( sound );
    set_sound_loop( true );
    set_sound_loop_start( 999 );
    set_sound_loop_end( 1999 );
}
```

Remarquez le 999. La console joue jusqu’à `LoopEnd` inclus, puis continue avec l’échantillon qui **suit** `LoopStart` : la
boucle est longue de `LoopEnd - LoopStart` échantillons. Vous pouvez le voir dans le code de la console (`core/spu.c` de v32sim), qui replie une
position dépassant la fin vers `loopstart + fmod(position - loopstart, loopend - loopstart)`. Le seul cas qui ne peut pas être exprimé
est une boucle à partir de l’échantillon 0 : l’échantillon 0 ne s’entend alors que la première fois. Le code est écrit dans le langage du projet (C,
C#, BASIC, Lua ou assembleur).

## Comment c’est fait

### Un seul module WebAssembly

[`ide/audio/audio.c`](../ide/audio/audio.c) est un fichier C ordinaire qui inclut quatre décodeurs sous forme de source (`dr_wav.h`,
`dr_mp3.h`, `dr_flac.h` de David Reid et `stb_vorbis.c` de Sean Barrett, tous dans le domaine public ou sous MIT-0), et qui est compilé avec
`v32synth.c` du projet v32lua :

```makefile
$(I)/v32sound.js: ide/audio/audio.c $(wildcard ide/audio/*) $(V32LUA)/src/v32synth.c | $(I)
	$(EMCC) -O3 -w -ffp-contract=off -Iide/audio -I$(V32LUA)/inc ... -sFILESYSTEM=0 ... -sEXPORT_NAME=V32SOUND ...
```

Le résultat est un *module WebAssembly*, du code compilé pour la machine virtuelle du navigateur, plus un peu de JavaScript pour le charger
([chapitre 6](06-emscripten.fr.md)). Une *instance* de ce module est comme un processus avec sa propre mémoire plate ; JavaScript ne peut pas
lui passer un pointeur vers ses propres données. [`ide/audio.js`](../ide/audio.js) copie donc l’entrée dans la mémoire du module avec le
`malloc` du module, appelle une fonction C (`_audio_decode`) et recopie les échantillons vers l’extérieur. Les résultats restent dans des tampons statiques jusqu’à
l’appel suivant.

`-ffp-contract=off` empêche le compilateur de fusionner une multiplication et une addition en une seule instruction à l’arrondi différent, pour
que la même source donne les mêmes échantillons où qu’elle soit compilée.

Le côté `.tone` du module a trois points d’entrée : `tone_check` (analyser ; décrire les morceaux en JSON, ou donner la ligne de
l’erreur), `tone_render` (les échantillons d’un morceau) et `tone_midi`. Comme ce sont le `v32synth.c` de v32lua, l’IDE accepte ce que
le compilateur accepte et produit ce que produit `v32tone render` ; [`tests/audio.js`](../tests/audio.js) compare les deux octet par
octet. Le son que le lecteur de la cartouche produit sur le processeur sonore de la console est une seconde implémentation, dont le document de
V32SYNTH indique qu’elle concorde avec ce rendu à quelques unités d’échantillon près.

### Quel décodeur lit quoi

`audio_decode()` regarde les premiers octets, et non le nom du fichier :

| Premiers octets | Décodeur | Ce qu’il couvre |
|---|---|---|
| `RIFF`, `RF64`, `riff`, `RIFX`, `FORM` | dr_wav | WAV, RF64, Wave64, AIFF : PCM de 8 à 64 bits, flottant, A-law, u-law, ADPCM Microsoft et IMA |
| `RIFF` avec la compression `0x55` | dr_mp3 | un flux MP3 enveloppé dans un fichier WAV |
| `OggS` | stb_vorbis | Ogg Vorbis (un fichier Ogg avec de l’Opus est refusé ici) |
| `fLaC` | dr_flac | FLAC |
| `ID3` ou un en-tête de trame MPEG | dr_mp3 | MP3 |

Il répond par un nombre de paires d’échantillons, ou `-1`. Un texte d’erreur vide signifie alors « pas un des miens », et l’appelant essaie
une autre voie.

### Vers 44100 Hz stéréo

Les décodeurs donnent des flottants à la fréquence et au nombre de voies du fichier. Deux étapes suivent. `mix()` replie plus de deux voies en deux
(le centre à 0.7071 des deux côtés, les paires arrière et latérales chacune de son côté). `to_console()` rééchantillonne avec un filtre à *sinus cardinal fenêtré*
(windowed sinc), 16 passages par zéro de chaque côté sous une fenêtre de Blackman, sa fréquence de coupure sous la plus basse des deux fréquences, pour qu’abaisser
la fréquence ne provoque pas de repliement ; à 44100 Hz, il copie. Chaque valeur est ensuite arrondie sur 16 bits et écrêtée.

Un cas ne passe pas par ce module. À la compilation, `sound()` dans [`ide/build.js`](../ide/build.js) prend un WAV PCM de 16,
24 ou 32 bits à 44100 Hz à une ou deux voies échantillon par échantillon, comme le fait `wav2vircon` : il garde les 16 bits de poids fort, et
copie le mono des deux côtés.

### Pourquoi pas le décodeur du navigateur

Les navigateurs ont `decodeAudioData`, qui décode un fichier en flottants. Deux choses le rendent impropre à la construction d’une cartouche. Le
résultat dépend du navigateur : les formats qu’il connaît, le décodeur qu’il emploie, la façon dont il traite le remplissage qu’ajoute un encodeur MP3.
Et il rééchantillonne à la fréquence du *contexte audio* sur lequel il est appelé. Voici la comparaison, faite ici dans Chromium 159 avec un contexte à
44100 Hz, de la voie gauche avec ce que donne `audio.c` pour les mêmes fichiers d’une seconde :

| Fichier | paires d’`audio.c` | paires de Chromium | Échantillons qui diffèrent | Plus grande différence |
|---|---|---|---|---|
| WAV PCM 16 bits, 44100 Hz | 44100 | 44100 | 0 | 0 |
| MP3 | 44100 | 44100 | 62 | 1 |
| Ogg Vorbis | 44100 | 43972 | 3499 | 1 |
| WAV PCM 16 bits, 48000 Hz | 44100 | 44099 | 2576 | 6 |

Les différences sont petites, et elles suffisent : le même projet donnerait une cartouche différente dans un autre navigateur, et une
différente de celle des outils en ligne de commande. Le navigateur n’est utilisé qu’en dernier recours, pour un format que rien d’autre ici
ne lit.

### Le texte fait foi

[`ide/tone.js`](../ide/tone.js) est en deux moitiés. La première ne contient aucune page : des fonctions qui prennent le texte d’un fichier `.tone`
et renvoient un nouveau texte (`setChannel`, `setNotes`, `setKey`, `rename`, `addInstrument`, ...), chacune ne réécrivant que les lignes qu’elle
doit réécrire. L’éditeur détient le texte, l’analyse de nouveau après chaque changement, et son annulation est une pile de textes entiers. Il n’y a
pas de modèle séparé qui pourrait se désaccorder du fichier, et un changement que vous tapez dans une autre vue apparaît dans le piano roll.

Pour dessiner et modifier les notes, cette moitié lit elle-même le MML, en JavaScript : un second analyseur à côté de celui en C. Il travaille en *ticks*
(des valeurs de notes exactes ; une ronde en vaut 322560) et ne convertit en trames que pour l’affichage, pour que des modifications répétées n’accumulent
pas d’erreurs d’arrondi. `tests/tone_page.py` vérifie que ses événements sont égaux à ceux de l’analyseur C.

### Lecture et planification

L’interface **Web Audio** est le système sonore du navigateur : un `AudioContext` est un périphérique audio ouvert avec sa propre horloge, un
`AudioBuffer` est un bloc d’échantillons, et un *nœud source* joue un tampon, connecté à la sortie. Les deux éditeurs calculent d’abord le rendu, puis
remettent un seul tampon au navigateur :

```js
const s = c.createBufferSource(); s.buffer = b;
if (loop) { s.loop = true; s.loopStart = loop[0]; s.loopEnd = loop[1]; }
s.connect(c.destination); s.start(0, at); return s;
```

Le navigateur le joue sur son propre thread ; la page ne fournit pas les échantillons. La position du curseur est calculée à partir de
l’horloge du contexte (`ctx.currentTime` moins l’instant du départ). Un morceau en boucle est rendu deux fois de suite et c’est la seconde passe qui est
répétée, pour que les queues des notes se prolongent par-dessus le point de boucle comme sur la console. Quand vous modifiez pendant la lecture,
`rerender()` recalcule le rendu après 180 ms et échange le tampon à la position courante.

Les navigateurs gardent une page silencieuse tant que l’utilisateur n’y a pas cliqué ou tapé ; un contexte `suspended` est donc repris sur un clic.

### Dessiner la forme d’onde

Un canvas ([chapitre 13](13-textures.fr.md#les-couches-de-canvas)) est repeint avec une ligne verticale par colonne de pixels, de la plus petite à
la plus grande valeur des échantillons de cette colonne. Lire des millions d’échantillons à chaque réaffichage serait trop lent ; `build()` dans
[`ide/wave.js`](../ide/wave.js) tient donc une *pyramide* : le minimum et le maximum de chaque bloc de 64, 512, 4096 et 32768 échantillons.
`range()` couvre une colonne avec les plus gros blocs qui y tiennent. Une modification ne reconstruit que les blocs qu’elle a touchés. Au-delà d’un
échantillon par pixel de zoom, les échantillons sont reliés par des lignes, et plus loin encore chacun reçoit un point.

Les échantillons résident dans un seul `Int16Array` (gauche, droite, gauche, ...). Les opérations sont des fonctions pures qui renvoient de nouveaux tableaux ; l’annulation conserve
le tronçon remplacé (au plus 100 étapes ou 200 millions d’octets).

L’enregistrement utilise `getUserMedia` pour le flux du micro et un **AudioWorklet**, un petit script qui s’exécute sur le thread audio
et renvoie chaque bloc d’entrée à la page. Là où ce n’est pas possible, une interface plus ancienne (`ScriptProcessor`) est utilisée.
La prise est rééchantillonnée si le périphérique tourne à une autre fréquence.

## Le fichier VSND

| Décalage | Taille | Contenu |
|---|---|---|
| 0 | 8 | `V32-VSND` |
| 8 | 4 | nombre de paires d’échantillons, 32 bits petit-boutiste |
| 12 | 4 x paires | gauche, droite : 16 bits signés petit-boutistes chacun |

Voici le début d’une seconde d’un son à 440 Hz, tel que le constructeur l’empaquette :

```text
5633322d56534e4444ac000000000000
b500b500690169011d021d02 ...
```
Un fichier `.vsnd` du projet va dans la cartouche tel quel. L’éditeur de sons l’ouvre et l’enregistre de nouveau en `.vsnd`.


`0x0000ac44` vaut 44100. La première paire est silencieuse, la suivante vaut 181 des deux côtés. Il n’y a aucune information de boucle dans le fichier : les points
de boucle sont réglés par le programme, à travers les ports du processeur sonore.

## Étude de cas, une longueur fausse dans un en-tête

L’ADPCM stocke le son par blocs, et le dernier bloc n’est d’ordinaire que partiellement du son. Un fichier WAV porte donc un bloc `fact`
avec le vrai nombre d’échantillons. Certains programmes y écrivent un nombre faux ; pour la stéréo, la moitié. `tests/sounds.sh` fabrique un
tel fichier, `ima_wrongfact.wav` : une seconde d’IMA ADPCM stéréo avec `fact` retouché à 22050.

Un petit programme qui l’ouvre avec `dr_wav.h` seul annonce :

```text
totalPCMFrameCount 22050
frames read: 22050
```

dr_wav croit l’en-tête, et la moitié du son disparaît sans aucune erreur. La correction est dans `audio_decode()`, après
`drwav_init_memory`. Elle calcule combien d’échantillons les blocs du bloc de données peuvent contenir, et n’accepte le nombre de l’en-tête que s’il
se termine dans le dernier bloc, comme le fait FFmpeg :

```c
int each = w.translatedFormatTag == 0x11 ? (w.fmt.blockAlign - 4 * channels) * 2 / channels + 1 : ...
...
if (w.totalPCMFrameCount > whole || w.totalPCMFrameCount + each <= whole) w.totalPCMFrameCount = whole;
```

Pour le fichier de test, le bloc fait 1024 octets, `each` vaut 1017 et il y a 44 blocs : `whole` vaut 44748. 22050 est loin hors du
dernier bloc ; c’est donc 44748 qui est utilisé : la seconde entière, plus le remplissage du dernier bloc, puisque la vraie longueur (44100) n’est plus
connue.

La leçon pour un décodeur de votre cru : une longueur dans un en-tête est une affirmation. Confrontez-la à la taille des données, et fabriquez un fichier
de test qui ment. Un cas voisin se trouve quelques lignes plus bas : un programme qui écrit du WAV dans un tube ne peut pas revenir en arrière pour inscrire la
longueur ; le décodeur lit donc morceau par morceau jusqu’à épuisement, au lieu d’allouer ce que dit l’en-tête.

## Les autres formats, media.js

L’Opus, le M4A/AAC, le Windows Media, l’AU et le VOC sont lus par **MEDIAtoVIRCON**, compilé en WebAssembly avec des parties de FFmpeg (LGPL),
dans le fichier `media.js`. Il est facultatif à la compilation (`FFMPEG_WEB` et `MEDIACONV`,
[chapitre 10](10-the-ide.fr.md)), et une page ne le charge que lorsqu’un fichier en a besoin. Dans l’éditeur de sons, `sounds()` dans `ide/ide.js`
enveloppe `decode` : si `audio.c` ne connaît pas le format, il demande au worker de l’IDE de convertir le fichier en `VSND`. Sans
`media.js`, `decodeAudioData` est essayé ; un échec dit de quel genre de fichier il semble s’agir (y compris quand c’est une page web ou un pointeur Git
LFS enregistré sous le nom d’un son).

## Ajouter un décodeur

Supposons un format que ni `audio.c` ni MEDIAtoVIRCON ne lisent. Si FFmpeg le lit, la voie la moins coûteuse est de l’activer dans
`tools/ffmpeg-web.sh` et de vérifier que MEDIAtoVIRCON l’accepte. Pour un décodeur dans `audio.c` :

| Fichier | Ce qu’il faut faire |
|---|---|
| `ide/audio/` | ajouter la source du décodeur ; préférez un seul fichier, sans dépendances, sous une licence compatible avec BSD |
| `ide/audio/audio.c` | l’inclure ; ajouter dans `audio_decode()` une branche qui reconnaît le fichier à ses premiers octets et renseigne `f` (flottants entrelacés), `n`, `channels`, `rate` et `kind`. Le mixage et le rééchantillonnage suivent d’eux-mêmes |
| `ide/audio.js` | un nouveau message d’erreur va dans `said()`, pour qu’il puisse être traduit |
| `ide/build.js` | ajouter l’extension à la liste des genres de sons dans `build()` (là où `resources(def.sounds, ...)` est appelé) et au motif dans `conversions()` ; `soundKind()` nomme les fichiers refusés |
| `ide/ide.js` | l’ajouter au motif `opaque` (pas un fichier texte) et à `studios.wave.files` (s’ouvre dans l’éditeur de sons) |
| `tests/sounds.sh`, `tests/audio.js` | fabriquer un fichier du format, et un qui doit être refusé ; vérifier la durée, le niveau et le bruit |

`make ide` reconstruit `v32sound.js` quand quoi que ce soit change dans `ide/audio/`. Ensuite :

```sh
sh tests/sounds.sh /tmp/sounds          # nécessite ffmpeg
node tests/audio.js build/ide /tmp/sounds ../v32lua
```

```text
ok    ima.wav: WAV 4 bit IMA ADPCM, 44100 Hz, 44100 samples, level 4082, rest 19.4
ok    ima_wrongfact.wav: WAV 4 bit IMA ADPCM, 44100 Hz, 44748 samples, level 2886, rest 13.5
ok    mp3_in.wav: MP3, 44100 Hz, 46080 samples, level 3891, rest 1.3
ok    t.ogg: Ogg Vorbis, 44100 Hz, 44100 samples, level 4119, rest 23.8
ok    t.opus: refused ()
...
ok    tone: theme as v32tone renders it (14.6 s, in 99 ms)
```

`level` est la force du son à 440 Hz qui a été trouvé, `rest` ce qu’il y a d’autre dans le signal.

## Essayez

1. Créez `tunes.tone` avec **+**, jouez le morceau `theme`, puis ajoutez une note dans le piano roll. Ouvrez **Texte** : seul le canal que vous avez
   modifié a changé (et l’éditeur a d’abord demandé, parce que ce canal utilise `q`).
2. Fabriquez les fichiers son avec `sh tests/sounds.sh /tmp/sounds` et déposez `ima_wrongfact.wav` sur l’IDE. L’éditeur de sons annonce
   de l’IMA ADPCM, et une durée de 1,015 s, 44748 échantillons.
3. Dans ce fichier, tapez 1000 dans **1er échant.** et 1999 dans **Dern. échant.**, puis appuyez sur **Boucler ici**. Le code contient 999 et 1999.
4. Cochez **Boucle** et jouez cette sélection, puis déplacez sa fin. La boucle suit.
5. Déposez `t.opus` du même dossier sur l’IDE, une fois avec `media.js` à côté de `ide.js` et une fois sans. Avec lui, le son
   s’ouvre par MEDIAtoVIRCON ; sans lui, on interroge le navigateur, et l’éditeur dit « Lu par le navigateur » s’il y arrive.

Précédent : [L’éditeur de textures et les images](13-textures.fr.md) · [Sommaire](README.fr.md) · Suivant : [Le débogueur](15-the-debugger.fr.md)
