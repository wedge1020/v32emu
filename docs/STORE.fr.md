[English](STORE.md) | [Español](STORE.es.md) | **Français**

# Les projets de l’IDE sur le serveur web

L’IDE web garde les projets dans le navigateur du visiteur. Avec **v32store** sur le serveur web, il peut les garder dans le dossier de chaque étudiant sur ce serveur, `~/public_html/v32/` sauf indication contraire. Un projet est un dossier ordinaire : les mêmes fichiers sont là sur chaque ordinateur d’où l’étudiant se connecte, et dans un terminal du serveur, où l’on peut les compiler ou les rendre.

C’est désactivé tant que les deux moitiés ne sont pas configurées : `v32store` sur le serveur, et `data-server` dans la page (ou `SERVER=` pour `make ide`). `v32emu --ide` ne change pas ; il travaille sur des dossiers de son propre ordinateur comme avant.

## Comment cela marche

`v32store` est un petit programme CGI en C (`server/v32store.c`). Il **s’exécute en tant que l’étudiant** : les fichiers sont les siens, et les quotas et les droits valent comme dans un terminal. La page se connecte avec une **clé** que `v32store setup` crée pour chaque étudiant ; ce n’est pas le mot de passe du compte.

Par défaut, personne d’autre ne peut lire les projets (mode 0700). Le serveur web ne les montre pas non plus aux visiteurs, bien qu’ils soient sous `public_html`.

## L’installer

```sh
make store && sudo make store-install      # gmake and doas on OpenBSD
cc -O2 -o v32store server/v32store.c       # or without make: one file, no libraries
```

`store-install` met le programme dans `/usr/local/bin` et un exemple des réglages, avec les valeurs par défaut, dans `/etc/v32store.conf`. Ensuite chaque étudiant exécute ceci une fois, sur le serveur :

```text
$ v32store setup
Projects:  ~/public_html/v32   (others cannot read them)
Program:   ~/public_html/cgi-bin/v32store.cgi
Your key:  abcd-efgh-jkmn-pqrs
```

`v32store key` affiche de nouveau la clé ; `v32store newkey` en crée une autre et l’ancienne ne vaut plus. Pour toute une classe, en tant que root : `su NOM -c '/usr/local/bin/v32store setup'` pour chacun.

### OpenBSD : httpd et slowcgi

Le httpd d’OpenBSD n’a pas suEXEC. À la place, chaque étudiant a son propre processus `slowcgi`, qui s’exécute en tant que cet étudiant. `server/openbsd.sh` les démarre et affiche ce qui va dans `/etc/httpd.conf` :

```sh
su alice -c '/usr/local/bin/v32store setup'                  # once for each student
sh server/openbsd.sh conf alice bob                          # prints the location blocks
sh server/openbsd.sh start alice bob                         # as root: their slowcgi processes
httpd -n && rcctl reload httpd
```

```text
server "ide.example.edu" {
	listen on * port 80
	root "/htdocs"
	connection max request body 20971520

	location "/~alice/cgi-bin/v32store.cgi" {
		fastcgi {
			socket "/run/v32store-alice.sock"
			param SCRIPT_FILENAME "/usr/local/bin/v32store"
		}
	}
}
```

- `connection max request body` est nécessaire : la limite propre de httpd est de 1 Mo. Elle doit être un peu supérieure à `max-file`.
- Placez les blocs `location` avant les plus généraux : le premier qui correspond compte.
- Les processus slowcgi s’arrêtent avec le système. Mettez la ligne `start`, avec le chemin complet du script, dans `/etc/rc.local`. Pour un groupe : `start $(getent group cprog | cut -d: -f4 | tr , ' ')`.
- `ide.js`, `embed.js` et vos pages vont sous `/var/www/htdocs`.
- Si les dossiers web des étudiants sont `/var/www/users/NOM`, mettez `folder = /var/www/users/%u/v32`. L’étudiant doit posséder `/var/www/users/NOM` ; `/var/www/users` peut être en 0711. Placez les blocs de `v32store.cgi` avant celui qui sert `/~*`.

### Apache avec suEXEC

Activez `userdir`, `suexec` et `cgid` (ou `cgi`), et autorisez ce seul programme :

```apache
<Directory "/home/*/public_html/cgi-bin">
    <Files "v32store.cgi">
        Options +ExecCGI
        SetHandler cgi-script
    </Files>
</Directory>
```

Debian et Ubuntu ont besoin du paquet `apache2-suexec-pristine`. Le dossier personnel doit laisser passer le serveur web (`chmod o+x ~`). Un étudiant peut mettre un autre programme sous ce nom ; il s’exécute en tant que l’étudiant et peut faire ce que celui-ci peut faire dans un terminal.

### Un serveur qui identifie lui-même les personnes

Avec `login = server`, le serveur web demande le nom et le mot de passe, et `v32store` prend le nom dans `REMOTE_USER`. Il n’y a ni clé ni `setup`. Le programme s’exécute alors en tant que serveur web : les fichiers sont donc aussi les siens, et les étudiants n’y accèdent dans un terminal que si une ACL le permet. Mettez dans `folder` un endroit hors de ce que le serveur publie, `/srv/v32/%u` par exemple, et laissez le serveur web écrire dans le dossier qui le contient.

