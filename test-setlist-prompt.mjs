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
