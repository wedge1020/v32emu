// v32emu: the window, sound, keyboard and controllers, on SDL3. SDL calls in here once per screen
// refresh (its main callbacks), so the same file runs on the desktop and in a browser.
#define SDL_MAIN_USE_CALLBACKS 1
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#else
#define EMSCRIPTEN_KEEPALIVE
#endif
#include "v32core.h"
#include "v32pack.h"
#include <stdio.h>
#include <stdlib.h>
#include "version.h"
#include "panel.h"
#include "trace.h"
#include "v32io.h"
#include "devhost.h"
#include "devices.h"
#include "console.h"
#include "v32debug.h"
#include "lang.h"
#include "text.h"
#include "built.h"
#ifndef __EMSCRIPTEN__
#include "files.h"
#include "menu.h"
#include "serve.h"
#ifndef SDL_PLATFORM_WINDOWS
#include <unistd.h>
#endif
extern uint8_t state_save(const char *), state_restore(const char *);       // v32sim's, src/savestate.c
#endif

#define FRAME_NS (SDL_NS_PER_SECOND / 60)

static SDL_Window      *window;
static SDL_Renderer    *renderer;
static SDL_Texture     *screen;
static SDL_AudioStream *audio;
static bool  running, paused, panel, smooth;
static bool  muted;
static SDL_UNUSED char *bios_path, *cart_path, *card_path;     // UNUSED: in a page
static char  cart_name[1024];                      // of the cartridge that is in, "" = none
static char  notice[256], bios_name[256], bios_in[1024];      // bios_in: the file, "" = none
static bool  host_math;
static SDL_UNUSED bool turbo;                                // twice the console's instructions a frame. Not kept: a game that needs it does not run well on a real one
static Uint64 notice_until;
static host_load host;
static SDL_UNUSED int corner, last_corner = 1;               // where CPU and GPU are shown: 0 nowhere, 1 top left, 2 top right, 3 bottom left, 4 bottom right

// What the user may do; a page or --features=LIST can leave things out. The names are the page's too.
static const char *const feature_name[] = { "open", "restart", "panel", "random", "trace", "fullscreen", "devices", "debugger", "menu" };
enum { F_OPEN = 1, F_RESTART = 2, F_PANEL = 4, F_RANDOM = 8, F_TRACE = 16, F_FULLSCREEN = 32, F_DEVICES = 64, F_DEBUGGER = 128, F_MENU = 256 };
static unsigned features = ~0u;

// "a,b": only these. "-a,-b": all but these.
static void set_features(const char *list)
{
    features = list[0] == '-' ? ~0u : 0;
    while (*list) {
        bool off = *list == '-';
        list += off;
        size_t n = 0;
        while (list[n] && list[n] != ',') n++;
        for (unsigned i = 0; i < SDL_arraysize(feature_name); i++)
            if (SDL_strlen(feature_name[i]) == n && !SDL_strncmp(list, feature_name[i], n)) { if (off) features &= ~(1u << i); else features |= 1u << i; }
        list += n + (list[n] == ',');
    }
}

static void say(const char *text)
{
    SDL_strlcpy(notice, text, sizeof notice);
    notice_until = SDL_GetTicks() + 6000;
}

// ---- keyboard and controllers ----

static SDL_Scancode key[V32_BUTTONS] = {
    SDL_SCANCODE_LEFT, SDL_SCANCODE_RIGHT, SDL_SCANCODE_UP, SDL_SCANCODE_DOWN, SDL_SCANCODE_RETURN,
    SDL_SCANCODE_X, SDL_SCANCODE_Z, SDL_SCANCODE_S, SDL_SCANCODE_A, SDL_SCANCODE_Q, SDL_SCANCODE_W };
// by position, as on a SNES pad: A right, B bottom, X top, Y left
static SDL_GamepadButton button[V32_BUTTONS] = {
    SDL_GAMEPAD_BUTTON_DPAD_LEFT, SDL_GAMEPAD_BUTTON_DPAD_RIGHT, SDL_GAMEPAD_BUTTON_DPAD_UP, SDL_GAMEPAD_BUTTON_DPAD_DOWN,
    SDL_GAMEPAD_BUTTON_START, SDL_GAMEPAD_BUTTON_EAST, SDL_GAMEPAD_BUTTON_SOUTH, SDL_GAMEPAD_BUTTON_NORTH, SDL_GAMEPAD_BUTTON_WEST,
    SDL_GAMEPAD_BUTTON_LEFT_SHOULDER, SDL_GAMEPAD_BUTTON_RIGHT_SHOULDER };

#define PADS 4
static SDL_Gamepad *pad[PADS];
static bool held[PADS][V32_BUTTONS];
static bool touched[V32_BUTTONS];                  // the page's on-screen buttons
static int  key_pad;                               // the gamepad that the keyboard plays
static bool let_up;                                // after the menu: what is still held down there is not for the game

static bool pressed(SDL_Gamepad *g, int b)
{
    if (!g) return false;
    if (SDL_GetGamepadButton(g, button[b])) return true;
    if (b > V32_DOWN) return false;
    int v = SDL_GetGamepadAxis(g, b < V32_UP ? SDL_GAMEPAD_AXIS_LEFTX : SDL_GAMEPAD_AXIS_LEFTY);
    return b & 1 ? v > 16000 : v < -16000;
}

static void input(void)                            // pass on what has changed since the last frame
{
    static const bool none[SDL_SCANCODE_COUNT];
    const bool *down = devices_keyboard_port() >= 0 ? none : SDL_GetKeyboardState(NULL);    // it is a v32kbd now
    if (let_up) {
        bool any = false;
        for (int b = 0; b < V32_BUTTONS; b++) { any |= down[key[b]]; for (int p = 0; p < PADS; p++) any |= pressed(pad[p], b); }
        if (any) return;
        let_up = false;
    }
    for (int p = 0; p < PADS; p++) {
        if (devices_on(p)) continue;
        for (int b = 0; b < V32_BUTTONS; b++) {
            bool now = (p == key_pad && (down[key[b]] || touched[b])) || pressed(pad[p], b);
            if (now != held[p][b]) { held[p][b] = now; v32_button(p, b, now); }
        }
    }
}

// the debug panel's Devices page (panel.h)
int panel_pad(int p, unsigned *bits, const char **who)
{
    static char both[96];
    *bits = 0;
    *who = NULL;
    if (p == devices_keyboard_port()) return 1;
    if (p == devices_mouse_port()) return 2;
    if (devices_on(p) || (p != key_pad && !pad[p])) return -1;      // (a v32dev's channel is in the card, not on a port)
    for (int b = 0; b < V32_BUTTONS; b++) if (held[p][b]) *bits |= 1u << b;
    if (pad[p] && p == key_pad) { SDL_snprintf(both, sizeof both, T("the keyboard and %s"), SDL_GetGamepadName(pad[p])); *who = both; }
    else *who = pad[p] ? SDL_GetGamepadName(pad[p]) : T("the keyboard");
    return 0;
}

static void connect_pads(void)
{
    SDL_memset(held, 0, sizeof held);
    for (int p = 0; p < PADS; p++) if (!devices_on(p)) v32_connect(p, p == key_pad || pad[p]);
}

// Every controller, and the gamepad it plays. pad[] above is the same seen from the other side. A choice in the menu is kept under the controller's
// serial number, or its kind if it does not tell one; without a choice it takes the gamepad it had, else the first free one
#define CONTROLLERS 8
static struct { SDL_Gamepad *g; char id[80]; int port; } ctl[CONTROLLERS];      // port -1: none
static struct { char id[80]; int port; } had[16];                               // of those that were here before

static int ctl_on(int port) { for (int i = 0; i < CONTROLLERS; i++) if (ctl[i].g && ctl[i].port == port) return i; return -1; }
static int free_port(void) { for (int p = 0; p < PADS; p++) if (!devices_on(p) && ctl_on(p) < 0) return p; return -1; }
static void sit(void) { for (int p = 0; p < PADS; p++) { int i = ctl_on(p); pad[p] = i < 0 ? NULL : ctl[i].g; } }

static bool ctl_known(const char *id)
{
    for (int i = 0; i < CONTROLLERS; i++) if (ctl[i].g && !SDL_strcmp(ctl[i].id, id)) return true;
    return false;
}
static void ctl_name(char *out, size_t size, SDL_Gamepad *g)      // letters and digits only: it is the name of a setting
{
    const char *serial = SDL_GetGamepadSerial(g);
    char guid[40], base[72];
    size_t n = 0;
    SDL_GUIDToString(SDL_GetGamepadGUIDForID(SDL_GetGamepadID(g)), guid, sizeof guid);
    for (const char *s = serial && *serial ? serial : guid; *s && n < sizeof base - 1; s++) if (SDL_isalnum((unsigned char)*s)) base[n++] = *s;
    base[n] = 0;
    SDL_strlcpy(out, base, size);
    for (int k = 2; ctl_known(out); k++) SDL_snprintf(out, size, "%s-%d", base, k);      // two of a kind
}
static int kept_port(const char *id, bool *chosen)                // -2: nothing is known
{
#ifndef __EMSCRIPTEN__
    char name[100];
    SDL_snprintf(name, sizeof name, "controller.%s", id);
    const char *v = setting(name, NULL);
    if ((*chosen = v && *v)) return SDL_clamp(SDL_atoi(v), 0, PADS) - 1;
#endif
    *chosen = false;
    for (unsigned i = 0; i < SDL_arraysize(had); i++) if (had[i].id[0] && !SDL_strcmp(had[i].id, id)) return had[i].port;
    return -2;
}
static void seat(int i)
{
    bool chosen, other;
    int want = kept_port(ctl[i].id, &chosen), who = want >= 0 ? ctl_on(want) : -1;
    ctl[i].port = -1;
    if (want == -1 && chosen) return;
    if (want >= 0 && !devices_on(want)) {
        if (who < 0) { ctl[i].port = want; return; }
        if (chosen && (kept_port(ctl[who].id, &other) != want || !other)) {      // that one was there only because it was free
            ctl[i].port = want;
            ctl[who].port = -1;
            ctl[who].port = free_port();
            return;
        }
    }
    ctl[i].port = free_port();
}

static void plug(SDL_JoystickID id)
{
    int i = 0;
    char name[80], t[128];
    for (int k = 0; k < CONTROLLERS; k++) if (ctl[k].g && SDL_GetGamepadID(ctl[k].g) == id) return;
    while (i < CONTROLLERS && ctl[i].g) i++;
    SDL_Gamepad *g = i < CONTROLLERS ? SDL_OpenGamepad(id) : NULL;
    if (!g) return;
    ctl_name(name, sizeof name, g);
    ctl[i].g = g;
    ctl[i].port = -1;
    SDL_strlcpy(ctl[i].id, name, sizeof ctl[i].id);
    input();
    seat(i);
    sit();
    if (running) connect_pads();
    if (ctl[i].port >= 0) { SDL_snprintf(t, sizeof t, T("Gamepad %d: %s"), ctl[i].port + 1, SDL_GetGamepadName(g)); say(t); }
}

static void unplug(SDL_JoystickID id)
{
    static unsigned next;
    for (int i = 0; i < CONTROLLERS; i++)
        if (ctl[i].g && SDL_GetGamepadID(ctl[i].g) == id) {
            unsigned k = 0;
            while (k < SDL_arraysize(had) && SDL_strcmp(had[k].id, ctl[i].id)) k++;
            if (k == SDL_arraysize(had)) k = next++ % SDL_arraysize(had);
            SDL_strlcpy(had[k].id, ctl[i].id, sizeof had[k].id);
            had[k].port = ctl[i].port;
            int p = ctl[i].port;
            SDL_CloseGamepad(ctl[i].g);
            ctl[i].g = NULL;
            sit();
            input();                               // let go of what it was holding
            if (p >= 0 && p != key_pad && running) v32_connect(p, 0);
        }
}

