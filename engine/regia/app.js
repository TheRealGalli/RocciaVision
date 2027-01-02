'use strict'
const $=s=>document.querySelector(s),el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text??''})
const field=id=>$('#'+id),val=id=>field(id).value,n=id=>Number(val(id))
const video=$('video'),audio=$('audio'),wave=$('canvas'),image=field('image'),msg=field('message')
const fmt=x=>Number(x).toFixed(3)+' s'
const cameras=[['','Di scena'],['locked','Fissa'],['dolly','Carrello'],['orbit','Orbita'],['crane','Gru'],['dive','Tuffo'],['vertigo','Dolly zoom'],['loop','Giro completo']]
const opts=(select,pairs)=>select.replaceChildren(...pairs.map(([value,text])=>new Option(text,value)))
opts(field('camera'),cameras)
let data,active,playing=false,cuts=[],busy=false
const song=()=>data.songs.find(s=>s.id===val('song'))
const template=()=>data.templates.find(t=>t.id===val('template'))
function message(text,error=false){msg.textContent=text;msg.className=error?'error':''}
async function request(url,body){
 let upload
 if(body?.template==='asset'&&field('model').files[0]){
  upload=new FormData();upload.append('request',JSON.stringify(body));upload.append('model',field('model').files[0])
 }
 const res=await fetch(url,upload?{method:'POST',body:upload}:body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
 const result=await res.json()
 if(!res.ok)throw Error(result.error||'Sessione terminata. Riapri Roccia Vision.')
 return result
}
field('review').onclick=async()=>{
 // Reserve the new tab while the user gesture is active. Keep unsaved cuts
 // in Regia, and never send local filenames or upload a selected model.
 const tab=window.open('about:blank','_blank')
 if(tab)tab.opener=null
 field('review').disabled=true
 audio.pause();video.pause()
 try{
  const target=active?{project:active.project,[active.kind==='edit'?'edit':'work']:active.name}:{}
  const {url}=await request('monitor',target)
  if(tab&&!tab.closed)tab.location.replace(url)
  else{
   message('Il browser ha bloccato la nuova scheda. ')
   const link=el('a','Apri Monitor ↗')
   Object.assign(link,{href:url,target:'_blank',rel:'noopener noreferrer'})
   msg.append(link)
  }
 }catch(e){tab?.close();message(e.message,true)}
 finally{field('review').disabled=false}
}
function button(label,fn){
 const b=el('button',label);b.type='button';b.onclick=fn;return b
}
function download(label,url){
 if(!url)return
 const a=el('a',label);a.href=url;a.download=url.split('/').pop()
 field('files').append(a)
}
// The controls and the JSON editor share one recipe.
function controls(){
 const host=field('params'),kind=template().kind
 host.replaceChildren()
 if(kind==='model')return
 let r
 try{r=JSON.parse(val('recipe'))}catch{return}
 if(!r||typeof r!=='object')return
 const update=()=>{field('recipe').value=JSON.stringify(r,null,2)}
 const items=kind==='set'?r.objects:kind==='rig'?[...(Array.isArray(r.chains)?r.chains:[]),...(Array.isArray(r.fibers)?r.fibers:[])]:[r]
 if(!Array.isArray(items)||!items.length||!items.every(item=>item&&typeof item==='object'))return
 const pick=el('select'),editor=el('div')
 opts(pick,items.map((s,i)=>[i,s.id||s.name||(s.from+' → '+s.to)]))
 if(kind!=='vault'){
  const label=el('label',kind==='set'?'Elemento del set':'Catena o fibra')
  label.append(pick);host.append(label)
  pick.selectedIndex=Math.max(0,items.findIndex(v=>['gnomone','rubino'].includes(v.id)))
 }
 host.append(editor)
 function showFields(){
  editor.replaceChildren()
  const item=items[+pick.value]
  const row=(...values)=>{const box=el('div');box.className='two';box.append(...values);editor.append(box)}
  function prop(obj,key,title,init,min,max,step=.1){
   const label=el('label',title),i=el('input')
   if(typeof init==='string')i.type='color'
   else Object.assign(i,{type:'number',step,min,max,required:true})
   i.value=obj[key]??init
   i.oninput=()=>{if(i.checkValidity()){obj[key]=i.type==='number'?+i.value:i.value;update()}}
   label.append(i);return label
  }
  const color=()=>prop(item,'color','Colore','#ccd4df')
  if(kind==='vault'){
   row(prop(item,'bays','Campate',18,5,48,1),prop(item,'power','Esponente',5,2,16),prop(item,'accent','Accento','#ff2138'))
  }else if(kind==='set'){
   row(color(),prop(item,'metal','Metallo',0,0,1,.01),prop(item,'density','Densità',1,.05,16,.01))
   for(const [key,init,lo,hi,title] of [['at',[0,0,0],-10000,10000,'Pos.'],['size',[1,1,1],.001,10000,'Dim.'],['rotate',[0,0,0],-10000,10000,'Rot.']]){
    if(!Array.isArray(item[key]))continue
    row(...init.map((v,i)=>prop(item[key],i,title+' '+'XYZ'[i],v,lo,hi,'any')))
   }
   if(item.repeat&&typeof item.repeat==='object')row(prop(item.repeat,'count','Istanze',2,2,2048,1))
   row(prop(r,'world','Ambiente','#353b44'),prop(r,'focusShare','Quota in vista',.8,0,.9,.05))
  }else if(item.lengths){
   row(color(),prop(item,'jointColor','Giunto','#ffffff'),prop(item,'radius','Raggio',20,.5,180))
   if(typeof item.power==='number')row(prop(item,'power','Esponente della sezione',2,1.05,16,.05))
  }else{
   row(color(),prop(item,'strands','Fili',1,1,128,1),prop(item,'twist','Torsione',0,-16,16,'any'))
  }
 }
 pick.onchange=showFields;showFields()
}
field('recipe').oninput=controls

function formPreset(){
 const t=template()
 field('modelLabel').hidden=t.kind!=='model'
 field('geometry').hidden=t.kind==='model'
 field('model').value=''
 field('recipe').value=JSON.stringify(t.recipe,null,2)
 controls()
 field('size').value=t.kind==='rig'?'960,540':'576,720'
 field('size').lastElementChild.disabled=t.kind==='set'
 field('camera').value=''
 field('count').value=t.kind==='set'?'262144':'65536'
 field('light').value=t.kind==='set'?'1.15':'1.05'
}
function preview(url,film=false){
 audio.pause()
 video.pause()
 if(!url){
  image.hidden=video.hidden=true
  image.removeAttribute('src');video.removeAttribute('src');video.removeAttribute('poster')
  field('blank').textContent=active?.missing||'Crea il primo provino'
  field('blank').hidden=false
  return
 }
 field('blank').hidden=true
 image.hidden=film;video.hidden=!film
 if(film){
  if(video.getAttribute('src')!==url){video.removeAttribute('poster');if(active?.poster)video.poster=active.poster
   video.src=url}
 }else image.src=url
 for(const b of document.querySelectorAll('#buttons button,#passes button'))b.classList.toggle('active',b.dataset.url===url)
}
function show(t){
 if(!t)return
 active=t
 const choice=(label,url,isFilm=false)=>{
  const b=button(label,()=>preview(url,isFilm));b.dataset.url=url;return b
 }
 field('title').textContent=t.name.charAt(0).toUpperCase()+t.name.slice(1)
 field('spec').textContent=t.kind==='recipe'?'Solo ricetta':t.size.join(' × ')+'   /   '+t.fps+' fps   /   '+t.frames+' f'+(t.count?'   /   '+t.count.toLocaleString('it-IT')+' punti':'')
 field('inspect').textContent=t.missing?'FILE MANCANTI':t.delivery==='pass'?'MP4 VERIFICATO':t.kind==='edit'?'MONTAGGIO':t.quality==='pass'?'REGIA VERIFICATA':'DA RIVEDERE'
 field('buttons').replaceChildren()
 field('passes').replaceChildren()
 if(t.video)field('buttons').append(choice('Video',t.video,true))
 if(t.sheet&&t.kind!=='edit')field('buttons').append(choice('Provino',t.sheet))
 for(const p of t.passes||[])field('passes').append(choice(p.title,p.url))
 preview(t.video||t.sheet||t.poster,!!t.video)
 field('files').replaceChildren()
 download('MP4',t.video);download('Master',t.master);download('Verifica',t.review);download(t.kind==='edit'?'Copertina':'Tavola',t.sheet);download('Ricetta',t.recipe);download('Controlli',t.report);download('Blender',t.blend);download('Riferimenti AI',t.kit)
 if(t.kind==='recipe'){
  field('song').value=''
  field('start').value=0
  formPreset();sync()
 }else if(t.kind==='edit')formPreset()
 if(t.clockEdit&&!t.clock){
  const c=t.clockEdit
  field('song').value=data.songs.find(s=>s.project===t.project&&s.file===c.music?.file)?.id||''
  field('start').value=c.offset??0;field('duration').value=+t.duration.toFixed(5);field('fps').value=t.fps
  sync(c.source)
 }
 if(t.clock){
  const m=data.songs.find(s=>s.project===t.project&&s.file===t.clock.music?.file)
  field('song').value=m?.id||''
  field('start').value=t.clock.offset??0
  field('duration').value=t.duration
  field('fps').value=t.fps
  const preset=data.templates.find(x=>x.recipe.name===t.preset?.name&&x.kind===t.kind)||data.templates.find(x=>x.kind===t.kind)
  if(preset){
   field('template').value=preset.id;formPreset()
   field('recipe').value=JSON.stringify(t.preset??preset.recipe,null,2);controls()
  }
  for(const [id,v] of [['count',t.count],['size',t.size.join(',')],['camera',t.shot?.camera||'']])
   if([...field(id).options].some(opt=>opt.value===String(v)))field(id).value=v
  field('light').value=t.shot?.light?.exposure??(t.kind==='set'?1.15:1.05)
  sync(t.clock.source)
 }
 if(t.missing||t.note)message([t.missing,t.note].filter(Boolean).join(' '),!!t.missing||t.kind!=='edit')
 for(const b of field('list').children)b.classList.toggle('selected',b.dataset.id===t.project+'/'+t.name)
}
function sync(preferred){
 const t=song(),start=n('start'),end=start+n('duration')
 const old=preferred??val('cue')
 const sections=(t?.sections||[]).filter(s=>s.from>start&&s.from<end)
 opts(field('cue'),[['auto',t?'Cassa dopo una pausa':'Metà presa'],...sections.map(s=>[s.name,s.name+' · '+fmt(s.from)])])
 if(sections.some(s=>s.name===old))field('cue').value=old
 field('track').textContent=t?t.title+'  /  '+t.version+'  ·  '+t.bpm+' BPM':'Senza musica'
 field('start').disabled=field('cue').disabled=field('listen').disabled=!t
 field('begin').textContent=fmt(start);field('end').textContent=fmt(end)
 if(t&&audio.getAttribute('src')!==t.url)audio.src=t.url
 audio.pause();draw()
}
function draw(){
 if(!data)return
 const t=song(),ctx=wave.getContext('2d'),d=n('duration'),start=n('start')
 const w=wave.width=Math.floor(wave.clientWidth*2),h=wave.height=116
 if(!d)return
 const line=(p,a,b,color,width=2)=>{ctx.fillStyle=color;ctx.fillRect(Math.floor(p*w),a,width,b-a)}
 line(0,59,61,'#44444a',w)
 for(let i=0;i<32;i++)line(i/32,0,i%4?7:13,'#59595d')
 for(const [ch,sign] of [['kick',-1],['snare',1]])for(const hit of t?.[ch]||[]){
  const [at,v]=Array.isArray(hit)?hit:[hit,1]
  if(at<start||at>=start+d)continue
  line((at-start)/d,60,60+sign*48*Math.min(1,Math.max(.15,v)),sign<0?'#eae8e2':'#9d9da2',4)
 }
 const fixed=t?.sections?.find(s=>s.name===val('cue')&&s.from>start&&s.from<start+d)
 let at=fixed?fixed.from-start:d/2
 if(t&&!fixed){
  let best=-1,previous=start
  for(const h of t.kick){
   const time=Array.isArray(h)?h[0]:h
   if(time<start)continue
   const x=(time-start)/d,weight=(time-previous)*(1-Math.abs(x-.5))
   if(x>.16&&x<.84&&weight>best){at=time-start;best=weight}
   previous=time
  }
 }
 line(at/d,0,h,'#ff4244',4)
 field('beat').textContent=(fixed?.name||'Accento')+' · f '+Math.round(at*n('fps'))
 const time=playing?audio.currentTime-start:video.hidden?0:video.currentTime
 field('tc').textContent=fmt(Math.max(0,time))
 line(Math.max(0,time)/d,0,h,'#f3d9b2',2)
}
async function listen(offset=0){
 try{video.pause();audio.currentTime=n('start')+offset;await audio.play()}catch(e){message(e.message,true)}
}
audio.onplay=()=>{playing=true;field('listen').textContent='Ⅱ  Pausa'}
audio.onpause=()=>{playing=false;field('listen').textContent='▶  Ascolta'}
video.onplay=()=>audio.pause()
video.ontimeupdate=draw
audio.ontimeupdate=()=>{if(audio.currentTime>=n('start')+n('duration'))audio.pause();draw()}
wave.onclick=e=>{if(song())listen(n('duration')*e.offsetX/wave.clientWidth)}
field('listen').onclick=()=>playing?audio.pause():listen()
window.onresize=draw
function timeline(){
 field('timeline').replaceChildren(...cuts.map((c,i)=>{
  const block=el('div'),row=el('div');row.className='line'
  const end=el('input');end.type='number';end.min=1;end.max=c.max;end.value=c.end;end.setAttribute('aria-label','Fine esclusa')
  end.onchange=()=>c.end=+end.value
  const cam=el('select');opts(cam,cameras);cam.value=c.camera;cam.onchange=()=>c.camera=cam.value
  row.append(el('span',c.work+' → f'),end,button('×',()=>{cuts.splice(i,1);timeline()}))
  block.append(row,cam);return block
 }))
 field('export').disabled=!cuts.length||busy
}
field('add').onclick=()=>{
 if(!active?.clock)return message('Apri una presa da montare.',true)
 const {project,name:work,frames:max,clock}=active,prev=cuts.at(-1)
 if(prev&&prev.project!==project)return message('Usa un unico progetto per il montaggio.',true)
 if(prev&&prev.end>=max)return message('Accorcia il taglio precedente per lasciare spazio a questa presa.',true)
 cuts.push({project,work,end:prev?max:clock.frame,max,camera:''});timeline();message('')
}
function tab(edit){
 field('make').classList.toggle('active',!edit);field('cut').classList.toggle('active',edit)
 field('edit').hidden=!edit;field('take').hidden=edit;timeline()
}
field('make').onclick=()=>tab(false);field('cut').onclick=()=>tab(true)
async function load(focus){
 const before=val('song')
 data=await request('library')
 opts(field('template'),data.templates.map(t=>[t.id,t.title+'  ·  '+({rig:'Scheletro',vault:'Trasformazione',set:'Set Blender',model:'File locale'})[t.kind]]))
 opts(field('song'),[['','Senza musica'],...data.songs.map(s=>[s.id,s.title+' · '+s.version])])
 opts(field('imports'),data.imports.map(s=>[s.id,s.title+' · '+s.version]))
 field('list').replaceChildren(...data.takes.map(t=>{
  const b=button('',()=>{message('');show(t)})
  b.dataset.id=t.project+'/'+t.name
  if(t.sheet){const i=el('img');i.src=t.sheet;i.alt='';i.loading='lazy';b.append(i)}
  b.classList.toggle('incomplete',!!t.missing)
  b.append(el('span',t.name+'   ·   '+(t.missing?(t.kind==='edit'?'Montaggio incompleto':'Ricetta disponibile'):t.kind==='edit'?'Montaggio':t.video?'MP4':'Provino')))
  return b
 }))
 const target=focus||active
 const current=data.takes.find(t=>t.name===target?.name&&t.project===target?.project)||data.takes.find(t=>t.video&&t.kind!=='edit')||data.takes[0]
 if(!current&&active){
  active=null
  for(const id of ['buttons','passes','spec','inspect','files'])field(id).replaceChildren()
  field('title').textContent='Monitor'
  preview()
 }
 if(!active&&current||focus?.name)show(current)
 else if(!current||focus?.imported){
  field('song').value=data.songs.find(x=>x.project===focus?.project)?.id||before||data.songs[0]?.id||''
  field('start').value=0;formPreset();sync()
 }else show(current)
}
async function job(body){
 if(busy)return
 busy=true
 const bar=$('progress')
 try{
  for(const b of document.querySelectorAll('.job'))b.disabled=true
  if(body)await request('jobs',body)
  for(;;){
   const s=await request('status')
   if(!s.busy){
    if(s.error)throw Error(s.error)
    if(s.name||s.imported){message('Salvato in '+s.project+(s.name?' / '+s.name:''));await load(s)}
    break
   }
   field('status').textContent='●  IN LAVORAZIONE';message(s.label+' · '+Math.round(s.fraction*100)+'%')
   bar.hidden=false;bar.value=s.fraction
   await new Promise(resolve=>setTimeout(resolve,750))
  }
 }catch(e){message(e.message,true)}
 finally{
  field('status').textContent='●  LOCALE';busy=false;bar.hidden=true
  for(const b of document.querySelectorAll('.job'))b.disabled=false
  field('import').disabled=!data?.imports.length;field('export').disabled=!cuts.length
 }
}
field('take').onsubmit=e=>{
 e.preventDefault()
 try{
  const args={action:'take',template:val('template'),reuse:active?.name,song:val('song'),start:n('start'),duration:n('duration'),cue:val('cue'),
   fps:n('fps'),size:val('size').split(',').map(Number),count:n('count'),camera:val('camera'),exposure:n('light'),
   recipe:JSON.parse(val('recipe')),mode:e.submitter?.value||'proof'}
  job(args)
 }catch(e){message('Ricetta non valida · '+e.message,true)}
}
field('edit').onsubmit=e=>{e.preventDefault();job({action:'edit',cuts})}
field('import').onclick=()=>job({action:'import',id:val('imports')})
field('reset').onclick=formPreset
field('template').onchange=formPreset
field('song').onchange=()=>{field('start').value=0;sync()}
for(const id of ['start','duration'])field(id).oninput=()=>sync()
for(const id of ['fps','cue'])field(id).onchange=draw
field('reload').onclick=()=>load().catch(e=>message(e.message,true))
load().then(()=>job()).catch(e=>message(e.message,true))