```apache
# cp /usr/local/bin/v32store /usr/lib/cgi-bin/     (or wherever this server has its cgi-bin)
<Location "/cgi-bin/v32store">
    AuthType Basic
    AuthName "v32 IDE"
    AuthUserFile "/etc/apache2/v32.htpasswd"
    Require valid-user
</Location>
```

La page a alors `data-server="/cgi-bin/v32store"`. L’identification doit couvrir cette adresse, et il vaut mieux la demander pour la page aussi.

## La page

```html
<div data-v32ide
     data-server="/~{user}/cgi-bin/v32store.cgi" data-server-folder="cs1320"
     data-project="week5" data-files="main.c,week5.h"></div>
<script src="/v32emu/ide.js"></script>
```

| Attribut | |
|---|---|
| `data-server="ADRESSE"` | garder les projets là. Avec `{user}` dedans, la page demande aussi le nom : une seule page sert à toute la classe. Vide : dans le navigateur, même si l’IDE a été fait avec `SERVER=` |
| `data-server-folder="NOM"` | un dossier à part pour un cours, aussi `2027/cs1320`. Deux cours peuvent alors avoir chacun leur `week5` |

`make ide SERVER='/~{user}/cgi-bin/v32store.cgi'` en fait la valeur par défaut de toute page qui utilise cet `ide.js`. L’adresse doit être sur le même serveur que la page. Avec `ide = /v32emu/ide.js` dans les réglages, `setup` crée aussi une page pour l’étudiant, `~/public_html/v32ide.html`.

Ce que voit un étudiant : la page demande le nom et la clé une fois par onglet. La saisie est enregistrée au bout d’une seconde et demie. Si le serveur est injoignable, la page le dit, garde le texte et réessaie. Si un fichier a changé à deux endroits, elle demande lequel garder. Les changements faits ailleurs apparaissent en 15 secondes au plus. Les projets qui étaient déjà dans le navigateur y restent ; **Exporter** et **Importer** les transfèrent.

## Réglages

`/etc/v32store.conf`, lignes `NOM = VALEUR`. Un nom mal écrit est une erreur, il n’est pas ignoré.

| Nom | Par défaut | |
|---|---|---|
| `login` | `key` | `key` ou `server` |
| `folder` | `public_html/v32` | sous le dossier personnel, ou depuis `/`, avec `%u` pour le nom |
| `visible` | `no` | `yes` : tout le monde peut lire les projets de tout le monde |
| `max-file` | `16M` | un fichier |
| `max-total` | `256M` | tous les projets d’un étudiant |
| `max-files`, `max-projects` | `5000`, `200` | fichiers d’un projet ; projets |
| `keep-deleted` | `20` | les projets supprimés vont dans `.v32ide/deleted/` du dossier ; on en garde autant |
| `cgi` | `yes` | `no` : `setup` ne crée rien dans `~/public_html`, pour les serveurs qui lancent `v32store` avec `slowcgi -u` |
| `ide` | | l’adresse de `ide.js`, pour la page que crée `setup` |

## Ce qu’il faut savoir de la sécurité

- **Utilisez https.** En http, la clé peut être lue en chemin ; la fenêtre de connexion le dit.
- **Les pages d’un même nom de serveur se font confiance.** Si les étudiants peuvent publier des pages avec des scripts sous le même nom (`/~bob/`), une telle page, ouverte dans l’onglet où quelqu’un est connecté, peut lire sa clé. Un nom de serveur à part pour l’IDE et `v32store`, sans pages d’étudiants, l’évite. Une clé donne accès aux projets de cet étudiant et à rien d’autre.
- La clé n’est gardée que tant que l’onglet est ouvert. Sur un ordinateur partagé, fermez l’onglet et ne laissez pas le navigateur retenir la clé.
- `v32store` ne suit pas les liens symboliques sous le dossier, et ne montre ni fichiers cachés ni `obj`, `bin`, `build` et `node_modules`.
- Les limites gardent les erreurs petites. Elles n’arrêtent pas un étudiant, qui a les mêmes droits dans un terminal : les quotas du système sont là pour cela.
- Ce qui est enregistré reste le travail de l’étudiant, sur sa parole : comme pour toute page, ce que [la page permet](IDE.fr.md) n’est pas imposé sur le serveur.

## Si cela ne marche pas

| La page dit | Regardez |
|---|---|
| il n’y a pas d’espace pour NOM | le nom ; `setup` n’a pas été exécuté ; pas de `location` pour cet étudiant |
| ... n’est pas v32store, ou ne s’exécute pas (403, 500, 502) | le journal du serveur web ; Apache : `suexec.log`, dossiers où le groupe peut écrire ; OpenBSD : le slowcgi de l’étudiant tourne-t-il ? |
| there is no key for www | il s’exécute en tant que serveur web : suEXEC ou `slowcgi -u` n’agit pas |
| trop grand, à 1 Mo, sous OpenBSD | `connection max request body` |

`tests/store_apache.py` essaie tout cela avec un vrai Apache. Il crée des comptes : ne l’exécutez que dans un conteneur.
