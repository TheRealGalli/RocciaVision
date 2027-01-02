import {layout,validateSequence} from './sequence.js'
import {drawCloud,studyPose} from './cloud.js'
import {exampleCloud} from './example.js'
import {Device,installPen} from './device.js'
import {Stage} from './stage.js'
import {handoff,suggestions} from './discover.js'
import {Transport} from './transport.js'
import {Player} from './player.js'
import {validateLink,beatLabel,pulse} from './audio.js'

const $=id=>document.getElementById(id)
const show=(id,on)=>$(id).hidden=!on
const text=(id,value)=>$(id).textContent=value
const press=(id,on)=>$(id).setAttribute('aria-pressed',String(!!on))
const say=t=>text('message',t)
const bound=(v,a,b)=>Math.max(a,Math.min(b,v))
const clone=structuredClone
const serial=JSON.stringify
const pad=v=>String(v).padStart(2,'0')
const canvas=$('canvas'),pen=$('ink'),ctx=canvas.getContext('2d')
const demo=exampleCloud()
const defaults=()=>({turn:0,tilt:0,size:78,part:null,pin:null})
const output=new Stage({onStatus:(t,s)=>{
 show('black',s.active);press('black',s.black);text('black',s.black?'Mostra':'Nero')
 text('projector',s.active?'Chiudi uscita':'Proietta ↗');say(t)
}})
const clock=new Transport({audio:$('audio'),onStatus:say})
const player=new Player({video:$('video'),onStatus:say,onReady:()=>{if(!playing)paint()}})
let project='',data={},draftName='',revision=0,d=null,opened='',rows=[],total=0,index=0,local=0
let view=defaults(),model=demo,object=true,point=null,hits=[],stroke,drag,comparing=false,history=[],future=[]
let mixes=[],link=null,blob='',audioTitle='',playing=false,serialPlay=0,pending=null
let sceneSource=null,previewFile='',previewRoot='',modalVersion=0,previewFailed=false
let annotationId='',selectedAudio='',epoch=0
let originalCut=null,ruler=null,editPart=null,modifiedCloud=null,savingPart=false
const shot=()=>d?.shots[index]
const work=()=>data.works?.find(w=>w.name===shot()?.work)
const row=()=>rows.find(r=>r.id===shot()?.id)
const frame=()=>row()?row().from+local:0
const srcFrame=()=>Math.round(((shot()?.first||0)+local)*(work()?.fps||24)/(d?.fps||24))
const seconds=()=>frame()/(d?.fps||24)
const dirty=()=>!!originalCut||!!d&&serial(d)!==opened
const fresh=()=>!dirty()||confirm('Lasciare la bozza senza salvare le modifiche locali?')
const useView=()=>comparing&&!editPart?defaults():view
const device=new Device({getValue:()=>view.size/100,onStatus:t=>{text('midiStatus',t);say(t);macro()},onValue:v=>{
 view.size=Math.round(100*v);comparing=false;syncView();paint()
}})
function error(e){say(e.message||'Riprova.')}
function bind(id,fn){$(id).onclick=async()=>{try{await fn()}catch(e){error(e)}}}
async function request(o){
 const r=await fetch(typeof o==='string'?o:'request',typeof o==='string'?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:serial(o)})
 const value=await r.json()
 if(!r.ok)throw Error(value.error||'Sessione terminata. Riapri il Monitor.')
 return value
}
const rpc=(op,args={})=>request({do:op,project,...args})
function download(name,obj){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}))
 a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function erase(){
 stroke=null;pen.getContext('2d').clearRect(0,0,pen.width,pen.height);show('erase',false)
}
function annotations(active){
 show('ink',active);press('annotate',active)
 text('annotate',active?'Fine tratto':'✎ Segna')
}
installPen(pen,{onStroke:s=>{stroke=s;show('erase',true);say('Ultimo tratto pronto in Scopri. Puoi copiarne i riferimenti o salvarlo.')}})
bind('annotate',()=>{pause();annotations(pen.hidden)})
bind('erase',erase)