// ---- v32io: the keyboard and the mouse of this computer on gamepad ports ----

static bool given[SDL_SCANCODE_COUNT];             // the keys the program knows to be down
static bool mouse_held[3];                         // the same for the buttons: middle, left, right
static int  mouse_counts = 2;                      // what the mouse reports for one step of a v32mouse, as in the DesktopEmulator
static float mouse_x, mouse_y;

SDL_COMPILE_TIME_ASSERT(modifiers, V32MOD_SHIFT == SDL_KMOD_SHIFT && V32MOD_CTRL == SDL_KMOD_CTRL && V32MOD_LALT == SDL_KMOD_LALT &&
                        V32MOD_RALT == SDL_KMOD_RALT && V32MOD_GUI == SDL_KMOD_GUI && V32MOD_CAPS == SDL_KMOD_CAPS);

static bool captured(void)
{
#ifdef __EMSCRIPTEN__                              // Esc takes the mouse back from a page without telling SDL
    return SDL_GetWindowRelativeMouseMode(window) && EM_ASM_INT({ return document.pointerLockElement ? 1 : 0; });
#else
    return SDL_GetWindowRelativeMouseMode(window);
#endif
}

static void let_go(void)                           // of every key and button, and of the mouse
{
    for (int k = 0; k < SDL_SCANCODE_COUNT; k++) if (given[k]) { given[k] = false; v32io_live_key(k, 0, 0, 0); }
    for (int b = 0; b < 3; b++) if (mouse_held[b]) { mouse_held[b] = false; v32mouse_live_button(1 << b, 0); }
    if (SDL_GetWindowRelativeMouseMode(window)) SDL_SetWindowRelativeMouseMode(window, false);
}

static void set_devices(int keyboard, int mouse)   // on these gamepad ports; -1: not at all
{
    let_go();
    input();                                       // the buttons held
    devices_keyboard(keyboard);
    devices_mouse(mouse);
    // the controllers move over, or back
    for (int i = 0; i < CONTROLLERS; i++) if (ctl[i].g && ctl[i].port >= 0 && devices_on(ctl[i].port)) ctl[i].port = -1;
    for (int i = 0; i < CONTROLLERS; i++) if (ctl[i].g && ctl[i].port < 0) seat(i);
    sit();
    if (running) connect_pads();
    if (devices_keyboard_port() >= 0) SDL_StartTextInput(window); else SDL_StopTextInput(window);
    char t[256] = "", *end = t;
    if (keyboard >= 0) end += SDL_snprintf(t, sizeof t, T("Keyboard (v32kbd) on gamepad %d: Ctrl+Alt with v32emu's own keys. "), keyboard + 1);
    if (mouse >= 0) SDL_snprintf(end, sizeof t - (end - t), T("Mouse (v32mouse) on gamepad %d: click to begin, Ctrl+Alt ends. "), mouse + 1);
    if (keyboard < 0 && mouse < 0) SDL_strlcpy(t, T("The keyboard is a gamepad again, and the mouse is free"), sizeof t);
    say(t);
}

static int next_port(int port, int first, int taken)   // none, the usual gamepad, the ones after it all round, none...
{
    if (port < 0) port = first;
    else if ((port = (port + 1) % PADS) == first) return -1;
    if (port != taken) return port;
    port = (port + 1) % PADS;
    return port == first ? -1 : port;
}

static void key_event(const SDL_KeyboardEvent *k)
{
    if (k->scancode >= SDL_SCANCODE_COUNT || (!k->down && !given[k->scancode])) return;
    given[k->scancode] = k->down;
    v32io_live_key(k->scancode, k->down, k->repeat, k->mod);
}

static void mouse_event(const SDL_Event *e)
{
    if (devices_mouse_port() < 0 || !running || paused || e->motion.which == SDL_TOUCH_MOUSEID) return;
    if (e->type == SDL_EVENT_MOUSE_MOTION) {
        if (!captured()) return;
        mouse_x += e->motion.xrel; mouse_y += e->motion.yrel;
        int x = (int)(mouse_x / mouse_counts), y = (int)(mouse_y / mouse_counts);
        mouse_x -= x * mouse_counts; mouse_y -= y * mouse_counts;
        v32mouse_live(x, y);
        return;
    }
    int b = e->button.button == SDL_BUTTON_MIDDLE ? 0 : e->button.button == SDL_BUTTON_LEFT ? 1 : e->button.button == SDL_BUTTON_RIGHT ? 2 : -1;
    if (b < 0) return;
    if (e->button.down && !captured()) {           // this click only takes the mouse
        if (b == 1) { SDL_SetWindowRelativeMouseMode(window, true); mouse_x = mouse_y = 0; }
        return;
    }
    if (mouse_held[b] == e->button.down) return;
    mouse_held[b] = e->button.down;
    v32mouse_live_button(1 << b, e->button.down);
}

// ---- sound ----

// The screen and the sound card do not run at exactly the same rate, so what waits to be heard slowly runs out or piles up. The sound is therefore played
// a trifle faster or slower, at most 1 % (a sixth of a semitone), as a rule far less, so that about the same amount is always waiting. If it runs out all the same (the
// computer was busy), that is a gap, and more is kept waiting from then on.
static bool  idle = true;                          // nothing is being emulated: paused, in the menu, stopped in the debugger
static bool  sounding;                             // something is playing: an empty queue is a gap, not the beginning
static float wanted = 4, waiting;                  // frames before the new one is put in: what it should be, and what it is, smoothed

static void sound_stop(void)
{
    sounding = false;
    if (audio) SDL_ClearAudioStream(audio);
}
static void sound(void)
{
    static const int16_t silence[V32_SAMPLES * 2];
    const int frame = V32_SAMPLES * 4;
    if (!audio || muted) return;
    float now = (float)SDL_GetAudioStreamQueued(audio) / frame;
    if (sounding && now < 0.1f) {                              // not 0: SDL keeps the last few samples until it knows what follows them
        if (panel_gap() && wanted < 6) wanted++;
        sounding = false;
    }
    if (!sounding) {
        for (int n = 0; n < (int)wanted; n++) SDL_PutAudioStreamData(audio, silence, sizeof silence);
        waiting = now = wanted;
        sounding = true;
    }
    if (now > wanted + 6) { panel_gap(); return; }             // far too much, after the computer slept or the like
    host.sound = waiting * 1000 / 60;
    waiting += (now - waiting) / 32;                           // the sound card takes it in pieces: half a second evens them out
    SDL_SetAudioStreamFrequencyRatio(audio, 1 + SDL_clamp((waiting - wanted) * 0.0025f, -0.01f, 0.01f));
    SDL_PutAudioStreamData(audio, v32_sound(), frame);
}

// ---- files ----

#ifndef __EMSCRIPTEN__
#define name_of files_name
static char *chosen_card;                          // in the menu: for as long as v32emu runs, instead of each game's own
static bool  no_card;
static char  card_in[1024];                        // the one in the console now, "" = none
static const char *card_trouble;
static bool  from_ide;                             // the cartridge that is going in was built by the IDE: not one for the list of those played last
static const void *cart_image;                     // while it is being put in: for its title

// Which card goes with this cartridge: the one of -M or of the menu, or the game's own. It goes in when the console is switched on, or `now`
static void choose_card(const char *cart, bool now)
{
    char title[65] = "";
    const char *path = chosen_card ? chosen_card : card_path;
    char given[1024] = "";
    card_trouble = NULL;
    card_in[0] = 0;
    if (from_ide && !path) {                       // the project has a card: its copy beside the cartridge, NAME.memc
        SDL_strlcpy(given, cart, sizeof given);
        char *dot = SDL_strrchr(given, '.');
        if (dot) *dot = 0;
        SDL_strlcat(given, ".memc", sizeof given);
        if (SDL_GetPathInfo(given, NULL)) path = given;
    }
    if (cart_image) SDL_memcpy(title, (const char *)cart_image + 16, 64);
    char *own = no_card || path || !cart[0] ? NULL : files_card(cart, title, &card_trouble);
    if (no_card) path = NULL;
    if (path ? files_usable_card(path, &card_trouble) : own != NULL) SDL_strlcpy(card_in, path ? path : own, sizeof card_in);
    if (!now) v32_set_card(card_in[0] ? card_in : NULL);
    else if (v32_change_card(card_in[0] ? card_in : NULL)) { card_trouble = v32_error(); card_in[0] = 0; }
    SDL_free(own);
}
#else
static const char *name_of(const char *path)
{
    const char *p = path;
    for (; *path; path++) if (*path == '/' || *path == '\\') p = path + 1;
    return p;
}

// a memory card is made blank (all zeros) the first time
static bool make_card(const char *path)
{
    if (SDL_GetPathInfo(path, NULL)) return true;
    size_t size = 8 + 0x40000 * 4;
    char *blank = SDL_calloc(1, size);
    SDL_memcpy(blank, "V32-MEMC", 8);
    bool ok = SDL_SaveFile(path, blank, size);
    SDL_free(blank);
    if (!ok) say(T("Could not make a memory card: progress will not be saved"));
    return ok;
}

// GAME.memc among the user's files
static char *own_card(const char *cart)
{
    char *path = NULL, name[200];
    const char *dir = "/cards/";                   // kept in the browser's IndexedDB by the page
    SDL_strlcpy(name, name_of(cart), sizeof name);
    char *dot = SDL_strrchr(name, '.');
    if (dot) *dot = 0;
    SDL_asprintf(&path, "%s%s.memc", dir, name);
    if (make_card(path)) return path;
    SDL_free(path);
    return NULL;
}
static void choose_card(const char *cart, bool now)
{
    (void)now;
    char *own = card_path ? NULL : own_card(cart);
    v32_set_card(!card_path ? own : make_card(card_path) ? card_path : NULL);
    SDL_free(own);
}
#endif

static bool is_bios(const void *data, size_t size) { return size > 8 && !SDL_memcmp(data, "V32-BIOS", 8); }

static bool expected, on_hold;                         // a cartridge is still on its way to the page; the BIOS waits for it

static bool restart(void)
{
    on_hold = false;
    trace_before_power_on(cart_name);
    bool ok = running = v32_power_on() == 0;
    if (!ok) {                                     // a ROM that cannot be used is taken out again
        say(v32_error());
        v32_load_cart(NULL, NULL, 0);
        cart_name[0] = 0;
        running = v32_power_on() == 0;
    }
    const char *told = ok ? trace_after_power_on() : NULL;
    SDL_memset(given, 0, sizeof given);
    SDL_memset(mouse_held, 0, sizeof mouse_held);
    const char *wrong = devices_power_on(running);
    if (wrong && (cart_name[0] || !told)) told = wrong;
    v32dbg_restarted();
    if (told) say(told);
    if (running) connect_pads();
    panel_restart();
    sound_stop();
    return ok;
}

static void name_cart(const char *name)              // before it is switched on: its card, and the window's title
{
    SDL_strlcpy(cart_name, name, sizeof cart_name);
    choose_card(name, false);
    char title[256];
    SDL_snprintf(title, sizeof title, "%s - v32emu", name_of(name));
    SDL_SetWindowTitle(window, title);
}

