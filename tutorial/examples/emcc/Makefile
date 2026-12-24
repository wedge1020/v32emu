EMCC  ?= emcc
FLAGS  = -O2 -sMODULARIZE -sEXPORT_NAME=createCrc -sENVIRONMENT=web,node -sALLOW_MEMORY_GROWTH \
         -lidbfs.js -sFORCE_FILESYSTEM \
         -sEXPORTED_FUNCTIONS=_main,_malloc,_free \
         -sEXPORTED_RUNTIME_METHODS=FS,IDBFS,ccall,HEAPU8,addRunDependency,removeRunDependency

crc.js: crc.c Makefile
	$(EMCC) $(FLAGS) -o $@ crc.c

clean:
	rm -f crc.js crc.wasm
.PHONY: clean
