#ifndef V32EMU_PANEL_H
#define V32EMU_PANEL_H
#include <SDL3/SDL.h>
#include <stdbool.h>
#define PANEL_W 336                     // game pixels, to the right of the 640 x 360 screen
typedef struct { double ms, fps; } host_load;    // time spent emulating and painting a frame; frames per second
void panel_frame(double ms);            // a frame has been emulated, in this many milliseconds
void panel_restart(void);               // the averages and peaks start again
void panel_draw(SDL_Renderer *ren, bool paused, host_load load);
bool panel_key(SDL_Keycode key);        // true: the key was for the panel
#endif
