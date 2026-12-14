import './session-samples.js';
import {createHub} from './hub.mjs';
import {createEditor} from './editor.mjs';
import {writeArrangement,validateSongFeel} from './format.mjs';
import {sectionMap} from './feel.mjs';
// Separate DOM, controls and transport. The Studio retains its unsaved jam.
const paths = {
  wave:'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4',
  copy:'M9 8h11v13H9zM5 16H3V3h11v2',
  shield:'M12 3 4 6v6q0 5 8 9 8-4 8-9V6ZM8 12l3 3 5-6',
  json:'M9 3H7q-2 0-2 3v3l-3 3 3 3v3q0 3 2 3h2M15 3h2q2 0 2 3v3l3 3-3 3v3q0 3-2 3h-2',
  list:'M3 5h18M3 11h11M3 17h8M17 12v9l5-4.5Z',
  back:'m14 6-6 6 6 6', down:'m6 9 6 6 6-6', next:'M5 4v16l12-8ZM20 4v16', prev:'M19 4v16L7 12ZM4 4v16',
  up:'m6 15 6-6 6 6', play:'M6 4v16l14-8Z', pause:'M6 4h4v16H6ZM14 4h4v16h-4Z',
  stop:'M5 5h14v14H5Z', loop:'M20 10V8a3 3 0 0 0-3-3H5m4-3L5 5l4 4M4 14v2a3 3 0 0 0 3 3h12m-4-4 4 4-4 3',
  upload:'M12 16V3m-6 6 6-6 6 6M4 15v5h16v-5', save:'M12 3v13m-6-6 6 6 6-6M4 16v5h16v-5',
  plus:'M5 12h14M12 5v14', minus:'M5 12h14', x:'M5 5l14 14M19 5 5 19', check:'m4 12 5 5L20 6',
  pencil:'m4 16 12-12q2-2 4 0t0 4L8 20l-5 1ZM14 6l4 4',
  full:'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', shrink:'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
  sound:'M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8M19 5q6 7 0 14',mute:'M3 9h4l5-5v16l-5-5H3ZM16 9l6 6M22 9l-6 6',
  mix:'M5 3v6m0 5v7m7-18v11m0 5v2m7-18v2m0 5v11M2 9h6v5H2Zm7 5h6v5H9Zm7-9h6v5h-6Z',
  more:'M5 12h.01m7 0h.01m7 0h.01', arrow:'m9 6 6 6-6 6', music:'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm12-2a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  follow:'M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM12 12h.01',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  lyrics:'M4 4h16v16H4ZM8 9h8m-8 5h5', metronome:'M4 20 10 4h4l6 16ZM12 16l8-13M5 16h14',
};
const ico = k => '<svg viewBox="0 0 24 24" aria-hidden="true" class="i-'+k+'"><path d="'+paths[k]+'"/></svg>';
const esc = s => String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const btn = (id, k, title, label='', cls='') => '<button type="button" data-act="'+id+'" class="'+cls+
  '" aria-label="'+esc(title)+'" title="'+esc(title)+'">'+(k?ico(k):'')+(label?'<span>'+esc(label)+'</span>':'')+'</button>';
