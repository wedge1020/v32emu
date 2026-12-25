#ifndef V32EMU_SERVE_H
#define V32EMU_SERVE_H
#include <SDL3/SDL.h>
#include <stdbool.h>
// The IDE on this computer (v32emu --ide): a web server for this computer only, which hands out the pages of `make web ide` and lets them
// work on project folders. Its threads answer the browser; what needs the program itself (its window, the folder dialog) comes to the main thread as an event.
// docs/IDE.md, "On your own computer", says what it lets a page do.
typedef struct {
    const char *files;                              // the folder with ide.js and embed.js; NULL: where they usually are
    int port;                                       // 0: SERVE_PORT, or one of the ten after it that is free
    bool window;                                    // there can be a window to run a cartridge in
} serve_options;
#define SERVE_PORT 23232
bool serve_start(const serve_options *o);           // false: SDL_GetError() says why
bool serve_project(const char *folder);             // one more; the last one is what the page opens with
const char *serve_address(bool once);               // for the browser. once: it works one time, so that nobody who sees it in a list of processes has any use for it
int  serve_pages(void);                             // that are open now
bool serve_left(Uint64 ms);                         // there were pages, and for this long there have been none

enum { SERVE_RUN, SERVE_CHOOSE };                   // the event's user.code
Uint32 serve_event(void);                           // the event's type
typedef struct { int kind; char path[1400], error[300]; bool done; } serve_job;      // the event's user.data1. RUN: a cartridge; CHOOSE: gets the folder, "" = none
void serve_done(serve_job *job);                    // the main thread has finished with it
#endif
