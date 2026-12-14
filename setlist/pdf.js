// Mozilla PDF.js 6.5.438, Apache-2.0 (vendor/LICENSE-PDFJS.txt).
// The two minified modules are the unmodified pdfjs-dist legacy/build files.
// Resolve both against this script before returning control to the page.
(() => {
  'use strict';
  const base = new URL('vendor/', document.currentScript.src);
  const median = values => values.sort((a,b) => a - b)[values.length >> 1];
  const chordRow = text => globalThis.Charts.chordRow(text);

  // Some PDF writers draw Indic conjuncts in visual order with missing
  // Unicode mappings. They store the original syllables in /ActualText.
  // PDF.js exposes the boundaries of these spans, but not their text.
  // Recover just the common inline, UTF-16BE form from a single page stream.
  // Unsupported encodings and mismatched spans always fall back to PDF.js.
  const indic = /[\u0900-\u0dff]/u;
  function accessibleSpans(doc) {
    let bytes, source;
    async function stream(ref) {
      bytes ||= await doc.getData();
      // Latin-1 gives one UTF-16 code unit per byte for stream offsets.
      source ||= new TextDecoder('latin1').decode(bytes);
      function object(num,gen) {
        const match = new RegExp('(?:^|[\\r\\n])' + num + '\\s+' + gen + '\\s+obj\\b').exec(source);
        if (!match) return;
        const start = match.index + match[0].length;
        return {start, head:source.slice(start,start+16384).split('endobj',1)[0]};
      }
      const contents = object(ref.num,ref.gen)?.head.match(/\/Contents\s+(\d+)\s+(\d+)\s+R\b/);
      if (!contents) return '';
      const obj = object(contents[1],contents[2]);
      const header = obj?.head.match(/^([\s\S]*?>>)\s*stream\r?\n/);
      const size = Number(header?.[1].match(/\/Length\s+(\d+)\b/)?.[1]);
      if (!size || size > 2_000_000) return '';
      const start = obj.start + header[0].length;
      let data = new Blob([bytes.subarray(start,start+size)]).stream();
      if (/\/Filter\b/.test(header[1])) {
        if (!/\/Filter\s*\/FlateDecode\b/.test(header[1])) return '';
        data = data.pipeThrough(new DecompressionStream('deflate'));
      }
      const reader = data.getReader();
      let result = '';
      const decoder = new TextDecoder('latin1');
      while (true) {
        const {done,value} = await reader.read();
        if (done) return result;
        if (result.length + value.length > 4_000_000) { await reader.cancel(); return ''; }
        result += decoder.decode(value);
      }
    }
    return async (ref, items) => {
      const starts = [];
      items.forEach((item,i) => {
        if (item.type === 'beginMarkedContentProps' && item.tag === 'Span' && item.id === null) starts.push(i);
      });
      if (!starts.length || !items.some(v => v.str && (indic.test(v.str) || v.str.includes('\u0000')))) return;
      const content = await stream(ref);
      const spans = [...content.matchAll(/\/Span\s*<<\s*\/ActualText\s*<FEFF((?:[0-9A-F]{4}){1,64})>\s*>>\s*BDC\b/gi)];
      if (spans.length !== starts.length) return;
      spans.forEach(([,hex],i) => {
        const original = String.fromCharCode(...hex.match(/..../g).map(n => parseInt(n,16)));
        if (!indic.test(original) || /[\u0000-\u001f]/.test(original)) return;
        // Keep synthetic spaces around a syllable. Only replace its glyphs.
        let j = starts[i]+1;
        const runs = [];
        while (j < items.length && !items[j].type) {
          if (items[j].str?.trim()) runs.push(items[j]);
          j++;
        }
        if (!runs.length || items[j]?.type !== 'endMarkedContent') return;
        runs[0].str = original;
        for (const extra of runs.slice(1)) { runs[0].width += extra.width; extra.str = ''; }
        // A separately positioned vowel mark can make PDF.js infer a space
        // on returning to the baseline. Require matching vertical offsets,
        // consecutive glyph operators and the same font before removing it.
        const gap = items[j+1], next = items[j+2];
        if (gap?.str === ' ' && !gap.height && gap.width < runs[0].height * .4 &&
            next?.fontName === runs[0].fontName && indic.test(next?.str) && /\p{M}$/u.test(original)) {
          const start = spans[i].index + spans[i][0].length;
          const operators = content.slice(start,start+256);
          const ops = operators.match(
            /\s(-?[\d.]+)\s+Td\s*<[\da-f]+>\s*Tj\s+EMC\s+[\d.]+\s+(-?[\d.]+)\s+Td\s*</i);
          if (ops && ops.index < operators.indexOf('EMC') && +ops[1] && +ops[1] === -ops[2]) gap.str = '';
        }
      });
    };
  }

  // PDF text is positioned on the page, often one chord or glyph at a time.
  // Work in viewer coordinates, including the page rotation and crop box.
  function textViewport(page, items) {
    // A /Rotate entry can turn an otherwise ordinary upright text layer
    // sideways. Follow the dominant baseline instead of the printed page.
    const sizes = [0, 0, 0, 0];
    for (const {str, transform} of items) {
      if (!str?.trim()) continue;
      const angle = Math.atan2(transform[1], transform[0]);
      sizes[(Math.round(2 * angle / Math.PI) + 4) % 4] += str.length;
    }
    const rotation = 90 * sizes.indexOf(Math.max(...sizes));
    return page.getViewport({scale:1, rotation});
  }

  function rowsOf(items, view) {
    const runs = [];
    let spaceBefore = false;
    for (const item of items) {
      const raw = item.str?.replace(/[\u0000-\u001f\u200b\ufeff]/g, ' ');
      const text = raw?.trim();
      if (!text) { spaceBefore ||= !!raw; continue; }
      const [a,b,,,left,baseline] = item.transform;
      const [x,y] = view.convertToViewportPoint(left, baseline);
      const h = (item.height || Math.hypot(a,b)) * view.scale;
      const char = item.width * view.scale / raw.length || h / 2;
      if (!(h > 0) || !Number.isFinite(x + y + h + char)) continue;
      const start = x + (raw.length - raw.trimStart().length) * char;
      runs.push({x:start, y, h, end:start + char * text.length, text,
        order:runs.length, spaceBefore:spaceBefore || /^\s/.test(raw)});
      spaceBefore = /\s$/.test(raw);
    }
    runs.sort((a,b) => a.y - b.y || a.x - b.x);
    const rows = [];
    for (const run of runs) {
      let row = rows.at(-1);
      // Raised extensions (the smaller “maj7” in Cmaj7) sort just above
      // the root. Use the larger glyph's baseline when they share a row.
      if (!row || run.y - row.y > Math.max(1.5, row.h * .4, run.h * .55)) {
        row = { y:run.y, h:run.h, parts:[] };
        rows.push(row);
      } else if (run.h > row.h) {
        row.y = run.y;
        row.h = run.h;
      }
      row.parts.push(run);
    }
    for (const row of rows) {
      row.parts.sort((a,b) => a.x - b.x);
      // Some exports overprint a second copy to simulate bold type.
      row.parts = row.parts.filter((part,i,all) => !i || part.text !== all[i - 1].text ||
        Math.abs(part.x - all[i - 1].x) > .08 * part.h);
    }
    return rows;
  }

  // Only split at a continuous gutter, with independent prose on both sides.
  // A few widely spaced chord symbols alone are not evidence of a column.
  function columns(rows, width, em) {
    const body = rows.filter(r => r.h < em * 1.25);
    const gutter = [];
    for (let i = 35; i <= 65; i++) {
      const x = width * i / 100;
      if (body.every(r => r.parts.every(p => p.end < x - em * .55 || p.x > x + em * .55))) {
        gutter.push(x);
      }
    }
    if (!gutter.length) return [rows];
    const x = gutter.reduce((best,v) => Math.abs(v - width/2) < Math.abs(best - width/2) ? v : best);
    const left = [], right = [];
    for (const row of rows) {
      const cut = row.parts.findIndex(p => p.x >= x);
      if (cut !== 0) left.push(cut < 0 ? row : {...row, parts:row.parts.slice(0, cut)});
      if (cut >= 0) right.push({...row, parts:row.parts.slice(cut)});
    }
    function substantial(side) {
      if (side.length < 3) return false;
      let count = 0;
      for (const row of side) {
        const text = row.parts.map(p => p.text).join(' ');
        if (text.length > 3 && !chordRow(text) && ++count >= 2) return true;
      }
      return false;
    }
    const overlap = left.length && right.length &&
      Math.min(left.at(-1).y, right.at(-1).y) - Math.max(left[0].y, right[0].y);
    return overlap > em && substantial(left) && substantial(right) ? [left, right] : [rows];
  }

  function chordText(row, lyrics, em) {
    let text = '', k = 0, prevPart;
    for (const part of row.parts) {
      let pos;
      if (lyrics) {
        while (k+1 < lyrics.length && lyrics[k+1].x <= part.x) k++;
        const ref = lyrics[k];
        const pitch = (ref.end - ref.x) / ref.text.length || em / 2;
        pos = ref.column + Math.round((part.x - ref.x) / pitch);
      } else {
        pos = Math.round((part.x - row.parts[0].x) / (em * .5));
      }
      const glued = prevPart && part.x - prevPart.end <= .15 * Math.min(part.h, prevPart.h);
      if (!glued) text += ' '.repeat(Math.min(160, Math.max(text ? 1 : 0, pos - text.length)));
      text += part.text;
      prevPart = part;
    }
    return text;
  }

  function writeColumn(rows, em) {
    // Rebuild words from adjacent fragments. Keep a map from PDF positions
    // to text columns so proportional lyrics still line up with their chords.
    for (const row of rows) {
      let text = '', prev;
      // Pre-base vowels may overlap a neighbouring glyph visually. On
      // reconstructed Indic lines use text-layer order and word boundaries.
      const logical = row.parts.some(item => indic.test(item.text));
      if (logical) row.parts.sort((a,b) => a.order-b.order);
      for (const item of row.parts) {
        if (prev && (logical ? item.spaceBefore : item.x - prev.end > .15 * Math.min(item.h, prev.h))) text += ' ';
        item.column = text.length;
        text += item.text;
        prev = item;
      }
      row.text = text;
      row.chords = chordRow(text);
    }
    const output = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], prev = rows[i-1], next = rows[i+1];
      if (row.h >= em * 1.25 && prev) output.push('', '');
      else if (prev && row.y - prev.y > 1.85 * em) output.push('');
      if (!row.chords) {
        output.push(row.text);
        continue;
      }
      const lyrics = next && !next.chords && next.y - row.y <= 1.85 * em ? next.parts : null;
      output.push(chordText(row,lyrics,em));
    }
    return output.join('\n');
  }

  function pageText(items, view, pages, carry) {
    const rows = rowsOf(items, view).filter(row => {
      const margin = row.y < view.height * .06 || row.y > view.height * .93;
      const pageNumber = /^(?:page\s*)?\d+(?:\s*(?:of|\/)\s*\d+)?$/i;
      return !(margin && (pageNumber.test(row.parts.map(p => p.text).join(' ')) ||
        row.parts.every(part => pageNumber.test(part.text))));
    });
    if (!rows.length) { carry.last = null; return ''; }
    const em = median(rows.map(row => row.h));
    const cols = columns(rows, view.width, em);
    const text = cols.map(col => writeColumn(col, em)).join('\n\n');
    // If a printed page break separated a chord row from its lyric, align
    // the preceding page's final row to the new page's actual word positions.
    const first = cols[0][0], last = cols.at(-1).at(-1);
    if (carry.last && !first.chords && first.y < view.height * .22 &&
        Math.abs(first.h - carry.last.h) < first.h * .07 && cols.length === 1) {
      const i = pages.length-1;
      pages[i] = pages[i].replace(/[^\n]*$/,() => chordText(carry.last,first.parts,em));
      pages.continuations.push(i+1);
    }
    carry.last = cols.length === 1 && last.chords && last.y > view.height * .75 ? last : null;
    return text;
  }

  class BookError extends Error {}
  const large = () => new BookError('This book has too much text. Split it into shorter PDFs and import them separately.');

  globalThis.readSongPDF = async function readSongPDF(file, onProgress = () => {}) {
    if (file.size > 24 * 1024 * 1024) throw new BookError('Choose a PDF up to 24 MB. You can split a large book into smaller files.');
    let task;
    try {
      const data = new Uint8Array(await file.arrayBuffer());
      if (!new TextDecoder().decode(data.subarray(0,1024)).includes('%PDF-')) {
        throw new BookError('This file is not a readable PDF. Try exporting the songbook again.');
      }
      const pdf = await import(new URL('pdf.min.mjs', base).href).catch(() => {
        throw new BookError('Could not load the PDF reader. Reconnect and reload, or paste the song text.');
      });
      pdf.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', base).href;
      task = pdf.getDocument({
        data, verbosity: 0, useWasm:false, disableWorkerRendering:true,
        disableFontFace:true, useSystemFonts:true, useWorkerFetch:false,
      });
      const doc = await task.promise;
      if (doc.numPages > 120) throw new BookError('Import up to 120 pages at a time. Split this book into smaller files.');
      const pages = [], empty = [], damaged = [], carry = {};
      Object.defineProperty(pages,'continuations',{value:[]});
      const restoreText = accessibleSpans(doc);
      let remaining = 500000;
      onProgress(0, doc.numPages);
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const reader = page.streamTextContent({includeMarkedContent:true}).getReader();
        const items = [];
        try {
          while (true) {
            const {done, value} = await reader.read();
            if (done) break;
            for (const item of value.items) {
              remaining -= (item.str?.length || 0) + 1;
              if (items.length >= 25000 || remaining < 0) {
                await reader.cancel(new Error('Text limit reached'));
                throw large();
              }
              items.push(item);
            }
          }
          try { await restoreText(page.ref,items); } catch { /* Retain the original text layer. */ }
          if (items.some(v => v.str?.includes('\u0000'))) damaged.push(i);
          const text = pageText(items, textViewport(page, items),pages,carry);
          if (text.length > 100000) throw large();
          if (!text) empty.push(i);
          pages.push(text);
        } finally {
          reader.releaseLock();
          page.cleanup();
        }
        onProgress(i, doc.numPages);
      }
      if (empty.length === pages.length) {
        throw new BookError('No selectable text found. Use a text-based PDF or paste chords and lyrics. Scanned pages need OCR first.');
      }
      const warnings = empty.length ? ['No selectable text on PDF pages ' + empty.join(', ') + '. Check for scans or blank pages.'] : [];
      if (damaged.length) warnings.push('Some characters could not be read on PDF pages ' + damaged.join(', ') + '. Check these lyrics.');
      const title = globalThis.Charts.bookHeading(pages);
      if (title) Object.defineProperty(pages,'bookTitle',{value:title});
      Object.defineProperty(pages, 'warnings', {value:warnings});
      return pages;
    } catch (error) {
      if (error instanceof BookError) throw error;
      if (error.name === 'PasswordException') throw new BookError('This PDF is locked. Export an unlocked copy and try again.');
      throw new BookError('Could not read this PDF. Try another copy or paste the chord sheet as text.', {cause:error});
    } finally {
      if (task) await task.destroy().catch(() => {});
    }
  };
})();
