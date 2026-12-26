[English](08-deploying.md) | **Español** | [Français](08-deploying.fr.md)

# 8. Desplegarlo en un servidor

Este capítulo pone el emulador y el IDE en un servidor para una clase: qué archivos copiar, una página para el cartucho de cada estudiante
y para cada tarea, configuraciones completas de nginx y Apache, y lo que las reglas del navegador (orígenes, caché,
contextos seguros, Content-Security-Policy) exigen del servidor. No hay ningún programa de servidor que ejecutar. El servidor web entrega
archivos, y todo lo demás ocurre en el navegador del visitante.

Las órdenes suponen que has compilado los archivos web como en el [capítulo 7](07-building-for-the-web.es.md). La referencia de atributos de
[docs/WEB.md](../docs/WEB.es.md) y [docs/IDE.md](../docs/IDE.es.md) es la forma breve de partes de este capítulo.

## Contenido

- [Qué va al servidor](#qué-va-al-servidor)
  - [La disposición](#la-disposición)
  - [Instalar y actualizar](#instalar-y-actualizar)
- [Una página para un cartucho](#una-página-para-un-cartucho)
  - [Todos los atributos data-](#todos-los-atributos-data-)
  - [Páginas de ejemplo](#páginas-de-ejemplo)
- [Una página para una tarea en el IDE](#una-página-para-una-tarea-en-el-ide)
- [Escribir páginas con v32page.py](#escribir-páginas-con-v32pagepy)
  - [Una página para el cartucho de cada estudiante](#una-página-para-el-cartucho-de-cada-estudiante)
- [El servidor web](#el-servidor-web)
  - [nginx](#nginx)
  - [Apache](#apache)
  - [Permisos](#permisos)
  - [Tipos MIME](#tipos-mime)
- [Caché](#caché)
- [Compresión](#compresión)
- [HTTPS y contextos seguros](#https-y-contextos-seguros)
- [Content-Security-Policy](#content-security-policy)
- [Páginas y emulador en hosts distintos](#páginas-y-emulador-en-hosts-distintos)
- [GitHub Pages](#github-pages)
  - [El de v32emu](#el-de-v32emu)
  - [Otro repositorio](#otro-repositorio)
  - [Una dirección para todos](#una-dirección-para-todos)
  - [El sitio de v32ref](#el-sitio-de-v32ref)
- [Qué se guarda dónde](#qué-se-guarda-dónde)
  - [Tarjetas que se sobrescriben unas a otras](#tarjetas-que-se-sobrescriben-unas-a-otras)
  - [Páginas de varias personas en un mismo origen](#páginas-de-varias-personas-en-un-mismo-origen)
- [Carga del servidor](#carga-del-servidor)
- [Pruébalo](#pruébalo)

## Qué va al servidor

| Archivo de `build/web/` | Qué es | Se necesita |
|---|---|---|
| `embed.js` | el emulador: WebAssembly, controles de la página, hoja de estilo y StubBios en un solo script | siempre |
| `ide.js` | el IDE con sus compiladores; carga `embed.js` de su propia carpeta | para el IDE |
| `media.js` | MEDIAtoVIRCON, que se carga cuando un proyecto necesita un formato de imagen o sonido poco común | opcional, junto a `ide.js` |
| `index.html` | una página de emulador sencilla; la dirección puede nombrar el cartucho (`?cart=...`) | opcional |
| `ide.html` | una página de IDE sencilla | opcional |
| `v32emu.html`, `v32ide.html` | lo mismo con todo dentro de un solo archivo, para repartir | no van al servidor |

`tools/v32page.py` también merece copiarse: solo necesita python3, y encuentra un `embed.js` en su propio directorio.

`v32emu-headless.js`, en el mismo directorio, es para Node en tu propia máquina ([capítulo 7](07-building-for-the-web.es.md)), no
para el servidor.

### La disposición

El resto del capítulo usa esta, en una máquina compartida donde cada usuario tiene un `public_html`:

```text
/srv/www/v32emu -> v32emu-20261224-044040/     one copy for everybody
/srv/www/v32emu-20261224-044040/               embed.js ide.js media.js index.html ide.html v32page.py
/home/ann/public_html/lab3/index.html          a page of 5 lines
/home/ann/public_html/lab3/game.v32            Ann's cartridge
```

servido como `https://lab46.example.edu/v32emu/embed.js` y `https://lab46.example.edu/~ann/lab3/`.

Dos reglas del navegador explican casi todo lo que sigue. La primera: un nombre relativo en una página se resuelve respecto a la
dirección de la **página**, como una ruta relativa respecto al directorio actual. `data-cart="game.v32"` es el archivo que está junto a la
página, venga de donde venga `embed.js`. La segunda: el navegador clasifica todo lo que guarda, y gran parte de lo que permite,
por **origen**, que es la terna esquema, host y puerto (`https://lab46.example.edu:443`). `/~ann/` y `/~bob/` son
el mismo origen. Es lo más parecido que tiene un navegador a un identificador de usuario, y es por servidor, no por persona
([capítulo 5](05-the-browser-as-a-platform.es.md)).

### Instalar y actualizar

Una versión nueva debe sustituir a la antigua en bloque: `ide.js`, `embed.js` y `media.js` se cargan en momentos distintos
y van juntos. Instala en un directorio nuevo y mueve un enlace simbólico:

```sh
#!/bin/sh -e
# install-v32emu.sh ARBOL_FUENTE RAIZWEB: un directorio nuevo propio, y después se mueve a él el enlace v32emu
src=$1 root=$2
new=$root/v32emu-$(date +%Y%m%d-%H%M%S)
mkdir -p "$new"
for f in embed.js ide.js media.js index.html ide.html; do
    [ -f "$src/build/web/$f" ] || continue                  # ide.js y media.js: solo si se compilaron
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

`mv -T` renombra el enlace nuevo sobre el antiguo en un solo paso. La primera vez, `/srv/www/v32emu` no debe existir como un directorio
de verdad. El archivo `VERSION` está ahí porque la página en ejecución no muestra su versión.

Lo que una actualización altera y lo que no:

- Una página que está abierta conserva el código que cargó. La siguiente carga obtiene el nuevo, siempre que la caché esté configurada como
  [más abajo](#caché).
- Las páginas que dicen `/v32emu/embed.js` siguen el enlace. Una página que no deba cambiar bajo sus lectores, un examen por
  ejemplo, puede nombrar el directorio con fecha: `<script src="/v32emu-20261224-044040/embed.js"></script>` (dale a ese
  directorio la misma configuración).
- Las tarjetas de memoria, los discos y los proyectos del IDE están en los navegadores de los visitantes y se archivan según la dirección de la **página**, no la del
  emulador. Actualizar el emulador no los toca. Renombrar la carpeta en la que está una página, o cambiar el nombre del host o `http`
  por `https`, los hace invisibles: siguen allí, bajo el nombre antiguo.

Conserva unos cuantos directorios antiguos, y vuelve a apuntar el enlace atrás si una compilación nueva está mal.

## Una página para un cartucho

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Project 3</title>
<div data-v32emu data-cart="game.v32"></div>
<script src="/v32emu/embed.js"></script>
```

`<div>` es una caja vacía, y `<script src>` carga un programa y lo ejecuta en ese punto de la página. El programa busca
la caja marcada con `data-v32emu` y construye en ella la pantalla y los botones. HTML reserva los atributos cuyos nombres empiezan por `data-`
para el uso propio de una página: son las opciones de línea de órdenes de este programa. Hay un emulador por página.

### Todos los atributos data-

| Atributo | Significado |
|---|---|
| `data-v32emu` | marca la caja |
| `data-cart="FILE"` | el cartucho que ejecutar. La página entonces no abre otros, a menos que `open` esté entre las funciones |
| `data-features="LIST"` | solo estas; con `-` delante de cada nombre (`-panel,-trace`), todas menos estas |
| `data-bios="FILE"` | una BIOS distinta de StubBios |
| `data-card="FILE"` | la tarjeta de memoria con la que empezar, la primera vez |
| `data-fixed-rng[="N"]` | los mismos números aleatorios (semilla N, si no 1) y el mismo reloj en cada ejecución |
| `data-host-math` | instrucciones de coma flotante como las hace el ordenador del visitante |
| `data-turbo` | hasta 500000 ciclos por fotograma, el doble que la consola |
| `data-keyboard="N"`, `data-mouse="N"` | el teclado es un v32kbd, el ratón un v32mouse, en el mando N, de 1 a 4 (sin número: 3 y 4) |
| `data-dev-0="SPEC"` a `data-dev-3` | qué hay en ese canal de v32dev: `storage:FILE[,bytes][,ro][,sector=N]`, `storage:NAME,create=SECTORS`, `serial:host`, `serial:echo` |
| `data-debug="FILES"` | archivos que lee el depurador, junto a la página, separados por comas |
| `data-play[="TEXT"]` | primero un botón Jugar, con el logotipo V32, el título y la versión de v32emu |
| `data-picture="FILE"` | con `data-play`: una imagen del juego, atenuada detrás del botón |
| `data-storage="NAME"` | dónde se guardan las tarjetas, los discos y la BIOS: las páginas con el mismo nombre los comparten. Sin él, cada carpeta tiene los suyos |
| `data-whole` | el emulador llena la página y fija el título de la página |
| `data-title="TEXT"` | ese título |
| `data-lang="LL"` | `en`, `es` o `fr`, sin el menú de idioma ([capítulo 18](18-translating.es.md)) |
| `data-options` | la dirección también puede fijar todos estos: `?cart=game.v32&features=-panel` |

Las funciones (*features*): `open`, `reload`, `restart`, `panel` (panel de depuración, pausa, paso a paso), `random`, `trace`, `fullscreen`,
`sound` (el botón Silenciar), `card` (guardarla y cargarla como archivo), `devices`, `debugger`, `status` (fotogramas por segundo),
`pad` (el mando en pantalla de las pantallas táctiles), `language` (el menú). Omitir una quita su botón y su tecla.

> [!WARNING]
> Las funciones ordenan una página; no son una cerradura. Quien pueda acceder a la página puede guardarla, editarla o descargar el
> cartucho y ejecutarlo en otra parte.

### Páginas de ejemplo

Cada una es las cinco líneas de arriba con otro `<div>`.

```html
<!-- solo Reiniciar, Pantalla completa y Silenciar -->
<div data-v32emu data-cart="game.v32" data-features="restart,fullscreen,sound"></div>

<!-- todo menos las herramientas que muestran las interioridades del programa -->
<div data-v32emu data-cart="game.v32" data-features="-panel,-trace,-debugger"></div>

<!-- un disco que empieza siendo root.img, y un terminal bajo la imagen -->
<div data-v32emu data-cart="shell.v32" data-dev-0="storage:root.img" data-dev-1="serial:host"></div>

<!-- un programa que lee el teclado y el ratón (v32io) -->
<div data-v32emu data-cart="editor.v32" data-keyboard="3" data-mouse="4"></div>

<!-- trabajo calificado: cada ejecución ve los mismos números aleatorios y la misma fecha -->
<div data-v32emu data-cart="game.v32" data-fixed-rng="1234"></div>

<!-- líneas de código fuente y nombres en el depurador -->
<div data-v32emu data-cart="game.v32"
     data-debug="obj/game.vbin.debug,obj/game.asm.debug,obj/game.vbin.sym,obj/game.vbin.vars,main.c"></div>

<!-- primero un botón, para que se oiga la BIOS -->
<div data-v32emu data-cart="game.v32" data-play="Start the lab"></div>

<!-- la BIOS oficial, una tarjeta de memoria preparada y un cajón propio -->
<div data-v32emu data-cart="game.v32" data-bios="StandardBios.v32" data-card="start.memc" data-storage="lab3-ann"></div>

<!-- en español, llenando la ventana -->
<div data-v32emu data-cart="game.v32" data-lang="es" data-whole data-title="Lab 3"></div>
```

Con `data-fixed-rng`, un cartucho de prueba que imprime un número sacado de un generador sembrado con la hora dibujó la misma
imagen en dos visitas distintas; sin él, dos visitas difirieron.

Un disco sin `ro` se copia al navegador en la primera visita y a partir de entonces es del visitante: publicar un
`root.img` nuevo no cambia nada para quienes ya han estado. Con `ro` es siempre el archivo actual de la página.
Con `data-card` pasa lo mismo: solo se usa cuando este navegador todavía no tiene una tarjeta para el cartucho.

`data-debug` publica lo que nombra. Un archivo fuente que figure ahí lo puede leer cualquiera que pueda leer la página.

## Una página para una tarea en el IDE

```html
<!DOCTYPE html>
<meta charset="utf-8">
<title>Lab 3</title>
<body style="margin:0">
<div data-v32ide data-project="lab3" data-files="main.c,ball.png,bounce.wav"></div>
<script src="/v32emu/ide.js"></script>
```

En la primera visita los archivos enumerados se obtienen de junto a la página y se guardan en el navegador del visitante como el proyecto
`lab3`. Después se abre la copia del visitante, y tus archivos no se vuelven a leer. Para repartir un archivo de partida
corregido, da al proyecto un nombre nuevo (`lab3b`), o di a los estudiantes que borren el proyecto (Opciones) y recarguen.

| Atributo | Significado |
|---|---|
| `data-project="NAME"`, `data-files="LIST"` | el proyecto con el que empezar |
| `data-stock` | ese proyecto se compila en el dialecto del compilador oficial |
| `data-storage="NAME"` | las páginas con el mismo nombre comparten sus proyectos, en lugar de las que están en la misma carpeta |
| `data-features="LIST"` | los controles del emulador; por defecto `-open,-reload`, y un valor lo sustituye |
| `data-bios="FILE"`, `data-fixed-rng[="N"]`, `data-lang="LL"` | como en el emulador |

Una página también puede omitir lenguajes, plantillas, botones, editores y opciones, fijar opciones del compilador y bloquear los archivos que se indiquen
(`data-languages`, `data-templates`, `data-actions`, `data-editors`, `data-options`, `data-defaults`, `data-fixed`,
`data-readonly`). El [capítulo 21](21-configuring-the-ide.es.md) los trata todos, con páginas completas para una clase. Un
`ide.js` con menos lenguajes es más pequeño: `make ide LANGS="c asm"` dio 2,7 MB en lugar de 4,2 MB.

Los proyectos viven en el navegador de un solo ordenador. Un estudiante que pasa de una máquina del laboratorio a un portátil empieza de nuevo a menos
que haga **Exportar** del proyecto y lo importe allí con **Importar…**. Dilo en el enunciado. El [capítulo 10](10-the-ide.es.md) explica
cómo se trabaja en el IDE.

## Escribir páginas con v32page.py

```sh
$ python3 v32page.py game.v32 --server /v32emu
wrote game.html (0 KB)
$ python3 v32page.py game.v32 -o one.html
wrote one.html (3510 KB)
```

El tamaño de tu `one.html` variará con la compilación y el cartucho.

| Modo | Orden | Resultado | Se abre desde el disco |
|---|---|---|---|
| todo en uno | `v32page.py game.v32` | `game.html` con el emulador, el cartucho, la tarjeta y la BIOS dentro | sí |
| pequeña | `... --server /v32emu` | una página que carga el `embed.js` del servidor, y el cartucho a su lado | no |
| pequeña, cartucho como script | `... --server https://HOST/v32emu --js` | además `game.v32.js`, el cartucho como script junto a la página | sí |
| sin cartucho | `v32page.py` | `v32emu.html`, una página de emulador con todo dentro | sí |

Una página abierta desde el disco (`file://`) puede cargar un script de cualquier sitio pero no puede leer los archivos que tiene al lado: para eso existe
`--js`. Envuelve cada archivo en base64 dentro de un script que lo asigna a una variable, que el emulador consulta antes
de pedírselo al servidor. `--server` con una ruta (`/v32emu`) solo tiene sentido en el servidor; desde el disco necesita la
dirección `https://` completa.

Las demás opciones fijan los atributos de los mismos nombres: `--features LIST` (escribe `--features=-panel,-trace` con el `=`,
o el `-` se toma por una opción), `--bios`, `--card`, `--keyboard N`, `--mouse N`, `--dev N=SPEC` (el archivo de un
`storage:` va donde vaya el cartucho), `--fixed-rng N`, `--play`, `--picture FILE`, `--title`, `--lang`, y `-o PAGE.html`.
`--embed FILE` indica el `embed.js` que meter dentro cuando no está ni junto al script ni en `../build/web`.

`--debug` recoge `NAME.*.debug`, `.vars` y `.sym` y todos los archivos `.c`, `.h`, `.asm` y `.lua` del directorio
del propio cartucho y del `obj/` que haya dentro. Si tu cartucho está en `bin/` y `obj/` está al lado de `bin/`, allí no encuentra
nada; copia el cartucho hacia arriba, o escribe tú `data-debug`.

Para un estudiante que compila en su propia máquina y quiere abrir la página con un doble clic:

```makefile
EMU ?= https://lab46.example.edu/v32emu

game.html: game.v32
	python3 v32page.py game.v32 --server $(EMU) --js -o $@
```

### Una página para el cartucho de cada estudiante

Recoge los cartuchos entregados en un directorio por estudiante, y deja que make escriba las páginas y una lista de ellas:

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

Un directorio por estudiante también da a cada cartucho sus propias tarjetas de memoria, cosa que [importa](#tarjetas-que-se-sobrescriben-unas-a-otras).
Estas páginas las escribes tú, así que ningún HTML de un estudiante se ejecuta cuando calificas.

## El servidor web

Las dos configuraciones de abajo sirven `/v32emu/` y `/~user/`, redirigen `http` a `https`, configuran la caché y la compresión, y
envían una Content-Security-Policy para tus propias páginas. Cambia el nombre del host y las rutas de los certificados.

> [!NOTE]
> Lo que se probó, en Ubuntu 24.04 con nginx 1.24 y Apache 2.4.58: las dos configuraciones con un certificado
> autofirmado y curl (cabeceras, compresión, revalidación, las redirecciones, permisos denegados), y en Chromium a través de
> un puerto de escucha adicional en HTTP sin cifrar en `localhost` (una página de cartucho, una página `~user`, una compilación en el IDE). Los puertos, las rutas y
> el certificado se cambiaron para la prueba, el `UserDir` de Apache se dio como un patrón de directorio en lugar de `public_html`,
> y sus módulos los cargó un `apache2.conf` de prueba, no `a2enmod`. Un certificado de una autoridad de verdad y
> otras distribuciones no se han probado.

### nginx

Brotli es un paquete aparte (`libnginx-mod-http-brotli-filter` y `libnginx-mod-http-brotli-static` en Ubuntu).
Sin él, borra las líneas `brotli`.

```nginx
# /etc/nginx/sites-available/lab46
map "" $v32_csp {          # una constante, escrita una sola vez
    default "default-src 'none'; script-src 'self' 'wasm-unsafe-eval' blob:; style-src 'unsafe-inline'; worker-src blob:; connect-src 'self'; img-src 'self' blob:";
}

server {
    listen 80;
    server_name lab46.example.edu;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;                # nginx 1.25 y posteriores prefieren: listen 443 ssl; http2 on;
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

    # el emulador y el IDE
    location ^~ /v32emu/ {
        gzip_static on;                  # enviar embed.js.gz y embed.js.br tal como están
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
        # add_header Content-Security-Policy $v32_csp;    # lee el texto antes de activar esto
    }
}
```

`disable_symlinks` impide que un usuario publique el archivo de otro a través de un enlace. nginx no tiene `.htaccess`: los usuarios
no pueden cambiar nada de esto. En nginx un `add_header` dentro de un `location` sustituye a todos los `add_header` de los niveles superiores,
y por eso cada `location` enumera todos los suyos.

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

    # una copia comprimida tiene su propio ETag ("...-br"); que el servidor siga respondiéndole 304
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

La línea `RequestHeader` no es un adorno. Apache 2.4.58 añade `-br` o `-gzip` al ETag de lo que comprime y
después no reconoce esa etiqueta cuando el navegador se la devuelve: sin la línea, una revalidación de `embed.js` devolvía
200 y los 1.1 MB enteros; con ella, 304 y nada.

Esta configuración comprime sobre la marcha y no hace caso de los archivos `.br` y `.gz` del script de instalación.

Con `AllowOverride FileInfo`, el `.htaccess` de un usuario puede fijar tipos y cabeceras (`AddType`, `Header`). Las líneas `Options` se
rechazan, con un error 500 para todo el directorio. Las cabeceras fijadas en un `LocationMatch` del servidor ganan a las del
`.htaccess`, así que un `Cache-Control` de un usuario allí no tiene efecto.

### Permisos

El usuario del servidor (`www-data` en Debian y Ubuntu) necesita permiso de búsqueda en cada directorio de la ruta y permiso de
lectura en el archivo:

```sh
$ chmod 711 ~               # buscar, no listar
$ chmod 755 ~/public_html ~/public_html/lab3
$ chmod 644 ~/public_html/lab3/*
```

Un modo equivocado da **403**, que el emulador muestra como «No se pudo cargar game.v32». La causa habitual es un cartucho copiado desde un directorio
con `umask 077`. Lee primero el registro de errores del servidor.

### Tipos MIME

Un servidor web no tiene tipos de archivo propios que enviar; adivina un `Content-Type` a partir del nombre, y el navegador cree
a la cabecera, no al nombre.

| Nombre | Tipo | Por qué importa |
|---|---|---|
| `.js` | `application/javascript` o `text/javascript` | con `nosniff`, un script de otro tipo se rechaza. Las tablas de serie de los dos servidores lo tienen |
| `.html` | `text/html` | |
| `.v32`, `.memc`, `.img`, archivos de depuración | `application/octet-stream` | el emulador lee bytes y le da igual; el tipo decide si se comprimen |

No hay ningún archivo `.wasm` que configurar: el WebAssembly está dentro de `embed.js` e `ide.js`.

## Caché

Un navegador conserva lo que ha obtenido. Sin instrucciones puede seguir usando un script durante un tiempo sin preguntar, adivinando
a partir de la antigüedad del archivo, y entonces una página ejecuta el `embed.js` de la semana pasada después de que lo hayas actualizado.

`Cache-Control: no-cache` no significa «no lo guardes en caché». Significa: guárdalo, pero pregunta al servidor antes de cada uso. El
navegador envía el ETag (una huella del archivo) o la fecha de su copia, y el servidor responde **304 Not Modified**, unos
pocos cientos de bytes, o envía el archivo nuevo. Eso es lo que quieres para `embed.js`, las páginas y los cartuchos. Es lo que
`make` hace con las marcas de tiempo, a través de la red.

El emulador ya obtiene así los cartuchos, las tarjetas, la BIOS y los archivos de depuración (`fetch` con `cache: 'no-cache'`,
`fetchBytes` en [web/page.js](../web/page.js)), de modo que **Recargar** muestra una compilación nueva diga lo que diga el servidor. La cabecera
importa para `embed.js`, `ide.js`, `media.js` y el HTML.

Si prefieres una caché de larga duración, usa en tus páginas los nombres de directorio con fecha con `Cache-Control: max-age=31536000`, y
mantén `no-cache` para las páginas. Con una carga del tamaño de una clase no merece la pena la contabilidad.

## Compresión

HTTP permite que el servidor envíe un archivo comprimido, con la cabecera `Content-Encoding`; el navegador lo descomprime antes de que la página
vea los bytes. Medido sobre los archivos de una compilación (los tuyos variarán un poco):

| Archivo | Tal cual | gzip -6 | brotli -q 5 | brotli -q 11 |
|---|---:|---:|---:|---:|
| `embed.js` | 2,750,211 | 1,152,119 | 1,083,605 | 1,002,686 |
| `ide.js` | 4,238,580 | 2,400,657 | 2,221,888 | 2,165,221 |
| `media.js` | 1,412,950 | 1,034,223 | 1,027,878 | 1,021,478 |

Los tres contienen datos que ya se comprimieron al compilar, y se reducen a entre dos quintos y tres cuartos.
Los cartuchos son los que más ganan: dos de 7 MB y 15 MB se quedaron en 0.74 MB y 0.53 MB con `gzip -6`, porque las texturas con zonas
planas se comprimen muy bien.

En la máquina usada aquí `brotli -q 11` tardó unos 8 segundos con `embed.js`, `-q 5` un cuarto de segundo, `gzip -6` menos.
Así que: comprime por adelantado con el nivel 11, o sobre la marcha con el nivel 5.

> [!IMPORTANT]
> `gzip_static` y `brotli_static` envían el archivo `.gz` o `.br` sin mirar si es más antiguo que el original.
> Sustituye solo `embed.js` y los navegadores seguirán recibiendo el antiguo. Actualiza con el script de instalación, que crea los tres
> a la vez.

Un coste: de un cartucho comprimido no se conoce por adelantado una longitud utilizable, así que la barra de carga muestra los megabytes recibidos
sin el «de N MB».

## HTTPS y contextos seguros

Los navegadores dan algunas funciones solo a un **contexto seguro**: una página de `https://`, o de `localhost`.
Una página de `http://lab46.example.edu/` no lo es. En Chromium, cargando las mismas páginas desde `localhost` y
desde una dirección IP por HTTP sin cifrar:

| | `https`, `localhost` | `http` sin cifrar a otra máquina |
|---|---|---|
| el emulador funciona, el IDE compila, se conservan las tarjetas de memoria | sí | sí |
| `showOpenFilePicker` (Abrir no suelta el archivo, Recargar lo vuelve a leer) | sí | no |
| `showDirectoryPicker` (IDE: **Abrir carpeta…**) | sí | no |
| `getUserMedia` (editor de sonido: **Grabar**) | sí | no |

Así que usa HTTPS. Configura la redirección antes de la primera visita de los estudiantes: `http://` y `https://` son orígenes distintos, y lo
que hicieron en uno no se ve en el otro. La tabla se hizo con Chromium. Hay usuarios que informan de que el IDE funciona en
Windows, y en macOS en Safari y Chrome; su autor ha probado Chromium y Firefox en Linux.

## Content-Security-Policy

`Content-Security-Policy` (CSP) es una cabecera de respuesta con la que un servidor dice al navegador qué puede hacer la página que acaba de
enviar: de dónde pueden venir los scripts, con quién puede conectarse. Es un perfil de aislamiento (*sandbox*) que el servidor adjunta a la página.
Cuenta la política de la **página**, no una enviada con `embed.js`. Nada de aquí exige una política; esto es lo que hay que enviar si
tu servidor tiene una, o si quieres una.

```text
default-src 'none';
script-src 'self' 'wasm-unsafe-eval' blob:;
style-src 'unsafe-inline';
worker-src blob:;
connect-src 'self';
img-src 'self' blob:
```

Cada línea se encontró quitándola y viendo fallar una página en Chromium:

| Elemento | Sin él |
|---|---|
| `script-src 'self'` | `embed.js` e `ide.js` no se cargan |
| `script-src 'wasm-unsafe-eval'` | no se puede compilar el WebAssembly; no se ejecuta nada |
| `script-src blob:` | solo el IDE, y en silencio: su worker no puede cargar `media.js`, así que una imagen TGA «no puede leerse», mientras JPEG sigue funcionando |
| `style-src 'unsafe-inline'` | el emulador y el IDE añaden sus hojas de estilo desde un script; la página queda sin estilo |
| `worker-src blob:` | los compiladores del IDE se ejecutan en un worker creado a partir de un blob; no hay compilaciones |
| `connect-src 'self'` | no se pueden obtener los cartuchos, los archivos de la tarea ni los discos |
| `img-src blob:` | el IDE no puede mostrar un JPEG o un GIF de un proyecto |

Una dirección **blob** nombra un trozo de datos que un script creó en memoria; `blob:` en la política permite que la página cargue esos
datos como script, worker o imagen. Un **worker** es un segundo hilo de la página
([capítulo 11](11-inside-the-ide.es.md)). A pesar de su nombre, `'wasm-unsafe-eval'` solo permite compilar WebAssembly, no el
`eval` de JavaScript, que ninguno de los dos scripts usa. Nada necesitó `data:`, y en las pruebas las páginas solo hicieron peticiones a
su propio servidor.

Las páginas de un solo archivo (`v32emu.html`, `v32ide.html`, y las que `v32page.py` escribe sin `--server`) tienen sus scripts
dentro del HTML. Necesitan que se añada `'unsafe-inline'` a `script-src`. Por eso el script de instalación las deja fuera, y por eso
las configuraciones de arriba no aplican la política a `~user`: el `public_html` de un estudiante probablemente tenga otras páginas
con scripts en línea o imágenes de otros sitios, que la política rompería.

## Páginas y emulador en hosts distintos

La **política del mismo origen** permite que una página cargue un script o muestre una imagen de cualquier servidor, pero que lea los bytes de un archivo
de otro origen solo si ese servidor lo dice, en la cabecera de respuesta `Access-Control-Allow-Origin` (este mecanismo es
CORS, compartición de recursos entre orígenes).

| Caso | Resultado, según se probó |
|---|---|
| página en A, `embed.js` o `ide.js` en B, cartucho y archivos junto a la página | funciona, no hacen falta cabeceras |
| `data-cart="https://B/game.v32"` en una página de A | «No se pudo cargar» |
| lo mismo, con B enviando `Access-Control-Allow-Origin` | funciona |

Lo mismo vale para `data-card`, `data-bios`, `data-debug`, `data-files` y las imágenes de disco. Si B es un almacén de cartuchos
que páginas de otros hosts pueden leer:

```nginx
location /carts/ {
    add_header Access-Control-Allow-Origin "*";        # o un solo origen, p. ej. https://lab46.example.edu
}
```

Con una CSP, el otro host debe figurar en ella: en `script-src` para los scripts, en `connect-src` para los archivos.

## GitHub Pages

GitHub sirve los archivos de un repositorio como sitio web, por HTTPS, en `https://OWNER.github.io/REPOSITORY/`. Es todo lo que necesitan el emulador y el IDE.

### El de v32emu

[`.github/workflows/pages.yml`](../.github/workflows/pages.yml) compila `embed.js`, `ide.js` y sus páginas y los publica. En Settings, Pages, del repositorio, elige **Source: GitHub Actions**, una vez. El flujo de trabajo se ejecuta con cada push a `main`, y a mano (**Run workflow**), donde `tools_branch` dice desde qué rama de los demás proyectos compilar; `auto`, también tras un push, toma de cada uno `main`, o `dev` mientras su `main` sea más antiguo de lo que v32emu necesita (la tabla está en `tools/fetch.sh`; el registro dice qué se tomó). El emulador queda entonces en `https://OWNER.github.io/v32emu/`, y el IDE en `.../v32emu/ide.html`.

### Otro repositorio

Todas las Pages de un mismo propietario comparten una dirección, `https://OWNER.github.io`. Un repositorio con programas para el IDE no necesita, por tanto, ni compilación ni copia del IDE, solo una pequeña página que cargue `/v32emu/ide.js`. Con esto como `site/index.html`, y `main.c` a su lado:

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

`data-library` es para los tutoriales, y puede omitirse. Este flujo de trabajo, como `.github/workflows/pages.yml`, publica la carpeta (Settings, Pages, como arriba):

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

Quien no haya publicado un v32emu propio escribe la dirección completa de otro, `https://NAME.github.io/v32emu/ide.js`; entonces se ejecuta lo que ese propietario publique.

### Una dirección para todos

Como la dirección es compartida, también lo es el origen ([más abajo](#qué-se-guarda-dónde)). Cada carpeta de páginas tiene su propia lista de proyectos y sus propias tarjetas de memoria, así que dos repositorios no mezclan los suyos. `data-storage="NAME"` da una sola lista a páginas de carpetas distintas. Renombrar un repositorio o una carpeta oculta lo que los visitantes guardaron con el nombre antiguo. Y cualquier página de ese propietario puede leer y cambiar lo que las otras guardaron ([páginas de varias personas](#páginas-de-varias-personas-en-un-mismo-origen)).

### El sitio de v32ref

[v32ref](https://github.com/wedge1020/v32ref) hace esto para sus tutoriales. Su `tools/site.py` escribe una primera página y, para cada serie, una página cuyo `<div>` nombra los lenguajes, `data-library="../library/"`, el capítulo que leer (`data-read`) y el programa con el que empezar (`data-open`), y carga `../../v32emu/ide.js`. Su flujo de trabajo ejecuta `make site SITE=site` y publica esa carpeta.

## Qué se guarda dónde

| Dónde | Qué | Dura hasta que |
|---|---|---|
| servidor | los archivos que pones allí | los quitas |
| navegador, IndexedDB `/keep/FOLDER` | tarjetas de memoria, imágenes de disco, una BIOS soltada en la página, elecciones de dispositivos | el visitante borra los datos del sitio |
| navegador, IndexedDB `v32ide` | proyectos del IDE y sus archivos | lo mismo |
| navegador, localStorage | el idioma elegido, el último proyecto del IDE | lo mismo |
| el disco del visitante | lo que guarda, exporta o abre como carpeta | lo borra |

**IndexedDB** es una pequeña base de datos que el navegador mantiene para cada origen; **localStorage**, una tabla de cadenas más pequeña.
`FOLDER` es la dirección de la página hasta la última `/`, o `data-storage`. `/~ann/` y `/%7Eann/` son cadenas distintas,
así que enlaza siempre de la misma forma.

Sobre la privacidad: las páginas no envían nada de vuelta. Los proyectos, las tarjetas, lo que se teclea y las grabaciones se quedan en el navegador. El servidor
sabe lo que sabe cualquier servidor web: direcciones, horas y qué archivos se pidieron, en su registro de accesos. Un navegador en una
cuenta de laboratorio compartida conserva los proyectos del último usuario para el siguiente; una cuenta compartida también lo es aquí. Una ventana privada
no conserva nada tras cerrarse.

Di a los estudiantes que el navegador no es un lugar donde conservar el trabajo. **Guardar tarjeta** y **Exportar** sí sirven para eso.

### Tarjetas que se sobrescriben unas a otras

Dos páginas de una misma carpeta, o con un mismo `data-storage`, comparten un cajón. Cada una guarda solo lo que ha cambiado en ella, así que cartuchos distintos en
dos pestañas conservan sus tarjetas. El *mismo* cartucho abierto en dos pestañas tiene una tarjeta y dos consolas que escriben en ella: queda lo que se guardó el último, como con
dos procesos que escriben un mismo archivo.

Si un cartucho tiene que estar abierto dos veces, por ejemplo en un ejemplo junto a un ejercicio, da a cada página su propio `data-storage="NAME"`.

### Páginas de varias personas en un mismo origen

Las carpetas mantienen separadas a las páginas honradas. No son una protección: todas las páginas de `lab46.example.edu` son un solo origen, así que un
script en `/~ann/` puede leer y cambiar lo que las páginas de `/~bob/`, o tus propias páginas del IDE, guardaron en el navegador de *ese visitante*.
No queda expuesto nada del servidor. Si importa, por ejemplo porque abres las páginas de los propios estudiantes en el navegador en el que
preparas las soluciones, da a las páginas de usuario otro origen (un segundo nombre de host como `users.lab46.example.edu`), o
usa para ellas otro perfil del navegador.

## Carga del servidor

El servidor solo envía archivos. Compilar y emular usan el procesador del visitante.

| Visita | Se envía |
|---|---|
| primera visita a una página de cartucho | alrededor de 1 MB de `embed.js` (brotli), la página, el cartucho |
| visitas posteriores | unas pocas respuestas 304 |
| primera visita a una página del IDE | unos 3 MB de `ide.js` y `embed.js`, los archivos de la tarea; `media.js` (1 MB) si hace falta |

Treinta estudiantes que abren una tarea del IDE en el mismo minuto son unos 90 MB de archivos estáticos, una sola vez. Los discos sin `ro`
y la tarjeta inicial solo se obtienen la primera vez.

## Pruébalo

1. Sirve un directorio en local y abre una página:
   `python3 -m http.server -d /srv/www 8000 --bind 127.0.0.1`, con una página de prueba y `game.v32` en `/srv/www/test/`.
   El registro muestra un `GET` para la página, otro para `/v32emu/embed.js` y otro para `game.v32`.
2. Recarga la página. Con `python3 -m http.server`, que envía una fecha y ningún ETag, `game.v32` responde 304.
3. Haz una página con `data-features="-debugger"` y pulsa F9: no pasa nada, y el botón ha desaparecido.
4. Haz `alpha.html` y `beta.html` en una carpeta para dos cartuchos que guarden en la tarjeta, y repite la pérdida
   descrita [más arriba](#tarjetas-que-se-sobrescriben-unas-a-otras). Después añade `data-storage="alpha"` a una y comprueba que deja de ocurrir.
5. Añade a tu servidor la cabecera CSP sin `'wasm-unsafe-eval'`. La página se queda en «Cargando el emulador…», y la
   consola del navegador (F12) nombra la directiva.
6. Ejecuta `curl -sI -H 'Accept-Encoding: br' https://YOUR-HOST/v32emu/embed.js`, y repítelo con
   `-H 'If-None-Match: "..."'` y el ETag que recibiste. La segunda respuesta es 304.

Anterior: [Compilar v32emu para la web](07-building-for-the-web.es.md) · Arriba: [Índice](README.es.md) · Siguiente: [Dentro de la página del emulador](09-inside-the-page.es.md)
