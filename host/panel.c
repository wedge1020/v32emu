// The debug panel: registers and code, memory, IOPorts, CPU and GPU load, what is on the gamepad ports. It only looks; v32sim is
// the debugger. SDL's built-in 8 x 8 font: 41 columns by 35 rows.
#include "panel.h"
#include "v32core.h"
#include "lang.h"
#include "text.h"

enum { REGISTERS, MEMORY, PORTS, LOAD, DEVICES, PAGES };
static int      page;
static uint32_t address;                 // MEMORY: the first word shown
static int      ports_top;
static SDL_Renderer *ren;
static int      row;
#define ROW  10                          // pixels from line to line
#define ROWS 35

#define HISTORY 160
static uint8_t  cpu_past[HISTORY], gpu_past[HISTORY];
static int      past;

// Averages, 95th percentiles and peaks since the program's first WAIT (or R). What it does before that, unpacking its data for instance, takes all
// cycles there are, for one frame or for seventy, and would make every peak 100 %. A program that never waits is measured after START_UP frames
#define START_UP 300
enum { CYCLES, PIXELS, DRAWS, SOUNDS, COST, FIGURES };
#define BINS 1000
typedef struct { double sum, peak, full; uint32_t peak_frame, bin[BINS + 1]; } figure;     // full: what the last bin stands for
static figure   fig[FIGURES];
static uint32_t measured, late, dropping, starting;
static bool     begun;
static int      gaps;

static void measure_anew(void)
{
    const double full[FIGURES] = { v32_frame_cycles(), V32_MAXPIX, 10000, 16, 50 };
    SDL_memset(fig, 0, sizeof fig);
    for (int i = 0; i < FIGURES; i++) fig[i].full = full[i];
    measured = late = dropping = 0;
    gaps = 0;
}

void panel_restart(void) { measure_anew(); starting = 0; begun = false; }

bool panel_gap(void) { gaps += measured > 0; return measured > 0; }

void panel_frame(double ms)
{
    v32_stats s;
    v32_get_stats(&s);
    cpu_past[past] = (uint8_t)(100LL * s.cycles / V32_MAXCYC);
    gpu_past[past] = (uint8_t)(100LL * s.pixels / V32_MAXPIX);
    past = (past + 1) % HISTORY;
    v32_regs r;
    v32_get_regs(&r);
    if (!measured && r.pc >> 28 != 2) return;          // not the BIOS's logo
    if (!begun) {
        starting++;
        begun = s.waited || starting >= START_UP;
        return;
    }
    double now[FIGURES] = { s.cycles, s.pixels, s.draws, s.sounds, ms };
    measured++;
    late += !s.waited;
    dropping += s.dropped > 0;
    for (int i = 0; i < FIGURES; i++) {
        figure *f = &fig[i];
        f->sum += now[i];
        if (now[i] > f->peak) { f->peak = now[i]; f->peak_frame = s.frame; }
        f->bin[SDL_clamp((int)(now[i] / f->full * BINS), 0, BINS)]++;
    }
}

static double percentile95(const figure *f)
{
    uint32_t left = measured - measured * 95ull / 100;     // the frames above it
    for (int b = BINS; b >= 0; b--) {
        if (f->bin[b] >= left) return SDL_min((b + 1) * f->full / BINS, f->peak);
        left -= f->bin[b];
    }
    return 0;
}

static void color(uint32_t rgb) { SDL_SetRenderDrawColor(ren, rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255); }
static void at(int x, int y, uint32_t rgb, const char *text) { color(rgb); text_draw(ren, V32_WIDTH + 4 + x * 8, 5 + y * ROW, text); }
static void cut(char *s)                 // after 41 letters: UTF-8, so not always 41 bytes
{
    for (int n = 0; *s; s++) if ((*s & 0xC0) != 0x80 && n++ == 41) { *s = 0; return; }
}
#define SAY(rgb, ...) do { char t_[128]; SDL_snprintf(t_, sizeof t_, __VA_ARGS__); cut(t_); at(0, row++, rgb, t_); } while (0)

#define TEXT 0xD0D8E0
#define DIM  0x7A8794
#define HOT  0xFFD060
#define CPU  0x58B0FF
#define GPU  0xFF8A50

