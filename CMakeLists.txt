# ----------------------------------------------------------------------------
#   CMake build for v32emu, the Vircon32 emulator for the desktop and the web
#
#   An alternative to the base Makefile, which keeps working as before; the
#   two share no build products. Out of tree:
#
#       cmake -S . -B build/cmake            (MSYS2: -G Ninja or -G "MSYS Makefiles")
#       cmake --build build/cmake
#       ctest --test-dir build/cmake
#       cmake --install build/cmake          (may need sudo / an elevated shell)
#
#   Compiled here: v32emu and v32emu-headless, with v32sim's core. What the
#   web build and the packages take (Emscripten, eight compilers, Python) is
#   the Makefile's: the targets web, ide, sdl3-web and release-build call it.
#
#   -DV32SIM_DIR=DIR          v32sim's sources. Default: v32sim/ in here, else
#                             ../v32sim, ../v32sim.git, ../v32sim-project
#   -DCMAKE_PREFIX_PATH=DIR   an SDL3 that is not where the system has its own
#                             (tools/sdl3-native.sh makes a static one)
#   -DV32EMU_DESKTOP=OFF      only v32emu-headless, which needs no SDL3
# ----------------------------------------------------------------------------

cmake_minimum_required(VERSION 3.16...3.31)

if(CMAKE_SOURCE_DIR STREQUAL CMAKE_BINARY_DIR)
    message(FATAL_ERROR
        "v32emu: in-source CMake builds are not supported -- they would "
        "overwrite the base Makefile. Build in a separate directory:\n"
        "    cmake -S . -B build/cmake\n"
        "First remove the CMakeCache.txt and CMakeFiles/ just created here.")
endif()

if(NOT CMAKE_BUILD_TYPE AND NOT CMAKE_CONFIGURATION_TYPES)
    set(CMAKE_BUILD_TYPE Release CACHE STRING
        "Choose the type of build (Debug, Release, RelWithDebInfo, MinSizeRel)" FORCE)
endif()

# ----------------------------------------------------------------------------
#   VERSION (single source: host/version.h)
# ----------------------------------------------------------------------------

file(STRINGS "${CMAKE_CURRENT_SOURCE_DIR}/host/version.h" V32EMU_VERSION_LINE
     REGEX "^#define[ \t]+VERSION[ \t]+\"[^\"]*\"")
string(REGEX REPLACE "^#define[ \t]+VERSION[ \t]+\"([^\"]*)\".*" "\\1"
       V32EMU_VERSION "${V32EMU_VERSION_LINE}")
if(NOT V32EMU_VERSION)
    message(FATAL_ERROR "v32emu: could not read VERSION from host/version.h")
endif()
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS
             "${CMAKE_CURRENT_SOURCE_DIR}/host/version.h")
if(V32EMU_VERSION MATCHES "^([0-9][0-9][0-9][0-9])([0-9][0-9])([0-9][0-9])")
    set(V32EMU_NUMERIC_VERSION "${CMAKE_MATCH_1}.${CMAKE_MATCH_2}.${CMAKE_MATCH_3}")
    set(V32EMU_VERSION_DAY "VERSION_Y=${CMAKE_MATCH_1};VERSION_M=${CMAKE_MATCH_2};VERSION_D=${CMAKE_MATCH_3}")
    string(REPLACE "=0" "=" V32EMU_VERSION_DAY "${V32EMU_VERSION_DAY}")
else()
    set(V32EMU_VERSION_DAY "VERSION_Y=0;VERSION_M=0;VERSION_D=0")
    set(V32EMU_NUMERIC_VERSION "0.0.0")
endif()

project(v32emu
        VERSION ${V32EMU_NUMERIC_VERSION}
        DESCRIPTION "Vircon32 emulator for the desktop and the web browser"
        HOMEPAGE_URL "https://github.com/wedge1020/v32emu"
        LANGUAGES C)

if(EMSCRIPTEN)
    message(FATAL_ERROR "v32emu: the web build is the Makefile's: make sdl3-web (once), make web ide")
endif()
if(MSVC)
    message(FATAL_ERROR "v32emu: v32sim's core needs GCC or Clang. On Windows, build with MSYS2 (docs/BUILD.md)")
