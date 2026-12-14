// Run against the same browser script the setlist editor loads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './setlist/charts.js';

const { split, compile, chordRow } = globalThis.Charts;
const sounds = t => t.events.map(e => e.chord);
const lengths = t => t.events.map(e => e.end - e.start);

test('multi-song PDF rows, continuations, numbered titles and ChordPro metadata', () => {
  const sheets = [
    '1. Old Water Tower\r\nKey: C | Capo 3 | 88 BPM | 4/4\r\n[Verse 1]\r\n  C      F\r\n  Catch a train',
    'Old Water Tower\n[Chorus]\n[Em]Run [Am]on\n\n2. The Valley\nG   D\nRun away',
    '{title: Flying Kites}\n{key: Dm}\n{tempo: 93}\n{time: 6/8}\n{soc}\n[Dm]Bright red paper\n{eoc}',
    'Just in Time (Key: G, 105 BPM)\nG D Em\nTake a breath\n---\nTitle: Returning\n[Bb]Oh',
    'LAST TRAIN\n[Intro]\n| C G | Am F |',
  ];
  const songs = split(sheets);
  assert.deepEqual(songs.map(s => s.title),
    ['Old Water Tower','The Valley','Flying Kites','Just in Time','Returning','LAST TRAIN']);
  assert.equal(songs[0].capo, 3);
  assert.equal(songs[0].bpm, 88);
  assert.deepEqual(sounds(compile(songs[0].source,songs[0])), ['D#','G#','Gm','Cm']);
  assert.equal(songs[2].meter, '6/8');
  assert.equal(songs[2].key, 'Dm');
  assert.equal(songs[3].bpm, 105);
  assert.deepEqual(split(''), []);
});

test('text columns and inline anchors preserve lyric alignment without trimming leading chords', () => {
  const input = 'Paper Sky\n   G         D/F♯\n  Flight of the sun\nOn [E♭maj7]paper [Gm]wings';
  const [s] = split(input);
  assert.ok(s.source.startsWith('   G'));
  const t = compile(s.source);
  assert.deepEqual(t.lines.map(l => l.text), ['Flight of the sun','On paper wings']);
  assert.deepEqual(t.events.map(e => e.at), [1,11,3,9]);
  assert.deepEqual(sounds(t), ['G','D/F#','Ebmaj7','Gm']);
  assert.equal(t.beats,16);
  assert.equal(t.warnings.length,0);
});

test('compound meter, explicit groups, holds, beat overrides and rests', () => {
  const grouped = compile('Intro: | C G/B | F |\nVerse: [G:3]Hey [N.C.:1]you', {
    meter:'6/8', intro:4, durations:{2:4},
  });
  assert.deepEqual(sounds(grouped), ['C','G/B','F','G',null]);
  assert.deepEqual(lengths(grouped), [1,1,4,3,1]);
  assert.equal(grouped.beats,10);
  assert.deepEqual(lengths(compile('| D / / E | A |')), [3,1,4]);
  assert.deepEqual(lengths(compile('G C D:1', {meter:'3/4'})), [3,3,1]);
  assert.deepEqual(lengths(compile('G C D:1', {beatsPerChord:2})), [2,2,1]);
  assert.equal(compile('C G\n[Ending]\nC', {outro:8}).beats,12);
});

test('reprises follow original timing edits and form one continuous timeline', () => {
  const t = compile('[Verse]\n[C]Arrive [Am]today\n[Chorus x2]\n[G]Home\n[Bridge]\nF\n[Repeat Chorus]',
    { intro:2, outro:2, durations:{2:6} });
  assert.deepEqual(t.sections.map(s => s.name),
    ['Intro','Verse','Chorus','Chorus','Bridge','Chorus','Outro']);
  assert.deepEqual(t.events.map(e => e.id), [-1,-1,0,1,2,2,3,2,-1,-1]);
  assert.equal(t.events.filter(e => e.end - e.start === 6).length,3);
  for (const rows of [t.events,t.lines,t.sections]) {
    let cursor = 0;
    for (const r of rows) {
      assert.equal(r.start,cursor);
      assert.ok(r.end > r.start);
      cursor = r.end;
    }
    assert.equal(cursor,t.beats);
  }
  for (const e of t.events) assert.ok(t.lines[e.line].chords.includes(e));
});

test('capo changes the sounding root and bass but preserves guitar shapes', () => {
  const t = compile('C/E Am7 Dsus4 G/B', {capo:2});
  assert.deepEqual(t.events.map(e => e.label), ['C/E','Am7','Dsus4','G/B']);
  assert.deepEqual(sounds(t), ['D/F#','Bm7','Esus4','A/C#']);
  const moved = compile('C/E Dm', {transpose:-2,capo:2});
  assert.deepEqual(moved.events.map(e => e.label), ['Bb/D','Cm']);
  assert.deepEqual(sounds(moved),['C/E','Dm']);
});

test('guitar notation, extensions and partial charts degrade explicitly', () => {
  assert(chordRow('C-G-Am-F (2x)'));
  assert(!chordRow('A new afternoon'));
  const t = compile('Dmaj7 D+ F#m7b5 Bbmin7 C7sus4\nNo words here\nA new afternoon');
  assert.deepEqual(sounds(t), ['Dmaj7','Daug','F#ø7','Bbm7','Csus4','Csus4']);
  assert.equal(t.warnings.length,2);
  for (const text of ['A new afternoon','[Verse]\nWalk with me','[unknown]','N.C.','G '.repeat(5000)]) {
    const empty = compile(text,{intro:4,outro:4});
    assert.equal(empty.beats,0);
    assert.ok(empty.warnings.length);
  }
});

test('spacious PDFs preserve syllables and each untitled chart page stays playable', () => {
  const pages = ['C  G\n\nBy my side', 'Am\n\nCome away', '[Chorus]\n[Dm]Daylight'];
  const songs = split(pages);
  assert.equal(songs.length, 2);
  assert.equal(compile(songs[0].source).lines[0].text, 'By my side');
  assert.deepEqual(sounds(compile(songs[1].source)), ['Am','Dm']);
  const [s] = split('A Lantern\nBy Juniper\nKey C / BPM 74\nG      Am\n\nWeather vane');
  assert.equal(s.title,'A Lantern');
  assert.equal(s.bpm,74);
  assert.equal(compile(s.source).lines[0].text, 'Weather vane');
});
