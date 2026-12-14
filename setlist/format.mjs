// The arrangement format describes musical choices. A setlist backup remains
// a complete snapshot of the player's state, including legacy custom mixes.
const format = 'musicandbeats.arrangement';
const fields = ['format','version','name','songs','continuous','selected'];
const ranges = {
  bpm:[30,240], intro:[0,8], outro:[0,8], countIn:[0,4], beatsPerChord:[0,32],
  capo:[0,11], transpose:[-12,12], tone:[0,100], space:[0,100], swing:[0,100]
};
const lengths = {title:120, source:100000, key:32, alternateSource:100000, alternateLabel:48};
const flags = ['starter','alternateActive'];
const parts = ['drums','chords','bass'];

function object(value, path, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error(path+' must be an object.');
  if (allowed) for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw Error(path+'.'+key.slice(0,48)+' is not a supported field.');
  }
}
function string(value, path, max, required) {
  if (typeof value !== 'string' || (required && !value.trim()) || value.length > max)
    throw Error(path+' must be '+(required?'non-empty ':'')+'text up to '+max+' characters.');
}
function integer(value, path, min, max) {
  if (!Number.isInteger(value) || value < min || value > max)
    throw Error(path+' must be a whole number from '+min+' to '+max+'.');
}
function boolean(value, path) {
  if (typeof value !== 'boolean') throw Error(path+' must be true or false.');
}

function checkChart(song, path, alternate) {
  const source = alternate ? 'alternateSource' : 'source';
  const durations = alternate ? 'alternateDurations' : 'durations';
  const chart = Charts.compile(song[source], {...song, durations:song[durations], rhythmOnly:true});
  if (!chart.beats || chart.beats > 100000)
    throw Error(path+'.'+source+' needs a playable chart. '+(chart.warnings[0] || 'Check the lyrics and song length.'));
  if (song[durations]) {
    const ids = new Set(chart.events.map(e=>e.id));
    for (const key of Object.keys(song[durations])) {
      if (!ids.has(+key)) throw Error(path+'.'+durations+'.'+key+' has no matching chord or line. Check the timing.');
    }
  }
  return chart;
}

// Section names are the ones the player actually traverses, after reprises,
// abbreviated repeats and generated introductions and endings are expanded.
export function validateSongFeel(song, path='song', chart) {
  if (song.feel === undefined) return;
  const rules = SongLibrary.feelRules(song.feel,song.meter || '4/4',path+'.feel');
  if (!rules.length) return;
  chart ||= checkChart(song,path,song.alternateActive);
  const counts = new Map();
  for (const section of chart.sections) {
    const key = section.name.trim().toLowerCase();
    counts.set(key,(counts.get(key) || 0)+1);
  }
  for (const [i,rule] of rules.entries()) {
    const at = path+'.feel['+i+']';
    const n = counts.get(rule.section.toLowerCase());
    if (!n) {
      const names = [...new Set(chart.sections.map(s=>s.name))].slice(0,10);
      throw Error(at+'.section “'+rule.section+'” is missing from the chart. Available sections include '+names.join(', ')+'.');
    }
    if (rule.occurrence > n)
      throw Error(at+'.occurrence exceeds the '+n+' appearance'+(n===1?'':'s')+' of “'+rule.section+'”.');
  }
}

function preset(genre, index) {
  const base = SongLibrary.makeSong({source:''},index);
  return genre ? SongLibrary.applyGenre(base,genre,{tempo:true}) : base;
}

