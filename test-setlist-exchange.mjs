import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {createExchange,datedName,titlesOf} from './setlist/exchange.mjs';
import {exampleArrangement} from './setlist/format.mjs';

const read = name => readFileSync(new URL(name, import.meta.url),'utf8');
const world=createContext({TextEncoder});
for(const [,src] of read('index.html').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)){
  if(!src.includes('document.'))runInContext(src,world);
}
for(const file of ['setlist/charts.js','setlist/library.js'])runInContext(read(file),world);
globalThis.Charts=world.Charts;
globalThis.SongLibrary=world.SongLibrary;
after(()=>{delete globalThis.Charts;delete globalThis.SongLibrary;});

function set(n){
  const data=JSON.parse(exampleArrangement());
  data.songs=Array.from({length:n},(_,i)=>({...data.songs[0],title:'Track '+(i+1)}));
  return data;
}
function wizard(n=0,purpose=n?'add':'new'){
  const draft=SongLibrary.makeSet(set(n));
  const fields={},ui={draft};
  const exchange=createExchange({
    find:id=>fields[id]??={focus(){}},view:(_title,body)=>{ui.html=body;},
    btn:()=>'',ico:()=>'',esc:x=>x,
    setError:e=>ui.error=e.message||e,
    accept:(incoming,mode)=>Object.assign(ui,{incoming,mode}),
  });
  exchange.open(draft,purpose);
  return Object.assign(ui,exchange);
}

test('New set starts with an editable local date and counts nonempty lines',()=>{
  assert.equal(datedName(new Date(2026,11,14)), 'KRC · 14 Dec 2026');
  assert.deepEqual(titlesOf(' First \r\n  \n Second '),['First','Second']);
  const ui=wizard();
  assert.ok(ui.html.includes(datedName()));
  ui.edit({id:'ai-name',value:' '});
  ui.act('incoming');
  assert.match(ui.error,/name/);
  ui.edit({id:'ai-name',value:'Sunday'});
  ui.edit({id:'ai-songs',value:Array(7).fill('Song').join('\n')});
  ui.act('incoming');
  assert.match(ui.error,/up to 6/);
  assert.doesNotMatch(ui.html,/raw-json/);
});

test('Review catches a short reply, keeps the chosen name and accepts corrected JSON',()=>{
  const ui=wizard();
  ui.edit({id:'ai-name',value:'Evening service'});
  ui.edit({id:'ai-songs',value:'Track 1\nTrack 2'});
  ui.act('incoming');
  ui.parse(JSON.stringify(set(1)));
  assert.match(ui.error,/Expected 2 songs but received 1 song/);
  assert.equal(ui.incoming,undefined);
  ui.parse(JSON.stringify(set(2)));
  assert.equal(ui.mode,'set');
  assert.equal(ui.incoming.name,'Evening service');
  assert.equal(ui.incoming.songs.length,2);
  assert.equal(ui.draft.songs.length,0);
});

test('A ready-made file carries its name, and an addition must fit the remaining space',()=>{
  const ui=wizard();
  ui.act('incoming');
  ui.parse(JSON.stringify(set(6)));
  assert.equal(ui.incoming.name,set(6).name);
  const add=wizard(5);
  add.act('incoming');
  add.parse(JSON.stringify(set(2)));
  assert.match(add.error,/Only 1 more song fits/);
  assert.equal(add.incoming,undefined);
  add.parse(JSON.stringify(set(1)));
  assert.equal(add.mode,'append');
  assert.equal(add.draft.songs.length,5);
});

test('AI revisions replace only the selected song unless the full set was requested',()=>{
  const ui=wizard(3,'revise');
  ui.act('incoming');
  ui.parse(JSON.stringify(set(2)));
  assert.match(ui.error,/selected song/);
  ui.parse(JSON.stringify(set(1)));
  assert.equal(ui.mode,'song');
  const all=wizard(3,'revise');
  all.draft.selected=2;
  all.draft.continuous=true;
  all.act('scope-set');
  all.act('incoming');
  all.parse(JSON.stringify(set(1)));
  assert.match(all.error,/Expected 3 songs/);
  assert.equal(all.incoming,undefined);
  all.parse(JSON.stringify(set(3)));
  assert.equal(all.mode,'set');
  assert.equal(all.incoming.selected,2);
  assert.equal(all.incoming.continuous,true);
});
