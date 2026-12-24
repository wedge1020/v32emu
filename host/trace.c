#include "trace.h"
#include <SDL3/SDL.h>
#include "defines.h"
#include "lang.h"

static bool wanted;                                 // recording is switched on
static char *fixed;                                 // --v32trace=PREFIX
static char folder[1024], prefix[1400], stem[256], told[1600];

const char *trace_help(void)
{
    return T("  --v32trace[=PREFIX]   record from the start (F7 switches it on and off, F8 sets a marker)\n"
             "  --v32trace-meta=FILE  --v32trace-labels=FILE  --v32trace-norestart  --v32trace-continue\n");
}

int trace_option(int argc, char **argv, int i)
{
    const char *a = argv[i];
    (void)argc;
    if (!SDL_strcmp(a, "--v32trace")) wanted = true;
    else if (!SDL_strncmp(a, "--v32trace=", 11)) { wanted = true; fixed = argv[i] + 11; }
    else if (!SDL_strncmp(a, "--v32trace-meta=", 16)) v32trace_meta_file = (int8_t *)argv[i] + 16;
    else if (!SDL_strncmp(a, "--v32trace-labels=", 18)) v32trace_label_file = (int8_t *)argv[i] + 18;
    else if (!SDL_strcmp(a, "--v32trace-norestart")) v32trace_norestart = TRUE;
    else if (!SDL_strcmp(a, "--v32trace-continue")) v32trace_continue = TRUE;
    else return 0;
    return 1;
}

void trace_folder(const char *dir) { SDL_strlcpy(folder, dir, sizeof folder); }

// a new session's files: CART_YYYYMMDD-HHMMSS.{trace,traps,blocks}.txt
static void name_session(const char *cart)
{
    const char *base = cart;
    for (const char *p = cart; *p; p++) if (*p == '/' || *p == '\\') base = p + 1;
    SDL_strlcpy(stem, base, sizeof stem);
    char *dot = SDL_strrchr(stem, '.');
    if (dot) *dot = 0;
    if (fixed) SDL_strlcpy(prefix, fixed, sizeof prefix);
    else {
        SDL_Time now;
        SDL_DateTime t = { 0 };
        SDL_GetCurrentTime(&now);
        SDL_TimeToDateTime(now, &t, true);
        SDL_CreateDirectory(folder);
        SDL_snprintf(prefix, sizeof prefix, "%s%s_%04d%02d%02d-%02d%02d%02d", folder, stem, t.year, t.month, t.day, t.hour, t.minute, t.second);
    }
    v32trace_out = (int8_t *)prefix;
}

// write the files, and for recordings with names of our own a copy as CART_latest, which the translators'
// `--replay latest` reads
static void finish(void)
{
    if (!v32trace_on) return;
    v32trace_write();
    v32trace_on = FALSE;
    v32trace_out = NULL;
    static const char *kind[] = { "trace", "traps", "blocks" };
    for (int i = 0; !fixed && i < 3; i++) {
        char from[1500], to[1500];
        SDL_snprintf(from, sizeof from, "%s.%s.txt", prefix, kind[i]);
        SDL_snprintf(to, sizeof to, "%s%s_latest.%s.txt", folder, stem, kind[i]);
        SDL_CopyFile(from, to);
    }
}

void trace_before_power_on(const char *cart)
{
    finish();
    v32trace_out = NULL;
    if (wanted && cart && cart[0]) name_session(cart);
}

const char *trace_after_power_on(void)
{
    if (!v32trace_out) return NULL;
    if (v32trace_on) { SDL_snprintf(told, sizeof told, T("Recording to %s.trace.txt"), prefix); return told; }
    v32trace_out = NULL;
    SDL_snprintf(told, sizeof told, T("Not recording: no usable %s.v32trace.meta and .labels.txt"), stem);
    return told;
}

const char *trace_toggle(const char *cart)
{
    if (v32trace_on) {
        wanted = false;
        finish();
        SDL_snprintf(told, sizeof told, T("Recorded: %s.trace.txt"), prefix);
        return told;
    }
    if (!cart || !cart[0]) return T("No cartridge to record");
    name_session(cart);
    v32trace_power_on();                            // from here on, without restarting the cartridge
    wanted = v32trace_on;
    return trace_after_power_on();
}

const char *trace_marker(void)
{
    if (!v32trace_on) return T("F7 starts a recording");
    v32trace_mark("");
    return T("Marker set");
}

void trace_quit(void) { finish(); }
bool trace_recording(void) { return v32trace_on; }
