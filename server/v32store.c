// v32store: projects of the web IDE, kept on the web server. A CGI program, and the command that sets it up. See docs/STORE.md.
//
// The web server starts it for each request, and it does what host/serve.c does for v32emu --ide: lists, reads and writes the files of projects, which are
// folders. ide/store.js is its client. Two ways to know whose folders:
//   login=key      it runs as the student (Apache's suEXEC, from ~/public_html/cgi-bin, the one place that suits every system; with OpenBSD's httpd, a slowcgi -u for each), and the page must send the key of ~/.local/v32emu/store/key
//   login=server   the web server has asked for the name and password, and says who it is in REMOTE_USER. It runs as the web server then
//
// What it never does: follow a symbolic link below the folder of the projects, touch a hidden file, or go out of that folder. Each part of a path is opened
// from the one before it (openat, O_NOFOLLOW), so that there is no moment between looking and opening. It needs POSIX and nothing else.
//
// Requests: GET or POST only (Apache's usual settings for ~/public_html refuse PUT and DELETE), always with the header X-V32-Store: 1, which a page of
// another site cannot send. ?do=WHAT, p=PROJECT, f=FILE, d=FOLDER (a course, or 2027/course: its projects are apart from the others)
//   POST start -> {version, user, made}   GET projects -> [name, ...]   POST new p -> name   POST forget p: into .v32ide/deleted   GET list p -> [[file, size, time], ...]
//   GET file p f   POST put p f, X-V32-Time: what the page knows, "new" or "any" -> the new time, or 412 and the time it has   POST drop p f   GET about p   POST keep p
#ifdef __linux__                                    // the BSDs and macOS show everything unless one asks for less
#define _GNU_SOURCE
#endif
#include <ctype.h>
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <pwd.h>
#include <stdarg.h>
#include <stddef.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/file.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <time.h>
#include <unistd.h>
#include "../host/version.h"
#if defined __GNUC__ && !defined __clang__
#pragma GCC diagnostic ignored "-Wformat-truncation"        // names are bounded before, and what is cut is refused by the system
#endif

#ifndef CONF
#define CONF "/etc/v32store.conf"
#endif
#define OWN ".v32ide"                               // in the folder of the projects: options and breakpoints, the lock, what was deleted
#define KEY ".local/v32emu/store/key"
#define KEYCHARS "abcdefghjkmnpqrstuvwxyz23456789"  // none that look alike
#define PATH_ 2048
#ifdef __APPLE__
#define MTIME st_mtimespec
#else
#define MTIME st_mtim
#endif

// ---- the settings: /etc/v32store.conf, lines NAME = VALUE ----
static char     root_is[PATH_] = "public_html/v32", ide_is[PATH_] = "", conf[PATH_] = CONF;
static bool     by_key = true, visible = false, with_cgi = true;
static uint64_t max_file = 16 << 20, max_total = 256 << 20, max_files = 5000, max_projects = 200, keep_deleted = 20;

static bool in_cgi;
static void fail(const char *status, const char *format, ...);

static uint64_t amount(const char *v, const char *name)      // 16M
{
    char *end;
    if (!isdigit((unsigned char)*v)) fail("500 Internal Server Error", "%s: %s is not a number: %s", conf, name, v);
    uint64_t n = strtoull(v, &end, 10);
    int shift = tolower((unsigned char)*end) == 'k' ? 10 : tolower((unsigned char)*end) == 'm' ? 20 : tolower((unsigned char)*end) == 'g' ? 30 : 0;
    if (shift) end++;
    if (*end || n > (uint64_t)1 << 40) fail("500 Internal Server Error", "%s: %s is not a number: %s", conf, name, v);
    return n << shift;
}
static void settings(void)
{
    const char *other = getenv("V32STORE_CONF");    // set by the server's own configuration or by v32store.cgi; what a browser sends is called HTTP_...
    if (other) snprintf(conf, sizeof conf, "%s", other);
    FILE *f = fopen(conf, "r");
    if (!f) { if (errno == ENOENT && !other) return; fail("500 Internal Server Error", "%s: %s", conf, strerror(errno)); }
    char line[PATH_ + 100];
    while (fgets(line, sizeof line, f)) {
        char *n = line + strspn(line, " \t"), *v = strchr(n, '=');
        n[strcspn(n, "\r\n")] = 0;
        if (!*n || *n == '#') continue;
        if (!v) fail("500 Internal Server Error", "%s: not NAME = VALUE: %s", conf, n);
        *v++ = 0;
        for (char *e = n + strlen(n); e > n && isspace((unsigned char)e[-1]); ) *--e = 0;
        v += strspn(v, " \t");
        for (char *e = v + strlen(v); e > v && isspace((unsigned char)e[-1]); ) *--e = 0;
        if      (!strcmp(n, "folder")) snprintf(root_is, sizeof root_is, "%s", v);
        else if (!strcmp(n, "ide")) snprintf(ide_is, sizeof ide_is, "%s", v);
        else if (!strcmp(n, "login") && (!strcmp(v, "key") || !strcmp(v, "server"))) by_key = *v == 'k';
        else if (!strcmp(n, "visible") && (!strcmp(v, "yes") || !strcmp(v, "no"))) visible = *v == 'y';
        else if (!strcmp(n, "cgi") && (!strcmp(v, "yes") || !strcmp(v, "no"))) with_cgi = *v == 'y';
        else if (!strcmp(n, "max-file")) max_file = amount(v, n);
        else if (!strcmp(n, "max-total")) max_total = amount(v, n);
        else if (!strcmp(n, "max-files")) max_files = amount(v, n);
        else if (!strcmp(n, "max-projects")) max_projects = amount(v, n);
        else if (!strcmp(n, "keep-deleted")) keep_deleted = amount(v, n);
        else fail("500 Internal Server Error", "%s: not known: %s = %s", conf, n, v);      // a misspelled rule must not go unnoticed
    }
    fclose(f);
    if (!*root_is) fail("500 Internal Server Error", "%s: folder is empty", conf);
    if (!by_key && root_is[0] == '/' && !strstr(root_is, "%u")) fail("500 Internal Server Error", "%s: folder needs %%u in it, the name of the student", conf);
}

