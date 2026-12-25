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

// What the user has in his own folder for them, by name. StandardBios.v32 is among the places below
static const char *own_bios(int i)
{
    static char **list, path[1300];
    static int count;
    if (!i) {
        SDL_free(list);
        list = SDL_GlobDirectory(files_home("bios/"), "*.v32", SDL_GLOB_CASEINSENSITIVE, &count);
        if (!list) count = 0;
        int n = 0;
        for (int k = 0; k < count; k++) if (SDL_strcmp(list[k], "StandardBios.v32") && !SDL_strchr(list[k], '/')) list[n++] = list[k];
        count = n;
    }
    if (i >= count) return NULL;
    SDL_snprintf(path, sizeof path, "%s%s", files_home("bios/"), list[i]);
    return path;
}

// The places where a BIOS may be, one after the other. false: no more; *path NULL: nothing is there
bool files_bios_at(int i, const char **path)
{
    static const struct { char from; const char *name; } place[] = {
        { 'p', "StandardBios.v32" },                                  // beside the program
        { 'h', "bios/StandardBios.v32" },                             // the user's
        { 'v', "/Emulator/Bios/StandardBios.v32" },                   // the stock emulator's
        { 'p', "../Vircon32/Emulator/Bios/StandardBios.v32" }, { 'p', "../Emulator/Bios/StandardBios.v32" },          // v32emu in bin/; in Vircon32/v32tools/, where the releases go
        { 'd', "/StubBios.v32" },                                     // what came with v32emu
        { 'p', "library/v32emu/StubBios.v32" }, { 'p', "../Vircon32/v32tools/v32emu/StubBios.v32" }, { 'u', "/.local/lib/v32emu/StubBios.v32" } };
    static char p[1300], seen[SDL_arraysize(place)][1300];
    *path = NULL;
    if (i < 0) return false;
    if (i >= (int)SDL_arraysize(place)) return (*path = own_bios(i - (int)SDL_arraysize(place))) != NULL;
    char k = place[i].from;
    const char *from = k == 'p' ? SDL_GetBasePath() : k == 'h' ? home() : k == 'u' ? SDL_getenv("HOME") : k == 'd' ? V32EMU_DATA : VIRCON32_ROOT, *name = place[i].name;
    if (!from) return true;
    if (!SDL_strncmp(name, "../", 3)) {                // from bin/: the folder above, written without the ..
        SDL_strlcpy(p, from, sizeof p);
        size_t n = SDL_strlen(p);
        if (n > 1) n--;
        while (n > 1 && p[n - 1] != '/' && p[n - 1] != '\\') n--;
        SDL_strlcpy(p + n, name + 3, sizeof p - n);
    } else SDL_snprintf(p, sizeof p, "%s%s", from, name);
    SDL_strlcpy(seen[i], p, sizeof seen[0]);
    if (!SDL_GetPathInfo(p, NULL)) return true;
    for (int j = 0; j < i; j++) if (!SDL_strcmp(seen[j], p)) return true;         // the same place, come to in another way
    *path = seen[i];
    return true;
}

char *files_bios(void)
{
    const char *path = setting("bios", "");
    if (*path && SDL_GetPathInfo(path, NULL)) return SDL_strdup(path);
    for (int i = 0; files_bios_at(i, &path); i++) if (path) return SDL_strdup(path);      // the user's others too, if there is nothing else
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

static struct { char *name, *value; bool shared; } *line;      // value NULL: a comment or an empty line, kept as it is
static int lines;

static void put(const char *name, const char *value)
{
    int i = 0;
    while (i < lines && (!line[i].value || line[i].shared || SDL_strcmp(line[i].name, name))) i++;
    if (i == lines) {
        if (!value) return;
        line = SDL_realloc(line, (size_t)(lines + 1) * sizeof *line);
        line[lines].shared = false;
        line[lines].name = SDL_strdup(name);
        line[lines++].value = SDL_strdup(value);
        return;
    }
    SDL_free(line[i].value);
    if (value) { line[i].value = SDL_strdup(value); return; }
    SDL_free(line[i].name);
    SDL_memmove(line + i, line + i + 1, (size_t)(--lines - i) * sizeof *line);
}

static void read_file(const char *path, bool shared)
{
    char *text = SDL_LoadFile(path, NULL);
    for (char *p = text, *next; p && *p; p = next) {
        for (next = p; *next && *next != '\n'; ) next++;
        if (*next) *next++ = 0;
        size_t n = SDL_strlen(p);
        if (n && p[n - 1] == '\r') p[n - 1] = 0;
        char *is = *p == '#' ? NULL : SDL_strchr(p, '=');
        if (is) { *is = 0; if (!shared) { put(p, is + 1); continue; } }
        else if (shared) continue;
        line = SDL_realloc(line, (size_t)(lines + 1) * sizeof *line);
        line[lines].shared = shared;
        line[lines].name = SDL_strdup(p);
        line[lines++].value = is ? SDL_strdup(is + 1) : NULL;
    }
    SDL_free(text);
}
static void read_settings(void)
{
    static bool done;
    if (done) return;
    done = true;
    char path[1100];
    SDL_snprintf(path, sizeof path, "%ssettings", home());
    read_file(path, false);
    read_file(V32EMU_DATA "/settings", true);          // of this computer, for everyone who has not chosen himself
}

const char *setting(const char *name, const char *otherwise)
{
    read_settings();
    for (int shared = 0; shared < 2; shared++) for (int i = 0; i < lines; i++) if (line[i].value && line[i].shared == shared && !SDL_strcmp(line[i].name, name)) return line[i].value;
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
    for (int i = 0; i < lines; i++) if (!line[i].shared) ok = SDL_IOprintf(f, line[i].value ? "%s=%s\n" : "%s\n", line[i].name, line[i].value) && ok;
    if (SDL_CloseIO(f) && ok) SDL_RenamePath(fresh, path); else SDL_RemovePath(fresh);
}
// The first time: a file that says what can be in it
void settings_begin(void)
{
    static const char *const about[] = {
        "# v32emu's settings. The menu (Esc) changes them; by hand, change them while v32emu is not running.",
        "# Lines beginning with # are left alone. A line that is not here is as at first.",
        "#   bios=FILE            the BIOS (-B and $V32BIOS go first)",
        "#   keyboard=N           the gamepad that the keyboard plays: 1 to 4, or 0",
        "#   controller.ID=N ...  the gamepad of that controller: 1 to 4, or 0. Written when you choose in the menu, Controls",
        "#   key.A=X  button.A=b  keys and controller buttons for Left Right Up Down Start A B X Y L R",
        "#   language=en|es|fr  size=N  fullscreen=1  smooth=1  volume=0..100  muted=1  panel=1",
        "#   load=N               CPU and GPU over the picture: 1 top left, 2 top right, 3 bottom left, 4 bottom right, or 0",
        "#   ide.projects=FOLDER  where the IDE (--ide) makes new projects", "" };
    read_settings();
    for (int i = 0; i < lines; i++) if (!line[i].value) return;
    line = SDL_realloc(line, (size_t)(lines + (int)SDL_arraysize(about)) * sizeof *line);
    SDL_memmove(line + SDL_arraysize(about), line, (size_t)lines * sizeof *line);
    for (unsigned i = 0; i < SDL_arraysize(about); i++) { line[i].name = SDL_strdup(about[i]); line[i].value = NULL; line[i].shared = false; }
    lines += (int)SDL_arraysize(about);
    write_settings();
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
