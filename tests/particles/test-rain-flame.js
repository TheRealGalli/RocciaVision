// Four independent receivers. Check each quadrant separately, including
// a roof, streamed model rows, reverse seeking and a different layer order.
import assert from 'node:assert/strict'
import {chip,envOf,closeChip} from '../../engine/video.js'
import {openStage} from '../../engine/core/stage.js'

const W=384,H=400,count=4*4096
const env={...envOf('.'),build:{async cloud(){
  const data=new Float32Array(count*12)
  for(let i=0;i<count;i++){
    const x=(i>=8192?230:-230)+(i%64-31.5)*3.3,y=(i&4096)?130:-130,z=((i>>6)%64-31.5)*3.3
    data.set([x,y,z,1,0,1,0,0,.26,.56,.78,0],i*12)
  }
  return data
}}}
const measure=(a,b)=>{
 const sides=[0,0,0,0]
 for(let i=0;i<a.length;i+=4){
   const pixel=i>>2,side=+(pixel%W>=W/2)+2*+(pixel>=W*H/2)
   for(let c=0;c<3;c++)sides[side]+=Math.abs(a[i+c]-b[i+c])
 }
 return sides
}
async function scan(wet,heat,{reverse=false,stream=false,roof=false}={}){
 const model={name:'model',share:.57,set:{scene:'four',count,wet,dust:0,spin:0,coating:'macro',
   heat:1,heatSource:{flame:true,inertia:.22}}}
 const flame={name:'flame',share:.21,set:{floorY:-301,width:375,height:720,x:-230,intensity:heat,wind:0,light:0}}
 const rain={name:'rain',share:.22,set:{width:990,depth:900,light:0,wind:0,windZ:0,roofRadius:roof?550:0,relief:{resolution:128,radius:14}}}
 const world=reverse?[rain,flame,model]:[model,flame,rain]
 const doc={size:[W,H],pointFilter:'quadratic',pointOrder:'balanced',staticGrain:true,fps:30,duration:4,hold:0,
   acts:[{world,camera:{tilt:22,turn:0,distance:1590,lens:1370},light:{glow:0,whiteGlow:0}}]}
 const v=await openStage(doc,{...env,modelThreshold:stream?1:Infinity})
 try{
  const a=Buffer.from(await v.pixels(1.25))
  await v.pixels(3.5)
  assert(a.equals(Buffer.from(await v.pixels(1.25))))
  return a
 }finally{await v.free()}
}
 try{
  const {errors}=await chip()
  for(const reverse of [false,true]){
   const wet=await scan(1,0,{reverse}),base=await scan(0,0,{reverse})
   const hot=await scan(0,1,{reverse}),both=await scan(1,1,{reverse})
   const roof=await scan(1,1,{reverse,roof:true})
   const stream=await scan(1,1,{reverse,stream:true})
   const water=measure(wet,base),fire=measure(hot,base)
   const joint=measure(both,base),covered=measure(both,roof)
   console.log("GPU rain and fire",JSON.stringify({reverse,water,fire,joint,covered,stream:stream.equals(both),dry:roof.equals(hot)}))
   assert.equal(water[2]+water[3]+fire[1]+fire[3],0)
   assert(water[0]>500&&water[1]>500&&fire[0]>500&&fire[2]>500)
   assert.equal(joint[3],0)
   assert.equal(joint[1],water[1])
   assert.equal(joint[2],fire[2])
   assert(joint[0]>500&&joint[0]!==fire[0]&&joint[0]!==water[0])
   assert(stream.equals(both))
   assert(roof.equals(hot))
  }
  assert.deepEqual(errors,[])
 }finally{closeChip()}
