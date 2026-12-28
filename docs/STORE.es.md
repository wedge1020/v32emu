[English](STORE.md) | **Español** | [Français](STORE.fr.md)

# Los proyectos del IDE en el servidor web

El IDE web guarda los proyectos en el navegador del visitante. Con **v32store** en el servidor web puede guardarlos en la carpeta de cada estudiante allí, `~/public_html/v32/` si no se indica otra. Un proyecto es una carpeta corriente: los mismos archivos están en cada equipo desde el que entra el estudiante, y en una terminal del servidor, donde se pueden compilar o entregar.

Está apagado hasta que se configuran las dos mitades: `v32store` en el servidor y `data-server` en la página (o `SERVER=` en `make ide`). `v32emu --ide` no cambia; trabaja en carpetas de su propio equipo como antes.

## Cómo funciona

`v32store` es un pequeño programa CGI en C (`server/v32store.c`). **Se ejecuta como el estudiante**, así que los archivos son suyos, y las cuotas y los permisos valen como en una terminal. La página entra con una **clave** que `v32store setup` crea para cada estudiante; no es la contraseña de la cuenta.

De forma predeterminada nadie más puede leer los proyectos (modo 0700). El servidor web tampoco los muestra a los visitantes, aunque estén dentro de `public_html`.

## Instalarlo

```sh
make store && sudo make store-install      # gmake and doas on OpenBSD
cc -O2 -o v32store server/v32store.c       # or without make: one file, no libraries
```

`store-install` pone el programa en `/usr/local/bin` y un ejemplo de los ajustes, con los valores predeterminados, en `/etc/v32store.conf`. Después cada estudiante ejecuta esto una vez, en el servidor:

```text
$ v32store setup
Projects:  ~/public_html/v32   (others cannot read them)
Program:   ~/public_html/cgi-bin/v32store.cgi
Your key:  abcd-efgh-jkmn-pqrs
```

`v32store key` vuelve a mostrar la clave; `v32store newkey` crea otra y la anterior deja de valer. Para toda una clase, como root: `su NOMBRE -c '/usr/local/bin/v32store setup'` para cada uno.

### OpenBSD: httpd y slowcgi

El httpd de OpenBSD no tiene suEXEC. En su lugar, cada estudiante tiene un proceso `slowcgi` propio, que se ejecuta como ese estudiante. `server/openbsd.sh` los inicia y muestra lo que va en `/etc/httpd.conf`:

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

- `connection max request body` hace falta: el límite propio de httpd es 1 MB. Debe ser algo mayor que `max-file`.
- Los bloques `location` van antes que otros más generales: cuenta el primero que coincide.
- Los procesos slowcgi terminan con el sistema. Pon la línea de `start`, con la ruta completa del script, en `/etc/rc.local`. Para un grupo: `start $(getent group cprog | cut -d: -f4 | tr , ' ')`.
- `ide.js`, `embed.js` y tus páginas van dentro de `/var/www/htdocs`.
- Si las carpetas web de los estudiantes son `/var/www/users/NOMBRE`, pon `folder = /var/www/users/%u/v32`. El estudiante debe ser dueño de `/var/www/users/NOMBRE`; `/var/www/users` puede tener 0711. Pon los bloques de `v32store.cgi` antes del que sirve `/~*`.

### Apache con suEXEC

Activa `userdir`, `suexec` y `cgid` (o `cgi`), y permite este único programa:

```apache
<Directory "/home/*/public_html/cgi-bin">
    <Files "v32store.cgi">
        Options +ExecCGI
        SetHandler cgi-script
    </Files>
</Directory>
```

Debian y Ubuntu necesitan el paquete `apache2-suexec-pristine`. La carpeta personal debe dejar pasar al servidor web (`chmod o+x ~`). Un estudiante puede poner otro programa con ese nombre; se ejecuta como el estudiante y puede hacer lo que él puede hacer en una terminal.

### Un servidor que identifica él mismo a las personas

Con `login = server` el servidor web pide el nombre y la contraseña, y `v32store` toma el nombre de `REMOTE_USER`. No hay clave ni `setup`. El programa se ejecuta entonces como el servidor web, así que los archivos también son suyos, y los estudiantes llegan a ellos en una terminal solo si una ACL lo permite. Pon en `folder` un lugar fuera de lo que publica el servidor, por ejemplo `/srv/v32/%u`, y deja que el servidor web escriba en la carpeta que lo contiene.

```apache
# cp /usr/local/bin/v32store /usr/lib/cgi-bin/     (or wherever this server has its cgi-bin)
<Location "/cgi-bin/v32store">
    AuthType Basic
    AuthName "v32 IDE"
    AuthUserFile "/etc/apache2/v32.htpasswd"
    Require valid-user
</Location>
```

