// No devices or permissions. Run the shipped worklet against a synthetic audio clock.
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const source = html.match(/^function createTakeDeck\([\s\S]*?^}/m)?.[0];
assert(source, 'Jam Studio must ship the take recorder');

function studio(sampleRate = 44100) {
  const events = [], playing = [], processors = new Map();
  let node, processor;
  class AudioNode {
    context = ctx;
    playbackRate = {};
    gain = { setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {} };
    connect(output) { return output; }
    disconnect() {}
    start(time, offset) { Object.assign(this, {time, offset}); playing.push(this); }
    stop(end) { this.end = end; }
  }
  class AudioWorkletProcessor {
    port = {
      postMessage(data, transfer) {
        node.port.onmessage({data: structuredClone(data, {transfer})});
      },
    };
  }
  class AudioWorkletNode extends AudioNode {
    constructor(context, name, options) {
      super();
      node = this;
      this.port = { close() {}, postMessage: () => processor.port.onmessage() };
      processor = new (processors.get(name))(options);
    }
  }
  const world = createContext({
    Blob, URL, AudioWorkletNode, AudioWorkletProcessor, sampleRate, currentFrame: 0,
    registerProcessor: (name, ctor) => processors.set(name, ctor),
  });
  const ctx = {
    sampleRate, destination: {},
    get currentTime() { return world.currentFrame / sampleRate; },
    createGain: () => new AudioNode(),
    createBufferSource: () => new AudioNode(),
    createBuffer(channels, length, rate) {
      const data = Array.from({length: channels}, () => new Float32Array(length));
      return {
        duration: length / rate, getChannelData: i => data[i],
        copyToChannel: (chunk, i, start) => data[i].set(chunk, start),
      };
    },
    audioWorklet: {
      async addModule(url) {
        assert(url.startsWith('blob:'));
        runInContext(await (await fetch(url)).text(), world);
      },
    },
  };
  const createTakeDeck = runInContext(source + '\ncreateTakeDeck', world);
  const deck = createTakeDeck(ctx, ctx.destination, (...event) => events.push(event));
  function process(input) {
    const output = new Float32Array(input.length).fill(1);
    const alive = processor.process([[input]], [[output]]);
    assert(output.every(x => x === 0), 'Recording must never monitor the input');
    world.currentFrame += input.length;
    return alive;
  }
  return { deck, ctx, events, playing, process, input: new AudioNode() };
}

for (const [rate, ms] of [[44100, -71], [48000, 0], [44100, 5.2], [48000, 200], [44100, 980]]) {
  test(`Capture and first replay at ${rate} Hz with ${ms} ms input compensation`, async () => {
    const { deck, events, playing, process, input } = studio(rate);
    const start = 0.25, duration = 960 / 149, frames = Math.round(duration * rate);
    const first = Math.round(start * rate) + Math.round(rate * ms / 1000);
    const sample = i => (i % 32768) / 32768;
    const repeat = start + duration;
    await deck.prepare();
    await deck.arm('guitar', input, start, duration, ms);
    deck.schedule(start, duration);
    assert.equal(playing.length, 0);
    // The player schedules its next downbeat while the last samples are still arriving.
    const ahead = Math.floor((repeat - 0.08) * rate / 128) * 128;
    for (let t = 0; t <= first + frames; t += 128) {
      if (t === ahead) deck.schedule(repeat, duration);
      const block = Float32Array.from({length: 128}, (_, i) => sample(t + i));
      if (!process(block)) break;
    }
    assert.deepEqual(events, [['guitar', 'recording'], ['guitar', 'saved']]);
    assert.equal(deck.recording, null);
    const pcm = deck.get('guitar').getChannelData(0);
    assert.equal(pcm.length, frames);
    for (let i = 0; i < frames; i++) assert.equal(pcm[i], sample(first + i));
    const [head, tail] = playing;
    assert.equal(head.time, repeat);
    assert(tail.time <= head.end, 'No gap at the splice');
    assert(Math.abs((tail.time - head.time) * head.playbackRate.value - tail.offset) < 1 / rate);
    assert(Math.abs(tail.end - (repeat + duration)) < 1 / rate);
  });
}

test('Stop preserves an earlier take and mixdown follows each track’s mute and tempo', async () => {
  const { deck, ctx, input, events, playing } = studio();
  const old = ctx.createBuffer(1, 44100 * 6, 44100);
  deck.set('guitar', old);
  await deck.arm('guitar', input, 1, 6);
  await assert.rejects(deck.arm('vocal', input, 1, 6));
  deck.stop();
  assert.deepEqual(events, [['guitar', 'cancelled']]);
  assert.equal(deck.get('guitar'), old);
  deck.set('vocal', old);
  deck.clear('guitar');
  assert.equal(deck.get('guitar'), null);
  assert.equal(deck.get('vocal'), old);
  deck.setMix('vocal', 0.7, true);
  deck.scheduleOffline(ctx, ctx.destination, 0, 4);
  assert.equal(playing.length, 0);
  deck.setMix('vocal', 0.7, false);
  deck.scheduleOffline(ctx, ctx.destination, 0, 4);
  assert.equal(playing.length, 1);
  assert.equal(playing[0].playbackRate.value, 1.5);
  assert.equal(playing[0].end, 4);
});

test('No worklet or invalid timing leaves the take intact and the recorder idle', async () => {
  const { deck, ctx, input } = studio();
  const old = ctx.createBuffer(1, 44100, 44100);
  deck.set('vocal', old);
  await assert.rejects(deck.arm('vocal', input, 1, 0));
  delete ctx.audioWorklet;
  await assert.rejects(deck.arm('vocal', input, 1, 6), /AudioWorklet/);
  assert.equal(deck.recording, null);
  assert.equal(deck.get('vocal'), old);
});
