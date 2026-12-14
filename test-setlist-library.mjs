// Exercise the shipped score and persistence code with isolated browser storage.
// No audio context, document or PDF renderer is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { bandControls } from './setlist/feel.mjs';

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
const world = createContext({TextEncoder});
for (const [,script] of read('index.html').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
  if (!script.includes('document.')) runInContext(script, world);
}
for (const file of ['setlist/charts.js','setlist/library.js','setlist/transport.js']) runInContext(read(file), world);
const { openLibrary, makeSet, makeSong, backup, restore, voices, lows,
  genres, applyGenre, starterChart } = world.SongLibrary;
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

function rehearsal(store) {
  const lib = openLibrary(store);
  lib.state.lists.push(makeSet({name:'Rehearsal', songs:[{source:'[C]Home'}]}));
  return lib;
}

test('expanded choices are local to Setlists and retain the previous defaults',()=>{
  const {choices}=world.SongLibrary;
  const legacy=makeSong({source:'[C]Home'});
  assert.deepEqual([legacy.style,legacy.groove,legacy.line,legacy.feel],['Sustain','Worship','Roots',undefined]);
  const studio=runInContext('({style:styles,groove:Object.keys(grooves),line:Object.keys(lines)})',world);
  for(const [field,extra] of Object.entries({style:['Flow'],groove:['Gather','Anthem','Praise'],line:['Walk','Drive']})){
    assert.ok(extra.every(v=>!studio[field].includes(v)));
    assert.deepEqual(Array.from(choices[field]),[...studio[field],...extra]);
  }
});

test('song and section controls respect custom hits, explicit silence and drums-only charts',()=>{
  const old=globalThis.SongLibrary;
  globalThis.SongLibrary=world.SongLibrary;
  try {
    const song=makeSong({source:'[C]Home',style:'Flow',line:'Walk',groove:'Gather'});
    const controls=bandControls(song,false,String);
    assert.match(controls,/data-prop="style" data-value="Flow" aria-pressed="true"/);
    assert.match(controls,/data-prop="groove" data-value="Gather" aria-pressed="true"/);
    assert.doesNotMatch(controls,/data-field=|Piano riff/);
    const feel=bandControls(song,false,String,{line:'Drive',riff:'Cascade',pattern:['1'.repeat(16)]});
    assert.match(feel,/data-field="line" data-v="Drive" aria-pressed="true"/);
    assert.match(feel,/data-field="riff" data-v="Cascade" aria-pressed="true"/);
    assert.doesNotMatch(feel,/data-field="groove"|data-prop=/);
    assert.doesNotMatch(bandControls(song,false,String,{chords:'Off',bass:'Off'}),/Piano riff|data-field="(style|line)"/);
    const drums=bandControls(song,true,String,{});
    assert.match(drums,/data-field="groove" data-v="Anthem"/);
    assert.doesNotMatch(drums,/Piano riff|data-field="(style|line)"/);
  } finally {
    if(old===undefined)delete globalThis.SongLibrary;
    else globalThis.SongLibrary=old;
  }
});

test('the first visit and deleting the final set both leave the library empty and writable', () => {
  const store = storage();
  const first = openLibrary(store);
  assert.deepEqual(structuredClone(first.state),{lists:[],index:0});
  assert.equal(store.data.size,0);
  first.state.lists.push(makeSet({name:'Live',songs:[{source:'[G]Here'}]}));
  assert.equal(first.save(),'');
  first.state.lists.pop();
  assert.equal(first.save(),'');
  const empty = openLibrary(store);
  assert.deepEqual(structuredClone(empty.state),{lists:[],index:0});
  assert.equal(empty.save(),'');
});

test('older sets over six songs still open, play, save edits and back up intact', () => {
  const store = storage();
  const songs = Array.from({length:8},(_,i)=>({title:'Track '+(i+1),source:'[Verse]\n[G]We sing [D]together'}));
  store.setItem('musicandbeats.setlists.1',JSON.stringify({lists:[{name:'Old show',selected:7,songs}],index:0}));
  const lib = openLibrary(store);
  const { lists, index } = lib.state;
  assert.equal(lists[index].songs.length,8);
  assert.equal(lists[index].selected,7);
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
  const edited = makeSet(lists[index]);
  edited.songs[7].bpm=99;
  lists[index]=edited;
  assert.equal(lib.save(),'');
  const reopened=openLibrary(store).state.lists[0];
  assert.equal(backup(reopened),backup(edited));
  assert.equal(backup(restore(backup(reopened))),backup(edited));
});

test('a second set retains edits, song order, auto-advance and selection across reloads', () => {
  const store = storage();
  const lib = rehearsal(store);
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
    key:'',genre:'',starter:false,alternateSource:'',alternateLabel:'',alternateActive:false,alternateDurations:{},
    source:'  Am7      G/B\n  Tonight we sail'});
  const score = compile(song.source,song);
  assert.equal(score.beats,4+6+4*2);
  assert.equal(score.events[1].chord,'G/B');
  assert.equal(score.events[1].label,'F/A');
  song.levels.drums = 0;
  assert.equal(set.songs[0].levels.drums,100);
});

