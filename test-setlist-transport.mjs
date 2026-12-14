// No microphone, browser permissions or packages needed. Drive the real
// scheduler with a controllable Web Audio clock and capture its note times.
import { readFileSync } from 'node:fs';
import { runInContext, createContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './setlist/charts.js';

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const sources = [...read('index.html').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
  .map(m => m[1]).filter(text => !text.includes('document.'));
const transport = read('setlist/transport.js');

function setup() {
  let timer, ctx, ends = 0;
  const notes = [], hits = [], cues = [];
  const node = () => ({
    connect(target) { return target; }, disconnect() {},
    ...Object.fromEntries('threshold knee ratio attack release frequency Q gain'.split(' ')
      .map(name => [name, {setTargetAtTime(value) { this.value = value; }}])),
  });
  class Clock {
    state = 'running';
    currentTime = 0;
    sampleRate = 44100;
    constructor() { ctx = this; }
    createBuffer(_, frames) {return {getChannelData: () => new Float32Array(frames)};}
    createGain = node;
    createDynamicsCompressor = node;
    createWaveShaper = node;
    createBiquadFilter = node;
    createConvolver = node;
    async close() { this.state = 'closed'; }
  }
  const world = createContext({
    AudioContext: Clock, setInterval: f => (timer = f), clearInterval: () => (timer = null),
    setTimeout: f => f(), TextEncoder,
  });
  for (const src of sources) runInContext(src, world);
  runInContext(transport, world);
  world.layeredBank = () => ({
    play(id, pitch, time, length, level) {
      const note = { id, pitch, time, length, level };
      notes.push(note);
      return () => { note.stopped = true; };
    },
  });
  world.createClassicDrums = () => (id, time) => {
    const hit = { id, time };
    hits.push(hit);
    return () => { hit.stopped = true; };
  };
  const player = new world.StageTransport(n => cues.push(n), () => ends++, e => {throw e;});
  function advance(seconds) {
    const end = ctx.currentTime + seconds;
    while (ctx.currentTime < end) {
      ctx.currentTime = Math.min(end, ctx.currentTime + .018);
      timer?.();
    }
  }
  return { player, notes, hits, cues, advance, endCount: () => ends, clock: () => ctx };
}

const chart = (length, name = 'Verse', chords = ['D/F#']) => ({
  beats: length,
  sections: [{name,start:0,end:length}],
  events: chords.map((chord,i) => ({
    chord, start:i*length/chords.length, end:(i+1)*length/chords.length,
  })),
});

for (const [meter, beats] of [['3/4',3], ['4/4',4], ['6/8',2]]) {
  test(meter + ' count-in and tempo stay aligned through a slash bass change', () => {
    const {player,cues,notes,hits,advance,endCount} = setup();
    player.load(chart(beats * 2, 'Verse', ['D/F#','G']), {bpm:120, countIn:1, meter});
    assert.equal(notes.length, 0);
    player.play();
    advance(beats * 1.5 + .1);
    assert.equal(player.playing, false);
    assert.equal(player.position, beats * 2);
    assert.equal(endCount(), 1);
    assert.deepEqual(cues, Array.from({length:beats * 3}, (_,i) => i - beats));
    const bass = notes.filter(n => n.id === 'pick');
    assert.deepEqual(bass.map(n => n.pitch % 12), [6,7]);
    assert.ok(Math.abs(bass[1].time - bass[0].time - beats * .5) < .00001);
    assert.equal(hits.filter(h => h.id === 'rim').length, beats);
    assert.equal(hits.filter(h => h.id === 'hat' && h.time >= bass[0].time).length,
      meter === '6/8' ? 12 : beats * 4);
  });
}

test('A lyrics-only song keeps drum hits and line cues through the ending without phantom notes', () => {
  const {player,notes,hits,cues,advance,endCount} = setup();
  const song = Charts.compile('[Verse]\nAcross the water\nUntil the morning',
    {rhythmOnly:true, intro:1, outro:1, durations:{0:8}});
  assert.equal(song.rhythmOnly, true);
  assert.equal(song.beats, 20);
  player.load(song, {bpm:120, countIn:0, groove:'Worship'});
  player.play();
  advance(10.2);
  assert.equal(endCount(), 1);
  assert.equal(cues.length, 20);
  assert.ok(cues.every((beat,i)=>beat===i));
  assert.ok(hits.some(h=>h.id==='kick' && h.time>=2 && h.time<8));
  assert.ok(hits.some(h=>h.time>=8));
  assert.equal(notes.length, 0);
});

test('Live tempo and sound changes do not rewind, rests clear the harmony, final chord rings out', () => {
  const {player,notes,hits,advance,endCount} = setup();
  player.load(chart(8, 'Outro', ['C',null,'G','C']), {bpm:60,countIn:false});
  player.play();
  advance(1);
  player.update({bpm:120,chords:'grand',groove:'Funk',muted:{bass:true}});
  advance(3.9);
  assert.equal(endCount(), 1);
  assert.equal(notes.filter(n => n.id === 'pick').length, 1);
  assert.equal(notes.filter(n => n.id === 'grand').length, 6);
  assert.ok(!notes.some(n => n.time > .2 && n.time < 2.55));
  const lastKick = hits.filter(h => h.id === 'kick').at(-1);
  assert.ok(lastKick.time > 2.5 && lastKick.time < 2.8);
  assert.ok(hits.every(h => h.time <= lastKick.time));
});

test('Pause, resume, seek, looping, stop and teardown cancel scheduled audio and old cues', async () => {
  const {player,cues,notes,advance,clock,endCount} = setup();
  player.load(chart(8), {bpm:90,countIn:false});
  player.play();
  advance(.4);
  player.pause();
  const frozen = player.position;
  advance(2);
  assert.equal(player.position, frozen);
  assert.ok(notes.every(n => n.stopped));
  player.play();
  advance(.2);
  assert.ok(player.position > frozen);
  player.setLoop(4,6);
  cues.length = 0;
  advance(3.1);
  assert.deepEqual(cues,[4,5,4,5,4]);
  player.setLoop(null);
  player.seek(7);
  advance(.9);
  assert.equal(endCount(),1);
  player.play();
  player.stop();
  assert.equal(player.position,0);
  assert.ok(notes.every(n => n.stopped));
  await player.dispose();
  assert.equal(clock().state,'closed');
});

test('Refuse empty and oversized WAV requests before allocating audio buffers', async () => {
  const {player} = setup();
  await assert.rejects(player.renderWav(),/Add chords/);
  player.load(chart(500),{bpm:30});
  await assert.rejects(player.renderWav(),/12 minutes/);
});

test('A sound switch replaces just the selected voice on the next beat', () => {
  const {player,notes,advance} = setup();
  player.load(chart(8), {bpm:60, countIn:0});
  player.play();
  advance(.42);
  player.update({chords:'grand'});
  advance(.76);
  assert.ok(notes.filter(n => n.id === 'velvet').every(n => n.stopped));
  const piano = notes.filter(n => n.id === 'grand');
  assert.equal(piano.length,3);
  assert.ok(Math.abs(piano[0].time - notes[0].time - 1) < .001);
  assert.equal(notes.filter(n => n.id === 'pick').length,1);
  assert.ok(!notes.find(n => n.id === 'pick').stopped);
});

test('An interrupted output pauses with feedback and preserves the playhead', () => {
  const {player,clock,advance} = setup();
  player.load(chart(8), {bpm:120, countIn:0});
  player.play();
  advance(.8);
  clock().state = 'interrupted';
  assert.throws(() => clock().onstatechange(), /Audio interrupted/);
  assert.equal(player.playing,false);
  assert.equal(player.position,1.5);
  clock().state = 'running';
  player.play();
  advance(.5);
  assert.ok(player.position > 2);
});

test('Timer throttling at a loop boundary does not replay missed bars in a burst', () => {
  const {player,clock,advance,hits} = setup();
  player.load(chart(8), {bpm:120,countIn:0});
  player.setLoop(0,4);
  player.play();
  advance(1.86);
  hits.length=0;
  clock().currentTime += 90;
  advance(.22);
  assert.ok(hits.length && hits.length < 10);
  assert.ok(hits.every(hit => hit.time >= 91.86));
  assert.equal(player.playing,true);
});
