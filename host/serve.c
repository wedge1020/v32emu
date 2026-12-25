// The IDE's own small web server. See serve.h.
//
// Who may use it: only programs on this computer reach it (127.0.0.1), and everything under /api/ needs a key that is made anew each time v32emu starts. The page
// gets it with the address and sends it in a header, which a page from elsewhere cannot do; Host and Origin are checked too. What it gives access to: the
// folders in the list of projects, and nothing they link to outside. A folder comes into the list by the command line, by the system's own folder dialog, or
// because the IDE made it; the page cannot name one.
#ifdef _WIN32
#define _CRT_RAND_S
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
typedef SOCKET sock;
#define close_socket closesocket
#define NO_SOCKET INVALID_SOCKET
#else
#include <arpa/inet.h>
#include <limits.h>
#include <netinet/in.h>
#include <poll.h>
#include <signal.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <unistd.h>
typedef int sock;
#define close_socket close
#define NO_SOCKET (-1)
#endif
#include <stddef.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "serve.h"
#include "files.h"
#include "lang.h"
#include "version.h"

#define PATH_ 1400
#define MOST_BODY ((size_t)256 << 20)
#define MOST_FILES 20000
#define PROJECTS 200

static char web[PATH_], home[PATH_], made_in[PATH_], key[33], ticket[33], own_host[2][40];
static int  port, pages;
static bool window_here, had_pages;
static Uint64 last_page;
static sock listening = NO_SOCKET;
static SDL_Mutex *lock, *writing;                   // of everything in this file; of the projects' files
static SDL_Condition *finished;
static SDL_AtomicInt visitors;
static struct { char *name, *path; } project[PROJECTS];
static int projects;

// ---- text that grows ----
typedef struct { char *p; size_t n, room; bool bad; } buf;
static void add(buf *b, const void *data, size_t n)
{
    if (b->n + n + 1 > b->room) {
        size_t room = (b->n + n + 1) * 2;
        char *p = SDL_realloc(b->p, room);
        if (!p) { b->bad = true; return; }
        b->p = p; b->room = room;
    }
    SDL_memcpy(b->p + b->n, data, n);
    b->p[b->n += n] = 0;
}
static void adds(buf *b, const char *s) { add(b, s, SDL_strlen(s)); }
static void quoted(buf *b, const char *s)
{
    adds(b, "\"");
    for (; *s; s++) {
        char t[8];
        if (*s == '"' || *s == '\\') { t[0] = '\\'; t[1] = *s; t[2] = 0; adds(b, t); }
        else if ((unsigned char)*s < ' ') { SDL_snprintf(t, sizeof t, "\\u%04x", *s); adds(b, t); }
        else add(b, s, 1);
    }
    adds(b, "\"");
}

static bool secret(char out[33])                    // 128 bits from the system
{
    unsigned char r[16];
#ifdef _WIN32
    for (int i = 0; i < 4; i++) { unsigned v; if (rand_s(&v)) return false; SDL_memcpy(r + 4 * i, &v, 4); }
#else
    FILE *f = fopen("/dev/urandom", "rb");
    bool ok = f && fread(r, 1, sizeof r, f) == sizeof r;
    if (f) fclose(f);
    if (!ok) return false;
#endif
    for (int i = 0; i < 16; i++) SDL_snprintf(out + 2 * i, 3, "%02x", r[i]);
    return true;
}
static bool same_secret(const char *a, const char *b)
{
    unsigned char d = SDL_strlen(b) != 32 || SDL_strlen(a) != 32;
    for (int i = 0; !d && i < 32; i++) d |= a[i] ^ b[i];
    return !d;
}

// ---- files: only in a project's folder ----

// "gfx/ship.png": no .., no hidden files or folders, nothing that is more than a name
static bool good_name(const char *f)
{
    if (!*f || SDL_strlen(f) > 600) return false;
    for (const char *p = f; *p; ) {
        size_t n = 0;
        while (p[n] && p[n] != '/') { if ((unsigned char)p[n] < ' ' || SDL_strchr("\\:*?\"<>|", p[n])) return false; n++; }
        if (!n || p[0] == '.') return false;
#ifdef _WIN32
        static const char *const device[] = { "con", "prn", "aux", "nul", "com", "lpt" };
        if (p[n - 1] == '.' || p[n - 1] == ' ') return false;
        for (int i = 0; i < 6; i++) {
            size_t d = 3 + (i > 3 && SDL_isdigit((unsigned char)p[3]));
            if (n >= d && !SDL_strncasecmp(p, device[i], 3) && (i < 4 || d == 4) && (n == d || p[d] == '.')) return false;
        }
#endif
        p += n;
        if (*p == '/' && !*++p) return false;
    }
    return true;
}

// Is what is there of `path`, once links are followed, still below `root`? `real` gets where a file that exists truly is
static bool inside(const char *root, const char *path, char *real)
{
    if (real) SDL_strlcpy(real, path, PATH_);
#ifdef _WIN32
    char p[PATH_];
    SDL_strlcpy(p, path, sizeof p);
    for (size_t i = SDL_strlen(root) + 1; ; i++) if (!p[i] || p[i] == '/') {      // no link at all on the way
        char c = p[i];
        p[i] = 0;
        DWORD a = GetFileAttributesA(p);
        if (a != INVALID_FILE_ATTRIBUTES && a & FILE_ATTRIBUTE_REPARSE_POINT) return false;
        if (!(p[i] = c)) return true;
    }
#else
    char p[PATH_], r[PATH_MAX], top[PATH_MAX];
    SDL_strlcpy(p, path, sizeof p);
    if (!realpath(root, top)) return false;
    bool whole = true;
    while (!realpath(p, r)) {
        char *s = SDL_strrchr(p, '/');
        if (!s || s == p) return false;
        *s = 0; whole = false;
    }
    size_t n = SDL_strlen(top);
    if (SDL_strncmp(r, top, n) || (r[n] && r[n] != '/' && n > 1)) return false;
    if (real && whole) SDL_strlcpy(real, r, PATH_);
    return true;
#endif
}

