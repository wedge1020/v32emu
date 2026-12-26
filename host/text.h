// Text in SDL's 8 x 8 font, in the renderer's color, with the accented letters of Latin-1 in every version of SDL3
#ifndef V32EMU_TEXT_H
#define V32EMU_TEXT_H
#include <SDL3/SDL.h>
void text_draw(SDL_Renderer *ren, float x, float y, const char *utf8);
#endif