const two = n => String(n).padStart(2,'0');
const clock = secs => Math.floor(secs/60)+':'+two(Math.floor(secs%60));
const clamp = (n,min,max) => Math.min(max,Math.max(min,n));
const pretty = n => (n||'N.C.').replaceAll('#','♯').replace(/([A-G])b/g,'$1♭');
const bar = meter => meter==='6/8'?2:meter==='3/4'?3:4;
const language = text => /[\u0D00-\u0D7F]/u.test(text)?' lang="ml"':'';
const syllables = typeof Intl.Segmenter==='function' ? new Intl.Segmenter('ml') : null;
const compile = item => Charts.compile(item.alternateActive ? item.alternateSource : item.source,{
  ...item, beatsPerChord:item.beatsPerChord||bar(item.meter),
  durations:item.alternateActive ? item.alternateDurations : item.durations, rhythmOnly:true
});
const getName = id => instruments.find(v=>v.id===id)?.name;
const parts = {drums:'Drums',chords:'Chords',bass:'Bass'};
const on = (node, val) => node.setAttribute('aria-pressed',String(!!val));
const labelButton = (node, text) => { node.title=text; node.setAttribute('aria-label',text); };
const fileName = s => s.replace(/[^\p{L}\p{N} -]+/gu,'').trim().slice(0,76)||'Setlist';
function download(name, bytes, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes],{type}));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=> URL.revokeObjectURL(a.href),60000);
}
const logo='<div class="logo"><i><b></b><b></b><b></b><b></b><b></b></i>music&amp;beats</div>';
const chrome = `
<section class="hub" hidden></section>
<div class="deck" hidden>
  <header>
    ${logo}
    ${btn('home','back','Back to Setlists','Setlists','return')}
    <div class="grill"></div>
    <button class="saved" data-act="saved"></button>
    ${btn('new','plus','New setlist','New setlist','mint new-set')}
    ${btn('export','save','Export setlist or WAV','Export','export')}
  </header>
  <div class="desk">
    <div class="scrim" data-act="drawer"></div>
    <aside>
      <div class="listhead">
        <button class="listname" data-act="library" aria-label="My setlists"><em>Setlist</em><b></b>${ico('down')}</button>
        ${btn('manage','pencil','Edit setlist','Edit setlist','edit-set')}${btn('drawer','x','Close songs','','mobile')}
      </div>
      <nav class="songs" aria-label="Songs"></nav>
      <div class="addrow">${btn('add','plus','Add songs','Add songs')}<small></small></div>
      <div class="bandhead"><em>Backing band</em>${btn('mix','mix','Mixer','Mix')}</div>
      <div class="band"></div>
    </aside>
    <main>
      <div class="hero">
        <button class="input-status" data-act="disconnect" hidden></button>
        <canvas aria-hidden="true"></canvas>
        <div class="info"><em></em><h1></h1><div class="song-info">
          ${btn('genre','music','Choose genre','Genre','genre-tag')}
          <div class="meta"></div>
          ${btn('language',null,'Switch lyric language','Lyrics','language-tag')}
        </div></div>
        <div class="hero-actions">
          ${btn('drawer','list','Show setlist','Songs','mobile')}
          ${btn('manage','pencil','Edit setlist','Edit setlist','mobile edit-order')}
          ${btn('edit','pencil','Edit song','Edit song','edit')}
          ${btn('size',null,'Lyric size','Aa')}
          ${btn('follow','follow','Follow playback')}
          ${btn('focus','full','Stage view','Stage','focus')}
        </div>
      </div>
      <nav class="sections" aria-label="Jump to section"></nav>
      <div class="sheet" tabindex="0" aria-label="Lyrics and chords"></div>
    </main>
  </div>
  <footer>
    <div class="lcd"><div><em>Now</em><strong></strong><div class="leds"></div></div><div><em>Next</em><b></b></div></div>
    <div class="transport">
      ${btn('prev','prev','Previous song')}${btn('stop','stop','Stop and rewind')}
      ${btn('play','play','Play','Play','orange')}${btn('next','next','Next song')}
    </div>
    <div class="timeline"><div><small class="time">0:00</small><b></b><small class="total">0:00</small></div>
      <input type="range" min="0" value="0" step="1" aria-label="Song position">
    </div>
    <div class="tempo">${btn('slower','minus','Slower')}<label><input aria-label="Tempo in BPM" inputmode="numeric" type="number" min="30" max="240"><em>BPM</em></label>${btn('faster','plus','Faster')}</div>
    ${btn('loop','loop','Loop section')}${btn('band','mix','Backing band','','mobile')}
  </footer>
</div>
<dialog aria-labelledby="modal-heading"></dialog>
<div class="toast" role="status" hidden></div>`;

