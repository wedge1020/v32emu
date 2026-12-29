#ifndef V32EMU_PANEL_H
#define V32EMU_PANEL_H
#include <SDL3/SDL.h>
#include <stdbool.h>
#define PANEL_W 336                     // game pixels, to the right of the 640 x 360 screen
typedef struct { double ms, fps, sound; } host_load;    // time spent emulating and painting a frame; frames per second; how many ms of sound wait to be heard
void panel_frame(double ms);            // a frame has been emulated, in this many milliseconds
bool panel_gap(void);                   // the sound was interrupted; false: before the cartridge began, not counted
#define TURBO_CYCLES (2 * V32_MAXCYC)   // instructions a frame may have with turbo
void panel_restart(void);               // the averages and peaks start again, at the program's first WAIT
void panel_draw(SDL_Renderer *ren, bool paused, host_load load);
void panel_corner(SDL_Renderer *ren, host_load load, int corner, int top, int bottom);   // CPU and GPU in short, over the picture: 1 top left, 2 top right,
                                        // 3 bottom left, 4 bottom right, this far from the edge
bool panel_key(SDL_Keycode key);        // true: the key was for the panel
// For the Devices page, from the program (main.c): what is on a gamepad port, -1 nothing, 0 a gamepad, 1 v32kbd, 2 v32mouse;
// held: a gamepad's buttons down (bit b: V32 button b); who: what plays it (a controller's name, the keyboard), or NULL
int  panel_pad(int port, unsigned *held, const char **who);
#endif
