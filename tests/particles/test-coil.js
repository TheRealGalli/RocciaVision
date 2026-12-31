import assert from 'node:assert/strict'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {openStage} from '../../engine/core/stage.js'
import {envOf,closeChip} from '../../engine/video.js'
import {fn} from '../../engine/formula.js'
import {particleCatalog} from '../../engine/particles.js'

const video={size:[256,320],fps:24,duration:3,hold:0,music:{bpm:120,timing:{hits:{kick:[1]}}}}
const shot={source:{street:{blocks:3}},count:16384,effect:'unroll',set:{coilSpin:-45},
 layers:[{source:{figure:{}},set:{motion:{kind:'walk',crossing:6,phase:'beat'}}},
   {source:{strokes:[{points:[[-100,0],[100,0]]}]},set:{coil:0,count:1024}}]}
const compile=async extra=>compileParticleVideo('.','.',{direction:'cinema',video,shots:[{...shot,...extra}]})
const {data,report}=await compile()
const [world,figure,line]=data.acts[0].world
const fx=particleCatalog('.',{kind:'effect'})
assert.equal(world.set.coil,fx.effect.unroll.set.coil)
assert.equal(world.set.coilSpan,1670)
assert.equal(figure.set.coilSpan,1670)
assert.equal(figure.set.coilSpin,-45)
assert.equal(figure.set.coil,world.set.coil)
assert.equal(line.set.coil,0)
// The widest view follows bend, even after cue retiming, then returns
// exactly to the starting composition. The artist can opt out or override.
const camera=data.acts[0].camera
const distance=fn(camera.distance,['p'])
assert.equal(distance(0),960)
assert.equal(distance(1),960)
assert.ok(distance(.5)>1250)
assert.equal(camera.focus,camera.distance)
assert.equal((await compile({camera:'locked'})).data.acts[0].camera.distance,960)
assert.equal((await compile({motion:{distance:1420}})).data.acts[0].camera.distance,1420)
assert.equal((await compile({set:{bright:.25}})).data.acts[0].world[0].set.bright,.25)
const reverse=(await compile({effect:'rewind'})).data.acts[0].camera
for(const key of ['distance','x','y']){
 const forward=fn(camera[key],['p']),back=fn(reverse[key],['p'])
 for(let i=0;i<=100;i++)assert.ok(Math.abs(forward(i/100)-back(1-i/100))<1e-6)
}
const plain=await compile({effect:'still'})
assert.equal(report.modelBytes,plain.report.modelBytes)
const bound=await compile({bindings:[{signal:'kick',target:'set.coil',amp:-.15,range:[0,1]}]})
assert.match(bound.data.acts[0].world[1].set.coil,/kick/)
const curves=await compile({curves:[{target:'set.coil',keys:[[0,1],[.3,.7],[1,0]]}]})
assert.equal(curves.data.acts[0].world[1].set.coil,curves.data.acts[0].world[0].set.coil)

assert.equal(curves.report.timeline[0].poseKeys,undefined)
assert.equal(bound.report.timeline[0].poseKeys,undefined)
assert.equal(report.timeline[0].poseKeys[0].frame,36)
for(const effect of ['unroll','rewind']){
 const cue={at:.43,prefer:'kick'}
 const stamped=await compile({effect,cue})
 const [key]=stamped.report.timeline[0].poseKeys
 const evaluate=fn(stamped.data.acts[0].world[0].set.coil,['p'])
 assert.equal(key.at,1)
 assert.equal(key.frame,24)
 assert.equal(key.kind,effect)
 assert.ok(Math.abs(evaluate(cue.at)-.5)<1e-8)
 assert.equal(evaluate(0),effect==='unroll'?1:0)
 assert.equal(evaluate(1),effect==='unroll'?0:1)
}
const env=envOf('.')
env.build.cloud=({scene},n)=>{
 const points=new Float32Array(12*n)
 for(let i=0;i<n;i++){
   const x=(i%64-31.5)*5,y=(Math.floor(i/64)-31.5)*5
   points.set([x,y,scene==='near'?830:-840,1,0,0,1,0,.8,.7,1,2],12*i)
 }
 return points
}
const base={scene:'near',count:4096,spin:0,dust:0,twoSided:1,shade:0,shine:0,rim:0,bright:.18,coilSpan:1670}
const cases=[{},{coil:1},{coil:1,scene:'far'},{coil:.5},{coil:1,firstPart:3},
 {coil:1e-14},{coil:1,coilSpin:60},{coil:1,coilShear:0},{coil:'kick'}]
const acts=cases.map((s,from)=>({from,world:'model',camera:{tilt:0,distance:2200},
  marks:{pixels:1,gain:.21,size:.45},travel:{cut:true},set:{...base,...s}}))
const diff=(a,b)=>a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)
let stage
try{
 stage=await openStage({...video,duration:cases.length,acts,music:{timing:{hits:{kick:[8.25]}}}},env)
 const frame=async t=>Buffer.from(await stage.pixels(t))
 const initial=await frame(.5),closed=await frame(1.5),seam=await frame(2.5),mid=await frame(3.5)
 const delta=diff(closed,initial),error=diff(closed,seam)
 console.log('Coil GPU: seam, full displacement, model bytes',error,delta,report.modelBytes)
 assert.ok(delta>30000&&error<delta*.001)
 assert.ok(diff(mid,initial)>30000&&diff(mid,closed)>30000)
 assert.ok(initial.equals(await frame(4.5)),'part mask')
 assert.ok(initial.equals(await frame(5.5)),'flat limit')
 assert.ok(diff(closed,await frame(6.5))>30000,'spin')
 assert.ok(diff(closed,await frame(7.5))>30000,'shear')
 assert.ok(diff(initial,await frame(8.29))>30000,'kick binding')
 assert.ok(mid.equals(await frame(3.5))&&initial.equals(await frame(.5)),'seek')
}finally{await stage?.free();closeChip()}
