#include "menu.h"
#include "lang.h"
#include "text.h"

#define COLUMNS 62
#define ROW     13
#define ROWS    22                                     // lines at a time
typedef struct { int id, flags; char label[80], value[80]; } entry;
static entry *item;
static int items, room;
static struct { const menu_page *page; int at, top; } stack[8];
static int depth;
static SDL_FRect box;                                  // as last drawn, for the mouse

static const char *question;                           // menu_capture()
static bool ask_controller;
static void (*answer)(int);

#define P (stack[depth - 1])

void menu_add(int id, int flags, const char *label, const char *value)
{
    if (items == room) item = SDL_realloc(item, (size_t)(room = room ? room * 2 : 32) * sizeof *item);
    item[items].id = id;
    item[items].flags = flags;
    SDL_utf8strlcpy(item[items].label, label, sizeof item[0].label);
    SDL_utf8strlcpy(item[items++].value, value ? value : "", sizeof item[0].value);
}

static bool fits(int i) { return !(item[i].flags & (MENU_OFF | MENU_TEXT)); }
static void build(void)
{
    items = 0;
    P.page->build();
    P.at = SDL_clamp(P.at, 0, SDL_max(items - 1, 0));
    for (int n = 0; n < items && !fits(P.at); n++) P.at = (P.at + 1) % items;
    if (P.at < P.top) P.top = P.at;
    if (P.at >= P.top + ROWS) P.top = P.at - ROWS + 1;
    P.top = SDL_clamp(P.top, 0, SDL_max(items - ROWS, 0));
}

void menu_open(const menu_page *p)
{
    if (depth == (int)SDL_arraysize(stack)) return;
    stack[depth].page = p;
    stack[depth].at = stack[depth].top = 0;
    depth++;
}
void menu_back(void) { if (depth) depth--; }
void menu_close(void) { depth = 0; question = NULL; }
bool menu_is_open(void) { return depth > 0; }

void menu_capture(const char *q, bool controller, void (*got)(int)) { question = q; ask_controller = controller; answer = got; }

static void move(int by)
{
    for (int n = 0; n < items; n++) { P.at = (P.at + by + items) % items; if (fits(P.at)) return; }
}
static void act(int turn)
{
    if (!items || !fits(P.at) || (turn && !(item[P.at].flags & MENU_TURN))) return;
    P.page->act(item[P.at].id, turn);
}

static int under(float x, float y)                     // the line there, or -1
{
    int i = (int)SDL_floorf((y - box.y - 24) / ROW);
    return x < box.x || x >= box.x + box.w || i < 0 || i >= SDL_min(items, ROWS) ? -1 : P.top + i;
}

static void letter(char c)                             // to the next line that begins with it
{
    for (int n = 1; n <= items; n++) {
        int i = (P.at + n) % items;
        if (fits(i) && SDL_tolower((unsigned char)item[i].label[0]) == c) { P.at = i; return; }
    }
}