function arrangementSong(row, i, review) {
  const path = 'songs['+i+']';
  const {choices} = SongLibrary;
  object(row,path,[...Object.keys(ranges),...Object.keys(lengths),...Object.keys(choices),
    ...flags,'feel','levels','muted','durations','alternateDurations']);
  for (const [key,max] of Object.entries(lengths)) {
    const required = key === 'title' || key === 'source';
    if (required || Object.hasOwn(row,key)) string(row[key],path+'.'+key,max,required);
  }
  for (const [key,range] of Object.entries(ranges))
    if (Object.hasOwn(row,key)) integer(row[key],path+'.'+key,...range);
  for (const key of flags)
    if (Object.hasOwn(row,key)) boolean(row[key],path+'.'+key);
  for (const [key,options] of Object.entries(choices)) {
    if (key === 'genre' && row.genre === '') continue;
    if (Object.hasOwn(row,key) && !options.includes(row[key]))
      throw Error(path+'.'+key+' must be one of '+options.join(', ')+'.');
  }
  for (const key of ['levels','muted']) {
    if (!Object.hasOwn(row,key)) continue;
    object(row[key],path+'.'+key,parts);
    for (const [part,value] of Object.entries(row[key])) {
      const field = path+'.'+key+'.'+part;
      if (key === 'levels') integer(value,field,0,100);
      else boolean(value,field);
    }
  }
  for (const key of ['durations','alternateDurations']) {
    if (!Object.hasOwn(row,key)) continue;
    object(row[key],path+'.'+key);
    for (const [id,value] of Object.entries(row[key])) {
      if (!/^(?:0|[1-9]\d{0,4})$/.test(id)) throw Error(path+'.'+key+' needs zero-based timing IDs.');
      integer(value,path+'.'+key+'.'+id,1,64);
    }
  }
  if (!row.alternateSource?.trim() && (row.alternateActive || Object.keys(row.alternateDurations || {}).length))
    throw Error(path+'.alternateSource is missing. Provide the alternate chart or remove its settings.');

  // Apply the genre first. Overlays must be able to target just one fader.
  const base = preset(row.genre,i);
  const song = {...base, ...row, levels:{...base.levels,...row.levels}};
  const primary = checkChart(song,path,false);
  const alternate = song.alternateSource.trim() && checkChart(song,path,true);
  const active = song.alternateActive ? alternate : primary;
  if (review && song.feel !== undefined) {
    // Only section references can be resolved by the musician. Validate
    // every other setting before offering to move an instruction.
    song.feel = SongLibrary.feelRules(song.feel,song.meter,path+'.feel');
    review[i] = active.sections.map(s=>s.name);
  } else validateSongFeel(song,path,active);
  return song;
}

// Both file types pass through the same new-set flow. Check the count before
// normalizing songs so a longer set is never silently trimmed to fit.
function checkSongCount(songs) {
  const {maxSongs} = SongLibrary;
  if (!Array.isArray(songs) || !songs.length)
    throw Error('Include 1 to '+maxSongs+' songs in the songs array.');
  if (songs.length > maxSongs)
    throw Error('This file has '+songs.length+' songs. Split it into setlists of up to '+maxSongs+' songs each.');
}

function decode(text,review) {
  if (typeof text !== 'string' || !text.trim()) throw Error('Choose an arrangement file or paste its JSON.');
  if (text.length > 24 * 1024 * 1024) throw Error('Choose a JSON file under 24 MB.');
  let json = text.trim();
  // Accept a single fenced response from a chat tool. Never evaluate input
  // or extract an arbitrary object from a longer message.
  if (json.startsWith('```') && json.endsWith('```'))
    json = json.slice(3,-3).replace(/^json/i,'').trim();
  let data;
  try { data = JSON.parse(json); }
  catch (error) {
    const location = error.message.match(/line \d+ column \d+|position \d+/i)?.[0];
    throw Error('Invalid JSON'+(location?' at '+location:'')+'. Paste one complete object without extra commentary.');
  }
  object(data,'Arrangement');
  if (data.format === 'musicandbeats.setlist') {
    if (data.version !== 1) throw Error('Unsupported setlist backup version. Choose a version 1 backup.');
    // A backup can contain two lyric versions with different headings.
    // Preserve every rule so the musician can select the matching version
    // or revise the section names during review, before saving.
    checkSongCount(data.setlist?.songs);
    try { return SongLibrary.restore(json); }
    catch (error) { throw Error('Invalid setlist backup. '+error.message); }
  }
  if (data.format !== format) throw Error('Set format to “'+format+'” or choose a Music & Beats setlist backup.');
  if (data.version !== 1) throw Error('Set version to 1 for Music & Beats arrangements.');
  object(data,'Arrangement',fields);
  string(data.name,'name',80,true);
  checkSongCount(data.songs);
  if (Object.hasOwn(data,'selected')) integer(data.selected,'selected',0,data.songs.length-1);
  if (Object.hasOwn(data,'continuous')) boolean(data.continuous,'continuous');
  return SongLibrary.makeSet({...data,songs:data.songs.map((s,i)=>arrangementSong(s,i,review))});
}

export function readArrangement(text) {
  return decode(text);
}

const headingKey = name => name.normalize('NFC').trim().toLowerCase()
  .replace(/^\[(.+)\]$/,'$1').replace(/[\s_\-‐‑–—/]+/gu,' ').trim();

