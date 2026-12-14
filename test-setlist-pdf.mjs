// Exercise the vendored PDF.js worker and text extraction with no network,
// PDF generator dependency, browser permissions, or real song sheets.
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import assert from 'node:assert/strict';
import './setlist/charts.js';

const script = new URL('./setlist/pdf.js', import.meta.url);
globalThis.document = { currentScript: { src: script.href } };
try {
  await import(script.href);
} finally {
  delete globalThis.document;
}

// Minimal valid text PDF with a standard Courier font. Contents use ASCII so
// character offsets correspond to the byte offsets in the cross-reference.
function pdf(streams, rotation = 0, cmap = '') {
  const children = streams.map((_, i) => (4 + i*2) + ' 0 R').join(' ');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [' + children + '] /Count ' + streams.length + ' >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier ' +
      (cmap ? '/ToUnicode ' + (4+streams.length*2) + ' 0 R' : '') + ' >>'
  ];
  for (const data of streams) {
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Rotate ' + rotation +
      ' /Resources << /Font << /F 3 0 R >> >> /Contents ' + (objects.length+2) + ' 0 R >>');
    const stream = cmap ? deflateSync(data).toString('latin1') : data;
    objects.push('<< ' + (cmap ? '/Filter /FlateDecode ' : '') + '/Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream');
  }
  if (cmap) objects.push('<< /Length ' + cmap.length + ' >>\nstream\n' + cmap + '\nendstream');
  let source = '%PDF-1.4\n';
  let refs = 'xref\n0 ' + (objects.length+1) + '\n0000000000 65535 f \n';
  objects.forEach((obj,i) => {
    refs += String(source.length).padStart(10,'0') + ' 00000 n \n';
    source += (i+1) + ' 0 obj\n' + obj + '\nendobj\n';
  });
  return new Blob([Buffer.from(source,'latin1'), refs, 'trailer\n<< /Size ' + (objects.length+1) +
    ' /Root 1 0 R >>\nstartxref\n' + source.length + '\n%%EOF\n'], { type:'application/pdf' });
}

function chart(name, x = 32) {
  // Draw chord fragments slightly out of order and off baseline. At 10pt,
  // Courier has 6pt advances, so the second chord starts at column 9.
  return [
    [x,740,name,15], [x,710,'Verse'], [x+54,695,'D/F#'], [x,694,'G'],
    [x,680,'We follow morning light'], [x+24,665,'Cmaj7'], [x,650,'The sun begins to rise'],
    [x,26,'Page 1']
  ].map(([left,y,text,size=10]) =>
    'BT /F ' + size + ' Tf ' + left + ' ' + y + ' Td (' + text + ') Tj ET\n'
  ).join('');
}

test('Five PDF songs keep their order, chord offsets, slash bass and progress', async () => {
  const titles = ['First Light','River Path','Tall Trees','Low Tide','Evening Sail'];
  const progress = [];
  const pages = await readSongPDF(pdf(titles.map(t => chart(t)), 90),
    (done,total) => progress.push([done,total]));
  assert.deepEqual(progress, [0,1,2,3,4,5].map(n => [n,5]));
  assert.deepEqual(pages.warnings, []);
  assert.equal(pages.length, 5);
  assert(!pages.join('').includes('Page 1'));
  const songs = Charts.split(pages);
  assert.deepEqual(songs.map(s => s.title), titles);
  const chartData = Charts.compile(songs[0].source);
  assert.deepEqual(chartData.events.map(e => [e.chord, e.at]), [['G',0], ['D/F#',9], ['Cmaj7',4]]);
});

test('Two-column sheets read down each side before advancing', async () => {
  const pages = await readSongPDF(pdf([chart('River Path') + chart('Tall Trees',326)]));
  assert.deepEqual(Charts.split(pages).map(s => s.title), ['River Path','Tall Trees']);
});

test('Raised chord extensions and multiple song headings survive on a single page', async () => {
  const source = [
    'BT /F 18 Tf 32 740 Td (River Path) Tj ET',
    'BT /F 12 Tf 32 700 Td (C) Tj ET',
    'BT /F 8 Tf 39.2 705 Td (maj7) Tj ET',
    'BT /F 12 Tf 32 684 Td (We follow morning light) Tj ET',
    'BT /F 18 Tf 32 650 Td (Another way) Tj ET',
    'BT /F 12 Tf 32 620 Td (G) Tj ET',
    'BT /F 12 Tf 32 604 Td (The sun begins to rise) Tj ET',
  ].join('\n');
  const songs = Charts.split(await readSongPDF(pdf([source])));
  assert.deepEqual(songs.map(s => s.title), ['River Path','Another way']);
  assert.equal(Charts.compile(songs[0].source).events[0].chord, 'Cmaj7');
});

