// v32emu-headless: run a cartridge without a window, for tests. The options are v32sim's, and so are the
// scripted input, the screenshots, the WAV writer and the V32TRACE recorder behind them (v32sim/src).
#include "defines.h"
#include <getopt.h>
#include <stdarg.h>
#include "v32core.h"

static FILE *stats;

void status_printf(const char *f, ...) { va_list v; va_start(v, f); vfprintf(stderr, f, v); va_end(v); }

static void write_stats(void)
{
    static uint32_t last;
    v32_stats s;
    v32_get_stats(&s);
    if (!stats || s.frame == last) return;              // a frame that ended with HLT is not counted
    last = s.frame;
    fprintf(stats, "%u,%d,%.2f,%d,%.2f,%c,%d\n", (unsigned)s.frame, s.cycles, 100.0 * s.cycles / V32_MAXCYC,
            s.pixels, 100.0 * s.pixels / V32_MAXPIX, s.waited ? 'w' : 'b', s.draws);
}

static void *read_file(const char *path, size_t *size)
{
    FILE *f = fopen(path, "rb");
    long n;
    void *p = NULL;
    if (f && !fseek(f, 0, SEEK_END) && (n = ftell(f)) >= 0 && (p = malloc((size_t)n + 1))) {
        rewind(f);
        *size = fread(p, 1, (size_t)n, f);
    }
    if (f) fclose(f);
    if (!p) { fprintf(stderr, "cannot read %s\n", path); exit(11); }
    return p;
}

static void power_on(void)
{
    if (v32_power_on()) { fprintf(stderr, "v32emu-headless: %s\n", v32_error()); exit(1); }
}

static double seconds(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }

