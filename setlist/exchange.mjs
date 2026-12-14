import {formattingPrompt} from './prompt.mjs';
import {reviewArrangement, exampleArrangement} from './format.mjs';

// There is no provider API here. Only an explicit click writes to the clipboard.
// Incoming songs stay in a temporary editor draft until Save setlist.
export function createExchange({find, view, btn, esc, ico, pick, setError, accept, leave}) {
  let draft, scope, notes, raw, tab, pending, copied, review, suggest;
  const song=()=>draft.songs[draft.selected];
  const control=(id,label,active)=>'<button data-act="'+id+'" aria-pressed="'+active+'">'+label+'</button>';
  const wave=()=>'<div class="contour" aria-hidden="true">'+Array.from({length:42},(_,i)=>{
    const peak=[30,38,46,38,60,78,96,77,55,32,18][Math.floor(i/4)];
    return '<i style="height:'+Math.floor(peak*(.58+.42*Math.abs(Math.cos(i*1.77))))+'%"></i>';
  }).join('')+'</div>';
  function prompt(){
    const set=scope==='single'?{name:song().title,songs:[song()],selected:0,continuous:false}:scope==='set'?draft:null;
    return formattingPrompt({set,notes:notes.trim(),suggest});
  }
  function open(set, start, fromChart=false){
    draft=set;
    scope=song() && fromChart?'single':'blank';
    notes=raw='';pending=review=null;copied=false;suggest=true;
    draw(start);
  }
  function draw(next){
    tab=next;
    const intro=tab==='prompt';
    const steps='<div class="views exchange-tabs">'+control('template','1 &nbsp; Formatting prompt',intro)+
      control('incoming','2 &nbsp; Import JSON',!intro)+'</div>';
    const sources=song()?'<div class="sources">'+control('scope-single','This song',scope==='single')+
      control('scope-set','Full set',scope==='set')+control('scope-blank','Template',scope==='blank')+'</div>':'';
    const sharing=scope==='blank'?'No lyrics included. Add your PDF or chart in the chat.':
      'Includes chords and lyrics for '+(scope==='set'?draft.songs.length+' songs':'“'+song().title+'”')+'. Only paste into a service you trust.';
    const out='<div class="arrange-lead">'+wave()+'<em>Song dynamics</em><h3>Shape the backing</h3>'+
      '<p>Paste the prompt into ChatGPT, Claude or another assistant. Bring its JSON back here to hear the arrangement.</p></div>'+
      sources+'<p class="privacy">'+ico('shield')+'<span>'+esc(sharing)+'</span></p>'+
      '<label class="suggest-chords"><input id="suggest-chords" type="checkbox" '+(suggest?'checked':'')+'>'+
        '<span>Suggest missing chords<small>For lyrics without chords. Turn off for drums only.</small></span></label>'+
      '<label class="field"><em>How should it feel? &nbsp;·&nbsp; Optional</em>'+
      '<textarea id="brief" maxlength="2400" placeholder="Start with just piano. Bring the drums in for the second verse, lift the last chorus and fade over eight bars.">'+esc(notes)+'</textarea></label>'+
      '<details class="inspect"><summary>View formatting prompt</summary><textarea readonly aria-label="Formatting prompt" spellcheck="false"></textarea></details>'+
      '<p class="copied" role="status">'+(copied?'Copied. Paste it into your chat, then choose Import JSON.':'')+'</p>';
    const incoming='<button class="drop-zone" data-act="pick-json">'+ico('upload')+
      '<span>Upload JSON<small>Drop your .json file here or browse</small></span>'+ico('arrow')+'</button>'+
      '<label class="field"><em>Or paste the response</em><textarea id="raw-json" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="Paste the complete JSON from your chat here…">'+esc(raw)+'</textarea></label>'+
      '<div class="example-link">'+btn('demo', 'play', 'Try example arrangement', 'Try an example', 'subtle')+
      '<small>Hear the band build across two choruses.</small></div>'+
      '<p class="tip">Your file is checked locally. You can preview and edit every song before saving.</p>';
    view('Arrange with JSON', steps+(intro?out:incoming),
      btn('exit-exchange','back','Back','Back')+
      (intro?btn('copy','copy','Copy formatting prompt','Copy formatting prompt','mint'):
        btn('parse-json','arrow','Review JSON','Review JSON','mint')),'exchange');
    if(intro)find('.inspect').ontoggle=()=>{if(find('.inspect')?.open)showPrompt();};
  }
  function showPrompt(){
    const area=find('.inspect textarea');
    try {area.value=prompt();}
    catch (err){area.value=''; setError(err);}
  }
  function feedback(text){
    const status=find('.copied');
    if(status){status.textContent=text; status.scrollIntoView({block:'nearest'});}
  }
  async function copy(){
    const button=find('[data-act=copy]');
    let text;
    try{text=prompt();}catch(err){setError(err);return;}
    try{
      await navigator.clipboard.writeText(text);
      if(!button.isConnected || tab!=='prompt')return;
      copied=true;
      button.innerHTML=ico('check')+'<span>Copied</span>';
      feedback('Paste it into your chat, then choose Import JSON above.');
    }catch{
      if(!button.isConnected)return;
      const area=find('.inspect textarea');
      find('.inspect').open=true;
      area.value=text;area.focus();area.select();
      feedback('Clipboard unavailable. Copy the selected text manually.');
    }
  }
  function preview(result){
    if(!draft.songs.length)return accept(result,'set');
    if(!result.songs.length)throw Error('The imported set has no songs to add.');
    pending=result;tab='placement';
    const count=pending.songs.length;
    const first=esc(pending.songs[0].title);
    const choice=(k,icon,name,description)=>'<button data-act="'+k+'">'+ico(icon)+'<span>'+name+
      '<small>'+esc(description)+'</small></span>'+ico('arrow')+'</button>';
    view('Review import','<div class="arrange-lead">'+wave()+'<em>JSON checked · '+count+(count===1?' song':' songs')+
      '</em><h3>'+first+(count>1?' + '+(count-1):'')+'</h3></div><div class="destination-list">'+
      (count===1?choice('replace-one','music','Replace this song',song().title+' · keep its place in the set'):'')+
      (count+draft.songs.length<=100?choice('append','plus','Add to end','Keep every song in '+draft.name):'')+
      choice('replace-set','list','Replace entire draft','Use the imported set instead of '+draft.name)+'</div>'+
      '<p class="tip">Review the changes in the editor. Your saved set stays as it is until you choose Save setlist.</p>',
      btn('incoming','back','Back to JSON','Back'),'exchange');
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
    try{review=reviewArrangement(text);match(review.next());}
    catch(err){draw('json');setError(err);}
  }
  function act(action){
    if(action==='exit-exchange'||action==='close'){
      if(tab==='placement'||tab==='match')draw('json');else leave();
    }else if(action==='template')draw('prompt');
    else if(action==='incoming')draw('json');
    else if(action==='copy')copy();
    else if(action==='pick-json')pick(true);
    else if(action==='parse-json')parse(raw);
    else if(action==='demo')parse(exampleArrangement());
    else if(action.startsWith('match-')&&tab==='match')match(review.resolve(action.slice(6)));
    else if(action.startsWith('scope-')){
      scope=action.slice(6);copied=false;draw('prompt');
    }else if(action==='replace-one')accept(pending,'song');
    else if(action==='replace-set')accept(pending,'set');
    else if(action==='append')accept(pending,'append');
  }
  function edit(el){
    find('.editor-error').hidden=true;
    if(el.id==='brief'||el.id==='suggest-chords'){
      if(el.id==='brief')notes=el.value;
      else suggest=el.checked;
      copied=false;
      find('.copied').textContent='';
      find('[data-act=copy]').innerHTML=ico('copy')+'<span>Copy formatting prompt</span>';
      if(find('.inspect').open)showPrompt();
    }
    if(el.id==='raw-json')raw=el.value;
  }
  return {open,act,edit,parse};
}
