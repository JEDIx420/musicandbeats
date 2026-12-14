import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { exampleArrangement, readArrangement, reviewArrangement, writeArrangement, validateSongFeel } from './setlist/format.mjs';

const read = path => readFileSync(new URL(path,import.meta.url),'utf8');
const world = createContext({TextEncoder});
for (const [,script] of read('index.html').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
  if (!script.includes('document.')) runInContext(script,world);
}
for (const path of ['setlist/charts.js','setlist/library.js']) runInContext(read(path),world);
globalThis.SongLibrary=world.SongLibrary;
globalThis.Charts=world.Charts;
after(()=>{delete globalThis.SongLibrary;delete globalThis.Charts;});

const { genres, makeSet, makeSong, backup, applyGenre, openLibrary } = SongLibrary;
const song = {title:'Pale dusk', source:'[Verse 1]\n[G]Lift your voice\n[Chorus x2]\n[D]Call it home'};
const doc = (row={}, set={})=>JSON.stringify({format:'musicandbeats.arrangement',version:1,
  name:'Tonight',songs:[{...song,...row}],...set});
const digits = steps => ['1000','0001','1010','0000'].map(bits=>bits.repeat(steps/4));

test('new AI imports accept one through six songs, including setlist backups',()=>{
  assert.equal(SongLibrary.maxSongs,6);
  const name='KRC · 14 Dec 2026';
  for(const count of [1,2,3,4,5,6]){
    const songs=Array.from({length:count},(_,i)=>({...song,title:'Song '+(i+1)}));
    const input={name,songs,selected:count-1};
    for(const text of [doc({},input),backup(input)]){
      const result=readArrangement(text);
      assert.equal(result.name,name);
      assert.equal(result.selected,count-1);
      assert.deepEqual(Array.from(result.songs,s=>s.title),songs.map(s=>s.title));
      assert.deepEqual(reviewArrangement(text).next().set,result);
    }
  }
  for(const count of [0,7,100]){
    const input={name,songs:Array(count).fill(song)};
    for(const text of [doc({},input),backup(input)]){
      const message=count?new RegExp(count+' songs.*up to 6 songs'):/1 to 6 songs/;
      assert.throws(()=>readArrangement(text),message);
      assert.throws(()=>reviewArrangement(text),message);
    }
  }
});

test('the prompt example imports, including a distinct last chorus and a four-bar ending',()=>{
  const json = exampleArrangement();
  assert.deepEqual(JSON.parse(read('docs/arrangement-example.json')),JSON.parse(json));
  const set = readArrangement(json);
  const first = set.songs[0];
  const chart = Charts.compile(first.source,first);
  assert.deepEqual(Array.from(chart.sections,s=>s.name),['Intro','Verse','Chorus','Bridge','Chorus','Outro']);
  const end = chart.sections.at(-1);
  assert.equal(end.end-end.start,16);
  assert.equal(first.feel.find(r=>r.occurrence===2).groove,'Praise');
  assert.deepEqual(readArrangement('\ufeff  '+json),set);
  assert.deepEqual(readArrangement('\x60\x60\x60JSON\n'+json+'\n\x60\x60\x60'),set);
  assert.deepEqual(readArrangement(writeArrangement(set)),set);
  // Native backups are decoded in the isolated library realm. Compare their
  // serialized state so that Array prototype identity does not affect tests.
  assert.equal(backup(readArrangement(backup(set))),backup(set));
});

test('partial arrangements inherit the preset and keep individual overrides',()=>{
  for(const preset of genres) {
    const set = readArrangement(doc({genre:preset.id, levels:{drums:0}, muted:{bass:true}, space:0}));
    const first = set.songs[0];
    assert.equal(first.bpm,preset.bpm);
    for(const k of ['chords','bass','style','line','groove','swing','tone'])assert.equal(first[k],preset[k]);
    assert.equal(first.space,0);
    assert.equal(first.levels.drums,0);
    assert.equal(first.levels.chords,preset.levels.chords);
    assert.equal(first.muted.bass,true);
    const raw=JSON.parse(writeArrangement(set)).songs[0];
    assert.equal(raw.groove,undefined);
    assert.deepEqual(raw.levels,{drums:0});
    assert.deepEqual(readArrangement(writeArrangement(set)),set);
  }
});

