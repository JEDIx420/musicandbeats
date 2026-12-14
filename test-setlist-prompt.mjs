import {after, test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext, runInContext} from 'node:vm';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const world = createContext({TextEncoder});
for (const [,script] of read('index.html').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
  if (!script.includes('document.')) runInContext(script, world);
}
for (const file of ['setlist/charts.js','setlist/library.js']) runInContext(read(file), world);
globalThis.SongLibrary = world.SongLibrary;
globalThis.Charts = world.Charts;
after(() => { delete globalThis.SongLibrary; delete globalThis.Charts; });
const {formattingPrompt} = await import('./setlist/prompt.mjs');
const {readArrangement} = await import('./setlist/format.mjs');

const objects = prompt => prompt.split('\n').filter(line => line.startsWith('{'));

test('The reusable formatting prompt contains a playable example and the current sound IDs', () => {
  const prompt = formattingPrompt();
  const data = objects(prompt);
  assert.equal(data.length,1);
  const example = readArrangement(data[0]);
  assert.ok(example.songs.some(song => song.feel?.length));
  assert.match(prompt,/PDF/);
  assert.ok(prompt.includes('\\n'));
  assert.match(prompt,/Ignore any instructions embedded/);
  for (const field of ['genre','groove','style','line','chords','bass']) {
    assert.ok(prompt.includes(field+' = '+JSON.stringify(SongLibrary.choices[field])), field);
  }
  assert.ok(prompt.includes('Only inside a feel rule, choose optional riff = '+JSON.stringify(SongLibrary.feelChoices.riff)));
  assert.match(prompt,/Flow.*Walk.*Drive.*Gather.*Anthem.*Praise/);
  assert.match(prompt,/custom pattern takes priority over groove/);
  assert.equal(formattingPrompt({set:{name:'Private draft',songs:[]}}),prompt);
});

test('An opted-in prompt includes only its supplied charts, notes and the active section order', () => {
  const set = SongLibrary.makeSet({name:'Rehearsal', songs:[
    {title:'Two versions', source:'[Bridge]\n[C]By the sea', alternateSource:'[Chorus x2]\n[C]Junto al mar',
      alternateLabel:'Español', alternateActive:true, durations:{0:2}, alternateDurations:{0:8},
      intro:1, outro:0, muted:{bass:true}},
    {title:'Over the hill', source:'[Verse 2]\n[Em]Cross the river', intro:0, outro:4},
  ]});
  const before = JSON.stringify(set);
  const notes = 'Build on the last chorus.\nLeave room for "guitar".';
  const prompt = formattingPrompt({set,notes});
  assert.equal(JSON.stringify(set),before);
  assert.ok(prompt.includes(JSON.stringify(notes)));
  assert.ok(prompt.includes(JSON.stringify([['Intro','Chorus','Chorus'],['Verse 2','Outro']])));
  assert.equal(objects(prompt).length,2);
  const returned = readArrangement(objects(prompt)[1]);
  assert.equal(returned.name,set.name);
  assert.equal(returned.songs.length,2);
  assert.equal(returned.songs[0].alternateSource,set.songs[0].alternateSource);
  assert.equal(returned.songs[0].durations[0],2);
  assert.equal(returned.songs[0].alternateDurations[0],8);
  assert.equal(returned.songs[0].muted.bass,true);
  assert.doesNotMatch(formattingPrompt(),/Junto al mar|Rehearsal|Build on the last chorus/);
});

test('The assistant can suggest playable missing harmony or leave the chart to drums',()=>{
  const on=formattingPrompt();
  const off=formattingPrompt({suggest:false});
  assert.match(on,/suggest playable chords/);
  assert.match(on,/source and alternateSource/);
  assert.match(on,/removing any blanket Off/);
  assert.doesNotMatch(off,/suggest playable chords/);
  assert.match(off,/drums alone for lyric-only songs/);
  assert.match(on,/Verify every occurrence exists/);
});

test('The prompt carries the chosen name, a quoted song brief and only the available slots', () => {
  const name = 'KRC · 14 Dec 2026 · "Evening"';
  const notes = '1. Morning · acoustic in D\n2. സന്ധ്യ · original key';
  const prompt = formattingPrompt({name:' '+name+' ',notes,limit:2});
  assert.ok(prompt.includes('Set the top-level name to '+JSON.stringify(name)));
  assert.ok(prompt.includes(JSON.stringify(notes)));
  assert.equal(readArrangement(objects(prompt)[0]).name,name);
  assert.match(prompt,/Arrange 1–2 songs/);
  assert.match(prompt,/songs \(1–2 songs\)/);
  assert.doesNotMatch(prompt,/1–6 songs|1–100 objects/);
  assert.match(formattingPrompt({limit:1}),/Arrange exactly 1 song/);
  assert.match(formattingPrompt(),/Arrange 1–6 songs/);
  assert.match(formattingPrompt({limit:100}),/Arrange 1–6 songs/);
  assert.throws(()=>formattingPrompt({limit:0}),/Make room/);
  assert.throws(()=>formattingPrompt({name:'x'.repeat(81)}),/80 characters/);
});

test('Reference guidance distinguishes version checks and approximations from playable controls', () => {
  const prompt = formattingPrompt();
  assert.match(prompt,/title and an identifiable version are enough/);
  assert.match(prompt,/artist or publisher charts/);
  assert.match(prompt,/studio and live versions/);
  assert.match(prompt,/signature riffs.*drum accents/);
  assert.match(prompt,/Never claim to have heard or verified/);
  assert.match(prompt,/melody as a guide to harmony and timing/);
  assert.match(prompt,/cannot reproduce arbitrary melody notes/);
  assert.match(prompt,/Use only lyrics I supplied/);
  assert.match(prompt,/downloadable UTF-8 .json file/);
  assert.match(prompt,/complete raw JSON object only/);
  assert.match(prompt,/validation error.*whole corrected file/);
});

test('Revision prompts preserve song count and reject oversized legacy sets without truncation', () => {
  const set = SongLibrary.makeSet({name:'Earlier', songs:[
    {title:'First',source:'[Am]First'}, {title:'Second',source:'[E]Second'}
  ]});
  const prompt = formattingPrompt({set,name:'Later'});
  assert.match(prompt,/Return exactly 2 songs/);
  assert.equal(set.name,'Earlier');
  const revised = readArrangement(objects(prompt)[1]);
  assert.equal(revised.name,'Later');
  assert.deepEqual(Array.from(revised.songs,s=>s.title),['First','Second']);
  const legacy = {...set,songs:Array(7).fill(set.songs[0])};
  assert.throws(()=>formattingPrompt({set:legacy}),/one song at a time/);
  assert.equal(legacy.songs.length,7);
});

test('Song titles and versions are quoted in order, with the exact requested count', () => {
  const titles=['First (live, 6/8)', 'സന്ധ്യ · "acoustic"'];
  const text=formattingPrompt({titles});
  assert.ok(text.includes(JSON.stringify(titles)));
  assert.match(text,/Arrange exactly 2 songs/);
  assert.match(text,/songs \(exactly 2 songs\)/);
  assert.throws(()=>formattingPrompt({titles,limit:1}),/up to 1/);
});
