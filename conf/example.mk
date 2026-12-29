# An IDE for one course: make ide CONF=conf/example.mk
# Copy this file, and keep one for each IDE you hand out. Lines are `make`'s: NAME = value.

# the languages, of: c cpp cs bas lua asm. Assembly's assembler is always in, since the others need it
LANGS   = c asm

# left out, of: pixels tiles tone wave (the editors for textures, tile maps, music and sounds), vi, reader (the tutorials), bytes (the viewer of what a build makes), es fr
WITHOUT = tone wave

# the optimizer: empty for none
V32OPT  =
# the same for compressed cartridges (v32pack): PACK = . Without only libvorbis, one of its lossy choices: VORBIS = 
#PACK    =

# the folder it goes to, with a copy of embed.js. Put all of it on the web server
IDEOUT  = build/course

# the tutorials: a v32ref tree, copied to IDEOUT/library
#V32REF = ../v32ref

# projects on the web server instead of in the browser: the address of v32store (docs/STORE.md). A page can say something else with data-server
#SERVER = /~{user}/cgi-bin/v32store.cgi