test('alternate chart, custom mix, lyric holds and active language persist across portable and browser saves',()=>{
  const list = makeSet({name:'Nine o’clock',selected:1,continuous:true,songs:[song,{
    title:'La luz',source:'[Verse]\n[C]Morning [F]glow',alternateSource:'[Verse]\n[C]Luz del [F]día\n[Chorus]\n[G]Otra vez',
    alternateLabel:'Español',alternateActive:true,durations:{0:2,1:2},alternateDurations:{0:3,2:8},
    meter:'6/8',intro:0,outro:8,countIn:0,capo:3,transpose:-2,key:'C',bpm:96,
    groove:'Funk',chords:'reed',style:'Strum',bass:'sub',line:'Octaves',muted:{bass:true},levels:{drums:27},
    theme:'chapel',starter:true,feel:[{section:'Chorus',pattern:digits(12),chords:'grand',bass:'Off',fill:false}]}]});
  const portable=readArrangement(writeArrangement(list));
  assert.deepEqual(portable,list);
  const store={getItem(){return this.value??null;},setItem(k,value){this.value=value;}};
  const lib=openLibrary(store);
  lib.state.lists=[portable];
  assert.equal(lib.save(),'');
  const loaded=openLibrary(store).state.lists[0];
  assert.equal(backup(loaded),backup(list));
  assert.equal(backup(readArrangement(backup(loaded))),backup(list));
  const copy=applyGenre(loaded.songs[1],'pop');
  assert.deepEqual(structuredClone(copy.feel),structuredClone(list.songs[1].feel));
  copy.feel[0].pattern[0]='000000000000';
  assert.notEqual(loaded.songs[1].feel[0].pattern[0],copy.feel[0].pattern[0]);
  loaded.songs[1].alternateActive=false;
  assert.throws(()=>validateSongFeel(loaded.songs[1]),/Chorus/);
  assert.throws(()=>readArrangement(writeArrangement(loaded)),/Chorus/);
  assert.equal(backup(readArrangement(backup(loaded))),backup(loaded));
});

test('meter-specific custom patterns, rule scopes and one-based occurrences match the playable score',()=>{
  for(const [meter,length] of [['3/4',12],['4/4',16],['6/8',12]]) {
    const feel=[{section:' chorus ',energy:50,endEnergy:100,swing:0,fill:true},{section:'CHORUS',occurrence:2,pattern:digits(length)},
      {section:'Verse 1',line:'Roots',chords:'Off',bass:'pick',drums:'Light'},{section:'Intro',drums:'Off'}];
    const [s]=readArrangement(doc({meter,feel})).songs;
    assert.equal(s.feel[0].section,'chorus');
    assert.deepEqual(Array.from(s.feel[1].pattern),digits(length));
    s.meter=length===12?'4/4':'3/4';
    assert.throws(()=>validateSongFeel(s),/pattern/);
  }
  const lyrics = readArrangement(doc({source:'Snow on the rooftop',feel:[{section:'Song',drums:'Full'}]}));
  assert.equal(Charts.compile(lyrics.songs[0].source,{rhythmOnly:true}).rhythmOnly,true);
});

test('worship arrangements round-trip with section-only riffs, per-pass overrides and custom beats',()=>{
  for(const meter of ['4/4','3/4','6/8']) {
    const feel=[
      {section:'Verse 1',groove:'Gather',style:'Flow',line:'Walk',riff:'Answer'},
      {section:'Chorus',groove:'Anthem',line:'Drive',riff:'Climb'},
      {section:'Chorus',occurrence:2,riff:'Off',pattern:digits(meter==='4/4'?16:12)},
      {section:'Outro',riff:'Cascade'}
    ];
    const set=readArrangement(doc({meter,genre:'worship-piano',groove:'Praise',style:'Flow',line:'Walk',feel}));
    const first=set.songs[0];
    assert.equal(first.groove,'Praise');
    assert.equal(first.style,'Flow');
    assert.equal(first.line,'Walk');
    assert.deepEqual(structuredClone(first.feel),feel);
    assert.deepEqual(readArrangement(writeArrangement(set)),set);
    assert.equal(backup(readArrangement(backup(set))),backup(set));
  }
  assert.throws(()=>readArrangement(doc({riff:'Answer'})),/songs\[0\]\.riff/);
  assert.throws(()=>readArrangement(doc({feel:[{section:'Chorus',riff:'Slide'}]})),/songs\[0\]\.feel\[0\]\.riff/);
});

test('invalid section controls fail with the precise song and rule path',()=>{
  for(const [value,field] of [
    [{section:'Verse',energy:10},'section'], [{section:'[Chorus]',energy:10},'section'],
    [{energy:101},'energy'],[{endEnergy:0},'endEnergy'],[{occurrence:0},'occurrence'],[{occurrence:3,energy:10},'occurrence'],
    [{swing:1.2},'swing'],[{drums:'Heavy'},'drums'],[{bass:'grand'},'bass'],[{chords:'sub'},'chords'],
    [{style:'Strumming'},'style'],[{groove:'Shuffle'},'groove'],[{line:'Busy'},'line'],
    [{fill:1},'fill'],[{pattern:digits(12)},'pattern'],[{pattern:'1000'},'pattern'],
    [{pattern:digits(16).slice(0,3)},'pattern'],[{pattern:['0'.repeat(15)+'x',...digits(16).slice(1)]},'pattern'],
    [{tempo:60},'tempo'],[{constructor:0},'constructor']
  ]) {
    const rule = {section:'Chorus',...value};
    assert.throws(()=>readArrangement(doc({feel:[rule]})),e=>e.message.includes('songs[0].feel[0].'+field));
  }
  assert.throws(()=>readArrangement(doc({feel:[{section:'Chorus'}]})),/at least one setting/);
  assert.throws(()=>readArrangement(doc({feel:[{section:'Outro',energy:32}],outro:0})),/Outro/);
  assert.throws(()=>readArrangement(doc({feel:[{section:'Chorus',energy:90},{section:'chorus',drums:'Full'}]})),/duplicate/);
  assert.throws(()=>readArrangement(doc({feel:[null]})),/section rule/);
  assert.throws(()=>readArrangement(doc({feel:Array(513).fill(null)})),/512/);
});

