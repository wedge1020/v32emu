// crc.c: a small C library for a page. CRC-32 of a file the user picks, and a count of files that survives a reload.
#include <emscripten.h>
#include <stdint.h>
#include <stdio.h>

// JavaScript inside C: report() is a C function whose body is JavaScript
EM_JS(void, report, (int percent), { Module.onProgress?.(percent); });

EMSCRIPTEN_KEEPALIVE uint32_t crc32_of(const uint8_t *p, int n)
{
    uint32_t c = 0xffffffffu;
    int tenth = n / 10 + 1;
    for (int i = 0; i < n; i++) {
        c ^= p[i];
        for (int k = 0; k < 8; k++) c = c >> 1 ^ (0xedb88320u & -(c & 1));
        if (i % tenth == 0) report((int)(100LL * i / n));
    }
    return ~c;
}

static int count(void)                  // ordinary stdio, on a file in Emscripten's file system
{
    int k = 0;
    FILE *f = fopen("/keep/count", "r");
    if (f) { if (fscanf(f, "%d", &k) != 1) k = 0; fclose(f); }
    f = fopen("/keep/count", "w");
    if (f) { fprintf(f, "%d\n", ++k); fclose(f); }
    return k;
}

EMSCRIPTEN_KEEPALIVE const char *describe(const char *name, const uint8_t *p, int n)
{
    static char line[512];              // static: the caller reads it after we return
    uint32_t c = crc32_of(p, n);
    snprintf(line, sizeof line, "%s: %d bytes, CRC-32 %08x (file number %d)", name, n, c, count());
    return line;
}

int main(void)
{
    puts("crc: ready");
    return 0;
}
