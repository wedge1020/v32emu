#!/bin/sh
# ffmpeg-web.sh FFMPEG_SOURCE PREFIX: the FFmpeg libraries for the web, with only what MEDIAtoVIRCON reads (its src/formats.c).
# Once; then `make ide ... FFMPEG_WEB=PREFIX MEDIACONV=../MEDIAtoVIRCON`. Tried with FFmpeg 7.1.1. EMCC names Emscripten's emcc.
set -e
S=$(cd "$1" && pwd); mkdir -p "$2"; P=$(cd "$2" && pwd); E=${EMCC:-emcc}; T=${E%emcc}
B=$(mktemp -d); cd "$B"
"$S/configure" --prefix="$P" --cc="$E" --ar="${T}emar" --ranlib="${T}emranlib" --nm="${NM:-${T}emnm}" --enable-cross-compile --target-os=none --arch=wasm32 \
  --disable-everything --disable-programs --disable-doc --disable-network --disable-pthreads --disable-asm --disable-runtime-cpudetect --disable-debug --disable-autodetect \
  --disable-avdevice --disable-avfilter --disable-postproc --enable-small --optflags=-O2 --enable-protocol=file \
  --enable-demuxer=image2,image2pipe,image_png_pipe,image_jpeg_pipe,image_bmp_pipe,image_tiff_pipe,image_webp_pipe,image_pcx_pipe,image_xpm_pipe,image_pam_pipe,image_pbm_pipe,image_pgm_pipe,image_ppm_pipe,gif,ico,wav,w64,mp3,ogg,flac,aiff,au,mov,aac,asf,voc \
  --enable-decoder=png,mjpeg,gif,bmp,tiff,webp,vp8,targa,pam,pbm,pgm,ppm,pcx,xpm,mp3float,mp3,vorbis,opus,flac,aac,alac,wmav1,wmav2,wmapro,wmalossless,pcm_s16le,pcm_s16be,pcm_s24le,pcm_s24be,pcm_s32le,pcm_s32be,pcm_u8,pcm_s8,pcm_f32le,pcm_f32be,pcm_f64le,pcm_f64be,pcm_alaw,pcm_mulaw,adpcm_ms,adpcm_ima_wav,adpcm_ima_qt,adpcm_sbpro_2,adpcm_sbpro_3,adpcm_sbpro_4,adpcm_ct \
  --enable-parser=png,mjpeg,gif,bmp,webp,vp8,mpegaudio,vorbis,opus,flac,aac,aac_latm
make -j2 V=0 install
cd /; rm -rf "$B"