static bool project_path(const char *name, char *out)
{
    bool ok = false;
    SDL_LockMutex(lock);
    for (int i = 0; i < projects; i++) if (!SDL_strcmp(project[i].name, name)) { SDL_strlcpy(out, project[i].path, PATH_); ok = true; break; }
    SDL_UnlockMutex(lock);
    return ok;
}
static bool file_path(const char *name, const char *f, char *out)
{
    char root[PATH_], path[PATH_];
    if (!project_path(name, root) || !good_name(f)) return false;
    if (SDL_snprintf(path, sizeof path, "%s/%s", root, f) >= (int)sizeof path) return false;
    return inside(root, path, out);
}

// The files of a project, as the page wants them: [["gfx/ship.png", size, "time"], ...]. Without `out` only their number and a sum that changes when one of them does
typedef struct { buf *out; const char *root; size_t skip; int count, depth; Uint64 sum; } walk;
static void sum(walk *w, const void *data, size_t n) { for (const unsigned char *p = data; n--; p++) w->sum = (w->sum ^ *p) * 0x100000001B3ull; }
static SDL_EnumerationResult SDLCALL seen(void *data, const char *dir, const char *name)
{
    walk *w = data;
    char path[PATH_];
    SDL_PathInfo info;
    // as ide.js does: what a build makes, and what is hidden
    if (name[0] == '.' || !SDL_strcmp(name, "node_modules") || !SDL_strcmp(name, "obj") || !SDL_strcmp(name, "bin") || !SDL_strcmp(name, "build")) return SDL_ENUM_CONTINUE;
    size_t n = SDL_strlen(dir);
    if (SDL_snprintf(path, sizeof path, "%s%s%s", dir, n && (dir[n - 1] == '/' || dir[n - 1] == '\\') ? "" : "/", name) >= (int)sizeof path) return SDL_ENUM_CONTINUE;
    for (char *p = path + w->skip; *p; p++) if (*p == '\\') *p = '/';
    if (!SDL_GetPathInfo(path, &info) || !good_name(path + w->skip)) return SDL_ENUM_CONTINUE;
#ifdef _WIN32
    DWORD a = GetFileAttributesA(path);
    if (a != INVALID_FILE_ATTRIBUTES && a & FILE_ATTRIBUTE_REPARSE_POINT) return SDL_ENUM_CONTINUE;
#else
    struct stat s;                                  // a link to a folder could lead round in circles; one to a file must stay in here
    if (lstat(path, &s) || (S_ISLNK(s.st_mode) && (info.type != SDL_PATHTYPE_FILE || !inside(w->root, path, NULL)))) return SDL_ENUM_CONTINUE;
#endif
    if (info.type == SDL_PATHTYPE_DIRECTORY) {
        if (w->depth < 24) { w->depth++; SDL_EnumerateDirectory(path, seen, w); w->depth--; }
        return w->count > MOST_FILES ? SDL_ENUM_SUCCESS : SDL_ENUM_CONTINUE;
    }
    if (info.type != SDL_PATHTYPE_FILE) return SDL_ENUM_CONTINUE;
    if (++w->count > MOST_FILES) return SDL_ENUM_SUCCESS;
    if (w->out) {
        char t[80];
        adds(w->out, w->count > 1 ? ",[" : "[");
        quoted(w->out, path + w->skip);
        SDL_snprintf(t, sizeof t, ",%" SDL_PRIu64 ",\"%" SDL_PRIs64 "\"]", info.size, (Sint64)info.modify_time);
        adds(w->out, t);
    }
    Uint64 was = w->sum;                            // the order in which a folder is read may differ: each file's sum by itself, added up
    w->sum = 0xCBF29CE484222325ull;
    sum(w, path + w->skip, SDL_strlen(path + w->skip)); sum(w, &info.size, sizeof info.size); sum(w, &info.modify_time, sizeof info.modify_time);
    w->sum += was;
    return SDL_ENUM_CONTINUE;
}
static walk look(const char *root, buf *out)
{
    walk w = { .out = out, .root = root, .skip = SDL_strlen(root) + 1 };
    SDL_EnumerateDirectory(root, seen, &w);
    return w;
}

static bool file_time(const char *path, char out[24])
{
    SDL_PathInfo info;
    if (!SDL_GetPathInfo(path, &info) || info.type != SDL_PATHTYPE_FILE) { out[0] = 0; return false; }
    SDL_snprintf(out, 24, "%" SDL_PRIs64, (Sint64)info.modify_time);
    return true;
}

