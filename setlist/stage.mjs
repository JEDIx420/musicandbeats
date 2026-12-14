// Separate DOM, controls and transport. The Studio retains its unsaved jam.
const paths = {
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
const compile = item => Charts.compile(item.source,{...item,beatsPerChord:item.beatsPerChord||bar(item.meter)});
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
const chrome = `
<div class="deck">
  <header>
    <div class="logo"><i><b></b><b></b><b></b><b></b><b></b></i>music&amp;beats</div>
    ${btn('studio','back','Return to Jam Studio','Studio','return')}
    <div class="grill"></div>
    <button class="saved" data-act="saved"></button>
    ${btn('import','upload','Import PDF or chart','Import PDF','mint')}
    ${btn('export','save','Export setlist or WAV','Export','export')}
  </header>
  <div class="desk">
    <div class="scrim" data-act="drawer"></div>
    <aside>
      <div class="listhead">
        <button class="listname" data-act="library" aria-label="My setlists"><em>Setlist</em><b></b>${ico('down')}</button>
        ${btn('manage','more','Organize setlist')}${btn('drawer','x','Close songs','','mobile')}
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
        <div class="info"><em></em><h1></h1><div class="meta"></div></div>
        <div class="hero-actions">
          ${btn('drawer','list','Show setlist','Songs','mobile')}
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
<input id="files" hidden type="file" accept=".pdf,.txt,.cho,.chopro,.chordpro,.pro,.json,application/pdf,text/plain">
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
  const control=k=>q('[data-act="'+k+'"]');
  const deck=q('.deck'), modal=q('dialog'), sheet=q('.sheet'), slider=q('.timeline input');
  const {openLibrary,makeSong,makeSet,backup,restore,voices,lows,themes,meters}=SongLibrary;
  let store;
  try {store=window.localStorage;} catch {}
  const library=openLibrary(store), db=library.state;
  let list, item, chart, charts, activeLine, activeChord, activeSection, looping=false;
  let follow=true, scale=1, toastTimer, issues='', raf, lastFrame=0, wake, loading=0;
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
    const status=control('disconnect');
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
  const playable=score=>score?.beats>0 && score.events.some(e=>e.chord);
  function openSet(index=db.index) {
    db.index=index;
    list=db.lists[index];
    charts=list.songs.map(safeCompile);
    selectSong(list.selected);
  }
  function selectSong(i, start=false) {
    if(i<0 || (i>=list.songs.length && i!==0))return;
    engine.stop();
    list.selected=i;
    item=list.songs[i];
    chart=charts[i];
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
    q('.listname b').textContent=list.name;
    q('.listname').title='My setlists · '+list.name;
    const songs=q('.songs');
    songs.innerHTML=list.songs.map((s,i)=>`<button data-act="song" data-id="${i}" aria-current="${i===list.selected}">
      <small>${two(i+1)}</small><canvas data-cover="${i}" aria-hidden="true"></canvas>
      <span><b>${esc(s.title)}</b><small>${playable(charts[i])?s.bpm+' BPM &nbsp;·&nbsp; '+s.meter:'Needs chords'}</small></span>
      <small class="duration">${clock(length(s,charts[i]))}</small>
    </button>`).join('')||'<p>Import a PDF or paste a chart to add your first song.</p>';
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
  function drawBand() {
    q('.band').innerHTML=item?Object.keys(parts).map(p=>`<div class="part ${p}" data-muted="${item.muted[p]}">
      ${btn('mute-'+p,item.muted[p]?'mute':'sound',(item.muted[p]?'Unmute ':'Mute ')+parts[p])}
      <button data-act="choose-${p}"><em>${parts[p]}</em><b>${esc(p==='drums'?item.groove:getName(item[p]))}</b>${ico('arrow')}</button>
    </div>`).join(''):'';
    for(const id of ['mix','band','edit','focus','size','follow','slower','faster'])control(id).disabled=!item;
  }

  // A lyric line is composed of naturally wrapping words. Chords travel with
  // their syllable when the sheet reflows, including on a narrow music stand.
  function lineHTML(l,i) {
    const chords=l.chords || [];
    // A chord just left of a word in a PDF should wrap with that word.
    const anchors=chords.map(c=>{
      let at=clamp(c.at||0,0,l.text.length);
      while(at<l.text.length && /\s/.test(l.text[at]))at++;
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
      '" data-act="line" data-id="'+i+'"><span class="words">'+out+'</span></button>';
  }
  function drawSheet() {
    const valid=playable(chart);
    deck.classList.toggle('empty',!item);
    q('.info em').textContent=item?'Track '+two(list.selected+1)+' / '+two(list.songs.length)+'  ·  '+item.meter:'Setlists';
    q('.info h1').textContent=item?.title||list.name;
    q('.info h1').title=item?.title||list.name;
    q('.meta').textContent=item?[item.groove,getName(item.chords),item.capo?'Capo '+item.capo:'',
      item.transpose?'Shift '+(item.transpose>0?'+':'')+item.transpose:''].filter(Boolean).join('  ·  '):'Your songbook, ready to play';
    q('.sections').innerHTML=(chart?.sections||[]).map((s,i)=>
      '<button data-act="section" data-id="'+i+'">'+esc(s.name)+'</button>').join('');
    const fragments=[];
    if(!item || !valid) {
      fragments.push('<div class="first"><b>'+(item?'Add chords to play this song':'Your first song')+'</b><p>'+
        (item?'Open the editor to place chords above the lyrics, or type them inline like [G]Home.':'Choose a PDF with selectable text or paste lyrics with chords.')+
        '</p>'+(item?btn('edit','pencil','Edit song','Edit song','mint'):btn('import','upload','Import a songbook','Import PDF','mint')+btn('paste','lyrics','Paste chords','Paste chart'))+'</div>');
    }
    if(valid && chart.warnings.length)fragments.push(btn('edit',null,'Check chart','Review chart · '+chart.warnings.length+' note'+(chart.warnings.length===1?'':'s'),'notice'));
    if(valid) {
      let section=-1;
      chart.lines.forEach((line,i)=>{
        if(chart.sections[section+1]?.start<=line.start){
          const s=chart.sections[++section];
          fragments.push('<div class="section-heading"><em>'+esc(s.name)+'</em><i></i><small>'+clock(s.start*60/item.bpm)+'</small></div>');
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
    q('.lcd strong').textContent=beat<0?String(-beat):name(e);
    q('.lcd strong').classList.toggle('long',name(e).length>5);
    q('.lcd em').textContent=beat<0?'Count in':'Now';
    const next=looping && section && e?.end>=section.end ? events.find(v=>v.start===section.start) : e && events[i+1];
    q('.lcd b').textContent=name(beat<0?e:next);
    q('.lcd b').classList.toggle('long',q('.lcd b').textContent.length>5);
    const measure=bar(item?.meter);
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
      row.querySelector('span small').textContent=item.bpm+' BPM  ·  '+item.meter;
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
  const lib=()=>{
    modalView('My setlists','<div class="menu">'+db.lists.map((l,i)=>'<button data-act="list" data-id="'+i+'">'+ico('list')+
      '<span>'+esc(l.name)+'</span><small>'+l.songs.length+' songs</small>'+(db.index===i?ico('check'):'')+'</button>').join('')+'</div>'+
      tip('Setlists live in this browser. Export a backup to move devices or protect your charts before clearing site data.'),
      btn('restore','upload','Restore backup','Restore')+btn('new','plus','New setlist','New setlist','mint'));
  };
  function newList(){
    modalView('New setlist',field('Setlist name','name','', 'maxlength="80" placeholder="Sunday evening"'),
      btn('library',null,'Back to setlists','Back')+btn('create','check','Create setlist','Create setlist','mint'));
    q('#name').focus();
  }
  function manage(){
    modalView('Organize setlist',field('Name','name',list.name,'maxlength="80"')+
      '<label class="toggle"><input type="checkbox" id="auto" '+(list.continuous?'checked':'')+'> Play the next song automatically</label>'+
      '<div class="order">'+list.songs.map((s,i)=>'<div><span>'+esc(s.title)+'</span>'+
        btn('up','up','Move '+s.title+' up')+btn('down','down','Move '+s.title+' down')+btn('remove','trash','Remove '+s.title)+'</div>').join('')+'</div>',
      btn('delete',null,'Delete setlist','Delete setlist','danger')+btn('applyOrder','check','Save setlist','Save setlist','mint'));
    all('.order > div').forEach((el,i)=>el.song=list.songs[i]);
    orderButtons();
  }
  function orderButtons(){
    all('.order > div').forEach((el,i,a)=>{
      el.children[1].disabled=!i;
      el.children[2].disabled=i===a.length-1;
    });
  }
  function applyOrder(){
    const songs=all('.order > div').map(el=>el.song);
    const selected=Math.max(0,songs.indexOf(item));
    Object.assign(list,{name:q('#name').value.trim()||list.name,songs,selected,continuous:q('#auto').checked});
    modal.close();
    openSet();
  }
  function removeList(){
    db.lists.splice(db.index,1);
    if(!db.lists.length)db.lists.push(makeSet({songs:[]}));
    modal.close();openSet(0);
  }
  function bandMenu(){
    modalView('Backing band','<div class="band">'+q('.band').innerHTML+'</div>',btn('mix','mix','Open mixer','Mixer'));
  }
  function choose(part){
    const keys=part==='drums'?Object.keys(grooves):part==='chords'?voices:lows;
    const prop=part==='drums'?'groove':part;
    const extra=part==='chords'?choice('Playing style','style',styles,item.style):
      part==='bass'?choice('Bassline','line',Object.keys(lines),item.line):'';
    modalView(parts[part],extra+'<div class="patches '+part+'">'+keys.map((v,i)=>{
      const name=v.name||v;
      return '<button data-prop="'+prop+'" data-value="'+esc(v.id||v)+'" aria-pressed="'+((v.id||v)===item[prop])+'">'+
        (part==='drums'?'<div class="pattern">'+grooves[v].map(row=>'<div>'+Array.from({length:16},(_,n)=>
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
    modalView('Mixer',Object.keys(parts).map(p=>'<div class="mix-row '+p+'">'+btn('mute-'+p,item.muted[p]?'mute':'sound',(item.muted[p]?'Unmute ':'Mute ')+parts[p])+
      range(p,parts[p],item.levels[p])+'</div>').join('')+'<hr>'+range('tone','Tone',item.tone)+range('space','Space',item.space)+range('swing','Swing',item.swing),
      btn('play',engine.playing?'pause':'play','Toggle playback',engine.playing?'Pause':'Play')+btn('close','check','Done','Done','mint'));
  }
  function update(p,v){
    item[p]=v;
    if(['groove','chords','bass'].includes(p))item.muted[p==='groove'?'drums':p]=false;
    engine.update({[p]:v,muted:item.muted});
    save();
    drawBand();
    q('.meta').textContent=[item.groove,getName(item.chords),item.capo?'Capo '+item.capo:'',
      item.transpose?'Shift '+(item.transpose>0?'+':'')+item.transpose:''].filter(Boolean).join('  ·  ');
  }

  // Import is transactional. Nothing is stored until the review is accepted.
  let review, reviewTimer;
  const help=()=>'<details><summary>How to write a chart</summary>'+tip('Place chords above words, or inline in brackets. Add section names like [Verse] and [Chorus x2]. Use --- between songs.')+
    '<pre>[Verse]\nG            D/F#\nTake the long way home\n[Em:2]We can [C:2]go tonight</pre>'+
    tip('The number after a colon sets the length in beats. A bar like | G D | splits its beats between the chords.')+'</details>';
  function paste() {
    modalView('Paste a songbook',tip('Include a title above each song. Separate songs with --- on its own line.')+
      '<textarea id="paste" aria-label="Songbook text" spellcheck="false" placeholder="Title: My song\n[Verse]\n[G]One line of [D]lyrics…"></textarea>'+help()+
      '<p class="error" role="status"></p>',btn('cancel',null,'Cancel','Cancel')+btn('parse','arrow','Review songs','Review songs','mint'));
    q('#paste').focus();
  }
  function beginReview(rows,mode='import',name='New setlist',warnings=[],append=false) {
    if(engine.playing)togglePlay();
    if(!rows.length)throw Error('No songs found. Try pasting the chord sheet as text.');
    if(rows.length>100)throw Error('Split this book into sets of up to 100 songs.');
    const songs=rows.map(makeSong);
    review={songs,mode,name,index:0,page:'chart',warnings,append:append||mode==='add'||!list.songs.length};
    showReview();
  }
  function showReview(){
    clearTimeout(reviewTimer);
    const r=review, s=r.songs[r.index], importing=r.mode==='import', multi=r.songs.length>1;
    const name=r.mode==='edit'?'Edit song':importing?'Review songbook':'Add song';
    const tabs=(multi?'<nav class="review-tabs" aria-label="Imported songs">'+r.songs.map((v,i)=>
      '<button data-act="review-song" data-id="'+i+'" aria-pressed="'+(i===r.index)+'">'+two(i+1)+' '+esc(v.title)+'</button>').join('')+'</nav>':'');
    const pages='<div class="views">'+[['chart','Chart'],['settings','Arrangement'],['beats','Timing']].map(([id,text])=>
      '<button aria-pressed="'+(r.page===id)+'" data-act="view-'+id+'">'+text+'</button>').join('')+'</div>';
    let body=importing?'<div class="destination"><label class="toggle"><input type="checkbox" id="append" '+(r.append?'checked':'')+'>Add to '+esc(list.name)+'</label>'+
      (r.append?'':field('New setlist','bookname',r.name,'maxlength="80"'))+'</div>':'';
    body+=r.warnings.map(tip).join('')+tabs;
    body+='<div class="songname">'+field('Song title','title',s.title,'maxlength="120"')+number('BPM','bpm',s.bpm,30,240)+'</div>'+pages;
    if(r.page==='chart'){
      body+='<textarea id="source" aria-label="Chords and lyrics" spellcheck="false" wrap="off" maxlength="100000" placeholder="[Verse]\n[G]One line of [D]lyrics…">'+esc(s.source)+'</textarea>';
      if(r.mode!=='edit')body+='<div class="split">'+btn('split',null,'Split song at cursor','Split at cursor')+
        (r.index?btn('merge',null,'Join previous song','Join previous'):'')+(multi?btn('omit',null,'Skip song','Skip song'):'')+'</div>';
      body+=help();
    }
    if(r.page==='settings'){
      body+='<div class="fields">'+choice('Meter','meter',meters,s.meter)+
        number('Beats per chord','beatsPerChord',s.beatsPerChord,0,32)+
        number('Intro bars','intro',s.intro,0,8)+number('Outro bars','outro',s.outro,0,8)+
        number('Capo fret','capo',s.capo,0,11)+number('Transpose ±','transpose',s.transpose,-12,12)+
        number('Count-in bars','countIn',s.countIn,0,4)+'</div>'+
        tip('0 beats per chord follows the meter. In 6/8, count two dotted beats. Written intros and outros take priority. A capo raises the band while keeping the displayed guitar shapes.')+
        '<em>Backdrop</em><div class="scenes">'+themes.map((v,i)=>'<button data-prop="theme" data-value="'+v+'" aria-label="'+
        esc(backgrounds[v])+'" aria-pressed="'+(s.theme===v)+'"><canvas></canvas></button>').join('')+'</div>';
    }
    if(r.page==='beats'){
      const c=safeCompile(s), ids=new Set();
      body+=tip('Adjust the number of beats for each chord. Repeats follow the same timing. Editing the chart text resets these overrides.')+
        '<div class="holds">'+c.lines.map(l=>{
          const controls=l.chords.filter(e=>e.id>=0&&!ids.has(e.id)).map(e=>{
            ids.add(e.id);
            return '<label class="hold">'+esc(pretty(e.label))+'<input type="number" min="1" max="64" inputmode="numeric" aria-label="'+
              esc(pretty(e.label))+' beats, chord '+(e.id+1)+'" data-duration="'+e.id+'" value="'+(e.end-e.start)+'"></label>';
          }).join('');
          return controls?'<div><small>'+esc(l.section)+'</small><span>'+esc(l.text)+'</span><div>'+controls+'</div></div>':'';
        }).join('')+'</div>'+btn('reset-time',null,'Reset timing','Reset timing');
    }
    body+='<div class="warnings" role="status"></div>';
    const count=r.songs.length;
    modalView(name,body,'<div class="review-stats"></div>'+btn('cancel',null,'Cancel','Cancel')+
      btn('apply','check','Save '+(importing?'songs':'song'),importing?'Save '+count+' song'+(count===1?'':'s'):'Save song','mint'),'review');
    all('.scenes canvas').forEach((c,i)=>drawLandscape(c,themes[i]));
    const selected=q('.review-tabs [aria-pressed=true]');
    if(selected)selected.parentElement.scrollLeft=selected.offsetLeft-selected.parentElement.offsetLeft-18;
    summarize();
  }
  function summarize() {
    if(!modal.open || !q('.review-stats'))return;
    const s=review.songs[review.index],score=safeCompile(s);
    q('.review-stats').textContent=score.events.length+' changes · '+clock(length(s,score));
    q('.warnings').innerHTML=score.warnings.map(t=>'<p>'+esc(t)+'</p>').join('')+
      (review.mode!=='edit'?'Timing is estimated. Check the beat lengths before performing.':'');
  }
  function reviewField(el) {
    const r=review,s=r.songs[r.index];
    if(el.id==='append'){r.append=el.checked;showReview();return;}
    if(el.id==='bookname'){r.name=el.value;return;}
    if(el.id==='source' && s.source!==el.value){s.source=el.value;s.durations={};}
    if(el.id==='title') {
      s.title=el.value;
      const tab=q('.review-tabs [aria-pressed=true]');
      if(tab)tab.textContent=two(r.index+1)+' '+s.title;
    }
    if(el.type==='number'&&el.value && el.validity.valid){
      if(el.dataset.duration!==undefined)s.durations[el.dataset.duration]=+el.value;
      else if(Object.hasOwn(s,el.id))s[el.id]=+el.value;
    }
    clearTimeout(reviewTimer);
    reviewTimer=setTimeout(summarize,140);
  }
  function validFields(){
    for(const el of all('dialog input[type=number]')){
      el.required=true;
      if(!el.reportValidity())return false;
    }
    return true;
  }
  function splitRow(){
    const r=review,s=r.songs[r.index],pos=q('#source').selectionStart;
    const a=s.source.slice(0,pos).trimEnd(),b=s.source.slice(pos).replace(/^\s*\n/,'');
    if(!a.trim() || !b.trim()){q('.warnings').textContent='Place the cursor at the start of the second song.';return;}
    const addition=Charts.split([b]);
    if(!addition.length || addition.length+r.songs.length>100){
      q('.warnings').textContent='Choose a split with a chart on each side. Each setlist can hold 100 songs.';
      return;
    }
    s.source=a;
    s.durations={};
    r.songs.splice(++r.index,0,...addition.map(makeSong));
    showReview();
  }
  function applyReview(){
    if(!validFields())return;
    const {songs,name,mode,append}=review;
    const cleaned=songs.map(makeSong);
    const empty=cleaned.findIndex(s=>!s.source.trim());
    if(empty>=0) {
      review.index=empty;review.page='chart';showReview();
      q('.warnings').textContent='Add some chords or lyrics before saving.';
      q('#source').focus();
      return;
    }
    const target=mode==='edit'?list.selected:append?list.songs.length:0;
    if(mode==='edit')list.songs[target]=cleaned[0];
    else if(append) {
      if(list.songs.length+cleaned.length>100){
        q('.warnings').textContent='A setlist holds up to 100 songs. Create another setlist.';return;
      }
      list.songs.push(...cleaned);
    } else {
      list=makeSet({name,songs:cleaned});
      db.index=db.lists.push(list)-1;
    }
    list.selected=target;
    const needs=cleaned.filter(s=>!playable(safeCompile(s))).length;
    modal.close();review=null;
    openSet();
    if(!issues)notify(needs?'Check chords in '+needs+' song'+(needs===1?'':'s'):mode==='edit'?'Song updated':'Added '+cleaned.length+' song'+(cleaned.length===1?'':'s'));
  }
  async function importFile(f,append=false){
    if(!f)return;
    if(engine.playing)togglePlay();
    const request=++loading;
    modalView('Reading songbook','<div class="reading">Reading on this device…</div>');
    const current=()=>request===loading&&modal.open&&!!q('.reading');
    try {
      if(f.size>24*1024*1024)throw Error('Choose a file under 24 MB.');
      if(/\.json$/i.test(f.name)){
        const set=restore(await f.text());
        if(!current())return;
        db.index=db.lists.push(set)-1;
        modal.close();openSet();
        if(!issues)notify('Setlist restored as a new copy.');
        return;
      }
      const pdf=f.type==='application/pdf'||/\.pdf$/i.test(f.name);
      if(!pdf && f.size>2*1024*1024)throw Error('Choose a smaller text file.');
      const pages=pdf?await readSongPDF(f,(i,n)=>{
        if(current())q('.reading').textContent=i?'Read '+i+' of '+n+' pages…':'Opening '+n+' pages…';
      }):[await f.text()];
      if(!current())return;
      beginReview(Charts.split(pages),'import',f.name.replace(/\.[^.]+$/,''),pages.warnings,append);
    } catch(error) {
      if(current()) options('Check songbook',error instanceof SyntaxError?'Choose a Music & Beats setlist backup.':error.message,
        [['import','upload','Try another file'],['paste','lyrics','Paste a chart']]);
    }
  }
  function pickFile(backupOnly=false){
    const input=q('#files');
    const append=modal.open && !!q('dialog [data-act=blank]');
    if(modal.open)modal.close();
    input.onchange=e=>importFile(e.target.files[0],append);
    input.accept=backupOnly?'.json,application/json':'.pdf,.txt,.cho,.chopro,.chordpro,.pro,.json,application/pdf,text/plain';
    input.value='';
    input.click();
  }
  function exportSet(){
    options('Export', 'Save a portable setlist with the charts, timing and backing settings for every song.',
      [['backup','save','Download setlist'],...(playable(chart)?[['wav','music','Current song · WAV']]:[])]);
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
    drawer:()=>drawer(!deck.classList.contains('drawer')), focus,library:lib,new:newList,manage,applyOrder,
    list:b=>{modal.close();openSet(+b.dataset.id);},
    create:()=>{const value=q('#name').value;db.index=db.lists.push(makeSet({name:value,songs:[]}))-1;modal.close();openSet();},
    up:b=>{const row=b.parentNode;row.previousElementSibling.before(row);orderButtons();},
    down:b=>{const row=b.parentNode;row.nextElementSibling.after(row);orderButtons();},
    remove:b=>{b.parentNode.remove();orderButtons();},
    delete:()=>modalView('Delete this setlist?',tip('This will remove “'+list.name+'” and its '+list.songs.length+' songs from this browser.'),
      btn('close',null,'Cancel','Cancel')+btn('confirm-delete','trash','Confirm deletion','Delete setlist','danger')),
    'confirm-delete':removeList,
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
    import:()=>pickFile(), restore:()=>pickFile(true),paste,
    add:()=>{options('Add songs','Choose a PDF with selectable text. Charts stay on this device.',
      [['import','upload','Import PDF or text'],['paste','lyrics','Paste a songbook'],['blank','plus','Write a song']]);
      q('.dialog-body').insertAdjacentHTML('beforeend','<a class="sample" download="Acoustic Set.pdf" href="./setlist/sample.pdf">Download the four-song sample PDF</a>');
    },
    blank:()=>beginReview([{title:'New song',source:''}],'add'),
    parse:()=>{
      try{beginReview(Charts.split([q('#paste').value]),'import','New setlist',[],true);}
      catch(e){q('.error').textContent=e.message;}
    },
    edit:()=>{if(engine.playing)togglePlay();beginReview([item],'edit');},
    'review-song':b=>{if(validFields()){review.index=+b.dataset.id;showReview();}},
    split:splitRow,
    merge:()=>{
      const r=review, a=r.songs[r.index-1];
      if(a.source.length+r.songs[r.index].source.length>99997){q('.warnings').textContent='These two songs are too long to join.';return;}
      a.source+='\n\n'+r.songs.splice(r.index,1)[0].source;
      a.durations={};r.index--;showReview();
    },
    omit:()=>{review.songs.splice(review.index,1);review.index=Math.min(review.index,review.songs.length-1);showReview();},
    'reset-time':()=>{review.songs[review.index].durations={};showReview();},apply:applyReview,
    export:exportSet,
    backup:()=>{download(fileName(list.name)+'.setlist.json',backup(list),'application/json');modal.close();},
    wav:exportAudio
  };
  root.addEventListener('click',e=>{
    const el=e.target.closest('[data-act],[data-prop]');
    if(!el)return;
    const {act:k,prop,value}=el.dataset;
    if(prop) {
      if(modal.classList.contains('review')) {
        review.songs[review.index][prop]=value;
        summarize();
      } else update(prop,value);
      for(const peer of el.parentElement.querySelectorAll('[data-prop]'))on(peer,peer===el);
    } else if(k.startsWith('view-')){
      if(validFields()){review.page=k.slice(5);showReview();}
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
    }else if(modal.classList.contains('review'))reviewField(el);
  };
  modal.onclose=()=>{if(!modal.open){clearTimeout(reviewTimer);review=null;}};
  function manual(){if(engine.playing && follow)toggleFollow();}
  sheet.addEventListener('wheel',manual,{passive:true});
  sheet.addEventListener('touchmove',manual,{passive:true});
  host.addEventListener('dragover',e=>{if(!modal.open)e.preventDefault();});
  host.addEventListener('drop',e=>{
    e.preventDefault();
    if(!modal.open)importFile(e.dataTransfer.files[0]);
  });
  document.addEventListener('keydown',e=>{
    if(host.hidden||modal.open||e.altKey||e.ctrlKey||e.metaKey||e.repeat)return;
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
    if(document.hidden && engine.playing)engine.pause();
    drawTransport();
  });
  let first=true;
  return {
    show(){
      host.hidden=false;
      showInput();
      document.body.style.overflow='hidden';
      if(first){openSet();first=false;}
      else {paint();paintCovers();drawTransport();}
      cancelAnimationFrame(raf);
      raf=requestAnimationFrame(frame);
    },
    hide(){
      modal.close();
      engine.pause();
      screenLock();
      cancelAnimationFrame(raf);
      host.hidden=true;
      document.body.style.overflow='';
    }
  };
}
