[English](08-deploying.md) | [Español](08-deploying.es.md) | **Français**

# 8. Le déployer sur un serveur

Ce chapitre met l’émulateur et l’IDE sur un serveur pour une classe : quels fichiers copier, une page pour la cartouche de chaque étudiant
et pour chaque devoir, des configurations nginx et Apache complètes, et ce que les règles du navigateur (origines, mise en cache,
contextes sécurisés, Content-Security-Policy) exigent du serveur. Il n’y a aucun programme serveur à exécuter. Le serveur web distribue
des fichiers, et tout le reste se passe dans le navigateur du visiteur.

Les commandes supposent que vous avez compilé les fichiers web comme au [chapitre 7](07-building-for-the-web.fr.md). La référence des attributs dans
[docs/WEB.md](../docs/WEB.fr.md) et [docs/IDE.md](../docs/IDE.fr.md) est la forme abrégée de certaines parties de ce chapitre.

## Sommaire

- [Ce qui va sur le serveur](#ce-qui-va-sur-le-serveur)
  - [La disposition](#la-disposition)
  - [Installer et mettre à jour](#installer-et-mettre-à-jour)
- [Une page pour une cartouche](#une-page-pour-une-cartouche)
  - [Tous les attributs data-](#tous-les-attributs-data-)
  - [Exemples de pages](#exemples-de-pages)
- [Une page pour un devoir dans l’IDE](#une-page-pour-un-devoir-dans-lide)
- [Écrire des pages avec v32page.py](#écrire-des-pages-avec-v32pagepy)
  - [Une page pour la cartouche de chaque étudiant](#une-page-pour-la-cartouche-de-chaque-étudiant)
- [Le serveur web](#le-serveur-web)
  - [nginx](#nginx)
  - [Apache](#apache)
  - [Les permissions](#les-permissions)
  - [Les types MIME](#les-types-mime)
- [La mise en cache](#la-mise-en-cache)
- [La compression](#la-compression)
- [HTTPS et les contextes sécurisés](#https-et-les-contextes-sécurisés)
- [Content-Security-Policy](#content-security-policy)
- [Des pages et un émulateur sur des hôtes différents](#des-pages-et-un-émulateur-sur-des-hôtes-différents)
- [GitHub Pages](#github-pages)
  - [Celui de v32emu](#celui-de-v32emu)
  - [Un autre dépôt](#un-autre-dépôt)
  - [Une adresse pour tous](#une-adresse-pour-tous)
  - [Le site de v32ref](#le-site-de-v32ref)
- [Ce qui est stocké, et où](#ce-qui-est-stocké-et-où)
  - [Des cartes qui s’écrasent l’une l’autre](#des-cartes-qui-sécrasent-lune-lautre)
  - [Les pages de plusieurs personnes sur une même origine](#les-pages-de-plusieurs-personnes-sur-une-même-origine)
- [La charge du serveur](#la-charge-du-serveur)
- [À vous d’essayer](#à-vous-dessayer)

## Ce qui va sur le serveur

| Fichier dans `build/web/` | Quoi | Nécessaire |
|---|---|---|
| `embed.js` | l’émulateur : WebAssembly, commandes de la page, feuille de style et StubBios en un seul script | toujours |
| `ide.js` | l’IDE avec ses compilateurs ; il charge `embed.js` depuis son propre dossier | pour l’IDE |
| `media.js` | MEDIAtoVIRCON, chargé quand un projet a besoin d’un format d’image ou de son rare | facultatif, à côté de `ide.js` |
| `index.html` | une simple page d’émulateur ; l’adresse peut nommer la cartouche (`?cart=...`) | facultatif |
| `ide.html` | une simple page d’IDE | facultatif |
| `v32emu.html`, `v32ide.html` | la même chose avec tout dans un seul fichier, à distribuer | pas sur le serveur |

`tools/v32page.py` vaut aussi la peine d’être copié : il ne lui faut que python3, et il trouve un `embed.js` dans son propre répertoire.

`v32emu-headless.js`, dans le même répertoire, est pour Node sur votre propre machine ([chapitre 7](07-building-for-the-web.fr.md)), pas
pour le serveur.

### La disposition

Le reste du chapitre utilise celle-ci, sur une machine partagée où chaque utilisateur a un `public_html` :

```text
/srv/www/v32emu -> v32emu-20261224-044040/     une copie pour tout le monde
/srv/www/v32emu-20261224-044040/               embed.js ide.js media.js index.html ide.html v32page.py
/home/ann/public_html/lab3/index.html          une page de 5 lignes
/home/ann/public_html/lab3/game.v32            la cartouche d’Ann
```

servie sous `https://lab46.example.edu/v32emu/embed.js` et `https://lab46.example.edu/~ann/lab3/`.

Deux règles du navigateur expliquent la plupart de ce qui suit. La première : un nom relatif dans une page est résolu par rapport à
l’adresse de la **page**, comme un chemin relatif l’est par rapport au répertoire courant. `data-cart="game.v32"` est le fichier à côté de la
page, d’où que vienne `embed.js`. La seconde : le navigateur classe tout ce qu’il stocke, et une bonne part de ce qu’il permet,
par **origine**, c’est-à-dire le triplet schéma, hôte et port (`https://lab46.example.edu:443`). `/~ann/` et `/~bob/` sont
la même origine. C’est ce qu’un navigateur a de plus proche d’un identifiant d’utilisateur, et il est par serveur, pas par personne
([chapitre 5](05-the-browser-as-a-platform.fr.md)).

### Installer et mettre à jour

Une nouvelle version doit remplacer l’ancienne d’un bloc : `ide.js`, `embed.js` et `media.js` sont chargés à des moments différents
et vont ensemble. Installez dans un nouveau répertoire et déplacez un lien symbolique :

```sh
#!/bin/sh -e
# install-v32emu.sh SOURCE_TREE WEBROOT : un nouveau répertoire à part, puis le lien v32emu y est déplacé
src=$1 root=$2
new=$root/v32emu-$(date +%Y%m%d-%H%M%S)
mkdir -p "$new"
for f in embed.js ide.js media.js index.html ide.html; do
    [ -f "$src/build/web/$f" ] || continue                  # ide.js et media.js : seulement s'ils sont compilés
    install -m 644 "$src/build/web/$f" "$new/"
    gzip -9 -k "$new/$f"
    brotli -q 11 -k "$new/$f"
done
install -m 755 "$src/tools/v32page.py" "$new/"
sed -n 's/.*VERSION "\(.*\)".*/\1/p' "$src/host/version.h" > "$new/VERSION"
ln -s "${new##*/}" "$root/v32emu.next"
mv -T "$root/v32emu.next" "$root/v32emu"
```

```sh
$ sudo sh install-v32emu.sh ~/src/v32emu /srv/www
$ cat /srv/www/v32emu/VERSION
20261224-dev
```

`mv -T` renomme le nouveau lien par-dessus l’ancien en une seule étape. La première fois, `/srv/www/v32emu` ne doit pas exister comme un vrai
répertoire. Le fichier `VERSION` est là parce que la page en cours d’exécution ne montre pas sa version.

Ce qu’une mise à jour dérange et ne dérange pas :

- Une page ouverte garde le code qu’elle a chargé. Le chargement suivant obtient le nouveau, pourvu que la mise en cache soit réglée comme
  [ci-dessous](#la-mise-en-cache).
- Les pages qui disent `/v32emu/embed.js` suivent le lien. Une page qui ne doit pas changer sous les yeux de ses lecteurs, un examen par
  exemple, peut nommer le répertoire daté : `<script src="/v32emu-20261224-044040/embed.js"></script>` (donnez à ce
  répertoire la même configuration).
- Les cartes mémoire, les disques et les projets de l’IDE sont dans les navigateurs des visiteurs et sont classés par l’adresse de la **page**, pas par celle de
  l’émulateur. Mettre à jour l’émulateur les laisse en place. Renommer le dossier où se trouve une page, ou changer le nom d’hôte ou passer de `http`
  à `https`, les rend invisibles : ils sont toujours là, sous l’ancien nom.

Gardez quelques anciens répertoires, et refaites pointer le lien en arrière si une nouvelle version est mauvaise.

## Une page pour une cartouche

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Project 3</title>
<div data-v32emu data-cart="game.v32"></div>
<script src="/v32emu/embed.js"></script>
```

`<div>` est une boîte vide, et `<script src>` charge un programme et l’exécute à cet endroit de la page. Le programme cherche
la boîte marquée `data-v32emu` et y construit l’écran et les boutons. Les attributs dont le nom commence par `data-` sont
réservés par HTML à l’usage propre d’une page : ce sont les options de ligne de commande de ce programme. Il y a un émulateur par page.

### Tous les attributs data-

| Attribut | Signification |
|---|---|
| `data-v32emu` | marque la boîte |
| `data-cart="FILE"` | la cartouche à exécuter. La page n’en ouvre alors pas d’autres, sauf si `open` figure parmi les fonctions |
| `data-features="LIST"` | seulement celles-ci ; avec `-` devant chaque nom (`-panel,-trace`), toutes sauf celles-là |
| `data-bios="FILE"` | un BIOS autre que StubBios |
| `data-card="FILE"` | la carte mémoire de départ, la première fois |
| `data-fixed-rng[="N"]` | les mêmes nombres aléatoires (graine N, sinon 1) et la même horloge à chaque exécution |
| `data-host-math` | instructions flottantes comme les calcule l’ordinateur du visiteur |
| `data-turbo` | jusqu’à 500000 cycles par trame, le double de la console |
| `data-keyboard="N"`, `data-mouse="N"` | le clavier est un v32kbd, la souris un v32mouse, sur la manette N, de 1 à 4 (sans numéro : 3 et 4) |
| `data-dev-0="SPEC"` à `data-dev-3` | ce qu’il y a sur ce canal v32dev : `storage:FILE[,bytes][,ro][,sector=N]`, `storage:NAME,create=SECTORS`, `serial:host`, `serial:echo` |
| `data-debug="FILES"` | les fichiers que lit le débogueur, à côté de la page, séparés par des virgules |
| `data-play[="TEXT"]` | d’abord un bouton Jouer, avec le logo V32, le titre et la version de v32emu |
| `data-picture="FILE"` | avec `data-play` : une image du jeu, estompée derrière le bouton |
| `data-storage="NAME"` | où sont conservés les cartes, les disques et le BIOS : les pages de même nom les partagent. Sans lui, chaque dossier a les siens |
| `data-whole` | l’émulateur remplit la page et fixe le titre de la page |
| `data-title="TEXT"` | ce titre |
| `data-lang="LL"` | `en`, `es` ou `fr`, sans le menu des langues ([chapitre 18](18-translating.fr.md)) |
| `data-options` | l’adresse peut aussi définir tous ceux-ci : `?cart=game.v32&features=-panel` |

Les fonctions : `open`, `reload`, `restart`, `panel` (panneau de débogage, pause, pas à pas), `random`, `trace`, `fullscreen`,
`sound` (le bouton Muet), `card` (l’enregistrer et la charger comme fichier), `devices`, `debugger`, `status` (images par seconde),
`pad` (la manette à l’écran des écrans tactiles), `language` (le menu). En omettre une retire son bouton et sa touche.

> [!WARNING]
> Les fonctions mettent de l’ordre dans une page ; elles ne sont pas un verrou. Quiconque peut atteindre la page peut l’enregistrer, la modifier, ou télécharger la
> cartouche et l’exécuter ailleurs.

### Exemples de pages

Chacune est les cinq lignes ci-dessus avec un autre `<div>`.

```html
<!-- seulement Redémarrer, Plein écran et Muet -->
<div data-v32emu data-cart="game.v32" data-features="restart,fullscreen,sound"></div>

<!-- tout sauf les outils qui montrent l'intérieur du programme -->
<div data-v32emu data-cart="game.v32" data-features="-panel,-trace,-debugger"></div>

<!-- un disque qui démarre comme root.img, et un terminal sous l'image -->
<div data-v32emu data-cart="shell.v32" data-dev-0="storage:root.img" data-dev-1="serial:host"></div>

<!-- un programme qui lit le clavier et la souris (v32io) -->
<div data-v32emu data-cart="editor.v32" data-keyboard="3" data-mouse="4"></div>

<!-- travail noté : chaque exécution voit les mêmes nombres aléatoires et la même date -->
<div data-v32emu data-cart="game.v32" data-fixed-rng="1234"></div>

<!-- lignes de source et noms dans le débogueur -->
<div data-v32emu data-cart="game.v32"
     data-debug="obj/game.vbin.debug,obj/game.asm.debug,obj/game.vbin.sym,obj/game.vbin.vars,main.c"></div>

<!-- un bouton d'abord, pour qu'on entende le BIOS -->
<div data-v32emu data-cart="game.v32" data-play="Start the lab"></div>

<!-- le BIOS officiel, une carte mémoire préparée, et un tiroir à part -->
<div data-v32emu data-cart="game.v32" data-bios="StandardBios.v32" data-card="start.memc" data-storage="lab3-ann"></div>

<!-- en espagnol, remplissant la fenêtre -->
<div data-v32emu data-cart="game.v32" data-lang="es" data-whole data-title="Lab 3"></div>
```

Avec `data-fixed-rng`, une cartouche d’essai qui affiche un nombre tiré d’un générateur initialisé avec l’heure a dessiné la même
image au cours de deux visites séparées ; sans lui, les deux visites différaient.

Un disque sans `ro` est copié dans le navigateur à la première visite et appartient ensuite au visiteur : publier un nouveau
`root.img` ne change rien pour ceux qui sont déjà venus. Avec `ro`, c’est toujours le fichier actuel de la page.
Il en va de même de `data-card` : utilisé seulement quand ce navigateur n’a pas encore de carte pour la cartouche.

`data-debug` publie ce qu’il nomme. Un fichier source qui y est cité peut être lu par quiconque peut lire la page.

## Une page pour un devoir dans l’IDE

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Lab 3</title>
<body style="margin:0">
<div data-v32ide data-project="lab3" data-files="main.c,ball.png,bounce.wav"></div>
<script src="/v32emu/ide.js"></script>
```

À la première visite, les fichiers énumérés sont pris à côté de la page et stockés dans le navigateur du visiteur comme le projet
`lab3`. Ensuite, c’est la copie du visiteur qui est ouverte, et vos fichiers ne sont plus relus. Pour distribuer un fichier de départ
corrigé, donnez un nouveau nom au projet (`lab3b`), ou dites aux étudiants de supprimer le projet (Options) et de recharger.

| Attribut | Signification |
|---|---|
| `data-project="NAME"`, `data-files="LIST"` | le projet de départ |
| `data-stock` | ce projet est compilé dans le dialecte du compilateur d’origine |
| `data-storage="NAME"` | les pages de même nom partagent leurs projets, au lieu de celles du même dossier |
| `data-features="LIST"` | les commandes de l’émulateur ; la valeur par défaut est `-open,-reload`, et une valeur la remplace |
| `data-bios="FILE"`, `data-fixed-rng[="N"]`, `data-lang="LL"` | comme pour l’émulateur |

Une page peut aussi omettre des langages, des débuts, des boutons, des éditeurs et des options, figer des options du compilateur et
verrouiller des fichiers donnés (`data-languages`, `data-templates`, `data-actions`, `data-editors`, `data-options`,
`data-defaults`, `data-fixed`, `data-readonly`). Le [chapitre 21](21-configuring-the-ide.fr.md) les présente tous, avec des pages
complètes pour une classe. Un `ide.js` avec moins de langages est plus petit : `make ide LANGS="c asm"` a donné 2,7 Mo au lieu de
4,2 Mo.

Les projets vivent dans le navigateur d’un seul ordinateur. Un étudiant qui passe d’une machine de la salle à un portable repart de zéro à moins
d’**Exporter** le projet et de l’**Importer** là-bas. Dites-le dans l’énoncé. Le [chapitre 10](10-the-ide.fr.md) traite
du travail dans l’IDE.

## Écrire des pages avec v32page.py

```sh
$ python3 v32page.py game.v32 --server /v32emu
wrote game.html (0 KB)
$ python3 v32page.py game.v32 -o one.html
wrote one.html (3510 KB)
```

La taille de votre `one.html` différera selon la version compilée et la cartouche.

| Mode | Commande | Résultat | S’ouvre depuis le disque |
|---|---|---|---|
| tout en un | `v32page.py game.v32` | `game.html` avec l’émulateur, la cartouche, la carte et le BIOS à l’intérieur | oui |
| petit | `... --server /v32emu` | une page qui charge le `embed.js` du serveur, et la cartouche à côté d’elle | non |
| petit, cartouche en script | `... --server https://HOST/v32emu --js` | aussi `game.v32.js`, la cartouche sous forme de script à côté de la page | oui |
| sans cartouche | `v32page.py` | `v32emu.html`, une page d’émulateur avec tout à l’intérieur | oui |

Une page ouverte depuis le disque (`file://`) peut charger un script de n’importe où mais ne peut pas lire les fichiers voisins : c’est pourquoi
`--js` existe. Il enveloppe chaque fichier en base64 dans un script qui l’affecte à une variable, que l’émulateur consulte
avant d’interroger le serveur. `--server` avec un chemin (`/v32emu`) n’a de sens que sur le serveur ; depuis le disque, il faut
l’adresse `https://` complète.

Les autres options définissent les attributs de mêmes noms : `--features LIST` (écrivez `--features=-panel,-trace` avec le `=`,
sinon le `-` est pris pour une option), `--bios`, `--card`, `--keyboard N`, `--mouse N`, `--dev N=SPEC` (le fichier d’un
`storage:` va là où va la cartouche), `--fixed-rng N`, `--play`, `--picture FILE`, `--title`, `--lang`, et `-o PAGE.html`.
`--embed FILE` désigne le `embed.js` à mettre à l’intérieur quand il n’est ni à côté du script ni dans `../build/web`.

`--debug` rassemble `NAME.*.debug`, `.vars` et `.sym` et tous les fichiers `.c`, `.h`, `.asm` et `.lua` du répertoire même de la
cartouche et de son sous-répertoire `obj/`. Si votre cartouche est dans `bin/` et que `obj/` est à côté de `bin/`, il n’y trouve
rien ; copiez la cartouche un niveau plus haut, ou écrivez `data-debug` vous-même.

Pour un étudiant qui compile sur sa propre machine et veut ouvrir la page d’un double-clic :

```makefile
EMU ?= https://lab46.example.edu/v32emu

game.html: game.v32
	python3 v32page.py game.v32 --server $(EMU) --js -o $@
```

### Une page pour la cartouche de chaque étudiant

Rassemblez les cartouches rendues, un répertoire par étudiant, et laissez make écrire les pages et leur liste :

```makefile
V32PAGE ?= /srv/www/v32emu/v32page.py
SERVER  ?= /v32emu
CARTS   := $(wildcard */game.v32)
PAGES   := $(CARTS:/game.v32=/index.html)

all: $(PAGES) index.html

%/index.html: %/game.v32 $(V32PAGE)
	python3 -I $(V32PAGE) $< --server $(SERVER) --title "Lab 3: $*" -o $@

index.html: $(PAGES)
	{ echo '<!DOCTYPE html><meta charset="utf-8"><title>Lab 3</title><h1>Lab 3</h1><ul>'; \
	  for s in $(sort $(patsubst %/game.v32,%,$(CARTS))); do echo "<li><a href=\"$$s/index.html\">$$s</a></li>"; done; \
	  echo '</ul>'; } > $@

.PHONY: all
```

```sh
$ ls *
ann:
game.v32
bob:
game.v32
$ make
python3 -I /srv/www/v32emu/v32page.py ann/game.v32 --server /v32emu --title "Lab 3: ann" -o ann/index.html
wrote ann/index.html (0 KB)
python3 -I /srv/www/v32emu/v32page.py bob/game.v32 --server /v32emu --title "Lab 3: bob" -o bob/index.html
wrote bob/index.html (0 KB)
...
$ make
make: Nothing to be done for 'all'.
```

Un répertoire par étudiant donne aussi à chaque cartouche ses propres cartes mémoire, ce qui [compte](#des-cartes-qui-sécrasent-lune-lautre).
Ces pages sont écrites par vous ; aucun HTML d’un étudiant ne s’exécute donc quand vous notez.

## Le serveur web

Les deux configurations ci-dessous servent `/v32emu/` et `/~user/`, redirigent `http` vers `https`, règlent la mise en cache et la compression, et
envoient une Content-Security-Policy pour vos propres pages. Remplacez le nom d’hôte et les chemins des certificats.

> [!NOTE]
> Ce qui a été testé, sur Ubuntu 24.04 avec nginx 1.24 et Apache 2.4.58 : les deux configurations avec un certificat
> autosigné et curl (en-têtes, compression, revalidation, les redirections, les permissions refusées), et dans Chromium à travers
> un port d’écoute supplémentaire en HTTP simple sur `localhost` (une page de cartouche, une page `~user`, une compilation dans l’IDE). Les ports, chemins et
> certificats ont été changés pour le test, le `UserDir` d’Apache a été donné comme un motif de répertoire au lieu de `public_html`,
> et ses modules ont été chargés par un `apache2.conf` de test, pas avec `a2enmod`. Un certificat d’une véritable autorité et
> les autres distributions n’ont pas été testés.

### nginx

Brotli est un paquet séparé (`libnginx-mod-http-brotli-filter` et `libnginx-mod-http-brotli-static` sur Ubuntu).
Sans lui, supprimez les lignes `brotli`.

```nginx
# /etc/nginx/sites-available/lab46
map "" $v32_csp {          # une constante, écrite une seule fois
    default "default-src 'none'; script-src 'self' 'wasm-unsafe-eval' blob:; style-src 'unsafe-inline'; worker-src blob:; connect-src 'self'; img-src 'self' blob:";
}

server {
    listen 80;
    server_name lab46.example.edu;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;                # nginx 1.25 et suivants préfèrent : listen 443 ssl; http2 on;
    server_name lab46.example.edu;
    ssl_certificate     /etc/ssl/certs/lab46.pem;
    ssl_certificate_key /etc/ssl/private/lab46.key;

    root /srv/www;
    index index.html;

    gzip on;
    gzip_vary on;
    gzip_types application/javascript text/css application/octet-stream;
    brotli on;
    brotli_comp_level 5;
    brotli_types application/javascript text/css application/octet-stream;

    # l'émulateur et l'IDE
    location ^~ /v32emu/ {
        gzip_static on;                  # envoyer embed.js.gz et embed.js.br tels quels
        brotli_static on;
        add_header Cache-Control "no-cache";
        add_header X-Content-Type-Options "nosniff";
        add_header Content-Security-Policy $v32_csp;
    }

    # ~user/public_html
    location ~ ^/~(?<who>[a-z_][a-z0-9_-]*)(?<rest>/.*)?$ {
        alias /home/$who/public_html$rest;
        disable_symlinks if_not_owner from=/home/$who/public_html;
        add_header Cache-Control "no-cache";
        add_header X-Content-Type-Options "nosniff";
        # add_header Content-Security-Policy $v32_csp;    # voyez le texte avant d'activer ceci
    }
}
```

`disable_symlinks` empêche un utilisateur de publier le fichier de quelqu’un d’autre par un lien. nginx n’a pas de `.htaccess` : les utilisateurs
ne peuvent rien changer à tout cela. Dans nginx, un `add_header` à l’intérieur d’un `location` remplace tous les `add_header` des niveaux supérieurs,
et c’est pourquoi chaque location énumère tous les siens.

### Apache

```sh
$ sudo a2enmod ssl headers brotli deflate userdir
$ sudo a2ensite lab46
$ sudo apache2ctl configtest && sudo systemctl reload apache2
```

```text
# /etc/apache2/sites-available/lab46.conf
<VirtualHost *:80>
    ServerName lab46.example.edu
    Redirect permanent / https://lab46.example.edu/
</VirtualHost>

<VirtualHost *:443>
    ServerName lab46.example.edu
    SSLEngine on
    SSLCertificateFile    /etc/ssl/certs/lab46.pem
    SSLCertificateKeyFile /etc/ssl/private/lab46.key
    DocumentRoot /srv/www

    AddType application/octet-stream .v32 .memc .img
    AddOutputFilterByType BROTLI_COMPRESS;DEFLATE text/html text/css text/javascript application/javascript application/octet-stream

    # une copie compressée a son propre ETag ("...-br") ; que le serveur lui réponde quand même 304
    RequestHeader edit "If-None-Match" '^"(.*)-(br|gzip)"$' '"$1-$2", "$1"'

    <Directory /srv/www>
        Require all granted
        Options -Indexes +FollowSymLinks
    </Directory>

    UserDir public_html
    UserDir disabled root
    <Directory /home/*/public_html>
        Require all granted
        Options SymLinksIfOwnerMatch
        AllowOverride FileInfo
    </Directory>

    <LocationMatch "^/(v32emu|~[^/]+)(/|$)">
        Header set Cache-Control "no-cache"
        Header set X-Content-Type-Options "nosniff"
    </LocationMatch>
    <Location /v32emu/>
        Header set Content-Security-Policy "default-src 'none'; script-src 'self' 'wasm-unsafe-eval' blob:; style-src 'unsafe-inline'; worker-src blob:; connect-src 'self'; img-src 'self' blob:"
    </Location>
</VirtualHost>
```

La ligne `RequestHeader` n’est pas de la décoration. Apache 2.4.58 ajoute `-br` ou `-gzip` à l’ETag de ce qu’il compresse et
ensuite ne reconnaît pas cette étiquette quand le navigateur la renvoie : sans la ligne, une revalidation de `embed.js` renvoyait
200 et la totalité des 1,1 Mo ; avec elle, 304 et rien.

Cette configuration compresse à la volée et ignore les fichiers `.br` et `.gz` du script d’installation.

Avec `AllowOverride FileInfo`, le `.htaccess` d’un utilisateur peut définir des types et des en-têtes (`AddType`, `Header`). Les lignes `Options` sont
refusées, avec une erreur 500 pour tout le répertoire. Les en-têtes définis dans un `LocationMatch` du serveur l’emportent sur ceux du
`.htaccess` ; le `Cache-Control` d’un utilisateur n’y a donc aucun effet.

### Les permissions

L’utilisateur du serveur (`www-data` sur Debian et Ubuntu) a besoin de la permission de traverser chaque répertoire du chemin et de la permission
de lire le fichier :

```sh
$ chmod 711 ~               # traverser, pas lister
$ chmod 755 ~/public_html ~/public_html/lab3
$ chmod 644 ~/public_html/lab3/*
```

Un mauvais mode donne **403**, que l’émulateur affiche comme « Impossible de charger game.v32 ». Une cartouche copiée depuis un répertoire
avec `umask 077` en est la cause habituelle. Lisez d’abord le journal d’erreurs du serveur.

### Les types MIME

Un serveur web n’a pas de types de fichiers à envoyer de lui-même ; il devine un `Content-Type` d’après le nom, et le navigateur croit
l’en-tête, pas le nom.

| Nom | Type | Pourquoi c’est important |
|---|---|---|
| `.js` | `application/javascript` ou `text/javascript` | avec `nosniff`, un script d’un autre type est refusé. Les tables d’origine des deux serveurs l’ont |
| `.html` | `text/html` | |
| `.v32`, `.memc`, `.img`, fichiers de débogage | `application/octet-stream` | l’émulateur lit des octets et ne s’en soucie pas ; le type décide s’ils sont compressés |

Il n’y a pas de fichier `.wasm` à configurer : le WebAssembly est à l’intérieur d’`embed.js` et d’`ide.js`.

## La mise en cache

Un navigateur garde ce qu’il a obtenu. Sans instructions, il peut continuer à utiliser un script pendant un moment sans rien demander, en devinant
d’après l’âge du fichier, et une page exécute alors le `embed.js` de la semaine dernière après que vous l’avez mis à jour.

`Cache-Control: no-cache` ne veut pas dire « ne mets pas en cache ». Il veut dire : garde-le, mais demande au serveur avant chaque utilisation. Le
navigateur envoie l’ETag (une empreinte du fichier) ou la date de sa copie, et le serveur répond **304 Not Modified**, quelques
centaines d’octets, ou envoie le nouveau fichier. C’est ce que vous voulez pour `embed.js`, les pages et les cartouches. C’est ce que
`make` fait avec les dates de modification, par le réseau.

L’émulateur va déjà chercher les cartouches, les cartes, le BIOS et les fichiers de débogage de cette façon (`fetch` avec `cache: 'no-cache'`,
`fetchBytes` dans [web/page.js](../web/page.js)) ; **Recharger** montre donc une nouvelle version quoi que dise le serveur. L’en-tête
compte pour `embed.js`, `ide.js`, `media.js` et le HTML.

Si vous préférez une mise en cache de longue durée, utilisez les noms de répertoires datés dans vos pages avec `Cache-Control: max-age=31536000`, et
gardez `no-cache` pour les pages. Avec une charge à l’échelle d’une classe, cela ne vaut pas la comptabilité.

## La compression

HTTP permet au serveur d’envoyer un fichier compressé, avec l’en-tête `Content-Encoding` ; le navigateur le décompresse avant que la page
voie les octets. Mesures sur les fichiers d’une version compilée (les vôtres différeront un peu) :

| Fichier | Tel quel | gzip -6 | brotli -q 5 | brotli -q 11 |
|---|---:|---:|---:|---:|
| `embed.js` | 2 750 211 | 1 152 119 | 1 083 605 | 1 002 686 |
| `ide.js` | 4 238 580 | 2 400 657 | 2 221 888 | 2 165 221 |
| `media.js` | 1 412 950 | 1 034 223 | 1 027 878 | 1 021 478 |

Les trois contiennent des données compressées à la compilation, et se réduisent à une taille comprise entre deux cinquièmes et trois quarts.
Ce sont les cartouches qui gagnent le plus : deux de 7 Mo et 15 Mo sont tombées à 0,74 Mo et 0,53 Mo avec `gzip -6`, parce que les textures avec des
aplats se compressent très bien.

Sur la machine utilisée ici, `brotli -q 11` a pris environ 8 secondes sur `embed.js`, `-q 5` un quart de seconde, `gzip -6` moins.
Donc : compressez à l’avance au niveau 11, ou à la volée au niveau 5.

> [!IMPORTANT]
> `gzip_static` et `brotli_static` envoient le fichier `.gz` ou `.br` sans regarder s’il est plus ancien que l’original.
> Remplacez `embed.js` seul et les navigateurs continuent à recevoir l’ancien. Mettez à jour par le script d’installation, qui fabrique les
> trois ensemble.

Un coût : une cartouche compressée n’a pas de longueur utilisable à l’avance ; la barre de chargement montre donc les mégaoctets reçus
sans « sur N Mo ».

## HTTPS et les contextes sécurisés

Les navigateurs ne donnent certaines fonctions qu’à un **contexte sécurisé** : une page venue de `https://`, ou de `localhost`.
Une page venue de `http://lab46.example.edu/` n’en est pas un. Dans Chromium, en chargeant les mêmes pages depuis `localhost` et
depuis une adresse IP en HTTP simple :

| | `https`, `localhost` | `http` simple vers une autre machine |
|---|---|---|
| l’émulateur s’exécute, l’IDE compile, les cartes mémoire sont conservées | oui | oui |
| `showOpenFilePicker` (Ouvrir garde la prise sur le fichier, Recharger le relit) | oui | non |
| `showDirectoryPicker` (IDE : **Ouvrir dossier**) | oui | non |
| `getUserMedia` (éditeur de sons : **Enregistrer**) | oui | non |

Utilisez donc HTTPS. Mettez la redirection en place avant la première visite des étudiants : `http://` et `https://` sont des origines différentes, et ce
qu’ils ont fait sous l’une n’est pas visible sous l’autre. Le tableau a été établi avec
Chromium. Des utilisateurs signalent que l’IDE fonctionne sous Windows, et sous macOS dans Safari et Chrome ; son auteur a essayé
Chromium et Firefox sous Linux.

## Content-Security-Policy

`Content-Security-Policy` (CSP) est un en-tête de réponse par lequel un serveur dit au navigateur ce que la page qu’il vient d’envoyer a le droit
de faire : d’où les scripts peuvent venir, à qui elle peut se connecter. C’est un profil de bac à sable que le serveur attache à la page.
C’est la politique de la **page** qui compte, pas celle envoyée avec `embed.js`. Rien ici n’exige une politique ; voici ce qu’il faut envoyer si
votre serveur en a une, ou si vous en voulez une.

```text
default-src 'none';
script-src 'self' 'wasm-unsafe-eval' blob:;
style-src 'unsafe-inline';
worker-src blob:;
connect-src 'self';
img-src 'self' blob:
```

Chaque ligne a été trouvée en la retirant et en regardant une page échouer dans Chromium :

| Élément | Sans lui |
|---|---|
| `script-src 'self'` | `embed.js` et `ide.js` ne se chargent pas |
| `script-src 'wasm-unsafe-eval'` | le WebAssembly ne peut pas être compilé ; rien ne s’exécute |
| `script-src blob:` | seulement l’IDE, et sans bruit : son worker ne peut pas charger `media.js`, si bien qu’une image TGA ne peut pas être lue (« ni l’IDE ni ce navigateur ne peuvent lire l’image »), alors que le JPEG fonctionne encore |
| `style-src 'unsafe-inline'` | l’émulateur et l’IDE ajoutent leurs feuilles de style depuis un script ; la page n’a pas de mise en forme |
| `worker-src blob:` | les compilateurs de l’IDE s’exécutent dans un worker fait à partir d’un blob ; aucune compilation |
| `connect-src 'self'` | les cartouches, les fichiers de devoir et les disques ne peuvent pas être obtenus |
| `img-src blob:` | l’IDE ne peut pas montrer un JPEG ou un GIF d’un projet |

Une adresse **blob** désigne un morceau de données qu’un script a fabriqué en mémoire ; `blob:` dans la politique permet à la page de charger de telles
données comme script, worker ou image. Un **worker** est un second fil d’exécution de la page
([chapitre 11](11-inside-the-ide.fr.md)). Malgré son nom, `'wasm-unsafe-eval'` ne permet que de compiler du WebAssembly, pas le
`eval` de JavaScript, qu’aucun des deux scripts n’utilise. Rien n’a eu besoin de `data:`, et dans les tests les pages n’ont adressé de requêtes qu’à
leur propre serveur.

Les pages en un seul fichier (`v32emu.html`, `v32ide.html`, et celles que `v32page.py` écrit sans `--server`) ont leurs scripts
à l’intérieur du HTML. Il faut pour elles ajouter `'unsafe-inline'` à `script-src`. C’est pourquoi le script d’installation les laisse de côté, et
pourquoi les configurations ci-dessus n’appliquent pas la politique à `~user` : le `public_html` d’un étudiant contient probablement d’autres pages
avec des scripts en ligne ou des images venues d’ailleurs, que la politique casserait.

## Des pages et un émulateur sur des hôtes différents

La **règle de même origine** permet à une page de charger un script ou de montrer une image depuis n’importe quel serveur, mais de ne lire les octets d’un fichier
d’une autre origine que si ce serveur le dit, dans l’en-tête de réponse `Access-Control-Allow-Origin` (ce mécanisme est
CORS, le partage de ressources entre origines).

| Cas | Résultat, tel que testé |
|---|---|
| page sur A, `embed.js` ou `ide.js` sur B, cartouche et fichiers à côté de la page | fonctionne, aucun en-tête nécessaire |
| `data-cart="https://B/game.v32"` sur une page de A | « Impossible de charger » |
| la même chose, B envoyant `Access-Control-Allow-Origin` | fonctionne |

Il en va de même pour `data-card`, `data-bios`, `data-debug`, `data-files` et les images de disque. Si B est un magasin de cartouches
que les pages d’autres hôtes peuvent lire :

```nginx
location /carts/ {
    add_header Access-Control-Allow-Origin "*";        # ou une seule origine, p. ex. https://lab46.example.edu
}
```

Avec une CSP, l’autre hôte doit y figurer : dans `script-src` pour les scripts, dans `connect-src` pour les fichiers.

## GitHub Pages

GitHub sert les fichiers d’un dépôt comme un site web, en HTTPS, à `https://OWNER.github.io/REPOSITORY/`. C’est tout ce qu’il faut à l’émulateur et à l’IDE.

### Celui de v32emu

[`.github/workflows/pages.yml`](../.github/workflows/pages.yml) compile `embed.js`, `ide.js` et leurs pages et les publie. Dans les Settings, Pages, du dépôt, choisissez **Source: GitHub Actions**, une fois. Le workflow s’exécute à chaque push sur `main`, et à la main (**Run workflow**), où `tools_branch` dit à partir de quelle branche des autres projets compiler ; `auto`, aussi après un push, prend pour chacun `main`, ou `dev` tant que son `main` est plus ancien que ce qu’il faut à v32emu (le tableau est dans `tools/fetch.sh` ; le journal dit ce qui a été pris). L’émulateur est alors à `https://OWNER.github.io/v32emu/`, et l’IDE à `.../v32emu/ide.html`.

### Un autre dépôt

Toutes les Pages d’un même propriétaire partagent une adresse, `https://OWNER.github.io`. Un dépôt de programmes pour l’IDE n’a donc besoin ni de compilation ni de copie de l’IDE, seulement d’une petite page qui charge `/v32emu/ide.js`. Avec ceci comme `site/index.html`, et `main.c` à côté :

```html
<!DOCTYPE html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Lab 3</title>
<body style="margin:0">
<div data-v32ide data-languages="c" data-project="lab3" data-files="main.c" data-library="/v32ref/library/"></div>
<script src="/v32emu/ide.js"></script>
```

`data-library` sert aux tutoriels, et peut être omis. Ce workflow, comme `.github/workflows/pages.yml`, publie le dossier (Settings, Pages, comme ci-dessus) :

```yaml
name: Pages
on:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: pages
  cancel-in-progress: true
jobs:
  pages:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@v6
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: site
      - id: deployment
        uses: actions/deploy-pages@v4
```

Qui n’a pas publié de v32emu à soi écrit en entier l’adresse d’un autre, `https://NAME.github.io/v32emu/ide.js` ; la page exécute alors ce que ce propriétaire publie.

### Une adresse pour tous

L’adresse étant partagée, l’origine l’est aussi ([plus bas](#ce-qui-est-stocké-et-où)). Chaque dossier de pages garde sa propre liste de projets et ses propres cartes mémoire, deux dépôts ne mélangent donc pas les leurs. `data-storage="NAME"` donne une seule liste à des pages de dossiers différents. Renommer un dépôt ou un dossier masque ce que les visiteurs ont enregistré sous l’ancien nom. Et toute page de ce propriétaire peut lire et modifier ce que les autres ont enregistré ([les pages de plusieurs personnes](#les-pages-de-plusieurs-personnes-sur-une-même-origine)).

### Le site de v32ref

[v32ref](https://github.com/wedge1020/v32ref) fait cela pour ses tutoriels. Son `tools/site.py` écrit une première page et, pour chaque série, une page dont le `<div>` nomme les langages, `data-library="../library/"`, le chapitre à lire (`data-read`) et le programme de départ (`data-open`), et charge `../../v32emu/ide.js`. Son workflow exécute `make site SITE=site` et publie ce dossier.

## Ce qui est stocké, et où

| Où | Quoi | Dure jusqu’à |
|---|---|---|
| serveur | les fichiers que vous y mettez | ce que vous les retiriez |
| navigateur, IndexedDB `/keep/FOLDER` | cartes mémoire, images de disque, un BIOS déposé, choix des périphériques | ce que le visiteur efface les données du site |
| navigateur, IndexedDB `v32ide` | les projets de l’IDE et leurs fichiers | de même |
| navigateur, localStorage | la langue choisie, le dernier projet de l’IDE | de même |
| le disque du visiteur | ce qu’il enregistre, exporte, ou ouvre comme dossier | ce qu’il le supprime |

**IndexedDB** est une petite base de données que le navigateur garde pour chaque origine ; **localStorage**, une table de chaînes plus petite.
`FOLDER` est l’adresse de la page jusqu’au dernier `/`, ou `data-storage`. `/~ann/` et `/%7Eann/` sont des chaînes différentes ;
faites donc vos liens d’une seule façon.

Pour la confidentialité : les pages ne renvoient rien. Les projets, les cartes, la saisie et les enregistrements restent dans le navigateur. Le serveur
apprend ce que tout serveur web apprend : les adresses, les heures et les fichiers demandés, dans son journal d’accès. Un navigateur sur un
compte de salle partagé garde les projets du dernier utilisateur pour le suivant ; un compte partagé est partagé ici aussi. Une fenêtre de navigation privée
ne garde rien après sa fermeture.

Dites aux étudiants que le navigateur n’est pas un endroit où garder un travail. **Enregistrer la carte** et **Exporter** le sont.

### Des cartes qui s’écrasent l’une l’autre

Deux pages d’un même dossier, ou ayant le même `data-storage`, partagent un tiroir. Chacune n’y enregistre que ce qui a changé chez elle ; des cartouches différentes dans
deux onglets gardent donc leurs cartes. La *même* cartouche ouverte dans deux onglets a une seule carte et deux consoles qui y écrivent : ce qui a été enregistré en dernier reste, comme avec
deux processus qui écrivent dans un même fichier.

Si une cartouche doit être ouverte deux fois, par exemple dans un exemple à côté d’un exercice, donnez à chaque page son propre `data-storage="NAME"`.

### Les pages de plusieurs personnes sur une même origine

Les dossiers tiennent à l’écart les unes des autres les pages honnêtes. Ils ne sont pas une protection : toutes les pages de `lab46.example.edu` sont une seule origine ; un
script dans `/~ann/` peut donc lire et changer ce que les pages de `/~bob/`, ou vos propres pages de l’IDE, ont stocké dans le navigateur de *ce visiteur*.
Rien n’est exposé sur le serveur. Si cela importe, par exemple parce que vous ouvrez les pages des étudiants dans le navigateur où
vous préparez les corrigés, donnez aux pages des utilisateurs une autre origine (un second nom d’hôte tel que `users.lab46.example.edu`), ou
utilisez pour elles un autre profil de navigateur.

## La charge du serveur

Le serveur ne fait qu’envoyer des fichiers. La compilation et l’émulation utilisent le processeur du visiteur.

| Visite | Envoyé |
|---|---|
| première visite d’une page de cartouche | environ 1 Mo d’`embed.js` (brotli), la page, la cartouche |
| visites suivantes | quelques réponses 304 |
| première visite d’une page de l’IDE | environ 3 Mo d’`ide.js` et d’`embed.js`, les fichiers du devoir ; `media.js` (1 Mo) au besoin |

Trente étudiants qui ouvrent un devoir de l’IDE à la même minute représentent environ 90 Mo de fichiers statiques, une fois. Les disques sans `ro`
et la carte de départ ne sont obtenus que la première fois.

## À vous d’essayer

1. Servez un répertoire en local et ouvrez une page :
   `python3 -m http.server -d /srv/www 8000 --bind 127.0.0.1`, avec une page d’essai et `game.v32` dans `/srv/www/test/`.
   Le journal montre un `GET` pour chacun : la page, `/v32emu/embed.js` et `game.v32`.
2. Rechargez la page. Avec `python3 -m http.server`, qui envoie une date et pas d’ETag, `game.v32` répond 304.
3. Faites une page avec `data-features="-debugger"` et appuyez sur F9 : rien ne se passe, et le bouton a disparu.
4. Faites `alpha.html` et `beta.html` dans un même dossier pour deux cartouches qui sauvegardent sur la carte, et reproduisez la perte
   décrite [plus haut](#des-cartes-qui-sécrasent-lune-lautre). Ajoutez ensuite `data-storage="alpha"` à l’une et constatez que cela cesse.
5. Ajoutez à votre serveur l’en-tête CSP sans `'wasm-unsafe-eval'`. La page reste à « Chargement de l’émulateur… », et la
   console du navigateur (F12) nomme la directive.
6. Lancez `curl -sI -H 'Accept-Encoding: br' https://YOUR-HOST/v32emu/embed.js`, puis recommencez avec
   `-H 'If-None-Match: "..."'` et l’ETag obtenu. La seconde réponse est 304.

Précédent : [Compiler v32emu pour le web](07-building-for-the-web.fr.md) · Haut : [Sommaire](README.fr.md) · Suivant : [À l’intérieur de la page de l’émulateur](09-inside-the-page.fr.md)
