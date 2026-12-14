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
  function pick(value, options, fallback) {
    return options.includes(value) ? value : fallback;
  }
  const n = (v,min,max,d) => Number.isInteger(v) && v >= min && v <= max ? v : d;
  function makeSong(row, i = 0) {
    if (!row || typeof row.source !== 'string' || row.source.length > 100000)
      throw Error('Choose a chart with under 100,000 characters per song.');
    const durations = {};
    for (const [k,v] of Object.entries(row.durations || {}))
      if (/^\d{1,5}$/.test(k) && n(v,1,64,0)) durations[k] = v;
    const levels = {}, muted = {};
    for (const part of partNames) {
      levels[part] = n(row.levels?.[part],0,100,defaults[part]);
      muted[part] = row.muted?.[part] === true;
    }
    return {
      title: String(row.title || '').trim().slice(0,120) || 'Song ' + (i + 1),
      source: row.source.replace(/\r\n?/g,'\n').trimEnd(),
      bpm:n(row.bpm,30,240,88), meter:pick(row.meter,meters,'4/4'),
      capo:n(row.capo,0,11,0), transpose:n(row.transpose,-12,12,0),
      intro:n(row.intro,0,8,2), outro:n(row.outro,0,8,2),
      beatsPerChord:n(row.beatsPerChord,0,32,0), countIn:n(row.countIn,0,4,1),
      groove:pick(row.groove,Object.keys(grooves),'Worship'),
      chords:pick(row.chords,voices.map(v=>v.id),'velvet'),
      bass:pick(row.bass,lows.map(v=>v.id),'pick'),
      style:pick(row.style,styles,'Sustain'), line:pick(row.line,Object.keys(lines),'Roots'),
      tone:n(row.tone,0,100,74), space:n(row.space,0,100,26), swing:n(row.swing,0,100,0),
      theme:pick(row.theme,themes,themes[i%themes.length]), durations, levels, muted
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
  globalThis.SongLibrary = {openLibrary,makeSong,makeSet,backup,restore,voices,lows,themes,meters};
})();
