// The debugger's console: v32sim's debugger (v32sim/inc/v32debug.h) below the picture. In a browser the page shows it.
#ifndef V32EMU_CONSOLE_H
#define V32EMU_CONSOLE_H
#include <SDL3/SDL.h>
#include <stdbool.h>
#define CONSOLE_H 184                   // game pixels: 18 lines
void console_text(const char *text, size_t n);     // what the debugger said
void console_draw(SDL_Renderer *ren, float width);
void console_type(const char *utf8);
const char *console_key(SDL_Keycode key);          // a finished line, or NULL
#endif
