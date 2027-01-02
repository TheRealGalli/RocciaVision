// Timeline seconds are relative to the selected passage. With audio attached,
// stalls and seeks in the media element also stop or move the picture.
// The Audio link rounds its cut markers to nanoseconds. Allow for decimal
// subtraction at a boundary such as 0.8 - 0.1.
const atCut=(position,length)=>position>=length-1e-10

export class Transport {
 #audio
 #status
 #url=''
 #from=0
 #to=Infinity
 #position=0
 #start=0
 #running=false
 #ended=false
 #disposed=false
 #cancel
 #timer
 #context
 #source
 #low
 #value=null

 constructor({audio,onStatus=()=>{}}){
  this.#audio=audio
  this.#status=onStatus
  audio.pause()
  audio.autoplay=false
  audio.loop=false
  audio.preload='metadata'
  audio.volume=.35
  audio.addEventListener('ended',this.#finish)
  audio.addEventListener('timeupdate',this.#check)
  audio.addEventListener('loadedmetadata',this.#check)
  audio.addEventListener('error',this.#error)
 }

 setSource(url='',from=0,to=null){
  if(this.#disposed)return
  if(typeof url!=='string'||!Number.isFinite(from)||from<0||
     to!==null&&(!Number.isFinite(to)||to<=from))throw Error('Intervallo audio non valido.')
  this.pause()
  this.#url=url
  this.#from=from
  this.#to=to??Infinity
  this.#position=0
  this.#ended=false
  const a=this.#audio
  if(url)a.src=url
  else a.removeAttribute('src')
  a.load()
 }

 #length(){
  const a=this.#audio
  const end=this.#url&&a.readyState>=1&&Number.isFinite(a.duration)?Math.min(this.#to,a.duration):this.#to
  return Math.max(0,end-this.#from)
 }

 #stop(ended){
  this.#running=false
  this.#ended=ended
  clearTimeout(this.#timer)
  this.#cancel?.()
  this.#cancel=undefined
  this.#audio.pause()
 }

 #finish=()=>{
  const a=this.#audio
  if(!this.#running||!this.#url||!a.ended)return
  this.#position=Math.min(this.#length(),Math.max(0,a.currentTime-this.#from))
  this.#stop(true)
 }

 #error=()=>{
  if(!this.#url||!this.#audio.error)return
  this.#stop(true)
  this.#status('Mix non disponibile. Controlla il file o il formato.')
 }

 #check=()=>{
  if(this.#running&&this.#url)this.time()
 }

 time(){
  if(!this.#running)return this.#position
  const a=this.#audio
  if(!this.#url)this.#position=(performance.now()-this.#start)/1000
  else if(a.readyState>=1)this.#position=Math.max(0,a.currentTime-this.#from)
  const length=this.#length()
  if(atCut(this.#position,length)){
   this.#position=length
   this.#stop(true)
  }else if(this.#url&&a.ended)this.#finish()
  return this.#position
 }

 get ended(){
  this.time()
  return this.#ended
 }

 pause(){
  this.time()
  this.#stop(this.#ended)
 }

 // A tab can lose animation frames in the background. Recheck the media
 // clock at the cut, rather than relying on a timeout to measure playback.
 #cut=()=>{
  if(!this.#running||!this.#url||!Number.isFinite(this.#to))return
  const left=this.#to-this.#from-this.time()
  if(this.#running)this.#timer=setTimeout(this.#cut,Math.min(60000,Math.max(20,1000*left)))
 }

 async play(t=0){
  if(this.#disposed)return false
  if(!Number.isFinite(t)||t<0)throw Error('Posizione non valida.')
  this.pause()
  const length=this.#length()
  this.#ended=atCut(t,length)
  this.#position=this.#ended?length:t
  if(this.#ended)return false
  this.#running=true
  if(!this.#url){
   this.#start=performance.now()-t*1000
   return true
  }
  const a=this.#audio
  let cancel
  const cancelled=new Promise(resolve=>{cancel=()=>resolve(false)})
  this.#cancel=cancel
  try{
   if(a.error)throw Error()
   // Both actions must start inside the user's gesture. Setting currentTime
   // before metadata sets the browser's default playback start position.
   this.#prepareFilter()
   a.currentTime=this.#from+t
   const playing=a.play()
   const resume=this.#context?.state==='suspended'?this.#context.resume():undefined
   const started=Promise.all([playing,resume]).then(()=>true)
   if(!await Promise.race([started,cancelled])||this.#cancel!==cancel)return false
   this.#cancel=undefined
   this.#cut()
   return this.#running
  }catch(error){
   if(this.#cancel!==cancel)return false
   this.#stop(false)
   this.#status(error.name==='NotAllowedError'?'Premi di nuovo Play per attivare l’audio.':'Impossibile avviare il mix.')
   return false
  }
 }

 #prepareFilter(){
  if(this.#context||!globalThis.AudioContext)return
  const context=new AudioContext({latencyHint:'interactive'})
  try{
   const low=context.createBiquadFilter()
   low.type='lowpass'
   low.Q.value=0
   low.connect(context.destination)
   this.#source=context.createMediaElementSource(this.#audio)
   this.#low=low
   this.#context=context
   this.#source.connect(this.#value===null?context.destination:low)
   this.#frequency()
  }catch(error){
   void context.close().catch(()=>{})
   throw error
  }
 }

 #frequency(){
  if(!this.#context||this.#value===null)return
  const high=Math.min(20000,this.#context.sampleRate*.49)
  this.#low.frequency.setTargetAtTime(80*(high/80)**this.#value,this.#context.currentTime,.015)
 }

 filter(value){
  if(this.#disposed)return
  if(value!==null&&(!Number.isFinite(value)||value<0||value>1))throw Error('Apertura del filtro non valida.')
  const reroute=(this.#value===null)!==(value===null)
  this.#value=value
  if(this.#source&&reroute){
   this.#source.disconnect()
   this.#source.connect(value===null?this.#context.destination:this.#low)
  }
  this.#frequency()
 }

 async dispose(){
  if(this.#disposed)return
  this.#disposed=true
  this.pause()
  const a=this.#audio
  a.removeEventListener('ended',this.#finish)
  a.removeEventListener('timeupdate',this.#check)
  a.removeEventListener('loadedmetadata',this.#check)
  a.removeEventListener('error',this.#error)
  a.removeAttribute('src')
  a.load()
  this.#source?.disconnect()
  this.#low?.disconnect()
  if(this.#context&&this.#context.state!=='closed')await this.#context.close()
 }
}