// The strict reader above is also used outside the UI. Only the interactive
// importer can ask where a genuinely unmatched rule belongs. Never infer a
// final chorus from a title, or overwrite a different instruction.
export function reviewArrangement(text) {
  const order=[];
  const set=decode(text,order);
  const pending=[];
  order.forEach((names,index)=>{
    const song=set.songs[index], groups=new Map();
    for(const name of names){
      const key=name.toLowerCase();
      if(!groups.has(key))groups.set(key,{name,count:0});
      groups.get(key).count++;
    }
    const taken=(name,pass)=>song.feel.some(r=>r.section.toLowerCase()===name.toLowerCase() && r.occurrence===pass);
    for(const rule of song.feel){
      const exact=groups.get(rule.section.toLowerCase());
      if(exact && (rule.occurrence||1)<=exact.count)continue;
      if(!exact){
        const key=headingKey(rule.section);
        const matches=[...groups.values()].filter(g=>headingKey(g.name)===key);
        if(matches.length===1 && (rule.occurrence||1)<=matches[0].count && !taken(matches[0].name,rule.occurrence)){
          rule.section=matches[0].name;
          continue;
        }
      }
      pending.push({index,rule,groups,taken});
    }
  });
  let cursor=0, targets=[];
  function next(){
    if(cursor===pending.length)return {set};
    const {index,rule,groups,taken}=pending[cursor];
    targets=[];
    for(const {name,count} of groups.values()){
      if(!taken(name,undefined))targets.push({name,label:count===1?name:name+' · all'});
      if(count>1)for(let n=1;n<=count;n++){
        if(!taken(name,n))targets.push({name,occurrence:n,label:name+' · '+n});
      }
    }
    return {song:set.songs[index].title,number:index+1,rule,targets,step:cursor+1,total:pending.length};
  }
  function resolve(id){
    const {index,rule}=pending[cursor];
    const song=set.songs[index];
    if(id==='skip')song.feel.splice(song.feel.indexOf(rule),1);
    else {
      const target=targets[id];
      if(!target)throw Error('Choose an available section.');
      rule.section=target.name;
      if(target.occurrence)rule.occurrence=target.occurrence;
      else delete rule.occurrence;
    }
    cursor++;
    return next();
  }
  return {next,resolve};
}

export function writeArrangement(input) {
  const set = SongLibrary.makeSet(input);
  // Omit inherited patch and mix values so changing a genre in a copied
  // arrangement has an audible effect. Retain every manual override.
  const songs = set.songs.map((song,i) => {
    const base = preset(song.genre,i);
    const out = {title:song.title, source:song.source, bpm:song.bpm, meter:song.meter,
      intro:song.intro, outro:song.outro, countIn:song.countIn};
    if (song.genre) out.genre = song.genre;
    for (const [key,value] of Object.entries(song)) {
      if (Object.hasOwn(out,key)) continue;
      if (key === 'levels' || key === 'muted') {
        const entries = Object.entries(value).filter(([part,v])=>base[key][part] !== v);
        if (entries.length) out[key] = Object.fromEntries(entries);
      } else if (key === 'durations' || key === 'alternateDurations') {
        if (Object.keys(value).length) out[key] = value;
      } else if (value !== base[key]) out[key] = value;
    }
    return out;
  });
  return JSON.stringify({format, version:1, name:set.name, continuous:set.continuous, selected:set.selected, songs},null,2);
}

export function exampleArrangement() {
  return JSON.stringify({
    format, version:1, name:'Sunday rehearsal', songs:[{
      title:'Morning Light', genre:'worship-band', key:'G', bpm:78, meter:'4/4', intro:2, outro:4,
      source:'[Verse]\n[G]Blue on the windows, [D/F#]gold on the floor\n[Em]One little candle, [C]one open door\n\n[Chorus]\n[C]Morning light, come [G]through\n[Em]Paint the rafters [D]new\n\n[Bridge]\n[Am:2]Every [G/B:2]voice, [C]every room\n[D]Wake and sing\n\n[Chorus]',
      feel:[
        {section:'Intro',energy:32,endEnergy:55,drums:'Off',bass:'Off',chords:'pad',style:'Sustain',riff:'Cascade'},
        {section:'Verse',energy:58,endEnergy:75,drums:'Light',fill:true},
        {section:'Chorus',energy:85,drums:'Full',groove:'Anthem',line:'Drive',style:'Flow',riff:'Answer'},
        {section:'Bridge',energy:50,endEnergy:90,drums:'Light',fill:true,style:'Flow',riff:'Climb'},
        {section:'Chorus',occurrence:2,energy:100,groove:'Praise',chords:'swell',style:'Sustain'},
        {section:'Outro',energy:74,endEnergy:24,drums:'Off',style:'Sustain',bass:'Off'}
      ]
    }]
  },null,2);
}
