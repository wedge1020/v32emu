# v32emu: a Vircon32 emulator for the desktop and the web browser, on SDL3.
#   make V32SIM=../v32sim            build/native/v32emu and v32emu-headless
#   make web V32SIM=../v32sim        build/web/: index.html and embed.js for a web server, the same as one file
#                                    (v32emu.html), and v32emu-headless.js for Node. See docs/WEB.md
#   make headless | web-headless     only the test program, which needs no SDL
#   make store                       build/native/v32store: keeps the IDE's projects on a web server (docs/STORE.md); needs a C compiler and nothing else
#   make install | sysinstall        for you alone, or for everyone: see there
#   make test V32SIM=... ORACLE=...  see tests/
#   make sdl3-web                    once, before the first `make web`: SDL3 compiled to WebAssembly, into SDL3_WEB (needs Emscripten, CMake, curl)
# SDL3:    found by pkg-config, or SDL3=/its/install/prefix. That one is for this computer; the web needs its own, SDL3_WEB=/prefix (~/sdl3-web)
# V32SIM is a v32sim source tree (20261226 or later): the git submodule v32sim/ if it is there, else ../v32sim.
# the other tools' trees are looked for beside this one, as ../NAME, ../NAME.git or ../NAME-project
beside  = $(patsubst %/.,%,$(firstword $(wildcard ../$(1)/. ../$(1).git/. ../$(1)-project/.) ../$(1)))
V32SIM  ?= $(if $(wildcard v32sim/core),v32sim,$(call beside,v32sim))
OPT     ?= -O2
EMCC    ?= emcc
EMAR    ?= $(EMCC:%emcc=%emar)
NODE    ?= node
PREFIX  ?= /usr/local
VROOT   ?= $(PREFIX)/Vircon32/v32tools
USRLIB  ?= $(HOME)/.local/lib/v32emu
ARCH    ?= $(shell uname -m)
SDL3    ?=
SDL3_WEB ?= $(HOME)/sdl3-web
SDLWEBLIB = $(SDL3_WEB)/lib/libSDL3.a

# From v32sim, built there as libraries: the console (core/), the v32io and v32dev devices (devices/), and the debugger, with
# the V32TRACE recorder and, for v32emu-headless, scripted input, screenshots and the WAV writer (src/).
CFLAGS_ = --std=gnu18 $(OPT) -funsigned-char -ffp-contract=off -fwrapv -fno-strict-aliasing
INC     = -I$(V32SIM)/inc -I$(V32SIM)/core

