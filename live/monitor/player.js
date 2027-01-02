// The transport owns the clock and audio. This element only decodes pictures.
export class Player {
 #video
 #status
 #ready
 #disposed=false
 #work=null
 #mode='missing'
 #image=null
 #frame=0
 #playing=false
 #align=true
 #pending=null
 #step=false
 #unlisten=[]

 constructor({video,onStatus=()=>{},onReady=()=>{}}){
  this.#video=video
  this.#status=onStatus
  this.#ready=onReady
  video.pause()
  video.autoplay=false
  video.loop=false
  video.controls=false
  video.playsInline=true
  video.defaultMuted=true
  this.#mute()
  video.addEventListener('volumechange',this.#mute)
 }

 #mute=()=>{
  const v=this.#video
  if(!v.muted)v.muted=true
  if(v.volume!==0)v.volume=0
 }

 #release(){
  for(const off of this.#unlisten)off()
  this.#unlisten=[]
  this.#pending=null
  if(this.#image){
   this.#image.onload=this.#image.onerror=null
   this.#image.removeAttribute('src')
   this.#image=null
  }
  if(this.#mode==='video'){
   const v=this.#video
   v.pause()
   v.removeAttribute('src')
   v.load()
  }
  this.#mode='missing'
 }

 #fallback(kind){
  const work=this.#work
  this.#release()
  if(kind==='sheet'&&!work?.sheet)kind='poster'
  if(!work?.[kind])return
  const image=this.#image=new Image()
  this.#mode='loading'
  image.onload=()=>{
   if(image!==this.#image)return
   this.#mode=kind
   this.#ready()
  }
  image.onerror=()=>{
   if(image!==this.#image)return
   if(kind==='sheet')this.#fallback('poster')
   else this.#release()
   this.#status(kind==='sheet'?'Tavola non disponibile.':'Locandina non disponibile.')
   this.#ready()
  }
  image.src=work[kind]
 }

 #open(work){
  this.#release()
  this.#work=work
  this.#step=false
  this.#align=true
  if(!work.video){this.#fallback('sheet');return}
  const v=this.#video
  this.#mode='video'
  const listen=(name,fn)=>{
   const handler=()=>{if(this.#mode==='video'&&work===this.#work)fn()}
   v.addEventListener(name,handler)
   this.#unlisten.push(()=>v.removeEventListener(name,handler))
  }
  for(const name of ['loadedmetadata','loadeddata','seeked']){
   listen(name,()=>{
    this.#sync()
    if(this.#state()==='video')this.#ready()
   })
  }
  listen('error',()=>{
   // A previous source can leave an error event queued across load().
   if(!v.error)return
   this.#fallback('sheet')
   this.#status('Video non disponibile. Verifica il file o il formato.')
   this.#ready()
  })
  this.#mute()
  v.preload='auto'
  v.src=work.video
  v.load()
 }

 #sync(){
  const v=this.#video
  if(this.#mode!=='video')return
  const {fps,frames}=this.#work
  const run=this.#playing&&!this.#step&&this.#frame<frames-1
  if(!run){
   this.#pending=null
   if(!v.paused)v.pause()
  }
  if(v.readyState<1||v.seeking)return
  const end=Number.isFinite(v.duration)?Math.max(0,v.duration-.5/fps):Infinity
  const time=Math.min(this.#frame/fps,end)
  // Pauses, cuts and scrubbing align tightly. During playback avoid forcing
  // a fresh decode for every fluctuation between independent clocks.
  const tolerance=(run&&!this.#align?1.5:.1)/fps
  this.#align=false
  if(Math.abs(v.currentTime-time)>tolerance)v.currentTime=time
  if(!run||time>=end||!v.paused||this.#pending)return
  this.#mute()
  const pending=this.#pending=Promise.resolve(v.play())
  pending.catch(()=>{
   if(this.#pending!==pending)return
   this.#step=true
   this.#status('Avvio automatico non disponibile. Avanzamento per fotogrammi.')
   this.#sync()
   this.#ready()
  }).finally(()=>{if(this.#pending===pending)this.#pending=null})
 }

 #state(){
  const v=this.#video
  if(this.#mode==='video'&&(v.readyState<2||!v.videoWidth||!v.videoHeight||v.seeking))return 'loading'
  return this.#mode
 }

 update(work,frame,playing){
  if(this.#disposed)return 'missing'
  if(!work){
   this.#release()
   this.#work=null
   return 'missing'
  }
  const changed=!this.#work||['name','video','sheet','poster','fps','frames','version'].some(key=>work[key]!==this.#work[key])
  const next=Math.max(0,Math.min(work.frames-1,Number.isFinite(frame)?Math.floor(frame):0))
  if(playing!==this.#playing||next<this.#frame||next>this.#frame+1)this.#align=true
  this.#frame=next
  this.#playing=!!playing
  if(changed)this.#open({...work})
  this.#sync()
  return this.#state()
 }

 draw(ctx,w,h){
  const mode=this.#state()
  if(mode==='missing'||mode==='loading')return mode
  const video=mode==='video',source=video?this.#video:this.#image
  const width=video?source.videoWidth:source.naturalWidth
  const height=video?source.videoHeight:source.naturalHeight
  if(!width||!height)return 'loading'
  const scale=Math.min(w/width,h/height),dw=scale*width,dh=scale*height
  ctx.save()
  try{
   ctx.fillStyle='#000'
   ctx.fillRect(0,0,w,h)
   ctx.drawImage(source,(w-dw)/2,(h-dh)/2,dw,dh)
  }finally{ctx.restore()}
  return mode
 }

 dispose(){
  this.#disposed=true
  this.#release()
  this.#work=null
  this.#video.removeEventListener('volumechange',this.#mute)
 }
}