// a BIOS or a cartridge, from a file or from the page
static bool insert(const char *name, const void *data, size_t size)
{
    notice_until = 0;
    if (is_bios(data, size)) {
        if (v32_load_bios(name_of(name), data, size)) { say(v32_error()); return false; }
        SDL_strlcpy(bios_name, name_of(name), sizeof bios_name);
    } else {
        if (v32_load_cart(name, data, size)) { say(v32_error()); return false; }
        if (expected) {                                // the BIOS is at work already
            expected = on_hold = false;
            if (running && !v32_cart_arrived()) return true;
            if (running) say(v32_error());
            v32_expect_cart(0);
        }
#ifndef __EMSCRIPTEN__
        cart_image = size >= 80 ? data : NULL;
        name_cart(name);
        cart_image = NULL;
        bool ok = restart();
        if (ok && card_trouble) say(card_trouble);
        return ok;
#endif
        name_cart(name);
    }
    return restart();
}

static SDL_UNUSED bool put_away;                              // the IDE is at work and this program has no window to show for now
static bool insert_file(const char *path)
{
    size_t size;
    void *data = SDL_LoadFile(path, &size);
    if (!data) { say(SDL_GetError()); return false; }
    bool bios = is_bios(data, size), ok = insert(path, data, size);
    if (ok && bios) SDL_strlcpy(bios_in, path, sizeof bios_in);
#ifndef __EMSCRIPTEN__
    if (ok) { menu_close(); if (!bios && !from_ide) recent_add(path); }
#endif
    SDL_free(data);
    return ok;
}

// ---- what the web page calls ----

EMSCRIPTEN_KEEPALIVE void v32web_language(const char *name) { lang_use(name); }
EMSCRIPTEN_KEEPALIVE int  v32web_insert(const char *name, const void *data, int size) { return insert(name, data, (size_t)size); }
// the card for the cartridges that go in from now on, a path; "": each its own
EMSCRIPTEN_KEEPALIVE void v32web_card(const char *path) { SDL_free(card_path); card_path = *path ? SDL_strdup(path) : NULL; }
// A compressed cartridge as the ordinary one that every emulator takes: its size, or 0 (then v32web_error() says why, or it is not a compressed one)
static uint8_t *ordinary;
EMSCRIPTEN_KEEPALIVE int  v32web_expand(const void *data, int size)
{
    const char *why; size_t n = 0;
    free(ordinary);
    ordinary = v32pack_expand(data, (size_t)size, &n, &why);
    if (!ordinary) SDL_strlcpy(notice, why, sizeof notice);
    return ordinary && n <= 0x7FFFFFFF ? (int)n : 0;
}
EMSCRIPTEN_KEEPALIVE const void *v32web_expanded(void) { return ordinary; }
EMSCRIPTEN_KEEPALIVE void v32web_expand_done(void) { free(ordinary); ordinary = NULL; }
// The page is still fetching this cartridge: the BIOS starts, and goes on until it looks for it. "": it will not come
EMSCRIPTEN_KEEPALIVE void v32web_expect(const char *name)
{
    notice_until = 0;
    v32_load_cart(NULL, NULL, 0);
    expected = name[0] != 0;
    v32_expect_cart(expected);
    if (expected) name_cart(name); else cart_name[0] = 0;
    restart();
}
EMSCRIPTEN_KEEPALIVE void v32web_pause(int yes) { paused = yes; if (yes) let_go(); }
EMSCRIPTEN_KEEPALIVE int  v32web_held(void) { return on_hold; }
EMSCRIPTEN_KEEPALIVE void v32web_button(int b, int down) { if (b >= 0 && b < V32_BUTTONS) touched[b] = down; }
EMSCRIPTEN_KEEPALIVE const char *v32web_error(void) { return notice; }
EMSCRIPTEN_KEEPALIVE void v32web_mute(int on) { muted = on; sound_stop(); }
EMSCRIPTEN_KEEPALIVE double v32web_ms(void) { return host.ms; }
EMSCRIPTEN_KEEPALIVE double v32web_fps(void) { return host.fps; }
EMSCRIPTEN_KEEPALIVE int  v32web_recording(void) { return trace_recording(); }
EMSCRIPTEN_KEEPALIVE void v32web_host_math(int yes) { v32_set_host_math(yes); }
EMSCRIPTEN_KEEPALIVE void v32web_turbo(int yes) { turbo = yes; v32_set_frame_cycles(yes ? TURBO_CYCLES : 0); panel_restart(); }
EMSCRIPTEN_KEEPALIVE int  v32web_frames(void) { v32_stats s; v32_get_stats(&s); return (int)s.frame; }

EMSCRIPTEN_KEEPALIVE void v32web_keyboard(int port) { if (port != devices_keyboard_port()) set_devices(port, devices_mouse_port() == port ? -1 : devices_mouse_port()); }
EMSCRIPTEN_KEEPALIVE void v32web_mouse(int port) { if (port != devices_mouse_port()) set_devices(devices_keyboard_port() == port ? -1 : devices_keyboard_port(), port); }
EMSCRIPTEN_KEEPALIVE int  v32web_keyboard_port(void) { return devices_keyboard_port(); }
EMSCRIPTEN_KEEPALIVE int  v32web_mouse_port(void) { return devices_mouse_port(); }
EMSCRIPTEN_KEEPALIVE const char *v32web_channel(int n, const char *spec) { const char *wrong = devices_channel(n, spec); return wrong ? wrong : ""; }
EMSCRIPTEN_KEEPALIVE int  v32web_serial_put(int n, const uint8_t *data, int size) { return devhost_host_put(n, data, size); }
EMSCRIPTEN_KEEPALIVE int  v32web_serial_get(int n, uint8_t *data, int size) { return devhost_host_get(n, data, size); }

// The same random numbers and clock each time, for tests: takes hold at once, and from power-on after a restart
static bool     fixed_random;
static uint32_t seed = 1;
static void fix_random(bool yes)
{
    fixed_random = yes;
    v32_fix_random(yes, seed);
    v32_set_clock(yes ? 2026 : -1, 0, 0);
}

#ifdef __EMSCRIPTEN__
#define VIEW_H V32_HEIGHT                          // the page has the console
#else
#define VIEW_H (V32_HEIGHT + (v32dbg_active() ? CONSOLE_H : 0))
#endif
#define VIEW_W (V32_WIDTH + (panel ? PANEL_W : 0))
static void size_view(void)
{
    SDL_SetRenderLogicalPresentation(renderer, VIEW_W, VIEW_H, SDL_LOGICAL_PRESENTATION_LETTERBOX);
}

// the panel or the console has come or gone: the picture keeps its size, unless the screen is too small for that
static void size_window(int w0, int h0)
{
    (void)w0; (void)h0;
#ifndef __EMSCRIPTEN__
    if (!(SDL_GetWindowFlags(window) & (SDL_WINDOW_FULLSCREEN | SDL_WINDOW_MAXIMIZED))) {
        int w, h;
        SDL_Rect room;
        SDL_GetWindowSize(window, &w, &h);
        float scale = SDL_min((float)w / w0, (float)h / h0);
        if (SDL_GetDisplayUsableBounds(SDL_GetDisplayForWindow(window), &room)) scale = SDL_min(scale, SDL_min((float)room.w / VIEW_W, (float)(room.h - 40) / VIEW_H));
        SDL_SetWindowSize(window, (int)(VIEW_W * scale), (int)(VIEW_H * scale));
    }
#endif
    size_view();
}

// ---- the debugger: v32sim's own. While it is on, its CPU runs the program, and when it has stopped, what is typed is for it ----

#ifdef __EMSCRIPTEN__
static char *said;                                 // for the page
static size_t said_n;
#endif

static void hear(void)
{
    size_t n;
    const char *t = v32dbg_output(&n);
    if (!n) return;
#ifdef __EMSCRIPTEN__
    char *more = SDL_realloc(said, said_n + n + 1);
    if (!more) return;
    said = more;
    SDL_memcpy(said + said_n, t, n + 1);
    said_n += n;
#else
    console_text(t, n);
#endif
}

static void debug_changed(void)                    // stopped, going on or gone: who gets the keyboard
{
    static bool stopped, on;
    bool now = v32dbg_stopped();
    hear();
    if (v32dbg_active() != on) {
        int h = V32_HEIGHT + (on ? CONSOLE_H : 0);
        on = !on;
        size_window(VIEW_W, h);
    }
    if (now == stopped) return;
    stopped = now;
    if (now) let_go();
    if (now || devices_keyboard_port() >= 0) SDL_StartTextInput(window); else SDL_StopTextInput(window);
}

static void debug_line(const char *text)
{
    if (!v32dbg_stopped()) return;
#ifndef __EMSCRIPTEN__
    console_text("v32sim> ", 8);
    console_text(text, SDL_strlen(text));
    console_text("\n", 1);
#endif
    v32dbg_command(text);
    debug_changed();
}

static void debug_key(const char *command)         // F9, F10 and the page's buttons
{
    if (!running) return;
    paused = false;
    if (!v32dbg_active()) {
        if (v32dbg_enter()) return;
        if (command[0] == 'c') v32dbg_run_frame();  // it begins stopped
    } else if (v32dbg_stopped()) { debug_line(command); return; }
    else v32dbg_stop();
    debug_changed();
}

EMSCRIPTEN_KEEPALIVE int  v32web_debug_state(void) { return !v32dbg_active() ? 0 : v32dbg_stopped() ? 2 : 1; }
EMSCRIPTEN_KEEPALIVE const char *v32web_debug_where(void) { return v32dbg_where(); }
EMSCRIPTEN_KEEPALIVE void v32web_debug_line(const char *text) { debug_line(text); }
#ifdef __EMSCRIPTEN__
EMSCRIPTEN_KEEPALIVE const char *v32web_debug_text(void)
{
    static char *given_text;
    SDL_free(given_text);
    given_text = said; said = NULL; said_n = 0;
    return given_text ? given_text : "";
}
#endif

EMSCRIPTEN_KEEPALIVE void v32web_features(const char *list) { set_features(list); }
EMSCRIPTEN_KEEPALIVE void v32web_fix_random(int n) { seed = (uint32_t)n; fix_random(true); }

EMSCRIPTEN_KEEPALIVE void v32web_command(int c)
{
    static const char need[][2] = { { 'r', F_RESTART }, { 'p', F_PANEL }, { 'n', F_PANEL }, { 'i', F_PANEL }, { 'd', F_PANEL },
                                    { 'e', F_RANDOM }, { 't', F_TRACE }, { 'm', F_TRACE }, { 'f', F_FULLSCREEN }, { 'k', F_DEVICES }, { 'u', F_DEVICES },
                                    { 'b', F_DEBUGGER }, { 'x', F_DEBUGGER }, { 'z', F_DEBUGGER }, { 'g', F_DEBUGGER } };
    for (unsigned i = 0; i < SDL_arraysize(need); i++) if (need[i][0] == c && !(features & need[i][1])) return;
    if (expected && (c == 'b' || c == 'x' || c == 'z' || c == 'g' || c == 't' || c == 'm')) { say(T("The cartridge is still loading")); return; }
    if (v32dbg_active()) {                         // the panel's keys, in its words
        if (c == 'p') { v32dbg_stop(); return; }
        if (c == 'n' || c == 'i') { debug_line(c == 'n' ? "run 1" : "step"); return; }
    }
    switch (c) {
    case 'r': restart(); break;
    case 'b': debug_key("continue"); break;
    case 'x': debug_key("next"); break;
    case 'z': debug_key("step"); break;
    case 'g': debug_key("finish"); break;
    case 'p': paused = !paused; if (paused) let_go(); break;
    case 'k': set_devices(next_port(devices_keyboard_port(), V32KBD_PORT, devices_mouse_port()), devices_mouse_port()); break;
    case 'u': set_devices(devices_keyboard_port(), next_port(devices_mouse_port(), V32MOUSE_PORT, devices_keyboard_port())); break;
    case 'n': if (paused) { input(); v32_run_frame(); panel_frame(0); } break;
    case 'i': if (paused) v32_step(1); break;
    case 's': smooth = !smooth; break;
    case 'd': {
        int w = VIEW_W;
        panel = !panel;
        size_window(w, VIEW_H);
        break; }
    case 'e':
        fix_random(!fixed_random);
        say(fixed_random ? T("Random numbers fixed. F2 restarts with the clock fixed too") : T("Random numbers as the program seeds them"));
        break;
    case 't': say(trace_toggle(running ? cart_name : "")); break;
    case 'm': say(trace_marker()); break;
    case 'f': {
        bool full = !(SDL_GetWindowFlags(window) & SDL_WINDOW_FULLSCREEN);
        SDL_SetWindowFullscreen(window, full);
#ifndef __EMSCRIPTEN__
        set_setting_int("fullscreen", full);
#endif
        break; }
    }
}

