// Persist the score and the arrangement. Audio is synthesized on playback.
(() => {
  'use strict';
  const storage = 'musicandbeats.setlists.1';
  const themes = ['dusk','night','palm','dawn','chapel'];
  const meters = ['4/4','3/4','6/8'];
  const partNames = ['drums','chords','bass'];
  const defaults = {drums:72, chords:76, bass:68};
  const voices = instruments.filter(v => v.category !== 'Bass');
  const lows = instruments.filter(v => v.category === 'Bass');

  // Each entry is a starting mix for this song, never a rule for reloading
  // it. The saved arrangement can diverge from the preset as the band changes.
  const genres = [
    {id:'worship-band', name:'Worship band', bpm:76,
      description:'Flowing grand piano with a half-time beat and walking bass',
      chords:'grand', style:'Flow', bass:'pick', line:'Walk', groove:'Gather',
      tone:73, space:35, swing:4, levels:{drums:69,chords:80,bass:66}},
    {id:'worship', name:'Ambient worship', bpm:68,
      description:'Slow pad swells with a soft backbeat and sustained bass',
      chords:'pad', style:'Sustain', bass:'sub', line:'Roots', groove:'Ballad',
      tone:64, space:59, swing:0, levels:{drums:42,chords:79,bass:54}},
    {id:'worship-piano', name:'Piano worship', bpm:76,
      description:'Flowing grand piano over steady eighth notes',
      chords:'grand', style:'Arp', bass:'pick', line:'Roots', groove:'Worship',
      tone:73, space:44, swing:0, levels:{drums:49,chords:85,bass:57}},
    {id:'worship-anthem', name:'Worship anthem', bpm:108,
      description:'Wide guitar swells with driving bass and rock drums',
      chords:'swell', style:'Sustain', bass:'pick', line:'Pulse', groove:'Rock',
      tone:80, space:51, swing:0, levels:{drums:73,chords:72,bass:68}},
    {id:'gospel', name:'Gospel', bpm:98,
      description:'Tonewheel organ accents and a swinging soul groove',
      chords:'organ', style:'Stabs', bass:'pick', line:'Pocket', groove:'Soul',
      tone:76, space:34, swing:36, levels:{drums:70,chords:68,bass:71}},
    {id:'acoustic', name:'Acoustic', bpm:86,
      description:'Nylon guitar strums with sparse drums and picked bass',
      chords:'pluck', style:'Strum', bass:'pick', line:'Roots', groove:'Ballad',
      tone:72, space:21, swing:9, levels:{drums:46,chords:84,bass:53}},
    {id:'pop', name:'Pop', bpm:104,
      description:'Bright piano chords with a syncopated kick and bass pulse',
      chords:'grand', style:'Strum', bass:'analog', line:'Pulse', groove:'Pop',
      tone:82, space:24, swing:0, levels:{drums:75,chords:74,bass:65}},
    {id:'rock', name:'Rock', bpm:124,
      description:'Sustained organ, picked octaves and a strong backbeat',
      chords:'organ', style:'Sustain', bass:'pick', line:'Octaves', groove:'Rock',
      tone:84, space:16, swing:0, levels:{drums:85,chords:61,bass:75}},
    {id:'soul', name:'Soul', bpm:82,
      description:'Warm electric piano with a laid-back bass groove',
      chords:'velvet', style:'Sustain', bass:'analog', line:'Pocket', groove:'Soul',
      tone:65, space:29, swing:42, levels:{drums:62,chords:78,bass:69}},
    {id:'funk', name:'Funk', bpm:112,
      description:'Short electric piano stabs with springy octave bass',
      chords:'velvet', style:'Stabs', bass:'rubber', line:'Octaves', groove:'Funk',
      tone:88, space:12, swing:23, levels:{drums:78,chords:73,bass:76}},
    {id:'latin', name:'Latin', bpm:100,
      description:'Offbeat nylon guitar and a syncopated bass pattern',
      chords:'pluck', style:'Stabs', bass:'pick', line:'Pocket', groove:'Latin',
      tone:80, space:19, swing:0, levels:{drums:69,chords:82,bass:67}},
    {id:'house', name:'House', bpm:122,
      description:'Glass arpeggios with a four-on-the-floor kick',
      chords:'glass', style:'Arp', bass:'analog', line:'Octaves', groove:'House',
      tone:85, space:33, swing:6, levels:{drums:81,chords:65,bass:71}},
    {id:'lo-fi', name:'Lo-fi', bpm:74,
      description:'Soft felt piano with loose hats and deep sub bass',
      chords:'reed', style:'Sustain', bass:'sub', line:'Roots', groove:'Lo-Fi',
      tone:52, space:36, swing:57, levels:{drums:57,chords:80,bass:61}},
  ];
  // The editor, import validator and formatting prompt use the same vocabulary.
  const choices = {
    genre:genres.map(g=>g.id), meter:meters, theme:themes,
    groove:[...Object.keys(grooves),'Gather','Anthem','Praise'],
    style:[...styles,'Flow'], line:[...Object.keys(lines),'Walk','Drive'],
    chords:voices.map(v=>v.id), bass:lows.map(v=>v.id)
  };
  const feelChoices = {
    drums:['Off','Light','Full'], chords:[...choices.chords,'Off'], bass:[...choices.bass,'Off'],
    groove:choices.groove, style:choices.style, line:choices.line,
    riff:['Off','Answer','Climb','Cascade']
  };
  const feelRanges = {energy:[1,100],endEnergy:[1,100],swing:[0,100],occurrence:[1,2048]};
  // Validate and deep-copy section instructions on every path into a song.
  // An editor can keep a valid 16-step pattern while considering 6/8. Check
  // its length against the selected meter at import and before committing.
  function feelRules(feel, meter, path='feel') {
    if (!Array.isArray(feel) || feel.length > 512) throw Error(path+' must be an array of up to 512 section rules.');
    const targets = new Set();
    return feel.map((rule,i) => {
      const at = path+'['+i+']';
      if (!rule || typeof rule !== 'object' || Array.isArray(rule)) throw Error(at+' must be a section rule.');
      const section = typeof rule.section === 'string' && rule.section.trim();
      if (!section || section.length > 64) throw Error(at+'.section needs the section name from the chart.');
      const result = {section};
      for (const [key,value] of Object.entries(rule)) {
        if (key === 'section') continue;
        const field = at+'.'+key.slice(0,48);
        if (Object.hasOwn(feelChoices,key)) {
          const options = feelChoices[key];
          if (!options.includes(value)) throw Error(field+' must be one of '+options.join(', ')+'.');
        } else if (Object.hasOwn(feelRanges,key)) {
          const [min,max] = feelRanges[key];
          if (!Number.isInteger(value) || value < min || value > max)
            throw Error(field+' must be a whole number from '+min+' to '+max+'.');
        } else if (key === 'fill') {
          if (typeof value !== 'boolean') throw Error(field+' must be true or false.');
        } else if (key === 'pattern') {
          const steps = meter ? (meter === '4/4' ? 16 : 12) : value?.[0]?.length;
          if (!Array.isArray(value) || value.length !== 4 || ![12,16].includes(steps) ||
              value.some(lane => typeof lane !== 'string' || lane.length !== steps || /[^01]/.test(lane)))
            throw Error(field+' needs four strings of '+(meter?steps:'12 or 16')+' zeros and ones for kick, snare, hat and rim.');
        } else throw Error(field+' is not a supported section setting.');
        result[key] = key === 'pattern' ? value.slice() : value;
      }
      if (!Object.keys(result).some(key => key !== 'section' && key !== 'occurrence'))
        throw Error(at+' needs at least one setting such as energy or drums.');
      const target = section.toLowerCase()+'#'+(result.occurrence || 0);
      if (targets.has(target)) throw Error(at+' duplicates an earlier rule. Combine the settings for that section.');
      targets.add(target);
      return result;
    });
  }
  function applyGenre(song, id, {tempo = false} = {}) {
    if (id === '') return makeSong({...song, genre:''});
    const preset = genres.find(g => g.id === id);
    if (!preset) throw Error('Choose a backing style from the gallery.');
    return makeSong({...song, ...preset, genre:id, bpm:tempo === true ? preset.bpm : song.bpm});
  }

  // Only called on an explicit request. These are editable suggestions, not
  // chords inferred from the words. Never replace a partially chorded chart.
  function starterChart(source, pattern, meter = '4/4') {
    if (typeof source !== 'string' || !source.trim()) return source;
    if (!Array.isArray(pattern) || !pattern.length || pattern.some(chord =>
      typeof chord !== 'string' || /[\[\]\s]/.test(chord) || !Charts.chordRow('['+chord+']')))
      throw Error('Choose a progression of valid chords.');
    const rows = source.replace(/\r\n?/g,'\n').split('\n').map(raw => {
      // In a single song, numbered words mark verses, not new song titles.
      const numbered = raw.match(/^\s*\(?(\d{1,2})\s*[.)\-–:]\s*(\S.*)$/);
      let text = numbered ? numbered[2] : raw;
      let prefix = numbered ? '[Verse '+numbered[1]+']\n' : '';
      let item = Charts.info(text);
      if (item.section && item.rest) {
        prefix += text.slice(0,text.lastIndexOf(item.rest));
        text = item.rest;
        item = Charts.info(text);
      }
      return {raw, text, prefix, item};
    });
    if (rows.some(({item}) => item.inline || item.row)) return source;
    let cursor = 0;
    const next = () => '[' + pattern[cursor++ % pattern.length] + ']';
    // Leave the bar length to the compiler so a later meter edit works.
    const longLine = meter === '3/4' ? 5 : 6;
    const output = rows.map(({raw, text, prefix, item}) => {
      if (!item.text || /^\s*(?:\[[^\]]+\]|\{.*\}|\(?[x×]\s*\d+\)?)\s*$/i.test(text)) return raw;
      const words = [...text.matchAll(/\S+/gu)].filter(w => /\p{L}/u.test(w[0]));
      if (!words.length) return raw;
      const first = words[0].index;
      const mid = words.length >= longLine ? words[Math.ceil(words.length/2)].index : text.length;
      return prefix + text.slice(0,first) + next() + text.slice(first,mid) +
        (mid < text.length ? next() + text.slice(mid) : '');
    }).join('\n');
    if (output.length > 100000) throw Error('Split the song before adding chords.');
    return cursor ? output : source;
  }
  function pick(value, options, fallback) {
    return options.includes(value) ? value : fallback;
  }
  const n = (v,min,max,d) => Number.isInteger(v) && v >= min && v <= max ? v : d;
  function timings(values) {
    const result = {};
    for (const [k,v] of Object.entries(values || {}))
      if (/^\d{1,5}$/.test(k) && n(v,1,64,0)) result[k] = v;
    return result;
  }
  const label = (s, max) => typeof s === 'string' ? s.replace(/\s+/g,' ').trim().slice(0,max) : '';
  function makeSong(row, i = 0) {
    if (!row || typeof row.source !== 'string' || row.source.length > 100000 ||
        (typeof row.alternateSource === 'string' && row.alternateSource.length > 100000))
      throw Error('Choose a chart with under 100,000 characters per song.');
    const alternateSource = typeof row.alternateSource === 'string' ?
      row.alternateSource.replace(/\r\n?/g,'\n').trimEnd() : '';
    const levels = {}, muted = {};
    for (const part of partNames) {
      levels[part] = n(row.levels?.[part],0,100,defaults[part]);
      muted[part] = row.muted?.[part] === true;
    }
    return {
      title: String(row.title || '').trim().slice(0,120) || 'Song ' + (i + 1),
      source: row.source.replace(/\r\n?/g,'\n').trimEnd(),
      key:label(row.key,32), genre:pick(row.genre,choices.genre,''), starter:row.starter === true,
      ...(row.feel === undefined ? {} : {feel:feelRules(row.feel)}),
      alternateSource, alternateLabel:label(row.alternateLabel,48),
      alternateActive:!!alternateSource && row.alternateActive === true,
      durations:timings(row.durations), alternateDurations:timings(row.alternateDurations),
      bpm:n(row.bpm,30,240,88), meter:pick(row.meter,meters,'4/4'),
      capo:n(row.capo,0,11,0), transpose:n(row.transpose,-12,12,0),
      intro:n(row.intro,0,8,2), outro:n(row.outro,0,8,2),
      beatsPerChord:n(row.beatsPerChord,0,32,0), countIn:n(row.countIn,0,4,1),
      groove:pick(row.groove,choices.groove,'Worship'),
      chords:pick(row.chords,choices.chords,'velvet'),
      bass:pick(row.bass,choices.bass,'pick'),
      style:pick(row.style,choices.style,'Sustain'), line:pick(row.line,choices.line,'Roots'),
      tone:n(row.tone,0,100,74), space:n(row.space,0,100,26), swing:n(row.swing,0,100,0),
      theme:pick(row.theme,themes,themes[i%themes.length]), levels, muted
    };
  }
  function makeSet(input) {
    if (!input || !Array.isArray(input.songs) || input.songs.length > 100)
      throw Error('Use a Music & Beats setlist with up to 100 songs.');
    return {name:String(input.name || '').trim().slice(0,80) || 'My setlist',
      songs:input.songs.map(makeSong),selected:n(input.selected,0,input.songs.length-1,0),
      continuous:input.continuous === true};
  }
  function backup(list) {
    return JSON.stringify({format:'musicandbeats.setlist',version:1,setlist:list},null,2);
  }
  function restore(raw) {
    const data = JSON.parse(raw);
    if (data?.format !== 'musicandbeats.setlist' || data.version !== 1)
      throw Error('Choose a Music & Beats setlist backup.');
    return makeSet(data.setlist);
  }
  function examples() {
    return makeSet({name:'Acoustic set',songs:[
      {title:'Coast Road', bpm:92, groove:'Pop', style:'Strum', source:`[Verse 1]
[G]We took the coast road [D]all the way down
[Em]Chasing the last light [C]out of our town
[G]Open the windows, [D]let the wind in
[Em]One more bend and the [C]sea begins

[Chorus]
[C]Stay with me [G]out on the line
[D]One slow mile at a [Em]time
[C]Under the stars and the [G]radio glow
[D]We have a long way to [G]go

[Verse 2]
[G]You drew an island [D]there on the glass
[Em]I watched the lights of the [C]fishing boats pass
[G]We pulled over [D]north of the bay
[Em]Turned the engine off and [C]started to play

[Chorus]
[C]Stay with me [G]out on the line
[D]One slow mile at a [Em]time
[C]Under the stars and the [G]radio glow
[D]We have a long way to [G]go`},
      {title:'Windows at Midnight', bpm:78, groove:'Lo-Fi', chords:'reed', bass:'sub',
       source:`[Verse]
[Am7]Windows at midnight, a [Fmaj7]kettle of tea
[Cmaj7]Each little square holds a [G]story for me
[Am7]A painter in blue, a [Fmaj7]dancer in red
[Cmaj7]The moon on the sill and the [G]city in bed

[Chorus x2]
[Fmaj7]Leave one light [C]burning
[Dm7]Burning for [Am7]me
[Fmaj7]When the wheels stop [C]turning
[G]That's where I'll [Am7]be`},
      {title:'Paper Boats', bpm:104, groove:'Funk', chords:'pluck', style:'Strum', line:'Pocket',
       source:`[Verse]
[D]Fold this page along the [A]line
[Bm]Make a sail of [G]yours and mine
[D]Send it where the [A]river runs
[Bm]Past the bridge and [G]through the sun

[Chorus x2]
[G]Paper boats on a [D]rolling tide
[A]Side by [Bm]side
[G]All the way to the [A]other [D]side`},
      {title:'Morning Song', bpm:72, groove:'Worship', chords:'grand', meter:'6/8', style:'Arp',
       source:`[Verse]
[C]Morning spills [G/B]over the hill
[Am]Every house [F]quiet and still
[C]Here in the [G/B]gentle light
[Am]Hope makes a [F]home in the quiet

[Chorus x2]
[F]Rise, [C]rise
[G]Open your [Am]eyes
[F]All of the [C]valley is [G]turning to [C]gold`}
    ]});
  }
  // Compare revisions to avoid overwriting edits from another stage tab.
  function openLibrary(store) {
    let last, state, issue = '';
    try {
      last = store.getItem(storage);
      if (last !== null) {
        const data = JSON.parse(last);
        if (!data.lists?.length) throw Error();
        state = {lists:data.lists.map(makeSet),index:n(data.index,0,data.lists.length-1,0)};
      }
    } catch { issue = 'Storage unavailable. Export a backup before closing.'; }
    state ||= {lists:[examples()],index:0};
    function save() {
      if (issue) return issue;
      try {
        const next = JSON.stringify(state);
        if (last !== store.getItem(storage))
          return 'Another tab changed the library. Export your edits before reloading.';
        store.setItem(storage, next);
        last = next;
        return '';
      } catch { return 'Browser storage full or blocked. Export your setlist before closing.'; }
    }
    return {state,save};
  }
  globalThis.SongLibrary = {
    openLibrary,makeSong,makeSet,backup,restore,voices,lows,themes,meters,genres,applyGenre,starterChart,
    choices,feelChoices,feelRules
  };
})();