endif()

# ----------------------------------------------------------------------------
#   v32sim: the console, its devices and its debugger
# ----------------------------------------------------------------------------

set(V32SIM_DIR "" CACHE PATH "v32sim's sources (empty: v32sim/ in here, or beside this folder)")
set(V32SIM "${V32SIM_DIR}")
if(NOT V32SIM)
    foreach(_d v32sim ../v32sim ../v32sim.git ../v32sim-project)
        if(EXISTS "${CMAKE_CURRENT_SOURCE_DIR}/${_d}/core/v32core.h")
            get_filename_component(V32SIM "${CMAKE_CURRENT_SOURCE_DIR}/${_d}" ABSOLUTE)
            break()
        endif()
    endforeach()
endif()
if(NOT EXISTS "${V32SIM}/core/v32core.h")
    message(FATAL_ERROR
        "v32emu: v32sim's sources (20261226 or later, with core/) are needed. "
        "git submodule update --init (the submodule v32sim/), or clone them beside this folder (tools/fetch.sh v32sim), "
        "or name them: -DV32SIM_DIR=DIR")
endif()

# As v32sim's Makefile (`make core`) and this one compile it. -O2, not CMake's -O3, and no contraction of floating-point
# operations: pictures, sound and memory have to come out the same everywhere, to the last bit.
string(REPLACE "-O3" "-O2" CMAKE_C_FLAGS_RELEASE "${CMAKE_C_FLAGS_RELEASE}")
string(REPLACE "-DNDEBUG" "" CMAKE_C_FLAGS_RELEASE "${CMAKE_C_FLAGS_RELEASE}")
set(CMAKE_C_STANDARD 17)
set(CMAKE_C_EXTENSIONS ON)
add_compile_options(-funsigned-char -ffp-contract=off -fwrapv -fno-strict-aliasing)

file(GLOB _core CONFIGURE_DEPENDS "${V32SIM}/core/*.c")
list(FILTER _core EXCLUDE REGEX "/hooks_none\\.c$")
# the hooks that a program does not define: one object for each group, or a program would get two of some
file(STRINGS "${V32SIM}/Makefile" _hooks REGEX "^HOOKGROUPS[ \t]*=")
string(REGEX REPLACE "^HOOKGROUPS[ \t]*=[ \t]*" "" _hooks "${_hooks}")
separate_arguments(_hooks)
if(NOT _hooks)
    message(FATAL_ERROR "v32emu: no HOOKGROUPS in ${V32SIM}/Makefile")
endif()
set(_v32sim_options -w -include "${V32SIM}/inc/simout.h")
set(_v32sim_inc "${V32SIM}/inc" "${V32SIM}/core")
set(_none)
foreach(_g IN LISTS _hooks)
    set(_f "${CMAKE_CURRENT_BINARY_DIR}/hooks/none_${_g}.c")
    file(GENERATE OUTPUT "${_f}" CONTENT "#define HOOKS_${_g}\n#include \"${V32SIM}/core/hooks_none.c\"\n")
    list(APPEND _none "${_f}")
endforeach()
add_library(v32core STATIC ${_core} ${_none})

file(GLOB _dev CONFIGURE_DEPENDS "${V32SIM}/devices/*.c")
add_library(v32devices STATIC ${_dev})

