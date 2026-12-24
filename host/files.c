#include "files.h"
#include "lang.h"

const char *files_name(const char *path)
{
    const char *p = path;
    for (; *path; path++) if (*path == '/' || *path == '\\') p = path + 1;
    return p;
}

static const char *home(void)
{
    static char *dir;
    if (dir) return dir;
    const char *own = SDL_getenv("V32EMU_HOME");
    if (own && *own) SDL_asprintf(&dir, "%s/", own);
#ifdef SDL_PLATFORM_WINDOWS
    else dir = SDL_GetPrefPath("v32tools", "v32emu");
#else
    else {
        const char *user = SDL_getenv("HOME");
        if (!user || !*user) user = SDL_GetUserFolder(SDL_FOLDER_HOME);
        SDL_asprintf(&dir, "%s/.local/v32emu/", user ? user : ".");
    }
#endif
    return dir;
}

const char *files_home(const char *folder)
{
    static char path[4][1024];
    static int n;
    char *p = path[n = (n + 1) % 4];
    SDL_snprintf(p, sizeof path[0], "%s%s", home(), folder);
    SDL_CreateDirectory(p);                            // and those above it
    return p;
}

// ---- the BIOS ----

char *files_bios(void)
{
    const char *base = SDL_GetBasePath(), *chosen = setting("bios", "");
    char *p = NULL;
    if (*chosen && SDL_GetPathInfo(chosen, NULL)) return SDL_strdup(chosen);
    static const struct { char from; const char *name; } place[] = {
        { 'p', "StandardBios.v32" },                                  // beside the program
        { 'h', "StandardBios.v32" }, { 'h', "bios/StandardBios.v32" },
        { 'v', "/Emulator/Bios/StandardBios.v32" },                   // the stock emulator's
        { 'p', "../Vircon32/Emulator/Bios/StandardBios.v32" },
        { 'd', "/StubBios.v32" },                                       // what came with v32emu
        { 'p', "../Vircon32/v32tools/v32emu/StubBios.v32" }, { 'u', "/.local/lib/v32emu/StubBios.v32" } };
    for (unsigned i = 0; i < SDL_arraysize(place); i++) {
        const char *user = SDL_getenv("HOME"), *from = place[i].from == 'p' ? base : place[i].from == 'h' ? home() : place[i].from == 'u' ? user : place[i].from == 'd' ? V32EMU_DATA : VIRCON32_ROOT;
        if (!from) continue;
        SDL_asprintf(&p, "%s%s", from, place[i].name);
        if (SDL_GetPathInfo(p, NULL)) return p;
        SDL_free(p);
    }
    return NULL;
}

// ---- memory cards ----

#define CARD_SIZE (8 + 0x40000 * 4)

bool files_usable_card(const char *path, const char **message)
{
    SDL_PathInfo info;
    if (SDL_GetPathInfo(path, &info) && info.size) {   // an empty file is one that could not be written: it is made anew
        char start[8] = "";
        SDL_IOStream *f = SDL_IOFromFile(path, "rb");
        if (f) { SDL_ReadIO(f, start, 8); SDL_CloseIO(f); }
        if (info.size == CARD_SIZE && !SDL_memcmp(start, "V32-MEMC", 8)) return true;
        *message = T("This file is not a memory card: playing without one");
        return false;
    }
    char *blank = SDL_calloc(1, CARD_SIZE);            // all zeros, as the stock emulator makes them
    SDL_memcpy(blank, "V32-MEMC", 8);
    bool ok = SDL_SaveFile(path, blank, CARD_SIZE);
    SDL_free(blank);
    if (!ok) *message = T("Could not make a memory card: progress will not be saved");
    return ok;
}

static void stem(char *out, size_t size, const char *path)
{
    SDL_strlcpy(out, files_name(path), size);
    char *dot = SDL_strrchr(out, '.');
    if (dot) *dot = 0;
}

#ifndef SDL_PLATFORM_WINDOWS
// Until 20261224 cards were where SDL puts such files: copy one from there
static void old_card(const char *name, const char *path)
{
    const char *user = SDL_getenv("HOME"), *data = SDL_getenv("XDG_DATA_HOME");
    char old[1300];
    if (SDL_getenv("V32EMU_HOME") || !user) return;
#ifdef SDL_PLATFORM_APPLE
    (void)data;
    SDL_snprintf(old, sizeof old, "%s/Library/Application Support/v32tools/v32emu/%s.memc", user, name);
#else
    if (data && *data) SDL_snprintf(old, sizeof old, "%s/v32tools/v32emu/%s.memc", data, name);
    else SDL_snprintf(old, sizeof old, "%s/.local/share/v32tools/v32emu/%s.memc", user, name);
#endif
    if (!SDL_GetPathInfo(path, NULL) && SDL_GetPathInfo(old, NULL)) SDL_CopyFile(old, path);
}
#else
static void old_card(const char *name, const char *path)
{
    char old[1300];
    SDL_snprintf(old, sizeof old, "%s%s.memc", home(), name);
    if (!SDL_GetPathInfo(path, NULL) && SDL_GetPathInfo(old, NULL)) SDL_CopyFile(old, path);
}
#endif

