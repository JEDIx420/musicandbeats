// Resolve displayed cues with the very same rules as the audio scheduler.
export function sectionMap(song, chart){
  const rules=StageTransport.sectionFeel(chart.sections, song.feel);
  const counts=new Map(), indices=new Map();
  for(const section of chart.sections){
    const key=section.name.toLowerCase();
    counts.set(key,(counts.get(key)||0)+1);
  }
  return chart.sections.map(({name,start,end},i)=>{
    const rule=rules[i],key=name.toLowerCase(),occurrence=(indices.get(key)||0)+1;
    indices.set(key,occurrence);
    const label=name+(counts.get(key)>1?' · '+occurrence:'');
    const intro=/intro|prelude/i.test(name),outro=/outro|ending|coda/i.test(name);
    const initial=rule.energy??(intro?60:outro?78:/chorus|refrain/i.test(name)?100:90);
    const final=rule.endEnergy??(intro && !rule.energy ? 91:initial);
    const rhythm=rule.drums==='Off'?'No drums':(rule.drums==='Light'?'Light · ':'')+(rule.pattern?'Custom beat':rule.groove||song.groove);
    return {name,label,occurrence,start,end,initial,final,rhythm,rule};
  });
}

// A change on one repeat must never change every chorus. Keep the inherited
// rule for all other instances, and only override the property being edited.
export function setSectionValue(song, cue, field, value){
  const rules=song.feel||[];
  const index=rules.findIndex(r=>r.section.toLowerCase()===cue.name.toLowerCase()&&r.occurrence===cue.occurrence);
  const rule=index<0?{section:cue.name,occurrence:cue.occurrence}:{...rules[index]};
  // The JSON shorthand "energy" alone describes a flat section. Moving
  // the Start fader in the editor should keep the displayed End in place.
  if(field==='energy' && value!=null && cue.rule.endEnergy==null)rule.endEnergy=cue.final;
  if(value==null)delete rule[field];
  else rule[field]=value;
  const next=rules.slice();
  if(index<0){
    if(value==null)return;
    if(next.length>=512)throw Error('This song already has 512 section rules.');
    next.push(rule);
  }else if(Object.keys(rule).length===2)next.splice(index,1);
  else next[index]=rule;
  song.feel=next;
}

// The song and section controls share labels but have different scopes.
// Leave the current beat intact when the JSON supplies a custom pattern.
export function bandControls(song, rhythmOnly, esc, rule=null){
  const {choices,feelChoices}=SongLibrary;
  const button=(field,value,label,active)=>{
    const attr=rule?'data-act="feel-change" data-field="'+field+'" data-v':'data-prop="'+field+'" data-value';
    return '<button '+attr+'="'+esc(value)+'" aria-pressed="'+active+'">'+esc(label)+'</button>';
  };
  const picks=(label,field,values,selected)=>'<div class="feel-pick" role="group" aria-label="'+label+'"><em>'+label+'</em>'+
    '<div>'+values.map(v=>button(field,v,v,v===selected)).join('')+'</div></div>';
  const restore=part=>'<div class="feel-pick"><em>'+part+'</em><div>'+
    button(part,song[part],'Off · Use song '+part,false)+'</div></div>';
  let html=rule?picks('Drums','drums',feelChoices.drums,rule.drums):'';
  if(!rule?.pattern && rule?.drums!=='Off'){
    const groove=rule?.groove||song.groove;
    html+='<details class="groove-list"><summary>Groove · '+esc(groove)+'</summary>'+
      '<div role="group" aria-label="Groove">'+choices.groove.map(v=>button('groove',v,v,v===groove)).join('')+'</div></details>';
  }
  if(rhythmOnly)return html;
  html+=rule?.chords==='Off'?restore('chords'):picks('Chords','style',choices.style,rule?.style||song.style);
  html+=rule?.bass==='Off'?restore('bass'):picks('Bass','line',choices.line,rule?.line||song.line);
  if(rule && rule.chords!=='Off'){
    html+=picks('Piano riff','riff',feelChoices.riff,rule.riff||'Off');
    const hints={Answer:'A gentle reply every two bars.',Climb:'A rising figure for instrumental breaks.',
      Cascade:'A descending hook that follows the chords.'};
    if(hints[rule.riff])html+='<p class="tip">'+hints[rule.riff]+' Use the Chords fader to mix it.</p>';
  }
  return html;
}

export function feelPanel(song, chart, index, {btn,esc,clock}){
  const cues=sectionMap(song,chart);
  const cue=cues[index]||cues[0];
  if(!cue)return '<p class="tip">Add lyrics or chords in Chart to start arranging.</p>';
  const {rule,initial,final}=cue;
  const bars=(cue.end-cue.start)/chart.measure;
  const name=id=>instruments.find(p=>p.id===id)?.name||'Off';
  const band=chart.rhythmOnly?'Drums only':[name(rule.chords||song.chords),name(rule.bass||song.bass)].join(' · ');
  const slider=(field,label,value)=>'<label class="fader"><b>'+label+'</b><input type="range" data-feel="'+field+
    '" min="1" max="100" aria-label="'+label+' energy" value="'+value+'"><output>'+value+'</output></label>';
  const hits=rule.pattern?'<div class="beat-grid" aria-label="Custom drum pattern">'+
    rule.pattern.map((lane,i)=>'<div><small>'+['Kick','Snare','Hi-hat','Rim'][i]+'</small>'+
      [...lane].map(hit=>'<i class="'+(hit==='1'?'hit':'')+'"></i>').join('')+'</div>').join('')+'</div>':'';
  return '<div class="feel-heading"><em>Section dynamics</em>'+btn('prompt','copy','Get formatting prompt','AI prompt','subtle')+'</div>'+
    '<div class="feel-map">'+cues.map((c,i)=>
      '<button data-act="cue" data-i="'+i+'" aria-label="Select '+esc(c.label)+'" aria-pressed="'+(cue===c)+'">'+
      '<b>'+esc(c.label)+'</b><span style="--from:'+c.initial+'%;--to:'+c.final+'%"></span><small>'+clock(c.start*60/song.bpm)+'</small></button>').join('')+'</div>'+
    '<div class="feel-heading"><div><b>'+esc(cue.label)+'</b> · '+Number(bars.toFixed(2))+(bars===1?' bar':' bars')+
    '<small>'+esc(cue.rhythm)+' · '+esc(band)+'</small></div>'+
    btn('hear-section','play','Hear section','Hear section','hear')+'</div>'+
    '<div class="energy-sliders">'+slider('energy','Start',initial)+slider('endEnergy','End',final)+'</div>'+
    hits+
    bandControls(song,chart.rhythmOnly,esc,rule)+
    '<p class="tip">Changes here affect only this section. Preview starts here, even on a later chorus.</p>'+
    btn('reset-feel',null,'Reset song dynamics','Reset song dynamics','subtle reset-feel');
}