// Beside the old file first, so that a full disk leaves that as it is
static bool write_file(const char *path, const void *data, size_t n)
{
    char fresh[PATH_ + 20], dir[PATH_];
    SDL_strlcpy(dir, path, sizeof dir);
    char *s = SDL_strrchr(dir, '/');
    if (!s) return false;
    *s = 0;
    SDL_CreateDirectory(dir);
    SDL_snprintf(fresh, sizeof fresh, "%s/.v32ide-new", dir);
    if (SDL_SaveFile(fresh, data, n)) {
#ifndef _WIN32
        struct stat was;
        if (!stat(path, &was)) chmod(fresh, was.st_mode & 07777);
#endif
        if (SDL_RenamePath(fresh, path)) return true;
    }
    SDL_RemovePath(fresh);
    return SDL_GetPathInfo(path, NULL) && SDL_SaveFile(path, data, n);      // a folder where nothing new may be made, but this file may be changed
}

// ---- the list of projects: ~/.local/v32emu/ide/projects, a line NAME<tab>FOLDER for each, the last one used first ----

static void keep_projects(void)                     // with the lock
{
    char path[PATH_ + 20];
    buf b = { 0 };
    adds(&b, "");
    for (int i = 0; i < projects; i++) { adds(&b, project[i].name); adds(&b, "\t"); adds(&b, project[i].path); adds(&b, "\n"); }
    SDL_snprintf(path, sizeof path, "%side/projects", home);
    if (!b.bad) write_file(path, b.p, b.n);
    SDL_free(b.p);
}
static bool is_folder(const char *path) { SDL_PathInfo i; return SDL_GetPathInfo(path, &i) && i.type == SDL_PATHTYPE_DIRECTORY; }
static int  called(const char *name) { for (int i = 0; i < projects; i++) if (!SDL_strcasecmp(project[i].name, name)) return i; return -1; }
static void read_projects(void)
{
    char path[PATH_ + 20];
    SDL_snprintf(path, sizeof path, "%side/projects", home);
    char *text = SDL_LoadFile(path, NULL);
    for (char *p = text, *next; p && *p; p = next) {
        for (next = p; *next && *next != '\n'; ) next++;
        if (*next) *next++ = 0;
        char *tab = SDL_strchr(p, '\t');
        if (!tab || projects == PROJECTS) continue;
        *tab = 0;
        if (called(p) >= 0) continue;
        project[projects].name = SDL_strdup(p);
        project[projects++].path = SDL_strdup(tab + 1);
    }
    SDL_free(text);
}
static void to_front(int i)
{
    char *n = project[i].name, *p = project[i].path;
    SDL_memmove(project + 1, project, (size_t)i * sizeof *project);
    project[0].name = n; project[0].path = p;
}
// Its name in the list: the folder's, with a number if another one is called so
static bool add_project(const char *folder, char *name, size_t size)
{
    char path[PATH_], base[200], t[220];
#ifdef _WIN32
    if (!GetFullPathNameA(folder, sizeof path, path, NULL)) return SDL_SetError(T("no folder %s"), folder);
    for (char *p = path; *p; p++) if (*p == '\\') *p = '/';
#else
    char real[PATH_MAX];
    if (!realpath(folder, real)) return SDL_SetError(T("no folder %s"), folder);
    SDL_strlcpy(path, real, sizeof path);
#endif
    size_t n = SDL_strlen(path);
    while (n > 1 && path[n - 1] == '/') path[--n] = 0;
    if (!is_folder(path) || SDL_strpbrk(path, "\t\r\n")) return SDL_SetError(T("no folder %s"), folder);
    SDL_LockMutex(lock);
    int i = 0;
    while (i < projects && SDL_strcmp(project[i].path, path)) i++;
    if (i == projects) {
        SDL_strlcpy(base, *files_name(path) ? files_name(path) : "project", sizeof base);
        SDL_strlcpy(t, base, sizeof t);
        for (int k = 2; called(t) >= 0; k++) SDL_snprintf(t, sizeof t, "%s-%d", base, k);
        if (projects == PROJECTS) { i = --projects; SDL_free(project[i].name); SDL_free(project[i].path); }      // the one not used for the longest time
        project[projects].name = SDL_strdup(t);
        project[projects++].path = SDL_strdup(path);
    }
    if (name) SDL_strlcpy(name, project[i].name, size);
    to_front(i);
    keep_projects();
    SDL_UnlockMutex(lock);
    return true;
}
static bool new_project(const char *wanted, char *name, size_t size)
{
    char base[120], path[PATH_ + 200], t[140];
    if (!good_name(wanted) || SDL_strchr(wanted, '/') || SDL_strlen(wanted) > 100) return false;
    SDL_strlcpy(base, wanted, sizeof base);
    SDL_strlcpy(t, base, sizeof t);
    for (int k = 2; ; k++) {
        SDL_LockMutex(lock);
        bool taken = called(t) >= 0;
        SDL_UnlockMutex(lock);
        SDL_snprintf(path, sizeof path, "%s/%s", made_in, t);
        if (!taken && !SDL_GetPathInfo(path, NULL)) break;
        SDL_snprintf(t, sizeof t, "%s-%d", base, k);
    }
    return SDL_CreateDirectory(path) && add_project(path, name, size);
}
bool serve_project(const char *folder) { return add_project(folder, NULL, 0); }

static bool about_path(const char *name, char *out) // breakpoints and options are kept here, not in the project
{
    char root[PATH_];
    if (!project_path(name, root)) return false;
    walk w = { .sum = 0xCBF29CE484222325ull };
    sum(&w, root, SDL_strlen(root));
    SDL_snprintf(out, PATH_, "%side/about/%016" SDL_PRIx64 ".json", home, w.sum);
    return true;
}

