**English** | [Español](STORE.es.md) | [Français](STORE.fr.md)

# The IDE's projects on the web server

The web IDE keeps projects in the visitor's browser. With **v32store** on the web server it can keep them in each student's own folder there instead, `~/public_html/v32/` unless you say otherwise. A project is an ordinary folder: the same files are there on every computer the student signs in from, and in a shell on the server, where they can be compiled or handed in.

It is off until both halves are set: `v32store` on the server, and `data-server` in the page (or `SERVER=` for `make ide`). `v32emu --ide` is not affected; it works on folders of its own computer as before.

## How it works

`v32store` is a small CGI program in C (`server/v32store.c`). It **runs as the student**, so the files are the student's, and quotas and rights apply as in a shell. The page signs in with a **key** that `v32store setup` makes for each student; it is not the password of the account.

By default nobody else can read the projects (mode 0700). The web server does not show them to visitors either, although they are below `public_html`.

## Installing it

```sh
make store && sudo make store-install      # gmake and doas on OpenBSD
cc -O2 -o v32store server/v32store.c       # or without make: one file, no libraries
```

`store-install` puts the program in `/usr/local/bin` and an example of the settings, with the defaults, in `/etc/v32store.conf`. Then each student runs this once, on the server:

```text
$ v32store setup
Projects:  ~/public_html/v32   (others cannot read them)
Program:   ~/public_html/cgi-bin/v32store.cgi
Your key:  abcd-efgh-jkmn-pqrs
```

`v32store key` shows the key again, `v32store newkey` makes another and ends the access of the old one. For a whole class, as root: `su NAME -c '/usr/local/bin/v32store setup'` for each.

### OpenBSD: httpd and slowcgi

OpenBSD's httpd has no suEXEC. Instead each student gets a `slowcgi` process of their own, which runs as that student. `server/openbsd.sh` starts them and prints what goes into `/etc/httpd.conf`:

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

- `connection max request body` is needed: httpd's own limit is 1 MB. It should be a little more than `max-file`.
- Put the `location` blocks before more general ones: the first that matches counts.
- slowcgi processes end with the system. Put the `start` line, with the script's whole path, into `/etc/rc.local`. For a group: `start $(getent group cprog | cut -d: -f4 | tr , ' ')`.
- `ide.js`, `embed.js` and your pages go below `/var/www/htdocs`.
- If the students' web folders are `/var/www/users/NAME`, set `folder = /var/www/users/%u/v32`. The student must own `/var/www/users/NAME`; `/var/www/users` itself may be 0711. Put the `v32store.cgi` blocks before the one that serves `/~*`.

### Apache with suEXEC

Enable `userdir`, `suexec` and `cgid` (or `cgi`), and allow this one program:

```apache
<Directory "/home/*/public_html/cgi-bin">
    <Files "v32store.cgi">
        Options +ExecCGI
        SetHandler cgi-script
    </Files>
</Directory>
```

Debian and Ubuntu need the package `apache2-suexec-pristine`. The home folder must let the web server through (`chmod o+x ~`). A student can put another program under that name; it runs as the student and can do what the student can do in a shell.

### A server that signs people in itself

With `login = server` the web server asks for the name and password, and `v32store` takes the name from `REMOTE_USER`. There is no key and no `setup`. The program then runs as the web server, so the files are the web server's too, and students reach them in a shell only if an ACL lets them. Set `folder` to a place outside what the server publishes, `/srv/v32/%u` for instance, and make its parent writable for the web server.

```apache
# cp /usr/local/bin/v32store /usr/lib/cgi-bin/     (or wherever this server has its cgi-bin)
<Location "/cgi-bin/v32store">
    AuthType Basic
    AuthName "v32 IDE"
    AuthUserFile "/etc/apache2/v32.htpasswd"
    Require valid-user
</Location>
```

The page then has `data-server="/cgi-bin/v32store"`. Sign-in must cover that address, and is best asked for the page as well.

## The page

```html
<div data-v32ide
     data-server="/~{user}/cgi-bin/v32store.cgi" data-server-folder="cs1320"
     data-project="week5" data-files="main.c,week5.h"></div>
<script src="/v32emu/ide.js"></script>
```

| Attribute | |
|---|---|
| `data-server="ADDRESS"` | keep projects there. `{user}` in it: the page asks for the name too, so that one page serves the whole class. Empty: in the browser, also if the IDE was made with `SERVER=` |
| `data-server-folder="NAME"` | a folder of its own for a course, also `2027/cs1320`. Two courses can then both have a `week5` |

`make ide SERVER='/~{user}/cgi-bin/v32store.cgi'` makes it the default of every page that uses that `ide.js`. The address must be on the same server as the page. With `ide = /v32emu/ide.js` in the settings, `setup` also makes a page for the student, `~/public_html/v32ide.html`.

What a student sees: the page asks for the name and key once in each tab. Typing is saved after a second and a half. If the server cannot be reached the page says so, keeps the text, and tries again. If a file was changed in two places, it asks which to keep. Changes made elsewhere appear within 15 seconds. Projects that were in the browser before stay there; **Export** and **Import** bring them over.

## Settings

`/etc/v32store.conf`, lines `NAME = VALUE`. A misspelled name is an error, not ignored.

| Name | Default | |
|---|---|---|
| `login` | `key` | `key` or `server` |
| `folder` | `public_html/v32` | below the home folder, or from `/`, with `%u` for the name |
| `visible` | `no` | `yes`: everybody can read everybody's projects |
| `max-file` | `16M` | one file |
| `max-total` | `256M` | all projects of a student |
| `max-files`, `max-projects` | `5000`, `200` | files in a project; projects |
| `keep-deleted` | `20` | deleted projects go to `.v32ide/deleted/` in the folder; so many stay |
| `cgi` | `yes` | `no`: `setup` makes nothing in `~/public_html`, for servers that start `v32store` with `slowcgi -u` |
| `ide` | | the address of `ide.js`, for the page that `setup` makes |

## What to know about safety

- **Use https.** Over http the key can be read on the way; the sign-in dialog says so.
- **Pages of one server name trust each other.** If students can publish pages with scripts under the same name (`/~bob/`), such a page, opened in the tab where someone is signed in, can read that person's key. A server name of its own for the IDE and `v32store`, without student pages, avoids that. A key gives access to that student's projects and to nothing else.
- The key is kept only as long as the tab is open. On a shared computer, close the tab and do not let the browser remember the key.
- `v32store` does not follow symbolic links below the folder, and does not list hidden files or `obj`, `bin`, `build` and `node_modules`.
- The limits keep mistakes small. They do not stop a student, who has the same rights in a shell: use the system's quotas for that.
- What is stored is still the student's own work on their word: as with any page, what [the page allows](IDE.md) is not enforced on the server.

## If it does not work

| The page says | Look at |
|---|---|
| there is no storage for NAME | the name; `setup` was not run; no `location` for this student |
| ... is not v32store, or does not run (403, 500, 502) | the web server's log; Apache: `suexec.log`, group-writable folders; OpenBSD: is the student's slowcgi running? |
| there is no key for www | it runs as the web server: suEXEC or `slowcgi -u` is not at work |
| too large, at 1 MB, on OpenBSD | `connection max request body` |

`tests/store_apache.py` tries all of this with a real Apache. It creates accounts, so run it only in a container.