// ---- answers ----
typedef struct { char *p; size_t n, room; } buf;
static void add(buf *b, const void *data, size_t n)
{
    if (b->n + n + 1 > b->room) {
        b->room = (b->n + n + 1) * 2;
        if (!(b->p = realloc(b->p, b->room))) { b->n = 0; fail("500 Internal Server Error", "out of memory"); }
    }
    memcpy(b->p + b->n, data, n);
    b->p[b->n += n] = 0;
}
static void adds(buf *b, const char *s) { add(b, s, strlen(s)); }
static void quoted(buf *b, const char *s)
{
    adds(b, "\"");
    for (; *s; s++) {
        char t[8];
        if (*s == '"' || *s == '\\') { t[0] = '\\'; t[1] = *s; t[2] = 0; adds(b, t); }
        else if ((unsigned char)*s < ' ') { snprintf(t, sizeof t, "\\u%04x", *s); adds(b, t); }
        else add(b, s, 1);
    }
    adds(b, "\"");
}
static uint64_t to_come(void) { const char *l = getenv("CONTENT_LENGTH"); return l && isdigit((unsigned char)*l) ? strtoull(l, NULL, 10) : 0; }
static bool taken_in;
static void head(const char *status, const char *type, size_t n)
{
    if (!taken_in) {                                // what was sent has to be read, or the web server ends the connection and the answer is lost
        char t[16384];
        for (uint64_t left = to_come() < 128 << 20 ? to_come() : 128 << 20; left; ) { size_t k = fread(t, 1, left < sizeof t ? (size_t)left : sizeof t, stdin); if (!k) break; left -= k; }
        taken_in = true;
    }
    printf("Status: %s\r\nContent-Type: %s\r\nContent-Length: %zu\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nX-V32-Store: 1\r\n\r\n", status, type, n);
}
static void say(const char *status, const char *t) { head(status, "text/plain; charset=utf-8", strlen(t)); fputs(t, stdout); fflush(stdout); exit(0); }
static void json(buf *b) { head("200 OK", "application/json", b->n); fwrite(b->p, 1, b->n, stdout); fflush(stdout); exit(0); }
static void fail(const char *status, const char *format, ...)
{
    char t[PATH_ * 2];
    va_list a;
    va_start(a, format); vsnprintf(t, sizeof t, format, a); va_end(a);
    if (in_cgi) say(status, t);
    fprintf(stderr, "v32store: %s\n", t);
    exit(1);
}
static void trouble(const char *what)               // what the system said
{
    if (errno == ENOSPC || errno == EDQUOT) fail("507 Insufficient Storage", "no space left");
    fail(errno == ENOENT || errno == ENOTDIR || errno == ELOOP ? "404 Not Found" : errno == EACCES || errno == EPERM ? "403 Forbidden" : "500 Internal Server Error", "%s: %s", what, strerror(errno));
}

// ---- names and folders ----

// "gfx/ship.png": no .., nothing hidden, letters in UTF-8; the same rule as in host/serve.c, so that a project can go to any system
static bool good_name(const char *f, bool one)
{
    if (!*f || strlen(f) > 600) return false;
    for (const unsigned char *p = (const unsigned char *)f; *p; ) {
        if (*p == '.' || *p == '/') return false;
        size_t n = 0;
        for (; p[n] && p[n] != '/'; n++) {
            if (p[n] < ' ' || strchr("\\:*?\"<>|", p[n])) return false;
            if (p[n] < 0x80) continue;
            int more = p[n] >= 0xC2 && p[n] < 0xE0 ? 1 : p[n] >= 0xE0 && p[n] < 0xF0 ? 2 : p[n] >= 0xF0 && p[n] < 0xF5 ? 3 : 0;
            if (!more) return false;
            while (more--) if ((p[++n] & 0xC0) != 0x80) return false;
        }
        if (n > 200) return false;
        p += n;
        if (*p == '/' && (one || !*++p)) return false;
    }
    return true;
}
// login=server: the files are the web server's, and the group's bits are what lets an ACL give them to the student as well
static int folder_mode(void) { return visible ? 0755 : by_key ? 0700 : 0770; }
static int file_mode(void) { return visible ? 0644 : by_key ? 0600 : 0660; }

