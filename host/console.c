#include "console.h"
#include "v32core.h"
#include "v32debug.h"
#include "lang.h"

#define ROW 10
#define LINES 1000
#define WIDE 160
static char line[LINES][WIDE + 1];                 // a ring; the last one is being written
static int  last, column, up;                      // up: how many lines the user has scrolled back
static char input[512];
static char past[64][512];                         // what was typed before
static int  npast, looking = -1;

static void newline(void) { last = (last + 1) % LINES; line[last][column = 0] = 0; }

void console_text(const char *t, size_t n)
{
    for (size_t i = 0; i < n; i++) {
        if (t[i] == '\n') newline();
        else if (t[i] == '\t') do { if (column < WIDE) line[last][column++] = ' '; } while (column % 8 && column < WIDE);
        else if ((unsigned char)t[i] >= ' ') {
            if (column == WIDE) newline();
            line[last][column++] = t[i];
        }
        line[last][column] = 0;
    }
    if (n) up = 0;
}

void console_type(const char *s) { SDL_strlcat(input, s, sizeof input); up = 0; }

const char *console_key(SDL_Keycode k)
{
    static char done[512];
    size_t n = SDL_strlen(input);
    int page = CONSOLE_H / ROW - 3;
    switch (k) {
    case SDLK_BACKSPACE: while (n && (input[--n] & 0xC0) == 0x80) ; input[n] = 0; break;
    case SDLK_PAGEUP:   up = SDL_min(up + page, LINES - page); break;
    case SDLK_PAGEDOWN: up = SDL_max(up - page, 0); break;
    case SDLK_UP: case SDLK_DOWN:
        looking += k == SDLK_UP ? 1 : -1;
        looking = SDL_clamp(looking, -1, npast - 1);
        SDL_strlcpy(input, looking < 0 ? "" : past[looking], sizeof input);
        break;
    case SDLK_ESCAPE: input[0] = 0; looking = -1; break;
    case SDLK_RETURN: case SDLK_KP_ENTER:
        SDL_strlcpy(done, input, sizeof done);
        if (n && (!npast || SDL_strcmp(past[0], input))) {
            SDL_memmove(past[1], past[0], sizeof past - sizeof past[0]);
            SDL_strlcpy(past[0], input, sizeof past[0]);
            if (npast < (int)SDL_arraysize(past)) npast++;
        }
        input[0] = 0; looking = -1;
        return done;
    }
    return NULL;
}

void console_draw(SDL_Renderer *ren, float width)
{
    int rows = CONSOLE_H / ROW - 1, columns = SDL_min((int)width / 8 - 1, WIDE);
    SDL_FRect box = { 0, V32_HEIGHT, width, CONSOLE_H };
    SDL_SetRenderDrawColor(ren, 6, 9, 12, 255);
    SDL_RenderFillRect(ren, &box);
    SDL_SetRenderDrawColor(ren, 0xD0, 0xD8, 0xE0, 255);
    // from the bottom up; long lines take several rows
    int row = rows - 1, at = last;
    if (!line[at][0]) at = (at + LINES - 1) % LINES;
    at = (at + LINES - up) % LINES;
    for (int seen = 0; row >= 0 && seen < LINES; seen++, at = (at + LINES - 1) % LINES) {
        int length = (int)SDL_strlen(line[at]), parts = SDL_max(1, (length + columns - 1) / columns);
        for (int p = parts - 1; p >= 0 && row >= 0; p--, row--) {
            char t[WIDE + 1];
            SDL_strlcpy(t, line[at] + p * columns, (size_t)columns + 1);
            SDL_RenderDebugText(ren, 4, (float)(V32_HEIGHT + 3 + row * ROW), t);
        }
    }
    char t[600];
    float y = (float)(V32_HEIGHT + 3 + rows * ROW);
    if (v32dbg_stopped()) {
        const char *tail = input;                  // the end of a long line
        while ((int)SDL_utf8strlen(tail) > columns - 12) do tail++; while ((*tail & 0xC0) == 0x80);
        SDL_snprintf(t, sizeof t, "v32sim> %s%s", tail, SDL_GetTicks() / 500 % 2 ? "_" : "");
        SDL_SetRenderDrawColor(ren, 255, 208, 96, 255);
    } else {
        SDL_strlcpy(t, T("running: F9 stops"), sizeof t);
        SDL_SetRenderDrawColor(ren, 0x7A, 0x87, 0x94, 255);
    }
    SDL_RenderDebugText(ren, 4, y, t);
}