export async function mount() {
  const host=document.createElement('section');
  host.id='stage';
  host.hidden=true;
  host.setAttribute('aria-label','Music and Beats Setlists');
  document.body.append(host);
  const root=host.attachShadow({mode:'open'});
  root.innerHTML=chrome;
  const css=document.createElement('link');
  css.rel='stylesheet';
  css.href=new URL('stage.css',import.meta.url).href;
  await new Promise((resolve,reject)=>{css.onload=resolve;css.onerror=reject;root.prepend(css);});
  const q=sel=>root.querySelector(sel), all=sel=>[...root.querySelectorAll(sel)];
  const control=k=>deck.querySelector('[data-act="'+k+'"]');
  const deck=q('.deck'), modal=q('dialog'), sheet=q('.sheet'), slider=q('.timeline input');
  const {openLibrary,makeSet,backup,voices,lows,themes,meters,choices}=SongLibrary;
  let store;
  try {store=window.localStorage;} catch {}
  const library=openLibrary(store), db=library.state;
  const hubElement=q('.hub');
  const hub=createHub(hubElement,{btn,esc,ico,logo,db});
  let list, item, chart, charts, activeLine, activeChord, activeSection, trackMap=[], looping=false;
  let follow=true, scale=1, toastTimer, issues='', raf, lastFrame=0, wake;
  let rendering=false;
  const engine=new StageTransport(cue,ended,e=>{notify(e?.message||'Audio unavailable. Try again.');drawTransport();});
  function notify(message) {
    const box=q('.toast');
    box.hidden=false;
    box.textContent=message;
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>box.hidden=true,3800);
  }
  function save() {
    const result=library.save();
    if(result && result!==issues) notify(result);
    issues=result;
    q('.saved').classList.toggle('warning',!!issues);
    q('.saved').innerHTML=issues?'Export to save':ico('check')+'Saved here';
    q('.saved').title=issues||'Saved in this browser';
  }
  // Keep any active Studio monitors available, with a visible off switch even in Stage view.
  function showInput(){
    const status=deck.hidden?q('.hub-monitor'):control('disconnect');
    if(!status)return;
    const active=liveKinds.filter(k=>strips[k].node);
    status.hidden=!active.length && !pendingInput;
    if(status.hidden)return;
    status.textContent=pendingInput?'Input pending · Cancel':
      active.map(k=>liveNames[k]+(strips[k].monitor&&!strips[k].muted?' monitor':' in')).join(' / ')+' · Disconnect';
  }
  new MutationObserver(showInput).observe(document.querySelector('#live-notice'),{childList:true,attributes:true});
  function frame(t) {
    if(host.hidden)return;
    if(t-lastFrame>100 && !matchMedia('(prefers-reduced-motion: reduce)').matches && !modal.open) {
      paint(t/1000);
      lastFrame=t;
    }
    raf=requestAnimationFrame(frame);
  }
  function paint(t=0) {
    if(deck.hidden)return hub.paint(t);
    drawLandscape(q('.hero canvas'),item?.theme||'dusk',Math.floor(engine.position||0),t);
  }
  function paintCovers() {
    for(const c of all('.songs canvas')) if(c.clientWidth&&!c.widthSet) {
      drawLandscape(c,list.songs[+c.dataset.cover].theme);
      c.widthSet=true;
    }
  }
  function drawer(value) {
    deck.classList.toggle('drawer',value);
    if(value){paintCovers();scrollToCurrent();}
  }
  const resize=new ResizeObserver(()=>{if(!host.hidden){paint();paintCovers();if(follow)centerLine();}});
  resize.observe(sheet);
  function safeCompile(s) {
    try {
      const score=compile(s);
      if(score.beats>100000) throw Error('Song too long. Split it into smaller charts.');
      return score;
    } catch (e) {
      return {lines:[],sections:[],events:[],warnings:[e.message],beats:0};
    }
  }
  const length=(s,c)=>c.beats*60/s.bpm;
  const playable=score=>score?.beats>0 && (score.rhythmOnly || score.events.some(e=>e.chord));
  function openSet(index=db.index) {
    hubElement.hidden=true;
    deck.hidden=false;
    if(deck.classList.contains('stage-view'))focus();
    db.index=index;
    list=db.lists[index];
    charts=list.songs.map(safeCompile);
    selectSong(list.selected);
    showInput();
  }
  function selectSong(i, start=false) {
    if(i<0 || (i>=list.songs.length && i!==0))return;
    engine.stop();
    list.selected=i;
    item=list.songs[i];
    chart=charts[i];
    trackMap=item?.feel?.length?sectionMap(item,chart):[];
    looping=false;
    activeSection=activeLine=activeChord=null;
    follow=true;
    if(item && playable(chart))engine.load(chart,item);
    else if(deck.classList.contains('stage-view'))focus();
    drawer(false);
    paint();
    drawList();
    drawSheet();
    drawBand();
    drawTransport();
    cue(0);
    save();
    if(start && playable(chart))togglePlay();
  }
  function drawList() {
    control('add').hidden=list.songs.length>=SongLibrary.maxSongs;
    q('.listname b').textContent=list.name;
    q('.listname').title='My setlists · '+list.name;
    const songs=q('.songs');
    songs.innerHTML=list.songs.map((s,i)=>`<button data-act="song" data-id="${i}" aria-current="${i===list.selected}">
      <small>${two(i+1)}</small><canvas data-cover="${i}" aria-hidden="true"></canvas>
      <span><b>${esc(s.title)}</b><small>${playable(charts[i])?s.bpm+' BPM &nbsp;·&nbsp; '+(charts[i].rhythmOnly?'Drums only':s.meter):'Needs chords'}</small></span>
      <small class="duration">${clock(length(s,charts[i]))}</small>
    </button>`).join('')||'<p>Add a song with AI to begin.</p>';
    setDuration();
    paintCovers();
    scrollToCurrent();
  }
  function setDuration(){
    q('.addrow small').textContent=list.songs.length+' song'+(list.songs.length===1?'':'s')+
      ' · '+clock(list.songs.reduce((v,s,i)=>v+length(s,charts[i]),0));
  }
  function scrollToCurrent(){
    const current=q('.songs [aria-current=true]'), songs=q('.songs');
    if(current)songs.scrollTop=current.offsetTop - songs.clientHeight/2 + current.offsetHeight/2;
  }
  const activeParts=()=>chart?.rhythmOnly?['drums']:Object.keys(parts);
  function drawBand() {
    q('.band').innerHTML=item?activeParts().map(p=>`<div class="part ${p}" data-muted="${item.muted[p]}">
      ${btn('mute-'+p,item.muted[p]?'mute':'sound',(item.muted[p]?'Unmute ':'Mute ')+parts[p])}
      <button data-act="choose-${p}"><em>${parts[p]}</em><b>${esc(p==='drums'?item.groove:getName(item[p]))}</b>${ico('arrow')}</button>
    </div>`).join('')+(chart.rhythmOnly?btn('harmony','plus','Add chords','Add chords','add-harmony'):''):'';
    for(const id of ['mix','band','edit','focus','size','follow','slower','faster'])control(id).disabled=!item;
  }

  // A lyric line is composed of naturally wrapping words. Chords travel with
  // their syllable when the sheet reflows, including on a narrow music stand.
  function lineHTML(l,i) {
    const chords=chart.rhythmOnly ? [] : l.chords || [];
    if(chart.rhythmOnly && !l.text.trim()){
      const bars=(l.end-l.start)/bar(item.meter);
      return '<button class="phrase instrumental" data-act="line" data-id="'+i+'">'+esc(l.section)+' · '+bars+(bars===1?' bar':' bars')+'</button>';
    }
    const lang=language(l.text), segments=lang && syllables?.segment(l.text);
    // A chord just left of a word in a PDF should wrap with that word.
    const anchors=chords.map(c=>{
      let at=clamp(c.at||0,0,l.text.length);
      while(at<l.text.length && /\s/.test(l.text[at]))at++;
      if(segments && at<l.text.length)at=segments.containing(at)?.index??at;
      return at;
    });
    let out='', cursor=0;
    const token=(text,ch)=>'<span class="token'+(ch?' has-chord':'')+'">'+
      (ch?'<b data-beat="'+ch.start+'">'+esc(pretty(ch.label||ch.chord))+'</b>':'')+esc(text)+'</span>';
    if(!chords.length)out=esc(l.text);
    else {
      const words=(text,first)=>{
        const chunks=text.match(/\s+|[^\s]+/gu)||[''];
        return chunks.map((word,j)=>/^\s+$/.test(word) && !(first && j===0)?' ':token(word,!j?first:null)).join('');
      };
      for(let k=0;k<chords.length;k++){
        const c=chords[k], at=anchors[k];
        if(at>cursor)out+=words(l.text.slice(cursor,at));
        cursor=clamp(anchors[k+1]??l.text.length,at,l.text.length);
        out+=words(l.text.slice(at,cursor),c);
      }
      if(cursor<l.text.length)out+=words(l.text.slice(cursor));
    }
    return '<button class="phrase'+(!l.text.trim()?' instrumental':'')+(!chords.length?' lyric-only':'')+
      '"'+lang+' data-act="line" data-id="'+i+'"><span class="words">'+out+'</span></button>';
  }
  function showGenre(){
    const genre=control('genre'), language=control('language');
    genre.hidden=!item;
    language.hidden=!item?.alternateSource;
    if(!item)return;
    const style=SongLibrary.genres.find(v=>v.id===item.genre);
    genre.querySelector('span').textContent=style?.name||'Choose genre';
    language.querySelector('span').textContent=item.alternateActive?'Original':item.alternateLabel||'Alternate';
  }
  function backingText(){
    if(!item)return 'Your songbook, ready to play';
    const part=trackMap[chart.sections.indexOf(activeSection)]||trackMap[0];
    const patch=part?.rule.chords||item.chords;
    return [chart?.rhythmOnly?'Drums only':item.starter?'Starter chords':patch==='Off'?'No chords':getName(patch),
      part?.rhythm||item.groove,item.capo?'Capo '+item.capo:'',item.transpose?'Shift '+(item.transpose>0?'+':'')+item.transpose:''].filter(Boolean).join(' · ');
  }
  function drawSheet() {
    const valid=playable(chart);
    showGenre();
    deck.classList.toggle('empty',!item);
    q('.info em').textContent=item?'Track '+two(list.selected+1)+' / '+two(list.songs.length)+'  ·  '+item.meter:'Setlists';
    q('.info h1').textContent=item?.title||list.name;
    q('.info h1').title=item?.title||list.name;
    q('.meta').textContent=backingText();
    q('.sections').innerHTML=(chart?.sections||[]).map((s,i)=>
      '<button data-act="section" data-id="'+i+'">'+esc(trackMap[i]?.label||s.name)+'</button>').join('');
    const fragments=[];
    if(!item || !valid) {
      fragments.push('<div class="first"><b>'+(item?'Add chords to play this song':'Your first song')+'</b><p>'+
        (item?'Open the editor to place chords above the lyrics, or type them inline like [G]Home.':'Create a backing track with your AI assistant.')+
        '</p>'+(item?btn('edit','pencil','Edit song','Edit song','mint'):btn('add','plus','Add songs','Add songs','mint'))+'</div>');
    }
    if(valid && chart.warnings.length && !chart.rhythmOnly)fragments.push(btn('edit',null,'Check chart','Review chart · '+chart.warnings.length+' note'+(chart.warnings.length===1?'':'s'),'notice'));
    if(valid) {
      let section=-1;
      chart.lines.forEach((line,i)=>{
        if(chart.sections[section+1]?.start<=line.start){
          const s=chart.sections[++section];
          const mark=trackMap[section];
          fragments.push('<div class="section-heading"><em>'+esc(mark?.label||s.name)+'</em>'+
            (mark?.rule.section?'<small class="cue-note">'+esc(mark.rhythm)+' · '+mark.initial+(mark.initial===mark.final?'':' → '+mark.final)+'%</small>':'')+
            '<i></i><small>'+clock(s.start*60/item.bpm)+'</small></div>');
        }
        fragments.push(lineHTML(line,i));
      });
      fragments.push('<div class="end-mark">'+(list.songs[list.selected+1]?btn('next','next','Next song','Next · '+list.songs[list.selected+1].title):'End of set')+'</div>');
    }
    sheet.innerHTML=fragments.join('');
    sheet.scrollTop=0;
    activeLine=activeChord=activeSection=null;
    on(control('follow'),follow);
    control('play').disabled=control('stop').disabled=control('loop').disabled=slider.disabled=!valid;
    control('prev').disabled=list.selected===0;
    q('.transport [data-act=next]').disabled=list.selected+1>=list.songs.length;
    slider.max=Math.max(0,(chart?.beats||0)-1);
    q('.tempo input').disabled=!item;
    q('.tempo input').value=item?.bpm||88;
    q('.total').textContent=item?clock(length(item,chart)):'0:00';
    q('.leds').innerHTML='<i></i>'.repeat(bar(item?.meter));
  }
  function centerLine(force=false) {
    if (!activeLine || (!follow&&!force))return;
    const y=activeLine.offsetTop - sheet.clientHeight*.29;
    sheet.scrollTo({top:Math.max(0,y),behavior:engine.playing&&!matchMedia('(prefers-reduced-motion: reduce)').matches?'smooth':'instant'});
  }
  function cue(beat) {
    const events=chart?.events||[], current=Math.max(0,beat);
    const i=events.findIndex(e=>e.end>current), e=events[i];
    const section=chart?.sections.find(s=>s.start<=current && s.end>current);
    const line=e && q('.phrase[data-id="'+e.line+'"]');
    const note=e && q('b[data-beat="'+e.start+'"]');
    if(activeSection!==section) {
      activeSection=section;
      if(trackMap.length)q('.meta').textContent=backingText();
      const tabs=all('.sections button');
      tabs.forEach((b,j)=>{
        const selected=chart.sections[j]===section;
        on(b,selected);
        if(selected) {
          const nav=b.parentNode;
          if(b.offsetLeft<nav.scrollLeft || b.offsetLeft+b.offsetWidth>nav.scrollLeft+nav.clientWidth)
            nav.scrollLeft=b.offsetLeft-(nav.clientWidth-b.offsetWidth)/2;
        }
      });
    }
    if(activeLine!==line){
      activeLine?.classList.remove('current');
      line?.classList.add('current');
      activeLine=line;
      centerLine();
    }
    if(activeChord!==note){
      activeChord?.classList.remove('sounding');
      note?.classList.add('sounding');
      activeChord=note;
    }
    const name=n=>n?pretty(n.label || n.chord):'—';
    const measure=bar(item?.meter);
    q('.lcd strong').textContent=beat<0?String(-beat):chart?.rhythmOnly?'Beat '+(current%measure+1):name(e);
    q('.lcd strong').classList.toggle('long',q('.lcd strong').textContent.length>5);
    q('.lcd em').textContent=beat<0?'Count in':'Now';
    const next=looping && section && e?.end>=section.end ? events.find(v=>v.start===section.start) : e && events[i+1];
    q('.lcd b').textContent=chart?.rhythmOnly?'Drums':name(beat<0?e:next);
    q('.lcd b').classList.toggle('long',q('.lcd b').textContent.length>5);
    all('.leds i').forEach((dot,j)=>dot.classList.toggle('lit',j===((beat%measure)+measure)%measure));
    q('.timeline b').textContent=beat<0?'Count in':(section?.name||'')+(section?'  ·  Bar '+(Math.floor(current/measure)+1):'');
    q('.time').textContent=item?clock(current*60/item.bpm):'0:00';
    slider.value=current;
    slider.style.setProperty('--value',(current/Math.max(1,+slider.max))*100+'%');
    slider.setAttribute('aria-valuetext',q('.timeline b').textContent+' '+q('.time').textContent);
  }
  async function screenLock() {
    if(!engine.playing || host.hidden){await wake?.release().catch(()=>{});wake=null;return;}
    if(!wake || wake.released)try {
      wake=await navigator.wakeLock?.request('screen');
      if(!engine.playing || host.hidden)await wake?.release();
    }catch{}
  }
  function drawTransport(){
    const playing=engine.playing;
    const play=control('play');
    const label=playing?'Pause':'Play';
    play.innerHTML=ico(playing?'pause':'play')+'<span>'+label+'</span>';
    labelButton(play,label);
    on(control('loop'),looping);
    const preview=q('dialog [data-act=play]');
    if(preview)preview.innerHTML=ico(playing?'pause':'play')+label;
    deck.classList.toggle('playing',playing);
    screenLock();
  }
  function ended(){
    if(list.continuous && list.selected+1<list.songs.length && (!modal.open||q('dialog [data-act=play]'))){
      modal.close();
      selectSong(list.selected+1,true);
    }
    else {drawTransport();notify('Song complete');}
  }
  function togglePlay(){
    if(!playable(chart))return;
    if(engine.playing)engine.pause();
    else {follow=true;on(control('follow'),true);centerLine();engine.play();}
    drawTransport();
  }
  function stop(){
    looping=false;
    engine.stop();
    drawTransport();
  }
  function seek(beat) {
    if(!playable(chart))return;
    if(looping && (!activeSection || beat<activeSection.start || beat>=activeSection.end)) {
      engine.setLoop(null);
      looping=false;on(control('loop'),false);
    }
    follow=true;on(control('follow'),true);
    engine.seek(beat);
    cue(beat);
    centerLine();
  }
  function setBpm(bpm){
    if(!item)return;
    item.bpm=clamp(Math.round(+bpm||item.bpm),30,240);
    q('.tempo input').value=item.bpm;
    engine.update({bpm:item.bpm});
    q('.total').textContent=clock(length(item,chart));
    all('.section-heading small').forEach((e,i)=>e.textContent=clock(chart.sections[i].start*60/item.bpm));
    const row=q('.songs [aria-current=true]');
    if(row && playable(chart)) {
      row.querySelector('span small').textContent=item.bpm+' BPM  ·  '+(chart.rhythmOnly?'Drums only':item.meter);
      row.querySelector('.duration').textContent=q('.total').textContent;
    }
    setDuration();
    if(playable(chart))cue(Math.floor(engine.position));
    save();
  }
  function toggleFollow(){
    follow=!follow;on(control('follow'),follow);
    if(follow)centerLine();
  }
  function focus(){
    const active=deck.classList.toggle('stage-view');
    const b=control('focus');
    b.innerHTML=ico(active?'shrink':'full')+'<span>'+(active?'Exit':'Stage')+'</span>';
    labelButton(b,active?'Exit stage view':'Stage view');
    drawer(false);
    if(!active){paintCovers();scrollToCurrent();}
  }
  function modalView(title,body,foot='',cls='') {
    modal.className=cls;
    modal.innerHTML='<div class="dialog-head"><h2 id="modal-heading">'+esc(title)+'</h2>'+btn('close','x','Close')+
      '</div><div class="dialog-body">'+body+'</div>'+(foot?'<div class="dialog-foot">'+foot+'</div>':'');
    if(!modal.open)modal.showModal();
    q('.dialog-body').scrollTop=0;
  }
  const field=(label,id,value,attrs='')=>'<label class="field"><em>'+label+'</em><input id="'+id+'" value="'+esc(value)+'" '+attrs+'></label>';
  const number=(label,id,value,min,max)=>field(label,id,value,'type="number" min="'+min+'" max="'+max+'" step="1" inputmode="'+(min<0?'text':'numeric')+'"');
  const choice=(name,key,values,selected)=>'<div class="field"><em>'+name+'</em><div class="choices" role="group" aria-label="'+name+'">'+
    values.map(v=>'<button data-prop="'+key+'" data-value="'+esc(v)+'" aria-pressed="'+(v===selected)+'">'+esc(v)+'</button>').join('')+'</div></div>';
  const tip=s=>'<p class="tip">'+esc(s)+'</p>';
  function options(title,txt,buttons){
    modalView(title,tip(txt)+'<div class="menu">'+buttons.map(([a,k,n])=>btn(a,k,n,n)).join('')+'</div>');
  }
  function showHub(saved=false){
    if(engine.playing)engine.pause();
    screenLock();
    deck.hidden=true;
    hub.show(saved);
    showInput();
  }
  function enterPlayer(index){
    if(location.hash!=='#setlists/play')history.pushState(null,'','#setlists/play');
    openSet(index);
  }
  function removeList(){
    db.lists.splice(db.index,1);
    db.index=0;
    save();
    history.replaceState(null,'','#setlists/saved');
    showHub(true);
  }
  function bandMenu(){
    modalView('Backing band','<div class="band">'+q('.band').innerHTML+'</div>',btn('mix','mix','Open mixer','Mixer'));
  }
  function choose(part){
    const keys=part==='drums'?choices.groove:part==='chords'?voices:lows;
    const prop=part==='drums'?'groove':part;
    const extra=part==='chords'?choice('Playing style','style',choices.style,item.style):
      part==='bass'?choice('Bassline','line',choices.line,item.line):'';
    const steps=item.meter==='4/4'?16:12;
    const note=part==='drums'?'Gather is a warm half-time beat. Anthem adds syncopation. Praise brings an upbeat pulse.':
      part==='bass'?'Walk leads into each change. Drive follows the kick drum.':'Try Flow with Studio Grand for gentle movement over held chords.';
    modalView(parts[part],tip(note+(item.feel?.length?' Section settings in Feel take priority.':''))+extra+'<div class="patches '+part+'">'+keys.map((v,i)=>{
      const name=v.name||v;
      return '<button data-prop="'+prop+'" data-value="'+esc(v.id||v)+'" aria-pressed="'+((v.id||v)===item[prop])+'">'+
        (part==='drums'?'<div class="pattern">'+StageTransport.grooveSteps(v,item.meter).map(row=>'<div>'+Array.from({length:steps},(_,n)=>
          '<i class="'+(row.includes(n)?'hit':'')+'"></i>').join('')+'</div>').join('')+'</div>':'<canvas data-art="'+i+'"></canvas>')+
        '<b>'+esc(name)+'</b></button>';
    }).join('')+'</div>',btn('play',engine.playing?'pause':'play','Toggle playback',engine.playing?'Pause':'Play')+btn('close','check','Done','Done','mint'),'tones');
    all('[data-art]').forEach(c=>{
      const v=keys[c.dataset.art];
      drawPatchArt(c,part,+c.dataset.art,part==='chords'?'#92e4d1':'#ffbe72',v.id);
    });
  }
  function mix(){
    const range=(id,name,value)=>'<label class="fader"><b>'+name+'</b><input type="range" min="0" max="100" value="'+value+
      '" data-range="'+id+'"><output>'+value+'</output></label>';
    modalView('Mixer',activeParts().map(p=>'<div class="mix-row '+p+'">'+btn('mute-'+p,item.muted[p]?'mute':'sound',(item.muted[p]?'Unmute ':'Mute ')+parts[p])+
      range(p,parts[p],item.levels[p])+'</div>').join('')+'<hr>'+range('tone','Tone',item.tone)+range('space','Space',item.space)+range('swing','Swing',item.swing),
      btn('play',engine.playing?'pause':'play','Toggle playback',engine.playing?'Pause':'Play')+btn('close','check','Done','Done','mint'));
  }
  function update(p,v){
    item[p]=v;
    if(trackMap.length)trackMap=sectionMap(item,chart);
    if(['groove','chords','style','line','bass'].includes(p))item.genre='';
    showGenre();
    if(['groove','chords','bass'].includes(p))item.muted[p==='groove'?'drums':p]=false;
    engine.update({[p]:v,muted:item.muted});
    save();
    drawBand();
    q('.meta').textContent=backingText();
  }
  const editor=createEditor({
    modal, modalView, btn, ico, esc, two, pretty, tip, clock, field, number, choice, language,
    makeSet, themes, meters, safeCompile, playable, length,
    current:()=>list,
    pause:()=>{if(engine.playing)togglePlay();drawer(false);},
    commit:(set,fresh)=>{
      if(fresh)db.index=db.lists.push(set)-1;
      else db.lists[db.index]=set;
      enterPlayer(db.index);
      if(!issues)notify(set.name+' · '+set.songs.length+(set.songs.length===1?' song':' songs')+' saved');
    },
    removeList
  });
  function exportSet(){
    options('Export', 'Save a portable setlist with the charts, timing and backing settings for every song.',
      [['backup','save','Download setlist'],...(list.songs.length?[['arrangement','json','Arrangement JSON']]:[]),
       ...(playable(chart)?[['wav','music','Current song · WAV']]:[])]);
  }
  async function exportAudio(){
    if(rendering || !playable(chart))return;
    if(engine.playing)togglePlay();
    rendering=true;
    const name=fileName(item.title);
    modalView('Export audio',tip('Rendering the full song without the count-in. Keep this tab open.')+'<progress max="1" value="0"></progress>');
    const progress=q('progress');
    try {
      const wav=await engine.renderWav(f=>progress.value=f);
      if(progress.isConnected&&modal.open){
        download(name+'.wav',wav,'audio/wav');
        modal.close();notify('WAV ready');
      }
    } catch(e){if(progress.isConnected&&modal.open)modalView('Export audio',tip(e.message));}
    finally{rendering=false;}
  }
  const act={
    disconnect:()=>disconnectInputs(),
    studio:()=>{location.hash='';},
    home:()=>{location.hash='setlists';},
    library:()=>{modal.close();location.hash='setlists/saved';},
    drawer:()=>drawer(!deck.classList.contains('drawer')), focus,
    new:()=>editor.start('new'),manage:()=>editor.start('manage'),
    list:b=>{modal.close();enterPlayer(+b.dataset.id);},
    song:b=>{selectSong(+b.dataset.id);},
    prev:()=>selectSong(list.selected-1), next:()=>selectSong(list.selected+1),
    play:togglePlay,stop,
    section:b=>seek(chart.sections[+b.dataset.id].start),
    line:(b,t)=>seek(+(t.closest('[data-beat]')?.dataset.beat??chart.lines[+b.dataset.id].start)),
    loop:()=>{
      if(!activeSection)return;
      looping=!looping;
      engine.setLoop(looping?activeSection.start:null,activeSection.end);on(control('loop'),looping);
      cue(Math.floor(engine.position));
      notify(looping?'Looping '+activeSection.name:'Loop off');
    },
    slower:()=>setBpm(item.bpm-1), faster:()=>setBpm(item.bpm+1),
    size:()=>{scale=(scale+1)%4;deck.style.setProperty('--scale',[.83,1,1.2,1.42][scale]);centerLine();},
    follow:toggleFollow, mix, band:bandMenu,
    saved:()=>options(issues?'Back up your edits':'Saved on this device',issues||'Your setlists save automatically in this browser. Download a backup before clearing its data or changing devices.',
      [['library','list','My setlists'],['backup','save','Download setlist']]),
    close:()=>modal.close(),cancel:()=>modal.close(),
    restore:()=>editor.start('restore'),add:()=>editor.start('add'),
    edit:()=>editor.start('chart'),genre:()=>editor.start('genre'),
    harmony:()=>editor.start('harmony'),
    language:()=>{
      if(!item?.alternateSource)return;
      try{validateSongFeel({...item,alternateActive:!item.alternateActive});}
      catch{
        notify('This version has different sections. Match its headings in Chart or reset dynamics in Feel before switching.');
        return;
      }
      item.alternateActive=!item.alternateActive;
      openSet();
    },
    export:exportSet,
    backup:()=>{download(fileName(list.name)+'.setlist.json',backup(list),'application/json');modal.close();},
    arrangement:()=>{download(fileName(list.name)+'.arrangement.json',writeArrangement(list),'application/json');modal.close();},
    wav:exportAudio
  };
  root.addEventListener('click',e=>{
    const el=e.target.closest('[data-act],[data-prop]');
    if(!el)return;
    const {act:k,prop,value}=el.dataset;
    if(prop) {
      update(prop,value);
      for(const peer of el.parentElement.querySelectorAll('[data-prop]'))on(peer,peer===el);
    } else if(k.startsWith('choose-')) choose(k.slice(7));
    else if(k.startsWith('mute-')){
      const p=k.slice(5);
      item.muted[p]=!item.muted[p]; update('muted',item.muted);
      const b=q('dialog [data-act="'+k+'"]');
      if(b){
        b.innerHTML=ico(item.muted[p]?'mute':'sound');
        labelButton(b,(item.muted[p]?'Unmute ':'Mute ')+parts[p]);
        b.parentElement.dataset.muted=item.muted[p];
      }
    } else act[k]?.(el,e.target);
  });
  q('.tempo input').onchange=e=>setBpm(e.target.value);
  q('.tempo input').onkeydown=e=>{if(e.key==='Enter')e.target.blur();};
  slider.oninput=()=>seek(+slider.value);
  modal.oninput=e=>{
    const el=e.target,p=el.dataset.range;
    if(p) {
      el.nextElementSibling.textContent=el.value;
      if(Object.hasOwn(parts,p)) {
        item.levels[p]=+el.value;
        engine.update({levels:item.levels});
      } else {
        item[p]=+el.value;
        engine.update({[p]:+el.value});
      }
      save();
    }
  };

  function manual(){if(engine.playing && follow)toggleFollow();}
  sheet.addEventListener('wheel',manual,{passive:true});
  sheet.addEventListener('touchmove',manual,{passive:true});
  host.addEventListener('dragover',e=>{if(!modal.open)e.preventDefault();});
  host.addEventListener('drop',e=>e.preventDefault());
  document.addEventListener('keydown',e=>{
    if(host.hidden||modal.open||e.altKey||e.ctrlKey||e.metaKey||e.repeat)return;
    if(deck.hidden){
      if(e.key==='Escape' && location.hash==='#setlists/saved')location.hash='setlists';
      return;
    }
    const node=e.composedPath()[0];
    if(node.matches('input,textarea'))return;
    if(e.key==='Escape'){
      if(deck.classList.contains('drawer'))drawer(false);
      else if(deck.classList.contains('stage-view'))focus();
      else stop();
    }else if(e.key===' '){
      e.preventDefault();togglePlay();
    }else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();
      const j=chart?.sections.indexOf(activeSection)+(e.key==='ArrowLeft'?-1:1);
      if(chart?.sections[j])seek(chart.sections[j].start);
    }else if(e.key==='PageUp'||e.key==='PageDown'){
      e.preventDefault();selectSong(list.selected+(e.key==='PageUp'?-1:1));
    }
  });
  window.addEventListener('pagehide',()=>{if(!host.hidden){engine.pause();drawTransport();}});
  document.addEventListener('visibilitychange',()=>{
    if(host.hidden)return;
    if(document.hidden)editor.silence();
    if(document.hidden && engine.playing)engine.pause();
    drawTransport();
  });
  return {
    show(route='home'){
      if(modal.open){editor.silence();modal.close();}
      host.hidden=false;
      document.body.style.overflow='hidden';
      if(route==='play'&&db.lists[db.index])openSet();
      else {
        if(route==='play')history.replaceState(null,'','#setlists');
        showHub(route==='saved');
        if(route==='new'||route==='arrange')editor.start('new');
      }
      cancelAnimationFrame(raf);
      raf=requestAnimationFrame(frame);
    },
    hide(){
      editor.silence();
      modal.close();
      engine.pause();
      screenLock();
      cancelAnimationFrame(raf);
      host.hidden=true;
      document.body.style.overflow='';
    }
  };
}
