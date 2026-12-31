// Inputs are attached only by the controls in the local room. Media stays in
// this tab. The optional recognizers and weights come from the same origin.
const release=stream=>stream?.getTracks().forEach(track=>track.stop())
const aborted=()=>new DOMException('Input replaced or closed','AbortError')
const empty=()=>({face:null,hands:null})

async function localRuntime(){
 try{
  return await import('/tracking/vision_bundle.mjs')
 }catch(cause){
  throw Error('Run node scripts/setup-tracking.js and reload the room.',{cause})
 }
}

// The browser loader installs a global ModuleFactory while initializing a graph.
// Initialize one graph at a time, including rapid changes of tracking options.
let queue=Promise.resolve()
export class CameraSource {
 #stream=null
 #url=null
 #revision=0
 #closed=false
 #detectors=empty()
 #lastTime=-1
 #lastFrame=-1
 #result=empty()
 #load

 constructor(videoElement,load=localRuntime){
  this.video=videoElement
  this.#load=load
  this.video.playsInline=true
  this.video.muted=true
 }

 async camera(){
  if(this.#closed)throw aborted()
  if(globalThis.navigator?.userActivation?.isActive===false)
   throw Error('Start the camera from a user gesture')
  if(!globalThis.navigator?.mediaDevices?.getUserMedia)
   throw Error('Camera unavailable. Open the local room in a supported browser.')
  this.stop()
  const revision=this.#revision
  const stream=await navigator.mediaDevices.getUserMedia({video:{
   facingMode:'user',width:{ideal:640},height:{ideal:480},frameRate:{ideal:30}
  },audio:false})
  if(this.#revision!==revision){
   release(stream)
   throw aborted()
  }
  this.#stream=stream
  return this.#play(revision)
 }

 async file(file){
  if(this.#closed)throw aborted()
  if(!(file instanceof Blob))throw TypeError('Choose a local video file')
  this.stop()
  this.#url=URL.createObjectURL(file)
  return this.#play(this.#revision)
 }

 async #play(revision){
  try{
   if(this.#stream)this.video.srcObject=this.#stream
   else this.video.src=this.#url
   await this.video.play()
   if(this.#revision!==revision)throw aborted()
   return this.video
  }catch(error){
   if(this.#revision===revision)this.stop()
   throw error
  }
 }

 stop(){
  ++this.#revision
  this.#lastFrame=-1
  this.#result=empty()
  release(this.#stream)
  this.#stream=null
  this.video.pause()
  this.video.srcObject=null
  this.video.removeAttribute('src')
  this.video.load()
  if(this.#url)URL.revokeObjectURL(this.#url)
  this.#url=null
 }

 prepare({face=false,hands=false}={}){
  const task=queue.then(()=>this.#prepare({face,hands}))
  queue=task.catch(()=>{})
  return task
 }

 async #prepare(wanted){
  if(this.#closed)throw aborted()
  const next=empty(),previous=this.#detectors
  const names=Object.keys(next)
  if(names.every(k=>wanted[k]===!!previous[k]))return
  try{
   let runtime,files
   for(const name of names){
    if(!wanted[name])continue
    if(previous[name]){next[name]=previous[name];continue}
    runtime??=await this.#load()
    files??=await runtime.FilesetResolver.forVisionTasks('/tracking')
    if(this.#closed)throw aborted()
    const face=name==='face'
    const detector=face?runtime.FaceLandmarker:runtime.HandLandmarker
    const modelAssetPath=face?'/tracking/face_landmarker.task':'/tracking/hand_landmarker.task'
    next[name]=await detector.createFromOptions(files,{
     baseOptions:{modelAssetPath,delegate:'CPU'},runningMode:'VIDEO',
     ...(face?{numFaces:1,outputFaceBlendshapes:true}:{numHands:2})
    })
    if(this.#closed)throw aborted()
   }
  }catch(error){
   for(const key of names)if(next[key]!==previous[key])next[key]?.close()
   throw error
  }
  this.#detectors=next
  this.#lastFrame=-1
  this.#result=empty()
  for(const key of names)if(previous[key]!==next[key])previous[key]?.close()
 }

 // t is the monotonic session clock in seconds, independent of file seeks.
 detect(t){
  if(!Number.isFinite(t)||t<0)throw RangeError('Expected seconds from a monotonic clock')
  const v=this.video
  if(this.#closed||(!this.#stream&&!this.#url)||v.readyState<2||!v.videoWidth||!v.videoHeight||
    v.seeking||v.ended||this.#stream?.active===false)return empty()
  if(this.#lastFrame===v.currentTime)return this.#result
  const ms=Math.max(this.#lastTime+1,Math.round(t*1000))
  this.#lastTime=ms
  const {face,hands}=this.#detectors
  this.#result={face:face?.detectForVideo(v,ms)??null,hands:hands?.detectForVideo(v,ms)??null}
  this.#lastFrame=v.currentTime
  return this.#result
 }

 dispose(){
  if(this.#closed)return
  this.#closed=true
  this.stop()
  const {face,hands}=this.#detectors
  this.#detectors=empty()
  face?.close()
  hands?.close()
 }
}
