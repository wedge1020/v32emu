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
#include "version.h"
#include "panel.h"
#include "trace.h"
#include "v32io.h"
#include "devhost.h"
#include "devices.h"
#include "console.h"
#include "v32debug.h"
#include "lang.h"

#define FRAME_NS (SDL_NS_PER_SECOND / 60)

static SDL_Window      *window;
static SDL_Renderer    *renderer;
static SDL_Texture     *screen;
static SDL_AudioStream *audio;
static bool  running, paused, panel, smooth;
static bool  muted;
static char *bios_path, *cart_path, *card_path;
static char  cart_name[1024];                      // of the cartridge that is in, "" = none
static char  notice[256];
static Uint64 notice_until;
static host_load host;

// What the user may do; a page or --features=LIST can leave things out. The names are the page's too.
static const char *const feature_name[] = { "open", "restart", "panel", "random", "trace", "fullscreen", "devices", "debugger" };
enum { F_OPEN = 1, F_RESTART = 2, F_PANEL = 4, F_RANDOM = 8, F_TRACE = 16, F_FULLSCREEN = 32, F_DEVICES = 64, F_DEBUGGER = 128 };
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

static const SDL_Scancode key[V32_BUTTONS] = {
    SDL_SCANCODE_LEFT, SDL_SCANCODE_RIGHT, SDL_SCANCODE_UP, SDL_SCANCODE_DOWN, SDL_SCANCODE_RETURN,
    SDL_SCANCODE_X, SDL_SCANCODE_Z, SDL_SCANCODE_S, SDL_SCANCODE_A, SDL_SCANCODE_Q, SDL_SCANCODE_W };
// by position, as on a SNES pad: A right, B bottom, X top, Y left
static const SDL_GamepadButton button[V32_BUTTONS] = {
    SDL_GAMEPAD_BUTTON_DPAD_LEFT, SDL_GAMEPAD_BUTTON_DPAD_RIGHT, SDL_GAMEPAD_BUTTON_DPAD_UP, SDL_GAMEPAD_BUTTON_DPAD_DOWN,
    SDL_GAMEPAD_BUTTON_START, SDL_GAMEPAD_BUTTON_EAST, SDL_GAMEPAD_BUTTON_SOUTH, SDL_GAMEPAD_BUTTON_NORTH, SDL_GAMEPAD_BUTTON_WEST,
    SDL_GAMEPAD_BUTTON_LEFT_SHOULDER, SDL_GAMEPAD_BUTTON_RIGHT_SHOULDER };

#define PADS 4
static SDL_Gamepad *pad[PADS];
static bool held[PADS][V32_BUTTONS];
static bool touched[V32_BUTTONS];                  // the page's on-screen buttons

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
    for (int p = 0; p < PADS; p++) {
        if (devices_on(p)) continue;
        for (int b = 0; b < V32_BUTTONS; b++) {
            bool now = (p == 0 && (down[key[b]] || touched[b])) || pressed(pad[p], b);
            if (now != held[p][b]) { held[p][b] = now; v32_button(p, b, now); }
        }
    }
}

static void connect_pads(void)
{
    SDL_memset(held, 0, sizeof held);
    for (int p = 0; p < PADS; p++) if (!devices_on(p)) v32_connect(p, p == 0 || pad[p]);      // gamepad 1 is the keyboard too
}

static void plug(SDL_JoystickID id)
{
    int p = 0;
    for (int i = 0; i < PADS; i++) if (pad[i] && SDL_GetGamepadID(pad[i]) == id) return;
    while (p < PADS && (pad[p] || devices_on(p))) p++;
    if (p == PADS || !(pad[p] = SDL_OpenGamepad(id))) return;
    v32_connect(p, 1);
    char t[128];
    SDL_snprintf(t, sizeof t, T("Gamepad %d: %s"), p + 1, SDL_GetGamepadName(pad[p]));
    say(t);
}

