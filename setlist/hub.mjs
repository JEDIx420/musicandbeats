// The library is local to this browser. Entering Setlists never selects a song
// or writes to storage. Only loading a set enters the performance controls.
function tape(canvas) {
  canvas.width=80;
  canvas.height=64;
  const ctx=canvas.getContext('2d');
  const ink='#101423', metal='#9eaab5', paper='#fff3dc';
  function rect(x,y,w,h,color){
    ctx.fillStyle=color;
    ctx.fillRect(x,y,w,h);
  }
  rect(9,54,62,3,'#0004');
  rect(15,57,50,1,'#0002');
  for(const i of [2,1,0]){
    const x=9+i*4,y=20-i*6;
    rect(x+2,y,53,36,ink);
    rect(x,y+2,57,32,ink);
    rect(x+2,y+2,53,32,'#414c5b');
    rect(x+3,y+2,51,1,metal);
    rect(x+5,y+5,47,22,[paper,'#ffad77','#b8a4ff'][i]);
    rect(x+5,y+14,47,11,'#64cfbd');
    rect(x+9,y+8,28,1,'#5a6173');
    rect(x+9,y+10,17,1,'#5a6173');
    rect(x+10,y+13,37,10,ink);
    rect(x+23,y+16,11,4,'#54667a');
    for (const dx of [16,41]){
      rect(x+dx-3,y+16,6,4,paper);
      rect(x+dx-2,y+15,4,6,paper);
      rect(x+dx-1,y+17,2,2,ink);
    }
    rect(x+11,y+31,35,4,ink);
    rect(x+13,y+29,31,5,ink);
    rect(x+14,y+30,29,4,'#637284');
    for (const dx of [16,39])rect(x+dx,y+31,2,2,ink);
    for (const dx of [3,52])rect(x+dx,y+31,2,2,metal);
  }
}

export function createHub(el,{btn,esc,ico,logo,db}){
  const find=sel=>el.querySelector(sel);
  const art=()=>'<canvas width="80" height="64" class="tape" aria-hidden="true"></canvas>';
  function paint(time=0){
    if(el.hidden)return;
    const canvas=find('.panorama canvas');
    if(canvas)drawLandscape(canvas,'dusk',0,time);
  }
  function library(){
    const cards=db.lists.map((set,i)=>{
      const n=set.songs.length;
      const tracks=set.songs.slice(0,3).map(s=>esc(s.title)).join('  ·  ');
      return '<button class="album" data-act="list" data-id="'+i+'" aria-label="Open '+esc(set.name)+'">'+
        '<span class="sleeve"><canvas aria-hidden="true"></canvas><small>'+n+(n===1?' song':' songs')+'</small></span>'+
        '<span class="album-label"><b>'+esc(set.name)+'</b><small>'+(tracks||'Add a song with AI')+'</small></span>'+ico('arrow')+'</button>';
    });
    return '<div class="archive-title"><h1>Saved setlists</h1>'+btn('new','plus','Create setlist','Create setlist','orange')+'</div>'+
      (cards.length?'<div class="albums">'+cards.reverse().join('')+'</div>':
        '<div class="shelf-empty">'+art()+'<h2>No saved setlists yet</h2><p>Save your first set to play it again here.</p></div>')+
      '<div class="local-note"><small>Saved in this browser on this device</small>'+
      btn('restore','upload','Restore backup','Restore backup','subtle')+'</div>';
  }
  function home(){
    const n=db.lists.length;
    return '<div class="panorama"><canvas aria-hidden="true"></canvas><div><em>Backing tracks</em>'+
      '<h1>Setlists</h1></div></div>'+
      '<div class="hub-choices">'+
        '<button data-act="new" aria-label="Create setlist"><canvas width="80" height="64" class="synth" aria-hidden="true"></canvas>'+
        '<span><b>Create setlist</b><small>Arrange up to '+SongLibrary.maxSongs+' songs with AI</small></span><i>'+ico('plus')+'</i></button>'+
        '<button data-act="library" aria-label="Saved setlists">'+art()+
        '<span><b>Saved setlists</b><small>'+(n?n+(n===1?' set':' sets')+' in this browser':'Reopen a set or restore a backup')+'</small></span><i>'+ico('arrow')+'</i></button>'+
      '</div>';
  }
  function show(saved){
    el.hidden=false;
    el.classList.toggle('archive',saved);
    el.innerHTML='<div class="hub-head">'+logo+'<div class="grill"></div>'+
      (saved?btn('home','back','Back to Setlists','Setlists'):btn('studio','back','Return to Jam Studio','Studio'))+'</div>'+
      '<button class="hub-monitor" data-act="disconnect" hidden></button>'+
      (saved?library():home());
    if(find('.tape'))tape(find('.tape'));
    if(!saved)drawPatchArt(find('.synth'),'chords',0,'#ff9259','neon');
    el.querySelectorAll('.album').forEach(row=>{
      const i=Number(row.dataset.id);
      drawLandscape(row.querySelector('canvas'),db.lists[i].songs[0]?.theme || SongLibrary.themes[i%SongLibrary.themes.length]);
    });
    paint();
    el.scrollTop=0;
    find('h1').tabIndex=-1;
    find('h1').focus({preventScroll:true});
  }
  return {show,paint};
}