#ifndef __EMSCRIPTEN__
// ---- the menu: Esc, Ctrl+Esc, or Back on a controller. What is set in it is kept in the settings file ----

static bool quitting;
static int  volume = 100, slot = 1;
static const char *const button_names[V32_BUTTONS] = { T_("Left"), T_("Right"), T_("Up"), T_("Down"), T_("Start"), "A", "B", "X", "Y", "L", "R" };

static void set_volume(int v)
{
    volume = SDL_clamp(v, 0, 100);
    if (audio) SDL_SetAudioStreamGain(audio, (float)volume * (float)volume / 10000);       // as the ear hears it, more or less
}

static void use_settings(void)                     // at the start, before there is a window
{
    muted = setting_int("muted", 0);
    smooth = setting_int("smooth", 0);
    if (setting_int("panel", 0)) panel = true;
    corner = SDL_clamp(setting_int("load", 0), 0, 4);
    last_corner = corner ? corner : SDL_clamp(setting_int("load.last", 1), 1, 4);
    key_pad = SDL_clamp(setting_int("keyboard", 1), 0, PADS) - 1;
    for (int b = 0; b < V32_BUTTONS; b++) {
        char name[32];
        SDL_snprintf(name, sizeof name, "key.%s", button_names[b]);
        SDL_Scancode k = SDL_GetScancodeFromName(setting(name, ""));
        if (k != SDL_SCANCODE_UNKNOWN) key[b] = k;
        SDL_snprintf(name, sizeof name, "button.%s", button_names[b]);
        SDL_GamepadButton g = SDL_GetGamepadButtonFromString(setting(name, ""));
        if (g != SDL_GAMEPAD_BUTTON_INVALID) button[b] = g;
    }
}

static const char *on_off(bool on) { return on ? T("yes") : T("no"); }

// The state of the whole console in a file of v32sim's kind, which its debugger's `restore` reads too. It wants the debugger's CPU
static const char *state_file(void)
{
    static char path[1300];
    char name[200];
    SDL_strlcpy(name, name_of(cart_name), sizeof name);
    char *dot = SDL_strrchr(name, '.');
    if (dot) *dot = 0;
    SDL_snprintf(path, sizeof path, "%s%s-%d.state", files_home("states/"), name, slot);
    return path;
}
static void with_state(uint8_t (*what)(const char *), const char *done, const char *not_done)
{
    size_t n;
    bool on = v32dbg_active(), ok;
    char t[128];
    let_go();
    if (!on && v32dbg_enter()) return;
    ok = what(state_file());
    if (!on) { v32dbg_leave(); v32dbg_output(&n); }    // what it says is not for the console below
    SDL_snprintf(t, sizeof t, T(ok ? done : not_done), slot);
    say(t);
    sound_stop();
}

static void screenshot(void)
{
    char path[1300], t[256], name[200];
    SDL_strlcpy(name, cart_name[0] ? name_of(cart_name) : "bios", sizeof name);
    char *dot = SDL_strrchr(name, '.');
    if (dot) *dot = 0;
    SDL_Surface *s = SDL_CreateSurfaceFrom(V32_WIDTH, V32_HEIGHT, SDL_PIXELFORMAT_XBGR8888, (void *)v32_framebuffer(), V32_WIDTH * 4);
#if SDL_VERSION_ATLEAST(3, 4, 0)
    const char *kind = "png";
#else
    const char *kind = "bmp";
#endif
    int n = 1;
    do SDL_snprintf(path, sizeof path, "%s%s-%03d.%s", files_home("screenshots/"), name, n, kind); while (SDL_GetPathInfo(path, NULL) && ++n < 1000);
#if SDL_VERSION_ATLEAST(3, 4, 0)
    bool ok = s && SDL_SavePNG(s, path);
#else
    bool ok = s && SDL_SaveBMP(s, path);
#endif
    SDL_DestroySurface(s);
    SDL_snprintf(t, sizeof t, ok ? T("Picture saved: %s") : T("Could not save %s"), path);
    say(t);
}

static void put_card(char *path, bool none)        // chosen in the menu; both not: each game's own again. The game goes on, as on the console: MEM_Connected tells it
{
    SDL_free(chosen_card);
    chosen_card = path;
    no_card = none;
    if (!path && !none) card_path = NULL;
    if (!path && !none && cart_name[0]) {          // whose own one is it: the title is in the cartridge
        size_t size;
        void *data = SDL_LoadFile(cart_name, &size);
        cart_image = data && size >= 80 ? data : NULL;
        choose_card(cart_name, true);
        cart_image = NULL;
        SDL_free(data);
    } else choose_card(cart_name, true);
    if (card_trouble) say(card_trouble);
}
static void card_chosen(const char *path) { put_card(SDL_strdup(path), false); }
static void cart_chosen(const char *path)
{
    char dir[1024];
    SDL_strlcpy(dir, path, sizeof dir);
    dir[name_of(dir) - dir] = 0;
    set_setting("folder", dir);
    insert_file(path);
}
// Another BIOS: the console starts again with it, and with the cartridge that is in. One that does not start is taken out again
static bool change_bios(const char *path)
{
    size_t size;
    char was[1024], cart[1024];
    void *data = SDL_LoadFile(path, &size);
    if (!data || !is_bios(data, size)) { SDL_free(data); say(T("This file is not a BIOS")); return false; }
    SDL_strlcpy(was, bios_in, sizeof was);
    SDL_strlcpy(cart, cart_name, sizeof cart);
    bool ok = insert_file(path);
    SDL_free(data);
    if (ok) return true;
    char why[256];
    SDL_strlcpy(why, notice, sizeof why);
    if (was[0]) insert_file(was);
    if (cart[0]) insert_file(cart);
    say(why);
    return false;
}
static void bios_chosen(const char *path) { char p[1024]; SDL_strlcpy(p, path, sizeof p); if (change_bios(p)) set_setting("bios", p); }

// ---- the IDE on this computer: serve.c hands it to the browser, this is what the window has to do with it ----

static bool ide, ide_only, ide_stays;              // it is being served; it is what v32emu was started for; until Ctrl+C
static Uint64 ide_linger = 60000;                  // without a page and a window for so long: v32emu ends
static const char *ide_files, *ide_folder[64];
static int  ide_folders, ide_port;
static bool ide_browser = true;

static bool ide_begin(bool window_)
{
    serve_options o = { ide_files, ide_port, window_ };
    if (!serve_start(&o)) return false;
    for (int i = ide_folders - 1; i >= 0; i--) if (!serve_project(ide_folder[i])) return false;       // the first one is the one it opens
    ide = true;
    SDL_SetHint(SDL_HINT_QUIT_ON_LAST_WINDOW_CLOSE, "0");
    return true;
}
static void ide_open(void)                         // from the menu
{
    char t[300];
    SDL_snprintf(t, sizeof t, "%s", T("The IDE is in your browser. Close this window and it goes on"));
    if (!ide_begin(true) || !SDL_OpenURL(serve_address(true))) SDL_snprintf(t, sizeof t, T("No IDE: %s"), SDL_GetError());
    say(t);
}
static void show_window(void)
{
    if (put_away) {
        put_away = false;
        SDL_ShowWindow(window);
        if (setting_int("fullscreen", 0)) SDL_SetWindowFullscreen(window, true);
    }
    SDL_RaiseWindow(window);
}
// The window is closed: with the IDE in the browser v32emu goes on without it, as when the console is switched off
static bool put_window_away(void)
{
    size_t n;
    if (!ide || (!ide_only && !serve_pages())) return false;
    if (menu_is_open()) menu_close();
    quitting = false;
    let_go();
    if (v32dbg_active()) { v32dbg_stop(); v32dbg_leave(); v32dbg_output(&n); debug_changed(); }
    v32_load_cart(NULL, NULL, 0);
    v32_power_off();                               // the memory card is written
    running = paused = false;
    cart_name[0] = 0;
    sound_stop();
    SDL_HideWindow(window);
    put_away = true;
    return true;
}
static void SDLCALL folder_chosen(void *data, const char *const *list, int filter)       // perhaps in a thread of its own
{
    serve_job *job = data;
    (void)filter;
    if (!list) SDL_snprintf(job->error, sizeof job->error, T("This system shows no dialog for folders (%s). Start v32emu with it: v32emu --ide FOLDER"), SDL_GetError());
    else if (list[0]) SDL_strlcpy(job->path, list[0], sizeof job->path);
    serve_done(job);
}
// The editor's breakpoints, NAME.breakpoints beside the cartridge: a FILE:LINE a line. With any, the debugger is on from the first frame
static void ide_breakpoints(const char *cart)
{
    char path[1024], line[700];
    size_t size;
    SDL_strlcpy(path, cart, sizeof path);
    char *dot = SDL_strrchr(path, '.');
    if (dot) *dot = 0;
    SDL_strlcat(path, ".breakpoints", sizeof path);
    char *text = SDL_LoadFile(path, &size);
    if (!text) return;
    if (size && !v32dbg_active() && !v32dbg_enter()) {
        v32dbg_run_frame();                        // it begins stopped, and only then takes commands
        v32dbg_command("set mode = src");
        size_t n;
        v32dbg_output(&n);                         // where the BIOS is does not matter now
        for (char *p = text; *p; ) {
            char *end = p;
            while (*end && *end != '\n') end++;
            bool last = !*end, fine = end > p && end - p < 600;
            for (char *q = p; q < end; q++) if ((unsigned char)*q < ' ') fine = false;
            *end = 0;
            if (fine) { SDL_snprintf(line, sizeof line, "break %s", p); v32dbg_command(line); const char *t = v32dbg_output(&n), *eol = SDL_strchr(t, '\n'); console_text(t, eol ? (size_t)(eol - t) + 1 : n); }
            p = last ? end : end + 1;
        }
        v32dbg_command("continue");
        debug_changed();
    }
    SDL_free(text);
}
static void ide_job(serve_job *job)
{
    if (job->kind == SERVE_CHOOSE) { SDL_ShowOpenFolderDialog(folder_chosen, job, put_away ? NULL : window, NULL, false); return; }
    from_ide = true;
    if (v32dbg_active()) { size_t n; v32dbg_stop(); v32dbg_leave(); v32dbg_output(&n); debug_changed(); }      // a new cartridge begins without what was set for the old one
    if (insert_file(job->path)) { paused = false; show_window(); ide_breakpoints(job->path); }
    else {
        SDL_strlcpy(job->error, notice[0] ? notice : v32_error(), sizeof job->error);
        if (put_away) running = false;
    }
    from_ide = false;
    serve_done(job);
}