La página lleva entonces `data-server="/cgi-bin/v32store"`. La identificación debe cubrir esa dirección, y conviene pedirla también para la página.

## La página

```html
<div data-v32ide
     data-server="/~{user}/cgi-bin/v32store.cgi" data-server-folder="cs1320"
     data-project="week5" data-files="main.c,week5.h"></div>
<script src="/v32emu/ide.js"></script>
```

| Atributo | |
|---|---|
| `data-server="DIRECCIÓN"` | guarda allí los proyectos. Con `{user}` en ella la página pide también el nombre, y así una página sirve para toda la clase. Vacío: en el navegador, aunque el IDE se haya hecho con `SERVER=` |
| `data-server-folder="NOMBRE"` | una carpeta propia para un curso, también `2027/cs1320`. Así dos cursos pueden tener cada uno su `week5` |

`make ide SERVER='/~{user}/cgi-bin/v32store.cgi'` lo convierte en el valor predeterminado de toda página que use ese `ide.js`. La dirección debe estar en el mismo servidor que la página. Con `ide = /v32emu/ide.js` en los ajustes, `setup` crea también una página para el estudiante, `~/public_html/v32ide.html`.

Lo que ve un estudiante: la página pide el nombre y la clave una vez en cada pestaña. Lo escrito se guarda al cabo de segundo y medio. Si no se llega al servidor, la página lo dice, conserva el texto y vuelve a intentarlo. Si un archivo ha cambiado en dos lugares, pregunta cuál conservar. Los cambios hechos en otra parte aparecen en 15 segundos como mucho. Los proyectos que ya estaban en el navegador se quedan allí; **Exportar** e **Importar** los traen.

## Ajustes

`/etc/v32store.conf`, líneas `NOMBRE = VALOR`. Un nombre mal escrito es un error, no se pasa por alto.

| Nombre | Predeterminado | |
|---|---|---|
| `login` | `key` | `key` o `server` |
| `folder` | `public_html/v32` | dentro de la carpeta personal, o desde `/`, con `%u` para el nombre |
| `visible` | `no` | `yes`: todos pueden leer los proyectos de todos |
| `max-file` | `16M` | un archivo |
| `max-total` | `256M` | todos los proyectos de un estudiante |
| `max-files`, `max-projects` | `5000`, `200` | archivos de un proyecto; proyectos |
| `keep-deleted` | `20` | los proyectos borrados van a `.v32ide/deleted/` en la carpeta; se conservan tantos |
| `cgi` | `yes` | `no`: `setup` no crea nada en `~/public_html`, para servidores que inician `v32store` con `slowcgi -u` |
| `ide` | | la dirección de `ide.js`, para la página que crea `setup` |

## Lo que hay que saber de la seguridad

- **Usa https.** Por http la clave se puede leer por el camino; el diálogo de entrada lo dice.
- **Las páginas de un mismo nombre de servidor se fían unas de otras.** Si los estudiantes pueden publicar páginas con scripts bajo el mismo nombre (`/~bob/`), una de ellas, abierta en la pestaña donde alguien ha entrado, puede leer su clave. Un nombre de servidor propio para el IDE y `v32store`, sin páginas de estudiantes, lo evita. Una clave da acceso a los proyectos de ese estudiante y a nada más.
- La clave se guarda solo mientras la pestaña está abierta. En un equipo compartido, cierra la pestaña y no dejes que el navegador recuerde la clave.
- `v32store` no sigue enlaces simbólicos dentro de la carpeta, y no muestra archivos ocultos ni `obj`, `bin`, `build` y `node_modules`.
- Los límites hacen pequeños los errores. No detienen a un estudiante, que tiene los mismos derechos en una terminal: para eso están las cuotas del sistema.
- Lo guardado sigue siendo trabajo del estudiante bajo su palabra: como en cualquier página, lo que [la página permite](IDE.es.md) no se impone en el servidor.

## Si no funciona

| La página dice | Mira |
|---|---|
| no hay espacio para NOMBRE | el nombre; no se ejecutó `setup`; falta el `location` de este estudiante |
| ... no es v32store, o no se ejecuta (403, 500, 502) | el registro del servidor web; Apache: `suexec.log`, carpetas en las que el grupo puede escribir; OpenBSD: ¿está en marcha el slowcgi del estudiante? |
| there is no key for www | se ejecuta como el servidor web: suEXEC o `slowcgi -u` no están actuando |
| demasiado grande, con 1 MB, en OpenBSD | `connection max request body` |

`tests/store_apache.py` prueba todo esto con un Apache real. Crea cuentas, así que ejecútalo solo en un contenedor.