N = build/native
W = build/web
HEAD    = headless.o devices.o lang.o built.o
APP     = main.o devices.o panel.o console.o text.o trace.o lang.o built.o
DESK    = files.o menu.o serve.o
DEPH    = $(wildcard host/*.h $(V32SIM)/inc/*.h $(V32SIM)/core/*.h) Makefile
CORE    = lib/libv32core.a
DEVS    = lib/libv32debug.a lib/libv32devices.a

ifneq ($(SDL3),)
PCPATH   = PKG_CONFIG_PATH=$(SDL3)/lib/pkgconfig:$(SDL3)/lib64/pkgconfig:$(PKG_CONFIG_PATH)
PCSTATIC = --static
endif
SDLC    = $(shell $(PCPATH) pkg-config --cflags sdl3)
SDLL    = $(shell $(PCPATH) pkg-config $(PCSTATIC) --libs sdl3)

# Windows (MinGW-w64: MSYS2's UCRT64, or a cross-compiler): .exe, an icon and a manifest, nothing to install beside it
WIN     = $(findstring mingw,$(shell $(CC) -dumpmachine 2>/dev/null))$(findstring windows,$(shell $(CC) -dumpmachine 2>/dev/null))
ifneq ($(WIN),)
EXE      = .exe
WINDRES ?= $(if $(filter %gcc,$(CC)),$(CC:%gcc=%windres),windres)
WINL     = -static -lws2_32 -lpthread
# linked statically, so what SDL3 itself needs has to be named too, also with MSYS2's own SDL3 package
PCSTATIC = --static
WINR     = $(N)/v32emu.res.o
endif
# Haiku has sockets in a library of their own, and SDL3's part for it is C++. Not tried on one yet: the release workflow does
ifeq ($(shell uname -s),Haiku)
WINL     = -lnetwork -lstdc++
endif
# where the program looks for the stock emulator's BIOS, and for what everyone on the computer shares
VIRCON32 ?= $(if $(WIN),C:/Program Files/Vircon32,$(PREFIX)/Vircon32)
SHARED   ?= $(if $(WIN),$(VIRCON32)/v32tools/library/v32emu,$(VROOT)/v32emu)

# without SDL3 there is still the test program, and a word about the rest
HAVE_SDL := $(shell $(PCPATH) pkg-config --exists sdl3 2>/dev/null && echo yes)
all: $(N)/v32emu-headless$(EXE) $(if $(HAVE_SDL),$(N)/v32emu$(EXE),nosdl)
nosdl: $(N)/v32emu-headless$(EXE)
	@echo "v32emu itself was NOT built: pkg-config finds no SDL3. Install it, or make one and name it: tools/sdl3-native.sh, make SDL3=PREFIX (docs/BUILD.md)"
.PHONY: nosdl
headless: $(N)/v32emu-headless$(EXE)
# The web server's half of the IDE's data-server. STORECONF: its settings, server/v32store.conf is an example of them
STORECONF ?= /etc/v32store.conf
store: $(N)/v32store
$(N)/v32store: server/v32store.c host/version.h Makefile | $(N)
	$(CC) -std=gnu11 -O2 -Wall $(CPPFLAGS) $(CFLAGS) -DCONF='"$(STORECONF)"' -o $@ server/v32store.c $(LDFLAGS)
web: $(W)/index.html $(W)/embed.js $(W)/v32emu.html web-headless
web-headless: $(W)/v32emu-headless.js

$(N)/v32emu$(EXE): $(APP:%=$(N)/%) $(DESK:%=$(N)/%) $(WINR) $(DEVS:%=$(N)/%) $(N)/$(CORE)
	$(CC) -o $@ $^ $(SDLL) -lm $(WINL) $(if $(WIN),-mwindows)
# for tests/menu/menu.py: the same program with controllers that are not there
pads: $(N)/v32emu-pads
$(N)/v32emu-pads: $(APP:%=$(N)/%) $(DESK:%=$(N)/%) $(DEVS:%=$(N)/%) $(N)/$(CORE) tests/menu/pads.c
	$(CC) $(SDLC) -o $@ tests/menu/pads.c $(filter-out %.c,$^) $(SDLL) -lm
$(N)/v32emu-headless$(EXE): $(HEAD:%=$(N)/%) $(WINR) $(DEVS:%=$(N)/%) $(N)/$(CORE)
	$(CC) -o $@ $^ -lm $(WINL)
$(N)/v32emu.res.o: host/windows/v32emu.rc host/windows/v32emu.ico host/windows/v32emu.manifest host/version.h | $(N)
	$(WINDRES) $(shell echo $(VERSION_NOW) | sed 's/^\(....\)\(..\)\(..\).*/-DVERSION_Y=\1 -DVERSION_M=\2 -DVERSION_D=\3/; s/=0/=/g') -I host/windows -i $< -o $@

# WebAssembly: a float too large for an integer becomes 0x80000000, as on x86, not the nearest integer
WEBC    = $(CFLAGS_) -mno-nontrapping-fptoint -msimd128
WEBL    = $(OPT) -mno-nontrapping-fptoint -msimd128 -sALLOW_MEMORY_GROWTH -sMAXIMUM_MEMORY=4GB -sINITIAL_MEMORY=64MB -sSTACK_SIZE=1MB

$(W)/v32emu-headless.js: $(HEAD:%=$(W)/%) $(DEVS:%=$(W)/%) $(W)/$(CORE) | web/node.js
	$(EMCC) $(WEBL) -sNODERAWFS -sENVIRONMENT=node -sEXIT_RUNTIME --pre-js web/node.js -o $@ $^
PAGEL   = $(EMCC) $(WEBL) -sENVIRONMENT=web -lidbfs.js -sFORCE_FILESYSTEM -sEXPORTED_RUNTIME_METHODS=FS,IDBFS,ccall,HEAPU8,addRunDependency,removeRunDependency \
	    -sEXPORTED_FUNCTIONS=_main,_malloc,_free
PAGEO   = $(APP:%=$(W)/%) $(DEVS:%=$(W)/%) $(W)/$(CORE)
$(W)/single.js: $(PAGEO) $(SDLWEBLIB)
	$(PAGEL) -sSINGLE_FILE -o $@ $^
$(SDLWEBLIB):
	@echo "make web: no SDL3 for WebAssembly at $@."; echo "The one that Homebrew or the system has is for this computer, not for the browser. Once: make sdl3-web$(if $(filter $(HOME)/sdl3-web,$(SDL3_WEB)),, SDL3_WEB=$(SDL3_WEB))"; exit 2
# SDL_SOURCE=DIR: from there, not from the network
sdl3-web:
	EMCMAKE="$(EMCC:%emcc=%emcmake)" sh tools/sdl3-web.sh "$(SDL_SOURCE)" "$(SDL3_WEB)"
.PHONY: sdl3-web
$(W)/embed.js: web/embed.sh host/version.h web/page.js web/page.css tools/lang.py lang/lang.js $(wildcard lang/page.*) $(W)/single.js $(V32SIM)/bios/StubBios.v32
	sh web/embed.sh $(W)/single.js $(V32SIM)/bios/StubBios.v32 > $@
$(W)/index.html: web/index.html | $(W)
	cp $< $@
$(W)/v32emu.html: tools/v32page.py $(W)/embed.js
	python3 -I tools/v32page.py --embed $(W)/embed.js -o $@

# The IDE: v32cc, v32as, v32lua, v32csharp, v32c++, V32BASIC and v32opt in WebAssembly, an editor, and the emulator. ide.js goes beside embed.js; v32ide.html is all in one file.
#   make ide V32CC=../v32cc V32AS=../v32as V32LUA=../v32lua V32CSHARP=../v32csharp V32CXX=../v32cxx V32BASIC=../V32BASIC V32OPT=../v32opt      the projects' trees, 20261224 or later; v32cc and v32as are built first if they are not
#   LANGS="c asm": the languages to put in, of c cpp cs bas lua asm (all). A smaller IDE; the page can offer fewer still (docs/IDE.md). V32OPT= : without the optimizer. PACK= : without v32pack
#   WITHOUT="tone wave vi": what else to leave out: pixels tiles tone wave (the editors for textures, tile maps, music, sounds), vi, reader (the tutorials), bytes (the viewer of what a build makes), es fr. `make ide` says what each part weighs
#   LIBRARY=library/: where ide.html finds the tutorials of v32ref (data-library in docs/IDE.md). V32REF=../v32ref also puts them there: build/web/library/
#   SERVER=/~{user}/cgi-bin/v32store.cgi: projects are kept on the web server, on every page that does not say otherwise (data-server, docs/STORE.md)
#   CONF=conf/lab.mk: a file with such lines (LANGS = c asm), and IDEOUT = build/lab for its own folder, so that one tree makes several IDEs. See conf/example.mk
CONF   ?=
ifneq ($(CONF),)
include $(CONF)
endif
LANGS  ?= c cpp cs bas lua asm
WITHOUT ?=
SERVER ?=
IDEOUT ?= $(W)
V32REF ?=
LIBRARY ?= $(if $(V32REF),library/)
V32CC  ?= $(call beside,v32cc)
V32AS  ?= $(call beside,v32as)
I       = build/ide
TOOLF   = -O2 -w -sMODULARIZE -sINVOKE_RUN=0 -sEXIT_RUNTIME -sEXPORTED_RUNTIME_METHODS=FS,callMain -sALLOW_MEMORY_GROWTH -sENVIRONMENT=worker,node -sSTACK_SIZE=4MB -sINITIAL_MEMORY=32MB
V32LUA ?= $(call beside,v32lua)
V32CSHARP  ?= $(call beside,v32csharp)
V32CXX ?= $(call beside,v32cxx)
V32BASIC ?= $(call beside,V32BASIC)
V32OPT ?= $(call beside,v32opt)
# v32sim's v32pack, for compressed cartridges. PACK= : without it. VORBIS= : without libvorbis, which Emscripten fetches the first time (Options then has QOA as the only lossy choice)
PACK   ?= 1
VORBIS ?= 1
# MEDIAtoVIRCON, for the rarer kinds of sounds and pictures: build/web/media.js, about 1.4 MB, which a page loads only when a project needs it.
# Optional. FFMPEG_WEB: what tools/ffmpeg-web.sh made
MEDIACONV  ?= $(call beside,MEDIAtoVIRCON)
FFMPEG_WEB ?=
# v32as and v32cc must have been built (the IDE takes the assembler's generated parser, and the C library): done here, which takes a moment if they already are. BUILD_TOOLS= : not.
# They get none of the options given here (CC=, SDL3=...). The rest is a make of its own, which then finds their files
BUILD_TOOLS ?= 1
ide: $(if $(BUILD_TOOLS),ide-tools) $(W)/embed.js
	@$(MAKE) --no-print-directory ide-pages
ide-pages: $(IDEOUT)/ide.js $(if $(V32REF),$(IDEOUT)/library/library.json)
ide-tools:
	@for d in "$(V32AS)" $(if $(filter c cpp cs bas,$(LANGS)),"$(V32CC)"); do \
	    [ -f "$$d/Makefile" ] || { echo "make ide: there is no $$d. Clone it beside this folder (tools/fetch.sh gets all of them), or say where it is: $$(basename $$d | cut -d. -f1 | tr a-z A-Z)=DIR"; exit 2; }; \
	    echo "$$d: make"; \
	    (unset MAKEFLAGS MFLAGS MAKEOVERRIDES CC AR CFLAGS OPT PREFIX N W D I VERSION; $(MAKE) --no-print-directory -s -C "$$d" >build/tool.log 2>&1) || { cat build/tool.log; echo "make ide: $$d does not build"; exit 2; }; done
$(IDEOUT)/library/library.json: FORCE | $(IDEOUT)
	@test -f $(V32REF)/tools/library.py || { echo "make ide: no v32ref with tools/library.py at V32REF=$(V32REF)"; exit 2; }
	rm -rf $(IDEOUT)/library $(IDEOUT)/library.zip && python3 -I $(V32REF)/tools/library.py --zip $(IDEOUT)/library.zip && mkdir $(IDEOUT)/library && python3 -I -m zipfile -e $(IDEOUT)/library.zip $(IDEOUT)/library && rm $(IDEOUT)/library.zip
ifneq ($(IDEOUT),$(W))
$(IDEOUT):
	mkdir -p $@
$(IDEOUT)/embed.js: $(W)/embed.js | $(IDEOUT)
	cp $< $@
endif
IDETOOLS = v32as $(if $(filter c cpp cs bas,$(LANGS)),v32cc) $(if $(filter cpp,$(LANGS)),v32cxx) $(if $(filter cs,$(LANGS)),v32csharp) $(if $(filter bas,$(LANGS)),v32basic) $(if $(filter lua,$(LANGS)),v32lua) \
           $(if $(V32OPT),$(if $(filter-out asm,$(LANGS)),v32opt)) $(if $(PACK),v32pack)
# where each says its version, for the IDE's own list (tools/versions.py)
VERSION_v32as     = v32as=$(V32AS)/inc/v32as.h
VERSION_v32cc     = v32cc=$(V32CC)/inc/v32cc.h
VERSION_v32cxx    = v32c++=$(V32CXX)/inc/v32cxx.h
VERSION_v32csharp = v32csharp=$(V32CSHARP)/inc/v32csharp.h
VERSION_v32basic  = V32BASIC=$(V32BASIC)/inc/V32BASIC.h
VERSION_v32lua    = v32lua=$(V32LUA)/inc/v32lua.h
VERSION_v32opt    = v32opt=$(V32OPT)/inc/v32opt.h
VERSION_v32pack   = v32pack=$(V32SIM)/inc/version.h
$(IDEOUT)/ide.js: $(IDETOOLS:%=$(I)/%.js) $(I)/v32sound.js $(I)/langs $(if $(FFMPEG_WEB),$(I)/v32media.js) $(I)/sdk.made $(IDEOUT)/embed.js tools/ide.py tools/versions.py host/version.h $(wildcard ide/*) tools/lang.py lang/lang.js $(wildcard lang/ide.*)
	python3 -I tools/versions.py v32emu=host/version.h v32sim=$(V32SIM)/inc/version.h SDL3=$(SDL3_WEB)/lib/pkgconfig/sdl3.pc $(foreach t,$(IDETOOLS),$(VERSION_$(t))) $(if $(FFMPEG_WEB),MEDIAtoVIRCON=$(MEDIACONV)/inc/MEDIAtoVIRCON.h) > $(I)/versions.json
	python3 -I tools/ide.py $(I) $(IDEOUT) $(LANGS) $(if $(filter v32opt,$(IDETOOLS)),opt) $(if $(PACK),pack) versions=$(I)/versions.json $(if $(FFMPEG_WEB),media) $(if $(LIBRARY),library=$(LIBRARY)) $(if $(SERVER),'server=$(SERVER)') $(if $(WITHOUT),without $(WITHOUT))
# written anew only when the choice is another one
$(I)/langs: FORCE | $(I)
	@echo "$(IDETOOLS) $(LANGS) / $(WITHOUT) / $(LIBRARY) / $(SERVER) / $(IDEOUT) / $(VORBIS)" | cmp -s - $@ || echo "$(IDETOOLS) $(LANGS) / $(WITHOUT) / $(LIBRARY) / $(SERVER) / $(IDEOUT) / $(VORBIS)" > $@
$(I)/v32cc.js: $(wildcard $(V32CC)/src/*.c $(V32CC)/inc/v32cc.h) | $(I)
	@test -f $(V32CC)/src/link.c || { echo "make ide: no v32cc at V32CC=$(V32CC)"; exit 2; }
	$(EMCC) -std=c99 -Wno-implicit-function-declaration -iquote $(V32CC)/inc -DV32CC_INCDIR='"/sdk/include"' -DV32CC_LIBDIR='"/sdk/lib"' $(TOOLF) -sEXPORT_NAME=V32CC -o $@ $(V32CC)/src/*.c -lm
$(I)/v32as.js: $(wildcard $(V32AS)/src/*.[cly] $(V32AS)/inc/*.h) | $(I)
	@test -f $(V32AS)/build/parser.tab.c || { echo "make ide: no v32as, built, at V32AS=$(V32AS)"; exit 2; }
	$(EMCC) -std=gnu11 -I$(V32AS)/inc -I$(V32AS)/build -DV32AS_LIBDIR='"/sdk/aslib"' $(TOOLF) -sEXPORT_NAME=V32AS -o $@ $(V32AS)/build/parser.tab.c $(V32AS)/build/lexer.c \
	    $(filter-out $(V32AS)/src/ld.c,$(wildcard $(V32AS)/src/*.c)) -lm
$(I)/v32lua.js: $(wildcard $(V32LUA)/src/*.[cS] $(V32LUA)/src/*/*.[cs] $(V32LUA)/inc/*.h) tools/luaruntime.py | $(I)
	@test -f $(V32LUA)/src/runtime_embed.S || { echo "make ide: no v32lua at V32LUA=$(V32LUA)"; exit 2; }
	python3 -I tools/luaruntime.py $(V32LUA)/src/runtime_embed.S > $(I)/runtime_embed.c
	$(EMCC) -std=gnu17 -I$(V32LUA)/inc -I$(V32LUA)/src --embed-dir=$(V32LUA)/src -DV32LUA_INCLUDE_PATH='"/sdk/lua"' $(TOOLF) -sEXPORT_NAME=V32LUA -o $@ \
	    $(filter-out %/v32tone.c,$(wildcard $(V32LUA)/src/*.c)) $(V32LUA)/src/node/*.c $(V32LUA)/src/intrinsics/*.c $(I)/runtime_embed.c -lm
$(I)/v32csharp.js: $(wildcard $(V32CSHARP)/src/*.c $(V32CSHARP)/inc/*.h) ide/handover.c | $(I)
	@test -f $(V32CSHARP)/src/sema.c || { echo "make ide: no v32csharp at V32CSHARP=$(V32CSHARP)"; exit 2; }
	$(EMCC) -std=gnu99 -I$(V32CSHARP)/inc -DV32CSHARP_LIBDIR='"/sdk/cs"' -Dfork=ide_fork -Dexecvp=ide_execvp -Dwaitpid=ide_waitpid $(TOOLF) -sEXPORT_NAME=V32CSHARP -o $@ \
	    $(V32CSHARP)/src/*.c ide/handover.c -lm
$(I)/v32cxx.js: $(wildcard $(V32CXX)/src/*.[cly] $(V32CXX)/inc/*.h) ide/handover.c | $(I)
	@test -f $(V32CXX)/src/parser.c -a -f $(V32CXX)/src/lexer.c || { echo "make ide: no v32cxx at V32CXX=$(V32CXX)"; exit 2; }
	$(EMCC) -std=gnu17 -I$(V32CXX)/inc -DV32CXX_INCLUDE_PATH='"/sdk/cxx"' -DV32CXX_SDK_INCLUDE_PATH='"/sdk/include/vircon32"' -Dpopen=ide_popen -Dpclose=ide_pclose $(TOOLF) -sEXPORT_NAME=V32CXX -o $@ $(V32CXX)/src/*.c ide/handover.c -lm
$(I)/v32basic.js: $(wildcard $(V32BASIC)/src/*.c $(V32BASIC)/inc/*.h) ide/handover.c | $(I)
	@test -f $(V32BASIC)/src/sema.c || { echo "make ide: no V32BASIC at V32BASIC=$(V32BASIC)"; exit 2; }
	$(EMCC) -std=gnu99 -I$(V32BASIC)/inc -DV32BASIC_LIBDIR='"/sdk/basic"' -Dfork=ide_fork -Dexecvp=ide_execvp -Dwaitpid=ide_waitpid $(TOOLF) -sEXPORT_NAME=V32BASIC -o $@ \
	    $(V32BASIC)/src/*.c ide/handover.c -lm
$(I)/v32opt.js: $(wildcard $(V32OPT)/src/*.c $(V32OPT)/src/peephole/*.c $(V32OPT)/inc/*.h) ide/handover.c | $(I)
	@test -f $(V32OPT)/src/peephole/movs.c || { echo "make ide: no v32opt at V32OPT=$(V32OPT) (V32OPT= builds the IDE without it)"; exit 2; }
	$(EMCC) -std=gnu11 -I$(V32OPT)/inc -I$(V32OPT)/src -Dexecvp=ide_execvp $(TOOLF) -sEXPORT_NAME=V32OPT -o $@ $(V32OPT)/src/*.c $(V32OPT)/src/peephole/*.c ide/handover.c -lm
$(I)/v32media.js: $(wildcard $(MEDIACONV)/src/*.c $(MEDIACONV)/inc/*.h) | $(I)
	$(EMCC) -std=gnu11 -I$(MEDIACONV)/inc -I$(FFMPEG_WEB)/include $(TOOLF) -sEXPORT_NAME=V32MEDIA -o $@ $(MEDIACONV)/src/*.c -L$(FFMPEG_WEB)/lib -lavformat -lavcodec -lswscale -lswresample -lavutil -lm
$(I)/v32pack.js: $(V32SIM)/tools/v32pack.c $(wildcard $(V32SIM)/tools/qoa/*) $(V32SIM)/core/pack.c $(V32SIM)/core/vorbis.c $(V32SIM)/core/v32pack.h $(V32SIM)/inc/version.h ide/vorbis.c $(I)/langs | $(I)
	@test -f $(V32SIM)/tools/v32pack.c || { echo "make ide: no tools/v32pack.c at V32SIM=$(V32SIM) (PACK= leaves it out)"; exit 2; }
	$(EMCC) -std=gnu18 -funsigned-char -ffp-contract=off -I$(V32SIM)/inc -I$(V32SIM)/core -I$(V32SIM)/tools -Dsystem=ide_system $(if $(VORBIS),-DWITH_VORBIS -sUSE_VORBIS) $(TOOLF) -sMAXIMUM_MEMORY=4GB -sEXPORT_NAME=V32PACK -o $@ \
	    $(V32SIM)/tools/v32pack.c $(V32SIM)/core/pack.c $(V32SIM)/core/vorbis.c ide/vorbis.c -lm
# sound: decoders, and V32SYNTH from v32lua
$(I)/v32sound.js: ide/audio/audio.c $(wildcard ide/audio/*) $(V32LUA)/src/v32synth.c $(V32SIM)/core/pack.c $(V32SIM)/core/vorbis.c $(V32SIM)/core/v32pack.h | $(I)
	$(EMCC) -O3 -w -ffp-contract=off -Iide/audio -I$(V32SIM)/core -I$(V32LUA)/inc -sMODULARIZE -sALLOW_MEMORY_GROWTH -sMAXIMUM_MEMORY=2GB -sENVIRONMENT=web,worker,node -sFILESYSTEM=0 -sSTACK_SIZE=1MB \
	    -sEXPORT_NAME=V32SOUND -sEXPORTED_FUNCTIONS=_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8,UTF8ToString -o $@ ide/audio/audio.c $(V32SIM)/core/pack.c $(V32LUA)/src/v32synth.c -lm
CLIKE = $(filter c cpp cs bas,$(LANGS))
$(I)/sdk.made: $(if $(CLIKE),$(V32CC)/bin/lib/libc.v32a $(wildcard $(V32CC)/inc/* $(V32CC)/inc/*/*)) $(wildcard $(V32AS)/lib/*) $(if $(filter lua,$(LANGS)),$(V32LUA)/doc/API.md $(wildcard $(V32LUA)/lib/*)) \
    $(if $(filter cs,$(LANGS)),$(wildcard $(V32CSHARP)/lib/v32csharp/*)) $(if $(filter cpp,$(LANGS)),$(wildcard $(V32CXX)/v32/* $(V32CXX)/libc/*)) $(if $(filter bas,$(LANGS)),$(wildcard $(V32BASIC)/lib/V32BASIC/*)) \
    tools/luawords.py tools/basicwords.py $(I)/langs | $(I)
	rm -rf $(I)/sdk && mkdir -p $(I)/sdk/lib
	cp -R $(V32AS)/lib $(I)/sdk/aslib
	$(if $(CLIKE),cp -R $(V32CC)/inc $(I)/sdk/include && cp $(filter-out %-std.v32a $(wildcard $(V32CC)/bin/lib/libc-v32nix*),$(wildcard $(V32CC)/bin/lib/*.v32a)) $(I)/sdk/lib)
	$(if $(filter lua,$(LANGS)),cp -R $(V32LUA)/lib $(I)/sdk/lua && python3 -I tools/luawords.py $(V32LUA)/doc/API.md > $(I)/sdk/lua/words.json)
	$(if $(filter cs,$(LANGS)),cp -R $(V32CSHARP)/lib/v32csharp $(I)/sdk/cs)
	$(if $(filter cpp,$(LANGS)),mkdir $(I)/sdk/cxx && cp -R $(V32CXX)/v32 $(V32CXX)/libc $(I)/sdk/cxx/)
	$(if $(filter bas,$(LANGS)),cp -R $(V32BASIC)/lib/V32BASIC $(I)/sdk/basic && python3 -I tools/basicwords.py $(V32BASIC)/docs/USAGE.md > $(I)/sdk/basic/words.json)
	touch $@
$(I):
	mkdir -p $@

# the library: v32sim's own makefile knows its parts, and what has changed
.PHONY: FORCE
$(DEVS:%=$(N)/%): $(N)/$(CORE) ;
$(DEVS:%=$(W)/%): $(W)/$(CORE) ;
$(N)/$(CORE): FORCE
	@$(MAKE) --no-print-directory -s -C $(V32SIM) core CC="$(CC)" OPT="$(OPT)" LIBDIR=$(CURDIR)/$(N)/lib
$(W)/$(CORE): FORCE
	@$(MAKE) --no-print-directory -s -C $(V32SIM) core CC="$(EMCC)" AR="$(EMAR)" OPT="$(OPT)" CORE_CFLAGS="-mno-nontrapping-fptoint -msimd128" LIBDIR=$(CURDIR)/$(W)/lib

define rules
$(1)/headless.o $(1)/devices.o $(1)/lang.o $(1)/built.o: $(1)/%.o: host/%.c $(DEPH) | $(1)
	$(2) $(3) -Wall -Wno-pointer-sign $(INC) -c $$< -o $$@
$(1):
	mkdir -p $$@
endef
$(eval $(call rules,$(N),$$(CC),$(CFLAGS_)))
$(eval $(call rules,$(W),$$(EMCC),$(WEBC)))

$(N)/main.o $(N)/panel.o $(N)/console.o $(N)/text.o $(N)/trace.o $(N)/files.o $(N)/menu.o $(N)/serve.o: $(N)/%.o: host/%.c $(DEPH) | $(N)
	$(CC) $(CFLAGS_) -DVIRCON32_ROOT='"$(VIRCON32)"' -DV32EMU_DATA='"$(SHARED)"' -Wall -Wno-pointer-sign $(INC) $(SDLC) -c $< -o $@
$(W)/main.o $(W)/panel.o $(W)/console.o $(W)/text.o $(W)/trace.o: $(W)/%.o: host/%.c $(DEPH) $(SDLWEBLIB) | $(W)
	$(EMCC) $(WEBC) -Wall -Wno-pointer-sign $(INC) -I$(SDL3_WEB)/include -c $< -o $@

# the test scripts, on the native build and (WEB=1) the WebAssembly one. V32SIM_BUILT: a v32sim tree with bin/v32sim;
# ORACLE: what v32sim's tools/oracle/build.sh made; BASELINE: what tests/baseline.sh made (its carts are not included);
# V32IO: the v32io project, and TC: a folder with compile, assemble, packrom and include/ to build its test cartridges
V32SIM_BUILT ?= $(V32SIM)
RUN     = $(if $(WEB),$(NODE) $(W)/v32emu-headless.js,./$(N)/v32emu-headless)
# make test alone: the short test, which needs nothing else. make test ORACLE=DIR ...: everything
test: smoke $(if $(ORACLE),test-all)
smoke: $(if $(WEB),web-headless,headless)
	sh tests/smoke.sh $(V32SIM)/bios/StubBios.v32 $(if $(WEB),$(RUN),./$(N)/v32emu-headless$(EXE))
test-all: $(if $(WEB),web-headless,headless)
	@test -n "$(ORACLE)" || { echo "make test-all ORACLE=DIR [V32SIM_BUILT=DIR] [BASELINE=DIR] [V32IO=DIR TC=DIR] [WEB=1]"; exit 2; }
	bash tests/cpu.sh $(V32SIM_BUILT) $(ORACLE) -- $(RUN)
	bash tests/gpu.sh $(V32SIM_BUILT) $(ORACLE) -- $(RUN)
	bash tests/trace.sh $(V32SIM_BUILT) -- $(RUN)
	$(if $(TC),$(if $(BASELINE),bash tests/debug.sh $(V32SIM_BUILT) $(TC) $(BASELINE) -- $(RUN)))
	$(if $(V32IO),bash tests/v32io.sh $(TC) $(V32IO) $(V32SIM) -- $(RUN))
	$(if $(BASELINE),bash tests/compare.sh $(BASELINE) -- $(RUN) --paint)
	$(if $(BASELINE),bash tests/compare.sh $(BASELINE) -- $(RUN) --paint --late-cart=@100)

# What `make` has built, copied. Nothing is built here, so `sudo make sysinstall` leaves no files of root in the tree.
#   make install       for you: the programs to ~/bin/bin.$(ARCH) if there is one, else ~/bin; the data to $(USRLIB) (~/.local/lib/v32emu)
#   make sysinstall    for everyone: the programs to $(PREFIX)/bin, the data to $(VROOT)/v32emu (/usr/local/Vircon32/v32tools/v32emu). PREFIX=/opt/x: elsewhere;
#                      DESTDIR=/tmp/pkg: for making a package
# The data: StubBios.v32, used if there is no StandardBios.v32; the documents and the tutorial; v32page.py; and web/, if `make web` or `make ide` has made it.
# What players have (~/.local/v32emu: cards, states, settings) is theirs: no rule here touches it.
DATA = install -d $(1) && install -m 644 $(V32SIM)/bios/StubBios.v32 README*.md CHANGES.md $(1)/ && rm -rf $(1)/docs $(1)/tutorial $(1)/web $(1)/tools && \
	cp -R docs tutorial $(1)/ && install -d $(1)/tools && install -m 755 tools/v32page.py $(1)/tools/ && \
	if [ -f $(W)/embed.js ]; then install -d $(1)/web && for f in $(W)/*.html $(W)/embed.js $(W)/ide.js $(W)/media.js; do if [ -f $$f ]; then install -m 644 $$f $(1)/web/; fi; done; \
	    if [ -d $(W)/library ]; then cp -R $(W)/library $(1)/web/; fi; fi && \
	chmod -R a+rX $(1)
PROGRAMS = $(wildcard $(N)/v32emu$(EXE) $(N)/v32store) $(N)/v32emu-headless$(EXE)
HERE = $(if $(wildcard $(HOME)/bin/bin.$(ARCH)),$(HOME)/bin/bin.$(ARCH),$(HOME)/bin)
built:
	@test -x $(N)/v32emu-headless$(EXE) || { echo "run make first (with the same options)"; exit 2; }
	@test -x $(N)/v32emu$(EXE) || echo "note: only v32emu-headless: v32emu was not built (no SDL3)"
	@test -f $(V32SIM)/bios/StubBios.v32 || { echo "no v32sim at V32SIM=$(V32SIM) (git submodule update --init)"; exit 2; }
install: built
	install -d $(HERE) && install -m 755 $(PROGRAMS) $(HERE)/
	@$(call DATA,$(USRLIB))
	@echo "Installed v32emu and v32emu-headless in $(HERE), the data in $(USRLIB)"
uninstall:
	rm -f $(HERE)/v32emu $(HERE)/v32emu-headless $(HERE)/v32store
	rm -rf $(USRLIB)
sysinstall: built
	install -d $(DESTDIR)$(PREFIX)/bin && install -m 755 $(PROGRAMS) $(DESTDIR)$(PREFIX)/bin/
	@$(call DATA,$(DESTDIR)$(VROOT)/v32emu)
	@echo "Installed v32emu and v32emu-headless in $(DESTDIR)$(PREFIX)/bin, the data in $(DESTDIR)$(VROOT)/v32emu"
# on a web server that needs the IDE's store and no emulator: sudo make store-install. Settings that are there already stay
store-install:
	@test -x $(N)/v32store || { echo "run make store first"; exit 2; }
	install -d $(DESTDIR)$(PREFIX)/bin $(DESTDIR)$(dir $(STORECONF)) && install -m 755 $(N)/v32store $(DESTDIR)$(PREFIX)/bin/
	@test -f $(DESTDIR)$(STORECONF) || install -m 644 server/v32store.conf $(DESTDIR)$(STORECONF)
	@echo "Installed $(DESTDIR)$(PREFIX)/bin/v32store; its settings are in $(DESTDIR)$(STORECONF)"
sysuninstall:
	rm -f $(DESTDIR)$(PREFIX)/bin/v32emu $(DESTDIR)$(PREFIX)/bin/v32emu-headless $(DESTDIR)$(PREFIX)/bin/v32store
	rm -rf $(DESTDIR)$(VROOT)/v32emu

# Packages, as the release workflow makes them. make dist: what `make` has built, for this system, laid out as the other v32 tools' are, to be unpacked into Vircon32/v32tools/. make dist-web: what `make web ide` has built
# and the tutorials (V32REF=), a folder for a web server. DISTNAME=: another name; SDL_LICENSE=FILE: goes along when SDL3 is inside the program
OS_      = $(if $(WIN),windows,$(patsubst Darwin,macos,$(patsubst Linux,linux,$(patsubst OpenBSD,openbsd,$(patsubst Haiku,haiku,$(shell uname -s))))))
ARCH_    = $(patsubst amd64,x86_64,$(patsubst aarch64,arm64,$(shell $(CC) -dumpmachine | cut -d- -f1)))
DISTNAME ?= v32emu-$(VERSION_NOW)-$(OS_)-$(ARCH_)
STRIP    ?= $(if $(filter %-gcc,$(CC)),$(CC:%gcc=%strip),strip)
SDL_LICENSE ?= $(wildcard $(SDL3)/share/licenses/SDL3/LICENSE.txt)
# for v32emu --ide: the folder with embed.js, ide.js and library/. What `make web ide` made, or an unpacked v32emu-VERSION-web.zip
WEBFILES ?= $(W)
D = build/dist/$(DISTNAME)
DOCS_ = cp README*.md CHANGES.md $(1)/ && cp -R docs tutorial $(1)/
dist: built
	@test -x $(N)/v32emu$(EXE) || { echo "make dist: v32emu was not built (no SDL3)"; exit 2; }
	rm -rf $(D) build/dist/$(DISTNAME).zip && mkdir -p $(D)/library/v32emu/tools $(D)/docs/v32emu
	cp $(PROGRAMS) $(D)/ && $(STRIP) $(D)/v32emu$(EXE) $(D)/v32emu-headless$(EXE)
	cp $(V32SIM)/bios/StubBios.v32 $(D)/library/v32emu/ && cp tools/v32page.py $(D)/library/v32emu/tools/
	$(call DOCS_,$(D)/docs/v32emu) && cp LICENSE $(D)/docs/v32emu/ && cp LICENSE $(D)/
	@if [ -f $(WEBFILES)/ide.js ]; then echo "with the IDE of $(WEBFILES)"; mkdir -p $(D)/library/v32emu/web && cp $(WEBFILES)/index.html $(WEBFILES)/embed.js $(WEBFILES)/ide.js $(D)/library/v32emu/web/ && \
	    if [ -f $(WEBFILES)/media.js ]; then cp $(WEBFILES)/media.js $(D)/library/v32emu/web/; fi && if [ -d $(WEBFILES)/library ]; then cp -R $(WEBFILES)/library $(D)/library/v32emu/web/; fi; \
	    else echo "make dist: without the IDE (no ide.js in $(WEBFILES))"; fi
	$(if $(SDL_LICENSE),cp "$(SDL_LICENSE)" $(D)/docs/v32emu/LICENSE-SDL3.txt)
	cd $(D) && zip -qr ../$(DISTNAME).zip .
	@echo "wrote build/dist/$(DISTNAME).zip"
WEBNAME  ?= v32emu-$(VERSION_NOW)-web
dist-web:
	@test -f $(W)/embed.js -a -f $(W)/ide.js || { echo "run make web ide first (V32REF=../v32ref: with the tutorials)"; exit 2; }
	rm -rf build/dist/$(WEBNAME) build/dist/$(WEBNAME).zip && mkdir -p build/dist/$(WEBNAME)/docs
	cp $(W)/*.html $(W)/embed.js $(W)/ide.js $(wildcard $(W)/media.js) tools/v32page.py LICENSE build/dist/$(WEBNAME)/ && cp docs/WEB*.md docs/IDE*.md docs/STORE*.md build/dist/$(WEBNAME)/docs/
	mkdir -p build/dist/$(WEBNAME)/server build/dist/$(WEBNAME)/host && cp server/* build/dist/$(WEBNAME)/server/ && cp host/version.h build/dist/$(WEBNAME)/host/
	if [ -d $(W)/library ]; then cp -R $(W)/library build/dist/$(WEBNAME)/; fi
	cd build/dist && zip -qr $(WEBNAME).zip $(WEBNAME)
	@echo "wrote build/dist/$(WEBNAME).zip"

# make release-build: this system's package as release-builds.yml makes it, start to end, tried out; into build/dist. make release-upload: into that release on GitHub, with its checksum.
# See tools/release-build.sh, tools/release-upload.sh and docs/BUILD.md. On a Mac, MAC_ARCH=x86_64 or arm64 makes the one for the other kind
# TARGET="windows-x86_64 linux-arm64", or all: packages for other systems, compiled here by Zig (tools/cross.sh, docs/BUILD.md). ZIG="python3 -m ziglang": if zig is not on the PATH
TARGET ?=
TARGETS = $(if $(filter all,$(TARGET)),windows-x86_64 windows-arm64 linux-x86_64 linux-arm64 linux-armv7-rpi,$(TARGET))
release-build:
ifneq ($(TARGET),)
	@set -e; for t in $(TARGETS); do $(MAKE) --no-print-directory release-build TARGET= CROSS=$$t; done
else
	@CROSS="$(CROSS)" ZIG="$(ZIG)" GLIBC="$(GLIBC)" MAKE="$(MAKE)" CC="$(CC)" V32SIM="$(V32SIM)" V32REF="$(or $(V32REF),$(wildcard $(call beside,v32ref)))" MAC_ARCH="$(MAC_ARCH)" EXE="$(EXE)" \
	    WEBFILES="$(if $(filter-out undefined file,$(origin WEBFILES)),$(WEBFILES))" DISTNAME="$(if $(filter-out undefined file,$(origin DISTNAME)),$(DISTNAME))" WITHOUT_IDE="$(WITHOUT_IDE)" sh tools/release-build.sh
endif
# make dist-all: every package that this computer can make, the web pages and the IDE included; on a Mac those for macOS, Windows and Linux. TARGETS="web windows-x86_64": only these. See tools/dist-all.sh
dist-all:
	@ZIG="$(ZIG)" GLIBC="$(GLIBC)" MAKE="$(MAKE)" V32SIM="$(V32SIM)" V32REF="$(or $(V32REF),$(wildcard $(call beside,v32ref)))" SDL3_WEB="$(SDL3_WEB)" WITHOUT_IDE="$(WITHOUT_IDE)" \
	    WEBFILES="$(if $(filter-out undefined file,$(origin WEBFILES)),$(WEBFILES))" TARGETS="$(if $(filter command environment,$(firstword $(origin TARGETS))),$(TARGETS))" sh tools/dist-all.sh
release-upload:
	@sh tools/release-upload.sh $(FILES)

# make version: show it; make version VERSION=YYYYMMDD-dev: set it
VERSION_NOW = $(shell sed -n 's/.*VERSION "\(.*\)".*/\1/p' host/version.h)
version:
	$(if $(filter command line,$(origin VERSION)),@echo '#define VERSION "$(VERSION)"' > host/version.h; echo "v32emu $(VERSION)",@echo "v32emu $(VERSION_NOW)")

# the translations: each text of the pages and the program in each language, and each .md file beside its .es.md and .fr.md
langcheck:
	python3 -I tools/lang.py check
	python3 -I tools/checki18n.py
	python3 -I tools/checklinks.py

ARCHIVE = ../v32emu-project-$(shell echo $(VERSION_NOW) | cut -c1-8).zip
# The packages in build/dist (and what `make web ide` has made) go beside the archive first (tools/keep-dists.sh), then `clean` deletes build/ and the older archives.
# Named together with what makes packages (make -j dist-all archive), it waits for that
archive: | $(filter all web ide dist dist-web dist-all release-build,$(MAKECMDGOALS))
	@MAKE="$(MAKE)" sh tools/keep-dists.sh
	@$(MAKE) --no-print-directory clean
	@zip -qr $(ARCHIVE) * $(wildcard .gitignore .github) -x 'v32sim/*' '*.zip' '*.patch' '*~' '*/__pycache__/*' '*/__pycache__/'
	@echo "wrote $(ARCHIVE)"

# and the archives of earlier days, which bear a date of eight digits and nothing else; one with a word of its own behind the date stays
clean:
	rm -rf build tests/build
	rm -f ../v32emu-project-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9].zip

.PHONY: ide-pages ide-tools dist-all release-build release-upload smoke test-all dist dist-web built install uninstall sysinstall sysuninstall ide all headless store store-install web web-headless test langcheck version archive clean