# the debugger: src/ without what is about being a program in a terminal, and two grammars. Without flex and bison: the ones that come with v32sim
file(GLOB _dbg CONFIGURE_DEPENDS "${V32SIM}/src/*.c")
list(FILTER _dbg EXCLUDE REGEX "/(main|args|pace|v32io|signal)\\.c$")
set(_gen "${CMAKE_CURRENT_BINARY_DIR}/gen")
file(MAKE_DIRECTORY "${_gen}")
find_program(V32EMU_FLEX flex)
find_program(V32EMU_BISON bison)
if(V32EMU_FLEX AND V32EMU_BISON)
    foreach(_p "" asm_)
        set(_yopt)
        set(_lopt)
        if(_p)
            set(_yopt -p asm)
            set(_lopt -P asm)
        endif()
        add_custom_command(OUTPUT "${_gen}/${_p}parser.c" "${_gen}/${_p}parser.h"
            COMMAND "${V32EMU_BISON}" ${_yopt} "--defines=${_gen}/${_p}parser.h" -o "${_gen}/${_p}parser.c" "${V32SIM}/src/${_p}parser.y"
            DEPENDS "${V32SIM}/src/${_p}parser.y" VERBATIM)
        add_custom_command(OUTPUT "${_gen}/${_p}lexer.c"
            COMMAND "${V32EMU_FLEX}" ${_lopt} -o "${_gen}/${_p}lexer.c" "${V32SIM}/src/${_p}lexer.l"
            DEPENDS "${V32SIM}/src/${_p}lexer.l" "${_gen}/${_p}parser.h" VERBATIM)
    endforeach()
else()
    foreach(_f lexer.c parser.c parser.h asm_lexer.c asm_parser.c asm_parser.h)
        configure_file("${V32SIM}/gen/${_f}" "${_gen}/${_f}" COPYONLY)
    endforeach()
endif()
add_library(v32debug STATIC ${_dbg} "${_gen}/lexer.c" "${_gen}/parser.c" "${_gen}/asm_lexer.c" "${_gen}/asm_parser.c"
                            "${_gen}/parser.h" "${_gen}/asm_parser.h")
target_compile_definitions(v32debug PRIVATE V32_DEBUGLIB V32_NO_READLINE YY_NO_UNISTD_H)
target_include_directories(v32debug PRIVATE "${_gen}")

foreach(_l v32core v32devices v32debug)
    target_compile_options(${_l} PRIVATE ${_v32sim_options})
    target_include_directories(${_l} PRIVATE ${_v32sim_inc})
endforeach()
target_include_directories(v32core INTERFACE ${_v32sim_inc})
target_link_libraries(v32devices PUBLIC v32core)
target_link_libraries(v32debug PUBLIC v32devices v32core)
if(WIN32)
    target_link_libraries(v32core PUBLIC ws2_32 pthread)
endif()
if(NOT APPLE AND NOT WIN32)
    target_link_libraries(v32core PUBLIC m)
endif()

# ----------------------------------------------------------------------------
#   INSTALL LOCATIONS
# ----------------------------------------------------------------------------

# On Windows <Program Files>/Vircon32/v32tools, as the other tools and the release packages; elsewhere PREFIX/bin and
# PREFIX/Vircon32/v32tools/v32emu, as `make sysinstall`. An explicit CMAKE_INSTALL_PREFIX wins. v32emu finds its data beside itself
# in either layout, so `cmake --install --prefix` may name another place later.
if(WIN32 AND CMAKE_INSTALL_PREFIX_INITIALIZED_TO_DEFAULT)
    get_filename_component(_name "${CMAKE_INSTALL_PREFIX}" NAME)
    get_filename_component(_programs "${CMAKE_INSTALL_PREFIX}" DIRECTORY)
    if(_name STREQUAL PROJECT_NAME)
        set(CMAKE_INSTALL_PREFIX "${_programs}/Vircon32" CACHE PATH
            "Install path prefix, prepended onto install directories." FORCE)
    endif()
endif()
include(GNUInstallDirs)
if(WIN32)
    set(_bindir "v32tools")
    set(_datadir "v32tools/library/v32emu")
    set(VIRCON32_ROOT "C:/Program Files/Vircon32" CACHE STRING "Where the stock emulator is, for its BIOS")
else()
    set(_bindir "${CMAKE_INSTALL_BINDIR}")
    set(_datadir "Vircon32/v32tools/v32emu")
    set(VIRCON32_ROOT "${CMAKE_INSTALL_PREFIX}/Vircon32" CACHE STRING "Where the stock emulator is, for its BIOS")
endif()
set(V32EMU_INSTALL_BINDIR "${_bindir}" CACHE STRING "Where the programs are installed (relative to CMAKE_INSTALL_PREFIX)")
set(V32EMU_INSTALL_DATADIR "${_datadir}" CACHE STRING "Where the data is installed (relative to CMAKE_INSTALL_PREFIX)")

