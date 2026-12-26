// Sound for the IDE, as one WebAssembly module: decoders (dr_wav, dr_mp3, dr_flac by David Reid; stb_vorbis by Sean Barrett: all public
// domain or MIT-0) that give the same samples in every browser, and V32SYNTH (v32synth.c, from v32lua) for .tone files.
// ide/audio.js is the other half. Results stay in static buffers until the next call.
#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <stdarg.h>
#include <emscripten.h>
#define DR_WAV_IMPLEMENTATION
#define DR_WAV_NO_STDIO
#include "dr_wav.h"
#define DR_MP3_IMPLEMENTATION
#define DR_MP3_NO_STDIO
#include "dr_mp3.h"
#define DR_FLAC_IMPLEMENTATION
#define DR_FLAC_NO_STDIO
#include "dr_flac.h"
#define STB_VORBIS_NO_STDIO
#define STB_VORBIS_NO_PUSHDATA_API
#include "stb_vorbis.c"
#undef L
#undef C
#undef R
#include "vorbis.c"                                  // v32sim/core: Vorbis sounds of a compressed cartridge, with this decoder
#include "v32synth.h"

static char    *text;                                  // JSON or a message
static size_t   text_n, text_cap;
static int16_t *samples;                               // stereo pairs
static int      rate, from_channels;
static char     kind[64];

static void out(const char *format, ...)
{
    va_list v;
    for (;;) {
        va_start(v, format);
        int n = vsnprintf(text + text_n, text_cap - text_n, format, v);
        va_end(v);
        if (text_n + (size_t)n < text_cap) { text_n += (size_t)n; return; }
        text = realloc(text, text_cap = text_cap * 2 + (size_t)n + 256);
    }
}
static void begin(void) { text_n = 0; if (!text) text = malloc(text_cap = 4096); text[0] = 0; }
static void quoted(const char *s)
{
    out("\"");
    for (; *s; s++) if (*s == '"' || *s == '\\') out("\\%c", *s); else if ((unsigned char)*s < 32) out("\\u%04x", *s); else out("%c", *s);
    out("\"");
}
EMSCRIPTEN_KEEPALIVE const char    *audio_text(void)     { return text; }
EMSCRIPTEN_KEEPALIVE const int16_t *audio_samples(void)  { return samples; }
EMSCRIPTEN_KEEPALIVE const char    *audio_kind(void)     { return kind; }
EMSCRIPTEN_KEEPALIVE int            audio_rate(void)     { return rate; }
EMSCRIPTEN_KEEPALIVE int            audio_channels(void) { return from_channels; }

static int16_t word(double x) { x = floor(x * 32768.0 + 0.5); return (int16_t)(x < -32768 ? -32768 : x > 32767 ? 32767 : x); }

// Any rate to 44100 Hz: a windowed sinc of 32 lobes, its cutoff below the lower of the two rates
static double sinc(double x) { return fabs(x) < 1e-9 ? 1 : sin(M_PI * x) / (M_PI * x); }
static double window(double x) { return 0.42 + 0.5 * cos(M_PI * x) + 0.08 * cos(2 * M_PI * x); }       // Blackman, x from -1 to 1
static int to_console(const float *in, long n, int channels, int from)
{
    enum { LOBES = 16, STEPS = 512 };
    double scale = from > V32S_RATE ? (double)V32S_RATE / from : 1, reach = LOBES / scale;
    long m = from == V32S_RATE ? n : (long)floor((double)n * V32S_RATE / from + 0.5);
    static float *table;
    if (m > 0x7000000) return 0;
    samples = malloc((size_t)(m ? m : 1) * 4);
    if (!table) {
        table = malloc((LOBES * STEPS + 2) * sizeof *table);
        for (int i = 0; i < LOBES * STEPS + 2; i++) { double x = (double)i / STEPS; table[i] = (float)(x >= LOBES ? 0 : sinc(x) * window(x / LOBES)); }
    }
    for (long i = 0; i < m; i++) for (int side = 0; side < 2; side++) {
        double sum = 0;
        int a = channels == 1 ? 0 : side;
        if (from == V32S_RATE) sum = in[i * channels + a];
        else {
            double at = (double)i * from / V32S_RATE, total = 0;
            long k0 = (long)ceil(at - reach), k1 = (long)floor(at + reach);
            for (long k = k0; k <= k1; k++) {
                double x = fabs(at - k) * scale * STEPS; int j = (int)x;
                double w = table[j] + (table[j + 1] - table[j]) * (x - j);
                total += w;
                if (k >= 0 && k < n) sum += w * in[k * channels + a];
            }
            sum /= total;
        }
        samples[2 * i + side] = word(sum);
    }
    return 1;
}