static void unplug(SDL_JoystickID id)
{
    for (int p = 0; p < PADS; p++)
        if (pad[p] && SDL_GetGamepadID(pad[p]) == id) {
            SDL_CloseGamepad(pad[p]);
            pad[p] = NULL;
            input();                               // let go of what it was holding
            if (p) v32_connect(p, 0);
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
    SDL_JoystickID *ids;
    let_go();
    input();                                       // the buttons held
    devices_keyboard(keyboard);
    devices_mouse(mouse);
    // the controllers move over
    for (int p = 0; p < PADS; p++) if (pad[p]) { SDL_CloseGamepad(pad[p]); pad[p] = NULL; }
    if (running) connect_pads();
    if ((ids = SDL_GetGamepads(NULL))) for (int i = 0; ids[i]; i++) plug(ids[i]);
    SDL_free(ids);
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

// The screen and the sound card do not run at exactly the same rate: a queue that runs dry gets
// two frames of silence ahead, and one that has grown long drops a frame.
static void sound(void)
{
    static const int16_t silence[V32_SAMPLES * 2 * 2];
    const int frame = V32_SAMPLES * 4;
    if (!audio || muted) return;
    int queued = SDL_GetAudioStreamQueued(audio);
    if (queued > 6 * frame) return;
    if (queued == 0) SDL_PutAudioStreamData(audio, silence, sizeof silence);
    SDL_PutAudioStreamData(audio, v32_sound(), frame);
}

// ---- files ----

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
#ifdef __EMSCRIPTEN__
    const char *dir = "/cards/";                   // kept in the browser's IndexedDB by the page
#else
    static char *dir;
    if (!dir && !(dir = SDL_GetPrefPath("v32tools", "v32emu"))) return NULL;
#endif
    SDL_strlcpy(name, name_of(cart), sizeof name);
    char *dot = SDL_strrchr(name, '.');
    if (dot) *dot = 0;
    SDL_asprintf(&path, "%s%s.memc", dir, name);
    if (make_card(path)) return path;
    SDL_free(path);
    return NULL;
}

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
    if (audio) SDL_ClearAudioStream(audio);
    return ok;
}

static void name_cart(const char *name)              // before it is switched on: its card, and the window's title
{
    SDL_strlcpy(cart_name, name, sizeof cart_name);
    char *own = card_path ? NULL : own_card(name);
    v32_set_card(!card_path ? own : make_card(card_path) ? card_path : NULL);
    SDL_free(own);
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
    } else {
        if (v32_load_cart(name, data, size)) { say(v32_error()); return false; }
        if (expected) {                                // the BIOS is at work already
            expected = on_hold = false;
            if (running && !v32_cart_arrived()) return true;
            if (running) say(v32_error());
            v32_expect_cart(0);
        }
        name_cart(name);
    }
    return restart();
}

static bool insert_file(const char *path)
{
    size_t size;
    void *data = SDL_LoadFile(path, &size);
    if (!data) { say(SDL_GetError()); return false; }
    bool ok = insert(path, data, size);
    SDL_free(data);
    return ok;
}

// ---- what the web page calls ----

EMSCRIPTEN_KEEPALIVE void v32web_language(const char *name) { lang_use(name); }
EMSCRIPTEN_KEEPALIVE int  v32web_insert(const char *name, const void *data, int size) { return insert(name, data, (size_t)size); }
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
EMSCRIPTEN_KEEPALIVE int  v32web_held(void) { return on_hold; }
EMSCRIPTEN_KEEPALIVE void v32web_button(int b, int down) { if (b >= 0 && b < V32_BUTTONS) touched[b] = down; }
EMSCRIPTEN_KEEPALIVE const char *v32web_error(void) { return notice; }
EMSCRIPTEN_KEEPALIVE void v32web_mute(int on) { muted = on; if (audio) SDL_ClearAudioStream(audio); }
EMSCRIPTEN_KEEPALIVE double v32web_ms(void) { return host.ms; }
EMSCRIPTEN_KEEPALIVE double v32web_fps(void) { return host.fps; }
EMSCRIPTEN_KEEPALIVE int  v32web_recording(void) { return trace_recording(); }
EMSCRIPTEN_KEEPALIVE void v32web_host_math(int yes) { v32_set_host_math(yes); }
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
    case 'f': SDL_SetWindowFullscreen(window, !(SDL_GetWindowFlags(window) & SDL_WINDOW_FULLSCREEN)); break;
    }
}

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
        return;
    }
#endif
    lang_use(name);
}

SDL_AppResult SDL_AppInit(void **state, int argc, char **argv)
{
    (void)state;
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
        else if (!SDL_strcmp(argv[i], "--host-math")) v32_set_host_math(1);
        else if (!SDL_strncmp(argv[i], "--mouse-counts=", 15)) mouse_counts = SDL_clamp(SDL_atoi(argv[i] + 15), 1, 16);
        else if (argv[i][0] != '-') cart_path = argv[i];
        else if (SDL_strncmp(argv[i], "--lang=", 7)) {     // --lang has been read
            SDL_Log("v32emu " VERSION "\n%s%s%s%s%s%s%s%s%s%s",
                    T("usage: v32emu [-B BIOS.v32] [-M CARD.memc] [options] [CART.v32]\n"),
                    T("The BIOS is also looked for in $V32BIOS and as StandardBios.v32 beside the program.\n"),
                    T("  --panel               start with the debug panel open\n"),
                    T("  --features=LIST       only these of open,restart,panel,random,trace,fullscreen,devices,debugger; or -panel,-trace: all but these\n"),
                    T("  --fixed-rng[=N]       the same random numbers (seed N, default 1) and clock in every run (F6)\n"),
                    T("  --host-math           float instructions as this computer does them, not the same everywhere\n"),
                    devices_help(),
                    T("  --mouse-counts=N      how far the mouse moves for one step, 1-16 (default 2)\n"),
                    T("  --lang=en|es|fr       the language of v32emu's own texts (default: $V32EMU_LANG, else the computer's)\n"),
                    trace_help());
            return SDL_APP_FAILURE;
        }
    }
    devices_start();
    SDL_SetAppMetadata("v32emu", VERSION, "org.v32tools.v32emu");
