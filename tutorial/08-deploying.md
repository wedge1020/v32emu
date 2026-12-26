**English** | [Español](08-deploying.es.md) | [Français](08-deploying.fr.md)

# 8. Deploying it on a server

This chapter puts the emulator and the IDE on a server for a class: which files to copy, a page for each student's cartridge
and for each assignment, complete nginx and Apache configurations, and what the browser's rules (origins, caching,
secure contexts, Content-Security-Policy) require of the server. There is no server program to run. The web server hands
out files, and everything else happens in the visitor's browser.

The commands assume you have built the web files as in [chapter 7](07-building-for-the-web.md). The attribute reference in
[docs/WEB.md](../docs/WEB.md) and [docs/IDE.md](../docs/IDE.md) is the short form of parts of this chapter.

## Contents

- [What goes on the server](#what-goes-on-the-server)
  - [The layout](#the-layout)
  - [Installing and updating](#installing-and-updating)
- [A page for a cartridge](#a-page-for-a-cartridge)
  - [Every data- attribute](#every-data--attribute)
  - [Example pages](#example-pages)
- [A page for an assignment in the IDE](#a-page-for-an-assignment-in-the-ide)
- [Writing pages with v32page.py](#writing-pages-with-v32pagepy)
  - [A page for each student's cartridge](#a-page-for-each-students-cartridge)
- [The web server](#the-web-server)
  - [nginx](#nginx)
  - [Apache](#apache)
  - [Permissions](#permissions)
  - [MIME types](#mime-types)
- [Caching](#caching)
- [Compression](#compression)
- [HTTPS and secure contexts](#https-and-secure-contexts)
- [Content-Security-Policy](#content-security-policy)
- [Pages and emulator on different hosts](#pages-and-emulator-on-different-hosts)
- [GitHub Pages](#github-pages)
  - [v32emu's own](#v32emus-own)
  - [Another repository](#another-repository)
  - [One address for all](#one-address-for-all)
  - [v32ref's site](#v32refs-site)
- [What is stored where](#what-is-stored-where)
  - [Cards that overwrite each other](#cards-that-overwrite-each-other)
  - [Pages of several people on one origin](#pages-of-several-people-on-one-origin)
- [Load on the server](#load-on-the-server)
- [Try it](#try-it)

## What goes on the server

| File in `build/web/` | What | Needed |
|---|---|---|
| `embed.js` | the emulator: WebAssembly, page controls, style sheet and StubBios in one script | always |
| `ide.js` | the IDE with its compilers; it loads `embed.js` from its own folder | for the IDE |
| `media.js` | MEDIAtoVIRCON, loaded when a project needs a rare picture or sound format | optional, beside `ide.js` |
| `index.html` | a plain emulator page; the address may name the cartridge (`?cart=...`) | optional |
| `ide.html` | a plain IDE page | optional |
| `v32emu.html`, `v32ide.html` | the same with everything inside one file, for handing out | not on the server |

`tools/v32page.py` is worth copying too: it needs only python3, and it finds an `embed.js` in its own directory.

`v32emu-headless.js` in the same directory is for Node on your own machine ([chapter 7](07-building-for-the-web.md)), not
for the server.

### The layout

The rest of the chapter uses this one, on a shared machine where each user has a `public_html`:

```text
/srv/www/v32emu -> v32emu-20261224-044040/     one copy for everybody
/srv/www/v32emu-20261224-044040/               embed.js ide.js media.js index.html ide.html v32page.py
/home/ann/public_html/lab3/index.html          a page of 5 lines
/home/ann/public_html/lab3/game.v32            Ann's cartridge
```

served as `https://lab46.example.edu/v32emu/embed.js` and `https://lab46.example.edu/~ann/lab3/`.

Two rules of the browser explain most of what follows. The first: a relative name in a page is resolved against the
**page's** address, as a relative path is against the current directory. `data-cart="game.v32"` is the file beside the
page, wherever `embed.js` came from. The second: the browser sorts everything it stores, and much of what it permits,
by **origin**, which is the triple scheme, host and port (`https://lab46.example.edu:443`). `/~ann/` and `/~bob/` are
the same origin. It is the nearest thing a browser has to a user id, and it is per server, not per person
([chapter 5](05-the-browser-as-a-platform.md)).

### Installing and updating

A new version should replace the old one as a whole: `ide.js`, `embed.js` and `media.js` are loaded at different moments
and belong together. Install into a new directory and move a symbolic link:

```sh
#!/bin/sh -e
# install-v32emu.sh SOURCE_TREE WEBROOT: a new directory of its own, then the link v32emu is moved to it
src=$1 root=$2
new=$root/v32emu-$(date +%Y%m%d-%H%M%S)
mkdir -p "$new"
for f in embed.js ide.js media.js index.html ide.html; do
    [ -f "$src/build/web/$f" ] || continue                  # ide.js and media.js: only if built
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

`mv -T` renames the new link over the old one in one step. The first time, `/srv/www/v32emu` must not exist as a real
directory. The `VERSION` file is there because the running page does not show its version.

What an update does and does not disturb:

- A page that is open keeps the code it loaded. The next load gets the new one, provided the caching is set as
  [below](#caching).
- Pages that say `/v32emu/embed.js` follow the link. A page that must not change under its readers, an exam for
  instance, can name the dated directory: `<script src="/v32emu-20261224-044040/embed.js"></script>` (give that
  directory the same configuration).
- Memory cards, disks and IDE projects are in the visitors' browsers and are filed by the **page's** address, not the
  emulator's. Updating the emulator leaves them. Renaming the folder a page is in, or changing the host name or `http`
  to `https`, makes them invisible: they are still there, under the old name.

Keep a few old directories, and point the link back if a new build is wrong.

## A page for a cartridge

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Project 3</title>
<div data-v32emu data-cart="game.v32"></div>
<script src="/v32emu/embed.js"></script>
```

`<div>` is an empty box, and `<script src>` loads a program and runs it at that point of the page. The program looks for
the box marked `data-v32emu` and builds the screen and the buttons in it. Attributes whose names begin with `data-` are
reserved by HTML for a page's own use: they are the command-line options of this program. There is one emulator a page.

### Every data- attribute

| Attribute | Meaning |
|---|---|
| `data-v32emu` | marks the box |
| `data-cart="FILE"` | the cartridge to run. The page then opens no others, unless `open` is among the features |
| `data-features="LIST"` | only these; with `-` before each name (`-panel,-trace`), all but these |
| `data-bios="FILE"` | a BIOS other than StubBios |
| `data-card="FILE"` | the memory card to start with, the first time |
| `data-fixed-rng[="N"]` | the same random numbers (seed N, else 1) and clock in every run |
| `data-host-math` | float instructions as the visitor's computer does them |
| `data-turbo` | up to 500000 cycles a frame, twice what the console has |
| `data-keyboard="N"`, `data-mouse="N"` | the keyboard is a v32kbd, the mouse a v32mouse, on gamepad N, 1 to 4 (without a number: 3 and 4) |
| `data-dev-0="SPEC"` to `data-dev-3` | what is on that v32dev channel: `storage:FILE[,bytes][,ro][,sector=N]`, `storage:NAME,create=SECTORS`, `serial:host`, `serial:echo` |
| `data-debug="FILES"` | files the debugger reads, beside the page, separated by commas |
| `data-play[="TEXT"]` | a Play button first, with the V32 logo, the title and the version of v32emu |
| `data-picture="FILE"` | with `data-play`: a picture of the game, faded behind the button |
| `data-storage="NAME"` | where cards, disks and BIOS are kept: pages with the same name share them. Without it, each folder has its own |
| `data-whole` | the emulator fills the page and sets the page's title |
| `data-title="TEXT"` | that title |
| `data-lang="LL"` | `en`, `es` or `fr`, without the language menu ([chapter 18](18-translating.md)) |
| `data-options` | the address may set all of these too: `?cart=game.v32&features=-panel` |

The features: `open`, `reload`, `restart`, `panel` (debug panel, pause, stepping), `random`, `trace`, `fullscreen`,
`sound` (the Mute button), `card` (save and load it as a file), `devices`, `debugger`, `status` (frames per second),
`pad` (the on-screen gamepad of touch screens), `language` (the menu). Leaving one out takes away its button and its key.

> [!WARNING]
> The features tidy a page; they are not a lock. Whoever can reach the page can save it, edit it, or download the
> cartridge and run it elsewhere.

### Example pages

Each is the five lines above with another `<div>`.

```html
<!-- only Restart, Full screen and Mute -->
<div data-v32emu data-cart="game.v32" data-features="restart,fullscreen,sound"></div>

<!-- everything except the tools that show the program's insides -->
<div data-v32emu data-cart="game.v32" data-features="-panel,-trace,-debugger"></div>

<!-- a disk that starts as root.img, and a terminal under the picture -->
<div data-v32emu data-cart="shell.v32" data-dev-0="storage:root.img" data-dev-1="serial:host"></div>

<!-- a program that reads the keyboard and the mouse (v32io) -->
<div data-v32emu data-cart="editor.v32" data-keyboard="3" data-mouse="4"></div>

<!-- graded work: every run sees the same random numbers and the same date -->
<div data-v32emu data-cart="game.v32" data-fixed-rng="1234"></div>

<!-- source lines and names in the debugger -->
<div data-v32emu data-cart="game.v32"
     data-debug="obj/game.vbin.debug,obj/game.asm.debug,obj/game.vbin.sym,obj/game.vbin.vars,main.c"></div>

<!-- a button first, so that the BIOS is heard -->
<div data-v32emu data-cart="game.v32" data-play="Start the lab"></div>

<!-- the official BIOS, a prepared memory card, and a drawer of its own -->
<div data-v32emu data-cart="game.v32" data-bios="StandardBios.v32" data-card="start.memc" data-storage="lab3-ann"></div>

<!-- Spanish, filling the window -->
<div data-v32emu data-cart="game.v32" data-lang="es" data-whole data-title="Lab 3"></div>
```

With `data-fixed-rng`, a test cartridge that prints a number taken from a generator seeded with the time drew the same
picture in two separate visits; without it, two visits differed.

A disk without `ro` is copied into the browser on the first visit and is the visitor's from then on: publishing a new
`root.img` changes nothing for those who have been before. With `ro` it is always the page's current file.
`data-card` is the same: used only when this browser has no card for the cartridge yet.

`data-debug` publishes what it names. A source file listed there can be read by anyone who can read the page.

## A page for an assignment in the IDE

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Lab 3</title>
<body style="margin:0">
<div data-v32ide data-project="lab3" data-files="main.c,ball.png,bounce.wav"></div>
<script src="/v32emu/ide.js"></script>
```

On the first visit the listed files are fetched from beside the page and stored in the visitor's browser as the project
`lab3`. After that the visitor's copy is opened, and your files are not read again. To hand out a corrected starting
file, give the project a new name (`lab3b`), or tell the students to delete the project (Options) and reload.

| Attribute | Meaning |
|---|---|
| `data-project="NAME"`, `data-files="LIST"` | the project to begin with |
| `data-stock` | that project is compiled in the stock compiler's dialect |
| `data-storage="NAME"` | pages with the same name share their projects, instead of those in the same folder |
| `data-features="LIST"` | the emulator's controls; the default is `-open,-reload`, and a value replaces it |
| `data-bios="FILE"`, `data-fixed-rng[="N"]`, `data-lang="LL"` | as for the emulator |

A page can also leave out languages, beginnings, buttons, editors and options, fix compiler flags and lock given files
(`data-languages`, `data-templates`, `data-actions`, `data-editors`, `data-options`, `data-defaults`, `data-fixed`,
`data-readonly`). [Chapter 21](21-configuring-the-ide.md) has all of them, with complete pages for a class. An
`ide.js` with fewer languages is smaller: `make ide LANGS="c asm"` gave 2.7 MB in place of 4.2 MB.

Projects live in the browser of one computer. A student who moves from a lab machine to a laptop starts again unless
they **Export** the project and **Import** it there. Say so in the assignment. [Chapter 10](10-the-ide.md) covers
working in the IDE.

## Writing pages with v32page.py

```sh
$ python3 v32page.py game.v32 --server /v32emu
wrote game.html (0 KB)
$ python3 v32page.py game.v32 -o one.html
wrote one.html (3510 KB)
```

The size of your `one.html` will differ with the build and the cartridge.

| Mode | Command | Result | Opens from disk |
|---|---|---|---|
| all in one | `v32page.py game.v32` | `game.html` with emulator, cartridge, card and BIOS inside | yes |
| small | `... --server /v32emu` | a page that loads the server's `embed.js`, and the cartridge beside it | no |
| small, script cartridge | `... --server https://HOST/v32emu --js` | also `game.v32.js`, the cartridge as a script beside the page | yes |
| no cartridge | `v32page.py` | `v32emu.html`, an emulator page with everything inside | yes |

A page opened from disk (`file://`) may load a script from anywhere but may not read the files beside it: that is why
`--js` exists. It wraps each file in base64 in a script that assigns it to a variable, which the emulator looks at
before it asks the server. `--server` with a path (`/v32emu`) is meaningful only on the server; from disk it needs the
full `https://` address.

The other options set the attributes of the same names: `--features LIST` (write `--features=-panel,-trace` with the `=`,
or the `-` is taken for an option), `--bios`, `--card`, `--keyboard N`, `--mouse N`, `--dev N=SPEC` (the file of a
`storage:` goes where the cartridge goes), `--fixed-rng N`, `--play`, `--picture FILE`, `--title`, `--lang`, and `-o PAGE.html`.
`--embed FILE` names the `embed.js` to put inside when it is neither beside the script nor in `../build/web`.

`--debug` collects `NAME.*.debug`, `.vars` and `.sym` and all `.c`, `.h`, `.asm` and `.lua` files from the cartridge's
own directory and from `obj/` inside it. If your cartridge is in `bin/` and `obj/` is beside `bin/`, it finds nothing
there; copy the cartridge up, or write `data-debug` yourself.

For a student who builds on their own machine and wants to open the page by double-clicking:

```makefile
EMU ?= https://lab46.example.edu/v32emu

game.html: game.v32
	python3 v32page.py game.v32 --server $(EMU) --js -o $@
```

### A page for each student's cartridge

Collect the submitted cartridges one directory a student, and let make write the pages and a list of them:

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

One directory a student also gives each cartridge its own memory cards, which [matters](#cards-that-overwrite-each-other).
These pages are written by you, so no HTML of a student's runs when you grade.

## The web server

Both configurations below serve `/v32emu/` and `/~user/`, redirect `http` to `https`, set caching and compression, and
send a Content-Security-Policy for your own pages. Replace the host name and the certificate paths.

> [!NOTE]
> What was tested, on Ubuntu 24.04 with nginx 1.24 and Apache 2.4.58: both configurations with a self-signed
> certificate and curl (headers, compression, revalidation, the redirects, refused permissions), and in Chromium through
> an extra plain-HTTP listener on `localhost` (a cartridge page, a `~user` page, an IDE build). The ports, paths and
> certificate were changed for the test, Apache's `UserDir` was given as a directory pattern instead of `public_html`,
> and its modules were loaded by a test `apache2.conf`, not with `a2enmod`. A certificate from a real authority and
> other distributions are untested.

### nginx

Brotli is a separate package (`libnginx-mod-http-brotli-filter` and `libnginx-mod-http-brotli-static` on Ubuntu).
Without it, delete the `brotli` lines.

```nginx
# /etc/nginx/sites-available/lab46
map "" $v32_csp {          # a constant, written once
    default "default-src 'none'; script-src 'self' 'wasm-unsafe-eval' blob:; style-src 'unsafe-inline'; worker-src blob:; connect-src 'self'; img-src 'self' blob:";
}

server {
    listen 80;
    server_name lab46.example.edu;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;                # nginx 1.25 and later prefer: listen 443 ssl; http2 on;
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

    # the emulator and the IDE
    location ^~ /v32emu/ {
        gzip_static on;                  # send embed.js.gz and embed.js.br as they are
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
        # add_header Content-Security-Policy $v32_csp;    # see the text before turning this on
    }
}
```

`disable_symlinks` keeps a user from publishing someone else's file through a link. nginx has no `.htaccess`: users
cannot change any of this. In nginx an `add_header` inside a `location` replaces every `add_header` of the levels above,
which is why each location lists all of its own.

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

    # a compressed copy has its own ETag ("...-br"); let the server still answer 304 to it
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

The `RequestHeader` line is not decoration. Apache 2.4.58 appends `-br` or `-gzip` to the ETag of what it compresses and
then does not recognise that tag when the browser sends it back: without the line, a revalidation of `embed.js` returned
200 and all 1.1 MB; with it, 304 and nothing.

This configuration compresses on the fly and ignores the `.br` and `.gz` files of the install script.

With `AllowOverride FileInfo`, a user's `.htaccess` may set types and headers (`AddType`, `Header`). `Options` lines are
refused, with a 500 error for the whole directory. Headers set in a `LocationMatch` of the server win over those of
`.htaccess`, so a user's `Cache-Control` there has no effect.

### Permissions

The server's user (`www-data` on Debian and Ubuntu) needs search permission on every directory of the path and read
permission on the file:

```sh
$ chmod 711 ~               # search, not list
$ chmod 755 ~/public_html ~/public_html/lab3
$ chmod 644 ~/public_html/lab3/*
```

A wrong mode gives **403**, which the emulator shows as "Could not load game.v32". A cartridge copied out of a directory
with `umask 077` is the usual cause. Read the server's error log first.

### MIME types

A web server has no file types of its own to send; it guesses a `Content-Type` from the name, and the browser believes
the header, not the name.

| Name | Type | Why it matters |
|---|---|---|
| `.js` | `application/javascript` or `text/javascript` | with `nosniff`, a script of another type is refused. Both servers' stock tables have it |
| `.html` | `text/html` | |
| `.v32`, `.memc`, `.img`, debug files | `application/octet-stream` | the emulator reads bytes and does not care; the type decides whether they are compressed |

There is no `.wasm` file to configure: the WebAssembly is inside `embed.js` and `ide.js`.

## Caching

A browser keeps what it fetched. Without instructions it may go on using a script for a while without asking, guessing
from the file's age, and then a page runs last week's `embed.js` after you have updated it.

`Cache-Control: no-cache` does not mean "do not cache". It means: keep it, but ask the server before each use. The
browser sends the ETag (a fingerprint of the file) or date of its copy, and the server answers **304 Not Modified**, a
few hundred bytes, or sends the new file. That is what you want for `embed.js`, pages and cartridges. It is what
`make` does with timestamps, over the network.

The emulator already fetches cartridges, cards, BIOS and debug files this way (`fetch` with `cache: 'no-cache'`,
`fetchBytes` in [web/page.js](../web/page.js)), so **Reload** shows a new build whatever the server says. The header
matters for `embed.js`, `ide.js`, `media.js` and the HTML.

If you prefer long-lived caching, use the dated directory names in your pages with `Cache-Control: max-age=31536000`, and
keep `no-cache` for the pages. With this class-sized load it is not worth the bookkeeping.

## Compression

HTTP lets the server send a file compressed, with the header `Content-Encoding`; the browser undoes it before the page
sees the bytes. Measured on the files of one build (yours will differ a little):

| File | As is | gzip -6 | brotli -q 5 | brotli -q 11 |
|---|---:|---:|---:|---:|
| `embed.js` | 2,750,211 | 1,152,119 | 1,083,605 | 1,002,686 |
| `ide.js` | 4,238,580 | 2,400,657 | 2,221,888 | 2,165,221 |
| `media.js` | 1,412,950 | 1,034,223 | 1,027,878 | 1,021,478 |

All three hold data that was compressed at build time, and shrink to between two fifths and three quarters.
Cartridges gain the most: two of 7 MB and 15 MB came to 0.74 MB and 0.53 MB with `gzip -6`, because textures with flat
areas compress very well.

On the machine used here `brotli -q 11` took about 8 seconds on `embed.js`, `-q 5` a quarter of a second, `gzip -6` less.
So: compress ahead of time at level 11, or on the fly at level 5.

> [!IMPORTANT]
> `gzip_static` and `brotli_static` send the `.gz` or `.br` file without looking whether it is older than the original.
> Replace `embed.js` alone and browsers go on getting the old one. Update through the install script, which makes all
> three together.

One cost: a compressed cartridge has no usable length in advance, so the loading bar shows the megabytes received
without "of N MB".

## HTTPS and secure contexts

Browsers give some functions only to a **secure context**: a page from `https://`, or from `localhost`.
A page from `http://lab46.example.edu/` is not one. In Chromium, loading the same pages from `localhost` and
from an IP address over plain HTTP:

| | `https`, `localhost` | plain `http` to another machine |
|---|---|---|
| emulator runs, IDE builds, memory cards are kept | yes | yes |
| `showOpenFilePicker` (Open keeps hold of the file, Reload rereads it) | yes | no |
| `showDirectoryPicker` (IDE: **Open folder**) | yes | no |
| `getUserMedia` (sound editor: **Record**) | yes | no |

So use HTTPS. Set the redirect before the students first visit: `http://` and `https://` are different origins, and what
they made under one is not visible under the other. The table was made with Chromium. Users report that the IDE works on
Windows, and on macOS in Safari and Chrome; its author has tried Chromium and Firefox on Linux.

## Content-Security-Policy

`Content-Security-Policy` (CSP) is a response header with which a server tells the browser what the page it just sent may
do: where scripts may come from, whom it may connect to. It is a sandbox profile that the server attaches to the page.
The policy of the **page** counts, not one sent with `embed.js`. Nothing here requires a policy; this is what to send if
your server has one, or you want one.

```text
default-src 'none';
script-src 'self' 'wasm-unsafe-eval' blob:;
style-src 'unsafe-inline';
worker-src blob:;
connect-src 'self';
img-src 'self' blob:
```

Each line was found by taking it away and watching a page fail in Chromium:

| Token | Without it |
|---|---|
| `script-src 'self'` | `embed.js` and `ide.js` do not load |
| `script-src 'wasm-unsafe-eval'` | the WebAssembly may not be compiled; nothing runs |
| `script-src blob:` | only the IDE, and quietly: its worker cannot load `media.js`, so a TGA picture "can neither be read", while JPEG still works |
| `style-src 'unsafe-inline'` | the emulator and the IDE add their style sheets from script; the page is unstyled |
| `worker-src blob:` | the IDE's compilers run in a worker made from a blob; no builds |
| `connect-src 'self'` | cartridges, assignment files and disks cannot be fetched |
| `img-src blob:` | the IDE cannot show a JPEG or GIF of a project |

A **blob** address names a piece of data that a script made in memory; `blob:` in the policy lets the page load such
data as a script, worker or picture. A **worker** is a second thread of the page
([chapter 11](11-inside-the-ide.md)). Despite its name, `'wasm-unsafe-eval'` permits compiling WebAssembly only, not
`eval` of JavaScript, which neither script uses. Nothing needed `data:`, and in the tests the pages made requests to
their own server only.

The one-file pages (`v32emu.html`, `v32ide.html`, and those `v32page.py` writes without `--server`) have their scripts
inside the HTML. They need `'unsafe-inline'` added to `script-src`. That is why the install script leaves them out, and
why the configurations above do not apply the policy to `~user`: a student's `public_html` is likely to hold other pages
with inline scripts or pictures from elsewhere, which the policy would break.

## Pages and emulator on different hosts

The **same-origin policy** lets a page load a script or show a picture from any server, but read the bytes of a file
from another origin only if that server says so, in the response header `Access-Control-Allow-Origin` (this mechanism is
CORS, cross-origin resource sharing).

| Case | Result, as tested |
|---|---|
| page on A, `embed.js` or `ide.js` on B, cartridge and files beside the page | works, no headers needed |
| `data-cart="https://B/game.v32"` on a page of A | "Could not load" |
| the same, B sending `Access-Control-Allow-Origin` | works |

The same holds for `data-card`, `data-bios`, `data-debug`, `data-files` and disk images. If B is a store of cartridges
that other hosts' pages may read:

```nginx
location /carts/ {
    add_header Access-Control-Allow-Origin "*";        # or one origin, e.g. https://lab46.example.edu
}
```

With a CSP, the other host must be listed: in `script-src` for the scripts, in `connect-src` for the files.

## GitHub Pages

GitHub serves the files of a repository as a web site, over HTTPS, at `https://OWNER.github.io/REPOSITORY/`. That is all the emulator and the IDE need.

### v32emu's own

[`.github/workflows/pages.yml`](../.github/workflows/pages.yml) builds `embed.js`, `ide.js` and their pages and publishes them. In the repository's Settings, Pages, set **Source: GitHub Actions**, once. The workflow runs on each push to `main`, and by hand (**Run workflow**), where `tools_branch` says which branch of the other projects to build from; `auto`, also after a push, takes for each of them `main`, or `dev` while its `main` is older than what v32emu needs (the table is in `tools/fetch.sh`; the log lists what was taken). The emulator is then at `https://OWNER.github.io/v32emu/`, and the IDE at `.../v32emu/ide.html`.

### Another repository

All Pages of one owner share an address, `https://OWNER.github.io`. A repository with programs for the IDE therefore needs no build and no copy of it, only a small page that loads `/v32emu/ide.js`. With this as `site/index.html`, and `main.c` beside it:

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

`data-library` is for the tutorials, and can be left out. This workflow, as `.github/workflows/pages.yml`, publishes the folder (Settings, Pages, as above):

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

Whoever has not published a v32emu of their own names another one in full, `https://NAME.github.io/v32emu/ide.js`; it then runs whatever that owner publishes.

### One address for all

Because the address is shared, so is the origin ([below](#what-is-stored-where)). Each folder of pages keeps its own list of projects and its own memory cards, so two repositories do not mix theirs. `data-storage="NAME"` gives pages in different folders one list. Renaming a repository or a folder hides what visitors stored under the old name. And any page of that owner can read and change what the others stored ([pages of several people](#pages-of-several-people-on-one-origin)).

### v32ref's site

[v32ref](https://github.com/wedge1020/v32ref) does this for its tutorials. Its `tools/site.py` writes a first page and, for each series, a page whose `<div>` names the languages, `data-library="../library/"`, the chapter to read (`data-read`) and the program to begin with (`data-open`), and loads `../../v32emu/ide.js`. Its workflow runs `make site SITE=site` and publishes that folder.

## What is stored where

| Where | What | Lasts until |
|---|---|---|
| server | the files you put there | you remove them |
| browser, IndexedDB `/keep/FOLDER` | memory cards, disk images, a dropped BIOS, device choices | the visitor clears the site's data |
| browser, IndexedDB `v32ide` | IDE projects and their files | the same |
| browser, localStorage | the chosen language, the last IDE project | the same |
| the visitor's disk | what they save, export, or open as a folder | they delete it |

**IndexedDB** is a small database that the browser keeps for each origin; **localStorage** a smaller table of strings.
`FOLDER` is the page's address up to the last `/`, or `data-storage`. `/~ann/` and `/%7Eann/` are different strings,
so link one way.

For privacy: the pages send nothing back. Projects, cards, typed input and recordings stay in the browser. The server
learns what any web server learns: addresses, times and which files were asked for, in its access log. A browser on a
shared lab account keeps the last user's projects for the next one; a shared account is shared here too. A private window
keeps nothing after it closes.

Tell students that the browser is not a place to keep work. **Save card** and **Export** are.

### Cards that overwrite each other

Two pages in one folder, or with one `data-storage`, share a drawer. Each saves only what has changed in it, so different cartridges in
two tabs keep their cards. The *same* cartridge open in two tabs has one card and two consoles that write to it: what was saved last stays, as with
two processes that write one file.

If a cartridge has to be open twice, for instance in an example beside an exercise, give each page its own `data-storage="NAME"`.

### Pages of several people on one origin

The folders keep honest pages apart. They are not protection: every page of `lab46.example.edu` is one origin, so a
script in `/~ann/` can read and change what `/~bob/` pages, or your own IDE pages, stored in *that visitor's* browser.
Nothing on the server is exposed. If it matters, for instance because you open students' own pages in the browser in
which you prepare solutions, give user pages another origin (a second host name such as `users.lab46.example.edu`), or
use another browser profile for them.

## Load on the server

The server only sends files. Compiling and emulating use the visitor's processor.

| Visit | Sent |
|---|---|
| first visit to a cartridge page | about 1 MB of `embed.js` (brotli), the page, the cartridge |
| later visits | a few 304 answers |
| first visit to an IDE page | about 3 MB of `ide.js` and `embed.js`, the assignment's files; `media.js` (1 MB) if needed |

Thirty students opening an IDE assignment in the same minute are about 90 MB of static files, once. Disks without `ro`
and the starting card are fetched only the first time.

## Try it

1. Serve a directory locally and open a page:
   `python3 -m http.server -d /srv/www 8000 --bind 127.0.0.1`, with a test page and `game.v32` in `/srv/www/test/`.
   The log shows one `GET` each for the page, `/v32emu/embed.js` and `game.v32`.
2. Reload the page. With `python3 -m http.server`, which sends a date and no ETag, `game.v32` answers 304.
3. Make a page with `data-features="-debugger"` and press F9: nothing happens, and the button is gone.
4. Make `alpha.html` and `beta.html` in one folder for two cartridges that save to the card, and repeat the loss
   described [above](#cards-that-overwrite-each-other). Then add `data-storage="alpha"` to one and see that it stops.
5. Add the CSP header to your server without `'wasm-unsafe-eval'`. The page stays at "Loading the emulator…", and the
   browser's console (F12) names the directive.
6. Run `curl -sI -H 'Accept-Encoding: br' https://YOUR-HOST/v32emu/embed.js`, then repeat with
   `-H 'If-None-Match: "..."'` and the ETag you got. The second answer is 304.

Previous: [Building v32emu for the web](07-building-for-the-web.md) · Up: [Contents](README.md) · Next: [Inside the emulator page](09-inside-the-page.md)
