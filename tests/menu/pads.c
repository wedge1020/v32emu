// Controllers that are not there, for menu.py: `make pads` links this into build/native/v32emu-pads, and $PADS names a file of lines, read again whenever it grows:
//   + NAME PRODUCT      a controller is connected        - N      number N (from 0) is taken away
//   N BUTTON 0|1        a button of SDL's numbering is let go or pressed
#include <SDL3/SDL.h>
#include <stdio.h>
#include <stdlib.h>

static int SDLCALL run(void *unused)
{
    SDL_JoystickID id[16];
    SDL_Joystick *j[16];
    int n = 0;
    long at = 0;
    (void)unused;
    while (!SDL_WasInit(SDL_INIT_GAMEPAD)) SDL_Delay(20);
    for (;; SDL_Delay(20)) {
        FILE *f = fopen(getenv("PADS"), "r");
        char line[100], name[64];
        int a, b, c;
        if (!f) continue;
        fseek(f, at, SEEK_SET);
        while (fgets(line, sizeof line, f)) {
            if (sscanf(line, "+ %63s %d", name, &a) == 2 && n < 16) {
                SDL_VirtualJoystickDesc d;
                SDL_INIT_INTERFACE(&d);
                d.type = SDL_JOYSTICK_TYPE_GAMEPAD;
                d.vendor_id = 0x1234; d.product_id = (Uint16)a;
                d.naxes = SDL_GAMEPAD_AXIS_COUNT; d.nbuttons = SDL_GAMEPAD_BUTTON_COUNT;
                d.name = name;
                id[n] = SDL_AttachVirtualJoystick(&d);
                j[n] = SDL_OpenJoystick(id[n]);
                n++;
            } else if (sscanf(line, "- %d", &a) == 1) { SDL_CloseJoystick(j[a]); SDL_DetachVirtualJoystick(id[a]); }
            else if (sscanf(line, "%d %d %d", &a, &b, &c) == 3) SDL_SetJoystickVirtualButton(j[a], b, c);
        }
        at = ftell(f);
        fclose(f);
    }
    return 0;
}
__attribute__((constructor)) static void begin(void)
{
    if (getenv("PADS")) SDL_DetachThread(SDL_CreateThread(run, "pads", NULL));
}