// The MP3 stream that some programs wrap into a WAV file (compression 0x55): its size, or 0
static uint32_t le32(const uint8_t *p) { return p[0] | p[1] << 8 | p[2] << 16 | (uint32_t)p[3] << 24; }
static int mp3_in_wav(const uint8_t *data, int size, int *at_mp3)
{
    int mp3 = 0;
    if (memcmp(data, "RIFF", 4)) return 0;
    for (long long at = 12; at + 8 <= size;) {
        uint32_t n = le32(data + at + 4);
        if (!memcmp(data + at, "fmt ", 4) && at + 10 <= size) mp3 = data[at + 8] == 0x55 && !data[at + 9];
        if (!memcmp(data + at, "data", 4)) { *at_mp3 = (int)at + 8; return !mp3 ? 0 : n > (uint32_t)(size - at - 8) ? (int)(size - at - 8) : (int)n; }
        at += 8 + (long long)n + (n & 1);
    }
    return 0;
}

// More than two channels into two, in WAV's order: left, right, center, bass, back or side pairs
static int mix(float *f, long n, int channels)
{
    if (channels <= 2) return channels;
    for (long i = 0; i < n; i++) {
        const float *c = f + i * channels;
        double l = c[0], r = c[1], g = 1;
        if (channels == 4) { l += 0.7071 * c[2]; r += 0.7071 * c[3]; g += 0.7071; }                    // two pairs
        else { l += 0.7071 * c[2]; r += 0.7071 * c[2]; g += 0.7071; for (int k = 4; k + 1 < channels; k += 2) { l += 0.7071 * c[k]; r += 0.7071 * c[k + 1]; g += 0.7071; } }
        f[2 * i] = (float)(l / g); f[2 * i + 1] = (float)(r / g);
    }
    return 2;
}

