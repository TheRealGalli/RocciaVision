import {CameraSource} from './inputs.js'
import {Sampler} from './sampler.js'
import {GestureSignals} from '../engine/realtime/signals.js'
import {drawField} from './field.js'
import {drawMask} from './mask.js'
import {FaceTracker,handPoints} from '../engine/realtime/face.js'
import {Contacts,validateZones} from '../engine/realtime/contacts.js'

const el=id=>document.getElementById(id)
const video=el('video'), canvas=el('screen'),ctx=canvas.getContext('2d')
const config=JSON.parse(el('config').textContent)
const signals=new GestureSignals(config.bindings)
const field=el('field')
field.checked=!!config.field
const source=new CameraSource(video),sampler=new Sampler(),select=el('zones')
const zones=validateZones(config.zones??[
 {id:'A',shape:'circle',x:.22,y:.48,r:.12},
 {id:'B',shape:'rect',x:.5,y:.65,width:.2,height:.18},
 {id:'C',shape:'circle',x:.78,y:.48,r:.12}
])
const samples=new Map(),flashes=new Map(),pointers=new Map(),hits=[]
const now=()=>performance.now()/1000
const info=text=>{el('message').textContent=text}
const error=e=>{if(e.name!=='AbortError')info(e.message)}
const active=()=>zones[select.selectedIndex]
const clamp=x=>Math.max(0,Math.min(x,1))
let contacts=new Contacts(zones),tracker=new FaceTracker(),face=null,hands=[],drag=null
let mode='',closed=false,session=0,lastVideo=-1,ready=false,serial=0,start=null
function sync(){
 const zone=active()
 el('remove').disabled=el('size').disabled=el('sample').disabled=!zone
 el('add').disabled=zones.length>=64
 el('size').value=zone?.r??(zone?.width??.2)/2
 el('sampleName').textContent=zone?(samples.get(zone.id)??'Nessun suono assegnato'):'Aggiungi una zona per iniziare.'
}
function rebuild(id){
 select.replaceChildren(...zones.map(z=>new Option(z.id,z.id)))
 if(id)select.value=id
 sync()
 contacts=new Contacts(zones)
}
rebuild()
select.onchange=sync
el('add').onclick=()=>{
 if(zones.length>=64)return
 let id
 do{id='Z'+(++serial)}while(zones.some(z=>z.id===id))
 zones.push({id,shape:'circle',x:.5,y:.35,r:.1})
 rebuild(id)
 if(field.checked)info('Disattiva Geometria per spostare la zona.')
 else{el('edit').checked=true;info('Trascina la nuova zona, poi disattiva Sposta per suonare.')}
}
el('remove').onclick=()=>{
 if(!active())return
 const id=active().id
 samples.delete(id)
 sampler.unload(id)
 zones.splice(select.selectedIndex,1)
 rebuild()
}
el('size').oninput=e=>{
 const z=active(),r=Number(e.target.value)
 if(!z)return
 if(z.r)z.r=r
 else z.width=z.height=2*r
 contacts=new Contacts(zones)
}
el('sample').onchange=async e=>{
 const zone=active(),f=e.target.files[0]
 if(!zone||!f)return
 e.target.value=''
 try{
  await sampler.open()
  if(!zones.includes(zone))return
  if(await sampler.load(zone.id,f)&&zones.includes(zone)){
   samples.set(zone.id,f.name)
   sync()
   info('Suono pronto. Attraversa la zona '+zone.id+'.')
  }
 }catch(e){error(e)}
}
function save(name,data){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
 a.download=name
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
el('save').onclick=()=>save('zones.json',{zones,mask:config.mask,field:field.checked,bindings:config.bindings})
el('export').onclick=()=>save('contacts.json',{format:'roccia-contacts/1',hits})
el('clear').onclick=()=>{
 hits.length=0
 start=null
 el('count').textContent='0'
 el('last').textContent='In attesa'
 el('export').disabled=true
}
function reset(){
 contacts.reset()
 tracker.reset()
 signals.reset()
 face=null
 hands=[]
 pointers.clear()
 drag=null
 flashes.clear()
 lastVideo=-1
}
function stop(){
 ++session
 source.stop()
 sampler.stop()
 mode=''
 el('preview').checked=false
 reset()
 canvas.style.aspectRatio=''
 canvas.width=960
 canvas.height=600
 el('play').disabled=true
 el('play').textContent='Pausa'
 info('Sorgente fermata. Puoi usare il puntatore.')
}
el('stop').onclick=stop
async function startVideo(file){
 stop()
 el('preview').checked=false
 const id=session
 try{
  await (file?source.file(file):source.camera())
  if(id!==session||closed)return
  const aspect=video.videoWidth/video.videoHeight
  const scale=Math.min(1,1280/Math.max(video.videoWidth,video.videoHeight))
  canvas.width=Math.max(1,Math.round(scale*video.videoWidth))
  canvas.height=Math.max(1,Math.round(scale*video.videoHeight))
  tracker=new FaceTracker({aspect})
  mode=file?'Video':'Camera'
  canvas.style.aspectRatio=String(aspect)
  el('play').disabled=!file
  info('Seleziona Volto o Mani e premi Applica. Ferma interrompe la sorgente.')
 }catch(e){if(id===session){stop();error(e)}}
}
el('camera').onclick=()=>startVideo()
el('file').onchange=e=>{
 const file=e.target.files[0]
 if(file)startVideo(file)
 e.target.value=''
}
el('play').onclick=async()=>{
 if(!video.paused){video.pause();hands=[];contacts.reset();el('play').textContent='Riprendi';return}
 try{reset();await video.play();el('play').textContent='Pausa'}catch(e){error(e)}
}
video.onended=()=>{el('play').textContent='Rivedi';sampler.stop();reset()}
el('apply').onclick=async()=>{
 el('apply').disabled=true
 ready=false
 info('Preparazione dei rilevatori locali…')
 try{
  const face=el('face').checked,hands=el('hands').checked
  await source.prepare({face,hands})
  ready=face||hands
  info(ready?'Tracciamento pronto. Apri un video o attiva la videocamera.':'Tracciamento disattivato.')
 }catch(e){
  info('Tracciamento non disponibile. Verifica WebGL 2 ed esegui node scripts/setup-tracking.js nella cartella Vision. '+e.message)
 }finally{reset();el('apply').disabled=false}
}
el('mirror').onchange=reset
el('edit').onchange=()=>{
 if(el('edit').checked&&field.checked){el('edit').checked=false;info('Disattiva Geometria per spostare le zone.')}
 reset()
}
el('preview').onchange=()=>{
 if(el('preview').checked){
  stop()
  field.checked=false
  el('preview').checked=true
  info('Prova sintetica. Muovi il puntatore in alto e in basso per cambiare espressione.')
 }
}
field.onchange=()=>{
 if(field.checked){el('preview').checked=false;el('edit').checked=false;drag=null}
 info(field.checked?'Geometria attiva. Le zone reagiscono anche se nascoste.':'Anteprima attiva.')
}
el('project').onclick=async()=>{
 field.checked=true
 field.onchange()
 paint(now())
 try{await canvas.requestFullscreen()}catch{info('Schermo intero non disponibile. La geometria resta visibile qui.')}
}
function point(e){
 const b=canvas.getBoundingClientRect(),s=Math.min(b.width/canvas.width,b.height/canvas.height)
 const x=(e.clientX-b.left-b.width/2)/(canvas.width*s)
 return {id:'cursor-'+e.pointerId,x:clamp(.5+(el('mirror').checked?-x:x)),y:clamp(.5+(e.clientY-b.top-b.height/2)/(canvas.height*s))}
}
function interact(t){
 if(el('edit').checked)return
 for(const event of contacts.update(t,[...hands,...pointers.values()])){
  canvas.dispatchEvent(new CustomEvent('roccia:contact',{detail:{...event}}))
  if(event.type!=='hit')continue
  flashes.set(event.zone,t)
  const played=sampler.trigger(event)
  el('last').textContent=event.zone+' · '+Math.round(event.strength*100)+'%'+(played?' · audio':'')
  if(hits.length<4096){
   start??=event.t
   hits.push({t:Math.max(hits.at(-1)?.t??0,event.t-start),zone:event.zone,strength:event.strength})
   el('count').textContent=hits.length
   el('export').disabled=false
  }else info('4096 colpi registrati. Esporta e azzera per una nuova sequenza.')
 }
}
canvas.onpointerdown=e=>{
 const p=point(e)
 canvas.setPointerCapture(e.pointerId)
 if(el('edit').checked){
  drag=zones.findLast(z=>z.r?Math.hypot(z.x-p.x,z.y-p.y)<=z.r:Math.abs(z.x-p.x)<=z.width/2&&Math.abs(z.y-p.y)<=z.height/2)
  if(drag){select.value=drag.id;sync()}
 }else{
  if(samples.size)sampler.open().catch(error)
  pointers.set(p.id,p)
  interact(now())
 }
}
canvas.onpointermove=e=>{
 const p=point(e)
 if(drag){drag.x=p.x;drag.y=p.y;contacts=new Contacts(zones)}
 else if(!el('edit').checked){pointers.set(p.id,p);interact(now())}
}
canvas.onpointerup=canvas.onpointerleave=canvas.onpointercancel=e=>{
 pointers.delete('cursor-'+e.pointerId)
 drag=null
 interact(now())
}
function paint(t){
 const w=canvas.width,h=canvas.height
 const controls=signals.update(t,el('edit').checked?[]:[...hands,...pointers.values()])
 canvas.dispatchEvent(new CustomEvent('roccia:signals',{detail:{...controls}}))
 if(field.checked||document.fullscreenElement===canvas){
  ctx.fillStyle='#000'
  ctx.fillRect(0,0,w,h)
  ctx.save()
  if(el('mirror').checked){ctx.translate(w,0);ctx.scale(-1,1)}
  drawField(ctx,w,h,t,controls)
  ctx.restore()
  return
 }
 ctx.clearRect(0,0,w,h)
 ctx.save()
 if(el('mirror').checked){ctx.translate(w,0);ctx.scale(-1,1)}
 if(mode&&video.readyState>=2)ctx.drawImage(video,0,0,w,h)
 else{
  ctx.fillStyle='#41484f'
  for(let x=14;x<w;x+=26)for(let y=14;y<h;y+=26)ctx.fillRect(x,y,1.3,1.3)
 }
 if(face)drawMask(ctx,face,w,h,config.mask)
 else if(el('preview').checked&&!mode){
  const p=pointers.values().next().value??{x:.5,y:.5}
  const blink=Math.exp(-((t%3.4-1.6)**2)/.003)
  const brow=1-2*p.y
  drawMask(ctx,{x:.5,y:.46,width:.34*h/w,height:.55,
   yaw:(p.x-.5)*1.6,pitch:(p.y-.5)*.8,roll:(p.x-.5)*.26,
   blinkL:blink,blinkR:blink,browL:brow,browR:brow,
   jaw:Math.max(0,p.y-.5),smile:Math.max(0,brow)},w,h,config.mask)
 }
 ctx.font='600 '+Math.max(12,w*.019)+'px system-ui'
 ctx.textAlign='center'
 ctx.textBaseline='middle'
 if(el('showZones').checked||el('edit').checked)for(const z of zones){
  const k=Math.max(0,1-(t-(flashes.get(z.id)??-1))/.35)
  ctx.save()
  ctx.translate(z.x*w,z.y*h)
  ctx.beginPath()
  if(z.r)ctx.ellipse(0,0,w*z.r,h*z.r,0,0,Math.PI*2)
  else ctx.rect(-z.width*w/2,-z.height*h/2,z.width*w,z.height*h)
  ctx.fillStyle='rgba(58,234,143,'+(.10+.58*k)+')'
  ctx.strokeStyle=k?'#fff':z===active()?'#ffe272':'#61edaa'
  ctx.lineWidth=w*(.002+ k*.005)
  if(z.z!==undefined)ctx.setLineDash([6,4])
  ctx.fill()
  ctx.stroke()
  if(el('mirror').checked)ctx.scale(-1,1)
  ctx.fillStyle='#fff'
  ctx.shadowBlur=6
  ctx.shadowColor='#000'
  ctx.fillText(z.id,0,0,w*(z.r?z.r*1.7:z.width*.9))
  ctx.restore()
 }
 for(const p of [...hands,...pointers.values()]){
  ctx.beginPath()
  ctx.arc(w*p.x,h*p.y,Math.max(3,.009*w),0,Math.PI*2)
  ctx.fillStyle='#ffdc58'
  ctx.fill()
 }
 ctx.restore()
}
let lastPaint=-1,lastDetection=-1
function loop(){
 if(closed)return
 const t=now()
 if(!document.hidden&&t-lastPaint>=(mode||field.checked||el('preview').checked?1/30:1/45)-.001){
  lastPaint=t
  if(ready&&mode&&video.readyState>=2&&!video.paused&&lastVideo!==video.currentTime){
   lastVideo=video.currentTime
   try{
    const result=source.detect(t)
    lastDetection=t
    face=tracker.update(t,result.face)
    hands=handPoints(result.hands)
    interact(t)
   }catch(e){ready=false;reset();error(e)}
  }
  if(mode&&t-lastDetection>.2&&!video.paused&&hands.length){
   hands=[]
   contacts.reset()
  }
  paint(t)
  const label=(mode||'Puntatore')+(ready?' · '+(face?'1 volto':'0 volti')+' · '+hands.length+' dita':'')
  if(el('stat').textContent!==label)el('stat').textContent=label
 }
 requestAnimationFrame(loop)
}
function shutdown(){
 if(closed)return
 closed=true
 clearInterval(poll)
 stop()
 source.dispose()
 sampler.dispose().catch(error)
 for(const e of document.querySelectorAll('button,input,select'))if(e.id!=='export'&&e.id!=='save')e.disabled=true
 canvas.style.pointerEvents='none'
 info('Sessione terminata. Esporta i contatti prima di chiudere.')
}
const poll=setInterval(async()=>{
 try{if(!(await fetch('/alive'+location.search,{signal:AbortSignal.timeout(3000)})).ok)shutdown()}catch{shutdown()}
},1800)
document.addEventListener('visibilitychange',()=>{if(document.hidden&&mode==='Camera')stop()})
window.addEventListener('pagehide',shutdown)
loop()