test('reject malformed JSON, incompatible envelopes, invalid chart references and unsupported mix settings',()=>{
  for (const text of ['',null,'{}','{','[1]',doc()+'\n\n'+doc(),'here is your JSON '+doc()])
    assert.throws(()=>readArrangement(text));
  for (const set of [{name:''},{version:2},{songs:[]},{songs:Array(101).fill(song)},{continuous:1},
    {extra:1},{selected:-1},{format:'unknown'},{songs:[song,null]}])
    assert.throws(()=>readArrangement(doc({},set)));
  for(const row of [{bpm:29},{bpm:241},{meter:'5/4'},{source:'[Verse]'},{title:''},{source:'x'.repeat(100001)},
    {intro:9},{outro:12},{countIn:'1'},{swing:101},{tone:-1},{groove:'Waltz'},{genre:'Smooth'},
    {alternateActive:true},{alternateDurations:{1:4}},{levels:{drums:false}},{levels:{strings:2}},
    {durations:{4:8}},{durations:{1:0}},{durations:{'02':5}},{muted:{chords:1}},{enabled:true}])
    assert.throws(()=>readArrangement(doc(row)),/songs\[0\]/);
  assert.throws(()=>readArrangement(doc().replace('"title":','"__proto__":{"polluted":true},"title":')),/supported field/);
  assert.equal({}.polluted,undefined);
  assert.throws(()=>readArrangement(backup({songs:[{}]})),/backup/i);
  assert.throws(()=>readArrangement(backup({songs:[{source:'[D]Run',feel:{}}]})),/backup/i);
  const legacy=readArrangement(backup({songs:[{source:'[D]Run',bpm:61}]}));
  assert.deepEqual(legacy.songs[0],makeSong({source:'[D]Run',bpm:61}));
});

test('A file with compound headers imports unchanged, including the final repeated section',()=>{
  const source='[Verse 1 – Reprise]\n[D]Ahead\n[Final Verse / Reprise]\n[G]Again\n[Final Refrain x2]\n[A]End';
  const feel=[{section:'Verse 1 – Reprise',energy:54},{section:'Final Verse / Reprise',energy:75},
    {section:'Final Refrain',occurrence:2,energy:95}];
  const text=doc({source,alternateSource:source,feel});
  const set=readArrangement(text);
  assert.deepEqual(reviewArrangement(text).next().set,set);
  assert.deepEqual(readArrangement(writeArrangement(set)),set);
  const typo=doc({source,feel:[{...feel[0],section:'[Verse 1 - Reprise]'},{...feel[1],section:'Final Verse/Reprise'},feel[2]]});
  assert.deepEqual(reviewArrangement(typo).next().set.songs[0].feel,set.songs[0].feel);
});

test('Review resolves unknown cues on one specific pass and skips only with explicit input',()=>{
  const text=doc({feel:[{section:'Chorus',occurrence:1,energy:62},
    {section:'Final Chorus',energy:88,fill:true},{section:'Tag',energy:59}]});
  assert.throws(()=>readArrangement(text),/Final Chorus/);
  const review=reviewArrangement(text);
  const issue=review.next();
  assert.equal(issue.total,2);
  assert.equal(issue.song,song.title);
  assert.equal(issue.rule.energy,88);
  assert.equal(issue.targets.some(t=>t.label==='Chorus · 1'),false);
  const second=review.resolve(issue.targets.findIndex(t=>t.label==='Chorus · 2'));
  assert.equal(second.rule.section,'Tag');
  assert.equal(second.targets.some(t=>t.label==='Chorus · 2'),false);
  const {set}=review.resolve('skip');
  assert.equal(set.songs[0].source,song.source);
  assert.deepEqual(structuredClone(set.songs[0].feel),[
    {section:'Chorus',occurrence:1,energy:62},{section:'Chorus',occurrence:2,energy:88,fill:true}]);
  assert.deepEqual(readArrangement(writeArrangement(set)),set);
});

test('Review keeps invalid passes visible and rejects invalid values before offering a match',()=>{
  const review=reviewArrangement(doc({feel:[{section:'Chorus',occurrence:9,energy:95}]}));
  const first=review.next();
  const {set}=review.resolve(first.targets.findIndex(t=>t.name==='Verse 1'));
  assert.equal(set.songs[0].feel[0].occurrence,undefined);
  validateSongFeel(set.songs[0]);
  for(const field of [{pattern:digits(12)},{energy:555},{line:'Mystery'},{muted:true}]){
    assert.throws(()=>reviewArrangement(doc({feel:[{section:'Missing',...field}]})),/songs\[0\].feel/);
  }
  const stored=backup(set);
  assert.equal(backup(reviewArrangement(stored).next().set),stored);
});