// ---- HTTP: one request for each connection ----

typedef struct {
    sock s;
    char method[8], path[1024], query[2048], key[64], ticket[64], time[32], host[80], origin[120];
    char *body; size_t size;
} request;

static bool send_all(sock s, const char *p, size_t n)
{
    while (n) {
        int k = (int)send(s, p, n > 1 << 20 ? 1 << 20 : (int)n, 0);
        if (k <= 0) return false;
        p += k; n -= (size_t)k;
    }
    return true;
}
static void answer(request *r, const char *status, const char *type, const void *data, size_t n)
{
    char head[700];
    // nothing here belongs into another site's page, and no address with a key into the log of one
    int k = SDL_snprintf(head, sizeof head, "HTTP/1.1 %s\r\nContent-Type: %s\r\nContent-Length: %" SDL_PRIu64 "\r\nConnection: close\r\nCache-Control: no-cache\r\nX-Content-Type-Options: nosniff\r\n"
                         "Referrer-Policy: no-referrer\r\nCross-Origin-Resource-Policy: same-origin\r\nContent-Security-Policy: frame-ancestors 'none'\r\n\r\n", status, type, (Uint64)n);
    if (send_all(r->s, head, (size_t)k) && SDL_strcmp(r->method, "HEAD")) send_all(r->s, data, n);
}
static void answers(request *r, const char *status, const char *text) { answer(r, status, "text/plain; charset=utf-8", text, SDL_strlen(text)); }
static void answer_json(request *r, buf *b)
{
    if (b->bad || !b->p) answers(r, "500 Internal Server Error", "out of memory"); else answer(r, "200 OK", "application/json", b->p, b->n);
    SDL_free(b->p);
}

static void decode(char *s)                         // %41, in place
{
    char *o = s;
    for (; *s; s++) {
        char hex[3] = { s[0] == '%' ? s[1] : 0, 0, 0 };
        if (hex[0] && s[2] && SDL_isxdigit((unsigned char)s[1]) && SDL_isxdigit((unsigned char)s[2])) { hex[1] = s[2]; *o++ = (char)SDL_strtoul(hex, NULL, 16); s += 2; }
        else *o++ = *s;
    }
    *o = 0;
}
static bool argument(const request *r, const char *name, char *out, size_t size)
{
    size_t n = SDL_strlen(name);
    for (const char *p = r->query; p; p = SDL_strchr(p, '&') ? SDL_strchr(p, '&') + 1 : NULL)
        if (!SDL_strncmp(p, name, n) && p[n] == '=') {
            size_t k = 0;
            for (p += n + 1; p[k] && p[k] != '&' && k < size - 1; k++) out[k] = p[k];
            if (p[k] && p[k] != '&') return false;
            out[k] = 0;
            decode(out);
            return true;
        }
    return false;
}

static bool read_request(request *r)
{
    static const struct { const char *name; size_t at, size; } wanted[] = {
#define HEADER(n, f) { n, offsetof(request, f), sizeof((request *)0)->f }
        HEADER("host:", host), HEADER("origin:", origin), HEADER("x-v32-key:", key), HEADER("x-v32-ticket:", ticket), HEADER("x-v32-time:", time) };
    char head[16384];
    size_t n = 0;
    char *end = NULL;
    while (!end) {
        if (n == sizeof head - 1) return false;
        int k = (int)recv(r->s, head + n, sizeof head - 1 - n, 0);
        if (k <= 0) return false;
        head[n += (size_t)k] = 0;
        end = SDL_strstr(head, "\r\n\r\n");        // what follows may be the beginning of the body, with zeros in it
        if (!end && SDL_strlen(head) != n) return false;
    }
    size_t used = (size_t)(end - head) + 4, length = 0;
    bool expects = false;
    end[2] = 0;
    char *line = SDL_strstr(head, "\r\n"), *a = SDL_strchr(head, ' '), *b = a ? SDL_strchr(a + 1, ' ') : NULL;
    if (!b || b > line || a - head >= (int)sizeof r->method || a[1] != '/') return false;
    *a = *b = 0;
    SDL_strlcpy(r->method, head, sizeof r->method);
    char *q = SDL_strchr(++a, '?');
    if (q) { *q++ = 0; if (SDL_strlcpy(r->query, q, sizeof r->query) >= sizeof r->query) return false; }
    if (SDL_strlcpy(r->path, a, sizeof r->path) >= sizeof r->path) return false;
    decode(r->path);
    for (line += 2; *line; ) {
        char *next = SDL_strstr(line, "\r\n");
        *next = 0;
        for (unsigned i = 0; i < SDL_arraysize(wanted); i++) {
            size_t k = SDL_strlen(wanted[i].name);
            if (SDL_strncasecmp(line, wanted[i].name, k)) continue;
            for (line += k; *line == ' '; ) line++;
            SDL_strlcpy((char *)r + wanted[i].at, line, wanted[i].size);
        }
        if (!SDL_strncasecmp(line, "content-length:", 15)) length = (size_t)SDL_strtoull(line + 15, NULL, 10);
        if (!SDL_strncasecmp(line, "transfer-encoding:", 18)) return false;
        if (!SDL_strncasecmp(line, "expect:", 7)) expects = true;
        line = next + 2;
    }
    // who asks is looked at before a body is taken in
    r->size = length;
    if (!length || SDL_strncmp(r->path, "/api/", 5) || !same_secret(r->key, key) || length > MOST_BODY) return true;
    r->body = SDL_malloc(length + 1);
    if (!r->body) return true;
    size_t got = SDL_min(n - used, length);
    SDL_memcpy(r->body, head + used, got);
    if (expects && !send_all(r->s, "HTTP/1.1 100 Continue\r\n\r\n", 25)) return false;
    while (got < length) {
        int k = (int)recv(r->s, r->body + got, length - got > 1 << 20 ? 1 << 20 : (int)(length - got), 0);
        if (k <= 0) return false;
        got += (size_t)k;
    }
    r->body[length] = 0;
    return true;
}