// A sound file to 44100 Hz stereo: how many pairs, or -1: audio_text() says why, and is "" when the format is not one of these
EMSCRIPTEN_KEEPALIVE int audio_decode(const uint8_t *data, int size)
{
    begin(); free(samples); samples = NULL; kind[0] = 0;
    float *f = NULL; int16_t *s = NULL; long n = 0; int channels = 0;
    if (size >= 12 && (!memcmp(data, "RIFF", 4) || !memcmp(data, "RF64", 4) || !memcmp(data, "riff", 4) || !memcmp(data, "FORM", 4) || !memcmp(data, "RIFX", 4))) {
        drwav w;
        int at_mp3, mp3_size = mp3_in_wav(data, size, &at_mp3);
        if (mp3_size) return audio_decode(data + at_mp3, mp3_size);
        if (!drwav_init_memory(&w, data, (size_t)size, NULL)) { out("a damaged WAV or AIFF file, or a kind that is not known here"); return -1; }
        static const struct { int tag; const char *name; } names[] = { { 1, "PCM" }, { 2, "Microsoft ADPCM" }, { 3, "float" }, { 6, "A-law" }, { 7, "u-law" }, { 0x11, "IMA ADPCM" } };
        const char *name = NULL;
        for (int i = 0; i < 6; i++) if (names[i].tag == w.translatedFormatTag) name = names[i].name;
        if (!name) { out("a WAV file with compression 0x%X, which is not known here: save it as PCM", w.translatedFormatTag); drwav_uninit(&w); return -1; }
        else {
            snprintf(kind, sizeof kind, "%s %d bit %s", w.container == drwav_container_aiff ? "AIFF" : "WAV", w.bitsPerSample, name);
            channels = w.channels; rate = w.sampleRate;
            // ADPCM comes in blocks, and the header's "fact" says how much of the last one is sound. Some programs write a wrong number there (half of
            // it for stereo): believe it only if it ends in the last block, as FFmpeg does
            int each = w.translatedFormatTag == 0x11 ? (w.fmt.blockAlign - 4 * channels) * 2 / channels + 1 : w.translatedFormatTag == 2 ? (w.fmt.blockAlign - 7 * channels) * 2 / channels + 2 : 0;
            if (each > 0 && w.fmt.blockAlign) {
                drwav_uint64 whole = w.dataChunkDataSize / w.fmt.blockAlign * each, left = w.dataChunkDataSize % w.fmt.blockAlign, head = (w.translatedFormatTag == 2 ? 7 : 4) * channels;
                if (left > head) whole += (left - head) * 2 / channels + (w.translatedFormatTag == 2 ? 2 : 1);
                if (w.totalPCMFrameCount > whole || w.totalPCMFrameCount + each <= whole) w.totalPCMFrameCount = whole;
            }
            // a length that was never filled in (a program that writes to a pipe) says more than there is
            size_t cap = 1 << 16; long got;
            f = malloc(cap * channels * sizeof *f);
            while ((got = (long)drwav_read_pcm_frames_f32(&w, cap - n, f + (size_t)n * channels)) > 0) { n += got; if ((size_t)n == cap) f = realloc(f, (cap *= 2) * channels * sizeof *f); }
            drwav_uninit(&w);
        }
    } else if (size >= 4 && !memcmp(data, "OggS", 4)) {
        int r = stb_vorbis_decode_memory(data, size, &channels, &rate, &s);
        if (r < 0) return -1;                               // Opus, perhaps: a browser may know it
        n = r; snprintf(kind, sizeof kind, "Ogg Vorbis");
    } else if (size >= 4 && !memcmp(data, "fLaC", 4)) {
        unsigned c, r; drflac_uint64 frames;
        f = drflac_open_memory_and_read_pcm_frames_f32(data, (size_t)size, &c, &r, &frames, NULL);
        if (!f) { out("a damaged FLAC file"); return -1; }
        channels = (int)c; rate = (int)r; n = (long)frames; snprintf(kind, sizeof kind, "FLAC");
    } else if (size >= 4 && (!memcmp(data, "ID3", 3) || (data[0] == 0xFF && (data[1] & 0xE6) == 0xE2))) {
        drmp3_config c; drmp3_uint64 frames;
        f = drmp3_open_memory_and_read_pcm_frames_f32(data, (size_t)size, &c, &frames, NULL);
        if (!f) return -1;
        channels = c.channels; rate = c.sampleRate; n = (long)frames; snprintf(kind, sizeof kind, "MP3");
    } else return -1;
    if (s) { f = malloc((size_t)(n ? n : 1) * channels * sizeof *f); for (long i = 0; i < n * channels; i++) f[i] = s[i] / 32768.0f; free(s); }
    from_channels = channels;
    int ok = n > 0 && rate >= 1000 && channels > 0 && (channels = mix(f, n, channels)) && to_console(f, n, channels, rate);
    long pairs = !ok ? 0 : rate == V32S_RATE ? n : (long)floor((double)n * V32S_RATE / rate + 0.5);
    free(f);
    if (!ok) { out(n > 0 ? "the sound is too long, or its sample rate (%d) makes no sense" : "there is no sound in this file", rate); return -1; }
    return (int)pairs;
}

// A compressed cartridge (v32sim/core/pack.c) as the ordinary one: its size, or -1 and audio_text(). It is at audio_samples()
EMSCRIPTEN_KEEPALIVE int rom_expand(const uint8_t *data, int size)
{
    const char *why; size_t n;
    begin(); free(samples);
    samples = (int16_t *)v32pack_expand(data, (size_t)size, &n, &why);
    if (samples && n < 0x7FFFFFFF) return (int)n;
    out("%s", samples ? "it is too large" : why);
    return -1;
}

// ---- .tone files ----
static V32SDoc *parse(const char *source, const char *name) { static char err[600]; begin(); err[0] = 0; V32SDoc *d = v32s_parse_text(source, name, err, sizeof err); if (!d) { out("%s", err); } return d; }

