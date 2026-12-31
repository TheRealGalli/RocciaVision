// Compare at the exact same time using fixed parameters, including the
// mixed program in which both the new branch and the old one are present.
import assert from 'node:assert/strict'
import {chip,envOf,closeChip} from '../../engine/video.js'
import {openStage} from '../../engine/core/stage.js'

const W=384,H=400
const env=envOf('.')
const camera={turn:0,tilt:30,lens:1350,distance:1910}
const doc={size:[W,H],pointFilter:'quadratic',pointOrder:'balanced',staticGrain:true,fps:30,shutter:0,hold:0}
const change=(a,b)=>{
 let delta=0,minX=W,maxX=0
 for(let i=0;i<a.length;i+=4){
  const n=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])
  if(n>0){const x=(i>>2)%W;delta+=n;minX=Math.min(minX,x);maxX=Math.max(maxX,x)}
 }
 return {delta,minX,maxX}
}
async function poses(world,base,list){
 const acts=list.map((set,from)=>({world,from,set:{...base,...set},camera,travel:{cut:true},light:{glow:0,whiteGlow:0}}))
 const v=await openStage({...doc,duration:list.length,acts},env)
 try{
   const frames=[]
   for(let i=0;i<list.length;i++)frames.push(Buffer.from(await v.pixels(i+.5)))
   for(let i=list.length-1;i>=0;i--)assert(frames[i].equals(Buffer.from(await v.pixels(i+.5))))
   return frames
 }finally{await v.free()}
}
try{
 const {errors}=await chip()
 const dust={bed:.8,seed:217,pressRadius:190,pressDepth:38,pressAt:.375,
   pressTime:.235,pressHold:.15,pressRelease:.36,pressMemory:.74,floorY:0,clock:.7}
 const [before,entry,flat,full,residual,dry,plastic,slip,noFriction]=await poses('dustBed',dust,[
   {clock:0},{clock:.375},{pressDepth:0},{},{clock:2},{clock:2,pressMemory:0},
   {clock:2,pressMemory:1},{pressSlipX:21,pressSlipZ:-8},{pressSlipX:21,pressSlipZ:-8,pressFriction:0}
 ])
 assert(before.equals(entry)&&entry.equals(flat)&&flat.equals(dry))
 assert(full.equals(plastic)&&full.equals(noFriction))
 const pressure=change(full,flat),drag=change(slip,full)
 assert(pressure.delta>10000&&drag.delta>1000&&pressure.minX>W*.2&&pressure.maxX<W*.8)
 assert(!flat.equals(residual)&&!full.equals(residual))
 console.log('GPU dust recovery, permanent imprint and friction',JSON.stringify({pressure,drag}))
 for(const ringRadius of [0,270]){
   const fire={phase:1.75,beat:0,seed:731,wind:180,sparks:1,ringRadius,floorY:-195,frontStart:-5}
   const [original,zero,wind,slower,none,pure,only,hidden,dark]=await poses('flame',fire,[
     {},{emberDrag:0},{emberDrag:.28},{emberDrag:.54},{emberDrag:.28,sparks:0},{sparks:0},
     {emberDrag:.28,sparksOnly:1},{emberDrag:.28,sparksOnly:1,sparks:0},{intensity:0}
   ])
   const difference=change(original,wind),lag=change(wind,slower)
   console.log('GPU ember drag',ringRadius,JSON.stringify({difference,lag}))
   assert(original.equals(zero)&&pure.equals(none))
   assert(difference.delta>1000&&lag.delta>1000)
   assert(hidden.equals(dark))
   assert(change(only,dark).delta>1000)
   assert(change(only,wind).delta>1000)
 }
 assert.deepEqual(errors,[])
}finally{closeChip()}