# ----------------------------------------------------------------------------
#   THE PROGRAMS
# ----------------------------------------------------------------------------

add_executable(v32emu-headless host/headless.c host/devices.c host/lang.c host/built.c)
target_link_libraries(v32emu-headless PRIVATE v32debug)
set(_programs v32emu-headless)

option(V32EMU_DESKTOP "Build v32emu itself, which needs SDL3" ON)
set(V32EMU_HAVE_SDL "no")
if(V32EMU_DESKTOP)
    find_package(SDL3 3.2 CONFIG QUIET)
    if(WIN32 AND TARGET SDL3::SDL3-static)     # MSYS2 has both: the one that goes inside, so that no DLL is needed beside the program
        set(V32EMU_HAVE_SDL "${SDL3_VERSION}")
        set(_sdl SDL3::SDL3-static)
    elseif(TARGET SDL3::SDL3)
        set(V32EMU_HAVE_SDL "${SDL3_VERSION}")
        set(_sdl SDL3::SDL3)
    else()
        find_package(PkgConfig QUIET)
        if(PkgConfig_FOUND)
            pkg_check_modules(V32EMU_SDL QUIET IMPORTED_TARGET sdl3>=3.2)
            if(V32EMU_SDL_FOUND)
                set(V32EMU_HAVE_SDL "${V32EMU_SDL_VERSION}")
                set(_sdl PkgConfig::V32EMU_SDL)
            endif()
        endif()
    endif()
    if(NOT _sdl)
        message(WARNING "v32emu: no SDL3, so only v32emu-headless is built. Install it, or make one and name it: "
                        "tools/sdl3-native.sh, -DCMAKE_PREFIX_PATH=PREFIX (docs/BUILD.md)")
    endif()
endif()
if(_sdl)
    add_executable(v32emu host/main.c host/devices.c host/panel.c host/console.c host/text.c host/trace.c host/lang.c host/built.c
                          host/files.c host/menu.c host/serve.c)
    target_compile_definitions(v32emu PRIVATE
        "VIRCON32_ROOT=\"${VIRCON32_ROOT}\""
        "V32EMU_DATA=\"${CMAKE_INSTALL_PREFIX}/${V32EMU_INSTALL_DATADIR}\"")
    target_link_libraries(v32emu PRIVATE v32debug ${_sdl})
    list(APPEND _programs v32emu)
    if(WIN32)
        set_target_properties(v32emu PROPERTIES WIN32_EXECUTABLE ON)
    endif()
endif()
foreach(_p IN LISTS _programs)
    target_compile_options(${_p} PRIVATE -Wall -Wno-pointer-sign)
    if(WIN32)
        target_link_options(${_p} PRIVATE -static)
    endif()
