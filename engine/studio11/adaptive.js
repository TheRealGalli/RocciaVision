import os from 'node:os'
import {run as budget} from './budget.js'

const MiB=1048576
const check=(v,msg)=>{if(!v)throw RangeError('adaptive: '+msg)}
const pct=(base,part)=>base?Math.round((1-part/base)*10000)/100:null
export function machine(){
 const total=os.totalmem(),cap=process.constrainedMemory?.()
 const limit=Math.min(total,cap>0?cap:total),available=process.availableMemory?.()
 return {ramMiB:Math.min(4194304,Math.max(1,Math.floor(limit/MiB))),
  availableMiB:available>0?Math.floor(Math.min(limit,available)/MiB):null,
  logicalCpus:os.availableParallelism?.()??os.cpus().length,streamedJobs:1,
  gpu:'unprobed',memory:'estimate, not a reservation'}
}

// Compare discrete sample grids. A request can cap memory, never raise the host limit.
// Available memory is transient. Use it for automatic choices and warn on manual jobs.
export function choose(counts,settings={},host=machine()){
 const {ramMiB=host.ramMiB,quality='manual'}=settings
 check(Number.isSafeInteger(ramMiB)&&ramMiB>0&&ramMiB<=4194304,'ramMiB')
 check(['manual','auto','draft','final'].includes(quality),'quality')
 if(settings.temporal!==undefined)check(Number.isInteger(settings.temporal)&&settings.temporal>=1&&settings.temporal<=8,'temporal')
 const closed=settings.shutter===0
 const cap=Math.min(ramMiB,host.ramMiB)
 const headroom=host.availableMiB==null?Infinity:Math.floor(host.availableMiB*MiB*.75)
 const tier=cap<=8192?0:cap<32768?1:2
 const film=counts.frames>1
 const ss=quality==='final'?3:quality==='auto'?[2,2,3][tier]:1
 const temporal=!film||settings.shutter===0?1:quality==='final'?4:quality==='auto'?[1,2,3][tier]:1
 const ladder=(locked,n)=>locked===undefined?Array.from({length:n},(_,i)=>n-i):[locked]
 let best
 for(const s of ladder(settings.ss,ss)){
   for(const t of ladder(closed?1:settings.temporal,temporal)){
     const cost=budget({...counts,ramMiB:cap,ss:s,temporal:t},settings.visibility)
     const pressure=cost.memory.workingBytes>headroom
     if(closed&&settings.temporal>1)cost.warnings.push('shutter-closed-single-sample')
     if(pressure)cost.warnings.push('low-available-memory-serialize-or-wait')
     const candidate={ss:s,temporal:t,cost,profile:{quality,host,effectiveMiB:cap,pressure,capped:cap!==ramMiB}}
     if(cost.pass&&!pressure)return candidate
     if(cost.pass||!best?.cost.pass)best=candidate
   }
 }
 return best
}

// All alternatives use identical geometry, duration and framing. No allocation of frame buffers.
export function compare(counts,settings={},options={},host=machine()){
 const {profiles=[8192,16384,32768,65536,102400],range}=options
 check(Object.keys(options).every(k=>['profiles','range'].includes(k)),'unexpected comparison field')
 check(Array.isArray(profiles)&&profiles.length>0&&profiles.length<=12&&profiles.every(x=>Number.isSafeInteger(x)&&x>=1&&x<=4194304),'profiles in MiB')
 const {frames}=counts
 if(range!==undefined)check(Array.isArray(range)&&range.length===2&&range.every(Number.isSafeInteger)&&range[0]>=0&&range[0]<range[1]&&range[1]<=frames,'range [first,end) in frames')
 const result=choose(counts,{quality:'auto',...settings},host)
 const variants=profiles.map(ramMiB=>choose(counts,{quality:'auto',...settings},{ramMiB,availableMiB:null}))
 const reference=variants.filter(v=>v.cost.pass).sort((a,b)=>b.cost.work.pixelSamples-a.cost.work.pixelSamples)[0]
 function summarize({ss,temporal,cost,profile}){
  const {workingBytes,allowanceBytes}=cost.memory
  return {ramMiB:profile.host.ramMiB,effectiveMiB:profile.effectiveMiB,ss,temporal,pass:cost.pass,reasons:cost.reasons,
   depthPrepass:cost.work.depthPrepass,warnings:cost.warnings,workingMiB:Math.ceil(workingBytes/MiB),allowanceMiB:allowanceBytes/MiB,
   pixelSamples:cost.work.pixelSamples,...(reference&&cost.pass?{
    fewerPixelSamplesPct:pct(reference.cost.work.pixelSamples,cost.work.pixelSamples),
    lessWorkingMemoryPct:pct(reference.cost.memory.workingBytes,workingBytes)}:{})}
 }
 const n=range?range[1]-range[0]:frames
 return {basis:'CPU estimates vs highest passing simulated pixel sample count. Negative means more. No timing or VRAM prediction.',
  counts,quality:result.profile.quality,host,local:summarize(result),referenceMiB:reference?.profile.host.ramMiB??null,profiles:variants.map(summarize),
  ...(range?{effect:{range,frames:n,fewerEffectFramesPct:pct(frames,n),excludes:'decoding, masking, tracking, final encode'}}:{})}
}