char *files_card(const char *cart, const char *title, const char **message)
{
    char name[200], key[230], *path = NULL;
    stem(name, sizeof name, cart);
    SDL_snprintf(key, sizeof key, "card.%s", name);
    const char *owner = setting(key, NULL);
    if (title && *title) {
        if (!owner) set_setting(key, title);
        else if (SDL_strcmp(owner, title)) {           // another game: NAME (TITLE).memc
            size_t n = SDL_strlcat(name, " (", sizeof name);
            for (const char *t = title; *t && n < sizeof name - 3; t++) name[n++] = SDL_strchr("/\\:*?\"<>|", *t) || (unsigned char)*t < ' ' ? '_' : *t;
            SDL_strlcpy(name + n, ")", sizeof name - n);
        }
    }
    SDL_asprintf(&path, "%s%s.memc", files_home("cards/"), name);
    old_card(name, path);
    if (files_usable_card(path, message)) return path;
    SDL_free(path);
    return NULL;
}

char *files_new_card(const char *cart)
{
    char name[200], *path = NULL;
    if (cart && *cart) stem(name, sizeof name, cart); else SDL_strlcpy(name, "card", sizeof name);
    for (int n = 1; n < 1000; n++) {
        char number[8] = "";
        if (n > 1) SDL_snprintf(number, sizeof number, "-%d", n);
        SDL_asprintf(&path, "%s%s%s.memc", files_home("cards/"), name, number);
        if (!SDL_GetPathInfo(path, NULL)) return path;
        SDL_free(path);
    }
    return NULL;
}

// ---- settings ----

static struct { char *name, *value; } *line;
static int lines;

static void put(const char *name, const char *value)
{
    int i = 0;
    while (i < lines && SDL_strcmp(line[i].name, name)) i++;
    if (i == lines) {
        if (!value) return;
        line = SDL_realloc(line, (size_t)(lines + 1) * sizeof *line);
        line[lines].name = SDL_strdup(name);
        line[lines++].value = SDL_strdup(value);
        return;
    }
    SDL_free(line[i].value);
    if (value) { line[i].value = SDL_strdup(value); return; }
    SDL_free(line[i].name);
    SDL_memmove(line + i, line + i + 1, (size_t)(--lines - i) * sizeof *line);
}

static void read_settings(void)
{
    static bool done;
    if (done) return;
    done = true;
    char path[1100], *text;
    SDL_snprintf(path, sizeof path, "%ssettings", home());
    if (!(text = SDL_LoadFile(path, NULL))) return;
    for (char *p = text, *next; *p; p = next) {
        for (next = p; *next && *next != '\r' && *next != '\n'; ) next++;
        while (*next == '\r' || *next == '\n') *next++ = 0;
        char *is = SDL_strchr(p, '=');
        if (is && *p != '#') { *is = 0; put(p, is + 1); }
    }
    SDL_free(text);
}

const char *setting(const char *name, const char *otherwise)
{
    read_settings();
    for (int i = 0; i < lines; i++) if (!SDL_strcmp(line[i].name, name)) return line[i].value;
    return otherwise;
}
int setting_int(const char *name, int otherwise)
{
    const char *v = setting(name, NULL);
    return v && *v ? SDL_atoi(v) : otherwise;
}

static void write_settings(void)                       // beside the old file first: a full disk leaves that as it is
{
    char path[1100], fresh[1110];
    SDL_snprintf(path, sizeof path, "%ssettings", files_home(""));
    SDL_snprintf(fresh, sizeof fresh, "%s.new", path);
    SDL_IOStream *f = SDL_IOFromFile(fresh, "wb");
    if (!f) return;
    bool ok = true;
    for (int i = 0; i < lines; i++) ok = SDL_IOprintf(f, "%s=%s\n", line[i].name, line[i].value) && ok;
    if (SDL_CloseIO(f) && ok) SDL_RenamePath(fresh, path); else SDL_RemovePath(fresh);
}
void set_setting(const char *name, const char *value)
{
    read_settings();
    put(name, value);
    write_settings();
}
void set_setting_int(const char *name, int value)
{
    char t[16];
    SDL_snprintf(t, sizeof t, "%d", value);
    set_setting(name, t);
}

const char *recent(int n)
{
    char name[16];
    SDL_snprintf(name, sizeof name, "recent.%d", n);
    return n < RECENT ? setting(name, NULL) : NULL;
}
static void keep_recent(char **list, int n)
{
    for (int i = 0; i < RECENT; i++) {
        char name[16];
        SDL_snprintf(name, sizeof name, "recent.%d", i);
        put(name, i < n ? list[i] : NULL);
    }
    write_settings();
    for (int i = 0; i < n; i++) SDL_free(list[i]);
}
void recent_add(const char *path)
{
    char *list[RECENT + 1], *whole = NULL;
    int n = 0;
    if (path[0] != '/' && path[0] != '\\' && !(path[0] && path[1] == ':')) {       // from another folder it would not be found
        char *here = SDL_GetCurrentDirectory();
        SDL_asprintf(&whole, "%s%s", here ? here : "", path);
        SDL_free(here);
    }
    list[n++] = SDL_strdup(whole ? whole : path);
    SDL_free(whole);
    const char *r;
    for (int i = 0; n < RECENT && (r = recent(i)); i++) if (SDL_strcmp(r, list[0])) list[n++] = SDL_strdup(r);
    keep_recent(list, n);
}
void recent_forget(void) { keep_recent(NULL, 0); }