int main(int argc, char **argv)
{
    enum { MAX = 256, SHOTS, PATTERN, INPUT, INPUT2, AUDIO, STATS, CLOCK, SEED, DUMP, TIME, RELOAD, PAINT, HOSTMATH, PORT,
           TRACE, META, LABELS, NORESTART, CONTINUE, FIXEDRNG };
    static const struct option options[] = {
        { "max-frames", 1, 0, MAX }, { "screenshot-at", 1, 0, SHOTS }, { "screenshot-file", 1, 0, PATTERN },
        { "input", 1, 0, INPUT }, { "input2", 1, 0, INPUT2 }, { "audio", 1, 0, AUDIO }, { "frame-stats", 1, 0, STATS },
        { "fixed-clock", 2, 0, CLOCK }, { "seed", 1, 0, SEED }, { "dump", 1, 0, DUMP }, { "time", 0, 0, TIME },
        { "reload", 1, 0, RELOAD }, { "paint", 0, 0, PAINT }, { "host-math", 0, 0, HOSTMATH }, { "input-port", 1, 0, PORT },
        { "v32trace", 1, 0, TRACE }, { "v32trace-meta", 1, 0, META }, { "v32trace-labels", 1, 0, LABELS },
        { "v32trace-norestart", 0, 0, NORESTART }, { "v32trace-continue", 0, 0, CONTINUE }, { "fixed-rng", 2, 0, FIXEDRNG }, { 0 } };
    const char *bios = NULL, *cart = NULL, *dump = NULL, *stats_file = NULL, *shots = NULL, *trace = NULL, *audio = NULL;
    int time_it = 0, reload = 0, paint = 0, c;
    uint32_t limit = 0;
    while ((c = getopt_long(argc, argv, "B:M:", options, NULL)) != -1) switch (c) {
        case 'B': bios = optarg; break;
        case 'M': if (v32_set_card(optarg)) { fprintf(stderr, "%s\n", v32_error()); return 1; } break;
        case MAX: limit = (uint32_t)strtoul(optarg, NULL, 0); break;
        case SHOTS: shots = optarg; break;
        case PATTERN: shots_set_file(optarg); break;
        case INPUT: pad_input = (int8_t *)optarg; break;
        case INPUT2: pad_input2 = (int8_t *)optarg; break;
        case AUDIO: audio = optarg; break;
        case STATS: stats_file = optarg; break;
        case CLOCK: { int y = 2026, d = 0, s = 0; if (optarg) sscanf(optarg, "%d,%d,%d", &y, &d, &s); v32_set_clock(y, d, s); break; }
        case SEED: v32_set_seed((uint32_t)strtoul(optarg, NULL, 0)); break;
        case DUMP: dump = optarg; break;
        case TIME: time_it = 1; break;
        case RELOAD: reload = atoi(optarg); break;
        case PAINT: paint = 1; break;                  // paint every frame, as a window would
        case HOSTMATH: v32_set_host_math(1); break;
        case PORT: pad_input_port = (uint8_t)atoi(optarg); break;
        case TRACE: trace = optarg; break;
        case META: v32trace_meta_file = (int8_t *)optarg; break;
        case LABELS: v32trace_label_file = (int8_t *)optarg; break;
        case NORESTART: v32trace_norestart = TRUE; break;
        case CONTINUE: v32trace_continue = TRUE; break;
        case FIXEDRNG: v32_fix_random(1, optarg ? (uint32_t)strtoul(optarg, NULL, 0) : 1); break;
        default: return 1;
    }
    if (optind < argc) cart = argv[optind];
    if (!bios) {
        fprintf(stderr, "usage: v32emu-headless -B BIOS [-M CARD] [--max-frames=N] [--screenshot-at=FRAMES --screenshot-file=PATTERN]\n"
                        "       [--input=SCRIPT] [--input2=SCRIPT] [--audio=FILE.wav] [--frame-stats=FILE.csv] [--dump=FILE] [--time] [--paint]\n"
                        "       [--v32trace=PREFIX [--v32trace-meta=FILE] [--v32trace-labels=FILE] [--v32trace-norestart] [--v32trace-continue]]\n"
                        "       [--host-math] [--fixed-clock[=YEAR,DAY,SECONDS]] [--seed=N] [--fixed-rng[=N]] [--reload=N] [CART.v32]\n");
        return 1;
    }
    size_t n = 0;
    void *p = read_file(bios, &n);
    v32_load_bios(bios, p, n); free(p);
    if (cart) { p = read_file(cart, &n); v32_load_cart(cart, p, n); free(p); }

    if (reload) {                                      // first another session in the same process
        power_on();
        while (reload-- > 0) v32_run_frame();
    }
    if (stats_file) {
        if (!(stats = fopen(stats_file, "w"))) { perror(stats_file); return 1; }
        fprintf(stats, "frame,cycles,cpu_pct,gpu_pixels,gpu_pct,end,draws\n");
    }
    // the tools start only now, not in the session --reload runs first
    if (shots && shots_set_frames(shots)) { fprintf(stderr, "bad --screenshot-at\n"); return 1; }
    audio_out = (int8_t *)audio;
    v32trace_out = (int8_t *)trace;
    double t0 = seconds();
    power_on();
    double t1 = seconds();
    padscript_init();
    max_frames = limit;                                // v32sim's: on until the last screenshot
    uint32_t sum = 0;
    while (!haltflag && v32_run_frame() == V32_RAN) {
        write_stats();
        if (paint) sum += v32_framebuffer()[0];
    }
    v32trace_write();
    double t2 = seconds();
    if (time_it) fprintf(stderr, "time: frames=%u seconds=%.3f load=%.3f%s\n", (unsigned)frames_run, t2 - t1, t1 - t0, sum == 1 ? " " : "");
    shots_report();
    if (stats) fclose(stats);
    if (dump) {
        FILE *f = fopen(dump, "wb");
        if (!f) { perror(dump); return 1; }
        for (uint32_t a = 0; a < V32_RAMWORDS; a++) {
            uint32_t w = 0;
            v32_peek(a, &w);
            unsigned char b[4] = { (unsigned char)w, (unsigned char)(w >> 8), (unsigned char)(w >> 16), (unsigned char)(w >> 24) };
            fwrite(b, 1, 4, f);
        }
        fclose(f);
    }
    return 0;
}