static float as_float(uint32_t w) { float f; SDL_memcpy(&f, &w, 4); return f; }

static void registers(void)
{
    static const char *name[16] = { "R0", "R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8", "R9", "R10", "CR", "SR", "DR", "BP", "SP" };
    static int32_t before[16];
    static uint32_t before_pc;
    static uint8_t changed[16];
    v32_regs r;
    v32_get_regs(&r);
    if (r.pc != before_pc) for (int i = 0; i < 16; i++) changed[i] = r.r[i] != before[i];
    SDL_memcpy(before, r.r, sizeof before);
    before_pc = r.pc;
    for (int i = 0; i < 16; i++) {
        float f = as_float((uint32_t)r.r[i]);          // shown when it could be meant as one
        char t[24] = "";
        if (SDL_fabsf(f) > 1e-9f && SDL_fabsf(f) < 1e12f) SDL_snprintf(t, sizeof t, "%.6g", f);
        SAY(changed[i] ? HOT : TEXT, "%-3s %08X %11d  %s", name[i], (unsigned)r.r[i], (int)r.r[i], t);
    }
    row++;
    SAY(TEXT, T("IP  %08X   cycle %d"), (unsigned)r.pc, r.cycle);
    row++;
    uint32_t pc = r.pc;
    for (int i = 0; row < ROWS; i++) {
        int n;
        const char *text = v32_disassemble(pc, &n);
        SAY(i ? TEXT : HOT, "%08X %s", (unsigned)pc, text);
        pc += (uint32_t)n;
    }
}

#define LINES 31                         // of memory, 3 words each
static void memory(void)
{
    SAY(DIM, "%s", T("PgUp PgDn scroll  Home next region"));
    row++;
    for (int i = 0; i < LINES; i++) {
        uint32_t a = address + (uint32_t)i * 3, w;
        char t[48];
        int n = SDL_snprintf(t, sizeof t, "%08X", (unsigned)a);
        for (int k = 0; k < 3; k++)
            n += v32_peek(a + (uint32_t)k, &w) ? SDL_snprintf(t + n, sizeof t - (size_t)n, " %08X", (unsigned)w) : SDL_snprintf(t + n, sizeof t - (size_t)n, " --------");
        SAY(TEXT, "%s", t);
    }
}

static void ports(void)
{
    SAY(DIM, "%s", T("PgUp PgDn scroll"));
    row++;
    int line = 0;
    for (int c = 0; c < 7; c++) {
        const char *name; uint32_t w; int f;
        for (int i = 0; v32_port(c, i, &name, &w, &f); i++, line++) {
            if (line < ports_top || row >= ROWS) continue;
            if (f) SAY(TEXT, "%03X %-24s %g", c << 8 | i, name, as_float(w));
            else if (c == 2 && i == 3) SAY(TEXT, "%03X %-24s %08X", c << 8 | i, name, (unsigned)w);      // the multiply colour
            else   SAY(TEXT, "%03X %-24s %d", c << 8 | i, name, (int)w);
        }
    }
}

static void meter(const char *name, double percent, uint32_t rgb, const uint8_t *history, int full)     // full: the percent at the top of the graph
{
    SAY(rgb, "%s %5.1f%%", name, percent);
    SDL_FRect box = { V32_WIDTH + 4, 5 + row * ROW, HISTORY * 2, 50 };
    color(0x1C242C); SDL_RenderFillRect(ren, &box);
    color(rgb);
    for (int i = 0; i < HISTORY; i++) {
        float h = SDL_min(history[(past + i) % HISTORY], full) * 50.0f / full;
        SDL_FRect bar = { box.x + i * 2, box.y + 50 - h, 2, h };
        SDL_RenderFillRect(ren, &bar);
    }
    if (full > 100) { SDL_FRect real = { box.x, box.y + 50 - 5000.0f / full, box.w, 1 }; color(HOT); SDL_RenderFillRect(ren, &real); }      // what a real console has
    row += 6;
}

static void line(const char *name, double now, const figure *f, double unit, int digits, uint32_t rgb)
{
    int pad = 9 - (int)SDL_utf8strlen(name);           // %-9s would count bytes
    SAY(rgb, "%s%*s%8.*f%8.*f%8.*f%8.*f", name, pad > 0 ? pad : 0, "", digits, now / unit, digits, measured ? f->sum / measured / unit : 0,
        digits, percentile95(f) / unit, digits, f->peak / unit);
}

