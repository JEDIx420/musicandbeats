// Mozilla PDF.js 6.5.438, Apache-2.0 (vendor/LICENSE-PDFJS.txt).
// The two minified modules are the unmodified pdfjs-dist legacy/build files.
// Resolve both against this script before returning control to the page.
(() => {
  'use strict';
  const base = new URL('vendor/', document.currentScript.src);
  const median = values => values.sort((a,b) => a - b)[values.length >> 1];
  const chordRow = text => globalThis.Charts.chordRow(text);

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
    for (const item of items) {
      const raw = item.str?.replace(/[\u0000-\u001f\u200b\ufeff]/g, ' ');
      const text = raw?.trim();
      if (!text) continue;
      const [a,b,,,left,baseline] = item.transform;
      const [x,y] = view.convertToViewportPoint(left, baseline);
      const h = (item.height || Math.hypot(a,b)) * view.scale;
      const char = item.width * view.scale / raw.length || h / 2;
      if (!(h > 0) || !Number.isFinite(x + y + h + char)) continue;
      const start = x + (raw.length - raw.trimStart().length) * char;
      runs.push({x:start, y, h, end:start + char * text.length, text});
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

  function writeColumn(rows, em) {
    // Rebuild words from adjacent fragments. Keep a map from PDF positions
    // to text columns so proportional lyrics still line up with their chords.
    for (const row of rows) {
      let text = '', prev;
      for (const item of row.parts) {
        if (prev && item.x - prev.end > .15 * Math.min(item.h, prev.h)) text += ' ';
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
      output.push(text);
    }
    return output.join('\n');
  }

  function pageText(items, view) {
    const rows = rowsOf(items, view).filter(row => {
      const margin = row.y < view.height * .06 || row.y > view.height * .93;
      const pageNumber = /^(?:page\s*)?\d+(?:\s*(?:of|\/)\s*\d+)?$/i;
      return !(margin && (pageNumber.test(row.parts.map(p => p.text).join(' ')) ||
        row.parts.every(part => pageNumber.test(part.text))));
    });
    if (!rows.length) return '';
    const em = median(rows.map(row => row.h));
    return columns(rows, view.width, em).map(col => writeColumn(col, em)).join('\n\n');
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
      const pages = [], empty = [];
      let remaining = 500000;
      onProgress(0, doc.numPages);
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const reader = page.streamTextContent().getReader();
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
          const text = pageText(items, textViewport(page, items));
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