// From the folder `at`, down `path`, making what is not there if `make`. `links`: may parts of it be symbolic links? -1 and errno
static int down(int at, const char *path, bool make, bool links)
{
    char part[PATH_];
    int here = openat(at, ".", O_RDONLY | O_DIRECTORY | O_CLOEXEC);
    while (here >= 0 && *path) {
        size_t n = strcspn(path, "/");
        if (n) {
            if (n >= sizeof part) { close(here); errno = ENAMETOOLONG; return -1; }
            memcpy(part, path, n); part[n] = 0;
            if (!strcmp(part, "..")) { close(here); errno = EACCES; return -1; }
            if (make && mkdirat(here, part, (mode_t)folder_mode()) && errno != EEXIST) { int e = errno; close(here); errno = e; return -1; }
            int next = openat(here, part, O_RDONLY | O_DIRECTORY | O_CLOEXEC | (links ? 0 : O_NOFOLLOW)), e = errno;
            close(here); errno = e;
            here = next;
        }
        path += n; path += strspn(path, "/");
    }
    return here;
}
// The folder that holds the file `f` of the folder `at`; *last: the file's own name
static int folder_of(int at, const char *f, bool make, const char **last)
{
    char dir[PATH_];
    const char *s = strrchr(f, '/');
    *last = s ? s + 1 : f;
    snprintf(dir, sizeof dir, "%.*s", s ? (int)(s - f) : 0, f);
    return down(at, dir, make, false);
}

static void file_time(const struct stat *s, char out[40]) { snprintf(out, 40, "%lld%09ld", (long long)s->MTIME.tv_sec, (long)s->MTIME.tv_nsec); }
static bool a_file(int dir, const char *name, struct stat *s) { return !fstatat(dir, name, s, AT_SYMLINK_NOFOLLOW) && S_ISREG(s->st_mode); }

static char *read_all(int dir, const char *name, uint64_t most, size_t *size)      // NULL and errno
{
    struct stat s;
    int f = openat(dir, name, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC);
    if (f < 0) return NULL;
    if (fstat(f, &s) || !S_ISREG(s.st_mode)) { close(f); errno = ENOENT; return NULL; }
    if ((uint64_t)s.st_size > most) { close(f); errno = EFBIG; return NULL; }
    size_t n = 0, room = (size_t)s.st_size;
    char *p = malloc(room + 1);
    while (p && n < room) { ssize_t k = read(f, p + n, room - n); if (k < 0 && errno == EINTR) continue; if (k <= 0) break; n += (size_t)k; }
    close(f);
    if (p) p[n] = 0;
    *size = n;
    return p;
}
// Beside the old file first, so that a full disk leaves that as it is. close() is asked too: over a network, that is where a full quota shows
static bool write_all(int dir, const char *name, const char *data, size_t n, mode_t mode)
{
    char fresh[60];
    struct stat was;
    if (a_file(dir, name, &was)) mode = was.st_mode & 0777;
    snprintf(fresh, sizeof fresh, ".v32store-%ld", (long)getpid());
    unlinkat(dir, fresh, 0);
    int f = openat(dir, fresh, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC, 0600), e = 0;
    if (f < 0) return false;
    while (n && !e) { ssize_t k = write(f, data, n); if (k < 0) { if (errno != EINTR) e = errno; } else { data += k; n -= (size_t)k; } }
    if (!e && fchmod(f, mode)) e = errno;
    if (!e && fsync(f) && errno != EINVAL) e = errno;
    if (close(f) && !e) e = errno;
    if (!e && renameat(dir, fresh, dir, name)) e = errno;
    if (e) { unlinkat(dir, fresh, 0); errno = e; }
    return !e;
}

