# v32emu: a Vircon32 emulator for the desktop and the web browser, on SDL3.
#   make V32SIM=../v32sim            build/native/v32emu and v32emu-headless
#   make web V32SIM=../v32sim        build/web/: index.html and embed.js for a web server, the same as one file
#                                    (v32emu.html), and v32emu-headless.js for Node. See docs/WEB.md
#   make headless | web-headless     only the test program, which needs no SDL
#   make test V32SIM=... ORACLE=...  see tests/
# SDL3:    found by pkg-config, or SDL3=/its/install/prefix ; for the web SDL3_WEB=/prefix
# V32SIM is a v32sim source tree (20261223 or later): the git submodule v32sim/ if it is there, else ../v32sim.
V32SIM  ?= $(if $(wildcard v32sim/core),v32sim,../v32sim)
OPT     ?= -O2
EMCC    ?= emcc
EMAR    ?= $(EMCC:%emcc=%emar)
NODE    ?= node
SDL3    ?=
SDL3_WEB ?=

# From v32sim, built there as libraries: the console (core/), the v32io and v32dev devices (devices/), and the debugger, with
# the V32TRACE recorder and, for v32emu-headless, scripted input, screenshots and the WAV writer (src/).
CFLAGS_ = --std=gnu18 $(OPT) -funsigned-char -ffp-contract=off -fwrapv -fno-strict-aliasing
INC     = -I$(V32SIM)/inc -I$(V32SIM)/core

