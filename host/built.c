#include <stdio.h>
#include <version.h>                               // in < >: v32sim's, not the one beside this file
#include "built.h"

#if defined __EMSCRIPTEN__
#define SYSTEM "the web"
#elif defined _WIN32
#define SYSTEM "Windows"
#elif defined __APPLE__
#define SYSTEM "macOS"
#elif defined __OpenBSD__
#define SYSTEM "OpenBSD"
#elif defined __HAIKU__
#define SYSTEM "Haiku"
#elif defined __linux__
#define SYSTEM "Linux"
#else
#define SYSTEM "another system"
#endif
#if defined __x86_64__ || defined _M_X64
#define CPU " x86_64"
#elif defined __aarch64__ || defined _M_ARM64
#define CPU " arm64"
#elif defined __arm__
#define CPU " arm"
#else
#define CPU ""
#endif

const char *built_v32sim(void) { return VERSION; }
const char *built_with(void)
{
    static char t[80];
#ifdef __clang__
    snprintf(t, sizeof t, "clang %d.%d.%d, " SYSTEM CPU, __clang_major__, __clang_minor__, __clang_patchlevel__);
#else
    snprintf(t, sizeof t, "gcc %d.%d.%d, " SYSTEM CPU, __GNUC__, __GNUC_MINOR__, __GNUC_PATCHLEVEL__);
#endif
    return t;
}
