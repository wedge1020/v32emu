#!/bin/sh
# openbsd.sh start|stop|conf NAME... : the IDE's projects on OpenBSD, with its own httpd and slowcgi (docs/STORE.md, "OpenBSD").
#   conf    prints, for each student, the lines for the server's block in /etc/httpd.conf
#   start   as root: a slowcgi for each student, running as that student; again: a new one in its place
#   stop    as root: ends them
# httpd has no suEXEC. In its place each student has a slowcgi, a small process that sleeps until it is needed. The names can come from a group:
# openbsd.sh start $(getent group class | cut -d: -f4 | tr , ' ')
# V32STORE: where the program is
program=${V32STORE:-/usr/local/bin/v32store}
what=$1
[ $# -ge 2 ] || { sed -n '2,8s/^# \{0,1\}//p' "$0"; exit 2; }
shift
for u in "$@"; do
    case $u in root|*[!A-Za-z0-9._-]*|-*|.*) echo "openbsd.sh: not a student's name: $u" >&2; exit 2 ;; esac
    id "$u" >/dev/null 2>&1 || { echo "openbsd.sh: no account $u" >&2; exit 1; }
done
stop() { pkill -f -x "([^ ]*/)?slowcgi -p / -u $(echo "$1" | sed 's/[.]/[.]/g') -s /var/www/run/v32store-$(echo "$1" | sed 's/[.]/[.]/g')[.]sock"; }
for u in "$@"; do
    case $what in
    conf) cat <<END
	location "/~$u/cgi-bin/v32store.cgi" {
		fastcgi {
			socket "/run/v32store-$u.sock"
			param SCRIPT_FILENAME "$program"
		}
	}
END
        ;;
    start) stop "$u" && sleep 1; ${SLOWCGI:-/usr/sbin/slowcgi} -p / -u "$u" -s "/var/www/run/v32store-$u.sock" || exit 1 ;;
    stop) stop "$u" || true ;;
    *) echo "openbsd.sh: start, stop or conf" >&2; exit 2 ;;
    esac
done