enum { GO_ON, RESTART, CARTRIDGE, CARD, SAVE, LOAD, CONTROLS, PICTURE, OPTIONS, SHOT, IDE, QUIT };
enum { OPEN_CART, TAKE_CART, FORGET, RECENT_0 };
enum { OWN_CARD, OPEN_CARD, NEW_CARD, NO_CARD };
enum { KEYBOARD, PAD_0, KEYS = PAD_0 + PADS, BUTTONS, STANDARD, V32KBD, V32MOUSE, COUNTS };
enum { FULLSCREEN, SIZE, SMOOTH, VOLUME, SOUND };
enum { OTHER_BIOS = 100 };                          // before it: the BIOSes that were found
enum { LANGUAGE, BIOS, CORNER, PANEL, DEBUGGER, RANDOM, HOST_MATH, TURBO, TRACE, FOLDER };

static void cart_build(void)
{
    menu_add(OPEN_CART, MENU_MORE, T("Load a cartridge"), "");
    menu_add(TAKE_CART, cart_name[0] ? 0 : MENU_OFF, T("Take it out"), cart_name[0] ? name_of(cart_name) : "");
    menu_add(-1, MENU_TEXT, "", "");
    menu_add(-1, MENU_TEXT, recent(0) ? T("Played last") : T("Cartridges can also be dropped on the window"), "");
    for (int i = 0; recent(i); i++) menu_add(RECENT_0 + i, 0, name_of(recent(i)), "");
    if (recent(0)) menu_add(FORGET, 0, T("Forget this list"), "");
}
static void cart_act(int id, int turn)
{
    (void)turn;
    if (id == OPEN_CART) menu_browse(setting("folder", ""), ".v32", cart_chosen);
    else if (id == FORGET) recent_forget();
    else if (id == TAKE_CART) {
        v32_load_cart(NULL, NULL, 0);
        cart_name[0] = 0;
        choose_card("", false);
        SDL_SetWindowTitle(window, "v32emu");
        restart();
    } else { char path[1024]; SDL_strlcpy(path, recent(id - RECENT_0), sizeof path); insert_file(path); }
}
static const menu_page cart_page = { T_("Cartridge"), cart_build, cart_act };

static void card_build(void)
{
    menu_add(-1, MENU_TEXT, T("Now:"), card_in[0] ? card_in : T("no card"));
    menu_add(OWN_CARD, 0, T("Each game its own card, made by itself"), on_off(!no_card && !chosen_card && !card_path));
    menu_add(OPEN_CARD, MENU_MORE, T("Another card"), "");
    menu_add(NEW_CARD, 0, T("A new, empty card"), "");
    menu_add(NO_CARD, 0, T("No card"), on_off(no_card));
    menu_add(-1, MENU_TEXT, "", "");
    menu_add(-1, MENU_TEXT, T("The card changes at once, and the game goes on. Another one"), "");
    menu_add(-1, MENU_TEXT, T("stays in until v32emu ends or each game has its own again."), "");
}
static void card_act(int id, int turn)
{
    (void)turn;
    if (id == OPEN_CARD) { menu_browse(files_home("cards/"), ".memc", card_chosen); return; }
    if (id == NEW_CARD) { char *p = files_new_card(cart_name); if (p) put_card(p, false); }
    else put_card(NULL, id == NO_CARD);
}
static const menu_page card_page = { T_("Memory card"), card_build, card_act };

// keys and controller buttons
static int asked;
static void keep_key(int b)
{
    char name[32];
    SDL_snprintf(name, sizeof name, "key.%s", button_names[b]);
    set_setting(name, SDL_GetScancodeName(key[b]));
}
static void got_key(int code)
{
    if (code == SDL_SCANCODE_ESCAPE || (code >= SDL_SCANCODE_F1 && code <= SDL_SCANCODE_F12) || code == SDL_SCANCODE_GRAVE) return;     // v32emu's own
    for (int b = 0; b < V32_BUTTONS; b++) if (key[b] == (SDL_Scancode)code) { key[b] = key[asked]; keep_key(b); }        // the two change places
    key[asked] = (SDL_Scancode)code;
    keep_key(asked);
}
static void keep_button(int b)
{
    char name[32];
    SDL_snprintf(name, sizeof name, "button.%s", button_names[b]);
    set_setting(name, SDL_GetGamepadStringForButton(button[b]));
}
static void got_button(int code)
{
    if (code == SDL_GAMEPAD_BUTTON_BACK || code == SDL_GAMEPAD_BUTTON_GUIDE) return;                                     // the menu's
    for (int b = 0; b < V32_BUTTONS; b++) if (button[b] == (SDL_GamepadButton)code) { button[b] = button[asked]; keep_button(b); }
    button[asked] = (SDL_GamepadButton)code;
    keep_button(asked);
}
static void keys_build(void) { for (int b = 0; b < V32_BUTTONS; b++) menu_add(b, 0, T(button_names[b]), SDL_GetScancodeName(key[b])); }
static void buttons_build(void) { for (int b = 0; b < V32_BUTTONS; b++) menu_add(b, 0, T(button_names[b]), SDL_GetGamepadStringForButton(button[b])); }
static void keys_act(int id, int turn) { (void)turn; asked = id; menu_capture(T("Press the key for it (Esc: leave it)"), false, got_key); }
static void buttons_act(int id, int turn) { (void)turn; asked = id; menu_capture(T("Press the controller's button for it (Esc: leave it)"), true, got_button); }
static const menu_page keys_page = { T_("Keys"), keys_build, keys_act }, buttons_page = { T_("Controller buttons"), buttons_build, buttons_act };

static int around(int port, int turn) { return (port + 1 + turn + PADS + 1) % (PADS + 1) - 1; }      // none, 1 to 4, none...
static const char *port_name(int port)
{
    static char t[2][32];
    static int n;
    if (port < 0) return T("no");
    SDL_snprintf(t[n ^= 1], sizeof t[0], T("gamepad %d"), port + 1);
    return t[n];
}
static const char *ctl_title(int i)                // two of the same name get their places in the list as numbers
{
    static char t[128];
    const char *name = SDL_GetGamepadName(ctl[i].g);
    int same = 0, me = 0;
    for (int k = 0; k < CONTROLLERS; k++) if (ctl[k].g && !SDL_strcmp(SDL_GetGamepadName(ctl[k].g), name)) { same++; if (k <= i) me++; }
    if (same > 1) SDL_snprintf(t, sizeof t, "%s (%d)", name, me); else SDL_strlcpy(t, name, sizeof t);
    return t;
}
static void keep_seats(void)
{
    for (int i = 0; i < CONTROLLERS; i++) if (ctl[i].g) {
        char name[100], v[160];
        SDL_snprintf(name, sizeof name, "controller.%s", ctl[i].id);
        SDL_snprintf(v, sizeof v, "%d %s", ctl[i].port + 1, SDL_GetGamepadName(ctl[i].g));     // the number counts; the name is for the reader
        set_setting(name, v);
    }
}
static void controls_build(void)
{
    char t[64], v[128];
    bool any = false;
    for (int i = 0; i < CONTROLLERS; i++) any |= ctl[i].g != NULL;
    menu_add(KEYBOARD, MENU_TURN, T("The keyboard plays"), devices_keyboard_port() >= 0 ? T("nothing: it is a v32kbd") : port_name(key_pad));
    for (int p = 0; p < PADS; p++) {
        SDL_snprintf(t, sizeof t, T("Controller of gamepad %d"), p + 1);
        SDL_snprintf(v, sizeof v, "%s", p == devices_keyboard_port() ? "v32kbd" : p == devices_mouse_port() ? "v32mouse" : pad[p] ? ctl_title(ctl_on(p)) : T("none"));
        menu_add(PAD_0 + p, any && !devices_on(p) ? MENU_TURN : MENU_OFF, t, v);
    }
    menu_add(KEYS, MENU_MORE, T("Keys"), "");
    menu_add(BUTTONS, MENU_MORE, T("Controller buttons"), "");
    menu_add(STANDARD, 0, T("Keys and buttons as they were at first"), "");
    if (!(features & F_DEVICES)) return;
    menu_add(-1, MENU_TEXT, "", "");
    menu_add(V32KBD, MENU_TURN, T("v32io keyboard (v32kbd)"), port_name(devices_keyboard_port()));
    menu_add(V32MOUSE, MENU_TURN, T("v32io mouse (v32mouse)"), port_name(devices_mouse_port()));
    SDL_snprintf(v, sizeof v, "%d", mouse_counts);
    menu_add(COUNTS, MENU_TURN, T("Mouse movement for one step"), v);
}
static void controls_act(int id, int turn)
{
    static SDL_Scancode first_key[V32_BUTTONS];
    static SDL_GamepadButton first_button[V32_BUTTONS];
    if (!turn) turn = 1;
    if (id == KEYBOARD) {
        input();
        key_pad = around(key_pad, turn);
        set_setting_int("keyboard", key_pad + 1);
        if (running) connect_pads();
    } else if (id >= PAD_0 && id < PAD_0 + PADS) {     // none, each controller, none... One that was on another gamepad changes places with the one here
        int p = id - PAD_0, now = ctl_on(p), i = now;
        do i = (i + 1 + turn + CONTROLLERS + 1) % (CONTROLLERS + 1) - 1; while (i >= 0 && !ctl[i].g);
        input();
        int from = i >= 0 ? ctl[i].port : -1;
        if (now >= 0) ctl[now].port = from;
        if (i >= 0) ctl[i].port = p;
        sit();
        keep_seats();
        if (running) connect_pads();
    } else if (id == KEYS) menu_open(&keys_page);
    else if (id == BUTTONS) menu_open(&buttons_page);
    else if (id == STANDARD) {
        SDL_memcpy(first_key, (SDL_Scancode[]){ SDL_SCANCODE_LEFT, SDL_SCANCODE_RIGHT, SDL_SCANCODE_UP, SDL_SCANCODE_DOWN, SDL_SCANCODE_RETURN,
            SDL_SCANCODE_X, SDL_SCANCODE_Z, SDL_SCANCODE_S, SDL_SCANCODE_A, SDL_SCANCODE_Q, SDL_SCANCODE_W }, sizeof first_key);
        SDL_memcpy(first_button, (SDL_GamepadButton[]){ SDL_GAMEPAD_BUTTON_DPAD_LEFT, SDL_GAMEPAD_BUTTON_DPAD_RIGHT, SDL_GAMEPAD_BUTTON_DPAD_UP, SDL_GAMEPAD_BUTTON_DPAD_DOWN,
            SDL_GAMEPAD_BUTTON_START, SDL_GAMEPAD_BUTTON_EAST, SDL_GAMEPAD_BUTTON_SOUTH, SDL_GAMEPAD_BUTTON_NORTH, SDL_GAMEPAD_BUTTON_WEST,
            SDL_GAMEPAD_BUTTON_LEFT_SHOULDER, SDL_GAMEPAD_BUTTON_RIGHT_SHOULDER }, sizeof first_button);
        SDL_memcpy(key, first_key, sizeof key);
        SDL_memcpy(button, first_button, sizeof button);
        for (int b = 0; b < V32_BUTTONS; b++) {
            char name[32];
            SDL_snprintf(name, sizeof name, "key.%s", button_names[b]); set_setting(name, NULL);
            SDL_snprintf(name, sizeof name, "button.%s", button_names[b]); set_setting(name, NULL);
        }
    } else if (id == V32KBD || id == V32MOUSE) {
        int k = devices_keyboard_port(), m = devices_mouse_port(), *it = id == V32KBD ? &k : &m, other = id == V32KBD ? m : k;
        do *it = around(*it, turn); while (*it >= 0 && *it == other);
        set_devices(k, m);
    } else mouse_counts = SDL_clamp(mouse_counts + turn, 1, 16);
}
static const menu_page controls_page = { T_("Controls"), controls_build, controls_act };