// What is in it, as JSON; or 0, and audio_text() is the error, FILE:LINE: TEXT
EMSCRIPTEN_KEEPALIVE int tone_check(const char *source, const char *name)
{
    V32SDoc *d = parse(source, name);
    if (!d) return 0;
    out("{\"tempo\":%d,\"instruments\":[", d->tempo);
    for (int i = 0; i < d->ninst; i++) {
        const V32SInst *t = &d->inst[i];
        out("%s{\"name\":", i ? "," : ""); quoted(t->name);
        out(",\"line\":%d,\"wave\":\"%s\",\"vol\":%g,\"adsr\":[%d,%d,%g,%d],\"vibrato\":[%g,%g,%d],\"slide\":%g,\"detune\":%g,\"pitch\":%d,\"arpspeed\":%d,\"arp\":[",
            t->line, v32s_wave_name(t->wave), t->vol, t->a, t->d, t->s, t->r, t->vib_depth, t->vib_rate, t->vib_delay, t->slide, t->detune, t->fixed_note, t->arp_speed);
        for (int k = 0; k < t->arp_n; k++) out("%s%d", k ? "," : "", t->arp[k]);
        out("]}");
    }
    out("],\"songs\":[");
    int words = 0;
    for (int i = 0; i < d->nsongs; i++) {
        const V32SSong *s = &d->songs[i];
        out("%s{\"name\":", i ? "," : ""); quoted(s->name);
        out(",\"line\":%d,\"sfx\":%s,\"loop\":%s,\"channels\":[", s->line, s->is_sfx ? "true" : "false", s->loop ? "true" : "false");
        for (int c = 0; c < s->nch; c++) {                  // each event: note, instrument, volume, frames, frames held
            const V32SChannel *h = &s->ch[c];
            out("%s{\"frames\":%ld,\"loop\":%d,\"events\":[", c ? "," : "", h->frames, h->loop_ev);
            for (int e = 0; e < h->n; e++) out("%s[%d,%d,%d,%d,%d]", e ? "," : "", h->ev[e].note, h->ev[e].inst, h->ev[e].vol, h->ev[e].dur, h->ev[e].gate);
            out("]}"); words += 2 * h->n;
        }
        out("]}");
    }
    int bytes = 4 * (words + d->ninst * V32S_INST_WORDS);
    out("],\"waves\":[");
    for (int w = 0; w < V32S_WAVES; w++) { out("%s\"%s\"", w ? "," : "", v32s_wave_name(w)); if (v32s_waves_used(d) >> w & 1) bytes += 12 + 4 * v32s_wave_length(w); }
    out("],\"bytes\":%d}", bytes);
    v32s_free(d);
    return 1;
}

static long loop_at;
EMSCRIPTEN_KEEPALIVE int  tone_loop(void)  { return (int)loop_at; }
EMSCRIPTEN_KEEPALIVE int  tone_wraps(void) { return (int)v32s_render_wraps; }
// A song or effect as the console plays it; channels: a bit for each that is heard. How many pairs, or -1
EMSCRIPTEN_KEEPALIVE int tone_render(const char *source, const char *name, const char *song, int loops, unsigned channels)
{
    V32SDoc *d = parse(source, name);
    if (!d) return -1;
    int i = v32s_find_song(d, song);
    if (i < 0) { out("no song or effect called %s", song); v32s_free(d); return -1; }
    V32SSong *s = &d->songs[i];
    for (int c = 0; c < s->nch; c++) if (!(channels >> c & 1)) for (int e = 0; e < s->ch[c].n; e++) s->ch[c].ev[e].vol = 0;
    float *f = NULL;
    long n = v32s_render(d, i, loops, &f, &loop_at);
    v32s_free(d);
    if (n < 0 || !f) { out("out of memory"); return -1; }
    free(samples);
    samples = malloc((size_t)(n ? n : 1) * 4);
    for (long k = 0; k < 2 * n; k++) { float x = f[k] * 32768.0f; samples[k] = (int16_t)(x < -32768 ? -32768 : x > 32767 ? 32767 : lrintf(x)); }
    free(f);
    return (int)n;
}
// A MIDI file as .tone text; or 0 and the error
EMSCRIPTEN_KEEPALIVE int tone_midi(const uint8_t *data, int size, const char *name, int grid, int channels)
{
    char err[600] = "", *made = NULL; size_t made_n = 0;
    FILE *f = open_memstream(&made, &made_n);
    begin();
    int ok = v32s_midi_data_to_tone(data, size, name, f, grid, channels, err, sizeof err);
    fclose(f);
    out("%s", ok ? made : err);
    free(made);
    return ok;
}
