import {draftTracks, spliceSong, progression, starter} from './arranger.mjs';
import {createExchange} from './exchange.mjs';
import {bandControls,feelPanel,sectionMap,setSectionValue} from './feel.mjs';
import {validateSongFeel} from './format.mjs';

// One draft covers import, review, arrangement and edits to existing sets.
// Saving commits a normalized copy. Closing never modifies the player's set.
export function createEditor({
  modal, modalView, btn, ico, esc, two, pretty, tip, clock, field, number, choice, language,
  makeSet, themes, meters, safeCompile, playable, length, current, pause, commit, removeList
}){
  const {genres,applyGenre}=SongLibrary;
  const find=selector=>modal.querySelector(selector);
  const each=selector=>[...modal.querySelectorAll(selector)];
  const song=()=>draft.songs[draft.selected];
  const keySource=s=>s.alternateActive?'alternateSource':'source';
  const keyBeats=s=>s.alternateActive?'alternateDurations':'durations';
  const genre=s=>genres.find(g=>g.id===s.genre);
  let draft, fresh, mode, page, dirty, previous, preview, generation=0, timer, scanner;
  let message='', warning='', imported=0, mobileDetail=false, key, variant;
  let cueIndex=0, fromEditor=false;
  function centerCue(){
    const selected=find('.feel-map [aria-pressed=true]');
    if(!selected)return;
    const map=selected.parentNode;
    map.scrollLeft=selected.offsetLeft-(map.clientWidth-selected.offsetWidth)/2;
  }
  // Keep the active repeat in view on rotation and when switching panes.
  const cueResize=new ResizeObserver(centerCue);
  function openExchange(tab){
    fromEditor=mode==='edit';
    mode='exchange';
    exchange.open(draft,tab,fromEditor);
  }
  function acceptJSON(incoming,placement){
    if(draft.songs.length)remember('JSON import');
    else previous=null;
    if(placement==='song')draft.songs[draft.selected]=incoming.songs[0];
    else if(placement==='append'){
      draft.selected=draft.songs.length;
      draft.songs.push(...incoming.songs);
    }else draft=incoming;
    const n=incoming.songs.length;
    const empty=incoming.songs.filter(row=>safeCompile(row).rhythmOnly).length;
    message='JSON loaded · '+n+(n===1?' song':' songs')+(empty?' · '+empty+' drums only':'');
    warning='';dirty=true;imported=0;cueIndex=0;
    page=song()?.feel?.length?'feel':'genre';
    mobileDetail=placement==='song';
    render();
  }
  const active=()=>modal.open && modal.classList.contains('composer');
  const setError=err=>{
    const box=find('.editor-error');
    if(box){box.textContent=err?.message||String(err);box.hidden=false;}
  };
  const exchange=createExchange({find,view,btn,esc,ico,pick,setError,accept:acceptJSON,
    leave:()=>fromEditor?render():onboarding()});
  const playLabel=()=>preview?.playing?'Stop preview':'Preview';
  const action=(act,id,icon,title,text='',cls='')=>btn(act,icon,title,text,cls).replace('<button ','<button data-i="'+id+'" ');
  const input=()=>find('[data-act=audition]');
  function previewLabel(){
    const b=input();
    if(!b)return;
    b.innerHTML=ico(preview?.playing?'stop':'play')+'<span>'+playLabel()+'</span>';
    b.setAttribute('aria-label',playLabel());
    b.title=playLabel();
  }
  function silence(){
    clearTimeout(timer);
    if(preview?.playing)preview.stop();
    previewLabel();
  }
  function audition(){
    if(preview?.playing){silence();return;}
    const s=song(), score=safeCompile(s);
    if(!playable(score)){setError('Add a chart before previewing.');return;}
    preview ||= new StageTransport(()=>{},silence,e=>{setError(e);silence();});
    preview.load(score,{...s,countIn:0});
    const first=page==='feel'?score.sections[cueIndex]:score.sections.find(p=>!/^Intro/.test(p.name));
    if(first)preview.seek(first.start);
    preview.play(); previewLabel();
    timer=setTimeout(silence,15000);
  }
  function view(title,body,foot,cls=''){
    cueResize.disconnect();
    modalView(title,body,'<div class="editor-error" role="alert" hidden></div>'+foot,'composer '+cls);
  }
  function finish(){
    silence();generation++;clearTimeout(scanner);
    modal.close();
  }
  function start(which,file){
    pause();silence();generation++;
    fresh=['new','import','restore','arrange'].includes(which);
    draft=makeSet(fresh?{name:'New setlist',songs:[]}:current());
    previous=null;dirty=false;message=warning='';imported=0;cueIndex=0;mode='start';
    if(which==='arrange')return openExchange('prompt');
    mobileDetail=['chart','genre','harmony'].includes(which);
    page=which==='chart'?'chart':'genre';
    if(which==='harmony')return startHarmony();
    if(which==='manage'||mobileDetail)return render();
    if(which==='paste')return pasteView();
    onboarding();
    if(file)read(file);
    else if(which==='import'||which==='restore')pick(which==='restore');
  }
  function onboarding(){
    silence();
    mode='start';
    const add=!!draft.songs.length || !fresh;
    view(add?'Add songs':'New setlist',
      '<div class="welcome"><canvas aria-hidden="true"></canvas><em>01 &nbsp; Import &nbsp; / &nbsp; 02 &nbsp; Arrange &nbsp; / &nbsp; 03 &nbsp; Play</em>'+
      '<h3>'+(add?'Add to '+esc(draft.name):'Build your setlist')+'</h3>'+
      '<p>Start with a songbook or bring in a complete arrangement with drums, dynamics and endings.</p></div>'+
      '<div class="import-pair">'+
      '<button class="drop-zone" data-act="pick">'+ico('upload')+'<span>Import PDF or chart<small>Drop a songbook here or choose a file</small></span>'+ico('arrow')+'</button>'+
      '<button class="drop-zone json-zone" data-act="json">'+ico('json')+'<span>Import JSON<small>Upload a file or paste an arrangement</small></span>'+ico('arrow')+'</button></div>'+
      btn('prompt','wave','Get AI formatting prompt','Get AI formatting prompt','prompt-entry')+
      '<div class="start-choices">'+btn('paste','lyrics','Paste a songbook','Paste text')+btn('blank','pencil','Write a song','Write a song')+'</div>'+
      tip('Use a PDF with selectable text, a text file or ChordPro. Scans need text recognition first. Your files stay on this device.')+
      '<a class="sample" download="Acoustic Set.pdf" href="./setlist/sample.pdf">Download the four-song example</a>',
      (fresh && !add?btn('restore','save','Restore backup','Restore backup'):btn('back','back','Back to editor','Back'))+
      (add?'':btn('empty','plus','Start empty','Start empty')),'onboard');
    drawLandscape(find('.welcome canvas'),'dusk');
  }
  function pasteView(){
    mode='paste';
    view('Paste a songbook',tip('Put the title above each song. To mark song boundaries, put --- on its own line.')+
      '<textarea id="paste" aria-label="Songbook text" maxlength="500000" spellcheck="false" placeholder="Title: My song\n[Verse]\n[G]One line of [D]lyrics…"></textarea>',
      btn('onboard','back','Back','Back')+btn('parse','arrow','Review songs','Review songs','mint'),'onboard');
    find('#paste').focus();
  }
  function pick(backupOnly=false){
    const input=find('input[type=file]')||document.createElement('input');
    input.type='file';input.hidden=true;input.value='';
    input.accept=backupOnly?'.json,application/json':'.pdf,.txt,.cho,.chopro,.pro,.chordpro,.json,application/pdf,text/plain';
    input.onchange=()=>{if(input.files?.length)read(input.files[0]);};
    modal.append(input);
    input.click();
  }
  function addCharts(pages,name=''){
    const rows=Charts.split(pages);
    const tracks=draftTracks(rows,draft.songs.length);
    if(!draft.songs.length && fresh && draft.name==='New setlist')draft.name=(rows.bookTitle||pages.bookTitle||name||draft.name).slice(0,80);
    draft.selected=draft.songs.length;
    draft.songs.push(...tracks);
    warning=pages.warnings?.join(' ')||'';
    imported=!draft.selected;
    message=tracks.length+' song'+(tracks.length===1?'':'s')+(imported?' found':' added');
    dirty=true;previous=null;page='genre';mobileDetail=false;
    render();
  }
  async function read(file){
    if(!file)return;
    const id=++generation;
    if(mode==='exchange'||/\.json$/i.test(file.name)||file.type==='application/json'){
      if(mode!=='exchange')openExchange('json');
      if(file.size>24*1024*1024)return setError('Choose a JSON file under 24 MB.');
      try{
        const text=await file.text();
        if(active()&&generation===id&&mode==='exchange')exchange.parse(text);
      }catch(err){if(active()&&generation===id)setError(err);}
      return;
    }
    mode='reading';
    view('Reading songbook','<div class="reading">Finding songs on this device…</div>',btn('onboard','back','Cancel import','Cancel'),'onboard');
    const valid=()=>active()&&generation===id&&mode==='reading';
    try{
      if(file.size>24*1024*1024)throw Error('Choose a file under 24 MB.');
      const pdf=file.type==='application/pdf'||/\.pdf$/i.test(file.name);
      if(!pdf && file.size>2000000)throw Error('Choose a smaller text file.');
      const pages=pdf?await readSongPDF(file,(i,total)=>{
        if(valid())find('.reading').textContent='Reading page '+Math.min(i+1,total)+' of '+total+'…';
      }):[await file.text()];
      if(valid())addCharts(pages,file.name.replace(/\.[^.]+$/,''));
    }catch(e){
      if(!valid())return;
      onboarding();setError(e instanceof SyntaxError?'Choose a valid setlist backup.':e);
    }
  }

  function status(s,c){
    return (!playable(c)?'Check chart':c.rhythmOnly?'Drums only':s.starter?'Starter chords':clock(length(s,c)))+
      (s.feel?.length?' · Arranged':'');
  }
  function rowHTML(s,i,score){
    const label=esc(s.title);
    const next=genre(s)?.name||'Custom';
    return '<div class="track-row" data-row="'+i+'" aria-current="'+(i===draft.selected)+'">'+
      '<button class="drag" draggable="true" data-act="select" data-i="'+i+'" aria-label="Move song '+(i+1)+' or select">'+two(i+1)+'<i></i></button>'+
      '<button data-act="select" data-i="'+i+'" class="pick-track" aria-label="Edit '+label+'">'+
      '<canvas aria-hidden="true"></canvas><span><b>'+label+'</b><small>'+esc(next)+' · '+s.bpm+' BPM</small>'+
      '<small class="row-status">'+esc(status(s,score))+(s.alternateSource?' · 2 languages':'')+'</small></span></button>'+
      '<div class="move-row">'+action('up',i,'up','Move '+s.title+' up')+action('down',i,'down','Move '+s.title+' down')+'</div>'+
      action('remove',i,'trash','Remove '+s.title,'','cut-track')+'</div>';
  }
  let durations;
  const totalTime=()=>durations.length+' song'+(durations.length===1?'':'s')+' · ~'+clock(durations.reduce((a,b)=>a+b,0));
  function queue(){
    const scores=draft.songs.map(safeCompile);
    durations=scores.map((c,i)=>length(draft.songs[i],c));
    return '<section class="queue"><div class="queue-title"><div><em>Running order</em><b>'+totalTime()+'</b></div>'+
      btn('onboard','plus','Add songs','Add songs')+'</div>'+
      (message?'<div class="scan-status" role="status">'+ico('check')+'<span>'+esc(message)+(imported?' · '+scores.filter(c=>playable(c)&&!c.rhythmOnly).length+' with chords · '+scores.filter(c=>c.rhythmOnly).length+' drums only':'')+'</span></div>':'')+
      (warning?'<p class="warn-book">'+esc(warning)+'</p>':'')+
      '<p class="queue-hint">'+(scores.length?'Tap a song to set its genre, tempo and chords.':'Use Add songs to import a PDF or write your first song.')+'</p>'+
      '<div class="track-order">'+draft.songs.map((s,i)=>rowHTML(s,i,scores[i])).join('')+'</div>'+
      (previous?btn('undo','back','Undo last change','Undo '+previous.what,'undo-last'):'')+
      '<label class="toggle"><input type="checkbox" id="auto" '+(draft.continuous?'checked':'')+'>Play the next song automatically</label></section>';
  }
  const colors=['#b3affb','#8fe1d1','#ff9d72','#ebc282','#e3a886','#99d2fd','#fd927c','#f6bb85','#b1e389','#ffbc74','#a7c5ff','#cfafea'];
  function soundChoices(s,c){
    const selected=genre(s);
    const subtitle=selected?selected.description:'Your current instrument and mixer settings';
    const suggested=selected&&selected.bpm!==s.bpm?btn('suggest',null,'Use suggested tempo','Use '+selected.bpm+' BPM','subtle'):'';
    return (c.rhythmOnly?'<div class="no-chords"><div><b>Drums only</b><p>No chords were printed. Keep the beat or try an editable progression.</p></div>'+
        btn('harmony','plus','Add chords','Add chords')+'</div>':'')+
      '<div class="genre-head"><em>Backing genre</em>'+suggested+'</div>'+
      '<div class="genre-grid">'+genres.map((g,i)=>'<button data-act="style" data-i="'+i+'" aria-pressed="'+(s.genre===g.id)+'" style="--glow:'+colors[i%colors.length]+'">'+
      '<canvas aria-hidden="true"></canvas><span>'+esc(g.name)+'</span></button>').join('')+'</div>'+
      '<div class="genre-note">'+(c.rhythmOnly?esc(s.groove)+' drums · '+s.bpm+' BPM':esc(subtitle))+'</div>'+
      (selected && draft.songs.length>1?btn('all-style','music','Apply genre to all songs','Apply genre to all songs','subtle'):'');
  }
  function chartPage(s){
    const locked=!!s.alternateSource;
    return '<textarea id="source" aria-label="Chords and lyrics" spellcheck="false" wrap="off" maxlength="100000" placeholder="[Verse]\n[G]One line of [D]lyrics…">'+esc(s[keySource(s)])+'</textarea>'+
      (locked?tip('Edit each language separately. Both versions stay in this song.'):
      '<div class="split">'+btn('split',null,'Split song at cursor','Split at cursor')+
      (draft.selected&&!draft.songs[draft.selected-1]?.alternateSource?btn('merge',null,'Join previous song','Join previous'):'')+'</div>')+
      '<details><summary>How to write a chart</summary>'+tip('Use chords above the words or inline in brackets. [Chorus x2] repeats the section. [Em:2] holds for two beats. Editing the text resets timing overrides for this version.')+
      '<pre>[Verse]\nG            D/F#\nTake the long way home\n[Em:2]We can [C:2]go tonight</pre></details>';
  }
  function arrangement(s,c){
    return '<div class="fields">'+choice('Meter','meter',meters,s.meter)+
      field('Key on sheet','key',s.key,'maxlength="10" placeholder="e.g. G"')+
      number('Capo fret','capo',s.capo,0,11)+number('Transpose ±','transpose',s.transpose,-12,12)+
      number('Intro bars','intro',s.intro,0,8)+number('Outro bars','outro',s.outro,0,8)+
      number('Count-in bars','countIn',s.countIn,0,4)+number('Beats per chord','beatsPerChord',s.beatsPerChord,0,32)+'</div>'+
      bandControls(s,c.rhythmOnly,esc)+
      (s.feel?.length?tip('Section settings in Feel take priority over the song mix.'):'')+
      tip('The printed key is a label. Capo raises the sound and keeps the guitar shapes. Transpose changes both. Check against your guitar before playing.')+
      tip('0 beats per chord follows the meter. In 6/8, count two dotted beats. Written intros and outros take priority.')+
      '<em>Backdrop</em><div class="scenes">'+themes.map((v,i)=>'<button data-prop="theme" data-value="'+v+'" aria-label="'+
        esc(backgrounds[v])+'" aria-pressed="'+(s.theme===v)+'"><canvas></canvas></button>').join('')+'</div>';
  }
  function timing(c){
    const ids=new Set();
    return tip('Adjust each length in beats. Repeats share the same timing. Editing the chart text resets these overrides.')+
      '<div class="holds">'+c.lines.map(l=>{
        const controls=l.chords.filter(e=>e.id>=0&&!ids.has(e.id)).map(e=>{
          ids.add(e.id);
          const label=c.rhythmOnly?'Line':pretty(e.label);
          return '<label class="hold">'+esc(label)+'<input type="number" min="1" max="64" inputmode="numeric" aria-label="'+
            esc(label)+' beats, change '+(e.id+1)+'" data-duration="'+e.id+'" value="'+(e.end-e.start)+'"></label>';
        }).join('');
        return controls?'<div><small>'+esc(l.section)+'</small><span'+language(l.text)+'>'+esc(l.text)+'</span><div>'+controls+'</div></div>':'';
      }).join('')+'</div>'+btn('reset-time',null,'Reset timing','Reset timing');
  }
  function metadata(s,c){
    return [s.key?'Sheet key '+s.key:'',s.capo?'Capo '+s.capo:'',s.meter,s.starter?'Starter chords':c.rhythmOnly?'Drums only':c.events.filter(e=>e.id>=0&&e.chord).length+' chords'].filter(Boolean).join(' · ');
  }
  const alerts=c=>c.warnings.filter(w=>!c.rhythmOnly||!/lyric|drums|rhythm/i.test(w)).join(' ');
  function songPane(){
    const s=song();
    if(!s)return '<section class="no-tracks"><h3>Add your first song</h3>'+tip('Start with one PDF, a pasted chart or a blank song.')+btn('onboard','plus','Choose a source','Add songs','mint')+'</section>';
    const c=safeCompile(s);
    const data=s.alternateSource?'<div class="languages">'+['Original',s.alternateLabel||'Alternate'].map((v,i)=>
      '<button data-act="language" aria-pressed="'+(!!i===s.alternateActive)+'" data-i="'+i+'">'+esc(v)+'</button>').join('')+'</div>':'';
    const buttons=[['genre','Genre'],['chart','Chart'],['settings','Arrangement'],['beats','Timing'],['feel','Feel']];
    if(!c.sections[cueIndex])cueIndex=0;
    return '<section class="song-pane"><div class="songname">'+field('Song title','title',s.title,'maxlength="120"')+number('BPM','bpm',s.bpm,30,240)+'</div>'+
      '<div class="detail-meta"><small>'+esc(metadata(s,c))+'</small>'+data+'</div>'+
      '<div class="views">'+buttons.map(([id,text])=>'<button aria-pressed="'+(page===id)+'" data-act="'+id+'">'+text+'</button>').join('')+'</div>'+
      '<div class="warnings" role="status">'+esc(alerts(c))+'</div>'+
      (page==='feel'&&c.rhythmOnly?'<div class="no-chords"><div><b>Drums only</b><p>This chart has lyrics without chords.</p></div>'+
        btn('harmony','plus','Add chords','Add chords')+'</div>':'')+
      (page==='genre'?soundChoices(s,c):page==='chart'?chartPage(s):page==='settings'?arrangement(s,c):
        page==='feel'?feelPanel(s,c,cueIndex,{btn,esc,clock}):timing(c))+'</section>';
  }
  function render(keep=false){
    clearTimeout(scanner);
    const scroll=keep?find('.song-pane')?.scrollTop||0:0;
    const rowsY=find('.track-order')?.scrollTop||0;
    mode='edit';
    const editing=mobileDetail?' detail-open':'';
    const title=imported||message.startsWith('JSON loaded')?'Review setlist':fresh?'New setlist':'Edit setlist';
    const empty=!draft.songs.length;
    view(title,
      '<div class="queue-layout">'+queue()+songPane()+'</div>',
      btn('prompt','wave','AI prompt and JSON','AI prompt','exchange-entry')+
      '<small class="estimate">Check tempo and timing before playing.</small>'+
      (!fresh?btn('delete','trash','Delete setlist','','danger delete-set'):'')+
      (empty?'':btn('audition',preview?.playing?'stop':'play',playLabel(),playLabel(),'preview'))+
      btn('save','check','Save setlist','Save setlist','mint'),'workbench'+editing);
    find('.dialog-head h2').insertAdjacentHTML('afterend',field('Setlist name','bookname',draft.name,'maxlength="80"')+
      btn('queue','back','Show running order','Order','to-order'));
    each('[data-row]').forEach((r,i)=>{
      r.querySelector('[data-act=up]').disabled=i===0;
      r.querySelector('[data-act=down]').disabled=i===draft.songs.length-1;
    });
    const order=find('.track-order');
    order.scrollTop=rowsY;
    const row=find('[aria-current=true]');
    if(row && (row.offsetTop<order.scrollTop || row.offsetTop+row.offsetHeight>order.scrollTop+order.clientHeight))
      order.scrollTop=row.offsetTop-order.clientHeight*.35;
    if(find('.song-pane'))find('.song-pane').scrollTop=scroll;
    const map=find('.feel-map');
    if(map){centerCue();cueResize.observe(map);}
    if(find('.reset-feel'))find('.reset-feel').hidden=!song().feel?.length;
    paint();
    if(input())input().disabled=!playable(safeCompile(song()));
  }
  function paint(){
    each('.track-row canvas').forEach((el,i)=>{
      if(el.clientWidth)drawLandscape(el,draft.songs[i].theme);
    });
    each('.scenes canvas').forEach((el,i)=>drawLandscape(el,themes[i]));
    each('.genre-grid canvas').forEach((el,i)=>{
      const g=genres[i];
      const index=SongLibrary.voices.findIndex(v=>v.id===g.chords);
      if(el.clientWidth)drawPatchArt(el,'chords',index,colors[i%colors.length],g.chords);
    });
  }
  function startHarmony(){
    key=progression(song().key).length?song().key:'G';
    variant=0;
    harmony();
  }
  function harmony(){
    mode='harmony';
    view('Add starter chords',tip('Choose a guitar key and a repeating pattern. This is a starting idea for rehearsal. Edit the changes to fit the song.')+
      '<em>Guitar key</em><div class="root-choices">'+['C','D','E','F','G','A','B','Am','Dm','Em','Gm','Bm'].map(k=>
        '<button data-act="root" data-k="'+k+'" aria-pressed="'+(key===k)+'">'+k+'</button>').join('')+'</div>'+
      '<em>Pattern</em><div class="patterns">'+[0,1,2].map(i=>'<button data-act="pattern" data-i="'+i+'" aria-pressed="'+(variant===i)+'">'+esc(progression(key,i).map(pretty).join('   ·   '))+'</button>').join('')+'</div>'+
      tip('One pattern repeats over the lyrics. Both languages receive editable chords where available. Your capo setting still applies.'),
      btn('back','back','Back to editor','Back')+btn('insert','check','Use starter chords','Use chords','mint'),'onboard');
  }
  const remember=what=>{previous={value:makeSet(draft),what};};
  // A whole-set snapshot may only undo its own edit, never later changes.
  function forgetUndo(){
    previous=null;
    find('.undo-last')?.remove();
  }
  function reorder(from,to){
    if(from===to||!draft.songs[to])return;
    remember('move');spliceSong(draft,from,to);
    dirty=true;message='';render(true);
    const moved=find('[data-row="'+to+'"]');
    moved?.scrollIntoView({block:'nearest'});
    moved?.querySelector('.pick-track').focus({preventScroll:true});
  }
  function dropSong(i){
    const track=draft.songs[i];
    if(!track)return;
    remember('removal');
    draft.songs.splice(i,1);
    draft.selected=Math.max(0,Math.min(draft.songs.length-1,draft.selected-(i<draft.selected?1:0)));
    mobileDetail=false;dirty=true;message='Song removed';imported=0;
    render();
  }
  function split(){
    const s=song(),pos=find('#source').selectionStart;
    const a=s.source.slice(0,pos).trimEnd(),b=s.source.slice(pos).replace(/^\s*\n/,'');
    if(!a.trim()||!b.trim())throw Error('Place the cursor at the start of the second song.');
    const additions=draftTracks(Charts.split([b]),draft.songs.length);
    remember('split');
    s.source=a;s.durations={};
    draft.songs.splice(++draft.selected,0,...additions);
    message='Song split';imported=0;dirty=true;render();
  }
  function merge(){
    const i=draft.selected,a=draft.songs[i-1],b=song();
    if(!a||b.alternateSource||a.alternateSource)return;
    if(a.source.length+b.source.length>99998)throw Error('These two songs are too long to join.');
    remember('join');
    a.source+='\n\n'+b.source;
    a.durations={};draft.songs.splice(i,1);draft.selected--;
    message='Songs joined';imported=0;dirty=true;render();
  }
  function validate(){
    for(const el of each('input[type=number]')){
      el.required=true;
      if(!el.reportValidity())return false;
    }
    return true;
  }
  function save(){
    const missing=draft.songs.findIndex(s=>!playable(safeCompile(s)));
    if(missing>=0){
      draft.selected=missing;page='chart';mobileDetail=true;render();
      setError('Add the lyrics or chords for this song, or remove it from the set.');
      return;
    }
    for(const [i,s] of draft.songs.entries()){
      if(!s.feel?.length)continue;
      try{validateSongFeel(s);}
      catch(err){
        draft.selected=i;mobileDetail=true;page='feel';render();
        setError(err.message+' Update the chart or reset song dynamics.');
        return;
      }
    }
    const copy=makeSet(draft);
    if(fresh)copy.selected=0;
    finish();commit(copy,fresh);
  }
  function confirm(action){
    const deleting=action==='delete';
    view(deleting?'Delete setlist?':'Discard changes?',
      tip(deleting?'Delete “'+current().name+'” and its '+current().songs.length+' songs from this browser?':'Your changes to the running order and tracks have not been saved.'),
      btn('back','back','Keep editing','Keep editing')+btn(deleting?'delete-now':'discard','trash',deleting?'Delete now':'Discard changes',deleting?'Delete setlist':'Discard','danger'),'onboard');
    mode='confirm';
  }
  function close(){
    silence();
    if(mode==='exchange'){generation++;exchange.act('close');return;}
    if(mode==='confirm'||mode==='harmony'||(mode==='start'&&draft.songs.length))return render();
    if(['reading','paste'].includes(mode))return onboarding();
    if(dirty)return confirm('close');
    finish();
  }
  function act(k,i,el){
    const s=song();
    if(k==='close'){close();return;}
    if(mode==='exchange'){generation++;exchange.act(k);return;}
    if(mode==='edit'&&!validate())return;
    if(k==='audition'){audition();return;}
    const hear=!!preview?.playing;
    if(['blank','language','style','suggest','reset-time'].includes(k))forgetUndo();
    if(k!=='style' && k!=='feel-change')silence();
    switch(k){
      case 'prompt':case 'json':openExchange(k);break;
      case 'onboard': onboarding();break;
      case 'pick': pick();break;
      case 'restore': pick(true);break;
      case 'paste': pasteView();break;
      case 'parse': {
        const text=find('#paste').value;
        if(/^\s*(?:\{\s*"|\x60{3}json)/i.test(text)){openExchange('json');exchange.parse(text);}
        else addCharts([text]);
        break;
      }
      case 'empty': render();find('#bookname').focus();find('#bookname').select();break;
      case 'blank':
        draft.songs.push(...draftTracks([{title:'New song',source:''}],draft.songs.length));
        draft.selected=draft.songs.length-1;dirty=true;page='chart';imported=0;message='';mobileDetail=true;
        render();find('#title').focus();find('#title').select();break;
      case 'back':render();break;
      case 'save':save();break;
      case 'delete':confirm('delete');break;
      case 'delete-now':finish();removeList();break;
      case 'discard':finish();break;
      case 'queue':mobileDetail=false;render();break;
      case 'select':draft.selected=i;cueIndex=0;mobileDetail=true;render();break;
      case 'up':reorder(i,i-1);break;
      case 'down':reorder(i,i+1);break;
      case 'remove':dropSong(i);break;
      case 'undo':
        draft=previous.value;previous=null;message='Change undone';imported=0;dirty=true;render();break;
      case 'split':split();break;
      case 'merge':merge();break;
      case 'genre':case 'chart':case 'settings':case 'beats':case 'feel':page=k;render();break;
      case 'cue':cueIndex=i;render(true);break;
      case 'hear-section':audition();break;
      case 'feel-change':{
        const cue=sectionMap(s,safeCompile(s))[cueIndex];
        const field=el.dataset.field;
        remember('section change');
        setSectionValue(s,cue,field,el.dataset.v);
        if(hear)preview.update({feel:s.feel});
        dirty=true;render(true);break;
      }
      case 'reset-feel':
        remember('dynamics reset');delete s.feel;dirty=true;message='Using the song mix in every section';imported=0;render(true);break;
      case 'language':s.alternateActive=!!i;dirty=true;render();break;
      case 'style':
        draft.songs[draft.selected]=applyGenre(s,genres[i].id);
        dirty=true;render(true);
        if(hear)preview.update(song());
        break;
      case 'suggest':s.bpm=genre(s).bpm;dirty=true;render(true);break;
      case 'all-style':
        remember('genre change');
        draft.songs=draft.songs.map(row=>applyGenre(row,s.genre));
        message='Genre applied · tempos kept';imported=0;dirty=true;render(true);break;
      case 'reset-time':s[keyBeats(s)]={};dirty=true;render(true);break;
      case 'harmony':startHarmony();break;
      case 'root':key=el.dataset.k;harmony();break;
      case 'pattern':variant=i;harmony();break;
      case 'insert':
        remember('starter chords');draft.songs[draft.selected]=starter(s,key,variant,safeCompile(s).sections);
        dirty=true;message='Starter chords added · check the chart';imported=0;page='chart';render();break;
    }
  }
  modal.addEventListener('click',e=>{
    if(!active())return;
    e.stopPropagation();
    const el=e.target.closest('button');
    if(!el)return;
    try{
      if(el.dataset.prop){
        if(!validate())return;
        const prop=el.dataset.prop;
        const band=['style','line','groove'].includes(prop);
        if(!band)silence();
        forgetUndo();song()[prop]=el.dataset.value;
        if(band){
          song().genre='';
          if(preview?.playing)preview.update({[prop]:song()[prop]});
        }
        dirty=true;render(true);
      }else act(el.dataset.act,+el.dataset.i,el);
    }catch(error){setError(error);}
  });
  modal.addEventListener('input',e=>{
    if(active()&&mode==='exchange'){exchange.edit(e.target);return;}
    if(!active()||mode!=='edit')return;
    forgetUndo();
    dirty=true;
    const el=e.target,s=song(),id=el.id;
    find('.editor-error').hidden=true;
    if(id==='auto'){draft.continuous=el.checked;return;}
    if(id==='bookname'){draft.name=el.value;return;}
    if(el.dataset.feel){
      const cue=sectionMap(s,safeCompile(s))[cueIndex];
      try{
        setSectionValue(s,cue,el.dataset.feel,+el.value);
        find('.reset-feel').hidden=false;
        el.nextElementSibling.textContent=el.value;
        const graph=find('.feel-map [aria-pressed=true] span');
        const start=find('[data-feel=energy]'),end=find('[data-feel=endEnergy]');
        graph.style.setProperty('--from',start.value+'%');graph.style.setProperty('--to',end.value+'%');
        if(preview?.playing)preview.update({feel:s.feel});
      }catch(err){setError(err);}
    }else if(id==='source'){
      s[keySource(s)]=el.value;s[keyBeats(s)]={};
      silence();
    }else if(id==='title'||id==='key')s[id]=el.value;
    else if(el.type==='number'&&el.value&&el.validity.valid){
      if(el.dataset.duration!==undefined)s[keyBeats(s)][el.dataset.duration]=+el.value;
      else if(Object.hasOwn(s,id))s[id]=+el.value;
      if(preview?.playing && id==='bpm')preview.update({bpm:s.bpm});else silence();
    }
    clearTimeout(scanner);
    scanner=setTimeout(()=>{
      if(!active()||mode!=='edit'||s!==song())return;
      const c=safeCompile(s),row=find('.track-row[aria-current=true]');
      if(!row)return;
      row.querySelector('b').textContent=s.title;
      row.querySelector('small').textContent=(genre(s)?.name||'Custom')+' · '+s.bpm+' BPM';
      row.querySelector('.row-status').textContent=status(s,c)+(s.alternateSource?' · 2 languages':'');
      durations[draft.selected]=length(s,c);
      find('.queue-title b').textContent=totalTime();
      find('.detail-meta small').textContent=metadata(s,c);
      find('.warnings').textContent=alerts(c);
      if(input())input().disabled=!playable(c);
    },130);
  });
  modal.addEventListener('close',()=>{
    if(modal.open)return;
    cueResize.disconnect();
    generation++;silence();clearTimeout(scanner);
    preview?.dispose();preview=null;
  });
  modal.addEventListener('cancel',e=>{
    if(active()){e.preventDefault();close();}
  });
  let dragged=-1;
  modal.addEventListener('dragstart',e=>{
    const a=e.target.closest('.drag');
    if(!active()||!a||!validate())return;
    dragged=+a.dataset.i;
    e.dataTransfer.setData('text/plain',String(dragged+1));e.dataTransfer.effectAllowed='move';
  });
  function clearDrag(){
    each('.target').forEach(el=>el.classList.remove('target'));
  }
  modal.addEventListener('dragover',e=>{
    if(!active())return;
    e.preventDefault();clearDrag();
    if(dragged>=0)e.target.closest('[data-row]')?.classList.add('target');
    else find('.drop-zone')?.classList.add('target');
  });
  modal.addEventListener('dragend',()=>{dragged=-1;clearDrag();});
  modal.addEventListener('drop',e=>{
    if(!active())return;
    e.preventDefault();e.stopPropagation();clearDrag();
    const to=e.target.closest('[data-row]'), file=e.dataTransfer.files[0];
    if(dragged>=0&&to)reorder(dragged,+to.dataset.row);
    else if(file&&['start','edit','exchange'].includes(mode)&&validate()){silence();read(file);}
    dragged=-1;
  });
  matchMedia('(max-width:760px)').addEventListener('change',()=>{
    if(active()&&mode==='edit')paint();
  });
  return {start,silence};
}
