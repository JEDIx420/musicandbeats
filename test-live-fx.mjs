// Evaluate the shipped effects without opening devices or requiring a browser.
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const world = createContext({});
for (const [, script] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
  if (!script.includes('document.')) runInContext(script, world);
}
const { liveBanks, createLiveFX, drawPatchArt } = runInContext('({liveBanks,createLiveFX,drawPatchArt})', world);
const originals = {
  guitar: ['glass', 'brit', 'gold', 'iron', 'cathedral', 'jazz'],
  vocal: ['clean', 'warm', 'double', 'air', 'echo', 'radio'],
};

test('Both effect banks keep saved preset indices and expose 18 distinct patches', () => {
  for (const [kind, ids] of Object.entries(originals)) {
    const bank = liveBanks[kind];
    assert.deepEqual(Array.from(bank.slice(0, 6), p => p.id), ids);
    assert.equal(bank.length, 18, kind);
    assert.equal(new Set(bank.map(p => p.id)).size, bank.length);
    for (const patch of bank) {
      for (const key of ['id', 'family', 'name', 'description']) assert(patch[key]?.trim(), key);
      assert.match(patch.color, /^#[a-f0-9]{6}$/i);
    }
  }
});

// Track the actual node connections and parameter targets. This checks routing
// and automation, not the sound of a particular browser's rendering engine.
function graph() {
  const nodes = [], params = [], destination = {};
  const context = {
    currentTime: 0, sampleRate: 48000, destination,
    createBuffer(channels, length) {
      const data = Array.from({length: channels}, () => new Float32Array(length));
      return { length, getChannelData: channel => data[channel] };
    },
  };
  for (const type of ['Gain','BiquadFilter','WaveShaper','Oscillator','ChannelMerger','Convolver','Delay']) {
    context['create' + type] = () => {
      const node = {
        outputs: [], delayed: type === 'Delay' || type === 'Convolver',
        connect(next) {
          assert(next && next !== destination, 'Effects must leave monitoring to the input strip');
          this.outputs.push(next);
          return next;
        },
        disconnect() { this.outputs.length = 0; },
        start() { this.running = true; }, stop() { this.running = false; },
      };
      for (const key of ['frequency','gain','Q','delayTime','detune']) {
        node[key] = { value: 0, setTargetAtTime(v) { this.value = v; } };
        params.push(node[key]);
      }
      nodes.push(node);
      return node;
    };
  }
  return { context, nodes, values: () => params.map(p => {
    assert(Number.isFinite(p.value), 'Audio parameter must be finite');
    return p.value;
  }) };
}

for (const [kind, bank] of Object.entries(liveBanks)) {
  test(kind + ' patches have a direct path, four responsive controls and complete cleanup', () => {
    for (const [index, patch] of bank.entries()) {
      const { context, nodes, values } = graph();
      const fx = createLiveFX(context, kind, index);
      const direct = new Set([fx.input]);
      for (const node of direct) {
        if (!node.delayed) for (const next of node.outputs ?? []) direct.add(next);
      }
      assert(direct.has(fx.output), patch.name + ' must pass audio without waiting for delay or reverb');
      assert.equal(patch.controls.length, 4);
      values();
      for (const [i, control] of patch.controls.entries()) {
        assert(control.label && control.value >= 0 && control.value <= 100);
        fx.set(i, 0);
        const low = values();
        fx.set(i, 100);
        assert.notDeepEqual(values(), low, patch.name + ' · ' + control.label);
        fx.set(i, control.value);
      }
      fx.dispose();
      assert(nodes.every(node => !node.running && !node.outputs.length), patch.name);
    }
  });

  test(kind + ' carousel can paint every patch', () => {
    for (const [index, patch] of bank.entries()) {
      const colors = new Set();
      const brush = { fillRect(...rect) {
        assert(rect.every(Number.isFinite), patch.name);
        colors.add(this.fillStyle);
      } };
      const canvas = { getContext: () => brush };
      drawPatchArt(canvas, kind, index, patch.color, patch.id);
      assert(canvas.width > 0 && canvas.height > 0 && colors.size > 1, patch.name);
    }
  });
}

test('A saved preference cannot connect an input or enable monitoring at startup', () => {
  const prefs = Object.fromEntries(Object.keys(originals).map(k => [k, {monitor: true, index: 999}]));
  world.localStorage = { getItem: () => JSON.stringify(prefs) };
  const init = html.match(/^const livePrefsKey\b[\s\S]*?(?=^function storeInputs\()/m)[0];
  const strips = runInContext('const liveKinds = Object.keys(liveBanks);\n' + init + '\nstrips', world);
  for (const [kind, strip] of Object.entries(strips)) {
    assert.equal(strip.monitor, false);
    assert.equal(strip.node, null);
    assert(liveBanks[kind][strip.index]);
  }
});
