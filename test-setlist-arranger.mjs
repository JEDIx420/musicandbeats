import './setlist/transport.js';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { draftTracks, spliceSong, progression, starter } from './setlist/arranger.mjs';

// The module only needs the browser's SongLibrary binding. Keep Studio and
// the chart parser in an isolated context with no storage or audio devices.
const read = path => readFileSync(new URL(path,import.meta.url),'utf8');
const world = createContext({TextEncoder});
for (const [,script] of read('index.html').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
  if (!script.includes('document.')) runInContext(script,world);
}
for (const path of ['setlist/charts.js','setlist/library.js']) runInContext(read(path),world);
globalThis.SongLibrary = world.SongLibrary;
after(() => { delete globalThis.SongLibrary; });

test('Import defaults to the worship band and respects the written tempo, meter and key', () => {
  const rows = world.Charts.split('Title: Sail\nRaise the sail\n---\nTitle: River\nKey: Dm | 6/8 | 103 BPM\n[Dm]Down the river');
  const original = JSON.stringify(rows);
  const [first,second] = draftTracks(rows);
  const piano = SongLibrary.genres.find(g=>g.id==='worship-band');
  assert.deepEqual([first.style,first.line,first.groove],['Flow','Walk','Gather']);
  assert.equal(first.genre,piano.id);
  assert.equal(first.bpm,piano.bpm);
  assert.equal(first.chords,piano.chords);
  assert.equal(first.source,'Raise the sail');
  assert.equal(first.starter,false);
  assert.deepEqual([second.bpm,second.meter,second.key],[103,'6/8','Dm']);
  assert.equal(JSON.stringify(rows),original);
  assert.equal(draftTracks(rows,4).length,2);
  assert.throws(()=>draftTracks(rows,5),/6 songs/);
});

test('Reordering before, after and across the selected song keeps that song active', () => {
  const songs = draftTracks(['North','West','South'].map(title=>({title,source:'[G]Map'})));
  const set = {songs,selected:1}, active = songs[1];
  for (const [from,to,expected] of [[0,2,0],[0,1,1],[2,0,2],[0,-1,2]]) {
    spliceSong(set,from,to);
    assert.equal(set.selected,expected);
    assert.equal(songs[expected],active);
  }
  assert.deepEqual(songs.map(s=>s.title),['North','South','West']);
});

test('A bilingual starter uses the same progression and clears timing only for rewritten lyrics', () => {
  const song = SongLibrary.makeSong({source:'Distant light\nPast the bay', alternateSource:'Luz lejana\nTras la bahía',
    alternateLabel:'Español', alternateActive:true, durations:{0:6}, alternateDurations:{1:7}});
  assert.deepEqual(progression('Gm'),['Gm','Eb','Bb','F']);
  const draft = starter(song,'Gm',0);
  assert.equal(draft.starter,true);
  assert.equal(draft.alternateActive,true);
  assert.equal(draft.alternateLabel,'Español');
  assert.equal(draft.source,'[Gm]Distant light\n[Eb]Past the bay');
  assert.equal(draft.alternateSource,'[Gm]Luz lejana\n[Eb]Tras la bahía');
  assert.deepEqual([Object.keys(draft.durations),Object.keys(draft.alternateDurations)],[[],[]]);
  const mixed = starter({...song,source:'[C]Distant light'},'C',1);
  assert.equal(mixed.source,'[C]Distant light');
  assert.equal(mixed.durations[0],6);
  assert.equal(mixed.alternateDurations[1],undefined);
  assert.equal(song.alternateDurations[1],7);
});

test('Add chords restores harmony on a fully silenced chart and leaves partial rests alone',()=>{
  const song=SongLibrary.makeSong({source:'[Verse]\nCome along\n[Chorus]\nHere we go',intro:0,outro:0,
    feel:[{section:'Verse',chords:'Off',bass:'Off'},{section:'Chorus',chords:'Off',bass:'Off',drums:'Full'}]});
  const chart=world.Charts.compile(song.source,{...song,rhythmOnly:true});
  const withChords=starter(song,'C',0,chart.sections);
  assert.deepEqual(structuredClone(withChords.feel),[{section:'Chorus',drums:'Full'}]);
  assert.equal(song.feel[0].chords,'Off');
  song.feel[1].chords='grand';
  assert.deepEqual(starter(song,'C',0,chart.sections).feel,song.feel);
});