// What there is below a folder, as the page wants it. Not what a build makes, nothing hidden, no links; `all`: the build folders too, for the sum
typedef struct { buf *out; uint64_t count, bytes; bool all; } walk;
static void look(int dir, const char *path, walk *w, int depth)      // takes `dir`
{
    DIR *d = fdopendir(dir);
    if (!d) { close(dir); return; }
    for (struct dirent *e; (e = readdir(d)) && w->count <= max_files * (w->all ? max_projects + 1 : 1); ) {
        const char *n = e->d_name;
        char full[PATH_], t[80], time[40];
        struct stat s;
        if (n[0] == '.' || (!w->all && (!strcmp(n, "node_modules") || !strcmp(n, "obj") || !strcmp(n, "bin") || !strcmp(n, "build")))) continue;
        if (snprintf(full, sizeof full, "%s%s%s", path, *path ? "/" : "", n) >= (int)sizeof full || (!w->all && !good_name(full, false))) continue;
        if (fstatat(dir, n, &s, AT_SYMLINK_NOFOLLOW)) continue;
        if (S_ISDIR(s.st_mode)) {
            int in = depth < 24 ? openat(dir, n, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC) : -1;
            if (in >= 0) look(in, full, w, depth + 1);
        } else if (S_ISREG(s.st_mode)) {
            w->count++; w->bytes += (uint64_t)s.st_size;
            if (!w->out) continue;
            file_time(&s, time);
            adds(w->out, w->count > 1 ? ",[" : "[");
            quoted(w->out, full);
            snprintf(t, sizeof t, ",%lld,\"%s\"]", (long long)s.st_size, time);
            adds(w->out, t);
        }
    }
    closedir(d);
}
static bool erase(int dir, const char *name, int depth)      // a folder and all in it
{
    if (!unlinkat(dir, name, 0)) return true;
    int in = depth < 40 ? openat(dir, name, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC) : -1;
    if (in < 0) return false;
    DIR *d = fdopendir(in);
    if (!d) { close(in); return false; }
    for (struct dirent *e; (e = readdir(d)); ) if (strcmp(e->d_name, ".") && strcmp(e->d_name, "..")) erase(in, e->d_name, depth + 1);
    closedir(d);
    return !unlinkat(dir, name, AT_REMOVEDIR);
}

// ---- whose folder ----
static char user[128], home[PATH_], shown[PATH_ * 2];

static const struct passwd *me(void)
{
    const struct passwd *p = getpwuid(geteuid());
    if (!p) fail("500 Internal Server Error", "v32store runs as an account without a name (%ld)", (long)geteuid());
    return p;
}
static void with_name(char *out, size_t size, const char *s)  // %u -> the user's name
{
    size_t n = 0;
    for (; *s && n + 1 < size; s++) {
        if (s[0] == '%' && s[1] == 'u') { int k = snprintf(out + n, size - n, "%s", user); n += (size_t)k < size - n ? (size_t)k : size - n - 1; s++; }
        else out[n++] = *s;
    }
    out[n] = 0;
}
// The folder of the projects. What the administrator has written may lead over links; what a student could have put in its place (login=server) may not, or one
// student's folder could be made to lead into another's
static int projects_folder(void)
{
    char trusted[PATH_], rest[PATH_];
    with_name(rest, sizeof rest, root_is);
    if (root_is[0] != '/') {
        snprintf(trusted, sizeof trusted, "%s", home);
        snprintf(shown, sizeof shown, "~/%s", rest);
    } else {
        const char *u = by_key ? NULL : strstr(root_is, "%u");
        size_t n = u ? (size_t)(u - root_is) : 1;
        while (n > 1 && root_is[n - 1] != '/') n--;
        snprintf(trusted, sizeof trusted, "%.*s", (int)n, root_is);
        const char *mine = by_key ? strstr(root_is, "%u") : NULL;
        if (mine) {                                 // straight to the student's own folder: the one with everybody's may be closed to a look (0711)
            char part[PATH_];
            snprintf(part, sizeof part, "%.*s", (int)(mine - root_is + (ptrdiff_t)strcspn(mine, "/")), root_is);
            with_name(trusted, sizeof trusted, part);
            n = strlen(trusted);
        }
        snprintf(shown, sizeof shown, "%s", rest);
        memmove(rest, rest + n, strlen(rest + n) + 1);
    }
    int at = open(trusted, O_RDONLY | O_DIRECTORY | O_CLOEXEC);
    if (at < 0) { if (errno == EACCES) fail("500 Internal Server Error", "v32store, running as %s, may not open %s", me()->pw_name, trusted); trouble(trusted); }
    int r = down(at, rest, true, by_key);
    if (r < 0) {
        if (errno == EACCES || errno == EPERM || errno == EROFS) fail("500 Internal Server Error", "v32store, running as %s, may not write in %s", me()->pw_name, shown);
        if (errno == ELOOP || errno == ENOTDIR) fail("500 Internal Server Error", "%s is a link, or not a folder", shown);
        trouble(shown);
    }
    close(at);
    return r;
}