function segment(w,f){
 return w?.segments?.find(seg=>f>=seg.first&&f<seg.first+seg.frames)
}
function preview(){return segment(work(),srcFrame())?.model}
function thumbnails(){
 if(!sceneSource||!d||object)return
 const mini={bounds:sceneSource.bounds,points:sceneSource.points.filter((_,i)=>i%Math.max(1,Math.floor(sceneSource.points.length/1800))===0)}
 for(const [i,b] of [...$('strip').children].entries()){
  if(b.querySelector('canvas')||Math.abs(i-index)>12)continue
  const s=d.shots[i],w=data.works.find(w=>w.name===s.work),seg=segment(w,s.first*(w?.fps||24)/d.fps)
  if(seg?.model!==sceneSource.file||w.video||w.poster||w.sheet)continue
  const thumb=document.createElement('canvas')
  thumb.width=160;thumb.height=120;thumb.setAttribute('aria-hidden','true')
  drawCloud(thumb.getContext('2d'),160,120,mini,studyPose(defaults(),s.camera||seg.camera,.13))
  b.prepend(thumb)
 }
}
function proxy(file){
 if(previewFile===file&&previewRoot===project)return
 previewFile=file;previewRoot=project;sceneSource=null;previewFailed=false
 const version=++epoch
 if(!file)return
 if(model.file===file&&model.project===project){sceneSource=model;return}
 rpc('cloud',{file}).then(obj=>{
  if(version===epoch){sceneSource={...obj,project};thumbnails();if(!playing)paint()}
 }).catch(e=>{if(version===epoch){previewFailed=true;error(e);paint()}})
}
function paint(){
 const w=canvas.width,h=canvas.height,s=shot(),src=work()
 const marker=object?'object':s?.id+'-'+local
 if(marker!==annotationId){annotationId=marker;erase()}
 ctx.fillStyle='#000';ctx.fillRect(0,0,w,h)
 const hasMedia=!object&&!s?.off&&!!(src?.video||src?.poster||src?.sheet)
 const file=!object&&!s?.off?preview():null
 proxy(file)
 player.update(hasMedia?src:null,srcFrame(),playing)
 let label='',empty='',hint='',visual=false
 const v=useView(),force=$('kick').checked?pulse(link,seconds()):0
 if(object){
  hits=drawCloud(ctx,w,h,editPart&&!comparing?modifiedCloud:model,{...v,part:editPart?null:v.part,size:Math.min(100,v.size+force*13),pin:null})
  label=model.points.length.toLocaleString('it-IT')+' / '+model.count.toLocaleString('it-IT')+' punti'
  hint=editPart?(comparing?'Originale':'Anteprima del ritocco'):'Trascina per ruotare · clic per indicare'
  visual=true
 }else if(!s||s.off){
  empty=d.fixed?'Spazio da coprire · '+s.frames+' fotogrammi':'Scena esclusa'
  label=d.fixed?'Nero':'Fuori sequenza'
 }else{
  const state=hasMedia?player.draw(ctx,w,h):'missing'
  if(state==='missing'&&sceneSource){
   const seg=segment(src,srcFrame())
   const t=s.camera?local/Math.max(1,s.frames-1):(srcFrame()-seg.first)/Math.max(1,seg.frames-1)
   drawCloud(ctx,w,h,sceneSource,studyPose(v,s.camera||seg.camera,t,force))
   label='Studio dei punti · RVP'
   hint='Geometria di riferimento · effetti esclusi'
   visual=true
  }else if(state==='video'||state==='poster'||state==='sheet'){
   label={video:'Video sorgente',poster:'Locandina',sheet:'Tavola'}[state]
   hint=s.camera?'Camera applicata nel piano':''
  }else{
   empty=state==='loading'||file&&!previewFailed?'Caricamento…':src?'Ricetta disponibile · anteprima da rigenerare':'Presa mancante · '+s.work
  }
 }
 // The clean output never receives pins, ink, status or library text.
 if(output.active)output.send(canvas)
 if(object&&!editPart&&!comparing&&view.pin!==null){
  const pos=hits.find(x=>x.index===view.pin)
  if(pos){
   const start=ruler&&hits.find(x=>x.index===ruler.index)
   if(start){
    ctx.beginPath();ctx.moveTo(start.x,start.y);ctx.lineTo(pos.x,pos.y);ctx.strokeStyle='#fff3c4';ctx.lineWidth=2;ctx.stroke()
    ctx.fillStyle='#fff3c4';ctx.fillRect(start.x-4,start.y-4,8,8)
   }
   ctx.beginPath();ctx.arc(pos.x,pos.y,12,0,Math.PI*2);ctx.strokeStyle='#ff6a1a';ctx.lineWidth=2;ctx.stroke()
   ctx.fillStyle='#fff3c4';ctx.fillRect(pos.x-2,pos.y-2,4,4)
  }
 }
 const beat=beatLabel(link,seconds())
 text('stamp',object?'Ispezione 3D':('F '+frame()+' · '+d.fps+' fps'+(beat?' · '+beat:'')))
 text('hint',hint);text('tag',label)
 show('empty',!!empty);text('empty',empty)
 if(!object){
  text('clock',seconds().toFixed(2)+' / '+(total/d.fps).toFixed(2)+' s')
  $('scrub').value=frame()
  const line=$('strip').children[index]?.querySelector('em')
  if(line)line.style.width=(100*(local+1)/s.frames)+'%'
 }
 if(!visual&&object)hits=[]
}
new ResizeObserver(()=>{
 const rect=canvas.getBoundingClientRect(),scale=Math.min(devicePixelRatio||1,1550/rect.width,1200/rect.height)
 for(const c of [canvas,pen]){c.width=Math.round(rect.width*scale);c.height=Math.round(rect.height*scale)}
 erase();paint()
}).observe(canvas)
function pause(){
 serialPlay++;playing=false;clock.pause();text('play','▶ Prova')
 if(!object)player.update(shot()?.off?null:work(),srcFrame(),false)
}
function seek(f){
 f=bound(f,0,total-1)
 const r=rows.find(x=>x.from<=f&&x.to>f)
 if(!r)return
 local=f-r.from
 const i=d.shots.findIndex(s=>s.id===r.id)
 if(i!==index){index=i;sync()}
 else paint()
}
function run(id){
 if(!playing||id!==serialPlay)return
 const f=Math.floor(clock.time()*d.fps)
 if(f>=total||clock.ended){pause();seek(Math.min(f,total-1));say('Fine della prova.');return}
 if(f!==frame())seek(f)
 requestAnimationFrame(()=>run(id))
}
bind('play',async()=>{
 if(playing){pause();return}
 annotations(false);erase()
 if(!row()||frame()>=total-1||clock.ended)seek(0)
 const id=++serialPlay
 playing=true;text('play','Ⅱ Pausa')
 if(!await clock.play(seconds())){if(id===serialPlay)pause();return}
 if(id===serialPlay)run(id)
})
$('scrub').oninput=e=>{pause();seek(+e.target.value)}
function accents(){
 const c=$('beats')
 show('beats',!!link&&!object)
 if(!link||!d||object||!total)return
 const g=c.getContext('2d')
 c.width=Math.max(1,c.clientWidth*2)
 for(const [name,y,color] of [['kick',0,'#72eca2'],['snare',10,'#fff3c4']]){
  g.fillStyle=color
  for(const time of link.hits[name]){
   const x=(time-link.from)*d.fps*c.width/total
   g.fillRect(x,y,4,name==='kick'?8:6)
  }
 }
}
new ResizeObserver(accents).observe($('seek'))
$('beats').onclick=e=>{
 if(!link)return
 const target=total*e.offsetX/$('beats').clientWidth
 let nearest,dist=Infinity
 for(const times of [link.hits.kick,link.hits.snare])for(const t of times){
  const at=Math.round((t-link.from)*d.fps),delta=Math.abs(target-at)
  if(at<total&&delta<dist){dist=delta;nearest=at}
 }
 if(nearest!==undefined){pause();seek(nearest)}
}
function volume(){clock.filter($('filter').checked?useView().size/100:null)}
function macro(){
 show('macro',!object&&!!(audioTitle||$('filter').checked||$('midiStatus').textContent.startsWith('CC ')))
 text('levelLabel',preview()?'Dimensione':'Apertura filtro')
 $('level').value=view.size;text('levelValue',view.size+'%')
 $('level').disabled=!preview()&&!$('filter').checked
}
function syncView(){
 macro()
 const v=useView()
 for(const [key,id,label,unit] of [['turn','turn','degrees','°'],['tilt','tilt','incline','°'],['size','amount','value','%']]){
  $(id).value=v[key];text(label,v[key]+unit);$(id).disabled=comparing
 }
 $('part').value=v.part??'';$('part').disabled=comparing
 const part=view.part??point?.part
 show('touch',!comparing&&part!=null&&model.identity&&model.centers?.[part]&&model.count<=1000000&&model.file.split('/').length===2)
 text('touch','Ritocca parte '+part)
 show('selection',point&&!comparing)
 if(point){
  text('measure',ruler?'Fine misura':'Misura da qui')
  text('distance',ruler?+Math.hypot(...point.position.map((v,i)=>v-ruler.position[i])).toPrecision(5)+' u':'')
  text('pin','Punto '+point.index+' · Parte '+point.part)
  text('xyz',point.position.map(x=>+x.toPrecision(5)).join('  ·  '))
 }
 text('before',comparing?'Dopo':'Prima');press('before',comparing)
 volume()
}
function segmentName(s){
 const w=data.works?.find(v=>v.name===s.work),f=s.first*(w?.fps||24)/d.fps
 return w?.segments?.find(v=>v.first<=f&&f<v.first+v.frames)?.label||s.work
}
function strip(){
 $('strip').replaceChildren(...d.shots.map((s,i)=>{
  const b=document.createElement('button'),r=rows.find(r=>r.id===s.id)
  b.className='shot'+(s.off?' off':'')
  const label=document.createElement('span'),time=document.createElement('small')
  label.textContent=pad(i+1)+'   '+segmentName(s)
  time.textContent=!r?'Esclusa':(r.gap?'Nero · ':'')+(r.from/d.fps).toFixed(2)+' – '+(r.to/d.fps).toFixed(2)+' s'
  b.append(label,time,document.createElement('em'))
  b.title=s.work+' · '+s.first+'–'+(s.first+s.frames-1)+' f'
  b.onclick=()=>{pause();index=i;local=0;sync()}
  return b
 }))
}
function sync(){
 const s=shot(),w=work()
 document.body.classList.toggle('object',object)
 show('spatial',object&&!editPart);show('editing',!object);show('tray',!object)
 show('save',!object);show('plan',!object)
 show('viewSave',object&&!editPart);show('viewLoad',object&&!editPart);show('before',object)
 show('compareCut',!object&&dirty())
 text('compareCut',originalCut?'Dopo':'Prima');press('compareCut',!!originalCut)
 for(const id of ['editing','library','object','devices','timing','save','plan','ask'])$(id).inert=!!originalCut
 show('history',!editPart);show('ask',!editPart);show('sculpt',editPart)
 for(const id of ['sequence','object','library','devices','annotate'])$(id).disabled=!!editPart
 press('sequence',!object);press('object',object)
 $('undo').disabled=!!originalCut||!history.length;$('redo').disabled=!!originalCut||!future.length
 text('dirty',originalCut?'Salvata':dirty()?'Modificata':revision?'R'+revision:'')
 if(object){
  text('name',model.file?model.file.split('/').pop().slice(0,-4):'Planetario')
  text('which',model.file?model.project:'Roccia Vision · Esempio')
  if(editPart){
   text('name','Parte '+editPart.part);text('which','Ritocco · '+model.file)
   text('comparePart',comparing?'Dopo':'Prima');press('comparePart',comparing)
  }
 }else{
  text('name',segmentName(s))
  text('which',s.work+' · '+pad(index+1)+' / '+pad(d.shots.length))
  text('exclude',s.off?'Rimetti scena':d.fixed?'Escludi · nero':'Escludi −'+(s.frames/d.fps).toFixed(2)+' s')
  text('duration',s.frames+' f')
  $('exclude').disabled=!s.off&&d.shots.filter(v=>!v.off).length===1
  $('first').value=s.first;$('frames').value=s.frames;$('camera').value=s.camera||''
  $('back').disabled=index===0;$('forward').disabled=index===d.shots.length-1
  $('timing').value=d.fixed?'fixed':'short';$('timing').disabled=!!(d.music||d.score)
  $('scrub').max=Math.max(0,total-1)
  $('play').disabled=!total
  $('other').value=w?.name||''
  for(const [i,b] of [...$('strip').children].entries()){b.setAttribute('aria-pressed',i===index);b.lastChild.style.width='0'}
  const el=$('strip').children[index]
  if(el)el.parentNode.scrollLeft=Math.max(0,el.offsetLeft-el.parentNode.offsetLeft-el.parentNode.clientWidth/2+el.clientWidth/2)
 }
 $('name').classList.toggle('long',$('name').textContent.length>12)
 syncView();paint();thumbnails();accents()
}
function rebuild(){
 rows=d?layout(d):[]
 total=rows.at(-1)?.to||0
 if(d){
  local=bound(local,0,shot().frames-1)
  strip()
 }
 sync()
}
function snapshot(){return {d:clone(d),index,local,view:clone(view),point:clone(point),object}}
function remember(old){
 history.push(old);if(history.length>60)history.shift()
 future.length=0
}
function recall(from,to){
 if(!from.length||editPart)return
 pause();to.push(snapshot())
 ;({d,index,local,view,point,object}=from.pop())
 comparing=false;erase();rebuild()
 say('Modifica ripristinata.')
}
bind('compareCut',()=>{
 pause();erase();annotations(false)
 if(originalCut){
  ;({d,index,local}=originalCut);originalCut=null
  say('Modifiche ripristinate.')
 }else{
  originalCut={d,index,local}
  const id=shot().id
  d=JSON.parse(opened);index=Math.max(0,d.shots.findIndex(s=>s.id===id))
  say('Confronto con la versione aperta. Premi Dopo per tornare alle modifiche.')
 }
 rebuild()
})
bind('undo',()=>recall(history,future))
bind('redo',()=>recall(future,history))
function change(fn,note){
 pause()
 const old=snapshot()
 try{
  fn();validateSequence(d)
  if(d.shots.every(s=>s.off))throw Error('Mantieni almeno una scena attiva.')
  for(const s of d.shots){
   const w=data.works.find(w=>w.name===s.work)
   if(w?.frames&&s.first+s.frames>Math.ceil(w.frames*d.fps/w.fps))throw Error('Taglio oltre la fine della presa '+s.work+'.')
  }
 }catch(e){d=old.d;index=old.index;local=old.local;sync();error(e);return false}
 if(serial(old.d)!==serial(d))remember(old)
 erase();rebuild();say(note)
 return true
}
function nextId(){
 let i=d.shots.length
 while(d.shots.some(s=>s.id==='s'+i))i++
 return 's'+i
}
bind('exclude',()=>change(()=>{shot().off=!shot().off;local=0},shot().off?'Scena ripristinata.':d.fixed?'Spazio riservato. Rimetti la scena o sostituiscila.':'Presa esclusa. Le successive anticipano.'))
$('timing').onchange=()=>change(()=>{d.fixed=$('timing').value==='fixed'},'Tempi aggiornati.')
bind('apply',()=>change(()=>{
 const s=shot()
 if(!$('first').value||!$('frames').value)throw Error('Indica inizio e durata in fotogrammi.')
 s.first=+$('first').value;s.frames=+$('frames').value
 if($('camera').value)s.camera=$('camera').value
 else delete s.camera
 local=0
},'Piano aggiornato. Il video sorgente conserva la camera originale.'))
bind('split',()=>change(()=>{
 const s=shot()
 if(local<=0||s.off)throw Error('Scegli un fotogramma interno alla scena attiva.')
 const next={...s,id:nextId(),first:s.first+local,frames:s.frames-local}
 s.frames=local;d.shots.splice(++index,0,next);local=0
},'Divisa in due scene. La durata totale resta invariata.'))
for(const [id,delta] of [['forward',1],['back',-1]])bind(id,()=>change(()=>{
 const a=d.shots.splice(index,1);index+=delta;d.shots.splice(index,0,...a)
},'Ordine aggiornato. Verifica gli accenti.'))
function other(){
 const w=data.works.find(w=>w.name===$('other').value)
 if(!w?.source||!w.frames)throw Error('Scegli una presa con sorgente e durata disponibili.')
 return w
}
bind('append',()=>change(()=>{
 const w=other()
 d.shots.splice(++index,0,{id:nextId(),work:w.name,first:0,frames:Math.floor(w.frames*d.fps/w.fps),off:false})
 local=0
},'Presa inserita dopo la selezione.'))
bind('replace',()=>change(()=>{
 const s=shot()
 s.work=other().name;s.first=0;s.off=false;delete s.camera;local=0
},'Presa sostituita. Durata conservata.'))
function baseInfo(){
 const name=$('draft').value
 const rev=name===draftName?revision:0
 text('base',rev?'Parti da R'+rev+'. Salvi una nuova revisione. Cambia nome per conservare una variante.':'Nuova bozza. Usa lettere minuscole, numeri, trattini e trattini bassi.')
 return rev
}
$('draft').oninput=baseInfo
bind('save',()=>{
 pause();text('saveTarget',project);text('conflict','')
 $('draft').value=draftName||'montaggio'
 baseInfo();$('writer').showModal()
})
bind('confirm',async()=>{
 const name=$('draft').value,base=baseInfo()
 if(!/^[a-z0-9][a-z0-9_-]{0,60}$/.test(name))return text('conflict','Nome non valido.')
 $('confirm').disabled=true
 const snap=serial(d),target=d
 try{
  const result=await rpc('save',{name,revision:base,draft:{...d,cursor:{id:shot().id,local}}})
  if(target!==d)return
  revision=result.revision;draftName=name;opened=snap
  $('writer').close();sync()
  say(name+' · R'+revision+' salvata. Gli originali restano intatti.')
 }catch(e){text('conflict',e.message)}finally{$('confirm').disabled=false}
})
bind('plan',async()=>{
 pause()
 const name=draftName||'monitor'
 text('reportTitle','Controllo…');text('summary','Vision sta verificando la sequenza senza generare video.')
 text('details','');show('download',false);$('report').showModal()
 const marker=++modalVersion
 try{
  const result=await rpc('plan',{name,draft:d})
  if(marker!==modalVersion)return
  const p=result.plan
  text('reportTitle','Piano verificato')
  text('summary',p.frames+' fotogrammi · '+p.fps+' fps · '+p.size.join(' × ')+' · '+p.seconds.toFixed(2)+' s')
  text('details',p.timeline.map(s=>s.from+' – '+s.to+'   '+s.work+'   '+(s.camera||'')).join('\n')+
    '\n\n'+p.warnings.join('\n')+'\nIl mix di ascolto esterno e le annotazioni restano nel monitor. La ricetta usa la partitura del progetto.')
  show('download',true);$('download').onclick=()=>download(name+'-piano',result.recipe)
 }catch(e){text('reportTitle','Controlla i tagli');text('summary',e.message)}
})
function resetWorkspace(){
 pause();erase();annotations(false);comparing=false
 history=[];future=[];draftName='';revision=0;opened='';d=null;rows=[];total=0
 index=0;local=0;view=defaults();point=null;ruler=null;sceneSource=null;previewFile='';epoch++
 device.stop();setAudio('','')
}
function parts(){
 $('part').replaceChildren(new Option('Tutto il modello',''),...model.parts.map(p=>new Option(model.partNames?.[p.id]||'Parte '+p.id,p.id)))
}
function inspect(c,standalone=false){
 if(standalone)resetWorkspace()
 pause();ruler=null;model=c;object=true;comparing=false;point=null;view=defaults()
 history=history.filter(x=>!x.object);future=[];erase();annotations(false);parts();sync()
 say('Tocca un punto per indicarlo alla tua AI. Trascina per ruotare.')
}
async function openSequence(value,{name='',rev=0,frame:at}={}){
 validateSequence(value)
 if(!value.shots.length)throw Error('La bozza è vuota. Apri una presa per iniziare.')
 resetWorkspace()
 const {cursor,...sequence}=value
 d=sequence;draftName=name;revision=rev;object=false;opened=serial(d)
 model=demo;parts()
 $('other').replaceChildren(new Option('Scegli una presa',''),...data.works.filter(w=>w.source&&w.frames).map(w=>new Option(w.name,w.name)))
 if(at===undefined&&cursor){
  index=d.shots.findIndex(s=>s.id===cursor.id);local=cursor.local
 }
 rebuild();if(at!==undefined)seek(at)
 const song=data.songs?.find(s=>s.file&&s.file===d.music?.file)
 const file=song?.url||work()?.audioURL
 if(file)setAudio(file,'Audio della presa · '+(d.music?.version||work()?.music?.version||''),null,d.music?.start??work()?.music?.start??0)
 say(project+' · '+(name?name+' / R'+rev:'Nuova sequenza')+' · '+(file?'Mix locale.':'Nessun render avviato.'))
}
async function load(catalog,chosen,kind,value,at,rev){
 if(!fresh())return
 let seq,name='',revision=0,cloud
 const get=args=>request({project:chosen,...args})
 if(kind==='cloud')cloud=await get({do:'cloud',file:value})
 else if(kind==='draft'){
  const record=await get({do:'read',name:value,revision:rev})
  seq=record.draft;name=value;revision=record.revision
 }else if(kind==='edit')seq=await get({do:'edit',name:value})
 else{
  const w=catalog.works.find(x=>x.name===value)
  if(!w?.frames)throw Error('Durata sconosciuta. Verifica i tempi o rigenera la presa con Vision.')
  const segments=w.segments?.length?w.segments:[{first:0,frames:w.frames}]
  seq={schema:'roccia.monitor/1',fps:w.fps,size:w.size,fixed:!!(w.music||w.missingMusic),
   shots:segments.map((s,i)=>({id:'s'+(i+1),work:w.name,first:s.first,frames:s.frames,off:false})),
   ...(w.music?{music:w.music}:{})}
 }
 if(seq){validateSequence(seq);if(!seq.shots.length)throw Error('Bozza vuota. Scegli una presa.')}
 project=chosen;data=catalog
 if(cloud)inspect({...cloud,project},true)
 else await openSequence(seq,{name,rev:revision,frame:at})
 $('picker').close()
}
let loading=0
async function options(){
 const p=$('project').value,seq=++loading,node=$('options')
 node.replaceChildren();text('pickerNote',p?'Leggo le prese…':'Scegli un progetto o esplora il planetario.')
 if(!p)return
 const cat=await request({do:'catalog',project:p})
 if(seq!==loading)return
 function group(label,values,kind){
  if(!values.length)return
  const heading=document.createElement('small');heading.textContent=label;node.append(heading)
  for(const v of values){
   const b=document.createElement('button')
   const id=kind==='cloud'?v.file:v.name
   b.textContent=id+(v.revision?'  /  R'+v.revision:v.frames?'  ·  '+v.frames+' f':'')+
    (kind==='work'&&!v.video&&!v.sheet&&!v.poster?'  ·  Ricetta':'')
   b.onclick=async()=>{try{await load(cat,p,kind,id)}catch(e){text('pickerNote',e.message)}}
   node.append(b)
   if(kind==='draft'&&v.revision>1){
    const select=document.createElement('select')
    select.setAttribute('aria-label','Revisione di '+id)
    select.append(new Option('Riapri revisione precedente…',''))
    for(let i=v.revision-1;i>=Math.max(1,v.revision-100);i--)select.append(new Option('R'+i,i))
    select.onchange=async()=>{try{if(select.value)await load(cat,p,kind,id,0,+select.value)}catch(e){text('pickerNote',e.message)}}
    node.append(select)
   }
  }
 }
 group('Bozze',cat.drafts,'draft');group('Prese',cat.works,'work');group('Modelli a punti',cat.models,'cloud');group('Montaggi',cat.edits,'edit')
 text('pickerNote',node.children.length?'':'Nessuna presa, bozza o nuvola compatibile. Puoi creare opere con Vision dalla chat.')
}
$('project').onchange=()=>options().catch(e=>text('pickerNote',e.message))
function picker(){
 pause();$('project').value=project||$('project').value;$('picker').showModal();$('project').onchange()
}
bind('library',picker)
bind('example',()=>{if(!fresh())return;project='';data={};inspect(demo,true);$('picker').close()})
bind('starter',async()=>{
 if(!fresh())return
 $('starter').disabled=true
 try{
  const result=await request({do:'example'})
  $('project').append(new Option(result.project,result.project))
  const cat=await request({do:'catalog',project:result.project})
  opened=d?serial(d):''
  await load(cat,result.project,'draft',result.draft)
 }catch(e){text('pickerNote',e.message)}finally{$('starter').disabled=false}
})
bind('sequence',()=>{
 if(!d)return picker()
 pause();object=false;comparing=false;erase();annotations(false);sync()
 say('Escludi una scena o verifica i tagli.')
})
bind('object',async()=>{
 if(object)return
 pause()
 const file=preview()||data.models[0]?.file
 if(!file){picker();return}
 if(model.file===file&&model.project===project){
  object=true;erase();annotations(false);sync();return
 }
 const cloud=sceneSource?.file===file?sceneSource:await rpc('cloud',{file})
 inspect({...cloud,project})
})
function move(action){
 const old=snapshot()
 comparing=false;action();remember(old);sync()
}
bind('before',()=>{comparing=!comparing;erase();sync()})
bind('reset',()=>move(()=>{view=defaults();point=null}))
bind('clear',()=>move(()=>{point=null;view.pin=null;ruler=null}))
bind('measure',()=>{ruler=ruler?null:point;sync();say(ruler?'Scegli il secondo punto. La distanza è nelle unità del modello.':'Misura conclusa.')})
function transform(){
 if(!editPart)return
 comparing=false
 const {part}=editPart,center=model.centers[part]
 const fields=['dx','dy','dz'].map(id=>$(id))
 const offset=fields.map(input=>input.valueAsNumber),scale=+$('scale').value/100
 text('ratio',Math.round(scale*100)+'%')
 const valid=fields.every(input=>Number.isFinite(input.valueAsNumber)&&input.checkValidity())
 $('copyPart').disabled=savingPart||!valid||scale===1&&offset.every(x=>!x)
 modifiedCloud=valid?{...model,points:model.points.map(p=>p.part!==part?p:{...p,position:p.position.map((v,i)=>v+(scale-1)*(v-center[i])+offset[i])})}:model
 if(valid)Object.assign(editPart,{scale,dx:offset[0],dy:offset[1],dz:offset[2]})
 sync()
}
bind('touch',()=>{
 pause();erase();annotations(false)
 editPart={model:model.file,identity:model.identity,part:view.part??point.part}
 for(const id of ['dx','dy','dz'])$(id).value=0
 $('scale').value=100;transform()
 say('Confronta il ritocco con Prima. Esci per scartarlo.')
})
for(const id of ['dx','dy','dz','scale'])$(id).oninput=transform
function endPart(){
 editPart=modifiedCloud=null;comparing=false;sync()
}
bind('cancelPart',()=>{endPart();say('Nessuna copia creata.')})
bind('comparePart',()=>{comparing=!comparing;sync()})
bind('copyPart',async()=>{
 if(savingPart)return
 savingPart=true
 const fields=['cancelPart','scale','dx','dy','dz','copyPart']
 for(const id of fields)$(id).disabled=true
 try{
  const {model:file}=await rpc('retouch',{transform:editPart})
  endPart()
  const c=await rpc('cloud',{file})
  inspect({...c,project})
  say('Copia salvata · '+file+' · La sequenza conserva il modello originale.')
 }finally{
  savingPart=false
  for(const id of fields)$(id).disabled=false
  if(editPart)transform()
 }
})
$('part').onchange=e=>move(()=>{view.part=e.target.value===''?null:Number(e.target.value);point=null;view.pin=null})
for(const [id,key] of [['level','size'],['amount','size'],['turn','turn'],['tilt','tilt']]){
 $(id).oninput=e=>{pending??=snapshot();view[key]=+e.target.value;erase();syncView();paint()}
 $(id).onchange=()=>{if(pending){remember(pending);pending=null;sync()}}
}
canvas.onpointerdown=e=>{
 if(!object||drag||comparing||editPart)return
 canvas.setPointerCapture(e.pointerId)
 drag={id:e.pointerId,x:e.clientX,y:e.clientY,old:snapshot()}
}
canvas.onpointermove=e=>{
 if(!drag||drag.id!==e.pointerId)return
 view.turn=bound(Math.round(drag.old.view.turn+(e.clientX-drag.x)*.58),-180,180)
 view.tilt=bound(Math.round(drag.old.view.tilt+(e.clientY-drag.y)*.45),-90,90)
 erase();syncView();paint()
}
canvas.onpointerup=e=>{
 if(!drag||e.pointerId!==drag.id)return
 if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4){
  view=clone(drag.old.view)
  const b=canvas.getBoundingClientRect()
  let closest,dist=16
  for(const p of hits){
   const delta=Math.hypot(p.x*b.width/canvas.width+b.left-e.clientX,p.y*b.height/canvas.height+b.top-e.clientY)
   if(delta<=dist){dist=delta;closest=p}
  }
  if(closest){point=closest;view.pin=point.index;say('Ruota il modello per verificare il punto. Scopri prepara la richiesta per la chat.')}
  else say('Tocca più vicino al modello.')
 }
 remember(drag.old);drag=null;sync()
}
canvas.onlostpointercapture=()=>{if(drag){view=drag.old.view;drag=null;sync()}}
canvas.onkeydown=e=>{
 if(editPart||!e.key.startsWith('Arrow'))return
 e.preventDefault()
 const delta=['ArrowLeft','ArrowUp'].includes(e.key)?-1:1
 if(object)move(()=>{
  if(['ArrowLeft','ArrowRight'].includes(e.key))view.turn=bound(view.turn+delta,-180,180)
  else view.tilt=bound(view.tilt+delta,-90,90)
 })
 else{pause();seek(frame()+delta)}
}
function context(){
 const kind=object?model.file?'cloud':'demo':'work'
 return {kind,project,draft:draftName||undefined,revision:dirty()?0:revision,stroke,view,
  ...(object?{file:model.file,identity:model.identity,point,part:view.part??point?.part}:{work:shot().work,version:work()?.version,shot:shot(),frame:frame(),sourceFrame:srcFrame(),fps:d.fps}),
  audio:link||undefined}
}
bind('ask',()=>{
 pause()
 const c=context(),ideas=suggestions(c)
 const fill=prompt=>{$('prompt').value=handoff(c,prompt)}
 $('ideasList').replaceChildren(...ideas.map(item=>{
  const b=document.createElement('button');b.textContent=item.label
  b.onclick=()=>fill(item.prompt);return b
 }))
 fill(ideas[0]?.prompt);show('stroke',stroke);$('ideas').showModal()
})
bind('copy',async()=>{
 try{await navigator.clipboard.writeText($('prompt').value);$('ideas').close();say('Testo copiato. Incollalo nella tua chat.')}
 catch{$('prompt').focus();$('prompt').select()}
})
bind('stroke',()=>download('tratto',{schema:'roccia.monitor-stroke/1',...context(),audio:undefined}))
function viewState(){
 return {schema:'roccia.monitor-view/1',project:model.project||'',file:model.file,identity:model.identity,count:model.count,view,
  point:point?{index:point.index,part:point.part,position:point.position}:null}
}
bind('viewSave',()=>download('vista',viewState()))
function readView(r){
 if(r.schema!=='roccia.monitor-view/1'||r.project!==(model.project||'')||r.file!==model.file||r.count!==model.count||r.identity!==model.identity)
  throw Error('Riapri prima il modello di questa vista.')
 const {turn,tilt,size,part,pin}=r.view
 const pos=model.points.find(p=>p.index===pin)
 if(![turn,tilt,size].every(Number.isInteger)||Math.abs(turn)>180||Math.abs(tilt)>90||size<0||size>100||
    part!==null&&!model.parts.some(p=>p.id===part)||
    pin!==null&&(!pos||pos.part!==r.point?.part||serial(pos.position)!==serial(r.point?.position)||part!==null&&pos.part!==part))
  throw Error('Vista o riferimento non più valido.')
 move(()=>{view={turn,tilt,size,part,pin};point=pos||null});say('Vista ripristinata.')
}
bind('projector',()=>{
 if(output.active)return output.close()
 if(output.open()){paint();say('Sposta la finestra sul proiettore. Doppio clic per lo schermo intero.')}
})
bind('black',()=>output.black($('black').getAttribute('aria-pressed')!=='true'))
function setAudio(url,title,metadata=null,from=0){
 pause()
 if(blob&&blob!==url){URL.revokeObjectURL(blob);blob=''}
 selectedAudio=url;audioTitle=title;link=metadata
 clock.setSource(url,link?.from??from,link?.to??null)
 volume()
 text('connection',title||'Scegli un mix o carica i tempi da Studio Audio.')
 press('devices',url||link)
 text('devices',link&&!url?'Tempi Audio':title?'Audio collegato':'Audio + MIDI')
 macro();accents()
}
function attach(url,title,meta=null){
 if(d&&!d.fixed&&d.shots.some(s=>s.off)&&!confirm('Conservare i tempi ripristina gli intervalli esclusi come spazi neri. Continuare?'))return
 if(d&&!d.fixed&&!change(()=>{d.fixed=true},'Tempi fissi.'))return
 setAudio(url,title,meta)
 if(!object)seek(0)
 $('sound').close();say(title+' · Solo anteprima.');paint()
}
let mixQuery
bind('devices',async()=>{
 $('sound').showModal()
 $('mix').replaceChildren(new Option('Seleziona un mix…',''))
 try{
  mixes=[];mixQuery=request('audio');mixes=await mixQuery
  for(const m of mixes)$('mix').append(new Option(m.title+' · '+m.version,m.id))
  if(!mixes.length)$('mix').options[0].text='Nessun mix pronto · usa File locale'
 }catch(e){text('connection',e.message)}
})
$('mix').onchange=e=>{
 const m=mixes.find(x=>x.id===e.target.value)
 if(m)attach('mix/'+m.id,m.title+' · '+m.version)
}
bind('detach',()=>{setAudio('','');$('mix').value='';say('Ascolto scollegato. La partitura della bozza è invariata.');paint()})
$('filter').onchange=()=>{volume();macro()}
$('kick').onchange=paint
bind('learn',()=>$('learn').disabled?null:device.learn())
bind('stopMidi',()=>device.stop())
bind('file',()=>$('trackInput').click())
$('trackInput').onchange=e=>{
 const f=e.target.files[0];e.target.value=''
 if(!f)return
 const url=URL.createObjectURL(f)
 attach(url,f.name,link)
 if(selectedAudio===url)blob=url
 else URL.revokeObjectURL(url)
}
let fileMode
bind('link',()=>{fileMode='link';$('jsonInput').click()})
bind('viewLoad',()=>{fileMode='view';$('jsonInput').click()})
$('jsonInput').onchange=async e=>{
 const f=e.target.files[0];e.target.value=''
 if(!f)return
 try{
  if(f.size>8*1024*1024)throw Error('Il JSON supera 8 MiB.')
  const r=JSON.parse(await f.text())
  if(fileMode==='view')return readView(r)
  await mixQuery?.catch(()=>{})
  const l=validateLink(r),matches=mixes.filter(m=>m.project===l.project&&m.version===l.version)
  const url=matches.length===1?'mix/'+matches[0].id:''
  attach(url,l.title+' · '+l.version+' · '+l.hits.kick.length+' colpi di cassa'+(url?'':' · solo tempi'),l)
 }catch(e){if($('sound').open)text('connection',e.message);else error(e)}
}
window.addEventListener('keydown',e=>{
 if(document.querySelector('dialog[open]')||e.target.matches('input,textarea,select,button'))return
 if(e.code==='Space'&&!object){e.preventDefault();$('play').click()}
 if(e.key.toLowerCase()==='z'&&(e.ctrlKey||e.metaKey)){e.preventDefault();$(e.shiftKey?'redo':'undo').click()}
 if(e.key==='Escape')annotations(false)
})
window.addEventListener('beforeunload',e=>{if(dirty()||editPart){e.preventDefault();e.returnValue=true}})
window.addEventListener('pagehide',()=>{pause();output.close();device.stop();player.dispose();clock.dispose();if(blob)URL.revokeObjectURL(blob)})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&!output.active)pause()})
async function init(){
 parts();sync()
 const {focus,projects}=await request('init')
 show('starter',!focus.project)
 $('project').replaceChildren(...(focus.project?[]:[new Option('Scegli un progetto…','')]),...projects.map(p=>new Option(p,p)))
 if(!focus.project){say('Ruota il planetario. In Progetti puoi aprire una tua opera o creare una sequenza di esempio.');return}
 const cat=await request({do:'catalog',project:focus.project})
 const type=['draft','model','edit','work'].find(k=>focus[k])
 if(!type){picker();return}
 try{
  await load(cat,focus.project,type==='model'?'cloud':type,focus[type],focus.frame)
  if(focus.timing&&d){
   const l=validateLink(focus.timing)
   setAudio('',l.title+' · '+l.version+' · solo tempi',l)
   say(l.title+' · '+l.bpm+' BPM · Solo tempi. Premi Prova o scegli un colpo sulla barra.')
   sync()
  }
 }
 catch(e){picker();text('pickerNote',e.message);say(e.message)}
}
init().catch(error)