// ---- the pages ----

static void page(request *r)
{
    static const char start[] = "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>v32 IDE</title>\n"
        "<style>body { margin: 0; background: #12181f; }</style>\n</head>\n<body>\n<div data-v32ide data-local",
        rest[] = "><p style=\"margin:0;padding:35vh 16px 0;text-align:center;color:#8b98a5;font:15px/1.5 system-ui,sans-serif\">Loading the IDE&hellip;</p></div>\n<script src=\"ide.js\"></script>\n</body>\n</html>\n";
    char path[PATH_ + 40];
    buf b = { 0 };
    SDL_snprintf(path, sizeof path, "%s/library/library.json", web);
    adds(&b, start);
    if (SDL_GetPathInfo(path, NULL)) adds(&b, " data-library=\"library/\"");      // the tutorials
    adds(&b, rest);
    answer(r, "200 OK", "text/html; charset=utf-8", b.p, b.n);
    SDL_free(b.p);
}
static void web_file(request *r)
{
    static const char *const kind[][2] = { { ".js", "text/javascript; charset=utf-8" }, { ".html", "text/html; charset=utf-8" }, { ".json", "application/json" }, { ".css", "text/css; charset=utf-8" },
                                           { ".png", "image/png" }, { ".md", "text/plain; charset=utf-8" }, { ".wasm", "application/wasm" }, { ".gif", "image/gif" }, { ".jpg", "image/jpeg" } };
    char path[PATH_ + 1024];
    size_t n;
    if (!SDL_strcmp(r->path, "/")) { page(r); return; }
    SDL_snprintf(path, sizeof path, "%s%s", web, r->path);
    const char *type = "application/octet-stream", *dot = SDL_strrchr(r->path, '.');
    for (unsigned i = 0; dot && i < SDL_arraysize(kind); i++) if (!SDL_strcmp(dot, kind[i][0])) type = kind[i][1];
    SDL_PathInfo info;
    void *data = good_name(r->path + 1) && SDL_GetPathInfo(path, &info) && info.type == SDL_PATHTYPE_FILE ? SDL_LoadFile(path, &n) : NULL;
    if (data) answer(r, "200 OK", type, data, n); else answers(r, "404 Not Found", "not found");
    SDL_free(data);
}

// ---- /api/: what the page asks for ----

static void hand_over(serve_job *job)               // to the main thread, and wait for it
{
    SDL_Event e = { 0 };
    e.type = serve_event(); e.user.code = job->kind; e.user.data1 = job;
    if (!SDL_PushEvent(&e)) { SDL_strlcpy(job->error, SDL_GetError(), sizeof job->error); return; }
    SDL_LockMutex(lock);
    while (!job->done) SDL_WaitCondition(finished, lock);
    SDL_UnlockMutex(lock);
}
void serve_done(serve_job *job)
{
    SDL_LockMutex(lock);
    job->done = true;
    SDL_BroadcastCondition(finished);
    SDL_UnlockMutex(lock);
}

static SDL_EnumerationResult SDLCALL sweep(void *data, const char *dir, const char *name)
{
    char path[PATH_ * 2];
    (void)data;
    SDL_snprintf(path, sizeof path, "%s/%s", dir, name);
    SDL_RemovePath(path);
    return SDL_ENUM_CONTINUE;
}
static Uint32 word(const char *p) { const unsigned char *u = (const unsigned char *)p; return u[0] | u[1] << 8 | u[2] << 16 | (Uint32)u[3] << 24; }
// The cartridge and what the debugger reads: for each file the lengths of its name and of its data, 4 bytes each, the name, the data. The cartridge is the first.
// They go into a folder of their own, ide/run/NAME/, so that the program can start it again and the debugger finds the sources
static void run(request *r)
{
    serve_job *job = SDL_calloc(1, sizeof *job);
    char dir[PATH_] = "", path[PATH_ + 700], name[601];
    bool ok = job != NULL;
    job->kind = SERVE_RUN;
    SDL_LockMutex(writing);
    for (size_t at = 0; ok && at < r->size; ) {
        if (r->size - at < 8) { ok = false; break; }
        size_t n = word(r->body + at), size = word(r->body + at + 4);
        at += 8;
        if (n > 600 || n > r->size - at || size > r->size - at - n) { ok = false; break; }
        SDL_memcpy(name, r->body + at, n);
        name[n] = 0;
        if (SDL_strlen(name) != n || !good_name(name) || SDL_strchr(name, '/')) { ok = false; break; }
        if (!dir[0]) {
            char stem[200];
            SDL_strlcpy(stem, name, sizeof stem);
            char *dot = SDL_strrchr(stem, '.');
            if (!dot || SDL_strcmp(dot, ".v32")) { ok = false; break; }
            *dot = 0;
            if (!good_name(stem)) { ok = false; break; }
            SDL_snprintf(dir, sizeof dir, "%side/run/%s", home, stem);
            SDL_CreateDirectory(dir);
            SDL_EnumerateDirectory(dir, sweep, NULL);
        }
        SDL_snprintf(path, sizeof path, "%s/%s", dir, name);
        if (!job->path[0]) SDL_strlcpy(job->path, path, sizeof job->path);
        ok = SDL_SaveFile(path, r->body + at + n, size);
        at += n + size;
    }
    SDL_UnlockMutex(writing);
    if (!window_here) answers(r, "409 Conflict", T("There is no window on this computer to run it in"));
    else if (!ok || !job->path[0]) answers(r, "400 Bad Request", "not a cartridge");
    else {
        hand_over(job);
        if (job->error[0]) answers(r, "409 Conflict", job->error); else answers(r, "200 OK", "");
    }
    SDL_free(job);
}

