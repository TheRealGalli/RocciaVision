import fs from 'node:fs/promises'
import {createCanvas,ImageData} from '@napi-rs/canvas'
import {checkCameraSamples,exposureTime} from './camera-check.js'
import {filmFrames} from './frame-count.js'
import {exposureMeter} from './exposure-meter.js'
import {sceneAt,modelAt} from './motion.js'
import {renderCPU} from './cpu.js'
import {openCache} from './checkpoints.js'
import {createPreview} from './preview.js'
import {openEncoder} from './encode.js'
import {processPhoto} from './photo.js'
import {createReview} from './review.js'
import {saveCloud} from './cloud.js'

const linear=Float32Array.from({length:256},(_,i)=>i<=10?i/3294.6:((i/255+.055)/1.055)**2.4)
const encode=x=>255*(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055)
export function canvasOf({data,width,height}){
  const c=createCanvas(width,height)
  c.getContext('2d').putImageData(new ImageData(data,width,height),0,0)
  return c
}

// Choose once. Never mix different devices halfway through a film or a checkpoint set.
const glass=scene=>Object.values(scene.materials).some(m=>m.transmission>0)
async function device(backend,signal,...scenes){
  if(scenes.some(glass)){
    if(backend==='gpu')throw Error('Transmission requires backend cpu or auto')
    return {backend:'cpu',render:renderCPU,...(backend==='cpu'?{}:{fallback:'Transmission requires CPU'})}
  }
  if(backend!=='cpu'){
    try{
      const {createGPURenderer}=await import('./gpu.js')
      return {...await createGPURenderer({signal}),backend:'gpu'}
    }catch(error){
      signal?.throwIfAborted()
      if(backend==='gpu')throw error
      return {backend:'cpu',render:renderCPU,fallback:error.message.slice(0,200)}
    }
  }
  return {backend:'cpu',render:renderCPU}
}

// Compare two poses, or two shutter exposures supplied with their timelines,
// in one device session. No cache, live stream, encoder or file reservation.
export async function renderPair(a,b,{backend,grade,otherGrade,signal,region,exposures}){
  signal?.throwIfAborted()
  const driver=await device(backend,signal,a,b)
  try {
    async function still(pose,settings,exposure){
      if(exposure)return expose(pose,exposure.seconds,driver,{signal,region,
        temporal:exposure.temporal,shutter:exposure.shutter,grade:settings})
      const {data,width,height}=await driver.render(pose,{signal,region})
      signal?.throwIfAborted()
      return processPhoto(data,width,height,settings)
    }
    const left=await still(a,grade,exposures?.[0])
    const right=await still(b,otherGrade,exposures?.[1])
    return {left,right,backend:driver.backend,...(driver.fallback?{fallback:driver.fallback}:{})}
  } finally { driver.close?.() }
}

// Average display-referred samples in linear light before the photographic pass.
async function expose(scene,t,driver,{signal,temporal=1,shutter=.5,grade,fps=scene.fps,region}){
  const [width,height]=region?[region.width,region.height]:scene.size
  const samples=shutter?temporal:1
  const sum=samples>1?new Float32Array(width*height*3):null
  let data
  for(let k=0;k<samples;k++){
    signal?.throwIfAborted()
    const time=exposureTime(t,k,samples,shutter,fps,scene.duration)
    const pose=sceneAt(scene,time)
    data=(await driver.render(pose,{signal,region})).data
    if(sum)for(let i=0,j=0;i<data.length;i+=4){
      for(let c=0;c<3;c++,j++){
        sum[j]+=linear[data[i+c]]
        if(k===samples-1)data[i+c]=encode(sum[j]/samples)
      }
    }
  }
  return processPhoto(data,width,height,grade)
}

// Preserve room for the encoder and the user's other files. Only optional
// new checkpoint writes are throttled. Already stored frames remain readable.
// statfs reports what this user can allocate, not just unused filesystem blocks.
function checkpointSpace(dir,bytes){
  let next=0,credit=0,limited=false
  return async()=>{
    const now=performance.now()
    if(now>=next||(!limited&&credit<bytes)){
      next=now+1000
      try{
        const {bavail,blocks,bsize}=await fs.statfs(dir,{bigint:true})
        if(blocks<=0n||bsize<=0n)throw Error('unknown volume size')
        const size=Number(blocks*bsize)
        const reserve=Math.min(512*1048576,Math.ceil(size/100))
        const allocated=Math.ceil(bytes/Number(bsize))*Number(bsize)
        const available=Number(bavail*bsize)-reserve
        limited=available<allocated
        // Refresh after at most 8 MiB of planned writes, also accounting for
        // block rounding on tiny frames. The encoder has a separate reserve.
        credit=Math.min(8*1048576,Math.floor(available/allocated)*bytes)
      }catch{
        // On systems without a usable statfs, keep the previous byte quota.
        limited=false
        credit=Infinity
      }
    }
    if(limited)return false
    credit-=bytes
    return true
  }
}

