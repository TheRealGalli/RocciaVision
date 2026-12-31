// Isolate a travelling front from the receiving material in the same shot.
// One patch contains the terminal point, one is 120 units away and the
// last one lies outside the radius. Absolute launch deliberately off-grid.
import assert from 'node:assert/strict'
import {chip,envOf,closeChip} from '../../engine/video.js'
import {openStage} from '../../engine/core/stage.js'
import {arcAnchors} from '../../engine/arc-anchors.js'

const W=480,H=384,count=3*1024
const env={...envOf('.'),build:{async cloud(){
 const data=new Float32Array(count*12)
 for(let i=0;i<count;i++){
   const x=[300,420,620][i>>10]+(i%32-16)*.75
   const y=((i>>5)%32-16)*.75
   data.set([x,y,0,1,0,0,1,0,.24,.42,.71,0],i*12)
 }
 return data
}}}
const {shot,propagation:p}=arcAnchors({from:[-900,0,0],to:[300,0,0],speed:2400,forModel:true,
 branches:0,electrodes:0,strike:{at:.503,decay:.15,heat:{}}})
const times=[.502,.503,.6,.87,1.002,1.003,1.07,1.11,1.22,1.25,2.4]
async function scan(light,heat,reverse=false){
 const model={name:'model',share:.48,set:{...shot.set,scene:'patches',count,heat}}
 const arc={name:'arc',share:.52,set:{...shot.ambient,light,phase:0}}
 const doc={size:[W,H],pointFilter:'quadratic',pointOrder:'balanced',staticGrain:true,fps:60,
   duration:3,hold:0,shutter:0,acts:[{world:[model,arc],
    camera:{turn:0,tilt:0,lens:1100,distance:2250},light:{glow:0,whiteGlow:0}}]}
 const v=await openStage(doc,{...env,modelThreshold:reverse?1:Infinity})
 try{
  const result={}
  for(const t of reverse?[...times].reverse():times)result[t]=Buffer.from(await v.pixels(t))
  assert(result[1.07].equals(Buffer.from(await v.pixels(1.07))))
  return result
 }finally{await v.free()}
}
function delta(a,b){
 let weight=0,moment=0,min=W,max=-1
 for(let i=0;i<a.length;i+=4){
  const x=(i>>2)%W
  const w=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])
  if(w>0){weight+=w;moment+=w*x;min=Math.min(min,x);max=Math.max(max,x)}
 }
 return {weight,x:weight?moment/weight:0,min,max}
}
try{
 const {errors}=await chip()
 const base=await scan(0,0),front=await scan(1,0),both=await scan(1,shot.set.heat)
 const replay=await scan(1,shot.set.heat,true)
 const channel=t=>delta(front[t],base[t])
 const heat=t=>delta(both[t],front[t])
 const a=channel(.6),b=channel(.87),near=heat(1.07),far=heat(1.22)
 console.log('Arc front and local heat',JSON.stringify({a,b,near,far}))
 for(const t of times){
   assert(both[t].equals(replay[t]),'seek at '+t)
   if(t<=p.launch||t>=p.channelEnd)assert.equal(channel(t).weight,0,'channel at '+t)
   if(t<=p.arrival||t>=p.coolBy)assert.equal(heat(t).weight,0,'heat at '+t)
 }
 assert(a.weight>500&&b.weight>500&&a.x<b.x-40)
 assert(near.weight>100&&near.min>W/2)
 assert(far.weight>near.weight&&far.max>near.max+10)
 assert(heat(1.11).max<=near.max+2)
 // Bound the activated area by the separation of the two closest patches.
 const pitch=W*1100/1080/2250
 assert(far.max<W/2+pitch*550)
 assert.deepEqual(errors,[])
}finally{closeChip()}