static void picture_build(void)
{
    char v[32];
    int w = 0, h = 0;
    bool full = SDL_GetWindowFlags(window) & SDL_WINDOW_FULLSCREEN;
    SDL_GetWindowSize(window, &w, &h);
    if (features & F_FULLSCREEN) menu_add(FULLSCREEN, MENU_TURN, T("Full screen (F11, Ctrl+F)"), on_off(full));
    SDL_snprintf(v, sizeof v, "x%.3g", (double)w / VIEW_W);
    menu_add(SIZE, full ? MENU_OFF : MENU_TURN, T("Size of the window"), v);
    menu_add(SMOOTH, MENU_TURN, T("Smooth picture"), on_off(smooth));
    menu_add(SOUND, MENU_TURN, T("Sound"), on_off(!muted));
    SDL_snprintf(v, sizeof v, "%d %%", volume);
    menu_add(VOLUME, MENU_TURN, T("Volume"), v);
}
// x times the console's picture. From the full screen too. What does not fit on the screen becomes the largest that does
static int largest(void)
{
    SDL_Rect room;
    return SDL_GetDisplayUsableBounds(SDL_GetDisplayForWindow(window), &room) ? SDL_max(1, SDL_min(room.w / VIEW_W, room.h / VIEW_H)) : 8;
}
static void set_size(int x)
{
    if (SDL_GetWindowFlags(window) & SDL_WINDOW_FULLSCREEN) { v32web_command('f'); SDL_SyncWindow(window); }
    if (SDL_GetWindowFlags(window) & SDL_WINDOW_MAXIMIZED) { SDL_RestoreWindow(window); SDL_SyncWindow(window); }
    SDL_SetWindowSize(window, VIEW_W * x, VIEW_H * x);
    SDL_SyncWindow(window);
    set_setting_int("size", x);
}
// Ctrl+1 to Ctrl+9 and Ctrl+F, as in the stock emulator
static bool size_key(const SDL_KeyboardEvent *e)
{
    SDL_Keycode k = e->key;
    if (!(e->mod & SDL_KMOD_CTRL) || e->mod & (SDL_KMOD_SHIFT | SDL_KMOD_GUI)) return false;
    if (e->scancode >= SDL_SCANCODE_1 && e->scancode <= SDL_SCANCODE_9) k = SDLK_1 + (e->scancode - SDL_SCANCODE_1);      // by position: a French keyboard has & é " there
    if (k != SDLK_F && (k < SDLK_1 || k > SDLK_9)) return false;
    if (panel && (e->mod & SDL_KMOD_ALT) && k >= SDLK_1 && k <= SDLK_5) return false;   // Ctrl+Alt+1 to 5: the debug panel's page (with a v32kbd, the only way)
    if (e->repeat) return true;
    if (k == SDLK_F) { v32web_command('f'); return true; }
    int x = (int)(k - SDLK_0), most = largest();
    if (x > most) { char t[120]; SDL_snprintf(t, sizeof t, T("Size x%d does not fit on this screen: x%d"), x, most); say(t); x = most; }
    set_size(x);
    return true;
}
static void picture_act(int id, int turn)
{
    int w = 0, h = 0;
    switch (id) {
    case FULLSCREEN: v32web_command('f'); break;
    case SIZE: {
        int most = largest(), x;
        SDL_GetWindowSize(window, &w, &h);
        x = (int)((double)w / VIEW_W + 0.5) + (turn ? turn : 1);
        x = x < 1 ? most : x > most ? 1 : x;
        set_size(x);
        break; }
    case SMOOTH: smooth = !smooth; set_setting_int("smooth", smooth); break;
    case SOUND: v32web_mute(!muted); set_setting_int("muted", muted); break;
    case VOLUME: set_volume(volume + (turn ? turn : 1) * 5); set_setting_int("volume", volume); break;
    }
}
static const menu_page picture_page = { T_("Picture and sound"), picture_build, picture_act };

static void bios_build(void)
{
    const char *path;
    menu_add(-1, MENU_TEXT, T("Now:"), bios_in[0] ? bios_in : T("none"));
    menu_add(OTHER_BIOS, MENU_MORE, T("Another file"), "");
    for (int i = 0, n = 0; i < OTHER_BIOS; i++) if (files_bios_at(i, &path) && path) { if (!n++) menu_add(-1, MENU_TEXT, T("Found:"), ""); menu_add(i, 0, "", path); }
    menu_add(-1, MENU_TEXT, "", "");
    menu_add(-1, MENU_TEXT, T("Another BIOS starts the console again, with the same"), "");
    menu_add(-1, MENU_TEXT, T("cartridge. v32emu begins with it from now on."), "");
}
static void bios_act(int id, int turn)
{
    const char *path;
    (void)turn;
    if (id == OTHER_BIOS) menu_browse(SDL_GetPathInfo(VIRCON32_ROOT "/Emulator/Bios", NULL) ? VIRCON32_ROOT "/Emulator/Bios" : "", ".v32", bios_chosen);
    else if (files_bios_at(id, &path) && path) bios_chosen(path);
}
static const menu_page bios_page = { "BIOS", bios_build, bios_act };

static void show_corner(int where)
{
    corner = where;
    if (where) last_corner = where;
    set_setting_int("load", where);
    set_setting_int("load.last", last_corner);
}

static const char *sdl_version(void);
static void options_build(void)
{
    static const char *const corners[] = { T_("no"), T_("top left"), T_("top right"), T_("bottom left"), T_("bottom right") };
    menu_add(LANGUAGE, MENU_TURN, T("Language"), T("English"));
    menu_add(BIOS, features & F_OPEN ? MENU_MORE : MENU_OFF, "BIOS", bios_name);
    if (features & F_PANEL) menu_add(CORNER, MENU_TURN, T("CPU and GPU over the picture (F3)"), T(corners[corner]));
    if (features & F_PANEL) menu_add(PANEL, MENU_TURN, T("Debug panel (`)"), on_off(panel));
    if (features & F_DEBUGGER) menu_add(DEBUGGER, running ? 0 : MENU_OFF, T("Stop in the debugger (F9)"), "");
    if (features & F_RANDOM) menu_add(RANDOM, MENU_TURN, T("The same random numbers in every run (F6)"), on_off(fixed_random));
    menu_add(HOST_MATH, MENU_TURN, T("This computer's own float arithmetic"), on_off(host_math));
    menu_add(TURBO, MENU_TURN, T("Turbo: 500000 cycles a frame, not 250000"), on_off(turbo));
    if (features & F_TRACE) menu_add(TRACE, cart_name[0] ? 0 : MENU_OFF, T("Record a V32TRACE (F7)"), on_off(trace_recording()));
    menu_add(-1, MENU_TEXT, "", "");
    menu_add(-1, MENU_TEXT, T("Your files:"), files_home(""));
    char t[80];
    SDL_snprintf(t, sizeof t, "%s, v32sim %s", VERSION, built_v32sim());
    menu_add(-1, MENU_TEXT, "v32emu", t);
    const char *video = SDL_GetCurrentVideoDriver(), *drawn = SDL_GetRendererName(renderer), *sound = SDL_GetCurrentAudioDriver();
    SDL_snprintf(t, sizeof t, "%s: %s, %s, %s", sdl_version(), video ? video : "-", drawn ? drawn : "-", sound ? sound : "-");
    menu_add(-1, MENU_TEXT, "SDL", t);
    menu_add(-1, MENU_TEXT, T("Compiled with"), built_with());
}
static void options_act(int id, int turn)
{
    switch (id) {
    case LANGUAGE: {
        static const char *const code[] = { "en", "es", "fr" };
        int now = !SDL_strcmp(T("yes"), "yes") ? 0 : !SDL_strcmp(T("yes"), "oui") ? 2 : 1;
        now = (now + (turn ? turn : 1) + 3) % 3;
        lang_use(code[now]);
        set_setting("language", code[now]);
        break; }
    case BIOS: menu_open(&bios_page); break;
    case CORNER: show_corner((corner + (turn ? turn : 1) + 5) % 5); break;
    case PANEL: v32web_command('d'); set_setting_int("panel", panel); break;
    case DEBUGGER: menu_close(); if (!v32dbg_stopped()) v32web_command('b'); break;
    case RANDOM: v32web_command('e'); break;
    case HOST_MATH: v32_set_host_math(host_math = !host_math); break;
    case TURBO: v32web_turbo(!turbo); break;
    case TRACE: v32web_command('t'); break;
    }
}
static const menu_page options_page = { T_("Options"), options_build, options_act };

static void main_build(void)
{
    char v[32];
    int cart = cart_name[0] ? 0 : MENU_OFF;
    SDL_snprintf(v, sizeof v, T("slot %d"), slot);
    menu_add(GO_ON, 0, cart_name[0] ? T("Go on playing") : T("Close the menu"), "");
    if (features & F_RESTART) menu_add(RESTART, running ? 0 : MENU_OFF, T("Restart (F2, Ctrl+R)"), "");
    if (features & F_OPEN) menu_add(CARTRIDGE, MENU_MORE, T("Cartridge"), cart_name[0] ? name_of(cart_name) : "-");
    if (features & F_OPEN) menu_add(CARD, MENU_MORE, T("Memory card"), card_in[0] ? name_of(card_in) : "-");
    menu_add(SAVE, cart | MENU_TURN, T("Save the state"), v);
    menu_add(LOAD, (cart_name[0] && SDL_GetPathInfo(state_file(), NULL) ? 0 : MENU_OFF) | MENU_TURN, T("Load the state"), v);
    menu_add(CONTROLS, MENU_MORE, T("Controls"), "");
    menu_add(PICTURE, MENU_MORE, T("Picture and sound"), "");
    menu_add(OPTIONS, MENU_MORE, T("Options"), "");
    menu_add(SHOT, running ? 0 : MENU_OFF, T("Save a picture of the screen"), "");
    if (features & F_OPEN) menu_add(IDE, 0, T("The IDE, in the browser"), "");
    menu_add(QUIT, 0, ide && (ide_only || serve_pages()) ? T("Close this window; the IDE goes on") : T("Quit"), "");
}
static void main_act(int id, int turn)
{
    if ((id == SAVE || id == LOAD) && turn) { slot = (slot + turn + 8) % 9 + 1; return; }
    switch (id) {
    case GO_ON: menu_close(); break;
    case RESTART: menu_close(); restart(); break;
    case CARTRIDGE: menu_open(&cart_page); break;
    case CARD: menu_open(&card_page); break;
    case SAVE: with_state(state_save, T_("State saved in slot %d"), T_("The state could not be saved in slot %d")); menu_close(); break;
    case LOAD:
        with_state(state_restore, T_("State of slot %d"), T_("Slot %d does not go with this cartridge and BIOS"));
        SDL_memset(held, 0, sizeof held);
        for (int p = 0; p < PADS; p++) for (int b = 0; b < V32_BUTTONS; b++) v32_button(p, b, 0);     // the buttons of that moment
        connect_pads();
        menu_close();
        break;
    case CONTROLS: menu_open(&controls_page); break;
    case PICTURE: menu_open(&picture_page); break;
    case OPTIONS: menu_open(&options_page); break;
    case SHOT: screenshot(); menu_close(); break;
    case IDE: menu_close(); ide_open(); break;
    case QUIT: quitting = true; menu_close(); break;
    }
}
static const menu_page main_page = { "v32emu", main_build, main_act };

