import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {withHeavyJob} from '../../engine/heavy.js'
import {openVideo,closeChip} from '../../engine/video.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {particleCatalog} from '../../engine/particles.js'
import model from '../../engine/core/worlds/model.js'

const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-fracture-'))
const root=path.join(home,'study')
const source={strokes:[{points:[[-200,120],[200,120]],part:2,width:3}]}
const video={size:[320,400],fps:24,duration:3,hold:0,music:{bpm:120,timing:{hits:{kick:[1]}}}}
const basic={count:8192,spin:0,dust:0,twoSided:1,own:1,shade:0,shine:0,rim:0,bright:.18}
const shot={source,count:8192,camera:'locked',set:{fracture:'t-1',breakX:0,breakY:120,breakFloor:-240}}
const compile=set=>compileParticleVideo(home,root,{video,shots:[{...shot,set}]})
const diff=(a,b)=>a.reduce((s,v,i)=>s+Math.abs(v-b[i]),0)
function stats(frame){
 let mass=0,x=0,y=0,red=0,blue=0,yy=0
 for(let i=0;i<frame.length;i+=4){
   const u=(i/4)%320,v=Math.floor(i/(4*320)),w=frame[i]+frame[i+1]+frame[i+2]
   mass+=w;x+=w*u;y+=w*v;yy+=w*v*v;red+=frame[i];blue+=frame[i+2]
 }
 assert.ok(mass>0)
 return {mass,x:x/mass,y:y/mass,spread:Math.sqrt(Math.max(0,yy/mass-(y/mass)**2)),red,blue}
}
try{
 fs.mkdirSync(path.join(root,'assets'),{recursive:true})
 assert.ok(particleCatalog(home,{kind:'material',query:'line'}).material.line)
 // Fracture must stay inside the original control bank. Surface states
 // have a separate vec4 per layer after that bank.
 assert.deepEqual(Object.keys(model.set).slice(0,56),(
  'size spin own light high shade shine rim bright open loose voice dust form gaze articulation '+
  'scatter ring morph wave waveSpeed waveTrack texture textureScale firstPart lastPart radial groove '+
  'strata inner surface trail innerTrack trailTrack innerShare trailShare lag curl release worldLight '+
  'twoSided coil coilSpan coilTilt coilSpin coilShear fracture breakX breakY breakZ breakRadius breakCell '+
  'breakImpulse breakGravity breakFloor burn').split(' '))
 assert.deepEqual(Object.keys(model.set).slice(56),['wet','frost','heat','assemble'])
 const before=await compile({}),after=await compile(shot.set)
 assert.equal(before.report.modelBytes,after.report.modelBytes)
 for(const [key,value] of Object.entries({breakFloor:1e6,breakRadius:0,breakCell:-20,breakImpulse:-1,breakGravity:0,burn:2}))
   await assert.rejects(compile({...shot.set,[key]:value}),new RegExp(key))
 await withHeavyJob('fracture controls',async()=>{
   let v
   try{
     const damage={fracture:2,breakFloor:-240,breakY:120,breakImpulse:0}
     const burst={...damage,breakImpulse:320,fracture:.5}
     const cases=[{},damage,{...damage,fracture:-.1},{...damage,firstPart:3},
       {...damage,breakZ:200,breakRadius:100},{...damage,breakRadius:95},
       burst,{...burst,breakCell:50},{...damage,fracture:.08,burn:1,breakCell:400},
       {...damage,fracture:5},{...damage,fracture:'t-.5'},{...damage,fracture:'kick*2'}]
     const acts=cases.map((fields,from)=>({from,world:'model',travel:{cut:true},
       marks:{pixels:1,gain:.21,size:.45},camera:{tilt:0,distance:1500,lens:1500},
       light:{glow:0,whiteGlow:0},set:{scene:source,...basic,...fields}}))
     v=await openVideo({...video,duration:cases.length,acts,music:{timing:{hits:{kick:[11.25]}}}},root)
     const frame=async t=>Buffer.from(await v.pixels(t))
     const original=await frame(.5),settled=await frame(1.5)
     const start=stats(original),floor=stats(settled)
     assert.ok(Math.abs((floor.y-start.y)-360*320/1080)<2,JSON.stringify({start,floor}))
     for(const i of [2.5,3.5,4.5,10.25])assert.ok(original.equals(await frame(i)),'bypass at '+i)
     assert.ok(settled.equals(await frame(9.5)),'stable contact')
     const local=stats(await frame(5.5))
     assert.ok(local.y>start.y+30&&local.y<floor.y-30&&local.spread>30)
     const grains=await frame(6.5),blocks=await frame(7.5)
     assert.ok(diff(grains,blocks)>10000&&diff(grains,settled)>10000)
     const hot=stats(await frame(8.5))
     assert.ok(hot.red>hot.blue*1.1,JSON.stringify(hot))
     assert.ok(diff(original,await frame(11.25))>10000,'kick')
     assert.ok(grains.equals(await frame(6.5)),'seek')
     console.log('Fracture GPU', {fall:floor.y-start.y,partial:local.y-start.y,
       modeDelta:diff(grains,blocks),redBlue:hot.red/hot.blue,bytes:after.report.modelBytes})
   }finally{await v?.free();closeChip()}
 })
}finally{fs.rmSync(home,{recursive:true,force:true})}
