// Simulate browser audio devices while using the same connection lifecycle as Jam Studio.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const code = html.slice(html.indexOf('function releaseStrip('), html.indexOf('function updateInputMeter('));

function fixture(channels = 2) {
  const requests = [], routed = [];
  let stopCount = 0;
  const input = {
    getSettings: () => ({channelCount:channels}),
    stop: () => stopCount++,
  };
  const stream = {getAudioTracks: () => [input], getTracks: () => [input]};
  const mediaDevices = {
    getUserMedia: async options => { requests.push(options); return stream; },
    addEventListener(name, callback) { this[name] = callback; },
  };
  const node = () => ({
    gain: {setTargetAtTime() {}},
    connect(other) { return other; },
    disconnect() {},
  });
  const ctx = {
    state:'running', currentTime: 0,
    createGain:node, createAnalyser:node, createMediaStreamSource:node,
    createChannelSplitter:() => ({...node(), connect(_, channel) { routed.push(channel); }}),
  };
  const strip = () => ({gain:0, monitor:false, node:null});
  const env = {
    window:{isSecureContext:true}, document:{hidden:false}, navigator:{mediaDevices},
    liveKinds:['guitar','vocal'], strips:{guitar:strip(),vocal:strip()},
    inputRevision:0, deviceId:'', capture:null, captureJob:null, meterFrame:0, pendingInput:null,
    inputMessage:'', liveIO:{ctx, monitorBus:node()}, requireIO:() => env.liveIO,
    requestAnimationFrame:() => 1, cancelAnimationFrame() {}, setTimeout:callback => callback(),
    updateInputMeter() {}, refreshLive() {}, swapFX() {}, applyStripMix() {}, busyTaking:() => false,
  };
  runInNewContext(code, env);
  return {env, requests, routed, input, mediaDevices, stream, stops:() => stopCount};
}

test('Stereo uses one stream with separate channels and monitoring starts off', async () => {
  const {env, requests, routed, stops, mediaDevices} = fixture();
  assert.equal(requests.length, 0);
  await env.connectStrip('guitar');
  await env.connectStrip('vocal');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].video, false);
  for (const key of ['echoCancellation','noiseSuppression','autoGainControl'])
    assert.equal(requests[0].audio[key], false);
  assert.deepEqual(routed, [0, 1]);
  for (const strip of Object.values(env.strips)) {
    assert.equal(strip.monitor, false);
    assert.equal(strip.node.monitor.gain.value, 0);
    strip.monitor = true;
  }
  mediaDevices.devicechange();
  assert(!env.strips.guitar.monitor && !env.strips.vocal.monitor);
  env.disconnectInputs('guitar');
  assert.equal(stops(), 0);
  env.disconnectInputs('vocal');
  assert.equal(stops(), 1);
  assert.equal(env.capture, null);
});

test('Mono hands the input to the second track and unplugging shuts it down', async () => {
  const {env, routed, input, stops} = fixture(1);
  await env.connectStrip('guitar');
  env.strips.guitar.monitor = true;
  await env.connectStrip('vocal');
  assert.deepEqual(routed, [0, 0]);
  assert.equal(env.strips.guitar.node, null);
  assert.equal(env.strips.guitar.monitor, false);
  assert.equal(env.strips.vocal.monitor, false);
  input.onended();
  assert.equal(stops(), 1);
  assert.equal(env.strips.vocal.node, null);
  assert.match(env.inputMessage, /disconnected/);
});

test('A permission response arriving after cancellation releases the device immediately', async () => {
  const {env, mediaDevices, stops, stream, routed} = fixture();
  let grant;
  mediaDevices.getUserMedia = () => new Promise(resolve => { grant = resolve; });
  const pending = env.connectStrip('vocal');
  env.disconnectInputs();
  grant(stream);
  await pending;
  assert.equal(stops(), 1);
  assert.equal(env.capture, null);
  assert.equal(env.pendingInput, null);
  assert.deepEqual(routed, []);
});

test('Insecure contexts and permission denial never start a monitor', async () => {
  const {env, requests, mediaDevices} = fixture();
  env.window.isSecureContext = false;
  await env.connectStrip('guitar');
  assert.equal(requests.length, 0);
  assert.match(env.inputMessage, /HTTPS/);
  env.window.isSecureContext = true;
  mediaDevices.getUserMedia = async () => { throw new DOMException('Denied','NotAllowedError'); };
  await env.connectStrip('vocal');
  assert.match(env.inputMessage, /permission blocked/);
  assert.equal(env.capture, null);
  assert.equal(env.pendingInput, null);
  assert.equal(env.strips.vocal.monitor, false);
});