static void only_key(char *s) { char *o = s; for (; *s; s++) if (isalnum((unsigned char)*s)) *o++ = (char)tolower((unsigned char)*s); *o = 0; }
static bool read_key(char *key, size_t size)
{
    char path[PATH_ + 40];
    size_t n = 0;
    struct stat s;
    snprintf(path, sizeof path, "%s/" KEY, home);
    int f = open(path, O_RDONLY | O_CLOEXEC);
    if (f < 0) return false;
    if (!fstat(f, &s) && s.st_mode & 077) { close(f); fail("500 Internal Server Error", "others may read the key: chmod 600 ~/" KEY); }
    for (ssize_t k; n < size - 1 && (k = read(f, key + n, size - 1 - n)) > 0; ) n += (size_t)k;
    close(f);
    key[n] = 0;
    key[strcspn(key, "\r\n")] = 0;
    return true;
}
static void who(void)
{
    const char *said = getenv("REMOTE_USER");
    if (by_key) {
        const struct passwd *p = me();
        snprintf(user, sizeof user, "%s", p->pw_name); snprintf(home, sizeof home, "%s", p->pw_dir);
        char key[200], got[200];
        if (!read_key(key, sizeof key))
            fail("500 Internal Server Error", "there is no key for %s, as which v32store runs. That should be the student: v32store setup makes the key. If it is the web server's own account, suEXEC or slowcgi -u is not at work", user);
        snprintf(got, sizeof got, "%s", getenv("HTTP_X_V32_KEY") ? getenv("HTTP_X_V32_KEY") : "");
        only_key(key); only_key(got);
        size_t n = strlen(key);
        unsigned char d = n < 12 || strlen(got) != n;
        for (size_t i = 0; !d && i < n; i++) d |= (unsigned char)(key[i] ^ got[i]);
        if (d) { if (*got) sleep(1); fail("403 Forbidden", "the key is not right"); }
        return;
    }
    if (!said || !*said) fail("500 Internal Server Error", "the web server has asked nobody to sign in (no REMOTE_USER)");
    size_t n = strlen(said);
    if (n >= sizeof user || said[0] == '.' || said[0] == '-' || strspn(said, "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-") != n) fail("403 Forbidden", "this name cannot have a folder");
    snprintf(user, sizeof user, "%s", said);
    if (root_is[0] != '/') {
        const struct passwd *p = getpwnam(user);
        if (!p) fail("403 Forbidden", "there is no account %s on this computer", user);
        snprintf(home, sizeof home, "%s", p->pw_dir);
    }
}

// ---- requests ----
static bool argument(const char *name, char *out, size_t size)
{
    size_t n = strlen(name);
    const char *q = getenv("QUERY_STRING");
    for (const char *p = q; p; p = strchr(p, '&') ? strchr(p, '&') + 1 : NULL) {
        if (strncmp(p, name, n) || p[n] != '=') continue;
        size_t k = 0;
        for (p += n + 1; *p && *p != '&'; k++) {
            if (k == size - 1) return false;
            if (*p == '%') {
                char hex[3] = { p[1], p[1] ? p[2] : 0, 0 };
                if (!isxdigit((unsigned char)hex[0]) || !isxdigit((unsigned char)hex[1])) return false;
                out[k] = (char)strtoul(hex, NULL, 16);
                if (!out[k]) return false;
                p += 3;
            } else out[k] = *p++;
        }
        out[k] = 0;
        return true;
    }
    return false;
}
static char *body(uint64_t most, size_t *size)
{
    uint64_t n = to_come();
    if (n > most) fail("413 Content Too Large", "%llu", (unsigned long long)most);
    char *p = malloc((size_t)n + 1);
    if (!p) fail("500 Internal Server Error", "out of memory");
    taken_in = true;
    if (fread(p, 1, (size_t)n, stdin) != n) fail("400 Bad Request", "it did not all arrive");      // a connection that broke must not leave half a file
    p[n] = 0;
    *size = (size_t)n;
    return p;
}

