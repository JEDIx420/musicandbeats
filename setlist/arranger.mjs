// Keep the import draft separate from every saved set, including its song objects.
export function draftTracks(rows, offset = 0) {
  if (!rows.length) throw Error('No songs found. Check the chart.');
  if (rows.length + offset > SongLibrary.maxSongs) throw Error('A set holds up to '+SongLibrary.maxSongs+' songs. Split this into smaller sets.');
  return rows.map((r,i) => {
    const song=SongLibrary.makeSong(r,offset+i);
    const style=r.genre || 'worship-band';
    return SongLibrary.applyGenre(song,style,{tempo:!Number.isInteger(r.bpm)});
  });
}

export function spliceSong(set, from, to) {
  const rows=set.songs;
  if(!Number.isInteger(from)||!Number.isInteger(to)||!rows[from]||!rows[to]||from===to)return;
  const active=rows[set.selected];
  rows.splice(to,0,rows.splice(from,1)[0]);
  set.selected=rows.indexOf(active);
}

const roots='C C# D Eb E F F# G Ab A Bb B'.split(' ');
const classes={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
export function progression(key, style=0) {
  const m=/^([A-G])([#♯b♭]?)(m?)$/.exec(key);
  if(!m)return [];
  const tonic=classes[m[1]]+(['#','♯'].includes(m[2])?1:m[2]?-1:0);
  const changes=m[3] ? [[0,8,3,10],[0,10,8,10],[0,5,10,3]] : [[0,7,9,5],[0,5,0,7],[9,5,0,7]];
  return changes[style].map(n=>(n===0?m[1]+m[2]:roots[(12+tonic+n)%12])+((m[3]?[0,5,7]:[2,4,9]).includes(n)?'m':''));
}

export function starter(song, key, style, sections=[]) {
  const pattern=progression(key,style);
  if(!pattern.length)throw Error('Choose a key such as G, E or Am.');
  const source=SongLibrary.starterChart(song.source,pattern,song.meter);
  const alternateSource=SongLibrary.starterChart(song.alternateSource,pattern,song.meter);
  if(source===song.source && alternateSource===song.alternateSource)throw Error('Add a chord before a word in the chart.');
  const arranged=SongLibrary.makeSong({...song,key,starter:true,source,alternateSource,
    durations:source===song.source?song.durations:{},
    alternateDurations:alternateSource===song.alternateSource?song.alternateDurations:{}});
  // A drums-only arrangement may explicitly silence both pitched parts in
  // every section. Adding chords must be audible. Keep intentional dropouts.
  if(sections.length && arranged.feel?.length &&
      StageTransport.sectionFeel(sections,arranged.feel).every(r=>r.chords==='Off'&&r.bass==='Off')){
    arranged.feel=arranged.feel.filter(rule=>{
      if(rule.chords==='Off')delete rule.chords;
      if(rule.bass==='Off')delete rule.bass;
      return Object.keys(rule).some(k=>k!=='section'&&k!=='occurrence');
    });
  }
  return arranged;
}
