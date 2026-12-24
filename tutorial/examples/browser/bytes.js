// Typed arrays: the same bytes seen as bytes, as words, and field by field. Runs in Node and in a browser console.
const buffer = new ArrayBuffer(16);                  // malloc(16), zeroed
const bytes = new Uint8Array(buffer);                // (uint8_t *)buffer, with its length
const words = new Uint32Array(buffer);               // (uint32_t *)buffer: the machine's byte order
const view = new DataView(buffer);                   // reads and writes at any offset, order chosen by you

bytes.set([0x56, 0x33, 0x32, 0x2d, 0x43, 0x41, 0x52, 0x54]);      // "V32-CART", as at the start of a cartridge
view.setUint32(8, 0x11223344, true);                 // true: little-endian
view.setUint32(12, 0x11223344);                      // nothing said: big-endian

console.log(String.fromCharCode(...bytes.subarray(0, 8)));
console.log([...bytes.subarray(8)].map(b => b.toString(16).padStart(2, '0')).join(' '));
console.log('words[2] = 0x' + words[2].toString(16), ' words[3] = 0x' + words[3].toString(16));

const tail = bytes.subarray(8);                      // a pointer into the same memory
const copy = bytes.slice(8);                         // malloc + memcpy
bytes[8] = 0xff;
console.log('subarray sees', tail[0], ' slice sees', copy[0]);
console.log('past the end:', bytes[100], ' length:', bytes.length);
bytes[0] = 300; bytes[1] = -1;
console.log('300 ->', bytes[0], ' -1 ->', bytes[1]);
