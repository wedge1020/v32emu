#!/bin/sh
# sounds.sh DIR: one second of a tone in every kind of file the IDE reads, and a few it must refuse. Needs ffmpeg
set -e; mkdir -p "$1"; cd "$1"
f() { ffmpeg -v error -y -f lavfi -i sine=440:duration=1 "$@"; }
f -ac 2 pcm16.wav; f -c:a pcm_u8 u8.wav; f -ar 11025 -c:a pcm_u8 u8_11k.wav; f -ar 48000 -c:a pcm_s24le s24_48k.wav; f -ar 96000 -c:a pcm_s32le s32_96k.wav
f -c:a pcm_f32le f32.wav; f -c:a pcm_f64le f64.wav; f -ar 22050 -c:a adpcm_ms ms_22k.wav; f -ar 22050 -c:a adpcm_ima_wav ima_22k.wav; f -c:a adpcm_ima_wav ima.wav
f -c:a pcm_alaw alaw.wav; f -c:a pcm_mulaw -ar 16000 mulaw_16k.wav; f -ac 6 six.wav; f -c:a libmp3lame t.mp3; f -c:a libmp3lame -f wav mp3_in.wav; cp t.mp3 mp3_named.wav
f -c:a libvorbis t.ogg; f t.flac; f t.aiff; f -rf64 always rf64.wav; f -f wav - > piped.wav; f -ar 48000 pcm_48k.wav
printf 'version https://git-lfs.github.com/spec/v1\noid sha256:abc\nsize 12345\n' > bad-lfs.wav; : > bad-empty.wav; head -c 40 pcm16.wav > bad-cut.wav; f -c:a wmav2 t.wma; f -c:a libopus t.opus; f -c:a aac t.m4a
# a header that gives half the length, as some programs write for stereo ADPCM
f -ac 2 -c:a adpcm_ima_wav ima_wrongfact.wav; python3 -c "
import struct
for n in ('ima_wrongfact.wav',):
    d = bytearray(open(n, 'rb').read()); i = d.find(b'fact'); d[i + 8:i + 12] = struct.pack('<I', 22050); open(n, 'wb').write(d)"
