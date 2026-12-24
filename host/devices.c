#include "defines.h"
#include "memc.h"
#include "devhost.h"
#include "devices.h"
#include "lang.h"

const char *devices_help(void)
{
    return T("  --v32kbd[=PORT]       a v32io keyboard on gamepad port PORT (0-3, default 2: gamepad 3): Ctrl+Alt+K\n"
    "  --v32mouse[=PORT]     a v32io mouse on port PORT (default 3: gamepad 4): Ctrl+Alt+M\n"
    "  --v32dev-host=N=SPEC  channel N (0-3) of v32dev in the memory card: storage:FILE[,bytes][,ro][,sector=N][,create=N],\n"
    "                        serial:stdio, serial:echo, serial:tcp=PORT. Also $V32DEV_SERVER and $V32DEV_CH0 to _CH3\n");
}

static int  kbd_port = -1, mouse_port = -1;
static bool powered;

static int port_of(const char *arg, int otherwise)
{
    return !*arg ? otherwise : arg[0] == '=' && arg[1] >= '0' && arg[1] <= '3' && !arg[2] ? arg[1] - '0' : -1;
}

int devices_option(const char *a)
{
    if (!strncmp(a, "--v32kbd", 8)) return (kbd_port = port_of(a + 8, V32KBD_PORT)) < 0 ? -1 : 1;
    if (!strncmp(a, "--v32mouse", 10)) return (mouse_port = port_of(a + 10, V32MOUSE_PORT)) < 0 ? -1 : 1;
    if (!strncmp(a, "--v32dev-host=", 14)) { devhost_server_set(TRUE); return devhost_add(a + 14) ? -1 : 1; }
    return 0;
}

int  devices_keyboard_port(void) { return kbd_port; }
int  devices_mouse_port(void) { return mouse_port; }
bool devices_on(int port) { return port >= 0 && (port == kbd_port || port == mouse_port); }

void devices_keyboard(int port)
{
    if (powered) v32io_kbd_detach();
    if (port >= 0 && port == mouse_port) devices_mouse(-1);
    kbd_port = port;
    v32io_live_reset();
    if (powered && port >= 0) v32io_kbd_attach(port);
}

void devices_mouse(int port)
{
    if (powered) v32mouse_detach();
    if (port >= 0 && port == kbd_port) devices_keyboard(-1);
    mouse_port = port;
    if (powered && port >= 0) v32mouse_attach(port);
}

static const char *served(void)
{
    if (memc_mailbox()) return devhost_ok() ? NULL : devhost_error();
    return memc_attached() ? T("v32dev: the last 64 KiB of this memory card hold data, so it cannot carry the devices")
                           : T("v32dev needs a memory card");
}

void devices_start(void)
{
    devhost_env();
    devhost_stdin(TRUE);
}

const char *devices_power_on(bool ok)
{
    if (kbd_port >= 0 && kbd_port == mouse_port) mouse_port = -1;
    v32io_kbd_detach_quietly();
    v32mouse_detach_quietly();
    powered = ok;                                       // the ports are new
    if (!ok) return NULL;
    devices_keyboard(kbd_port);
    devices_mouse(mouse_port);
    return devhost_configured() ? served() : NULL;
}

const char *devices_channel(int n, const char *spec)
{
    char arg[1100], was[256];
    if (n < 0 || n >= DEV_CHANNELS) return T("v32dev has channels 0 to 3");
    devhost_describe(n, was, sizeof was);
    if (was[0]) devhost_detach(n);
    if (!spec || !*spec) return NULL;
    devhost_server_set(TRUE);
    snprintf(arg, sizeof arg, "%d=%s", n, spec);
    if (powered && memc_mailbox()) return devhost_attach(n, spec) ? devhost_error() : NULL;
    if (devhost_add(arg)) return devhost_error();
    if (!powered || !memc_attached()) return NULL;      // it starts with the console, or with the cartridge and its card
    memc_serve();
    return served();
}