static bool gone(sock s, int ms)                    // has the browser closed this connection? Waits for that a moment
{
    char c;
#ifdef _WIN32
    fd_set f; struct timeval t = { ms / 1000, ms % 1000 * 1000 };
    FD_ZERO(&f); FD_SET(s, &f);
    return select(0, &f, NULL, NULL, &t) > 0 && recv(s, &c, 1, 0) <= 0;
#else
    struct pollfd p = { s, POLLIN, 0 };
    return poll(&p, 1, ms) > 0 && recv(s, &c, 1, 0) <= 0;
#endif
}
// An answer that does not end: a line "changed" each time another program has changed a file of the project. It is also how v32emu knows that a page is open
static void events(request *r)
{
    static const char head[] = "HTTP/1.1 200 OK\r\nContent-Type: text/plain; charset=utf-8\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n\r\nhello\n";
    char name[300], root[PATH_];
    if (!argument(r, "p", name, sizeof name) || !project_path(name, root)) root[0] = 0;
    SDL_LockMutex(lock);
    pages++; had_pages = true;
    int i = root[0] ? called(name) : 0;
    if (i > 0) { to_front(i); keep_projects(); }    // the one used last: what v32emu --ide opens the next time
    SDL_UnlockMutex(lock);
    bool ok = send_all(r->s, head, sizeof head - 1);
    Uint64 was = root[0] ? look(root, NULL).sum : 0;
    int often = 500, quiet = 0;
    while (ok && !gone(r->s, often)) {
        if (root[0]) {
            Uint64 t = SDL_GetTicks(), now = look(root, NULL).sum;
            often = 500 + (int)SDL_min((SDL_GetTicks() - t) * 20, 10000);      // a large folder on a slow disk: less often
            if (now != was) { was = now; quiet = 0; ok = send_all(r->s, "changed\n", 8); continue; }
        }
        if (++quiet % 20 == 0) ok = send_all(r->s, "\n", 1);
    }
    SDL_LockMutex(lock); pages--; last_page = SDL_GetTicks(); SDL_UnlockMutex(lock);
}

