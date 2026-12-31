// No browser, camera, tracking models or network required.
import assert from 'node:assert/strict'
import {CameraSource} from '../../live/inputs.js'

const video={
 readyState:2,currentTime:0,videoWidth:320,videoHeight:240,
 pause(){},load(){},removeAttribute(name){delete this[name]},
 async play(){if(this.fail)throw Error('decode')}
}
const grants=[]
const stream=()=>({active:true,getTracks(){return [{stop:()=>{this.active=false}}]}})
const userActivation={isActive:true}
const nav=Object.getOwnPropertyDescriptor(globalThis,'navigator')
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{userActivation,mediaDevices:{
 getUserMedia(options){return new Promise(resolve=>grants.push({options,resolve}))}
}}})
const calls=[],closed=[],models=[]
const loader=async()=>({
 FilesetResolver:{async forVisionTasks(base){assert.equal(base,'/tracking');return base}},
 ...Object.fromEntries(['FaceLandmarker','HandLandmarker'].map(kind=>[kind,{
  async createFromOptions(base,options){
   assert.equal(base,'/tracking')
   assert.equal(options.runningMode,'VIDEO')
   assert.equal(options.baseOptions.delegate,'CPU')
   const face=kind.startsWith('Face')
   assert.equal(options.baseOptions.modelAssetPath,face?'/tracking/face_landmarker.task':'/tracking/hand_landmarker.task')
   if(face)assert.equal(options.outputFaceBlendshapes,true)
   else assert.equal(options.numHands,2)
   models.push(kind)
   return {
    detectForVideo(input,ms){assert.equal(input,video);calls.push([kind,ms]);return {kind}},
    close(){closed.push(kind)}
   }
  }
 }]))
})
try{
 const source=new CameraSource(video,loader)
 const none={face:null,hands:null}
 assert.deepEqual(source.detect(0),none)
 assert.equal(video.muted,true)
 assert.equal(video.playsInline,true)
 userActivation.isActive=false
 await assert.rejects(source.camera(),/gesture/)
 assert.equal(grants.length,0)
 userActivation.isActive=true
 await source.prepare({face:true,hands:true})
 await source.prepare({face:true,hands:true})
 assert.deepEqual(models,['FaceLandmarker','HandLandmarker'])
 assert.equal(grants.length,0)

 // Closing the camera while waiting for permission also closes a late grant.
 const late=stream(),opening=source.camera()
 assert.equal(grants[0].options.audio,false)
 assert.ok(grants[0].options.video)
 source.stop()
 grants[0].resolve(late)
 await assert.rejects(opening,{name:'AbortError'})
 assert.equal(late.active,false)
 assert.equal(video.srcObject,null)
 const active=stream(),second=source.camera()
 grants[1].resolve(active)
 await second
 assert.equal(video.srcObject,active)
 assert.equal(source.detect(1).face.kind,'FaceLandmarker')
 assert.equal(source.detect(2).hands.kind,'HandLandmarker')
 assert.equal(calls.length,2) // the same frame
 video.currentTime=1
 source.detect(1.0001)
 assert.deepEqual(calls.map(c=>c[1]),[1000,1000,1001,1001])
 assert.throws(()=>source.detect(NaN),/seconds/)
 video.seeking=true
 assert.deepEqual(source.detect(3),none)
 video.seeking=false

 // A decoded file replaces the stream. Seeking backwards never rewinds the graph.
 await assert.rejects(source.file('https://example.org/a.mp4'),/local video/)
 assert.equal(active.active,true)
 const file=new Blob(['mock file'],{type:'video/mp4'})
 await source.file(file)
 assert.equal(active.active,false)
 const url=video.src
 assert.match(url,/^blob:/)
 video.currentTime=.1
 await source.prepare({hands:true})
 assert.deepEqual(closed,['FaceLandmarker'])
 assert.deepEqual(source.detect(0),{face:null,hands:{kind:'HandLandmarker'}})
 assert.deepEqual(calls.at(-1),['HandLandmarker',1002])
 source.stop()
 assert.equal(video.src,undefined)
 assert.deepEqual(source.detect(3),none)
 await assert.rejects(fetch(url)) // the in-memory URL has been revoked
 video.fail=true
 await assert.rejects(source.file(file),/decode/)
 assert.equal(video.src,undefined)
 source.dispose()
 source.dispose()
 assert.deepEqual(closed,['FaceLandmarker','HandLandmarker'])
 await assert.rejects(source.camera(),{name:'AbortError'})
 await assert.rejects(source.prepare({face:true}),{name:'AbortError'})

 // A partially initialized graph cannot leak if the next model is missing.
 const runtime=await loader()
 runtime.HandLandmarker.createFromOptions=async()=>{throw Error('no hands model')}
 const failure=new CameraSource(video,async()=>runtime)
 await assert.rejects(failure.prepare({face:true,hands:true}),/no hands/)
 failure.dispose()
 assert.deepEqual(closed,['FaceLandmarker','HandLandmarker','FaceLandmarker'])
 console.log('Camera inputs OK · user gesture, silent streams, file lifetime, detector clocks and cleanup')
}finally{
 if(nav)Object.defineProperty(globalThis,'navigator',nav)
 else delete globalThis.navigator
}
