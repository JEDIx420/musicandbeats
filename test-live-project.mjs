// Exercise the browser's jam format without a microphone or audio device.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const takes = new Map();
const strips = { guitar: { level: 72, muted: false }, vocal: { level: 48, muted: true } };
function createBuffer(channels, length, sampleRate) {
  assert.equal(channels, 1);
  const data = new Float32Array(length);
  return { sampleRate, getChannelData(channel) { assert.equal(channel, 0); return data; } };
}
const liveIO = { ctx: { createBuffer }, deck: takes };
const context = createContext({ atob, btoa, strips, liveIO, requireIO: () => liveIO });
for (const [, script] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
  if (!script.includes('document.')) runInContext(script, context);
  else {
    // Extract only the file operations from the DOM script.
    for (const [part] of script.matchAll(/^const (?:hasTakes|liveKinds) = .*;$|^function (?:captureTakes|mixerSnapshot|serializeProject|parseProject)\([\s\S]*?^}/gm))
      runInContext(part, context);
  }
}
const { serializeProject, parseProject, song } = runInContext('({serializeProject,parseProject,song})', context);

test('A backing-only project still uses the original jam format', () => {
  takes.clear();
  const text = serializeProject();
  assert.deepEqual(JSON.parse(text), structuredClone(song));
  const {result, takes: loaded} = parseProject(text);
  assert.deepEqual(result, song);
  assert.deepEqual(Object.keys(loaded), []);
  const old = JSON.parse(text);
  delete old.pads;
  old.pattern.perc = old.pattern.rim;
  delete old.pattern.rim;
  old.pattern.perc[9] = true;
  assert.equal(parseProject(JSON.stringify(old)).result.pattern.rim[9], true);
});

test('Save and reopen mono guitar and vocal takes with signed PCM16 and independent mixes', () => {
  takes.clear();
  for (const [kind, rate] of [['guitar', 44100], ['vocal', 48000]]) {
    const take = createBuffer(1, 16400, rate);
    const samples = take.getChannelData(0);
    samples.set([-1.2, -0.5, 0, 0.5, 1.2]);
    samples[8191] = -0.35;
    samples[8192] = 0.1;
    samples[samples.length - 1] = kind === 'guitar' ? 0.75 : -0.75;
    takes.set(kind, take);
    const text = serializeProject();
    const pcm = Buffer.from(JSON.parse(text).audio[kind].pcm16, 'base64');
    assert.equal(pcm.subarray(0, 10).toString('hex'), '008000c000000040ff7f');
    const {result, takes: loaded, mix} = parseProject(text);
    assert.deepEqual(result, song, 'Embedded PCM must stay out of the auto-saved arrangement');
    assert.deepEqual(structuredClone(mix), strips);
    assert.deepEqual(Object.keys(loaded), [...takes.keys()]);
    for (const [name, original] of takes) {
      assert.equal(loaded[name].sampleRate, original.sampleRate);
      const expected = original.getChannelData(0).map(x =>
        Math.max(-32768, Math.min(32767, Math.round(x * 32768))) / 32768);
      assert.deepEqual(loaded[name].getChannelData(0), expected);
    }
  }
});

test('Invalid sessions and corrupt audio are rejected before replacing the current jam', () => {
  takes.clear();
  takes.set('guitar', createBuffer(1, 32, 48000));
  const before = serializeProject();
  assert.throws(() => parseProject('{'));
  for (const changes of [{ bpm: 0 }, { sequence: ['G', 'H', 'D', 'Em'] }, { extra: 'x'.repeat(65536) }])
    assert.throws(() => parseProject(JSON.stringify({ ...song, ...changes })));
  for (const audio of ['broken', [], { guitar: false }, { vocal: [] }])
    assert.throws(() => parseProject(JSON.stringify({ ...song, audio })));
  for (const take of [
    { rate: 7999 }, { rate: 192001 }, { rate: 44100.5 }, { pcm16: '' }, { pcm16: '!!' },
    { pcm16: 'AA==' }, { pcm16: 123 }, { rate: 8000, pcm16: 'A'.repeat(8000 * 66 + 4) },
  ]) {
    const audio = { vocal: { rate: 44100, pcm16: 'AAA=', ...take } };
    assert.throws(() => parseProject(JSON.stringify({ ...song, audio })));
  }
  assert.equal(serializeProject(), before);
});
