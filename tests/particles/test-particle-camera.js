import assert from 'node:assert/strict'
import {cameraCatalog,particleCamera} from '../../engine/particle-camera.js'
import {openVideo,closeChip} from '../../engine/video.js'

const near=(a,b)=>assert(Math.abs(a-b)<1e-6,`${a} vs ${b}`)
const xyz=v=>v.slice(0,3)
const sub=(a,b)=>a.map((x,i)=>x-b[i])
const length=v=>Math.hypot(...v)
const target=[95,-15,38]
const moves=Object.keys(cameraCatalog).map(preset=>particleCamera(preset,{target}))
moves.push(particleCamera('orbit',{target,targetEnd:[25,85,40],distance:[1234,2048],turn:[-65,90],roll:[-4,9],lens:[1200,1500]}))
moves.push(particleCamera('dolly',{target,distance:[2000,1500],easing:'linear'}))
const shots=moves.map((camera,i)=>({from:i*4,world:'lathe',set:{spin:0,boosters:1},camera,travel:{cut:true}}))
shots.at(-1).cue={at:.5,prefer:'kick'}
const script={size:[256,320],duration:shots.length*4,acts:shots,music:{timing:{hits:{kick:[shots.at(-1).from+1.5]}}}}
const stage=await openVideo(JSON.parse(JSON.stringify(script)))
try{
  // Exercise the stage projection uniforms, not a second camera simulator.
  const at=(i,t)=>stage.sheet(i*4+t,i)
  for(const [i,name] of Object.keys(cameraCatalog).entries()){
    const start=xyz(at(i,0)[2]),mid=xyz(at(i,2)[2]),end=xyz(at(i,4)[2])
    if(name==='locked')assert.deepEqual(start,mid)
    else assert(length(sub(start,mid))>100,name)
    if(name==='loop')near(length(sub(start,end)),0)
    if(name==='crane')assert(start[1]<mid[1]&&mid[1]<end[1])
    if(name==='dolly'||name==='dive')assert(length(sub(end,target))<length(sub(start,target)))
    let prev=start
    for(let j=0;j<=120;j++){
      const rows=at(i,j/30),eye=xyz(rows[2]),forward=xyz(rows[5]),delta=sub(target,eye),focus=rows[4][3]
      near(length(delta),focus)
      forward.forEach((v,k)=>near(v*focus,delta[k]))
      if(name==='vertigo')near(rows[2][3]/focus,at(i,0)[2][3]/at(i,0)[4][3])
      assert(length(sub(eye,prev))<150,'jump in '+name)
      if(j===1||j===120)assert(length(sub(eye,prev))<3,'hard stop in '+name)
      prev=eye
    }
  }
  const moving=at(shots.length-2,2)
  near(moving[4][3],1641)
  xyz(moving[2]).forEach((v,k)=>near(v+1641*moving[5][k],[60,35,39][k]))
  // The cue moves the dolly midpoint to a kick 0.5 s before the nominal midpoint.
  near(at(shots.length-1,1.5)[4][3],1750)
  const frame=Buffer.from(await stage.pixels(.2))
  assert(!frame.equals(Buffer.from(await stage.pixels(3.8))))
  assert.deepEqual(frame,Buffer.from(await stage.pixels(.2)))
}finally{await stage.free();closeChip()}
assert.throws(()=>particleCamera('constructor'),/choose/)
for(const opts of [{easing:'fall'},{target:[1,2]},{targetEnd:[1,NaN,2]},{tilt:91},{distance:0},{lens:[1,Infinity]},{distance:[44]},{garbage:true},null])
  assert.throws(()=>particleCamera('orbit',opts),/particleCamera/)
assert.throws(()=>particleCamera('vertigo',{lens:[50,60]}),/starting lens/)
console.log('✓ particle cameras: eight paths, target tracking, cue timing, WebGPU replay')