endforeach()
if(WIN32)       # an icon, the version, and a manifest that makes paths UTF-8
    enable_language(RC)
    foreach(_p IN LISTS _programs)
        target_sources(${_p} PRIVATE host/windows/v32emu.rc)
    endforeach()
    set_source_files_properties(host/windows/v32emu.rc PROPERTIES
        COMPILE_DEFINITIONS "${V32EMU_VERSION_DAY}"
        INCLUDE_DIRECTORIES "${CMAKE_CURRENT_SOURCE_DIR}/host/windows"
        OBJECT_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/host/windows/v32emu.ico;${CMAKE_CURRENT_SOURCE_DIR}/host/windows/v32emu.manifest")
endif()

# ----------------------------------------------------------------------------
#   INSTALL, UNINSTALL
# ----------------------------------------------------------------------------

# On Windows the DLLs the programs load from the toolchain (none when they are
# linked -static) are installed beside them: cmake/V32WindowsRuntime.cmake.
# CMake does not do this when cross-compiling (from Linux, say).
if(WIN32 AND NOT CMAKE_CROSSCOMPILING)
    include("${CMAKE_CURRENT_SOURCE_DIR}/cmake/V32WindowsRuntime.cmake")
    install(TARGETS ${_programs}
            RUNTIME_DEPENDENCIES ${V32_WINDOWS_RUNTIME_OPTIONS}
            RUNTIME DESTINATION "${V32EMU_INSTALL_BINDIR}")
else()
    install(TARGETS ${_programs} RUNTIME DESTINATION "${V32EMU_INSTALL_BINDIR}")
endif()
install(FILES "${V32SIM}/bios/StubBios.v32" README.md README.es.md README.fr.md CHANGES.md LICENSE
        DESTINATION "${V32EMU_INSTALL_DATADIR}")
install(DIRECTORY docs tutorial DESTINATION "${V32EMU_INSTALL_DATADIR}")
install(PROGRAMS tools/v32page.py DESTINATION "${V32EMU_INSTALL_DATADIR}/tools")
# the pages, for v32emu --ide, if `make web ide` (or the target ide) has made them by the time of the install
foreach(_f index.html ide.html v32emu.html v32ide.html embed.js ide.js media.js)
    install(FILES "${CMAKE_CURRENT_SOURCE_DIR}/build/web/${_f}" DESTINATION "${V32EMU_INSTALL_DATADIR}/web" OPTIONAL)
endforeach()
install(DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}/build/web/library" DESTINATION "${V32EMU_INSTALL_DATADIR}/web" OPTIONAL)

if(NOT TARGET uninstall)
    configure_file("${CMAKE_CURRENT_SOURCE_DIR}/cmake/cmake_uninstall.cmake.in"
                   "${CMAKE_CURRENT_BINARY_DIR}/cmake_uninstall.cmake" @ONLY)
    add_custom_target(uninstall
        COMMAND "${CMAKE_COMMAND}" -P "${CMAKE_CURRENT_BINARY_DIR}/cmake_uninstall.cmake"
        COMMENT "Uninstalling v32emu")
endif()

# ----------------------------------------------------------------------------
#   TESTS (ctest): the short ones, which need nothing else
# ----------------------------------------------------------------------------

include(CTest)
find_program(V32EMU_SH NAMES sh bash)
if(BUILD_TESTING AND V32EMU_SH)
    set(_t "${CMAKE_CURRENT_SOURCE_DIR}/tests")
    add_test(NAME smoke COMMAND "${V32EMU_SH}" "${_t}/smoke.sh" "${V32SIM}/bios/StubBios.v32" $<TARGET_FILE:v32emu-headless>)
    if(_sdl)
        add_test(NAME start COMMAND "${V32EMU_SH}" "${_t}/start.sh" "${V32SIM}/bios/StubBios.v32" $<TARGET_FILE:v32emu>)
    endif()
endif()

# ----------------------------------------------------------------------------
#   WHAT THE MAKEFILE DOES: cmake --build build/cmake --target ide
#   -DV32EMU_MAKE_ARGS="V32REF=../v32ref LANGS=c": its options
# ----------------------------------------------------------------------------

find_program(V32EMU_MAKE NAMES gmake make mingw32-make)
set(V32EMU_MAKE_ARGS "" CACHE STRING "Options for the Makefile's targets (web, ide, sdl3-web, release-build)")
separate_arguments(_args NATIVE_COMMAND "${V32EMU_MAKE_ARGS}")
if(V32EMU_MAKE)
    foreach(_m web ide sdl3-web release-build)
        add_custom_target(${_m}
            COMMAND "${CMAKE_COMMAND}" -E env --unset=MAKEFLAGS --unset=MFLAGS "${V32EMU_MAKE}" ${_m} "V32SIM=${V32SIM}" ${_args}
            WORKING_DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}" USES_TERMINAL VERBATIM)
    endforeach()
endif()

message(STATUS "******** v32emu ********")
message(STATUS "Version: ${V32EMU_VERSION}")
message(STATUS "v32sim: ${V32SIM}")
message(STATUS "SDL3: ${V32EMU_HAVE_SDL}")
message(STATUS "Compiler: ${CMAKE_C_COMPILER}")
message(STATUS "Build type: ${CMAKE_BUILD_TYPE}")
message(STATUS "Install prefix: ${CMAKE_INSTALL_PREFIX}")
message(STATUS " * programs -> ${V32EMU_INSTALL_BINDIR}: ${_programs}")
message(STATUS " * data     -> ${V32EMU_INSTALL_DATADIR}")