static void open_menu(void)
{
    let_go();
    sound_stop();
    notice_until = 0;
    menu_open(&main_page);
}
static void menu_left(void) { let_up = true; }
#endif

// ---- SDL's callbacks ----

// Of the texts: --lang=, else $V32EMU_LANG, else the computer's. A page chooses for itself (v32web_language)
static void choose_language(int argc, char **argv)
{
    const char *name = NULL;
    for (int i = 1; i < argc; i++) if (!SDL_strncmp(argv[i], "--lang=", 7)) name = argv[i] + 7;
#ifndef __EMSCRIPTEN__
    if (!name) name = SDL_getenv("V32EMU_LANG");
    if (!name || !*name) {
        SDL_Locale **l = SDL_GetPreferredLocales(NULL);
        for (int i = 0; l && l[i]; i++) {
            const char *c = l[i]->language;
            if (!SDL_strcmp(c, "en") || !SDL_strcmp(c, "es") || !SDL_strcmp(c, "fr")) { lang_use(c); break; }
        }
        SDL_free(l);
        if ((name = setting("language", NULL))) lang_use(name);
        return;
    }
#endif
    lang_use(name);
}

// the SDL3 that runs; and the one it was compiled with, where that is another (a DLL or the system's own)
static const char *sdl_version(void)
{
    static char t[64];
    int v = SDL_GetVersion();
    SDL_snprintf(t, sizeof t, "%d.%d.%d", SDL_VERSIONNUM_MAJOR(v), SDL_VERSIONNUM_MINOR(v), SDL_VERSIONNUM_MICRO(v));
    if (v != SDL_VERSION) SDL_snprintf(t + SDL_strlen(t), sizeof t - SDL_strlen(t), T(" (compiled with %d.%d.%d)"), SDL_MAJOR_VERSION, SDL_MINOR_VERSION, SDL_MICRO_VERSION);
    return t;
}
SDL_AppResult SDL_AppInit(void **state, int argc, char **argv)
{
    (void)state;
    for (int i = 1; i < argc; i++) if (!SDL_strcmp(argv[i], "--version")) {
#ifdef SDL_PLATFORM_WINDOWS
        SDL_Log("v32emu " VERSION "\nv32sim %s\nSDL %s\n%s", built_v32sim(), sdl_version(), built_with());                    // a program with a window has no standard output there; SDL finds the console it was started from
#else
        printf("v32emu " VERSION "\nv32sim %s\nSDL %s\n%s\n", built_v32sim(), sdl_version(), built_with());
#endif
        return SDL_APP_SUCCESS;
    }
    choose_language(argc, argv);
    for (int i = 1; i < argc; i++) {
        int used = trace_option(argc, argv, i);
        if (used) { i += used - 1; continue; }
        used = devices_option(argv[i]);
        if (used > 0) continue;
        if (!SDL_strcmp(argv[i], "-B") && i + 1 < argc) bios_path = argv[++i];
        else if (!SDL_strcmp(argv[i], "-M") && i + 1 < argc) card_path = argv[++i];
        else if (!SDL_strcmp(argv[i], "--panel")) panel = true;
        else if (!SDL_strncmp(argv[i], "--features=", 11)) set_features(argv[i] + 11);
        else if (!SDL_strncmp(argv[i], "--fixed-rng", 11)) {
            if (argv[i][11] == '=') seed = (uint32_t)SDL_strtoul(argv[i] + 12, NULL, 0);
            fix_random(true);
        }
        else if (!SDL_strcmp(argv[i], "--turbo")) v32web_turbo(1);
        else if (!SDL_strcmp(argv[i], "--host-math")) v32_set_host_math(host_math = true);
        else if (!SDL_strncmp(argv[i], "--mouse-counts=", 15)) mouse_counts = SDL_clamp(SDL_atoi(argv[i] + 15), 1, 16);
#ifndef __EMSCRIPTEN__
        else if (!SDL_strcmp(argv[i], "--ide")) ide_only = true;
        else if (!SDL_strncmp(argv[i], "--ide-port=", 11) && SDL_atoi(argv[i] + 11) > 0 && SDL_atoi(argv[i] + 11) < 65536) ide_port = SDL_atoi(argv[i] + 11);
        else if (!SDL_strncmp(argv[i], "--ide-files=", 12)) ide_files = argv[i] + 12;
        else if (!SDL_strcmp(argv[i], "--no-browser")) ide_browser = false;
        else if (argv[i][0] != '-' && ide_only) { if (ide_folders < (int)SDL_arraysize(ide_folder)) ide_folder[ide_folders++] = argv[i]; }
#endif
        else if (argv[i][0] != '-') cart_path = argv[i];
        else if (SDL_strncmp(argv[i], "--lang=", 7)) {     // --lang has been read
            SDL_Log("v32emu " VERSION "\n%s%s%s%s%s%s%s%s%s%s%s%s%s",
                    T("usage: v32emu [-B BIOS.v32] [-M CARD.memc] [options] [CART.v32]\n"),
                    T("The BIOS: -B, else $V32BIOS, else StandardBios.v32 beside the program, in ~/.local/v32emu/bios or in /usr/local/Vircon32/Emulator/Bios.\n"),
                    T("  --ide [FOLDER...]     the IDE in your browser, with these folders as projects. --no-browser only shows its address,\n"
                      "                        --ide-port=N takes that port (default 23232), --ide-files=DIR has ide.js and embed.js\n"),
                    T("  --panel               start with the debug panel open\n"),
                    T("  --features=LIST       only these of open,restart,panel,random,trace,fullscreen,devices,debugger,menu; or -panel,-trace: all but these\n"),
                    T("  --fixed-rng[=N]       the same random numbers (seed N, default 1) and clock in every run (F6)\n"),
                    T("  --host-math           float instructions as this computer does them, not the same everywhere\n"),
                    T("  --turbo               up to 500000 cycles a frame, twice what the console has\n"),
                    devices_help(),
                    T("  --mouse-counts=N      how far the mouse moves for one step, 1-16 (default 2)\n"),
                    T("  --lang=en|es|fr       the language of v32emu's own texts (default: $V32EMU_LANG, else the computer's)\n"),
                    trace_help(),
                    T("  --version             print the version and end\n"));
            return SDL_APP_FAILURE;
        }
    }
    devices_start();
    SDL_SetAppMetadata("v32emu", VERSION, "org.v32tools.v32emu");
#ifdef __EMSCRIPTEN__
    SDL_SetHint(SDL_HINT_EMSCRIPTEN_KEYBOARD_ELEMENT, "#canvas");      // leave the page's own controls their keys
#endif
#ifndef __EMSCRIPTEN__
    int size_ = SDL_clamp(setting_int("size", 2), 1, 8);
    use_settings();
#else
    int size_ = 2;
#endif
#ifndef __EMSCRIPTEN__
    bool have_screen = SDL_Init(SDL_INIT_VIDEO);
    if (!have_screen && ide_only) { SDL_SetHint(SDL_HINT_VIDEO_DRIVER, "dummy"); SDL_SetHint(SDL_HINT_AUDIO_DRIVER, "dummy"); }     // a computer without a screen can serve all the same
    put_away = ide_only;
#endif
    if (!SDL_Init(SDL_INIT_VIDEO)) { SDL_Log(T("video: %s"), SDL_GetError()); return SDL_APP_FAILURE; }
#ifndef __EMSCRIPTEN__
    char maps[1100];                               // controllers that SDL does not know: the lines of the SDL_GameControllerDB project
    SDL_snprintf(maps, sizeof maps, "%sgamecontrollerdb.txt", files_home(""));
    if (SDL_GetPathInfo(maps, NULL)) SDL_SetHint(SDL_HINT_GAMECONTROLLERCONFIG_FILE, maps);
#endif
    if (!SDL_InitSubSystem(SDL_INIT_GAMEPAD)) SDL_Log(T("no controllers: %s"), SDL_GetError());
#ifdef __EMSCRIPTEN__
    const bool hidden_ = false;
#else
    const bool hidden_ = put_away;
#endif
    if (!SDL_CreateWindowAndRenderer("v32emu", (V32_WIDTH + (panel ? PANEL_W : 0)) * size_, V32_HEIGHT * size_, SDL_WINDOW_RESIZABLE | (hidden_ ? SDL_WINDOW_HIDDEN : 0), &window, &renderer)) {
        SDL_Log(T("window: %s"), SDL_GetError());
        return SDL_APP_FAILURE;
    }
    SDL_SetRenderVSync(renderer, 1);
    size_view();
    screen = SDL_CreateTexture(renderer, SDL_PIXELFORMAT_XBGR8888, SDL_TEXTUREACCESS_STREAMING, V32_WIDTH, V32_HEIGHT);
    if (!screen) { SDL_Log(T("screen: %s"), SDL_GetError()); return SDL_APP_FAILURE; }
    if (SDL_InitSubSystem(SDL_INIT_AUDIO)) {
        SDL_AudioSpec spec = { SDL_AUDIO_S16, 2, 44100 };
        audio = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &spec, NULL, NULL);
        if (audio) SDL_ResumeAudioStreamDevice(audio);
    }
    if (!audio) SDL_Log(T("no sound: %s"), SDL_GetError());

#ifdef __EMSCRIPTEN__
    trace_folder("/trace/out/");
#else
    if (setting_int("fullscreen", 0) && !put_away) SDL_SetWindowFullscreen(window, true);
    set_volume(setting_int("volume", 100));
    trace_folder(files_home("traces/"));
    char *found = NULL;
    if (!bios_path && !(bios_path = (char *)SDL_getenv("V32BIOS"))) bios_path = found = files_bios();
    if (found && !setting("bios", "")[0] && !SDL_strcmp(name_of(found), "StandardBios.v32")) set_setting("bios", found);    // from now on it is this one, until another is chosen
    settings_begin();
    files_home("bios/");                           // there to put them in
    size_t size;
    void *data = bios_path ? SDL_LoadFile(bios_path, &size) : NULL;
    if (data && !v32_load_bios(bios_path, data, size)) { SDL_strlcpy(bios_name, name_of(bios_path), sizeof bios_name); SDL_strlcpy(bios_in, bios_path, sizeof bios_in); }
    else say(T("No BIOS: use -B, or drop StandardBios.v32 on the window"));
    SDL_free(data);
    SDL_free(found);
    choose_card("", false);
    const char *linger = SDL_getenv("V32EMU_IDE_LINGER");      // seconds; for tests/local_page.py
    if (linger && *linger) ide_linger = (Uint64)SDL_atoi(linger) * 1000;
#ifndef SDL_PLATFORM_WINDOWS
    ide_stays = isatty(1);
#endif
    if (ide_only) {
        if (!ide_begin(have_screen)) {
            char t[600];
            SDL_snprintf(t, sizeof t, T("No IDE: %s"), SDL_GetError());
            SDL_Log("%s", t);
            if (!ide_stays) SDL_ShowSimpleMessageBox(SDL_MESSAGEBOX_ERROR, "v32emu", t, NULL);      // nobody reads a terminal
            return SDL_APP_FAILURE;
        }
        SDL_Log(T("The IDE is at %s"), serve_address(false));
        if (ide_stays) SDL_Log("%s", T("Ctrl+C ends it"));
        if (ide_browser && have_screen && !SDL_OpenURL(serve_address(true))) SDL_Log(T("no browser: %s"), SDL_GetError());
    } else if (!cart_path || !insert_file(cart_path)) {
        if (data) restart();
        if (data && !cart_path && (features & F_MENU)) open_menu();
    }