static int base, root, own;                         // the folder of all projects; that of this page's course, or the same; its .v32ide
static bool a_course(int at, const char *name) { char p[300]; struct stat s; snprintf(p, sizeof p, "%s/" OWN, name); return !fstatat(at, p, &s, AT_SYMLINK_NOFOLLOW); }
static int a_project(const char *name)
{
    if (a_course(root, name)) fail("404 Not Found", "no such project");      // but a folder of projects: not to be deleted as one
    int d = openat(root, name, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
    if (d < 0) { if (errno == ENOENT || errno == ENOTDIR || errno == ELOOP) fail("404 Not Found", "no such project"); trouble(name); }
    return d;
}
static int by_name(const void *a, const void *b) { return strcmp(*(char *const *)a, *(char *const *)b); }
static char **folders(int at, size_t *n)            // sorted
{
    char **l = NULL;
    size_t room = 0;
    int again = openat(at, ".", O_RDONLY | O_DIRECTORY | O_CLOEXEC);
    DIR *d = again < 0 ? NULL : fdopendir(again);
    *n = 0;
    if (!d) trouble(shown);
    for (struct dirent *e; (e = readdir(d)); ) {
        struct stat s;
        if (!good_name(e->d_name, true) || fstatat(at, e->d_name, &s, AT_SYMLINK_NOFOLLOW) || !S_ISDIR(s.st_mode) || a_course(at, e->d_name)) continue;
        if (*n == room && !(l = realloc(l, (room = room * 2 + 16) * sizeof *l))) fail("500 Internal Server Error", "out of memory");
        if (!(l[(*n)++] = strdup(e->d_name))) fail("500 Internal Server Error", "out of memory");
    }
    closedir(d);
    if (*n) qsort(l, *n, sizeof *l, by_name);
    return l;
}
static int one_at_a_time(void)                      // until this program ends
{
    int f = openat(own, "lock", O_RDWR | O_CREAT | O_NOFOLLOW | O_CLOEXEC, 0600);
    if (f < 0) trouble("lock");
    while (flock(f, LOCK_EX) && errno == EINTR) ;    // where a network disk has no locks, without
    return f;
}
static void new_project(const char *wanted)
{
    char name[140];
    size_t n;
    folders(root, &n);
    if (n >= max_projects) fail("409 Conflict", "there are %zu projects already, which is as many as there may be", n);
    snprintf(name, sizeof name, "%s", wanted);
    for (int k = 2; mkdirat(root, name, (mode_t)folder_mode()); k++) {
        if (errno != EEXIST || k > 9999) trouble(name);
        snprintf(name, sizeof name, "%s-%d", wanted, k);
    }
    buf b = { 0 };
    quoted(&b, name);
    json(&b);
}
static void forget(const char *name)                // not gone at once: .v32ide/deleted/NAME.20270115-101500
{
    char to[400], about[300], stamp[40];
    time_t now = time(NULL);
    size_t n;
    close(a_project(name));
    int bin = down(own, "deleted", true, false);
    if (bin < 0) trouble("deleted");
    strftime(stamp, sizeof stamp, "%Y%m%d-%H%M%S", localtime(&now));
    snprintf(to, sizeof to, "%s.%s", name, stamp);
    for (int k = 2; !faccessat(bin, to, F_OK, 0); k++) snprintf(to, sizeof to, "%s.%s-%d", name, stamp, k);
    if (renameat(root, name, bin, to)) trouble(name);
    snprintf(about, sizeof about, "%s.json", name);
    unlinkat(own, about, 0);
    for (char **l = folders(bin, &n); n > keep_deleted; ) {      // the one deleted first goes: by the date behind the name
        size_t old = 0;
        for (size_t i = 1; i < n; i++) if (strcmp(strrchr(l[i], '.'), strrchr(l[old], '.')) < 0) old = i;
        erase(bin, l[old], 0);
        l[old] = l[--n];
    }
    say("200 OK", "");
}
static void put(const char *project, const char *f)
{
    size_t n;
    char *data = body(max_file, &n), time[40] = "";
    const char *last, *known = getenv("HTTP_X_V32_TIME");
    struct stat s;
    one_at_a_time();
    int p = a_project(project), dir = folder_of(p, f, true, &last);
    if (dir < 0) trouble(f);
    bool there = a_file(dir, last, &s);
    if (there) file_time(&s, time);
    if (!known) known = "new";
    if (strcmp(known, "any") && strcmp(known, there ? time : "new") && there) say("412 Precondition Failed", time);
    walk all = { .all = true }, mine = { 0 };
    uint64_t was = there ? (uint64_t)s.st_size : 0;
    look(dup(base), "", &all, 0);
    if (n > was && all.bytes - was + n > max_total) fail("507 Insufficient Storage", "no space left");
    if (!there) { look(dup(p), "", &mine, 0); if (mine.count >= max_files) fail("409 Conflict", "there are %llu files in this project, which is as many as there may be", (unsigned long long)mine.count); }
    if (!write_all(dir, last, data, n, (mode_t)file_mode())) trouble(f);
    if (!a_file(dir, last, &s)) trouble(f);
    file_time(&s, time);
    say("200 OK", time);
}

static void request(void)
{
    const char *method = getenv("REQUEST_METHOD"), *mark = getenv("HTTP_X_V32_STORE");
    char what[20], name[300], f[1300], d[300] = "", about[320];
    buf b = { 0 };
    size_t n;
    bool get = !strcmp(method, "GET"), post = !strcmp(method, "POST");
    settings();
    umask(visible ? 022 : by_key ? 077 : 007);
    if (!mark || strcmp(mark, "1")) fail("403 Forbidden", "v32store %s: this address is for the IDE, not for reading", VERSION);
    if (!get && !post) fail("405 Method Not Allowed", "GET or POST");
    if (!argument("do", what, sizeof what)) fail("400 Bad Request", "what?");
    who();
    base = projects_folder();
    if (argument("d", d, sizeof d) && (!good_name(d, false) || strlen(d) > 250)) fail("400 Bad Request", "not a folder's name");
    root = *d ? down(base, d, true, false) : base;
    if (root < 0) trouble(d);
    for (char *cut = d; (cut = strchr(cut, '/')); cut++) {      // 2027/course: 2027 is no project either
        char mark[PATH_];
        snprintf(mark, sizeof mark, "%.*s/" OWN, (int)(cut - d), d);
        if (mkdirat(base, mark, 0700) && errno != EEXIST) trouble(d);
    }
    if (mkdirat(root, OWN, 0700) && errno != EEXIST) trouble(shown);
    own = openat(root, OWN, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
    if (own < 0) trouble(OWN);

    if (post && !strcmp(what, "start")) {
        char made[PATH_ * 2 + 300];
        snprintf(made, sizeof made, "%s%s%s", shown, *d ? "/" : "", d);
        adds(&b, "{\"version\":"); quoted(&b, VERSION); adds(&b, ",\"user\":"); quoted(&b, user); adds(&b, ",\"made\":"); quoted(&b, made); adds(&b, "}");
        json(&b);
    }
    if (get && !strcmp(what, "projects")) {
        char **l = folders(root, &n);
        adds(&b, "[");
        for (size_t i = 0; i < n; i++) { if (i) adds(&b, ","); quoted(&b, l[i]); }
        adds(&b, "]");
        json(&b);
    }
    if (!argument("p", name, sizeof name) || !good_name(name, true) || strlen(name) > 120) fail("400 Bad Request", "not a project's name");
    snprintf(about, sizeof about, "%s.json", name);
    if (post && !strcmp(what, "new")) { one_at_a_time(); new_project(name); }
    if (post && !strcmp(what, "forget")) { one_at_a_time(); forget(name); }
    if (get && !strcmp(what, "list")) {
        walk w = { .out = &b };
        adds(&b, "[");
        look(a_project(name), "", &w, 0);
        if (w.count > max_files) fail("409 Conflict", "there are too many files in this folder to be one project");
        adds(&b, "]");
        json(&b);
    }
    if (get && !strcmp(what, "about")) {
        char *t = read_all(own, about, 1 << 20, &n);
        adds(&b, t && n ? t : "{}");
        json(&b);
    }
    if (post && !strcmp(what, "keep")) {
        char *t = body(1 << 20, &n);
        close(a_project(name));
        one_at_a_time();
        if (!write_all(own, about, t, n, 0600)) trouble(about);
        say("200 OK", "");
    }
    if (!argument("f", f, sizeof f) || !good_name(f, false)) fail("400 Bad Request", "not a file's name");
    if (get && !strcmp(what, "file")) {
        const char *last;
        int dir = folder_of(a_project(name), f, false, &last);
        char *t = dir < 0 ? NULL : read_all(dir, last, (uint64_t)1 << 30, &n);
        if (!t) trouble(f);
        head("200 OK", "application/octet-stream", n);
        fwrite(t, 1, n, stdout);
        fflush(stdout);
        exit(0);
    }
    if (post && !strcmp(what, "put")) put(name, f);
    if (post && !strcmp(what, "drop")) {
        const char *last;
        struct stat s;
        one_at_a_time();
        int p = a_project(name), dir = folder_of(p, f, false, &last);
        if (dir < 0 || !a_file(dir, last, &s)) { errno = ENOENT; trouble(f); }
        if (unlinkat(dir, last, 0)) trouble(f);
        for (char *cut; (cut = strrchr(f, '/')); ) { *cut = 0; if (unlinkat(p, f, AT_REMOVEDIR)) break; }      // folders that are empty now
        say("200 OK", "");
    }
    fail("400 Bad Request", "%s: not known", what);
}

// ---- the command: what a student, or the administrator for them, runs once ----
static void make_key(char out[24])
{
    FILE *f = fopen("/dev/urandom", "rb");
    int n = 0;
    if (!f) fail("", "/dev/urandom: %s", strerror(errno));
    for (int i = 0; i < 16; ) {
        int c = fgetc(f);
        if (c == EOF) fail("", "/dev/urandom gave nothing");
        if (c >= 248) continue;                     // 8 * 31: each letter as likely as the others
        if (i && i % 4 == 0) out[n++] = '-';
        out[n++] = KEYCHARS[c % 31]; i++;
    }
    out[n] = 0;
    fclose(f);
}
static void where_am_i(const char *argv0, char *out)
{
    char t[PATH_ * 2], real[PATH_MAX];
    const char *p = strchr(argv0, '/') ? "" : getenv("PATH");
    for (; p; p = strchr(p, ':') ? strchr(p, ':') + 1 : NULL) {
        if (*argv0 && strchr(argv0, '/')) snprintf(t, sizeof t, "%s", argv0); else snprintf(t, sizeof t, "%.*s/%s", (int)strcspn(p, ":"), p, argv0);
        if (!access(t, X_OK) && realpath(t, real)) {
            if (strchr(real, '\'')) break;
            snprintf(out, PATH_, "%s", real);
            return;
        }
    }
    fail("", "cannot tell where I am: start me with my whole path");
}
static bool own_file(int dir, const char *name, const char *text, mode_t mode)
{
    if (!write_all(dir, name, text, strlen(text), mode)) return false;
    return !fchmodat(dir, name, mode, 0);
}
static void setup(const char *argv0, bool fresh_key)
{
    char program[PATH_], key[200] = "", text[PATH_ * 3];
    struct stat s;
    if (!by_key) fail("", "%s says login = server: nothing to set up for each student", conf);
    if (geteuid() == 0) fail("", "run this as the student, not as root: su NAME -c \"/usr/local/bin/v32store setup\"");
    umask(077);
    int h = open(home, O_RDONLY | O_DIRECTORY | O_CLOEXEC);
    if (h < 0) trouble(home);
    int k = down(h, ".local/v32emu/store", true, true);
    if (k < 0) trouble("~/.local/v32emu/store");
    if (fresh_key || !read_key(key, sizeof key)) {
        make_key(key);
        snprintf(text, sizeof text, "%s\n", key);
        if (!own_file(k, "key", text, 0600)) trouble("~/" KEY);
        if (fresh_key) { printf("Your new key:  %s\n", key); return; }
    }
    if (!with_cgi) {                                // the web server starts this program itself, with slowcgi -u for instance: nothing for it in the student's folder
        close(projects_folder());
        printf("Projects:  %s%s\nYour key:  %s\n", shown, visible ? "" : "   (others cannot read them)", key);
        return;
    }
    if (fstatat(h, "public_html", &s, 0) && mkdirat(h, "public_html", 0755)) trouble("~/public_html");
    int web = openat(h, "public_html", O_RDONLY | O_DIRECTORY | O_CLOEXEC);
    if (web < 0) trouble("~/public_html");
    if (fstat(h, &s) || !(s.st_mode & 01)) printf("note: the web server cannot go through your home folder:  chmod o+x ~\n");
    if (mkdirat(web, "cgi-bin", 0755) && errno != EEXIST) trouble("~/public_html/cgi-bin");
    int cgi = openat(web, "cgi-bin", O_RDONLY | O_DIRECTORY | O_CLOEXEC);
    if (cgi < 0) trouble("~/public_html/cgi-bin");
    // suEXEC runs nothing from a folder that others may write to
    if (fstat(web, &s) || fchmod(web, (s.st_mode | 0711) & 07777 & ~(mode_t)022)) trouble("~/public_html");
    if (fstat(cgi, &s) || fchmod(cgi, (s.st_mode | 0711) & 07777 & ~(mode_t)022)) trouble("~/public_html/cgi-bin");
    close(projects_folder());
    where_am_i(argv0, program);
    int n = snprintf(text, sizeof text, "#!/bin/sh\n# v32store setup made this: the web IDE saves through it, as you (docs/STORE.md)\n");
    if (getenv("V32STORE_CONF")) {
        if (strchr(conf, '\'')) fail("", "a name without ' please: %s", conf);
        n += snprintf(text + n, sizeof text - (size_t)n, "export V32STORE_CONF='%s'\n", conf);
    }
    snprintf(text + n, sizeof text - (size_t)n, "exec '%s'\n", program);
    if (!own_file(cgi, "v32store.cgi", text, 0755)) trouble("~/public_html/cgi-bin/v32store.cgi");
    printf("Projects:  %s%s\nProgram:   ~/public_html/cgi-bin/v32store.cgi\n", shown, visible ? "" : "   (others cannot read them)");
    if (*ide_is) {
        if (fstatat(web, "v32ide.html", &s, AT_SYMLINK_NOFOLLOW)) {
            snprintf(text, sizeof text, "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>v32 IDE</title>\n"
                     "<style>body { margin: 0; background: #12181f; }</style>\n</head>\n<body>\n<div data-v32ide data-server=\"cgi-bin/v32store.cgi\"></div>\n<script src=\"%s\"></script>\n</body>\n</html>\n", ide_is);
            if (!own_file(web, "v32ide.html", text, 0644)) trouble("~/public_html/v32ide.html");
        }
        printf("Page:      ~/public_html/v32ide.html\n");
    }
    printf("Your key:  %s\n\nThe IDE asks for the key. Whoever has it can read and change your projects. v32store key shows it again, v32store newkey makes another.\n", key);
}

int main(int argc, char **argv)
{
    if (getenv("REQUEST_METHOD")) { in_cgi = true; request(); return 0; }      // the arguments may come from the address: not looked at
    const char *what = argc > 1 ? argv[1] : "";
    if (argc == 2 && !strcmp(what, "--version")) { puts("v32store " VERSION); return 0; }
    if (argc != 2 || (strcmp(what, "setup") && strcmp(what, "key") && strcmp(what, "newkey"))) {
        fputs("v32store " VERSION ": keeps the web IDE's projects on the web server (docs/STORE.md)\n\n"
              "  v32store setup    for a student: the folder, ~/public_html/cgi-bin/v32store.cgi and a key. Can be run again\n"
              "  v32store key      show the key\n  v32store newkey   another key; the old one no longer works\n\nSettings: " CONF "\n", argc > 1 && strcmp(what, "--help") ? stderr : stdout);
        return argc > 1 && strcmp(what, "--help") ? 2 : 0;
    }
    settings();
    const struct passwd *p = me();
    snprintf(user, sizeof user, "%s", p->pw_name); snprintf(home, sizeof home, "%s", p->pw_dir);
    if (!strcmp(what, "key")) {
        char key[200];
        if (!read_key(key, sizeof key)) fail("", "no key yet: v32store setup");
        puts(key);
    } else setup(argv[0], !strcmp(what, "newkey"));
    return 0;
}
