// Temporal and optical controls on the GPU. Use a single impulse and
// fixed addresses so any pixel change has a known possible cause.
import assert from 'node:assert/strict'
import {chip,envOf,closeChip} from '../../engine/video.js'
import {openStage} from '../../engine/core/stage.js'

const W=384,H=480,env=envOf('.')
const doc={size:[W,H],pointFilter:'quadratic',pointOrder:'balanced',staticGrain:true,fps:60,shutter:0,
  hold:0,duration:5,music:{timing:{hits:{kick:[.5]}}}}
async function sample(world,set,camera,times){
  const duration=Math.max(doc.duration,Math.ceil(Math.max(...times)+1))
  const v=await openStage({...doc,duration,acts:[{world,set,camera,light:{glow:0,whiteGlow:0}}]},env)
  try{
    const frames=[]
    for(const t of times)frames.push(Buffer.from(await v.pixels(t)))
    for(let i=frames.length-1;i>=0;i--)
      assert(frames[i].equals(Buffer.from(await v.pixels(times[i]))))
    return frames
  }finally{await v.free()}
}
function change(a,b){
  const regions=[0,0]
  for(let i=0;i<a.length;i+=4){
    const side=+(i>=2*W*H)
    for(let k=0;k<3;k++)regions[side]+=Math.abs(a[i+k]-b[i+k])
  }
  return regions
}
async function pluck(){
  const set={lanes:1,span:1000,amplitude:170,speed:1000,pluck:.2,depth:0,
    weave:6,idle:0,sweep:0,twists:5,radius:5,pulse:1.55}
  const camera={turn:0,tilt:0,lens:1350,distance:1770}
  const times=[.45,.49,.5,.59,.7,1.18,1.5,2.1,4.92]
  const [base,...f]=await sample('strings',set,camera,times)
  const d=f.map(x=>change(x,base))
  console.log('GPU travelling pluck',JSON.stringify(d))
  assert.equal(d[0][0]+d[0][1]+d[1][0]+d[1][1],0)
  assert.equal(d[2][0]+d[3][0],0)
  assert(d[2][1]>100&&d[3][1]>100&&d[4][0]>100)
  const rest=await sample('strings',{...set,pulse:0},camera,times)
  assert(rest.every(x=>x.equals(base)))
}
async function pendulums(){
  const camera={turn:43,tilt:9,lens:1350,distance:2250}
  const [first,spread,returned]=await sample('pendulums',{period:12,pulse:0},camera,[0,3.52,12])
  assert(first.equals(returned))
  assert(!first.equals(spread))
  // With the view facing the axle, the sweep travels from screen left
  // to screen right. Reversing sweep exchanges the first responding bob.
  const front={...camera,turn:0,tilt:3}
  const sides=(a,b)=>{
    const sums=[0,0]
    for(let i=0;i<a.length;i+=4){
      const half=+((i/4)%W>=W/2)
      for(let k=0;k<3;k++)sums[half]+=Math.abs(a[i+k]-b[i+k])
    }
    return sums
  }
  for(const sweep of [1,-1]){
    const [base,at,early,late]=await sample('pendulums',
      {lanes:2,width:720,sweep,idle:0,unison:1,radius:98,pulse:2},
      front,[.25,.5,.61,1.61])
    const start=sweep<0?1:0
    const a=sides(base,early),b=sides(base,late)
    console.log('GPU pendulums',sweep,a,b)
    assert(base.equals(at))
    assert(a[start]>1000&&a[1-start]===0)
    assert(b[1-start]>1000)
  }
}
async function optical(){
  const set={rays:0,skin:0,extinction:0,pulse:0,amplitude:14}
  const times=[.3,.77,1.52,3.8,4.3]
  const camera={turn:0,tilt:56,lens:1350,distance:2570}
  const matched=await sample('caustics',{...set,ior:1},camera,times)
  const flat=await sample('caustics',{...set,amplitude:0,ior:1.333},camera,times)
  const bent=await sample('caustics',{...set,ior:1.333},camera,times)
  for(const a of [matched,flat])assert(a.every(b=>b.equals(a[0])))
  const moving=bent.slice(1).map(a=>change(a,bent[0]).reduce((x,y)=>x+y))
  console.log('GPU refracted light',moving)
  assert(moving.every(n=>n>10000))
}
try{
  const {errors}=await chip()
  await pluck()
  await optical()
  await pendulums()
  assert.deepEqual(errors,[])
}finally{closeChip()}