#endif
    if (devices_keyboard_port() >= 0) SDL_StartTextInput(window);
    return SDL_APP_CONTINUE;
}

SDL_AppResult SDL_AppEvent(void *state, SDL_Event *e)
{
    (void)state;
#ifndef __EMSCRIPTEN__
    if (menu_is_open() && e->type != SDL_EVENT_QUIT && !(ide && (e->type == serve_event() || e->type == SDL_EVENT_WINDOW_CLOSE_REQUESTED)) && e->type != SDL_EVENT_DROP_FILE && e->type != SDL_EVENT_GAMEPAD_ADDED && e->type != SDL_EVENT_GAMEPAD_REMOVED) {
        if (e->type == SDL_EVENT_KEY_DOWN && !e->key.repeat && e->key.key == SDLK_F11) v32web_command('f');
        else if (e->type == SDL_EVENT_KEY_DOWN && (features & F_FULLSCREEN) && size_key(&e->key)) { }
        else menu_event(e, renderer);
        if (!menu_is_open()) menu_left();
        return quitting && !put_window_away() ? SDL_APP_SUCCESS : SDL_APP_CONTINUE;
    }
    if (ide && e->type == serve_event()) { ide_job(e->user.data1); return SDL_APP_CONTINUE; }
    if (put_away && e->type != SDL_EVENT_QUIT && e->type != SDL_EVENT_GAMEPAD_ADDED && e->type != SDL_EVENT_GAMEPAD_REMOVED) return SDL_APP_CONTINUE;
    if (e->type == SDL_EVENT_WINDOW_CLOSE_REQUESTED && ide) return put_window_away() ? SDL_APP_CONTINUE : SDL_APP_SUCCESS;
    if (e->type == SDL_EVENT_GAMEPAD_BUTTON_DOWN && (features & F_MENU) &&
        (e->gbutton.button == SDL_GAMEPAD_BUTTON_BACK || e->gbutton.button == SDL_GAMEPAD_BUTTON_GUIDE)) { open_menu(); return SDL_APP_CONTINUE; }
    // Ctrl+Esc whatever goes on; Esc alone unless the program or the debugger has the keyboard (below)
    if (e->type == SDL_EVENT_KEY_DOWN && e->key.key == SDLK_ESCAPE && (e->key.mod & SDL_KMOD_CTRL) && (features & F_MENU)) { open_menu(); return SDL_APP_CONTINUE; }
#endif
    switch (e->type) {
    case SDL_EVENT_QUIT: return SDL_APP_SUCCESS;
    case SDL_EVENT_GAMEPAD_ADDED:   plug(e->gdevice.which); break;
    case SDL_EVENT_GAMEPAD_REMOVED: unplug(e->gdevice.which); break;
    case SDL_EVENT_DROP_FILE:       if (features & F_OPEN) insert_file(e->drop.data); break;
    case SDL_EVENT_MOUSE_MOTION: case SDL_EVENT_MOUSE_BUTTON_DOWN: case SDL_EVENT_MOUSE_BUTTON_UP: mouse_event(e); break;
    case SDL_EVENT_WINDOW_FOCUS_LOST: let_go(); break;
    case SDL_EVENT_KEY_UP: key_event(&e->key); break;
    case SDL_EVENT_TEXT_INPUT:
        if (v32dbg_stopped()) {
#ifndef __EMSCRIPTEN__
            if (e->text.text[0] != '`') console_type(e->text.text);
#endif
        } else if (devices_keyboard_port() >= 0 && running && !paused) v32io_live_text(e->text.text);
        break;
    case SDL_EVENT_KEY_DOWN: {
        SDL_Keycode k = e->key.key;
        // With a v32kbd every key is the program's, but with Ctrl and Alt (the left ones) held those below are v32emu's.
        // While it is paused they are v32emu's anyway
        bool chord = (e->key.mod & SDL_KMOD_LCTRL) && (e->key.mod & SDL_KMOD_LALT);
        bool stopped = v32dbg_stopped(), typing = devices_keyboard_port() >= 0 && running && !paused && !stopped;
        if (stopped || chord || !typing) {
            const char *c = k == SDLK_F9 ? "b" : k == SDLK_F10 ? e->key.mod & SDL_KMOD_SHIFT ? "z" : e->key.mod & SDL_KMOD_CTRL && !chord ? "g" : "x" : NULL;
            if (c && !(e->key.repeat && *c == 'b')) { v32web_command(*c); break; }
            if (k == SDLK_R && (e->key.mod & SDL_KMOD_CTRL) && !(e->key.mod & (SDL_KMOD_SHIFT | SDL_KMOD_GUI)) && (chord || !(e->key.mod & SDL_KMOD_ALT))) {
                if (!e->key.repeat) v32web_command('r');         // with a v32kbd Ctrl+Alt+R. A browser that keeps Ctrl+R for itself loads the page again
                break;
            }
        }
#ifndef __EMSCRIPTEN__
        if ((stopped || chord || !typing) && (features & F_FULLSCREEN) && size_key(&e->key)) break;       // in a browser these are the browser's
        if (stopped && !chord && !(k >= SDLK_F1 && k <= SDLK_F12)) {
            if (k == SDLK_GRAVE) { if (!e->key.repeat) v32web_command('d'); break; }     // no command has one
            const char *text = console_key(k);
            if (text) debug_line(text);
            break;
        }
#endif
        if (chord && SDL_GetWindowRelativeMouseMode(window)) let_go();
        if (!typing || chord) {
            int us = v32io_live_code(e->key.scancode), c = 0;
            if (chord && us > ' ' && us < 127) k = (SDL_Keycode)us;        // by position: Option types other characters on a Mac
            if (panel && panel_key(k)) break;
            if (panel) c = k == SDLK_P ? 'p' : k == SDLK_N ? 'n' : k == SDLK_I ? 'i' : 0;
            if (c) { v32web_command(c); break; }
            if (e->key.repeat) break;
            c = chord && k == SDLK_K ? 'k' : chord && k == SDLK_M ? 'u' : k == SDLK_GRAVE ? 'd' : k == SDLK_F2 ? 'r' : k == SDLK_F6 ? 'e' :
                k == SDLK_F7 ? 't' : k == SDLK_F8 ? 'm' : k == SDLK_F11 ? 'f' : 0;
            if (c) { v32web_command(c); break; }
#ifndef __EMSCRIPTEN__
            if (k == SDLK_F3 && features & F_PANEL) { show_corner(corner ? 0 : last_corner); break; }     // in a browser F3 searches
            if (k == SDLK_ESCAPE) { if (!(features & F_MENU)) return SDL_APP_SUCCESS; open_menu(); break; }
#endif
        }
        if (typing) key_event(&e->key);
        break; }
    }
    return SDL_APP_CONTINUE;
}

// Run the frames that are due. A screen refreshing at close to 60 Hz gets one frame each time, not
// now and then two or none: a frame may run up to 1 ms before its time.
static bool emulate(void)
{
    if (idle) { idle = false; sound_stop(); }                  // after a pause the sound begins anew: no gap
    static Uint64 due, second;
    static int frames;
    Uint64 now = SDL_GetTicksNS();
    bool ran = false;
    if (!due || now > due + 8 * FRAME_NS) due = now;           // the start, or after a pause; less than that is made up for, or the sound would lack it
    for (int n = 0; n < 3 && now + SDL_NS_PER_MS >= due; n++) {
        due += FRAME_NS;
        input();
        Uint64 t = SDL_GetTicksNS();
        if (v32dbg_active()) {
            int how = v32dbg_run_frame();
            debug_changed();
            if (how == V32DBG_STOPPED) { due = 0; idle = true; break; }
        } else if ((on_hold = v32_run_frame() == V32_NEEDS_CART)) { due = 0; idle = true; break; }
        if (n == 0) v32_framebuffer();                         // the painting is part of the cost
        double ms = (double)(SDL_GetTicksNS() - t) / SDL_NS_PER_MS;
        host.ms += (ms - host.ms) / 16;
        panel_frame(ms);
        sound();
        frames++;
        ran = true;
    }
    if (now - second >= SDL_NS_PER_SECOND) {
        if (now - second >= 2 * SDL_NS_PER_SECOND) second = 0;     // nothing ran for a while: no measure
        host.fps = second ? frames * (double)SDL_NS_PER_SECOND / (double)(now - second) : 0;
        second = now;
        frames = 0;
    }
    return ran;
}

SDL_AppResult SDL_AppIterate(void *state)
{
    (void)state;
    static bool was_soft = true;
#ifndef __EMSCRIPTEN__
    if (put_away) {                                            // only the IDE
        idle = true;
        SDL_Delay(10);
        return !ide_stays && serve_left(ide_linger) ? SDL_APP_SUCCESS : SDL_APP_CONTINUE;
    }
    if (running && !paused && !menu_is_open()) emulate(); else idle = true;
#else
    if (running && !paused) emulate(); else idle = true;
#endif
    int width = 0, height = 0;                                 // smaller than the console's screen, whole pixels would leave lines out
    SDL_GetRenderOutputSize(renderer, &width, &height);
    bool soft = smooth || (width > 0 && (width < VIEW_W || height < VIEW_H));
    if (soft != was_soft) {
        was_soft = soft;
#if SDL_VERSION_ATLEAST(3, 4, 0)
        SDL_SetTextureScaleMode(screen, soft ? SDL_SCALEMODE_LINEAR : SDL_SCALEMODE_PIXELART);
#else
        SDL_SetTextureScaleMode(screen, soft ? SDL_SCALEMODE_LINEAR : SDL_SCALEMODE_NEAREST);
#endif
    }
    SDL_UpdateTexture(screen, NULL, v32_framebuffer(), V32_WIDTH * 4);
    SDL_SetRenderDrawColor(renderer, 0, 0, 0, 255);
    SDL_RenderClear(renderer);
    SDL_FRect game = { 0, 0, V32_WIDTH, V32_HEIGHT };
    SDL_RenderTexture(renderer, screen, NULL, &game);
    if (panel) panel_draw(renderer, paused || v32dbg_stopped(), host);
    if (corner && running) panel_corner(renderer, host, corner, trace_recording() ? 12 : 0, SDL_GetTicks() < notice_until ? 14 : 0);      // clear of REC and of the notice
#ifndef __EMSCRIPTEN__
    if (v32dbg_active()) console_draw(renderer, VIEW_W);
#endif
    if (trace_recording()) {
        SDL_SetRenderDrawColor(renderer, 255, 64, 64, 255);
        text_draw(renderer, V32_WIDTH - 28, 4, "REC");
    }
    if (SDL_GetTicks() < notice_until) {
        SDL_FRect bar = { 0, V32_HEIGHT - 14, V32_WIDTH, 14 };
        SDL_SetRenderDrawColor(renderer, 0, 0, 0, 255);
        SDL_RenderFillRect(renderer, &bar);
        SDL_SetRenderDrawColor(renderer, 255, 208, 96, 255);
        text_draw(renderer, 4, V32_HEIGHT - 11, notice);
    }
#ifndef __EMSCRIPTEN__
    menu_draw(renderer, VIEW_W, VIEW_H);
#endif
    SDL_RenderPresent(renderer);
    return SDL_APP_CONTINUE;
}

void SDL_AppQuit(void *state, SDL_AppResult result) { (void)state; (void)result; trace_quit(); v32_power_off(); }