test('Image-only pages give actionable feedback and preserve other pages', async () => {
  const drawing = '0 0 100 100 re S';
  const pages = await readSongPDF(pdf([chart('Low Tide'), drawing, chart('Tall Trees')]));
  assert.equal(pages[1], '');
  assert.match(pages.warnings[0], /pages 2/);
  assert.equal(Charts.split(pages).length, 2);
  await assert.rejects(readSongPDF(pdf([drawing])), /selectable text/);
});

test('Malformed and over-limit files are rejected before chart generation', async () => {
  await assert.rejects(readSongPDF(new Blob(['wrong format'])), /readable PDF/);
  await assert.rejects(readSongPDF({size:25*1024*1024}), /24 MB/);
  await assert.rejects(readSongPDF(pdf(Array(121).fill(''))), /120 pages/);
});

test('The printable example book produces four complete, playable songs', async () => {
  const book = readFileSync(new URL('./setlist/sample.pdf', import.meta.url));
  const pages = await readSongPDF(new Blob([book]));
  assert.deepEqual(pages.warnings, []);
  const songs = Charts.split(pages);
  assert.deepEqual(songs.map(s => [s.title,s.bpm,s.meter]), [
    ['Coast Road',92,'4/4'], ['Windows at Midnight',78,'4/4'],
    ['Paper Boats',104,'4/4'], ['Morning Song',72,'6/8']
  ]);
  const scores = songs.map(s => Charts.compile(s.source,{...s, intro:2, outro:2}));
  assert.equal(scores.reduce((n,s) => n + s.events.length, 0),118);
  for (const s of scores) {
    assert.deepEqual(s.warnings, []);
    assert.equal(s.sections[0].name, 'Intro');
    assert.equal(s.sections.at(-1).name, 'Outro');
    assert(s.lines.some(l => l.text && l.chords.length >= 2));
  }
});

test('a page break between chord symbols and lyrics preserves their column offsets across a title', async () => {
  const line = (x,y,t) => 'BT /F 10 Tf ' + x + ' ' + y + ' Td (' + t + ') Tj ET\n';
  const pages = await readSongPDF(pdf([
    line(36,740,'Winter concert 10/2/2025') + line(36,680,'Evening Set - Am Capo 4') +
    line(36,650,'Am') + line(36,635,'Evening whispers') + line(102,54,'G') + line(174,54,'F'),
    line(36,740,'Over Every Field And Every Road') + line(36,725,'C') + line(36,708,'Another winter night') +
    line(84,52,'Em'),
    line(36,740,'Tonight We Sing') + line(36,690,'Morning Wind - D No Capo') +
    line(36,672,'D') + line(36,655,'Softly now'),
  ]));
  assert.deepEqual(pages.continuations,[1,2]);
  assert.equal(pages.bookTitle,'Winter concert 10/2/2025');
  const songs = Charts.split(pages);
  assert.deepEqual(songs.map(s=>s.title),['Evening Set','Morning Wind']);
  const first = Charts.compile(songs[0].source);
  assert.deepEqual(first.lines[1].chords.map(c=>c.at),[11,23]);
  assert.equal(first.lines.at(-1).text,'Tonight We Sing');
  assert.equal(first.lines.at(-1).chords[0].at,8);
});

test('compressed PDF accessibility spans recover Indic syllables missing from a subset font', async () => {
  const cmap = 'begincmap\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n' +
    '2 beginbfchar\n<41> <0D15>\n<42> <0000>\nendbfchar\nendcmap';
  const stream = 'BT /F 12 Tf 36 730 Td\n' +
    '/Span << /ActualText <FEFF0D150D47> >> BDC (A) Tj EMC\n' +
    '/Span << /ActualText <FEFF0D1F0D4D0D1F0D41> >> BDC (B) Tj EMC ET';
  const pages = await readSongPDF(pdf([stream],0,cmap));
  assert.equal(pages[0],'കേട്ടു');
  assert.deepEqual(pages.warnings,[]);
});

test('a raised vowel glyph followed by a return to baseline does not split an Indic word', async () => {
  const cmap = 'begincmap\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n' +
    '3 beginbfchar\n<41> <0D15>\n<42> <0D47>\n<43> <0D30>\nendbfchar\nendcmap';
  const stream = 'BT /F 12 Tf 36 730 Td\n' +
    '/Span << /ActualText <FEFF0D150D47> >> BDC <41> Tj 7.2 -.2 Td <42> Tj EMC\n' +
    '10.6 .2 Td <43> Tj 11 0 Td <43> Tj ET';
  const [text] = await readSongPDF(pdf([stream],0,cmap));
  assert.equal(text,'കേര ര');
});