#ifdef __EMSCRIPTEN__
    SDL_SetHint(SDL_HINT_EMSCRIPTEN_KEYBOARD_ELEMENT, "#canvas");      // leave the page's own controls their keys
#endif
    if (!SDL_Init(SDL_INIT_VIDEO)) { SDL_Log(T("video: %s"), SDL_GetError()); return SDL_APP_FAILURE; }
    if (!SDL_InitSubSystem(SDL_INIT_GAMEPAD)) SDL_Log(T("no controllers: %s"), SDL_GetError());
    if (!SDL_CreateWindowAndRenderer("v32emu", (V32_WIDTH + (panel ? PANEL_W : 0)) * 2, V32_HEIGHT * 2, SDL_WINDOW_RESIZABLE, &window, &renderer)) {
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
    char *pref = SDL_GetPrefPath("v32tools", "v32emu"), *dir = NULL;
    SDL_asprintf(&dir, "%sTraces/", pref ? pref : "");
    trace_folder(dir);
    SDL_free(dir);
    SDL_free(pref);
    char *found = NULL;
    if (!bios_path && !(bios_path = (char *)SDL_getenv("V32BIOS"))) {
        const char *base = SDL_GetBasePath();
        SDL_asprintf(&found, "%sStandardBios.v32", base ? base : "");
        bios_path = found;
    }
    size_t size;
    void *data = SDL_LoadFile(bios_path, &size);
    if (data) v32_load_bios(bios_path, data, size);
    else say(T("No BIOS: use -B, or drop StandardBios.v32 on the window"));
    SDL_free(data);
    SDL_free(found);
    if (cart_path) insert_file(cart_path);
    else if (data) restart();
#endif
    if (devices_keyboard_port() >= 0) SDL_StartTextInput(window);
    return SDL_APP_CONTINUE;
}

SDL_AppResult SDL_AppEvent(void *state, SDL_Event *e)
{
    (void)state;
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
        }
#ifndef __EMSCRIPTEN__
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
            if (k == SDLK_ESCAPE) return SDL_APP_SUCCESS;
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
    static Uint64 due, second;
    static int frames;
    Uint64 now = SDL_GetTicksNS();
    bool ran = false;
    if (!due || now > due + 4 * FRAME_NS) due = now;           // the start, or after a pause
    for (int n = 0; n < 3 && now + SDL_NS_PER_MS >= due; n++) {
        due += FRAME_NS;
        input();
        Uint64 t = SDL_GetTicksNS();
        if (v32dbg_active()) {
            int how = v32dbg_run_frame();
            debug_changed();
            if (how == V32DBG_STOPPED) { due = 0; break; }
        } else if ((on_hold = v32_run_frame() == V32_NEEDS_CART)) { due = 0; break; }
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
    if (running && !paused) emulate();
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
#ifndef __EMSCRIPTEN__
    if (v32dbg_active()) console_draw(renderer, VIEW_W);
#endif
    if (trace_recording()) {
        SDL_SetRenderDrawColor(renderer, 255, 64, 64, 255);
        SDL_RenderDebugText(renderer, V32_WIDTH - 28, 4, "REC");
    }
    if (SDL_GetTicks() < notice_until) {
        SDL_FRect bar = { 0, V32_HEIGHT - 14, V32_WIDTH, 14 };
        SDL_SetRenderDrawColor(renderer, 0, 0, 0, 255);
        SDL_RenderFillRect(renderer, &bar);
        SDL_SetRenderDrawColor(renderer, 255, 208, 96, 255);
        SDL_RenderDebugText(renderer, 4, V32_HEIGHT - 11, notice);
    }
    SDL_RenderPresent(renderer);
    return SDL_APP_CONTINUE;
}

void SDL_AppQuit(void *state, SDL_AppResult result) { (void)state; (void)result; trace_quit(); v32_power_off(); }
