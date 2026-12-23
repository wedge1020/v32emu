// The devices of the v32io project on the console: v32kbd and v32mouse on gamepad ports, and v32dev storage and serial
// channels in the memory card. The devices themselves are v32sim's (devices/); this keeps which of them are in use.
#ifndef V32EMU_DEVICES_H
#define V32EMU_DEVICES_H
#include <stdbool.h>
#define KEYBOARD_PORT 2                         // where they go unless told otherwise: gamepads 3 and 4
#define MOUSE_PORT 3
int  devices_option(const char *arg);           // --v32kbd[=PORT] --v32mouse[=PORT] --v32dev-host=N=SPEC: 1 taken, -1 wrong
void devices_start(void);                       // after the options, before the first v32_power_on(): $V32DEV_...
const char *devices_power_on(bool ok);          // after v32_power_on(), and whether it worked; what is wrong, or NULL
void devices_keyboard(int port);                // 0-3, or -1 for none
void devices_mouse(int port);
int  devices_keyboard_port(void);
int  devices_mouse_port(void);
bool devices_on(int port);                      // is there one on this gamepad port?
const char *devices_channel(int channel, const char *spec);   // "" or NULL: none; what is wrong, or NULL
extern const char devices_help[];
#endif
