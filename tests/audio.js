// audio.js TOOLS SOUNDS_DIR V32LUA: the IDE's decoder and tone player in Node. SOUNDS_DIR: tests/sounds.sh; V32LUA: that project, built
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process'), [tools, dir, lua] = process.argv.slice(2);
let bad = 0; const check = (what, ok, more = '') => { bad += !ok; console.log((ok ? 'ok    ' : 'FAIL  ') + what + (ok ? '' : ': ' + more)); };
(async () => {
  const A = await require('../ide/node-tools.js').load(tools).audio();
  for (const f of fs.readdirSync(dir).sort()) {
    const r = A.decode(new Uint8Array(fs.readFileSync(path.join(dir, f))));
    if (/^bad-/.test(f) || /\.(opus|m4a|wma)$/.test(f)) { check(`${f}: refused (${r.error})`, 'error' in r); continue; }
    if (r.error !== undefined) { check(f, false, r.error || 'not known'); continue; }
    // one second of 440 Hz at 1/8 of full scale (ffmpeg lowers it for stereo, and puts it in the center of six): its length, how much of it is that tone, and nothing else
    const n = r.samples.length / 2, a = 4410, m = 35280; let re = 0, im = 0, all = 0;
    for (let i = a; i < a + m; i++) { const s = r.samples[2 * i], w = 2 * Math.PI * 440 * i / 44100; re += s * Math.cos(w); im += s * Math.sin(w); all += s * s; }
    const level = 2 * Math.hypot(re, im) / m, rest = Math.sqrt(Math.max(0, all / m - level * level / 2)), loose = /ima|ms|law|mp3|ogg/.test(f), want = /^(pcm16|ima_wrongfact).wav/.test(f) ? 2896 : f === 'six.wav' ? 1200 : 4096;
    check(`${f}: ${r.kind}, ${r.from.rate} Hz, ${n} samples, level ${level.toFixed(0)}, rest ${rest.toFixed(1)}`, Math.abs(n - 44100) < 2400 && Math.abs(level - want) < (/mp3/.test(f) ? 300 : 60) && rest < (/u8/.test(f) ? 160 : loose ? 60 : 2), '');
  }
  const tone = fs.readFileSync(path.join(lua, 'demos/synth/chiptune.tone'), 'utf8'), c = A.check(tone), T = fs.mkdtempSync(path.join(os.tmpdir(), 'tone-'));
  check('tone: what is in it', !c.error && c.songs.map(s => s.name).join() === 'theme,coin,jump,hit' && c.instruments.length === 10 && c.songs[0].channels.length === 7, JSON.stringify(c).slice(0, 200));
  for (const s of c.songs) {
    const w = path.join(T, s.name + '.wav'), t0 = Date.now(), r = A.render(tone, s.name, { loops: 1 }), ms = Date.now() - t0;
    spawnSync(path.join(lua, 'bin/v32tone'), ['render', path.join(lua, 'demos/synth/chiptune.tone'), s.name, w, '--loops', '1']);
    const native = fs.readFileSync(w), mine = Buffer.from(r.samples.buffer); check(`tone: ${s.name} as v32tone renders it (${(r.samples.length / 88200).toFixed(1)} s, in ${ms} ms)`, native.subarray(44).equals(mine), `${native.length - 44} ${mine.length}`);
  }
  const wrong = A.check(tone.replace('wave=saw', 'wave=sow')); check('tone: an error and its line', wrong.error && wrong.error.line === tone.split('\n').findIndex(l => /wave=saw/.test(l)) + 1, JSON.stringify(wrong));
  fs.rmSync(T, { recursive: true }); process.exit(bad ? 1 : 0);
})();
