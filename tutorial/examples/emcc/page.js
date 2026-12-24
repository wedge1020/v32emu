// page.js: loads the module built from crc.c, and feeds it files.
(async () => {
  const out = document.getElementById('out');
  const say = t => { out.textContent += t + '\n'; };

  const crc = await createCrc({                       // this object becomes the module
    print: say,                                       // where C's stdout goes
    printErr: say,
    preRun: [m => {                                   // before main()
      m.FS.mkdir('/keep');
      m.FS.mount(m.IDBFS, {}, '/keep');
      m.addRunDependency('keep');                     // main() waits...
      m.FS.syncfs(true, err => {                      // IndexedDB -> memory
        if (err) say('nothing can be kept: ' + err);
        m.removeRunDependency('keep');                // ...until the files are here
      });
    }]
  });
  let seen = [];
  crc.onProgress = p => seen.push(p);

  document.getElementById('file').onchange = async e => {
    for (const file of e.target.files) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const p = crc._malloc(bytes.length);            // room in the module's memory
      if (!p) { say('out of memory'); continue; }
      crc.HEAPU8.set(bytes, p);                       // copy the file into it
      seen = [];
      say(crc.ccall('describe', 'string', ['string', 'number', 'number'], [file.name, p, bytes.length]));
      say('  progress reports: ' + seen.join(' '));
      crc._free(p);
    }
    crc.FS.syncfs(false, err => { if (err) say('not kept: ' + err); });      // memory -> IndexedDB
  };
})();
