// Run with node test-studio.mjs. Exercise the standalone file as shipped.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, Script, runInContext } from 'node:vm';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
assert(!/<(?:iframe|select)\b|createElement\(['"]select['"]\)/i.test(html), 'Use studio controls');
assert(!/Malabar Dusk|Blue Hour|Palm House|First Light|Still Waters|starter jam/i.test(html),
  'Backgrounds should have no preset song titles or starter jam picker');
assert(!/pick-kit|kit-list|Arena Kit|Soft Brushes|Dusty Vinyl|Live Room|['"](?:Open hat|Clap|Perc)['"]/.test(html),
  'Only the original four drum rows should be available');
for (const link of html.match(/<link [^>]+>/g) || [])
  assert.match(link, /rel="(?:icon|manifest|apple-touch-icon)" href="\.\/(?:studio-icon\.svg|manifest\.webmanifest|studio-180\.png)"/);
const standalone = html.replace(/<link [^>]+>/g, '').replace(/\(function pairStudio\(\)[\s\S]*?\n}\)\(\);/, '');
assert(!/<(?:script|link)\b[^>]*(?:src|href)=|@import|\bfetch\(|localhost|127\.0\.0\.1/i.test(standalone),
  'Opening index.html must work offline');
assert.equal((html.match(/\bfetch\(/g) || []).length, 1);
assert(html.includes("fetch('/jam'") && html.includes("location.hostname !== '127.0.0.1'"));
for (const [, url] of html.matchAll(/\burl\(\s*['"]?([^'")]+)/gi)) assert(url.startsWith('data:'));

let saved;
const context = createContext({ TextEncoder, localStorage: { getItem: () => saved } });
for (const [, source] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
  const script = new Script(source);
  if (!source.includes('document.')) script.runInContext(context);
  else {
    // Only the pure export functions in the UI script run without a browser.
    for (const [fn] of source.matchAll(/^function (?:makeJamMidi|encodeWav)\([\s\S]*?^}/gm))
      runInContext(fn, context);
  }
}
const studio = runInContext('({ starter, readSession, newPattern, grooves, parts, encodeWav, instruments, transposeSymbol,' +
  'pianoRange, classicGrooves, variedPattern, studioGrooves,' +
  'exportMidi(session, bars) { song = session; return makeJamMidi(bars); },' +
  'notes(session, n) { song = session; return [chordName(n), bassRoot(n), ...chordPitches(n)]; } })', context);
const drumNotes = { kick: 36, snare: 38, hat: 42, rim: 37 };
assert.deepEqual(Object.keys(studio.parts), Object.keys(drumNotes));
assert.deepEqual(Object.values(studio.parts), ['Kick', 'Snare', 'Hi-hat', 'Rim']);
function checkPattern(pattern) {
  assert.deepEqual(Object.keys(pattern), Object.keys(drumNotes));
  for (const row of Object.values(pattern)) {
    assert.equal(row.length, 16);
    assert(row.every(hit => typeof hit === 'boolean'));
  }
}
assert.equal(studio.instruments.length, 18);
for (const name of ['Felt Piano','Swell Guitar','Chapel Organ','Choir Pad'])
  assert(studio.instruments.some(item => item.name === name));
assert.equal(Object.keys(studio.grooves).length, 21);
assert.equal(Object.keys(studio.classicGrooves).length, 16);
const arrangementIds = [0, 1, 2, 3, 4];
for (const i of arrangementIds) {
  const session = studio.starter(i);
  assert.equal(session.drums, 'classic');
  assert(!session.title && !('theme' in session) && !('background' in session));
  checkPattern(session.pattern);
  assert(!session.pattern.rim.some(Boolean));
}

// Every playable pitch occurs once, including the octave and row boundaries.
for (const span of [1,2,3,4]) for (const anchor of [2,3,4,5]) {
  for (const [stack,individual] of [[false,false],[true,false],[true,true]]) {
    const {low,high,rows} = studio.pianoRange(anchor,span,stack,individual);
    assert.equal(high - low, span);
    assert(low >= 2 && high <= 7);
    assert.equal(rows.length, stack ? (individual ? span : Math.min(2,span)) : 1);
    const keys = [...rows].reverse().flatMap(row=>[...row.keys]);
    assert.deepEqual(keys.map(k=>k.midi),Array.from({length:12*span+1},(_,i)=>(low+1)*12+i));
    for (const row of rows) {
      assert.equal(row.white, row.keys.filter(key=>!key.black).length);
      for (const key of row.keys) {
        assert.equal(!!key.black,[1,3,6,8,10].includes(key.midi%12));
        if (key.black) assert(key.black > 0 && key.black < row.white);
      }
    }
  }
}

function roundTrip(session) {
  saved = JSON.stringify(session);
  assert.equal(JSON.stringify(studio.readSession()), saved);
}
for (const i of arrangementIds) {
  for (const mode of ['major', 'minor']) {
    for (let key = 0; key < 12; key++) {
      const session = studio.starter(i);
      Object.assign(session, { key, mode, sequence: [6, 4, 2, 0], lead: 'flute', bass: 'rubber' });
      roundTrip(session);
    }
  }
}
for (const invalid of ['{', 'null', JSON.stringify({ ...studio.starter(1), sequence: [0, 1, 2, 7] })]) {
  saved = invalid;
  assert.deepEqual(studio.readSession(), studio.starter(0));
}

// Decode the event types the writer emits, including variable-length delta times.
function checkMidi(session, bars = 4) {
  const data = Buffer.from(studio.exportMidi(session, bars));
  assert.equal(data.subarray(0, 14).toString('hex'), '4d546864000000060001000401e0'); // format 1, 4 tracks, 480 PPQ
  let pos = 14;
  function variableLength() {
    let result = 0;
    do {
      assert(pos < data.length);
      result = result * 128 + (data[pos] & 127);
    } while (data[pos++] & 128);
    return result;
  }
  for (const [track, channel] of [['tempo', null], ['chords', 0], ['bass', 1], ['drums', 9]]) {
    assert.equal(data.toString('ascii', pos, pos + 4), 'MTrk');
    const end = pos + 8 + data.readUInt32BE(pos + 4);
    pos += 8;
    let tick = 0, attacks = 0, releases = 0, tempo, trackName;
    const drumHits = [];
    while (pos < end) {
      tick += variableLength();
      const status = data[pos++];
      if (status === 255) {
        const type = data[pos++];
        const size = variableLength();
        if (type === 3) trackName = data.toString('utf8', pos, pos + size);
        if (type === 81) tempo = data.readUIntBE(pos, size);
        pos += size;
      } else {
        assert.equal(status & 15, channel);
        const kind = status >> 4;
        if (track === 'drums' && kind === 9) drumHits.push([tick, data[pos]]);
        if (kind === 9) attacks++;
        if (kind === 8) releases++;
        pos += kind === 12 ? 1 : 2;
      }
    }
    assert.equal(pos, end);
    assert.equal(data.readUIntBE(end - 3, 3), 0xff2f00);
    assert.equal(tick, bars * 4 * 480);
    assert.equal(attacks, releases);
    if (track === 'tempo') {
      assert.equal(tempo, Math.round(60000000 / session.bpm));
      assert.equal(trackName, session.title || 'Music & Beats');
    }
    else if (session.muted[track]) assert.equal(attacks, 0);
    else if (track === 'drums') {
      const expected = [];
      for (let bar = 0; bar < bars; bar++) {
        for (let step = 0; step < 16; step++) {
          const delay = step % 2 ? session.swing * 0.0045 : 0;
          const tick = Math.round(bar * 1920 + (step + delay) * 120);
          for (const [part, pitch] of Object.entries(drumNotes)) {
            if (session.pattern[part][step]) expected.push([tick, pitch]);
          }
        }
      }
      assert.deepEqual(drumHits, expected);
    }
    else if (track === 'chords' && session.sequence.every(Number.isInteger)) {
      const pitches = session.seventh ? 4 : 3;
      const perBar = { Sustain: pitches, Strum: 4 * pitches, Stabs: 4 * pitches, Arp: 8 };
      assert.equal(attacks, bars * perBar[session.style]);
    }
    else assert(attacks > 0, track + ' should have notes');
  }
  assert.equal(pos, data.length);
}

for (const groove of Object.keys(studio.grooves)) {
  for(const energy of [1,2,3,4,5]) {
    const beat = studio.variedPattern(groove,energy);
    assert(beat.kick.some(Boolean) || beat.snare.some(Boolean));
    if (groove === 'House') assert([0,4,8,12].every(step=>beat.kick[step]));
    checkPattern(beat);
    assert(!beat.rim.some(Boolean));
    roundTrip({...studio.starter(0),groove,energy,pattern:beat});
  }
  const session = { ...studio.starter(2), groove, pattern: studio.newPattern(groove) };
  checkPattern(session.pattern);
  session.pattern.kick[3] = !session.pattern.kick[3];
  session.pattern.hat[3] = session.pattern.rim[3] = true;
  roundTrip(session);
  checkMidi(session);
}

// Old files used the fourth row for open hats. Only the original kit's sixth
// row was actually a rim. Keep those hits and preserve all shared edits.
function sixRows(steps) {
  return Object.fromEntries(['kick', 'snare', 'hat', 'open', 'clap', 'perc'].map((name, i) =>
    [name, Array.from({length: 16}, (_, step) => steps[i].includes(step))]));
}
for (const drums of ['classic', 'dust', 'studio', 'club', 'tape']) {
  const pattern = sixRows([[0, 3], [4, 12], [6, 14], [2, 5], [7], [9, 15]]);
  const arrangement = { ...studio.starter(1), bpm: 107, title: 'Our rehearsal', energy: 4 };
  saved = JSON.stringify({ ...arrangement, drums, pattern });
  const migrated = studio.readSession();
  checkPattern(migrated.pattern);
  const { kick, snare, hat, perc } = pattern;
  const rim = drums === 'classic' ? perc : Array(16).fill(false);
  assert.deepEqual({ ...migrated, pattern: undefined }, { ...arrangement, pattern: undefined });
  assert.deepEqual(JSON.parse(JSON.stringify(migrated.pattern)), { kick, snare, hat, rim });
  roundTrip(migrated);
  checkMidi(migrated);
}
// Pre-energy stock patterns still upgrade, while a player's edited hits survive.
const old = studio.starter(2);
delete old.energy;
old.drums = 'club';
old.pattern = sixRows(studio.studioGrooves.House);
saved = JSON.stringify(old);
assert.deepEqual(studio.readSession(),studio.starter(2));
old.pattern.kick[7] = true;
saved = JSON.stringify(old);
const edited = studio.readSession();
assert.equal(edited.drums, 'classic');
checkPattern(edited.pattern);
for (const part of ['kick', 'snare', 'hat']) assert.deepEqual([...edited.pattern[part]], old.pattern[part]);
assert(!edited.pattern.rim.some(Boolean));
old.energy = 8;
saved = JSON.stringify(old);
assert.deepEqual(studio.readSession(),studio.starter(0));
for (const style of ['Sustain', 'Strum', 'Stabs', 'Arp']) {
  for (const seventh of [true, false]) {
    const session = { ...studio.starter(0), style, seventh, swing: 100 };
    roundTrip(session);
    checkMidi(session);
  }
}
for (const track of ['drums', 'chords', 'bass']) {
  const session = studio.starter(0);
  session.muted[track] = true;
  checkMidi(session);
}

const audio = { sampleRate: 48000, getChannelData: ch => [0, ch ? -1 : 1, 0] };
const custom = studio.starter(3);
custom.sequence = ['Gadd9','D/F#','Em7','Cmaj9'];
custom.pads[1] = 'F#m9/A';
roundTrip(custom);
assert.deepEqual([...studio.notes(custom,'D/F#')],['D/F♯',42,54,57,62]);
assert.deepEqual([...studio.notes({...custom,key:4},'D/F#')],['D/F♯',42,54,57,62]);
assert.equal(studio.notes(custom,'Cmaj9').length,7);
assert.equal(studio.transposeSymbol('D/F#',2,9),'E/G#');
assert.equal(studio.transposeSymbol('Amaj9/C#',2,4),'Bmaj9/D#');
assert.equal(studio.transposeSymbol(4,2,4),4);
const legacy = studio.starter(0);
delete legacy.pads;
saved = JSON.stringify(legacy);
assert.deepEqual(studio.readSession(),studio.starter(0));
for (const bars of [1,3,4,7,16,32,64]) checkMidi(custom,bars);
for (const invalid of [0,-1,3.5,65]) assert.throws(()=>studio.exportMidi(custom,invalid));
for (const bad of ['F#nope','X','C/','D#7/Z', null, {}]) {
  saved = JSON.stringify({...custom,sequence:['G',bad,'Am','D']});
  assert.deepEqual(studio.readSession(), studio.starter(0));
}

// Drive the actual Write commands without a DOM, timers or an audio device.
{
  const noop = () => {};
  const plays = [];
  const w = createContext({
    song: studio.starter(0), draft: null, historyStack: [], editingPads: false, holdTimer: null,
    busyTaking: () => false, isLiveEditor: () => false, clearTimeout: noop, setTimeout: noop,
    updateLights: noop, sync: noop, renderEditor: noop, save: noop,
    setPadEdit: value => { w.editingPads = value; },
    player: { chord: noop, stop: noop, setMix: noop, play: n => plays.push(n) },
  });
  const commands = /^function (?:padValue|startWrite|leaveWrite|setProgression|canUndo|checkpoint|undo|pressPad)\([\s\S]*?^}/gm;
  for (const [fn] of html.matchAll(commands)) runInContext(fn, w);
  const original = [...w.song.sequence];
  w.startWrite();
  w.setProgression([null, null, null, 'D/F#'], 3);
  w.pressPad(0, 'first');
  assert.deepEqual([...w.draft.bars], [0, null, null, 'D/F#']);
  w.setProgression(['Cadd9', null, null, 'D/F#'], 0);
  w.undo();
  assert.deepEqual([...w.draft.bars], [0, null, null, 'D/F#'], 'Undo restores a replaced bar');
  w.editingPads = true;
  w.editChord = (index, isPad) => {
    assert(isPad);
    w.checkpoint();
    w.song.pads[index] = 'Bbmaj7';
  };
  w.pressPad(2, 'edit');
  assert.equal(w.editingPads, false);
  assert.deepEqual([...w.draft.bars], [0, null, null, 'D/F#'], 'Editing a pad consumes no bar');
  w.pressPad(2, 'second');
  assert.deepEqual([...w.draft.bars], [0, 'Bbmaj7', null, 'D/F#']);
  assert.deepEqual([...w.song.sequence], original);
  assert.equal(plays.length, 0);
  w.setProgression([0, 'Bbmaj7', 'Am7', 'D/F#'], 2);
  assert.equal(w.draft, null);
  assert.deepEqual([...w.song.sequence], [0, 'Bbmaj7', 'Am7', 'D/F#']);
  assert.equal(plays.length, 1, 'Only the last empty bar starts playback');
  w.undo();
  assert.deepEqual([...w.song.sequence], original);
  assert.equal(w.song.pads[2], 'Bbmaj7', 'A pad edit has its own undo');

  w.startWrite();
  assert(!w.canUndo(), 'A new draft shields earlier history');
  w.pressPad(2, 'first');
  w.checkpoint();
  w.song.pads[2] = 'G7';
  w.leaveWrite();
  assert.deepEqual([...w.song.sequence], original);
  assert.equal(w.song.pads[2], 'G7');
  w.undo();
  assert.equal(w.song.pads[2], 'Bbmaj7');
  w.undo();
  assert.equal(w.song.pads[2], null);
  assert.equal(w.draft, null);
  assert(!w.canUndo(), 'Cancelled bars leave no stray undo steps');

  w.startWrite();
  for (const pad of [0, 2, 0, 4]) w.pressPad(pad, 'tap');
  assert.deepEqual([...w.song.sequence], [0, 2, 0, 4]);
  assert.equal(plays.length, 2, 'Four pad taps also complete and play once');
}

const repeated = Buffer.from(studio.encodeWav(audio, 1, 5, 2));
assert.equal(repeated.length,64);
assert.deepEqual(repeated.subarray(44,52),repeated.subarray(52,60));
const wav = Buffer.from(studio.encodeWav(audio, 1, 2));
assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
assert.equal(wav.readUInt32LE(40), 8);
assert.deepEqual([wav.readInt16LE(44), wav.readInt16LE(46)], [32767, -32767]);
const seam = {sampleRate:44100,getChannelData:()=>Float32Array.from({length:2048},(_,i)=>i<1024?.3:0)};
const short = Buffer.from(studio.encodeWav(seam,0,1024,2048));
assert.equal(short.length,44+1024*4);
assert.equal(short.readInt16LE(44),Math.round(.3*32767));
assert.equal(short.readInt16LE(short.length-2),0);
console.log('Studio session, chord editing, piano range, groove, MIDI and WAV checks passed.');
