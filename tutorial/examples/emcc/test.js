// test.js: the same module in Node, without a page. node test.js FILE
const createCrc = require('./crc.js');
const fs = require('fs');
(async () => {
  const crc = await createCrc();
  crc.FS.mkdir('/keep');                              // in memory only: gone when node ends
  const bytes = fs.readFileSync(process.argv[2]);
  const p = crc._malloc(bytes.length);
  crc.HEAPU8.set(bytes, p);
  console.log(crc.ccall('describe', 'string', ['string', 'number', 'number'], [process.argv[2], p, bytes.length]));
  crc._free(p);
})();
