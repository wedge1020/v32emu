// A WebAssembly module written byte by byte: it imports one function, exports its memory and sum(ptr, n).
// Runs in Node (node wasm.js) and in a browser console.
const section = (id, ...b) => [id, b.length, ...b];          // every length here is below 128: one byte each
const name = s => [s.length, ...Array.from(s, c => c.charCodeAt(0))];
const I32 = 0x7f;

const code = [
  1, 1, I32,                        // locals: one i32 (number 2, "acc"); 0 is ptr, 1 is n
  0x02, 0x40, 0x03, 0x40,           // block { loop {
  0x20, 1, 0x45, 0x0d, 1,           //   if (n == 0) break;
  0x20, 1, 0x41, 1, 0x6b, 0x21, 1,  //   n = n - 1;
  0x20, 2, 0x20, 0, 0x20, 1, 0x6a,  //   acc,  ptr + n
  0x2d, 0, 0, 0x6a, 0x21, 2,        //   acc += *(uint8_t *)(ptr + n);
  0x0c, 0, 0x0b, 0x0b,              //   continue; } }
  0x20, 2, 0x10, 0,                 // put(acc);
  0x20, 2, 0x0b,                    // return acc; }
];
const bytes = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 1, 0, 0, 0,                                   // "\0asm", version 1
  ...section(1, 2, 0x60, 1, I32, 0, 0x60, 2, I32, I32, 1, I32),         // types: (i32)->() and (i32,i32)->i32
  ...section(2, 1, ...name('env'), ...name('put'), 0x00, 0),            // import env.put, a function of type 0
  ...section(3, 1, 1),                                                  // one function of our own, type 1
  ...section(5, 1, 0x00, 1),                                            // one memory, at least 1 page of 64 KiB
  ...section(7, 2, ...name('memory'), 0x02, 0, ...name('sum'), 0x00, 1),    // exports
  ...section(10, 1, code.length, ...code),
]);

(async () => {
  const module = await WebAssembly.compile(bytes);                      // the program on disk
  console.log('imports:', WebAssembly.Module.imports(module).map(i => i.module + '.' + i.name).join(' '));
  console.log('exports:', WebAssembly.Module.exports(module).map(e => e.name).join(' '));
  const imports = { env: { put: v => console.log('the module calls put(' + v + ')') } };
  const a = await WebAssembly.instantiate(module, imports);             // a process running it
  const b = await WebAssembly.instantiate(module, imports);             // another one

  const memory = new Uint8Array(a.exports.memory.buffer);               // its whole address space
  memory.set([10, 20, 30], 100);
  console.log('sum(100, 3) in a =', a.exports.sum(100, 3));
  console.log('sum(100, 3) in b =', b.exports.sum(100, 3));
  console.log('memory of a:', memory.length, 'bytes');
  try { a.exports.sum(70000, 1); } catch (e) { console.log(e.constructor.name + ': ' + e.message); }
})();
