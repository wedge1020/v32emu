// v32emu-headless.js: the program sees the V32... variables of the environment, as the native one does
Module['preRun'] = () => { for (const k in process.env) if (k.startsWith('V32')) ENV[k] = process.env[k]; };
