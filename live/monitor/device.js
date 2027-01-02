// Inputs are local to the monitor. Opening the monitor never asks for MIDI.
const unit=n=>Math.min(1,Math.max(0,Number.isFinite(n)?n:0))
const tilt=n=>Number.isFinite(n)?Math.min(90,Math.max(-90,n)):0

export class Device {
 #session=0
 #release
 constructor({onValue,onStatus=()=>{},getValue=()=>undefined}){
  this.onValue=onValue
  this.onStatus=onStatus
  this.getValue=getValue
 }
 stop(){
  ++this.#session
  this.#release?.()
  this.#release=undefined
  this.onStatus('MIDI disattivato.')
 }
 async learn(){
  const session=++this.#session
  this.#release?.()
  this.#release=undefined
  const nav=globalThis.navigator
  if(!nav?.requestMIDIAccess){
   this.onStatus('MIDI non disponibile. Prova Chrome o Edge oppure usa il cursore.')
   return false
  }
  this.onStatus('Consenti l’accesso agli ingressi MIDI.')
  let access
  try{access=await nav.requestMIDIAccess({sysex:false})}
  catch(error){
   if(session===this.#session)this.onStatus(['NotAllowedError','SecurityError'].includes(error.name)?
    'Accesso MIDI negato. Verifica i permessi del browser.':'Ingresso MIDI non disponibile. Puoi usare il cursore.')
   return false
  }
  if(session!==this.#session)return false

  const ports=new Set()
  let binding,previous,live=false,feedback=''
  const status=text=>{
   if(feedback!==text){feedback=text;this.onStatus(text)}
  }
  const receive=event=>{
   const port=event.currentTarget
   if(session!==this.#session||!ports.has(port)||port.state==='disconnected')return
   if(event.data?.length!==3)return
   const [command,cc,value]=event.data
   if((command&240)!==176||cc>=120||cc===64||value>127)return
   const channel=command&15
   binding??={id:port.id,channel,cc}
   if(port.id!==binding.id||channel!==binding.channel||cc!==binding.cc)return
   const label='CC '+cc+' · canale '+(channel+1)
   if(!live){
    // Soft takeover. A coarse controller may cross the target between events.
    const current=this.getValue()
    const target=Math.round(unit(current)*127)
    const crossed=previous!==undefined&&(previous-target)*(value-target)<=0
    previous=value
    if(Number.isFinite(current)&&value!==target&&!crossed){
     status(label+' · '+(value<target?'Sali':'Scendi')+' fino a '+target+' per agganciare.')
     return
    }
    live=true
    status(label+' · collegato.')
   }
   this.onValue(value/127)
  }
  const refresh=()=>{
   if(session!==this.#session)return
   const connected=new Set([...access.inputs.values()].filter(p=>p.state!=='disconnected'))
   for(const port of ports)if(!connected.has(port)){
    port.removeEventListener('midimessage',receive)
    ports.delete(port)
    if(binding?.id===port.id){live=false;previous=undefined;feedback=''}
   }
   for(const port of connected)if(!ports.has(port)){
    ports.add(port)
    port.addEventListener('midimessage',receive)
   }
   if(!binding)status(ports.size?'Muovi una manopola MIDI.':'Collega un controller MIDI.')
   else if(![...ports].some(p=>p.id===binding.id))status('Controller scollegato. Ricollegalo o impara un altro comando.')
   else if(previous===undefined)status('Muovi di nuovo la manopola CC '+binding.cc+'.')
  }
  this.#release=()=>{
   access.removeEventListener('statechange',refresh)
   for(const port of ports){
    port.removeEventListener('midimessage',receive)
    port.close?.()?.catch(()=>{})
   }
   ports.clear()
  }
  access.addEventListener('statechange',refresh)
  refresh()
  return true
 }
}

// Coordinates and pressure are fractions. Tilt retains the Pointer Events degree scale.
export function penSample(e,rect){
 return {
  x:rect.width>0?unit((e.clientX-rect.left)/rect.width):0,
  y:rect.height>0?unit((e.clientY-rect.top)/rect.height):0,
  pressure:unit(e.pressure??.5),
  tiltX:tilt(e.tiltX),tiltY:tilt(e.tiltY)
 }
}

// One transparent canvas over the picture. Keep full resolution for the visible
// stroke and thin the coordinate history uniformly as the stroke grows.
export function installPen(canvas,{onStroke}){
 const ctx=canvas.getContext('2d')
 const touch=canvas.style.touchAction
 canvas.style.touchAction='none'
 let active=null
 function append(e,rect){
  const s=active
  const p=penSample(e,rect),last=s.last
  if(last&&p.x===last.x&&p.y===last.y)return
  const w=canvas.width,h=canvas.height
  const width=(1.25+p.pressure*5)*w/rect.width
  ctx.save()
  ctx.strokeStyle=ctx.fillStyle='#ffdc58'
  ctx.lineWidth=width
  ctx.lineCap='round'
  ctx.beginPath()
  if(last){
   ctx.moveTo(last.x*w,last.y*h)
   ctx.lineTo(p.x*w,p.y*h)
   ctx.stroke()
  }else{
   ctx.arc(p.x*w,p.y*h,width/2,0,Math.PI*2)
   ctx.fill()
  }
  ctx.restore()
  if(s.count++%s.stride===0){
   if(s.points.length===256){
    s.points=s.points.filter((_,i)=>i%2===0)
    s.stride*=2
   }
   s.points.push(p)
  }
  s.last=p
 }
 function down(e){
  if(active||e.button!==0||e.isPrimary===false)return
  const rect=canvas.getBoundingClientRect()
  if(!rect.width||!rect.height)return
  canvas.setPointerCapture(e.pointerId)
  // Back up just the transparent ink to roll back cancelled gestures.
  const backup=canvas.ownerDocument.createElement('canvas')
  backup.width=canvas.width
  backup.height=canvas.height
  backup.getContext('2d').drawImage(canvas,0,0)
  active={id:e.pointerId,count:0,stride:1,points:[],backup}
  append(e,rect)
 }
 function move(e){
  if(active?.id!==e.pointerId)return
  const rect=canvas.getBoundingClientRect()
  if(!rect.width||!rect.height)return
  for(const sample of e.getCoalescedEvents?.()??[])append(sample,rect)
  append(e,rect)
 }
 function finish(e){
  if(!active||active.id!==e.pointerId)return
  const s=active
  if(e.type==='pointerup'&&Number.isFinite(e.clientX)&&Number.isFinite(e.clientY)){
   const rect=canvas.getBoundingClientRect()
   if(rect.width&&rect.height)append({clientX:e.clientX,clientY:e.clientY,
    pressure:s.last.pressure,tiltX:s.last.tiltX,tiltY:s.last.tiltY},rect)
  }
  active=null
  if(canvas.hasPointerCapture(s.id))canvas.releasePointerCapture(s.id)
  if(e.type!=='pointerup'){
   ctx.clearRect(0,0,canvas.width,canvas.height)
   ctx.drawImage(s.backup,0,0)
   return
  }
  if(s.points.at(-1)!==s.last){
   if(s.points.length===256)s.points.pop()
   s.points.push(s.last)
  }
  onStroke(s.points)
 }
 const events={pointerdown:down,pointermove:move,pointerup:finish,pointercancel:finish,lostpointercapture:finish}
 for(const [name,fn] of Object.entries(events))canvas.addEventListener(name,fn)
 return ()=>{
  for(const [name,fn] of Object.entries(events))canvas.removeEventListener(name,fn)
  if(active)finish({pointerId:active.id})
  canvas.style.touchAction=touch
 }
}
