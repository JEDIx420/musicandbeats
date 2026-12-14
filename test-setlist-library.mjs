// Exercise the shipped score and persistence code with isolated browser storage.
// No audio context, document or PDF renderer is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
const world = createContext({TextEncoder});
for (const [,script] of read('index.html').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
  if (!script.includes('document.')) runInContext(script, world);
}
for (const file of ['setlist/charts.js','setlist/library.js']) runInContext(read(file), world);
const { openLibrary, makeSet, makeSong, backup, restore, voices, lows } = world.SongLibrary;
const { split, compile } = world.Charts;
const { parseChord, grooves } = runInContext('({parseChord,grooves})', world);

function storage() {
  const data = new Map();
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    data,
  };
}

test('the example set opens offline with playable instruments and timed lyrics', () => {
  const { lists, index } = openLibrary(storage()).state;
  assert(lists[index].songs.length >= 4);
  for (const s of lists[index].songs) {
    assert(voices.some(v => v.id === s.chords));
    assert(lows.some(v => v.id === s.bass));
    assert(Object.hasOwn(grooves,s.groove));
    const chart = compile(s.source,s);
    assert.equal(chart.warnings.length,0,s.title);
    assert(chart.lines.some(line => line.text && line.chords.length));
    assert(chart.events.every(e => e.chord === null || parseChord(e.chord)));
    assert(chart.beats > 0);
    assert.equal(chart.events.at(-1).end, chart.beats);
    assert.equal(chart.sections[0].name,'Intro');
    assert.equal(chart.sections.at(-1).name,'Outro');
  }
});

test('a second set retains edits, song order, auto-advance and selection across reloads', () => {
  const store = storage();
  const lib = openLibrary(store);
  const original = backup(lib.state.lists[0]);
  const gig = makeSet({name:'Acoustic', songs:split([
    'Rooftop\nTempo: 72\n[Dm]Lights [G/B]above',
    'Paper Wings\n| C G | Am F |',
    'Gates\n[D]Come [A]inside',
  ])});
  lib.state.index = lib.state.lists.push(gig)-1;
  assert.equal(lib.save(),'');
  const second = openLibrary(store);
  const edited = second.state.lists[second.state.index];
  assert.equal(edited.songs[0].bpm,72);
  edited.songs.splice(1,1);
  edited.songs.reverse();
  edited.songs[0].bpm = 108;
  edited.name = 'Sunday session';
  edited.selected = 1;
  edited.continuous = true;
  assert.equal(second.save(),'');
  const reopened = openLibrary(store).state;
  assert.equal(reopened.index,1);
  assert.equal(backup(reopened.lists[0]),original);
  assert.equal(backup(reopened.lists[1]),backup(edited));
  assert.deepEqual(Array.from(reopened.lists[1].songs,s => s.title),['Gates','Rooftop']);
});

test('a portable JSON set round-trips the chart, timing, tone, backing, mixer and capos', () => {
  const [chart] = split('Title: Sunset\r\nCapo 2 | 6/8 | 96 BPM\r\n  Am7      G/B\r\n  Tonight we sail');
  const settings = {
    transpose:-2, intro:0, outro:4, beatsPerChord:3, countIn:2,
    groove:'Funk', chords:'reed', bass:'sub', style:'Arp', line:'Pocket',
    tone:0, space:48, swing:24, theme:'dawn', durations:{0:4,1:6},
    levels:{drums:100,chords:0,bass:30}, muted:{drums:false,chords:true,bass:false},
  };
  const set = makeSet({name:'Road', songs:[{...chart,...settings}]});
  const data = backup(set);
  const copy = restore(data);
  assert.deepEqual(JSON.parse(data),{format:'musicandbeats.setlist',version:1,setlist:structuredClone(set)});
  assert.equal(backup(copy),data);
  const song = copy.songs[0];
  assert.deepEqual(structuredClone(song),{...settings,title:'Sunset',capo:2,bpm:96,meter:'6/8',
    source:'  Am7      G/B\n  Tonight we sail'});
  const score = compile(song.source,song);
  assert.equal(score.beats,4+6+4*2);
  assert.equal(score.events[1].chord,'G/B');
  assert.equal(score.events[1].label,'F/A');
  song.levels.drums = 0;
  assert.equal(set.songs[0].levels.drums,100);
});

test('malformed sets, unsupported formats and oversized imports cannot replace a working list', () => {
  const lib = openLibrary(storage());
  const original = backup(lib.state.lists[0]);
  const chart = {source:'C'.repeat(100000)};
  assert.equal(makeSong(chart).source.length,100000);
  assert.equal(makeSet({songs:Array(100).fill({source:'C'})}).songs.length,100);
  assert.throws(() => restore('bad JSON'));
  for (const data of [{format:'jam',version:1},{format:'musicandbeats.setlist',version:2}])
    assert.throws(() => restore(JSON.stringify({...data,setlist:{songs:[]}})));
  for (const songs of [null,{},[null],[{}],[{source:0}],[{source:chart.source+'D'}],Array(101).fill({source:'C'})])
    assert.throws(() => restore(backup({songs})));
  assert.equal(backup(lib.state.lists[0]),original);
});

test('empty sets and out-of-range imported values normalize before playback', () => {
  const empty = restore(backup({songs:[],name:'  ',selected:4}));
  assert.equal(empty.selected,0);
  assert(empty.name);
  const bad = makeSong({source:'C',bpm:-1,capo:21,transpose:13,meter:'5/4',groove:'missing',
    chords:'sub',bass:'reed',style:'?',line:'?',intro:9,outro:-1,countIn:5,beatsPerChord:0.5,
    levels:{drums:-1,chords:101},muted:{bass:'false'},durations:{bad:1,0:0,1:-3,2:65,3:2.5}});
  assert.deepEqual(bad,makeSong({source:'C'}));
});

test('quota failure keeps the previous snapshot and the current set can still be exported or retried', () => {
  const store = storage(), lib = openLibrary(store);
  assert.equal(lib.save(),'');
  const old = lib.state.lists[0].name;
  lib.state.lists[0].name = 'Long rehearsal';
  const write = store.setItem;
  store.setItem = () => { throw Error('quota exceeded'); };
  assert.match(lib.save(),/export/i);
  assert.equal(openLibrary(store).state.lists[0].name,old);
  assert.equal(restore(backup(lib.state.lists[0])).name,'Long rehearsal');
  store.setItem = write;
  assert.equal(lib.save(),'');
  assert.equal(openLibrary(store).state.lists[0].name,'Long rehearsal');
});

test('blocked or unreadable storage never silently overwrites a previous library', () => {
  for (const getItem of [() => {throw Error('blocked');}, () => '{', () => '{"lists":[]}']) {
    let writes = 0;
    const library = openLibrary({getItem,setItem(){writes++;}});
    assert(library.state.lists.length > 0);
    assert.match(library.save(),/export/i);
    assert.equal(writes,0);
  }
  assert.match(openLibrary(undefined).save(),/export/i);
});

test('a stale tab cannot overwrite a saved change or repopulate cleared site data', () => {
  const store = storage(), a = openLibrary(store);
  assert.equal(a.save(),'');
  const b = openLibrary(store);
  a.state.lists[0].name = 'Afternoon';
  b.state.lists[0].name = 'Evening';
  assert.equal(a.save(),'');
  assert.match(b.save(),/another tab/i);
  assert.equal(openLibrary(store).state.lists[0].name,'Afternoon');
  assert.equal(restore(backup(b.state.lists[0])).name,'Evening');
  store.data.clear();
  assert.match(a.save(),/another tab/i);
  assert.equal(store.data.size,0);
});
