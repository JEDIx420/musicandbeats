import {formattingPrompt} from './prompt.mjs';
import {reviewArrangement} from './format.mjs';

export const datedName=(date=new Date())=>'KRC · '+date.toLocaleDateString('en-GB',{
  day:'numeric',month:'short',year:'numeric'
});
export const titlesOf=text=>text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);

// All song data stays in the dialog. Only an explicit copy writes the brief.
// External links never contain titles, lyrics or the generated prompt.
export function createExchange({find, view, btn, esc, ico, pick, setError, accept, leave}) {
  const {maxSongs}=SongLibrary;
  let draft, scope, notes, raw, tab, copied, review, suggest;
  let name, names, rename, adding, fromChat;
  const song=()=>draft.songs[draft.selected];
  const control=(id,label,active)=>'<button data-act="'+id+'" aria-pressed="'+active+'">'+label+'</button>';
  const capacity=()=>adding?maxSongs-draft.songs.length:maxSongs;
  const titles=()=>scope==='blank'?titlesOf(names):[];
  function prompt(){
    const set=scope==='single'?{name,songs:[song()],selected:0,continuous:false}:scope==='set'?draft:null;
    return formattingPrompt({set,name,notes,suggest,titles:titles(),limit:capacity()});
  }
  function open(set, purpose){
    const revise=purpose==='revise';
    draft=set;
    adding=purpose==='add';
    scope=song() && revise?'single':'blank';
    name=adding||revise?draft.name:datedName();
    names=notes=raw='';
    review=null;
    copied=rename=fromChat=false;
    suggest=true;
    draw('prompt');
  }
  const steps=step=>'<div class="journey">'+['Your set','Ask AI','Import JSON'].map((text,i)=>
    '<span '+(i===step?'aria-current="step"':'')+'><b>'+(i+1)+'</b>'+text+'</span>').join('')+'</div>';
  const inspect=()=>'<details class="inspect"><summary>View prompt</summary><textarea readonly aria-label="AI prompt" spellcheck="false"></textarea></details>';
  function details(){
    const sources=scope==='blank'?'':'<div class="sources">'+control('scope-single','This song',scope==='single')+
      (draft.songs.length<=maxSongs?control('scope-set','Full set',scope==='set'):'')+'</div>'+
      '<p class="privacy">'+ico('shield')+'<span>Includes the chords and lyrics for '+
      (scope==='set'?draft.songs.length+' songs':'“'+esc(song().title)+'”')+'. Only paste into a service you trust.</span></p>';
    const count=capacity();
    return steps(0)+
      (scope==='blank'&&!adding?'<label class="field"><em>Setlist name</em><input id="ai-name" maxlength="80" required value="'+esc(name)+'"></label>':
        '<h3 class="brief-title">'+esc(name)+'</h3>')+sources+
      (scope==='blank'?'<label class="field"><em>Songs <output id="song-count">'+titles().length+' / '+count+'</output></em>'+
        '<textarea id="ai-songs" aria-label="Song titles" maxlength="2400" placeholder="One song per line, with artist or version&#10;E.g. How Great Thou Art — live, G, 72 BPM">'+esc(names)+'</textarea></label>'+
        '<p class="tip">Or give your song list or chart directly to ChatGPT.</p>':'')+
      '<label class="field"><em>Arrangement notes · Optional</em><textarea id="brief" maxlength="2400" '+
        'placeholder="Start with piano, bring in the drums on verse two and lift the last chorus.">'+esc(notes)+'</textarea></label>'+
      '<label class="suggest-chords"><input id="suggest-chords" type="checkbox" '+(suggest?'checked':'')+'>'+
      '<span>Suggest missing chords</span></label>'+inspect();
  }
  function ask(){
    return steps(1)+'<div class="arrange-lead"><em>AI arrangement</em><h3>'+esc(name)+'</h3>'+
      '<p>Paste the prompt into ChatGPT or another assistant. Add your chart or a reference recording there if you have one.</p></div>'+
      '<div class="chat-actions">'+btn('copy',copied?'check':'copy','Copy prompt',copied?'Copy again':'Copy prompt')+
      '<a class="open-chat" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Open ChatGPT ↗</a></div>'+
      '<p class="copied" role="status">'+(copied?'Prompt copied. Paste it into your chat.':'')+'</p>'+
      '<p class="tip">Return here with the JSON file or the complete JSON text. Nothing is sent automatically.</p>'+inspect();
  }
  function draw(next){
    tab=next;
    const title=adding?'Add songs':draft.songs.length?'Arrange with AI':'New setlist';
    if(tab==='prompt'){
      view(title,details(),btn('incoming','json','Import JSON','Import JSON','subtle')+
        btn('copy','copy','Copy prompt','Copy prompt','mint'),'exchange wizard');
    }else if(tab==='ask'){
      fromChat=true;
      view(title,ask(),btn('template','back','Edit details','Edit details')+
        btn('incoming','arrow','Import JSON','Import JSON','mint'),'exchange wizard');
    }else{
      const incoming=steps(2)+'<button class="drop-zone" data-act="pick-json">'+ico('upload')+
        '<span>Upload JSON<small>Choose your .json file or drop it here</small></span>'+ico('arrow')+'</button>'+
        '<label class="field"><em>Or paste the response</em><textarea id="raw-json" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="Paste the complete JSON from your chat here…">'+esc(raw)+'</textarea></label>'+
        '<p class="tip">Check the running order and preview each track before saving. Your file stays on this device.</p>';
      view(title,incoming,btn('previous','back','Back','Back')+btn('parse-json','arrow','Review JSON','Review JSON','mint'),'exchange wizard');
    }
    const panel=find('.inspect');
    if(panel)panel.ontoggle=()=>{if(panel.open&&panel.isConnected)showPrompt();};
  }
  function showPrompt(){
    const area=find('.inspect textarea');
    try{area.value=prompt();}
    catch(err){area.value='';setError(err);}
  }
  async function copy(){
    const button=find('[data-act=copy]');
    let text;
    if(!name.trim()){setError('Give your setlist a name.');find('#ai-name')?.focus();return;}
    try{text=prompt();}catch(err){setError(err);return;}
    try{
      await navigator.clipboard.writeText(text);
      if(!button.isConnected||text!==prompt())return;
      copied=true;draw('ask');
    }catch{
      if(!button.isConnected)return;
      copied=false;draw('ask');
      const area=find('.inspect textarea');
      find('.inspect').open=true;
      area.value=text;area.focus();area.select();
      find('.copied').textContent='Copy the selected text manually, then paste it into your chat.';
    }
  }
  function preview(result){
    const n=result.songs.length;
    const requested=scope==='set'?draft.songs.length:titles().length;
    if(requested && n!==requested){
      const songs=count=>count+(count===1?' song':' songs');
      throw Error('Expected '+songs(requested)+' but received '+songs(n)+'. Ask for the complete set in one JSON file.');
    }
    if(scope==='blank'&&!adding){
      if(rename||fromChat||requested)result.name=name.trim();
      return accept(result,'set');
    }
    if(adding){
      if(n>capacity())throw Error('Only '+capacity()+(capacity()===1?' more song fits.':' more songs fit.')+' Ask for a smaller arrangement.');
      return accept(result,'append');
    }
    if(scope==='single'){
      if(n!==1)throw Error('Ask for just the selected song, or choose Full set in Your set.');
      return accept(result,'song');
    }
    result.name=draft.name;
    result.selected=draft.selected;
    result.continuous=draft.continuous;
    return accept(result,'set');
  }
  function match(result){
    if(result.set)return preview(result.set);
    tab='match';
    const {song,number,rule,targets,step,total}=result;
    const name=rule.section+(rule.occurrence?' · '+rule.occurrence:'');
    const details=[rule.drums&&'Drums '+rule.drums,rule.groove,rule.pattern&&'Custom beat',
      rule.style,rule.energy&&'Energy '+rule.energy,rule.endEnergy&&'End '+rule.endEnergy,
      rule.chords&&'Chords '+rule.chords,rule.bass&&'Bass '+rule.bass,rule.line,
      rule.swing!=null&&'Swing '+rule.swing,rule.fill!=null&&(rule.fill?'Fill':'No fill')].filter(Boolean);
    view('Match a section','<div class="arrange-lead match-lead"><em>Song '+number+' · '+esc(song)+'</em>'+
      '<h3>'+esc(name)+'</h3><p>'+esc(details.join(' · '))+'</p></div>'+
      '<p class="tip">This instruction has no matching section in the chart. '+(targets.length?
        'Choose where to play it. Sections with their own instructions are left alone.':
        'All sections already have instructions. You can skip this one or go back to the JSON.')+'</p>'+
      '<div class="match-grid">'+targets.map((t,i)=>btn('match-'+i,null,t.label,t.label)).join('')+'</div>'+
      '<p class="tip">Match '+step+' of '+total+' · Skipping keeps all lyrics and chords.</p>',
      btn('incoming','back','Back to JSON','Back')+btn('match-skip',null,'Skip this instruction','Skip this instruction','subtle'),'exchange');
  }
  function parse(text){
    raw=text;
    try{
      review=reviewArrangement(text);
      match(review.next());
    }catch(err){draw('json');setError(err);}
  }
  function act(action){
    if(action==='close')return leave();
    if(action==='template')draw('prompt');
    else if(action==='previous')draw(fromChat?'ask':'prompt');
    else if(action==='incoming'||action==='pick-json'){
      try{
        if(!name.trim())throw Error('Give your setlist a name.');
        if(titles().length>capacity())throw Error('Choose up to '+capacity()+' songs.');
        if(action==='incoming')draw('json');else pick();
      }catch(err){setError(err);}
    }else if(action==='copy')copy();
    else if(action==='parse-json')parse(raw);
    else if(action.startsWith('match-')&&tab==='match'){
      try{match(review.resolve(action.slice(6)));}
      catch(err){draw('json');setError(err);}
    }else if(action.startsWith('scope-')){
      scope=action.slice(6);copied=fromChat=false;draw('prompt');
    }
  }
  function edit(el){
    find('.editor-error').hidden=true;
    if(el.id==='raw-json'){raw=el.value;return;}
    if(el.id==='ai-name'){name=el.value;rename=true;}
    else if(el.id==='ai-songs'){
      names=el.value;
      const n=titles().length;
      find('#song-count').textContent=n+' / '+capacity();
      if(n>capacity())setError('Choose up to '+capacity()+' songs. Put any musical directions in Arrangement notes.');
    }else if(el.id==='brief')notes=el.value;
    else if(el.id==='suggest-chords')suggest=el.checked;
    else return;
    copied=fromChat=false;
    if(find('.inspect')?.open)showPrompt();
  }
  return {open,act,edit,parse};
}
