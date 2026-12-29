// v32pack in the IDE: Ogg Vorbis for --lossy=vorbis. v32pack runs oggenc for that, and there are no programs to run in a browser: the Makefile builds it with
// system() called ide_system(), and what it would run is done here, by libvorbis itself (Emscripten's port). It asks for ffmpeg first, which is "not there".
//     oggenc -Q -r -B 16 -C 2 -R 44100 --raw-endianness 0 -s 0 -q QUALITY -o OUT.ogg IN.pcm
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#ifdef WITH_VORBIS
#include <vorbis/vorbisenc.h>

static int encode(const char *in, const char *out, float quality)
{
    FILE *from = fopen(in, "rb"), *to = from ? fopen(out, "wb") : NULL;
    vorbis_info i; vorbis_comment c; vorbis_dsp_state d; vorbis_block b;
    ogg_stream_state s; ogg_page page; ogg_packet packet, comment, code;
    int ok = 0;
    if (!to) { if (from) fclose(from); return 1; }
    vorbis_info_init(&i);
    if (!vorbis_encode_init_vbr(&i, 2, 44100, quality / 10)) {
        vorbis_comment_init(&c); vorbis_analysis_init(&d, &i); vorbis_block_init(&d, &b); ogg_stream_init(&s, 0);
        vorbis_analysis_headerout(&d, &c, &packet, &comment, &code);
        ogg_stream_packetin(&s, &packet); ogg_stream_packetin(&s, &comment); ogg_stream_packetin(&s, &code);
        ok = 1;
        while (ogg_stream_flush(&s, &page)) ok &= fwrite(page.header, 1, page.header_len, to) == (size_t)page.header_len && fwrite(page.body, 1, page.body_len, to) == (size_t)page.body_len;
        for (int more = 1; more && ok;) {
            uint8_t raw[4 * 1024];
            size_t n = fread(raw, 4, 1024, from);
            if (n) {
                float **x = vorbis_analysis_buffer(&d, (int)n);
                for (size_t k = 0; k < n; k++) for (int side = 0; side < 2; side++) x[side][k] = (int16_t)(raw[4 * k + 2 * side] | raw[4 * k + 2 * side + 1] << 8) / 32768.f;
            }
            vorbis_analysis_wrote(&d, (int)n);             // 0: that was all
            while (vorbis_analysis_blockout(&d, &b) == 1) {
                vorbis_analysis(&b, NULL); vorbis_bitrate_addblock(&b);
                while (vorbis_bitrate_flushpacket(&d, &packet)) {
                    ogg_stream_packetin(&s, &packet);
                    while (more && ogg_stream_pageout(&s, &page)) {
                        ok &= fwrite(page.header, 1, page.header_len, to) == (size_t)page.header_len && fwrite(page.body, 1, page.body_len, to) == (size_t)page.body_len;
                        if (ogg_page_eos(&page)) more = 0;
                    }
                }
            }
            if (!n) more = 0;
        }
        ogg_stream_clear(&s); vorbis_block_clear(&b); vorbis_dsp_clear(&d); vorbis_comment_clear(&c);
    }
    vorbis_info_clear(&i);
    fclose(from);
    return fclose(to) || !ok;
}
#endif

int ide_system(const char *line)
{
#ifdef WITH_VORBIS
    const char *q = strstr(line, " -q "), *o = strstr(line, " -o ");
    char in[64], out[64]; float quality;
    if (!strncmp(line, "oggenc ", 7) && q && o && sscanf(q, " -q %f", &quality) == 1 && sscanf(o, " -o %63s %63s", out, in) == 2) return encode(in, out, quality);
#endif
    return 1;
}