static void load(host_load host)
{
    v32_stats s;
    v32_get_stats(&s);
    double cpu = V32_MAXCYC / 100.0, gpu = V32_MAXPIX / 100.0;
    meter("CPU", s.cycles / cpu, CPU, cpu_past, v32_frame_cycles() / (V32_MAXCYC / 100));
    meter("GPU", s.pixels / gpu, GPU, gpu_past, 100);
    SAY(DIM, "%s", T("              now     avg     p95    peak"));
    line("CPU %", s.cycles, &fig[CYCLES], cpu, 1, CPU);
    line(T("cycles"), s.cycles, &fig[CYCLES], 1, 0, TEXT);
    line("GPU %", s.pixels, &fig[PIXELS], gpu, 1, GPU);
    line(T("pixels"), s.pixels, &fig[PIXELS], 1, 0, TEXT);
    line(T("draws"), s.draws, &fig[DRAWS], 1, 0, TEXT);
    line(T("sounds"), s.sounds, &fig[SOUNDS], 1, 0, TEXT);
    line(T("host ms"), host.ms, &fig[COST], 1, 2, fig[COST].peak > 16.6 ? HOT : TEXT);
    row++;
    SAY(TEXT, T("frames measured %10u  (R: anew)"), (unsigned)measured);
    SAY(TEXT, T("start-up frames %10u  (left out)"), (unsigned)starting);
    SAY(late ? HOT : TEXT, T("missed WAIT     %10u  %5.1f%%"), (unsigned)late, measured ? 100.0 * late / measured : 0);
    SAY(dropping ? HOT : TEXT, T("dropped draws   %10u  %5.1f%%"), (unsigned)dropping, measured ? 100.0 * dropping / measured : 0);
    SAY(TEXT, T("CPU peak in frame %8u"), (unsigned)fig[CYCLES].peak_frame);
    SAY(TEXT, T("GPU peak in frame %8u"), (unsigned)fig[PIXELS].peak_frame);
    SAY(TEXT, T("frame %u at %.1f fps"), (unsigned)s.frame, host.fps);
    SAY(gaps ? HOT : TEXT, T("sound: %.0f ms wait, %d gaps"), host.sound, gaps);
    if (v32_frame_cycles() > V32_MAXCYC) SAY(HOT, T("turbo: up to %d cycles a frame"), v32_frame_cycles());
    SAY(DIM, T("clears %d  texture changes %d"), s.clears, s.textures);
}

// what is on each gamepad port: a gamepad with what plays it and its buttons held lit, a v32kbd, a v32mouse, or nothing
static void devices(void)
{
    static const char *c[V32_BUTTONS] = { "<", ">", "^", "v", "St", "A", "B", "X", "Y", "L", "R" };
    for (int p = 0; p < 4 && row < ROWS - 1; p++) {
        unsigned held;
        const char *who;
        int kind = panel_pad(p, &held, &who);
        if (kind < 0)  { SAY(DIM, T("%d  nothing"), p + 1); continue; }
        if (kind == 1) { SAY(TEXT, "%d  v32kbd", p + 1); continue; }
        if (kind == 2) { SAY(TEXT, "%d  v32mouse", p + 1); continue; }
        char t[64];
        int k = SDL_snprintf(t, sizeof t, "%d  %-8s ", p + 1, T("gamepad"));
        at(0, row, TEXT, t);
        for (int i = 0, x = k; i < V32_BUTTONS; i++) {
            at(x, row, held >> i & 1 ? HOT : 0x3A4048, c[i]);
            x += (int)SDL_strlen(c[i]) + 1;
        }
        row++;
        if (who) SAY(DIM, "   %.36s", who);
        row++;
    }
}