N = build/native
W = build/web
HEAD    = headless.o devices.o lang.o
APP     = main.o devices.o panel.o console.o trace.o lang.o
DEPH    = $(wildcard host/*.h $(V32SIM)/inc/*.h $(V32SIM)/core/*.h) Makefile
CORE    = lib/libv32core.a
DEVS    = lib/libv32debug.a lib/libv32devices.a

ifneq ($(SDL3),)
PCPATH   = PKG_CONFIG_PATH=$(SDL3)/lib/pkgconfig:$(SDL3)/lib64/pkgconfig:$(PKG_CONFIG_PATH)
PCSTATIC = --static
endif
SDLC    = $(shell $(PCPATH) pkg-config --cflags sdl3)
SDLL    = $(shell $(PCPATH) pkg-config $(PCSTATIC) --libs sdl3)

all: $(N)/v32emu $(N)/v32emu-headless
headless: $(N)/v32emu-headless
web: $(W)/index.html $(W)/embed.js $(W)/v32emu.html web-headless
web-headless: $(W)/v32emu-headless.js

$(N)/v32emu: $(APP:%=$(N)/%) $(DEVS:%=$(N)/%) $(N)/$(CORE)
	$(CC) -o $@ $^ $(SDLL) -lm
$(N)/v32emu-headless: $(HEAD:%=$(N)/%) $(DEVS:%=$(N)/%) $(N)/$(CORE)
	$(CC) -o $@ $^ -lm

# WebAssembly: a float too large for an integer becomes 0x80000000, as on x86, not the nearest integer
WEBC    = $(CFLAGS_) -mno-nontrapping-fptoint -msimd128
WEBL    = $(OPT) -mno-nontrapping-fptoint -msimd128 -sALLOW_MEMORY_GROWTH -sMAXIMUM_MEMORY=4GB -sINITIAL_MEMORY=64MB -sSTACK_SIZE=1MB

$(W)/v32emu-headless.js: $(HEAD:%=$(W)/%) $(DEVS:%=$(W)/%) $(W)/$(CORE) | web/node.js
	$(EMCC) $(WEBL) -sNODERAWFS -sENVIRONMENT=node -sEXIT_RUNTIME --pre-js web/node.js -o $@ $^
PAGEL   = $(EMCC) $(WEBL) -sENVIRONMENT=web -lidbfs.js -sFORCE_FILESYSTEM -sEXPORTED_RUNTIME_METHODS=FS,IDBFS,ccall,HEAPU8,addRunDependency,removeRunDependency \
	    -sEXPORTED_FUNCTIONS=_main,_malloc,_free
PAGEO   = $(APP:%=$(W)/%) $(DEVS:%=$(W)/%) $(W)/$(CORE)
$(W)/single.js: $(PAGEO)
	$(PAGEL) -sSINGLE_FILE -o $@ $^ $(SDL3_WEB)/lib/libSDL3.a
$(W)/embed.js: web/embed.sh web/page.js web/page.css tools/lang.py lang/lang.js $(wildcard lang/page.*) $(W)/single.js $(V32SIM)/bios/StubBios.v32
	sh web/embed.sh $(W)/single.js $(V32SIM)/bios/StubBios.v32 > $@
$(W)/index.html: web/index.html | $(W)
	cp $< $@
$(W)/v32emu.html: tools/v32page.py $(W)/embed.js
	python3 -I tools/v32page.py --embed $(W)/embed.js -o $@

# The IDE: v32cc, v32as, v32lua, v32cs, v32c++ and V32BASIC in WebAssembly, an editor, and the emulator. ide.js goes beside embed.js; v32ide.html is all in one file.
#   make ide V32CC=../v32cc V32AS=../v32as V32LUA=../v32lua V32CS=../v32cs V32CXX=../v32cxx V32BASIC=../V32BASIC      the projects' trees, 20261220 or later; v32cc and v32as built (make in each)
V32CC  ?= ../v32cc
V32AS  ?= ../v32as
I       = build/ide
TOOLF   = -O2 -w -sMODULARIZE -sINVOKE_RUN=0 -sEXIT_RUNTIME -sEXPORTED_RUNTIME_METHODS=FS,callMain -sALLOW_MEMORY_GROWTH -sENVIRONMENT=worker,node -sSTACK_SIZE=4MB -sINITIAL_MEMORY=32MB
V32LUA ?= ../v32lua
V32CS  ?= ../v32cs
V32CXX ?= ../v32cxx
V32BASIC ?= ../V32BASIC
# MEDIAtoVIRCON, for the rarer kinds of sounds and pictures: build/web/media.js, about 1.4 MB, which a page loads only when a project needs it.
# Optional. FFMPEG_WEB: what tools/ffmpeg-web.sh made
MEDIACONV  ?= ../MEDIAtoVIRCON
FFMPEG_WEB ?=
ide: $(W)/ide.js
$(W)/ide.js: $(I)/v32cc.js $(I)/v32as.js $(I)/v32lua.js $(I)/v32cs.js $(I)/v32cxx.js $(I)/v32basic.js $(I)/v32sound.js $(if $(FFMPEG_WEB),$(I)/v32media.js) $(I)/sdk.made $(W)/embed.js tools/ide.py $(wildcard ide/*) tools/lang.py lang/lang.js $(wildcard lang/ide.*)
	python3 -I tools/ide.py $(I) $(W)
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
$(I)/v32cs.js: $(wildcard $(V32CS)/src/*.c $(V32CS)/inc/*.h) ide/handover.c | $(I)
	@test -f $(V32CS)/src/sema.c || { echo "make ide: no v32cs at V32CS=$(V32CS)"; exit 2; }
	$(EMCC) -std=gnu99 -I$(V32CS)/inc -DV32CS_LIBDIR='"/sdk/cs"' -Dfork=ide_fork -Dexecvp=ide_execvp -Dwaitpid=ide_waitpid $(TOOLF) -sEXPORT_NAME=V32CS -o $@ \
	    $(V32CS)/src/*.c ide/handover.c -lm
$(I)/v32cxx.js: $(wildcard $(V32CXX)/src/*.[cly] $(V32CXX)/inc/*.h) | $(I)
	@test -f $(V32CXX)/src/parser.c -a -f $(V32CXX)/src/lexer.c || { echo "make ide: no v32cxx at V32CXX=$(V32CXX)"; exit 2; }
	$(EMCC) -std=gnu17 -I$(V32CXX)/inc -DV32CXX_INCLUDE_PATH='"/sdk/cxx"' -DV32CXX_SDK_INCLUDE_PATH='"/sdk/include/vircon32"' $(TOOLF) -sEXPORT_NAME=V32CXX -o $@ $(V32CXX)/src/*.c -lm
$(I)/v32basic.js: $(wildcard $(V32BASIC)/src/*.c $(V32BASIC)/inc/*.h) ide/handover.c | $(I)
	@test -f $(V32BASIC)/src/sema.c || { echo "make ide: no V32BASIC at V32BASIC=$(V32BASIC)"; exit 2; }
	$(EMCC) -std=gnu99 -I$(V32BASIC)/inc -DV32BASIC_LIBDIR='"/sdk/basic"' -Dfork=ide_fork -Dexecvp=ide_execvp -Dwaitpid=ide_waitpid $(TOOLF) -sEXPORT_NAME=V32BASIC -o $@ \
	    $(V32BASIC)/src/*.c ide/handover.c -lm
$(I)/v32media.js: $(wildcard $(MEDIACONV)/src/*.c $(MEDIACONV)/inc/*.h) | $(I)
	$(EMCC) -std=gnu11 -I$(MEDIACONV)/inc -I$(FFMPEG_WEB)/include $(TOOLF) -sEXPORT_NAME=V32MEDIA -o $@ $(MEDIACONV)/src/*.c -L$(FFMPEG_WEB)/lib -lavformat -lavcodec -lswscale -lswresample -lavutil -lm
# sound: decoders, and V32SYNTH from v32lua
$(I)/v32sound.js: ide/audio/audio.c $(wildcard ide/audio/*) $(V32LUA)/src/v32synth.c | $(I)
	$(EMCC) -O3 -w -ffp-contract=off -Iide/audio -I$(V32LUA)/inc -sMODULARIZE -sALLOW_MEMORY_GROWTH -sMAXIMUM_MEMORY=2GB -sENVIRONMENT=web,worker,node -sFILESYSTEM=0 -sSTACK_SIZE=1MB \
	    -sEXPORT_NAME=V32SOUND -sEXPORTED_FUNCTIONS=_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8,UTF8ToString -o $@ ide/audio/audio.c $(V32LUA)/src/v32synth.c -lm
$(I)/sdk.made: $(V32CC)/bin/lib/libc.v32a $(wildcard $(V32CC)/inc/* $(V32CC)/inc/*/* $(V32AS)/lib/* $(V32LUA)/lib/* $(V32CS)/lib/v32cs/* $(V32CXX)/v32/* $(V32CXX)/libc/* $(V32BASIC)/lib/V32BASIC/*) $(V32LUA)/doc/API.md tools/luawords.py tools/basicwords.py | $(I)
	rm -rf $(I)/sdk && mkdir -p $(I)/sdk/lib
	cp -R $(V32CC)/inc $(I)/sdk/include && cp -R $(V32AS)/lib $(I)/sdk/aslib && cp $(filter-out %-std.v32a $(wildcard $(V32CC)/bin/lib/libc-v32nix*),$(wildcard $(V32CC)/bin/lib/*.v32a)) $(I)/sdk/lib
	cp -R $(V32LUA)/lib $(I)/sdk/lua && python3 -I tools/luawords.py $(V32LUA)/doc/API.md > $(I)/sdk/lua/words.json
	cp -R $(V32CS)/lib/v32cs $(I)/sdk/cs
	mkdir $(I)/sdk/cxx && cp -R $(V32CXX)/v32 $(V32CXX)/libc $(I)/sdk/cxx/
	cp -R $(V32BASIC)/lib/V32BASIC $(I)/sdk/basic && python3 -I tools/basicwords.py $(V32BASIC)/docs/USAGE.md > $(I)/sdk/basic/words.json && touch $@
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
$(1)/headless.o $(1)/devices.o $(1)/lang.o: $(1)/%.o: host/%.c $(DEPH) | $(1)
	$(2) $(3) -Wall -Wno-pointer-sign $(INC) -c $$< -o $$@
$(1):
	mkdir -p $$@
endef
$(eval $(call rules,$(N),$$(CC),$(CFLAGS_)))
$(eval $(call rules,$(W),$$(EMCC),$(WEBC)))

$(N)/main.o $(N)/panel.o $(N)/console.o $(N)/trace.o: $(N)/%.o: host/%.c $(DEPH) | $(N)
	$(CC) $(CFLAGS_) -Wall -Wno-pointer-sign $(INC) $(SDLC) -c $< -o $@
$(W)/main.o $(W)/panel.o $(W)/console.o $(W)/trace.o: $(W)/%.o: host/%.c $(DEPH) | $(W)
	$(EMCC) $(WEBC) -Wall -Wno-pointer-sign $(INC) -I$(SDL3_WEB)/include -c $< -o $@

# the test scripts, on the native build and (WEB=1) the WebAssembly one. V32SIM_BUILT: a v32sim tree with bin/v32sim;
# ORACLE: what v32sim's tools/oracle/build.sh made; BASELINE: what tests/baseline.sh made (its carts are not included);
# V32IO: the v32io project, and TC: a folder with compile, assemble, packrom and include/ to build its test cartridges
V32SIM_BUILT ?= $(V32SIM)
RUN     = $(if $(WEB),$(NODE) $(W)/v32emu-headless.js,./$(N)/v32emu-headless)
test: $(if $(WEB),web-headless,headless)
	@test -n "$(ORACLE)" || { echo "make test ORACLE=DIR [V32SIM_BUILT=DIR] [BASELINE=DIR] [V32IO=DIR TC=DIR] [WEB=1]"; exit 2; }
	bash tests/cpu.sh $(V32SIM_BUILT) $(ORACLE) -- $(RUN)
	bash tests/gpu.sh $(V32SIM_BUILT) $(ORACLE) -- $(RUN)
	bash tests/trace.sh $(V32SIM_BUILT) -- $(RUN)
	$(if $(TC),$(if $(BASELINE),bash tests/debug.sh $(V32SIM_BUILT) $(TC) $(BASELINE) -- $(RUN)))
	$(if $(V32IO),bash tests/v32io.sh $(TC) $(V32IO) $(V32SIM) -- $(RUN))
	$(if $(BASELINE),bash tests/compare.sh $(BASELINE) -- $(RUN) --paint)
	$(if $(BASELINE),bash tests/compare.sh $(BASELINE) -- $(RUN) --paint --late-cart=@100)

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
archive: clean
	@rm -f $(ARCHIVE)
	@zip -qr $(ARCHIVE) * $(wildcard .gitignore) -x 'v32sim/*' '*.zip' '*.patch' '*~' '*/__pycache__/*' '*/__pycache__/'
	@echo "wrote $(ARCHIVE)"

clean:
	rm -rf build tests/build

.PHONY: ide all headless web web-headless test langcheck version archive clean
