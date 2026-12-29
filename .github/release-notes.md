**v32emu** is a [Vircon32](https://www.vircon32.com) emulator for the desktop and the web browser, on SDL3. Its console is v32sim's, so it behaves as v32sim does, down to the last bit of sound and picture. The web version comes with an IDE that has the v32tools in it.

## What's in it

- **The desktop program**: a menu, controllers that keep their gamepad, save states, a memory card for each cartridge, CPU and GPU load over the picture, turbo, v32io's keyboard, mouse, storage and serial devices, a debug panel, and v32sim's debugger with breakpoints and source lines.
- **The emulator as a web page**, for one cartridge or for any, in one file or from a server.
- **An IDE in the browser** for C, C++, C#, BASIC, Lua and assembly, with v32opt, editors for textures, tile maps, music and sounds, breakpoints, and optional vi keys. Nothing runs on the server.
- **The same IDE from the desktop program**, without a network: `v32emu --ide FOLDER`, or "The IDE, in the browser" in its menu. It works on folders of your disk in every browser, and runs what you build in v32emu's own window too.
- **The tutorials of [v32ref](https://github.com/wedge1020/v32ref) beside the editor**, with 425 example programs that open as projects.
- English, Spanish and French.

## Downloads

| File | For |
| --- | --- |
| `v32emu-@VERSION@-windows-x86_64.zip`, `-windows-arm64.zip` | Windows 10 and later |
| `v32emu-@VERSION@-macos-arm64.zip`, `-macos-x86_64.zip` | macOS 11 and later, Apple silicon and Intel |
| `v32emu-@VERSION@-linux-x86_64.zip`, `-linux-arm64.zip`, `-linux-armv7-rpi.zip` | Linux with glibc 2.36 or later (Debian 12, Ubuntu 23.04, Raspberry Pi OS 12...); arm64 is also the one for a 64-bit Raspberry Pi, armv7-rpi for a 32-bit system on it |
| `v32emu-@VERSION@-openbsd-x86_64.zip`, `-openbsd-arm64.zip` | OpenBSD, with the `sdl3` package |
| `v32emu-@VERSION@-haiku-x86_64.zip` | Haiku R1/beta 5 |
| `v32emu-@VERSION@-web.zip` | a folder for a web server: the emulator, the IDE and the tutorials. `v32emu.html` and `v32ide.html` in it also open from the disk |

Windows on ARM, 32-bit ARM, OpenBSD and Haiku are included when their (optional) builds succeeded. Check a download against `SHA256SUMS.txt`.

Unpack a zip into your `v32tools` folder (`/usr/local/Vircon32/v32tools`, or `C:\Program Files\Vircon32\v32tools` on Windows), or anywhere else. SDL3 is inside the program (not on OpenBSD). It uses the stock emulator's `StandardBios.v32` if it finds it, else the StubBios that comes along. Your cards, states and settings are in `~/.local/v32emu/`, on Windows in `%APPDATA%\v32tools\v32emu\`.

The programs are not signed. macOS may refuse to open a downloaded one: `xattr -d com.apple.quarantine v32emu` in a terminal takes the mark away. Windows may show a warning: *More info*, *Run anyway*.

The IDE in the web package reads PNG pictures and WAV, AIFF, MP3, Ogg Vorbis and FLAC sounds. For JPEG, Opus, M4A and other rarer kinds it needs `media.js`, which has parts of FFmpeg and is not included: docs/IDE.md says how to build it.

To use the web pages on your own computer: `python3 -m http.server` in the unpacked folder, then http://localhost:8000/ide.html.

See [CHANGES.md](https://github.com/wedge1020/v32emu/blob/main/CHANGES.md) for what is new, the [README](https://github.com/wedge1020/v32emu#readme) for how to use it, and the [tutorial](https://github.com/wedge1020/v32emu/blob/main/tutorial/README.md) for how it works inside and how to host it for a class.