void menu_event(const SDL_Event *event, SDL_Renderer *ren)
{
    if (!depth) return;
    if (question) {
        int code = -1;
        if (event->type == SDL_EVENT_KEY_DOWN && !event->key.repeat) {
            if (event->key.key == SDLK_ESCAPE) { question = NULL; return; }
            if (!ask_controller) code = event->key.scancode;
        }
        if (ask_controller && event->type == SDL_EVENT_GAMEPAD_BUTTON_DOWN) code = event->gbutton.button;
        if (code < 0) return;
        question = NULL;
        answer(code);
        return;
    }
    SDL_Event e = *event;
    SDL_ConvertEventToRenderCoordinates(ren, &e);
    build();
    switch (e.type) {
    case SDL_EVENT_KEY_DOWN: {
        SDL_Keycode k = e.key.key;
        if (k == SDLK_UP) move(-1);
        else if (k == SDLK_DOWN) move(1);
        else if (k == SDLK_PAGEUP) for (int n = 0; n < ROWS - 1 && P.at > 0; n++) move(-1);
        else if (k == SDLK_PAGEDOWN) for (int n = 0; n < ROWS - 1 && P.at < items - 1; n++) move(1);
        else if (k == SDLK_HOME) { P.at = items - 1; move(1); }
        else if (k == SDLK_END) { P.at = 0; move(-1); }
        else if (k == SDLK_LEFT) act(-1);
        else if (k == SDLK_RIGHT) act(1);
        else if (e.key.repeat) break;
        else if (k == SDLK_RETURN || k == SDLK_KP_ENTER || k == SDLK_SPACE) act(0);
        else if (k == SDLK_ESCAPE || k == SDLK_BACKSPACE) menu_back();
        else if (k > ' ' && k < 127) letter((char)k);
        break; }
    case SDL_EVENT_GAMEPAD_BUTTON_DOWN:
        switch (e.gbutton.button) {
        case SDL_GAMEPAD_BUTTON_DPAD_UP: move(-1); break;
        case SDL_GAMEPAD_BUTTON_DPAD_DOWN: move(1); break;
        case SDL_GAMEPAD_BUTTON_DPAD_LEFT: act(-1); break;
        case SDL_GAMEPAD_BUTTON_DPAD_RIGHT: act(1); break;
        case SDL_GAMEPAD_BUTTON_SOUTH: case SDL_GAMEPAD_BUTTON_START: act(0); break;
        case SDL_GAMEPAD_BUTTON_EAST: menu_back(); break;
        case SDL_GAMEPAD_BUTTON_BACK: case SDL_GAMEPAD_BUTTON_GUIDE: menu_close(); break;
        }
        break;
    case SDL_EVENT_MOUSE_MOTION: { int i = under(e.motion.x, e.motion.y); if (i >= 0 && fits(i)) P.at = i; break; }
    case SDL_EVENT_MOUSE_WHEEL: for (int n = 0; n < 3; n++) if (e.wheel.y > 0 ? P.at > 0 : P.at < items - 1) move(e.wheel.y > 0 ? -1 : 1); break;
    case SDL_EVENT_MOUSE_BUTTON_DOWN: {
        int i = under(e.button.x, e.button.y);
        if (e.button.button == SDL_BUTTON_RIGHT) menu_back();
        else if (i >= 0 && fits(i)) { P.at = i; act(0); }
        break; }
    }
}

static void text(SDL_Renderer *ren, float x, float y, Uint32 rgb, const char *t)
{
    SDL_SetRenderDrawColor(ren, (Uint8)(rgb >> 16), (Uint8)(rgb >> 8), (Uint8)rgb, 255);
    text_draw(ren, x, y, t);
}
static void fill(SDL_Renderer *ren, SDL_FRect r, Uint32 rgb, Uint8 a)
{
    SDL_SetRenderDrawColor(ren, (Uint8)(rgb >> 16), (Uint8)(rgb >> 8), (Uint8)rgb, a);
    SDL_RenderFillRect(ren, &r);
}

void menu_draw(SDL_Renderer *ren, float width, float height)
{
    if (!depth) return;
    build();
    int shown = SDL_min(items, ROWS);
    box.w = COLUMNS * 8 + 16;
    box.h = (float)(24 + shown * ROW + 20);
    box.x = SDL_floorf((SDL_min(width, 640) - box.w) / 2);
    box.y = SDL_max(4, SDL_floorf((SDL_min(height, 360) - box.h) / 2));
    SDL_SetRenderDrawBlendMode(ren, SDL_BLENDMODE_BLEND);
    fill(ren, (SDL_FRect){ 0, 0, width, height }, 0, 150);
    fill(ren, (SDL_FRect){ box.x - 1, box.y - 1, box.w + 2, box.h + 2 }, 0x4A5866, 255);
    fill(ren, box, 0x10161C, 255);
    text(ren, box.x + 8, box.y + 8, 0xFFD060, T(P.page->title));
    for (int n = 0; n < shown; n++) {
        const entry *e = item + P.top + n;
        float y = box.y + 24 + n * ROW;
        bool here = P.top + n == P.at && fits(P.at);
        char value[100];
        SDL_snprintf(value, sizeof value, e->flags & MENU_TURN && here ? "< %s >" : e->flags & MENU_MORE ? "%s >" : "%s", e->value);
        const char *v = value;
        int left = COLUMNS - (int)SDL_utf8strlen(e->label) - 1, long_ = (int)SDL_utf8strlen(value);
        while (long_ > left && *v) { do v++; while ((*v & 0xC0) == 0x80); long_--; }     // the end of a long path says more
        if (here) fill(ren, (SDL_FRect){ box.x + 2, y - 1, box.w - 4, ROW }, 0x2A3744, 255);
        text(ren, box.x + 8, y + 2, e->flags & MENU_OFF ? 0x5A6672 : e->flags & MENU_TEXT ? 0x8A97A4 : 0xE6EDF3, e->label);
        text(ren, box.x + 8 + (float)(COLUMNS - long_) * 8, y + 2, e->flags & MENU_OFF ? 0x5A6672 : here ? 0xFFD060 : 0x9FB0C0, v);
    }
    float foot = box.y + box.h - 13;
    if (question) {
        fill(ren, (SDL_FRect){ box.x + 2, foot - 4, box.w - 4, 15 }, 0xFFD060, 255);
        text(ren, box.x + 8, foot, 0x10161C, question);
    } else {
        text(ren, box.x + 8, foot, 0x7A8794, depth > 1 ? T("Enter: choose   Left, right: change   Esc: back") : T("Enter: choose   Left, right: change   Esc: play"));
        if (items > ROWS) {
            char t[32];
            SDL_snprintf(t, sizeof t, "%d/%d", P.at + 1, items);
            text(ren, box.x + box.w - 8 - 8 * (float)SDL_strlen(t), box.y + 8, 0x7A8794, t);
        }
    }
    SDL_SetRenderDrawBlendMode(ren, SDL_BLENDMODE_NONE);
}

