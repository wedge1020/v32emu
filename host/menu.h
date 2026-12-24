#ifndef V32EMU_MENU_H
#define V32EMU_MENU_H
#include <SDL3/SDL.h>
#include <stdbool.h>
// A menu over the picture, for keys, mouse and controllers. A page says what is on it each time it is drawn, so it always shows how things are.
typedef struct {
    const char *title;                                 // in English: T() is applied when it is shown
    void (*build)(void);                               // calls menu_add() for each line
    void (*act)(int id, int turn);                     // Enter: turn 0; left and right on a MENU_TURN line: -1, 1
} menu_page;
enum { MENU_MORE = 1, MENU_TURN = 2, MENU_OFF = 4, MENU_TEXT = 8 };     // leads to a page; left and right change it; cannot be chosen now; only to read
void menu_add(int id, int flags, const char *label, const char *value);

void menu_open(const menu_page *p);                    // the first page, or one more on top
void menu_back(void);                                  // the page below; from the first one, out
void menu_close(void);
bool menu_is_open(void);
void menu_event(const SDL_Event *e, SDL_Renderer *ren);
void menu_draw(SDL_Renderer *ren, float width, float height);

void menu_browse(const char *folder, const char *ending, void (*chosen)(const char *path));      // files whose names end so
void menu_capture(const char *question, bool controller, void (*got)(int code));                 // the next key (a scancode) or controller button. Esc: none
#endif
