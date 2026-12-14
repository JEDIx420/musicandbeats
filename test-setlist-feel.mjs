import {test} from 'node:test';
import assert from 'node:assert/strict';
import './setlist/transport.js';
import {sectionMap, setSectionValue} from './setlist/feel.mjs';

const chart = {
  measure:4,
  sections:['Intro','Verse','Chorus','Bridge','Chorus','Outro'].map((name,i)=>({
    name,start:i*8,end:(i+1)*8
  }))
};

test('Unarranged songs show the natural backing and numbered repeats without changing the song',()=>{
  const song={groove:'Ballad'};
  const cues=sectionMap(song,chart);
  assert.deepEqual(cues.map(c=>c.label),['Intro','Verse','Chorus · 1','Bridge','Chorus · 2','Outro']);
  assert.deepEqual(cues.map(c=>[c.initial,c.final]),[[60,91],[90,90],[100,100],[90,90],[100,100],[78,78]]);
  assert.ok(cues.every(c=>c.rhythm==='Ballad'));
  assert.deepEqual(song,{groove:'Ballad'});
});

test('Lowering the intro start preserves the end of the original build',()=>{
  const song={groove:'Worship'};
  const intro=sectionMap(song,chart)[0];
  setSectionValue(song,intro,'energy',28);
  const next=sectionMap(song,chart)[0];
  assert.equal(next.initial,28);
  assert.equal(next.final,intro.final);
});

test('Changing only the last chorus inherits shared rules and leaves earlier choruses intact',()=>{
  const shared={section:'chorus',energy:70,drums:'Light',groove:'Soul'};
  const song={feel:[shared]};
  const last=sectionMap(song,chart)[4];
  setSectionValue(song,last,'drums','Full');
  setSectionValue(song,last,'endEnergy',98);
  const cues=sectionMap(song,chart);
  assert.equal(cues[2].rhythm,'Light · Soul');
  assert.equal(cues[2].final,70);
  assert.equal(cues[4].rhythm,'Soul');
  assert.equal(cues[4].initial,70);
  assert.equal(cues[4].final,98);
  assert.equal(song.feel.length,2);
  assert.equal(song.feel[1].occurrence,2);
  setSectionValue(song,last,'drums',null);
  setSectionValue(song,last,'endEnergy',null);
  assert.deepEqual(song.feel,[shared]);
});

test('A section edit retains a custom beat and the saved undo state',()=>{
  const saved=[{section:'Verse',occurrence:1,pattern:['1000','0001','1010','0000'].map(s=>s.repeat(4))}];
  const song={feel:saved};
  const cue=sectionMap(song,chart)[1];
  assert.equal(cue.rhythm,'Custom beat');
  setSectionValue(song,cue,'drums','Off');
  assert.equal(sectionMap(song,chart)[1].rhythm,'No drums');
  assert.deepEqual(song.feel[0].pattern,saved[0].pattern);
  assert.equal(saved[0].drums,undefined);
});
