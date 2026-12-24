#ifndef V32EMU_FILES_H
#define V32EMU_FILES_H
#include <SDL3/SDL.h>
#include <stdbool.h>
#ifndef VIRCON32_ROOT                                // where the Vircon32 tools are installed: PREFIX/Vircon32
#define VIRCON32_ROOT "/usr/local/Vircon32"
#endif
#ifndef V32EMU_DATA                                  // and v32emu's own data: its VROOT/v32emu
#define V32EMU_DATA VIRCON32_ROOT "/v32tools/v32emu"
#endif
// Where things are. The user's: ~/.local/v32emu/ (on Windows %APPDATA%\v32tools\v32emu\), or $V32EMU_HOME; made when needed.
// The program's: what `make install` and `make sysinstall` put beside it.
const char *files_home(const char *folder);         // "cards/": the whole path, with / at its end
char *files_bios(void);                             // the one of the settings, else the first that is found; to be freed; NULL: nowhere
bool  files_bios_at(int i, const char **path);      // the places looked at, 0, 1..., then all else in ~/.local/v32emu/bios/; NULL: nothing there. false: no more
const char *files_name(const char *path);           // without its folders

// GAME.memc in cards/, made if it is not there; NULL with a message if there can be none. To be freed.
// `title`: the cartridge's. A card belongs to the first title that used it: another game with the same file name gets one of its own
char *files_card(const char *cart, const char *title, const char **message);
char *files_new_card(const char *cart);             // one more, NAME-2.memc
bool  files_usable_card(const char *path, const char **message);     // makes it if it is not there

// ~/.local/v32emu/settings: lines NAME=VALUE, written with each change. What it does not say, V32EMU_DATA/settings may, for everyone on this computer
void settings_begin(void);
const char *setting(const char *name, const char *otherwise);
int  setting_int(const char *name, int otherwise);
void set_setting(const char *name, const char *value);               // NULL takes it out
void set_setting_int(const char *name, int value);

#define RECENT 9
const char *recent(int n);                          // the cartridges played last, 0 the latest; NULL: no more
void recent_add(const char *path);
void recent_forget(void);
#endif