void panel_draw(SDL_Renderer *renderer, bool paused, host_load host)
{
    ren = renderer;
    row = 0;
    SDL_FRect box = { V32_WIDTH, 0, PANEL_W, V32_HEIGHT };
    color(0x10161C); SDL_RenderFillRect(ren, &box);
    const char *title[PAGES] = { "1 CPU", T("2 Memory"), T("3 Ports"), T("4 Load"), T("5 Devices") };
    for (int i = 0, x = 0; i < PAGES; i++) { at(x, 0, i == page ? HOT : DIM, title[i]); x += (int)SDL_utf8strlen(title[i]) + 1; }
    row = 1;
    SAY(paused ? HOT : DIM, "%s", paused ? T("paused: P go on, N frame, I instruction") : T("P pause"));
    row++;
    switch (page) {
    case REGISTERS: registers(); break;
    case MEMORY:    memory(); break;
    case PORTS:     ports(); break;
    case LOAD:      load(host); break;
    case DEVICES:   devices(); break;
    }
}

// "now" is the busiest of the last half second, which one can read, and sees a single bad frame in. Amber: a frame ran out of time, or draws were left out.
// The sound and the frame rate are only there if something was wrong with them
void panel_corner(SDL_Renderer *renderer, host_load host, int corner, int top, int bottom)
{
    struct { uint32_t rgb; char t[48]; } out[5];
    int n = 0, wide = 0, cpu = 0, gpu = 0;
    for (int i = 1; i <= 30; i++) {
        int k = (past - i + HISTORY) % HISTORY;
        cpu = SDL_max(cpu, cpu_past[k]);
        gpu = SDL_max(gpu, gpu_past[k]);
    }
    if (v32_frame_cycles() > V32_MAXCYC) { out[n].rgb = HOT; SDL_strlcpy(out[n++].t, "TURBO", sizeof out[0].t); }      // percent of a real console's all the same: over 100, it needs turbo
    out[n].rgb = late || fig[CYCLES].peak > V32_MAXCYC ? HOT : TEXT;
    SDL_snprintf(out[n++].t, sizeof out[0].t, T("CPU %3d%%  max %3d%%"), cpu, (int)(100 * fig[CYCLES].peak / V32_MAXCYC));
    out[n].rgb = dropping ? HOT : TEXT;
    SDL_snprintf(out[n++].t, sizeof out[0].t, T("GPU %3d%%  max %3d%%"), gpu, (int)(100 * fig[PIXELS].peak / V32_MAXPIX));
    if (host.fps > 1 && host.fps < 58) { out[n].rgb = HOT; SDL_snprintf(out[n++].t, sizeof out[0].t, T("%.0f of 60 fps"), host.fps); }
    if (gaps) { out[n].rgb = HOT; SDL_snprintf(out[n++].t, sizeof out[0].t, T("sound gaps: %d"), gaps); }
    for (int i = 0; i < n; i++) wide = SDL_max(wide, (int)SDL_utf8strlen(out[i].t));
    ren = renderer;
    float w = (float)(wide * 8 + 6), h = (float)(n * ROW + 4);
    SDL_FRect box = { corner & 1 ? 2 : V32_WIDTH - 2 - w, corner <= 2 ? 2 + top : V32_HEIGHT - 2 - bottom - h, w, h };
    SDL_SetRenderDrawBlendMode(ren, SDL_BLENDMODE_BLEND);
    SDL_SetRenderDrawColor(ren, 0, 0, 0, 170);
    SDL_RenderFillRect(ren, &box);
    SDL_SetRenderDrawBlendMode(ren, SDL_BLENDMODE_NONE);
    for (int i = 0; i < n; i++) { color(out[i].rgb); text_draw(ren, box.x + 3, box.y + 3 + i * ROW, out[i].t); }
}

bool panel_key(SDL_Keycode k)
{
    int step = k == SDLK_PAGEDOWN ? 1 : k == SDLK_PAGEUP ? -1 : 0;
    if (k >= SDLK_1 && k < SDLK_1 + PAGES) { page = (int)(k - SDLK_1); return true; }
    if (page == MEMORY && step) { address += (uint32_t)(step * LINES * 3); return true; }
    if (page == MEMORY && k == SDLK_HOME) {
        static const uint32_t base[4] = { 0, 0x10000000, 0x20000000, 0x30000000 };
        address = base[((address >> 28) + 1) & 3];
        return true;
    }
    if (page == LOAD && k == SDLK_R) { measure_anew(); return true; }
    if (page == PORTS && step) { ports_top = SDL_clamp(ports_top + step * 10, 0, 30); return true; }
    return false;
}