static void api(request *r)
{
    const char *what = r->path + 5;
    bool get = !SDL_strcmp(r->method, "GET"), post = !SDL_strcmp(r->method, "POST"), put = !SDL_strcmp(r->method, "PUT");
    char name[300], f[1300], path[PATH_], time[24];
    buf b = { 0 };

    if (!SDL_strcmp(what, "start") && post) {       // the ticket of the address for the key: once
        SDL_LockMutex(lock);
        bool ok = same_secret(r->key, key) || (ticket[0] && same_secret(r->ticket, ticket));
        if (ok && r->ticket[0]) ticket[0] = 0;
        SDL_UnlockMutex(lock);
        if (!ok) { answers(r, "403 Forbidden", "the key is not right"); return; }
        adds(&b, "{\"key\":"); quoted(&b, key); adds(&b, ",\"version\":"); quoted(&b, VERSION); adds(&b, ",\"made\":"); quoted(&b, made_in);
        adds(&b, window_here ? ",\"window\":true}" : ",\"window\":false}");
        answer_json(r, &b);
        return;
    }
    if (!same_secret(r->key, key)) { answers(r, "403 Forbidden", "the key is not right"); return; }
    if (r->size && !r->body) { answers(r, "413 Content Too Large", "too large"); return; }

    if (!SDL_strcmp(what, "projects") && get) {
        adds(&b, "[");
        SDL_LockMutex(lock);
        for (int i = 0, n = 0; i < projects; i++) if (is_folder(project[i].path)) {      // on a disk that is not there now: it may come back
            adds(&b, n++ ? ",[" : "["); quoted(&b, project[i].name); adds(&b, ","); quoted(&b, project[i].path); adds(&b, "]");
        }
        SDL_UnlockMutex(lock);
        adds(&b, "]");
        answer_json(r, &b);
        return;
    }
    if (!SDL_strcmp(what, "choose") && post) {
        serve_job *job = SDL_calloc(1, sizeof *job);
        job->kind = SERVE_CHOOSE;
        hand_over(job);
        if (job->path[0] && !job->error[0] && !add_project(job->path, name, sizeof name)) SDL_strlcpy(job->error, SDL_GetError(), sizeof job->error);
        if (job->error[0]) answers(r, "409 Conflict", job->error);
        else { adds(&b, job->path[0] ? "" : "null"); if (job->path[0]) quoted(&b, name); answer_json(r, &b); }
        SDL_free(job);
        return;
    }
    if (!SDL_strcmp(what, "run") && post) { run(r); return; }
    if (!SDL_strcmp(what, "events") && get) { events(r); return; }
    if (!argument(r, "p", name, sizeof name)) { answers(r, "400 Bad Request", "which project?"); return; }
    if (!SDL_strcmp(what, "new") && post) {
        char got[300];
        if (!new_project(name, got, sizeof got)) { answers(r, "409 Conflict", T("The folder could not be made")); return; }
        quoted(&b, got);
        answer_json(r, &b);
        return;
    }
    if (!project_path(name, path)) { answers(r, "404 Not Found", "no such project"); return; }
    if (!SDL_strcmp(what, "forget") && post) {      // the folder stays
        SDL_LockMutex(lock);
        int i = called(name);
        if (i >= 0) { SDL_free(project[i].name); SDL_free(project[i].path); SDL_memmove(project + i, project + i + 1, (size_t)(--projects - i) * sizeof *project); keep_projects(); }
        SDL_UnlockMutex(lock);
        answers(r, "200 OK", "");
    } else if (!SDL_strcmp(what, "list") && get) {
        if (!is_folder(path)) { answers(r, "404 Not Found", T("The folder is not there")); return; }
        adds(&b, "[");
        if (look(path, &b).count > MOST_FILES) { SDL_free(b.p); answers(r, "409 Conflict", T("There are too many files in this folder to be one project")); return; }
        adds(&b, "]");
        answer_json(r, &b);
    } else if (!SDL_strcmp(what, "about") && (get || put)) {
        about_path(name, path);
        SDL_LockMutex(writing);
        if (get) {
            size_t n;
            void *data = SDL_LoadFile(path, &n);
            if (data) answer(r, "200 OK", "application/json", data, n); else answer(r, "200 OK", "application/json", "{}", 2);
            SDL_free(data);
        } else if (r->body && r->size < 1 << 20 && write_file(path, r->body, r->size)) answers(r, "200 OK", ""); else answers(r, "500 Internal Server Error", SDL_GetError());
        SDL_UnlockMutex(writing);
    } else if (!SDL_strcmp(what, "file")) {
        if (!argument(r, "f", f, sizeof f) || !file_path(name, f, path)) { answers(r, "403 Forbidden", T("This name cannot be a file of the project")); return; }
        if (get) {
            size_t n;
            void *data = file_time(path, time) ? SDL_LoadFile(path, &n) : NULL;
            if (data) answer(r, "200 OK", "application/octet-stream", data, n); else answers(r, "404 Not Found", "not found");
            SDL_free(data);
        } else if (put) {
            // X-V32-Time: the file as the page knows it, "" if it is new to it. If it is another now, the page is told and nothing is written
            SDL_LockMutex(writing);
            bool there = file_time(path, time), ok = !SDL_strcmp(r->time, "any") || !SDL_strcmp(r->time, there ? time : "new");
            if (!ok && there) { size_t n; void *data = SDL_LoadFile(path, &n); ok = data && n == r->size && !SDL_memcmp(data, r->body ? r->body : "", n); SDL_free(data); }
            if (!ok && !there) ok = true;           // deleted elsewhere: what is being edited is worth more
            if (!ok) answers(r, "412 Precondition Failed", time);
            else if (!write_file(path, r->body ? r->body : "", r->size)) answers(r, "500 Internal Server Error", SDL_GetError());
            else { file_time(path, time); answers(r, "200 OK", time); }
            SDL_UnlockMutex(writing);
        } else if (!SDL_strcmp(r->method, "DELETE")) {
            if (file_time(path, time) && !SDL_RemovePath(path)) answers(r, "500 Internal Server Error", SDL_GetError()); else answers(r, "200 OK", "");
        } else answers(r, "405 Method Not Allowed", "");
    } else answers(r, "404 Not Found", "not found");
}

static int SDLCALL visitor(void *data)
{
    request *r = data;
    if (read_request(r)) {
        bool ours = !SDL_strcmp(r->host, own_host[0]) || !SDL_strcmp(r->host, own_host[1]);      // not a name of somebody's that leads here
        bool from = !r->origin[0] || (!SDL_strncmp(r->origin, "http://", 7) && !SDL_strcmp(r->origin + 7, r->host));
        if (!ours || !from) answers(r, "403 Forbidden", "not from here");
        else if (!SDL_strncmp(r->path, "/api/", 5)) api(r);
        else if (SDL_strcmp(r->method, "GET") && SDL_strcmp(r->method, "HEAD")) answers(r, "405 Method Not Allowed", "");
        else web_file(r);
    }
#ifdef _WIN32
    shutdown(r->s, SD_SEND);
#else
    shutdown(r->s, SHUT_WR);
#endif
    char rest[4096];                                // of a body that was not wanted: closed on it, the answer could be lost
    for (int i = 0; i < 64 && recv(r->s, rest, sizeof rest, 0) > 0; i++) { }
    close_socket(r->s);
    SDL_free(r->body);
    SDL_free(r);
    SDL_AddAtomicInt(&visitors, -1);
    return 0;
}
static int SDLCALL doorman(void *data)
{
    (void)data;
    for (;;) {
        sock s = accept(listening, NULL, NULL);
        if (s == NO_SOCKET) { SDL_Delay(20); continue; }
#ifdef _WIN32
        DWORD t = 30000;
#else
        struct timeval t = { 30, 0 };
#endif
        setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, (const char *)&t, sizeof t);
        setsockopt(s, SOL_SOCKET, SO_SNDTIMEO, (const char *)&t, sizeof t);
        request *r = SDL_calloc(1, sizeof *r);
        SDL_Thread *th = NULL;
        if (r && SDL_AddAtomicInt(&visitors, 1) < 64) { r->s = s; if ((th = SDL_CreateThread(visitor, "visitor", r))) SDL_DetachThread(th); }
        if (!th) { if (r) SDL_AddAtomicInt(&visitors, -1); SDL_free(r); close_socket(s); }
    }
    return 0;
}