// ---- choosing a file ----

static char folder[1024], *names[2000];                // folders first, with / at the end
static int  count;
static const char *ending;
static void (*chosen_file)(const char *);

static SDL_EnumerationResult SDLCALL found(void *unused, const char *dir, const char *name)
{
    (void)unused;
    char path[2100], *kept = NULL;
    SDL_PathInfo info;
    size_t n = SDL_strlen(name), e = SDL_strlen(ending);
    SDL_snprintf(path, sizeof path, "%s%s", dir, name);
    if (name[0] == '.' || count == (int)SDL_arraysize(names) || !SDL_GetPathInfo(path, &info)) return SDL_ENUM_CONTINUE;
    if (info.type == SDL_PATHTYPE_DIRECTORY) SDL_asprintf(&kept, "%s/", name);
    else if ((n > e && !SDL_strcasecmp(name + n - e, ending)) || (!SDL_strcmp(ending, ".v32") &&        // compressed ones too
             ((n > 5 && !SDL_strcasecmp(name + n - 5, ".v32z")) || (n > 4 && !SDL_strcasecmp(name + n - 4, ".z32"))))) kept = SDL_strdup(name);
    if (kept) names[count++] = kept;
    return SDL_ENUM_CONTINUE;
}
static int SDLCALL order(const void *a, const void *b)
{
    const char *x = *(char *const *)a, *y = *(char *const *)b;
    bool dx = x[SDL_strlen(x) - 1] == '/', dy = y[SDL_strlen(y) - 1] == '/';
    return dx != dy ? dy - dx : SDL_strcasecmp(x, y);
}
static void read_folder(void)
{
    while (count) SDL_free(names[--count]);
    SDL_EnumerateDirectory(folder, found, NULL);
    SDL_qsort(names, (size_t)count, sizeof names[0], order);
}

static void files_build(void)
{
    menu_add(-1, MENU_TEXT, "", folder);
    if (SDL_strlen(folder) > 1) menu_add(-2, 0, "../", "");
    for (int i = 0; i < count; i++) menu_add(i, 0, names[i], "");
    if (!count) { char t[80]; SDL_snprintf(t, sizeof t, T("no %s files here"), ending); menu_add(-1, MENU_TEXT, t, ""); }
}
static void files_act(int id, int turn)
{
    (void)turn;
    if (id == -2) {
        char *end = folder + SDL_strlen(folder) - 1;
        *end = 0;
        while (end > folder && end[-1] != '/' && end[-1] != '\\') end--;
        if (end == folder) SDL_strlcpy(folder, "/", sizeof folder); else *end = 0;
    } else if (names[id][SDL_strlen(names[id]) - 1] == '/') SDL_strlcat(folder, names[id], sizeof folder);
    else {
        char path[1300];
        SDL_snprintf(path, sizeof path, "%s%s", folder, names[id]);
        menu_back();
        chosen_file(path);
        return;
    }
    read_folder();
    P.at = P.top = 0;
}

void menu_browse(const char *from, const char *with, void (*chosen)(const char *))
{
    static const menu_page page = { T_("Choose a file"), files_build, files_act };
    SDL_strlcpy(folder, from && *from && SDL_GetPathInfo(from, NULL) ? from : SDL_GetUserFolder(SDL_FOLDER_HOME), sizeof folder);
    size_t n = SDL_strlen(folder);
    if (n && folder[n - 1] != '/' && folder[n - 1] != '\\') SDL_strlcat(folder, "/", sizeof folder);
    ending = with;
    chosen_file = chosen;
    read_folder();
    menu_open(&page);
}
