// Optional PCM checks, using Node 22+ and no audio device. To run outside the repo's dependencies:
//   deps=$(mktemp -d)
//   npm install --prefix "$deps" node-web-audio-api@2.3.0
//   NODE_PATH="$deps/node_modules" node --test test-setlist-audio.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createContext, runInContext } from 'node:vm';

let backend;
try {
  backend = createRequire(import.meta.url).resolve('node-web-audio-api');
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
}

const skip = !backend && 'Install node-web-audio-api to measure rendered audio';
const world = createContext({ TextEncoder, Float32Array, atob, setTimeout, clearInterval });
if (backend) {
  // A broken installation should fail rather than quietly skip the checks.
  world.OfflineAudioContext = (await import(pathToFileURL(backend))).OfflineAudioContext;
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
  for (const [, script] of read('index.html').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    if (!script.includes('document.')) runInContext(script, world);
  }
  for (const path of ['setlist/charts.js', 'setlist/session-samples.js', 'setlist/transport.js']) runInContext(read(path), world);
}

// Check the stereo WAV itself. A note can be scheduled for the entire bar
// even when its sample has already fallen silent.
function measure(wav) {
  const header = new DataView(wav);
  const rate = header.getUint32(24, true);
  const pcm = new Int16Array(wav, 44);
  assert.ok(pcm.every(sample => Math.abs(sample) < 32767), 'clipped output');
  return (start, end) => {
    const from = 2 * Math.round(start * rate), to = 2 * Math.round(end * rate);
    assert.ok(from >= 0 && from < to && to <= pcm.length);
    let power = 0;
    for (let i = from; i < to; i++) power += (pcm[i] / 32768) ** 2;
    return 10 * Math.log10(power / (to - from));
  };
}

for (const [chords, bpm, meter] of [['grand', 74, '4/4'], ['reed', 66, '3/4']]) {
  test(`${chords} sustains into slow changes and releases for a written rest in ${meter}`, { skip }, async () => {
    const settings = { chords, bpm, meter, style: 'Sustain', muted: { drums: true, bass: true } };
    const chart = world.Charts.compile('[Verse]\n| Am | C | F | Am | G | N.C. |', settings);
    assert.deepEqual(Array.from(chart.events, e => e.chord), ['Am', 'C', 'F', 'Am', 'G', null]);
    const player = new world.StageTransport();
    player.load(chart, settings);
    let chunks = 0;
    const db = measure(await player.renderWav(() => chunks++));
    assert.ok(chunks > 1, 'include a WAV chunk boundary');
    for (const event of chart.events) {
      const a = event.start * 60 / bpm, b = event.end * 60 / bpm;
      if (!event.chord) {
        assert.ok(db(a + 1, b) < -75, 'piano leaked through the rest after its release');
        continue;
      }
      const onset = db(a + .04, a + .29);
      assert.ok(onset > -40, `${event.chord} missing at ${a.toFixed(2)} s`);
      // Scan backwards so the very last quarter-second is always measured.
      for (let t = b; t > a + .25; t -= .125) {
        const drop = onset - db(t - .25, t);
        assert.ok(drop < 15, `${event.chord} dropped ${drop.toFixed(1)} dB by ${t.toFixed(2)} s`);
      }
    }
  });
}

test('Recorded worship kit, moving bass and Flow piano play independently and obey mute', {skip}, async () => {
  const player = new world.StageTransport();
  // Praise has a kick on every quarter in these first two bars.
  const options = { bpm:90, countIn:0, chords:'grand', style:'Flow', line:'Drive', groove:'Praise',
    feel:[{section:'Verse',riff:'Climb',fill:true}] };
  const song = world.Charts.compile('[Verse]\n| Am | C |', options);
  for (const solo of ['drums','bass','chords',null]) {
    const muted = Object.fromEntries(['drums','bass','chords'].map(p=>[p,p!==solo]));
    player.load(song,{...options,muted});
    const db = measure(await player.renderWav());
    if (!solo) assert.ok(db(0,5)<-80);
    else for (let i=0;i<8;i++) {
      const start=i*60/options.bpm;
      assert.ok(db(start,start+.3)>-55,solo+' missing on beat '+(i+1));
    }
  }
});