// ---- for main.c ----

Uint32 serve_event(void)
{
    static Uint32 type;
    if (!type) type = SDL_RegisterEvents(1);
    return type;
}

static bool has_ide(const char *dir)
{
    char p[PATH_ + 20];
    SDL_snprintf(p, sizeof p, "%s/ide.js", dir);
    if (!SDL_GetPathInfo(p, NULL)) return false;
    SDL_snprintf(p, sizeof p, "%s/embed.js", dir);
    return SDL_GetPathInfo(p, NULL);
}
static bool find_web(const char *own)
{
    if (own) { SDL_strlcpy(web, own, sizeof web); return has_ide(web) || SDL_SetError(T("%s does not have ide.js and embed.js in it"), own); }
    const char *base = SDL_GetBasePath(), *user = SDL_getenv("HOME");
    static const char *const near_[] = { "library/v32emu/web", "../web", "../Vircon32/v32tools/v32emu/web" };       // a release; the tree it was built in; v32emu in bin/
    for (unsigned i = 0; base && i < SDL_arraysize(near_); i++) { SDL_snprintf(web, sizeof web, "%s%s", base, near_[i]); if (has_ide(web)) return true; }
    SDL_snprintf(web, sizeof web, "%s/web", V32EMU_DATA);
    if (has_ide(web)) return true;
    SDL_snprintf(web, sizeof web, "%s/.local/lib/v32emu/web", user ? user : "");
    return has_ide(web) || SDL_SetError("%s", T("the IDE's files are not here: `make web ide` makes them, `make install` puts them in their place, --ide-files=DIR says where they are"));
}

bool serve_start(const serve_options *o)
{
    if (port) return true;
    if (!find_web(o->files)) return false;
    lock = SDL_CreateMutex(); writing = SDL_CreateMutex(); finished = SDL_CreateCondition();
    SDL_strlcpy(home, files_home(""), sizeof home);
#ifdef _WIN32
    for (char *p = home; *p; p++) if (*p == '\\') *p = '/';
    WSADATA wsa;
    if (WSAStartup(MAKEWORD(2, 2), &wsa)) return SDL_SetError("WSAStartup");
#else
    signal(SIGPIPE, SIG_IGN);
#endif
    const char *chosen = setting("ide.projects", "");
    SDL_snprintf(made_in, sizeof made_in, "%s%s", *chosen ? chosen : home, *chosen ? "" : "projects");
    files_home("ide/about/"); files_home("ide/run/");
    window_here = o->window;
    if (!serve_event() || !secret(key)) return SDL_SetError("no random numbers");
    for (int i = 0; i < (o->port ? 1 : 11); i++) {
        struct sockaddr_in a = { 0 };
        int p = (o->port ? o->port : SERVE_PORT) + i, yes = 1;
        a.sin_family = AF_INET; a.sin_port = htons((unsigned short)p); a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
        listening = socket(AF_INET, SOCK_STREAM, 0);
        if (listening == NO_SOCKET) return SDL_SetError("socket");
#ifdef _WIN32
        setsockopt(listening, SOL_SOCKET, SO_EXCLUSIVEADDRUSE, (const char *)&yes, sizeof yes);
#else
        setsockopt(listening, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof yes);
#endif
        if (!bind(listening, (struct sockaddr *)&a, sizeof a) && !listen(listening, 32)) { port = p; break; }
        close_socket(listening);
    }
    if (!port) return SDL_SetError(T("port %d is in use: --ide-port=N takes another one"), o->port ? o->port : SERVE_PORT);
    SDL_snprintf(own_host[0], sizeof own_host[0], "127.0.0.1:%d", port);
    SDL_snprintf(own_host[1], sizeof own_host[1], "localhost:%d", port);
    read_projects();
    SDL_Thread *t = SDL_CreateThread(doorman, "ide", NULL);
    if (!t) return false;
    SDL_DetachThread(t);
    return true;
}

const char *serve_address(bool once)
{
    static char at[120];
    SDL_LockMutex(lock);
    if (once && !secret(ticket)) once = false;
    SDL_snprintf(at, sizeof at, "http://127.0.0.1:%d/#%s=%s", port, once ? "start" : "key", once ? ticket : key);
    SDL_UnlockMutex(lock);
    return at;
}
int serve_pages(void)
{
    SDL_LockMutex(lock);
    int n = pages;
    SDL_UnlockMutex(lock);
    return n;
}
bool serve_left(Uint64 ms)
{
    SDL_LockMutex(lock);
    bool yes = had_pages && !pages && SDL_GetTicks() - last_page > ms;
    SDL_UnlockMutex(lock);
    return yes;
}
