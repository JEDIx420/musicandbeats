// Deterministic songbook reader. All offsets refer to JS strings, and all times
// are integer pulses. 6/8 uses two dotted-quarter pulses per measure.
(() => {
  'use strict';
  const pulses = { '4/4': 4, '3/4': 3, '6/8': 2 };
  const natural = { C:0, D:2, E:4, F:5, G:7, A:9, B:11 };
  const sharp = 'C C# D D# E F F# G G# A A# B'.split(' ');
  const flat = 'C Db D Eb E F Gb G Ab A Bb B'.split(' ');
  const quality = new Set(['', 'm', '7', 'maj7', 'm7', 'sus2', 'sus4', 'add9', 'maj9',
    'm9', '9', '6', 'dim', 'aug', 'ø7']);
  const aliases = {
    maj:'', major:'', M:'', min:'m', minor:'m', '-':'m', '-7':'m7', min7:'m7', mi7:'m7',
    M7:'maj7', M9:'maj9', 'Δ':'maj7', 'Δ7':'maj7', '∆7':'maj7', '△7':'maj7',
    sus:'sus4', '°':'dim', o:'dim', '+':'aug', 'ø':'ø7', m7b5:'ø7',
  };
  // Voicings deliberately limited to those available in the studio sound bank.
  const reductions = {
    '5':'', '2':'sus2', add2:'add9', add4:'sus4', add11:'sus4', '6/9':'6',
    m6:'m', m11:'m9', m13:'m9', madd9:'m9', mMaj7:'m', min9:'m9',
    dim7:'dim', '°7':'dim', 'o7':'dim', '7sus':'sus4', '7sus4':'sus4',
    '7sus2':'sus2', '9sus4':'sus4', '11':'9', '13':'9', maj13:'maj9',
    '7#9':'7', '7b9':'7', '7b5':'7', '7#5':'aug', '7+':'aug', aug7:'aug',
  };
  const accidental = s => s.replaceAll('♯','#').replaceAll('♭','b').replace(/[−–]/g,'-');
  const bounded = (n, min, max, fallback) =>
    Number.isInteger(n) && n >= min && n <= max ? n : fallback;
  function move(note, semitones) {
    if (semitones % 12 === 0) return note;
    const pitch = natural[note[0]] + (note[1] === '#' ? 1 : note[1] === 'b' ? -1 : 0);
    const names = note[1] === 'b' || (semitones < 0 && note[1] !== '#') ? flat : sharp;
    return names[((pitch + semitones) % 12 + 12) % 12];
  }
  function symbol(input, inline = false) {
    let s = accidental(input.trim()).replace(/^\((.*)\)$/, '$1');
    if (!s || s.length > 28) return null;
    const duration = /:(\d{1,2})$/.exec(s);
    const beats = duration ? bounded(+duration[1], 1, 64, null) : null;
    if (duration && !beats) return null;
    if (beats) s = s.slice(0, duration.index);
    if (/^(?:N\.?C\.?|rest)$/i.test(s)) return { rest:true, beats };
    if (inline) s = s.replace(/(^|\/)[a-g]/g, t => t.toUpperCase());
    const m = /^([A-G][#b]?)([^/]*|6\/9)(?:\/([A-G][#b]?))?$/.exec(s);
    if (!m) return null;
    const q = m[2].replace(/[()]/g, '');
    const code = Object.hasOwn(aliases, q) ? aliases[q] :
      Object.hasOwn(aliases, q.toLowerCase()) ? aliases[q.toLowerCase()] : q;
    const normalized = code.replace(/^(?:MAJ|Maj)/, 'maj');
    const reduced = Object.hasOwn(reductions, normalized);
    if (!reduced && !quality.has(normalized)) return null;
    return { root:m[1], suffix:q, quality:reduced ? reductions[normalized] : normalized,
      bass:m[3] || '', beats, reduced };
  }
  function display(chord, delta, sounding) {
    if (chord.rest) return sounding ? null : 'N.C.';
    return move(chord.root, delta) + (sounding ? chord.quality : chord.suffix) +
      (chord.bass ? '/' + move(chord.bass, delta) : '');
  }
  const repeatSuffix = /\(?(?:[x×]\s*(\d{1,2})|(\d{1,2})[x×])\)?$/i;
  function repeated(line) {
    const m = line.trimEnd().match(repeatSuffix);
    const times = m ? +(m[1] || m[2]) : /:\|\s*$/.test(line) ? 2 : 1;
    return { body:m ? line.slice(0,m.index) : line, times:Math.min(8, Math.max(1, times)) };
  }

  // Preserve horizontal offsets until each chord has found its lyric syllable.
  // Each interior pipe delimits a measure. Slashes sustain the preceding chord.
  function row(line) {
    const { body, times } = repeated(line);
    const groups = [[]];
    const metered = /[|│]/.test(body);
    let count = 0;
    const spaced = body.replace(/[-–—](?=[A-G])/g, ' ');
    for (const m of spaced.matchAll(/[|│]|[^\s|│,;]+/g)) {
      const token = m[0];
      const group = groups[groups.length - 1];
      if (token === '|' || token === '│') {
        if (group.length) groups.push([]);
        continue;
      }
      if (/^[:\-–—]+$/.test(token)) continue;
      if (/^[/.]+$/.test(token) && group.length) {
        group[group.length - 1].units += token.length;
        continue;
      }
      const clean = token.replace(/^[:\[]+|[\]:.]+$/g,'');
      if (!clean) return null;
      const parsed = symbol(clean, token.startsWith('['));
      if (!parsed) return null;
      group.push({ ...parsed, at:m.index, units:1 });
      count++;
    }
    if (!count) return null;
    const chords = [];
    for (const group of groups) {
      const total = group.reduce((sum, c) => sum + c.units, 0);
      let offset = 0;
      for (const c of group) {
        if (metered) c.group = { total, offset };
        else if (total > group.length) c.beats ??= c.units;
        offset += c.units;
        chords.push(c);
      }
    }
    return { chords, text:'', times };
  }
  function inline(line) {
    const { body, times } = repeated(line);
    const chords = [];
    let text = '', from = 0;
    for (const m of body.matchAll(/\[([^\[\]]{1,32})\]/g)) {
      const parsed = symbol(m[1], true);
      if (!parsed) continue;
      text += body.slice(from, m.index);
      chords.push({ ...parsed, at:text.length });
      from = m.index + m[0].length;
    }
    return chords.length ? { chords, text:text + body.slice(from), times } : null;
  }
  function attach(text, chords) {
    const indent = text.length - text.trimStart().length;
    text = text.trim();
    for (const c of chords) c.at = Math.min(text.length, Math.max(0, c.at - indent));
    return text;
  }
  function normalize(text) {
    return String(text ?? '').replace(/\r\n?/g,'\n').replace(/[\u00A0\u2007\u202F]/g,' ')
      .replace(/[\u200B\uFEFF]/g,'').replace(/\t/g,'    ');
  }
  const heading = /^(intro(?:duction)?|verse|chorus|pre[ -]?chorus|post[ -]?chorus|bridge|refrain|instrumental|interlude|solo|break(?:down)?|vamp|tag|ending|outro|coda|hook|turnaround|v|ch)(?:\s*(\d{1,2}|[ivx]{1,4}|[a-d]))?$/i;
  // A descriptive title is a cue only inside explicit section markup.
  // Keep the complete label (including dash style) for arrangement rules.
  // Check the musical part before a qualifier such as " / Reprise".
  function descriptiveHeading(name) {
    if (name.length > 64 || /[\[\]{}]/.test(name)) return false;
    const core = name.split(/\s*[/–—(:]|\s+-\s+/,1)[0].trim()
      .replace(/^(?:(?:first|last|final|opening|closing|quiet|soft|big|full|short|extended|instrumental|acoustic|guitar|piano|drum|bass|vocal)\s+)+/i,'')
      .replace(/\s+reprise$/i,'');
    return heading.test(core) || /^(?:prelude|postlude|reprise|finale|build|drop|middle 8|transition)$/i.test(core);
  }
  function section(line) {
    let s = line.trim().replace(/^\{(?:comment|c|section)\s*:\s*([^}]+)\}$/i,'$1')
      .replace(/^\{(?:start_of_chorus|soc)\}$/i,'Chorus')
      .replace(/^\{(?:start_of_verse|sov)\}$/i,'Verse')
      .replace(/^\{(?:chorus|chorus:.*)\}$/i,'Chorus')
      .replace(/^repeat\s+/i,'').replace(/^#+\s*/,'');
    const outer = repeated(s);
    s = outer.body.trim().replace(/[:\-–—]\s*$/, '').trim();
    const bracketed = s.match(/^\[([^\]]+)\]$/);
    const inner = repeated((bracketed ? bracketed[1] : s).trim().replace(/^repeat\s+/i,''));
    const label = inner.body.trim().replace(/:$/,'').trim();
    const times = Math.max(outer.times, inner.times);
    const m = label.match(heading);
    if (!m) {
      const marked = bracketed || /^\{section\s*:/i.test(line.trim());
      return marked && descriptiveHeading(label) ? {name:label,times} : null;
    }
    const name = ({v:'Verse', ch:'Chorus', introduction:'Intro'})[m[1].toLowerCase()] ||
      m[1][0].toUpperCase() + m[1].slice(1).toLowerCase();
    return { name:name + (m[2] ? ' ' + m[2] : ''), times };
  }
  function metadata(line) {
    const result = {};
    let s = line.replace(/[{}]/g,'').trim();
    s = s.replace(/\b(?:key(?:\s+of)?|in)\s*[:=\-]?\s*([A-G][#b♯♭]?)(m(?:in(?:or)?)?|\s+minor|\s+major|maj)?(?=$|[\s,;|])/gi,
      (_,note,minor) => { result.key = accidental(note[0].toUpperCase() + note.slice(1)) +
        (minor && /^m(?:in(?:or)?)?$/i.test(minor.trim()) ? 'm' : ''); return ''; });
    s = s.replace(/\b(?:tempo|bpm)\s*[:=\-]?\s*(\d{2,3})(?:\s*bpm)?\b|\b(\d{2,3})\s*bpm\b/gi,
      (_,a,b) => { result.bpm = +(a || b); return ''; });
    s = s.replace(/\bno\s+capo\b/gi, () => { result.capo = 0; return ''; });
    s = s.replace(/\bcapo\s*[:=\-]?\s*(?:on\s+)?(\d{1,2})(?:st|nd|rd|th)?(?:\s+fret)?\b/gi,
      (_,n) => { result.capo = +n; return ''; });
    s = s.replace(/(?:\b(?:time(?:\s+signature)?|meter)\s*[:=\-]?\s*)?\b(3\/4|4\/4|6\/8)\b/gi,
      (_,meter) => { result.meter = meter; return ''; });
    return Object.keys(result).length && /^[\s;,()\[\]|/·–—-]*$/.test(s) ? result : null;
  }
  // Guitar books often use “Title — G Capo 2” rather than a separate key
  // directive. The key is descriptive. Only the capo affects playback.
  function guitarTitle(line) {
    const m = line.length <= 200 && line.match(/^(.+?)\s+[-–—|]\s*([A-G][#b♯♭]?m?)\s+((?:no\s+)?capo\b.*)$/i);
    if (!m) return null;
    const tags = metadata('Key: ' + m[2] + ' ' + m[3]);
    return tags && Object.hasOwn(tags,'capo') ? { title:m[1].trim(), tags } : null;
  }
  function bookHeading(pages) {
    const top = pages[0]?.trimStart().split('\n',4).map(s => s.trim()).filter(Boolean) || [];
    if (top.length < 2 || top[0].length > 160) return '';
    const dated = /\b\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}\b/.test(top[0]);
    return dated && (guitarTitle(top[1]) || info(top[1]).title) ? top[0] : '';
  }
  function info(line) {
    const s = line.trim();
    if (!s || /^(?:©|(?:artist|composer|lyrics|arranged by|written by)\s*:)/i.test(s) ||
      /^\{(?:eoc|eov|end_of_\w+|artist|subtitle|st|copyright|composer|album|define|duration|year)(?::[^}]*)?\}$/i.test(s) ||
      /^(?:page\s+)?\d{1,3}(?:\s*(?:\/|of)\s*\d{1,3})?$/i.test(s) && !Object.hasOwn(pulses,s)) return { blank:true };
    if (/^(?:[-=*_]{3,}|\{new_song\})$/.test(s)) return { separator:true };
    const label = s.match(/^\{?(?:song(?:\s*#?\d+)?|title|t)\s*[:=]\s*(.+?)\}?$/i) ||
      s.match(/^(?:song\s*)?#?\d{1,3}\s*[.)\-–:]\s*(\S.+)$/i) ||
      s.match(/^#?\d{1,3}\s+([A-Z][A-Z '’\-]{4,})$/);
    if (label) return { title:label[1] };
    const meta = metadata(s);
    if (meta) return { meta };
    const splitAt = s.match(/^(\[[^\]]+\]|[^:]{2,30}:)\s*(.+)$/);
    const prefix = splitAt && section(splitAt[1]);
    if (prefix) return { section:prefix, rest:splitAt[2] };
    const name = section(s);
    if (name) return { section:name };
    const above = row(line);
    if (above) return { row:above };
    const inside = inline(line);
    if (inside) return { inline:inside };
    return { text:s };
  }

  // Named songs can span pages. Without titles, a new page starting on
  // a chord or the first verse starts a song. --- always forces a split.
  function split(pages) {
    const books = (Array.isArray(pages) ? pages : [pages]).flatMap(p => normalize(p).split('\f'));
    const songs = [];
    const bookTitle = pages?.bookTitle || bookHeading(books);
    if (bookTitle) Object.defineProperty(songs, 'bookTitle', {value:bookTitle});
    let current = {}, lines = [], hasNotes = false, alternate, continued = false;
    function translated() {
      // Keep headings in sync only for a line-for-line transliteration.
      // Translations with a different layout remain editable as supplied.
      const headings = new Map();
      let n = 0;
      for (const line of lines) {
        if (/^\[Verse \d+\]$/.test(line)) headings.set(n,line);
        else if (line.trim()) n++;
      }
      const paired = n === alternate.filter(s => s.trim()).length;
      n = 0;
      return alternate.flatMap(line => {
        if (!paired || !line.trim()) return [line];
        const heading = headings.get(n++);
        return heading ? [heading,line] : [line];
      }).join('\n').trimEnd().replace(/^\n+/,'');
    }
    function flush() {
      const source = lines.join('\n').trimEnd().replace(/^\n+/,'');
      if (alternate?.some(line => line.trim())) current.alternateSource = translated();
      else delete current.alternateLabel;
      if (source) songs.push({ title:'Song ' + (songs.length + 1), ...current, source });
      current = {};
      lines = [];
      hasNotes = false;
      alternate = null;
      continued = false;
    }
    for (const [pageIndex,page] of books.entries()) {
      const rows = page.split('\n').map(raw => ({ raw, ...info(raw) }));
      let atTop = true, gap = 0;
      for (let i=0; i<rows.length; i++) {
        const r = rows[i];
        if (r.blank) { (alternate || lines).push(''); gap++; continue; }
        if (atTop && r.raw.trim() === bookTitle) continue;
        if (r.separator) { flush(); atTop = true; gap = 0; continue; }
        if (atTop && !current.title && hasNotes && (r.row || r.inline ||
            r.meta || /^(?:Intro|Verse(?: 1)?)$/.test(r.section?.name))) flush();
        if (r.meta) {
          Object.assign(current,r.meta);
          continue;
        }
        if (current.title && !hasNotes && /^[Bb]y\s+[A-Z]/.test(r.text || '')) continue;
        const guitar = guitarTitle(r.title || r.text || '');
        let title = guitar?.title || r.title;
        if (r.title && !guitar && current.title) {
          const verse = /^\s*(\d{1,2})[.)]\s*(.+?)\s*$/.exec(r.raw);
          if (verse && rows[i+1]?.text && !guitarTitle(rows[i+1].text)) {
            (alternate || lines).push('[Verse ' + verse[1] + ']',verse[2]);
            atTop = continued = false;
            gap = 0;
            continue;
          }
        }
        if (r.text && r.text.length <= 128 && !/^\{/.test(r.text)) {
          let j = i+1;
          while (rows[j]?.blank) j++;
          const next = rows[j];
          const titleCase = /^[^a-z]/.test(r.text) &&
            !r.text.split(/\s+/).some(word => /^[a-z]/.test(word) && !/^(the|in|at|on|a|and|to|for|my|of|or|with|from|by)$/.test(word));
          const followed = next && (next.meta || next.section || next.inline || next.row ||
            /^[Bb]y\s+[A-Z]/.test(next.text || ''));
          if ((atTop || gap) && !alternate && current.title && next?.text &&
              /^(?:english(?: transliteration)?|transliteration|romanized|romanised)$/i.test(r.text) &&
              lines.some(l => /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(l))) {
            alternate = [];
            current.alternateLabel = r.text;
            atTop = continued = false;
            gap = 0;
            continue;
          }
          const boundary = atTop && continued && (pages?.continuations?.includes(pageIndex) ||
            (current.title && !titleCase && next?.row));
          if (atTop && /\s[-–—]$/.test(r.text) && (next?.title || next?.text)) title = r.text.slice(0,-1).trim();
          else if (!title && !boundary && ((atTop && followed) || (hasNotes && followed &&
              (gap || next.meta) && (titleCase || next.meta || gap > 1)))) title = r.text;
        }
        if (title) {
          if (!(atTop && current.title === title)) {
            if (hasNotes || lines.some(l => l.trim())) flush();
            const tagged = title.length <= 200 && title.match(/^(.+?)\s*(?:\(|\[|\s[-–—|]\s)\s*((?:key|tempo|capo|bpm|\d{2,3}\s*bpm)\b.*?)[)\]]?$/i);
            const tags = tagged && metadata(tagged[2]);
            if (tags) Object.assign(current, tags);
            if (guitar) Object.assign(current, guitar.tags);
            current.title = tags ? tagged[1].trim() : title;
          }
        } else {
          hasNotes ||= !!(r.row || r.inline || r.rest);
          (alternate || lines).push(r.raw.trimEnd());
        }
        continued = !!r.row;
        atTop = false;
        gap = 0;
      }
    }
    flush();
    return songs;
  }

  // A source chord keeps its id across repeats, generated passages never
  // consume an id. This makes timing edits independent of intro length.
  function compile(source, options = {}) {
    const warnings = new Set(), meta = {};
    const lines = [], sections = [], events = [];
    let beats = 0, ordinal = 0, rhythmOnly = false;
    const rows = [];
    for (const line of normalize(source).split('\n')) {
      const item = info(line);
      if (item.meta) Object.assign(meta,item.meta);
      else if (item.section && item.rest) {
        rows.push({ section:item.section }, info(item.rest));
      } else if (!item.blank && !item.title) rows.push({...item, raw:line});
      else if (item.blank) rows.push({blank:true});
    }
    const meter = Object.hasOwn(pulses, options.meter) ? options.meter : meta.meter || '4/4';
    const measure = pulses[meter];
    const transpose = bounded(options.transpose, -24, 24, 0);
    const capo = bounded(options.capo ?? meta.capo, 0, 12, 0);
    const defaultLength = bounded(options.beatsPerChord, 1, 64, measure);
    const durations = options.durations || {};
    function result() {
      return { events, lines, sections, beats, warnings:[...warnings], meter, measure, rhythmOnly };
    }
    function voiced(c) {
      let length = defaultLength;
      if (c.group) {
        const { total, offset } = c.group;
        const slot = n => Math.round(n * measure / total);
        length = Math.max(1, slot(offset + c.units) - slot(offset));
        if (total > measure) warnings.add('A measure has more changes than beats. Check its timing.');
      }
      if (c.reduced) warnings.add('Some extended chords use a simpler backing voicing.');
      const id = ordinal++;
      return {
        id, at:c.at, length:bounded(durations[id], 1, 64, c.beats ?? length),
        label:display(c, transpose, false), chord:display(c, transpose + capo, true),
      };
    }
    const blocks = [];
    let block = { name:'Song', times:1, rows:[] };
    for (let i=0; i<rows.length; i++) {
      const item = rows[i];
      if (item.section || item.separator) {
        if (block.rows.length || block.name !== 'Song') blocks.push(block);
        block = { ...(item.section || { name:'Song', times:1 }), rows:[] };
        continue;
      }
      if (item.blank || item.text?.startsWith('# ')) continue;
      const melody = item.row || item.inline;
      let line, times = 1;
      if (melody) {
        let text = melody.text;
        times = melody.times;
        // Wide PDF line spacing may insert blank rows between notes and words.
        if (item.row) while (rows[i+1]?.blank) i++;
        if (item.row && rows[i+1]?.text && !rows[i+1].text.startsWith('{')) {
          i++;
          const lyrics = repeated(rows[i].raw ?? rows[i].text);
          text = lyrics.body;
          times = Math.max(times, lyrics.times);
        }
        if (/\[[^\]]+\]/.test(text)) warnings.add('Unrecognised brackets were left as lyrics.');
        line = { text:attach(text,melody.chords), chords:melody.chords.map(voiced) };
      } else if (item.text && !item.text.startsWith('{')) {
        if (/^\(?[x×]\s*\d+\)?$/i.test(item.text)) {
          block.times = repeated(item.text).times;
          continue;
        }
        const lyric = repeated(item.text);
        line = { text:lyric.body.trimEnd(), chords:[] };
        times = lyric.times;
      } else continue;
      // A bare repeat count is common after sung lines in worship sheets.
      // Only infer it after words, never inside an extended chord symbol.
      const count = line.text.match(/\s+\(([2-8])\)\s*$/);
      if (count && /\p{L}/u.test(line.text.slice(0,count.index))) {
        line.text = line.text.slice(0,count.index);
        times = Math.max(times, Number(count[1]));
        warnings.add('Treated ('+count[1]+') as a line repeat. Check the repeat in Chart.');
      }
      for (let r=0; r<times; r++) block.rows.push(line);
    }
    if (block.rows.length || block.name !== 'Song') blocks.push(block);

    const phrases = blocks.flatMap(b => b.rows);
    const all = phrases.flatMap(r => r.chords);
    const playable = all.filter(c => c.chord);
    rhythmOnly = !!options.rhythmOnly && !playable.length && phrases.some(r => r.text.trim());
    if (rhythmOnly) {
      // Silent harmony events still have a clock, editable holds, lyric cues
      // and a stable source id across section repeats.
      const silence = { at:0, label:'', chord:null };
      playable.push(silence);
      for (const phrase of phrases) {
        if (phrase.chords.length) {
          for (const c of phrase.chords) c.label = '';
        } else {
          const id = ordinal++;
          phrase.chords.push({ ...silence, id, length:bounded(durations[id],1,64,defaultLength) });
        }
      }
    } else if (!playable.length) {
      warnings.add('No playable chords found. Add a chord row or use [G] before a lyric.');
      return result();
    }
    if (all.length > 4096 || blocks.length > 512) {
      warnings.add('This chart is too long. Split it into shorter songs.');
      return result();
    }

    // A cropped first chord row is recoverable when independent printed
    // copies of the exact opening lyric all agree. Never alter the source,
    // consume a timing id or count generated repeats as extra evidence.
    const opening = phrases[0];
    if (opening.text && !opening.chords.length) {
      const matches = [...new Set(phrases)].filter(line => line.text === opening.text && line.chords.length);
      const shape = matches[0]?.chords[0];
      if (matches.length >= 2 && shape?.chord &&
          matches.every(line => line.chords.length === 1 && line.chords[0].chord === shape.chord)) {
        const inferred = { ...shape, id:-1, length:defaultLength };
        opening.chords.push(inferred);
        playable.unshift(inferred);
        warnings.add('The opening chord is missing. Inferred ' + shape.label + ' from matching lines. Check before playing.');
      }
    }

    function addLine(section, row) {
      const line = { section:section.name, start:beats, text:row.text, chords:[] };
      let chords = row.chords;
      if (!chords.length) {
        warnings.add('Lines without chords hold the previous harmony for one bar. Check the timing.');
        const prev = events.at(-1) || playable[0];
        chords = [{ id:-1, at:0, chord:prev.chord, label:prev.label, length:measure }];
      }
      for (const { id, at, label, chord, length } of chords) {
        const event = { id, at, label, chord, start:beats, end:beats+length, line:lines.length };
        events.push(event);
        line.chords.push(event);
        beats += length;
      }
      line.end = section.end = beats;
      lines.push(line);
    }
    function append(name, rows) {
      const section = { name, start:beats, end:beats };
      sections.push(section);
      for (const row of rows) addLine(section,row);
    }
    function automatic(name, count, pool) {
      const chords = Array.from({length:count}, (_,i) =>
        ({ ...pool[i % pool.length], at:0, id:-1, length:measure }));
      const rows = [];
      for (let i=0; i<count; i+=4) rows.push({ text:'', chords:chords.slice(i,i+4) });
      append(name,rows);
    }
    const intro = bounded(options.intro, 0, 16, 0);
    if (intro && !/\b(?:intro(?:duction)?|prelude)\b/i.test(blocks[0].name)) automatic('Intro', intro, playable);
    const previous = new Map();
    for (const part of blocks) {
      const key = part.name.toLowerCase();
      if (part.rows.length) previous.set(key,part.rows);
      const repeat = previous.get(key);
      if (!repeat) {
        warnings.add('A repeated section has no earlier lyrics or chords. Check your section headings.');
        continue;
      }
      for (let r=0; r<part.times; r++) {
        if (lines.length + repeat.length > 2048 || events.length + repeat.reduce((n,l) => n + l.chords.length,0) > 4096) {
          lines.length = sections.length = events.length = beats = 0;
          warnings.add('This arrangement is too long. Reduce repeats or split the chart.');
          return result();
        }
        append(part.name,repeat);
      }
    }
    const outro = bounded(options.outro, 0, 16, 0);
    if (outro && !/\b(?:outro|ending|coda|postlude)\b/i.test(blocks.at(-1).name)) {
      const last = rhythmOnly ? playable[0] : [...events].reverse().find(e => e.chord);
      if (last) automatic('Outro', outro, [last]);
    }
    return result();
  }

  globalThis.Charts = Object.freeze({ split, compile, info, bookHeading, chordRow:line => !!row(line) });
})();
