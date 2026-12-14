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
  // Exercise the real WAV renderer and compare its scheduled events with
  // the live clock. The stub records calls and returns silent audio buffers.
  class OfflineClock extends Clock {
    constructor(channels, frames) { super(); this.frames = frames; }
    async startRendering() { return this.createBuffer(2, this.frames); }
  }
  const world = createContext({
    AudioContext: Clock, OfflineAudioContext: OfflineClock,
    setInterval: f => (timer = f), clearInterval: () => (timer = null),
    setTimeout: f => f(), TextEncoder,
  });
  for (const src of sources) runInContext(src, world);
  runInContext(transport, world);
  world.layeredBank = () => ({
    play(id, pitch, time, length, level) {
      const note = { id, pitch, time, length, level };
      notes.push(note);
      return (_,at) => { note.stopped = true; note.stopTime ??= at; };
    },
  });
  world.createClassicDrums = () => (id, time, level) => {
    const hit = { id, time, level };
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

test('Section rules merge by written occurrence and reset at the next section', () => {
  const {player,notes,hits,advance} = setup();
  const song = Charts.compile('[Verse]\n[C]Sail out\n[Chorus x2]\n[F]Once more\n[Bridge]\n[Am]Home',
    {intro:1,outro:1});
  const feel = [
    {section:'Intro', drums:'Off', bass:'Off', chords:'pad'},
    {section:'Verse', drums:'Light', energy:35, chords:'grand'},
    {section:'Chorus', occurrence:2, energy:100, bass:'sub', line:'Pulse'},
    {section:' chorus ', drums:'Full', groove:'House', style:'Arp', chords:'organ', energy:60},
    {section:'Outro', drums:'Off', bass:'Off', chords:'Off'},
  ];
  const resolved = player.constructor.sectionFeel(song.sections,feel);
  assert.equal(resolved[2].energy,60);
  assert.equal(resolved[3].energy,100);
  assert.equal(resolved[3].style,'Arp');
  assert.equal(Object.keys(resolved[4]).length,0);
  player.load(song,{feel,bpm:120,countIn:0});
  player.play();
  advance(12.2);
  const atBar = (events,i) => events.filter(e=>e.time>=2*i && e.time<2*(i+1));
  assert.deepEqual(atBar(notes,0).map(n=>n.id),['pad','pad','pad']);
  assert.equal(atBar(hits,0).length,0);
  const verse = atBar(hits,1);
  assert.ok(verse.some(h=>h.id==='rim'));
  assert.ok(!verse.some(h=>h.id==='snare'));
  assert.ok(verse.length<atBar(hits,4).length);
  assert.equal(atBar(notes,1).filter(n=>n.id==='grand').length,3);
  for(const i of [2,3]) {
    assert.equal(atBar(hits,i).filter(h=>h.id==='kick').length,4);
    assert.equal(atBar(notes,i).filter(n=>n.id==='organ').length,8);
  }
  const organ = i => atBar(notes,i).find(n=>n.id==='organ');
  assert.ok(Math.abs(organ(2).level / organ(3).level - .6)<1e-8);
  assert.equal(atBar(notes,2).filter(n=>n.id==='pick').length,1);
  assert.equal(atBar(notes,3).filter(n=>n.id==='sub').length,5);
  assert.deepEqual(atBar(notes,4).map(n=>n.id),['velvet','velvet','velvet','pick']);
  assert.equal(atBar(hits,4).filter(h=>h.id==='kick').length,2);
  assert.equal(atBar(notes,5).length+atBar(hits,5).length,0);
  assert.ok(atBar(notes,4).every(n=>n.stopTime<10.03));
});

for (const [meter,bar,steps] of [['4/4',4,16],['3/4',3,12],['6/8',2,12]]) {
  test(meter+' exact step maps, swing and dynamic ramps follow the section clock', () => {
    const {player,hits,advance} = setup();
    const pattern = [0,1,4,steps-1].map(pos=>'0'.repeat(pos)+'1'+'0'.repeat(steps-pos-1));
    const song = chart(3*bar,'Verse');
    song.sections = [{name:'Verse',start:0,end:2*bar},{name:'Outro',start:2*bar,end:3*bar}];
    const feel = [
      {section:'Verse',pattern,swing:100,energy:20,endEnergy:100},
      {section:'Outro',pattern,swing:0},
    ];
    player.load(song,{meter,bpm:120,countIn:0,feel});
    player.play();
    advance(1.5*bar+.1);
    const dt = .5*bar/steps;
    assert.deepEqual(hits.map(h=>h.id),Array(3).fill(['kick','snare','hat','rim']).flat());
    assert.ok(Math.abs((hits[1].time-hits[0].time)/dt - 1.45)<1e-8);
    assert.ok(Math.abs((hits[9].time-hits[8].time)/dt - 1)<1e-8);
    assert.ok(Math.abs(hits[0].level-.98*.2)<1e-8);
    assert.ok(Math.abs(hits[7].level-.72)<1e-8);
    assert.ok(hits[4].level > hits[0].level && hits[4].level < hits[7].level);
  });
}

test('Explicit fills respect step maps, count-in, song mutes and subsequent pattern edits', () => {
  const {player,hits,notes,advance} = setup();
  const pattern = Array(4).fill('0'.repeat(16));
  const rule = {section:'Intro', drums:'Full', bass:'sub', chords:'grand', line:'Pulse', pattern, fill:true};
  player.load(chart(4,'Intro'),{feel:[rule],bpm:120,countIn:1,muted:{chords:true,bass:true,drums:true}});
  player.play();
  advance(4.2);
  assert.equal(notes.length,0);
  assert.equal(hits.length,5);
  assert.ok(hits.every(h=>h.time<2));
  player.update({countIn:0,muted:{chords:false,bass:false,drums:false}});
  hits.length=0;
  player.play();
  advance(2.2);
  assert.deepEqual(hits.map(h=>h.id),['snare','rim']);
  assert.equal(notes.filter(n=>n.id==='sub').length,5);
  player.update({feel:[{...rule,fill:false}]});
  hits.length=0;
  player.play();
  advance(2.2);
  assert.equal(hits.length,0);
  player.update({meter:'3/4'});
  player.play();
  advance(.25);
  assert.ok(hits.some(h=>h.id==='kick')); // A 16-step map can't silently change into a 12-step map.
});

test('Live and WAV use the same section voices, dynamics, step maps and ending', async () => {
  const song = Charts.compile('[Chorus x2]\n[C]Hold',{intro:1,outro:1});
  const options = {bpm:240,countIn:0,feel:[
    {section:'Intro',bass:'Off',drums:'Off'},
    {section:'Chorus',style:'Strum',chords:'pluck',energy:40,endEnergy:90},
    {section:'Chorus',occurrence:2,pattern:['1000000000000000','0000100000000000',
      '0000000100000000','0000000000000010'],swing:43},
    {section:'Outro',chords:'bow',bass:'Off',style:'Arp',drums:'Full',groove:'House'},
  ]};
  const live=setup(), offline=setup();
  live.player.load(song,options);
  live.player.play();
  live.advance(4.2);
  offline.player.load(song,options);
  const wav=await offline.player.renderWav();
  assert.equal(wav.byteLength,44+5*44100*4);
  assert.equal(offline.notes.filter(n=>n.id==='bow').length,8);
  assert.equal(offline.hits.filter(h=>h.id==='kick' && h.time>=3).length,4);
  for (const key of ['notes','hits']) {
    const fingerprint = (events, origin) => events.map(e =>
      [e.id,e.pitch,e.level,e.length,Math.round((e.time-origin)*1e6)]);
    assert.deepEqual(fingerprint(live[key],live.notes[0].time),fingerprint(offline[key],0));
  }
});

test('Live energy changes leave held notes ringing and a loop keeps its chorus number', () => {
  const {player,notes,advance} = setup();
  const song = Charts.compile('[Chorus x2]\n[C]Home');
  const setEnergy = energy => [{section:'Chorus',occurrence:2,chords:'pad',energy}];
  player.load(song,{bpm:120,countIn:0,feel:setEnergy(40)});
  player.setLoop(4,8);
  player.play();
  advance(.18);
  player.update({feel:setEnergy(80)});
  advance(1.2);
  assert.equal(notes.length,4);
  assert.ok(notes.every(n=>!n.stopped));
  advance(.8);
  const pad = notes.filter(n=>n.id==='pad');
  assert.equal(pad.length,6);
  assert.equal(pad[3].level,2*pad[0].level);
  player.update({feel:[{section:'Chorus',occurrence:2,chords:'Off'}]});
  advance(.4);
  assert.ok(pad.every(n=>n.stopped));
  assert.ok(!notes.at(-1).stopped);
  assert.equal(notes.at(-1).id,'pick');
});

test('A live tempo drop holds the original piano and bass through the new change time', () => {
  const {player,notes,advance,endCount} = setup();
  player.load(chart(8,'Verse',['Am','C']), {bpm:120,countIn:0,chords:'grand'});
  player.play();
  advance(.39);
  const held = notes.slice();
  assert.equal(held.length,4);
  player.update({bpm:60});
  advance(2.8);
  assert.equal(notes.length,4);
  assert.ok(held.every(n=>!n.stopped));
  advance(1);
  const change = notes[4].time;
  assert.ok(change - held[0].time > 3.3);
  for (const n of held) {
    assert.equal(n.stopTime, change);
    assert.ok(n.time + n.length > change);
  }
  advance(4);
  assert.equal(endCount(),1);
  assert.ok(notes.every(n=>n.stopped));
});

for (const [meter, bar, div] of [['4/4',4,4],['3/4',3,4],['6/8',2,6]]) {
  test(meter+' worship grooves match their previews, preserve slash bass and leave rests clear', () => {
    for (const groove of ['Gather','Anthem','Praise']) {
      const {player,notes,hits,advance} = setup();
      const line = groove === 'Gather' ? 'Walk' : 'Drive';
      player.load(chart(3*bar,'Verse',['D/F#','G',null]), {
        bpm:120, countIn:0, style:'Flow', chords:'pad', meter, groove, line,
        feel:[{section:'Verse', riff:'Answer'}]
      });
      player.play();
      advance(3*bar*.5+.2);
      const start=notes[0].time, duration=bar*.5;
      const steps=player.constructor.grooveSteps(groove,meter);
      for(const [i,id] of ['kick','snare','hat','rim'].entries()){
        const actual=hits.filter(h=>h.id===id&&h.time<start+duration-.001)
          .map(h=>Math.round((h.time-start)*div*2));
        assert.deepEqual(actual, Array.from(steps[i]));
      }
      const bass=notes.filter(n=>n.id==='pick');
      assert.equal(bass[0].pitch%12,6);
      assert.ok(bass.some(n=>n.pitch%12===7 && Math.abs(n.time-start-duration)<1e-5));
      assert.ok(bass.some(n=>![6,7].includes(n.pitch%12)));
      assert.ok(notes.some(n=>n.id==='grand' && n.pitch>=67 && n.time>start+duration));
      assert.ok(notes.every(n=>n.time<start+2*duration-.001));
      assert.ok(hits.some(h=>h.time>start+2*duration));
    }
  });
}

test('A custom pattern overrides worship drums and Off silences figures and bass', () => {
  const {player,notes,hits,advance} = setup();
  const empty='0'.repeat(16);
  const pattern=['0001'+empty.slice(4),empty,empty,empty];
  player.load(chart(4), {bpm:120,countIn:0,style:'Flow',line:'Drive',groove:'Praise',
    feel:[{section:'Verse',riff:'Climb',chords:'Off',bass:'Off',pattern}]});
  player.play();
  advance(2.2);
  assert.equal(notes.length,0);
  assert.deepEqual(hits.map(h=>h.id),['kick']);
});

test('The live band and WAV play identical drum variations, riffs and bass pickups', async () => {
  const options={bpm:120,countIn:0,style:'Flow',line:'Drive',groove:'Anthem',chords:'grand',
    feel:[{section:'Chorus',riff:'Cascade',fill:true}]};
  const song=chart(16,'Chorus',['G','C','Em','Am']);
  const live=setup(),wav=setup();
  live.player.load(song,options);
  live.player.play();
  live.advance(8.3);
  wav.player.load(song,options);
  await wav.player.renderWav();
  const events=(band,part)=>band[part].map(n=>[n.id,n.pitch,n.level,Math.round((n.time-band.notes[0].time)*1000)]);
  for(const part of ['notes','hits']) assert.deepEqual(events(live,part),events(wav,part));
  const changes=events(live,'notes').filter(n=>n[0]==='pick');
  assert.deepEqual(changes.filter(n=>[1750,2000].includes(n[3])).map(n=>n[1]%12),[11,0]);
  assert.ok(new Set(live.hits.filter(h=>h.id==='snare').map(n=>n.level)).size>=3);
});