test('Each genre applies a distinct, playable mix without rewriting a chart or its tempo', () => {
  const song = makeSong({source:'[G]Bolt the [C]paper door', key:'G major', meter:'6/8', bpm:109,
    capo:2,transpose:-1,intro:4,outro:0,muted:{bass:true},durations:{0:3}});
  const original = structuredClone(song);
  assert.equal(new Set(genres.map(g => g.id)).size,genres.length);
  assert.equal(new Set(genres.map(g => [g.chords,g.bass,g.groove,g.style,g.line].join('/'))).size,genres.length);
  assert.ok(genres.filter(g => /worship/i.test(g.name)).length >= 3);
  for (const g of genres) {
    assert.ok(g.id && g.name && g.description);
    assert.ok(voices.some(v=>v.id === g.chords) && lows.some(v=>v.id === g.bass));
    assert.ok(world.SongLibrary.choices.groove.includes(g.groove));
    assert.equal(world.StageTransport.grooveSteps(g.groove,'4/4').length,4);
    const mix = applyGenre(song,g.id);
    assert.equal(mix.genre,g.id);
    for (const key of ['chords','bass','groove','style','line','tone','space','swing','levels'])
      assert.deepEqual(mix[key],g[key]);
    for (const key of ['source','key','bpm','meter','transpose','capo','intro','outro','muted','durations'])
      assert.deepEqual(mix[key],song[key]);
    assert.equal(applyGenre(song,g.id,{tempo:true}).bpm,g.bpm);
    assert.equal(applyGenre(song,g.id,{tempo:false}).bpm,song.bpm);
    assert.deepEqual({...applyGenre(mix,'')},{...mix,genre:''});
    mix.levels.chords=0;
    assert.notEqual(g.levels.chords,0);
  }
  assert.deepEqual(structuredClone(song),original);
});

test('Bilingual charts, independent timing and a customized genre survive storage and backups', () => {
  const store=storage();
  const {state,save}=openLibrary(store);
  const song = applyGenre(makeSong({source:'[C]Draw one [G]star', key:'B♭ minor', starter:true,
    alternateSource:'[C]Dibuja [G]una estrella', alternateLabel:'Español', alternateActive:true,
    durations:{0:2,1:2},alternateDurations:{0:1,1:3}}),'acoustic');
  song.chords='glass';
  song.levels.drums=19;
  state.lists.push(makeSet({name:'Two languages',songs:[song]}));
  assert.equal(save(),'');
  const saved=openLibrary(store).state.lists[0];
  assert.deepEqual(saved.songs.at(-1),song);
  assert.deepEqual(restore(backup(saved)).songs.at(-1),song);
  assert.equal(song.key,'B♭ minor');
  assert.equal(song.genre,'acoustic');
  assert.equal(song.alternateActive,true);
  assert.equal(song.starter,true);
  assert.notDeepEqual(song.durations,song.alternateDurations);
  const legacy = restore(backup({songs:[{source:'G',chords:'organ',bpm:68}]})).songs[0];
  assert.equal(legacy.genre,'');
  assert.equal(legacy.chords,'organ');
  assert.equal(legacy.bpm,68);
  const bad=makeSong({source:'C',genre:'unknown',key:[],starter:1,alternateSource:{},alternateLabel:22,
    alternateActive:true,alternateDurations:{'bogus':1,0:65,2:-1}});
  assert.deepEqual(bad,makeSong({source:'C'}));
  assert.throws(()=>makeSong({source:'C',alternateSource:'x'.repeat(100001)}),/100,000/);
});

test('An explicit starter progression skips headings and metadata and leaves editable, timed chords', () => {
  const source = 'Title: North\nKey: G\n\n1. Open the gate\nTrace the sun across the bay\n\n[Chorus]\nHold this line\nBridge: Then repeat';
  const pattern = ['G','D/F#','Em','C'];
  const generated=starterChart(source,pattern,'4/4');
  assert.equal(generated,'Title: North\nKey: G\n\n[Verse 1]\n[G]Open the gate\n[D/F#]Trace the sun [Em]across the bay\n\n[Chorus]\n[C]Hold this line\nBridge: [G]Then repeat');
  for (const [meter,bars] of [['4/4',4],['3/4',3],['6/8',2]]) {
    const score=compile(generated,{meter});
    assert.equal(score.beats,5*bars);
    assert.deepEqual(Array.from(score.events,e=>e.chord),[...pattern,'G']);
    assert.equal(score.warnings.length,0);
  }
  assert.equal(starterChart(generated,['A']),generated);
  assert.equal(starterChart('  Only five words in here',['A','D'],'3/4'),'  [A]Only five words [D]in here');
});

test('A starter never replaces existing chords, adds notes to blanks, or runs on import', () => {
  for (const source of ['[C]One\nTwo','G  Em\nDry ink','[Verse] D/F#\nPlain words','1. [G]Open the door',
    '| F#m | B |\nPlain words','[N.C.]Near\nFar','[Verse]\n\n[Chorus]\n','']) {
    assert.equal(starterChart(source,['A','G']),source);
  }
  assert.throws(()=>starterChart('Plain words',['Am','bogus']),/valid chords/);
  const lyrics='[Verse]\nNo chords here';
  assert.equal(makeSong({source:lyrics,genre:'worship'}).source,lyrics);
});

test('malformed sets, unsupported formats and oversized imports cannot replace a working list', () => {
  const lib = rehearsal(storage());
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
  const store = storage(), lib = rehearsal(store);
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
  for (const getItem of [() => {throw Error('blocked');}, () => '{', () => '{"lists":{}}']) {
    let writes = 0;
    const library = openLibrary({getItem,setItem(){writes++;}});
    assert.equal(library.state.lists.length,0);
    assert.match(library.save(),/export/i);
    assert.equal(writes,0);
  }
  assert.match(openLibrary(undefined).save(),/export/i);
});

test('a stale tab cannot overwrite a saved change or repopulate cleared site data', () => {
  const store = storage(), a = rehearsal(store);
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