export async function render(scene,options,store){
  const {op,name,signal,revision,fps=scene.fps,onProgress,seconds,points,cacheMiB}=options
  const [width,height]=scene.size
  const frames=op==='film'?filmFrames(scene,fps):1
  const start=performance.now()
  const report={op,revision,width,height}
  const warnings=[]
  let encoder,preview,cache,slot,driver,review,meter,canCache
  const optional=async(label,fn,requireSuccess=false)=>{
    try{
      const value=await fn()
      if(!requireSuccess||value===true)return value
    }catch{}
    if(!warnings.includes(label))warnings.push(label)
  }
  try{
    signal?.throwIfAborted()
    if(op==='model'){
      slot=await store.reserve(op)
      const cloud=await saveCloud(modelAt(scene,seconds),points,slot.file)
      signal?.throwIfAborted()
      return {...cloud,op,revision,seconds,file:await slot.publish()}
    }
    if(op==='film')checkCameraSamples(scene,options)
    driver=await device(options.backend,signal,scene)
    report.backend=driver.backend
    if(driver.fallback)report.fallback=driver.fallback
    if(op==='film'){
      slot=await store.reserve(op)
      if(cacheMiB){
        const maxBytes=cacheMiB*1048576
        const capacity=Math.min(frames,Math.floor(maxBytes/(width*height*4)))
        report.checkpoints={capacity,written:0,skipped:0}
        canCache=checkpointSpace(store.dir,width*height*4)
        // Key only the pixels. A fallback is CPU work, even if GPU was requested.
        // Equal rounded frame counts do not guarantee equal exposure times.
        if(capacity)cache=await optional('checkpoint unavailable',()=>openCache(store.dir,{
          // v6 updates shutter timing only on animated multi-sample films.
          // Keep the existing prefixes for unaffected pixels (v5 CPU caps).
          version:glass(scene)?7:scene.tracks.length&&options.temporal>1&&(options.shutter??.5)>0?6:
            driver.backend==='cpu'&&scene.objects.some(o=>o.shape==='cylinder')?5:4,
          scene,fps,backend:driver.backend,grade:options.grade??null,
          temporal:options.temporal??1,shutter:options.shutter??.5
        },{width,height,frames,maxBytes,signal}))
      }
      encoder=await openEncoder(slot.file,{width,height,fps,signal})
      preview=await optional('preview unavailable',()=>createPreview(store.dir,{name,frames,fps,kind:op}))
      report.reused=0
      review=createReview(width,height,fps,frames)
      meter=exposureMeter(width,height,fps)
    }
    for(let i=0;i<frames;i++){
      signal?.throwIfAborted()
      const data=cache&&await optional('checkpoint read',()=>cache.get(i))
      const frame=data?{data,width,height}:await expose(scene,op==='film'?i/fps:seconds,driver,options)
      signal?.throwIfAborted()
      if(op!=='film'){
        const canvas=canvasOf(frame)
        report.metrics=frame.metrics
        report.seconds=seconds
        if(op==='preview')return {...report,canvas}
        const bytes=canvas.toBuffer('image/png')
        slot=await store.reserve(op)
        await fs.writeFile(slot.file,bytes,{flag:'wx'})
        report.bytes=bytes.length
      }else{
        if(data)report.reused++
        else if(report.checkpoints){
          const stats=report.checkpoints
          // The quota is a prefix budget, not an error on every later frame.
          let written=false
          // A temporary low-space skip consumes no slot. Actual attempts,
          // including failed writes, remain bounded by the original quota.
          if(cache&&i-(stats.lowSpace??0)<stats.capacity){
            if(await canCache()){
              signal?.throwIfAborted()
              written=await optional('checkpoint write skipped',()=>cache.put(i,frame.data),true)
            }else{
              if(!stats.lowSpace)warnings.push('Low disk space. Skipping new checkpoints to prioritize the film')
              stats.lowSpace=(stats.lowSpace??0)+1
            }
          }
          if(written)stats.written++
          else stats.skipped++
        }
        signal?.throwIfAborted()
        await encoder.write(frame.data)
        review.add(i,frame.data)
        meter.add(i,frame.data)
        if(preview)await optional('preview frame',()=>preview.frame(i,frame))
        onProgress?.((i+1)/(frames+1))
      }
    }
    if(encoder){
      const final=await encoder.finish()
      Object.assign(report,{frames:final.frames,seconds:final.seconds,bytes:final.bytes,fps,container:final.container})
      report.review={...review.finish(),endpoints:meter.finish()}
      encoder=null
    }
    signal?.throwIfAborted()
    report.file=await slot.publish()
    slot=null
    if(preview)await optional('preview finish',()=>preview.finish(report.file))
    if(cache&&(report.reused||report.checkpoints.written)){
      await optional('checkpoint cleanup incomplete',()=>cache.clear(),true)
    }
    if(warnings.length)report.warnings=warnings
    report.elapsedMs=Math.round(performance.now()-start)
    return report
  }finally{
    driver?.close?.()
    if(encoder)await optional('abort',()=>encoder.abort())
    if(slot){
      if(preview)await optional('stop',()=>preview.stop())
      await slot.abort()
    }
  }
}
