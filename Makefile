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
HEAD    = headless.o devices.o
APP     = main.o devices.o panel.o console.o trace.o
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
$(W)/embed.js: web/embed.sh web/page.js web/page.css $(W)/single.js $(V32SIM)/bios/StubBios.v32
	sh web/embed.sh $(W)/single.js $(V32SIM)/bios/StubBios.v32 > $@
$(W)/index.html: web/index.html | $(W)
	cp $< $@
$(W)/v32emu.html: tools/v32page.py $(W)/embed.js
	python3 -I tools/v32page.py --embed $(W)/embed.js -o $@

# the library: v32sim's own makefile knows its parts, and what has changed
.PHONY: FORCE
$(DEVS:%=$(N)/%): $(N)/$(CORE) ;
$(DEVS:%=$(W)/%): $(W)/$(CORE) ;
$(N)/$(CORE): FORCE
	@$(MAKE) --no-print-directory -s -C $(V32SIM) core CC="$(CC)" OPT="$(OPT)" LIBDIR=$(CURDIR)/$(N)/lib
$(W)/$(CORE): FORCE
	@$(MAKE) --no-print-directory -s -C $(V32SIM) core CC="$(EMCC)" AR="$(EMAR)" OPT="$(OPT)" CORE_CFLAGS="-mno-nontrapping-fptoint -msimd128" LIBDIR=$(CURDIR)/$(W)/lib

define rules
$(1)/headless.o $(1)/devices.o: $(1)/%.o: host/%.c $(DEPH) | $(1)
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
	$(if $(TC),$(if $(BASELINE),bash tests/debug.sh $(V32SIM) $(TC) $(BASELINE) -- $(RUN)))
	$(if $(V32IO),bash tests/v32io.sh $(TC) $(V32IO) $(V32SIM) -- $(RUN))
	$(if $(BASELINE),bash tests/compare.sh $(BASELINE) -- $(RUN) --paint)

# make version: show it; make version VERSION=YYYYMMDD-dev: set it
VERSION_NOW = $(shell sed -n 's/.*VERSION "\(.*\)".*/\1/p' host/version.h)
version:
	$(if $(filter command line,$(origin VERSION)),@echo '#define VERSION "$(VERSION)"' > host/version.h; echo "v32emu $(VERSION)",@echo "v32emu $(VERSION_NOW)")

ARCHIVE = ../v32emu-project-$(shell echo $(VERSION_NOW) | cut -c1-8).zip
archive: clean
	@rm -f $(ARCHIVE)
	@zip -qr $(ARCHIVE) * .gitignore -x 'v32sim/*' '*.zip' '*.patch' '*~'
	@echo "wrote $(ARCHIVE)"

clean:
	rm -rf build tests/build

.PHONY: all headless web web-headless test version archive clean
