import assert from 'node:assert/strict'
import {compileParticleMotion,writeParticleMotion,motionRows,motionPoint} from '../../engine/core/particle-motion.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {openStage} from '../../engine/core/stage.js'
import {envOf,closeChip} from '../../engine/video.js'

const near=(actual,expected)=>actual.forEach((v,i)=>assert(Math.abs(v-expected[i])<1e-5,actual+' != '+expected))
const sample=(joints,clock,slot,point)=>{
  const rows=new Array(motionRows(joints.length))
  writeParticleMotion(rows,34,joints,undefined,clock)
  return motionPoint(rows,slot,point)
}

// The first pose is already a quarter turn around X. Rotate it around world
// Z by 120 degrees while translating. Alternate quaternion signs and scales.
const s=Math.sqrt(3),start=[2,4,8,1,0,0,1],end=[6,0,10,-1,-s,-s,-1]
const rigid={at:1.75,fps:2,poses:[start,end,[...end.slice(0,3),2,2*s,2*s,2]]}
const joint={firstPart:7,lastPart:9,name:'block',rigid}
const motion=[{firstPart:1,parent:'block',shift:[1,0,0]},joint]
const joints=compileParticleMotion(motion)
const cache=new WeakMap()
const first=compileParticleMotion([joint],'a.motion',cache)
const second=compileParticleMotion([{firstPart:0,rigid}],'b.motion',cache)
assert.equal(second[0].rigid.data,first[0].rigid.data)
assert.notEqual(first[0].rigid.data,joints[0].rigid.data)
assert.equal(joints.physical,true)
assert.equal(joints.length,2)
assert.equal(joints.slots,undefined)
// Stage owns distinct initialized rows, unlike a sparse caller table.
// A named rigid parent can precede its dependent in evaluation only.
const mixed=compileParticleMotion([...motion,{firstPart:12,rigid:{...rigid,times:[0,.35,1]}}])
const table=()=>Array.from({length:motionRows(mixed.length)},()=>[0,0,0,0])
const stable=table()
writeParticleMotion(stable,34,mixed,undefined,{from:1,time:1},true)
const saved=structuredClone(stable)
for(const time of [0,.5,1.875,2.1,2.55,1.8]){
  const expected=table(),actual=table()
  const before=actual.slice()
  writeParticleMotion(expected,34,mixed,undefined,{from:0,time})
  writeParticleMotion(actual,34,mixed,undefined,{from:0,time},true)
  assert.deepEqual(actual,expected)
  const reused=actual.filter((row,i)=>row===before[i]&&row.some(v=>v!==0))
  assert.equal(reused.length,6)
}
assert.deepEqual(stable,saved)
const at=(t,from=0)=>sample(joints,{time:t-from,from,songStart:30},1,[4,4,8])
near(at(0),[4,4,8])
near(at(1.75),[4,4,8])
near(at(1.875),[3+s,4,8.5]) // A quarter arc distinguishes SLERP from linear blending.
near(at(2,2),[5,2+s,9])
near(at(2.25),[5,s,10])
near(at(2.65),[5,s,10])
near(at(100),[5,s,10])
assert.deepEqual(at(2,2),at(2))
near(sample(joints,{time:2},0,[3,4,8]),[5,2+s,9])
near(sample(compileParticleMotion([{firstPart:2,rigid:{fps:1,poses:[start]}}]),{time:99},0,[5,6,7]),[5,6,7])

// Multiple full turns over the Y pole retain the radius and direction.
const poses=Array.from({length:17},(_,i)=>[0,0,0,0,Math.sin(i*Math.PI/8),0,Math.cos(i*Math.PI/8)])
const spin=compileParticleMotion([{firstPart:0,rigid:{fps:8,poses}}])
for(let i=0;i<65;i++){
  const t=i/32
  near(sample(spin,{time:t},0,[1,0,0]),[Math.cos(t*2*Math.PI),0,-Math.sin(t*2*Math.PI)])
}
for(const bad of [{at:-1},{at:NaN},{fps:0},{fps:481},{foo:true},{poses:[]},{poses:[null]},
  {poses:[start.slice(1)]},{poses:[Array(7)]},{poses:[[Infinity,...start.slice(1)]]},{poses:[Array(7).fill(0)]}]){
  assert.throws(()=>compileParticleMotion([{...joint,rigid:{...rigid,...bad}}]),/motion\[0\]\.rigid/)
}
for(const key of ['parent','pivot','rotate','shift','scale','string'])
  assert.throws(()=>compileParticleMotion([{...joint,[key]:0}]),/cannot combine/)
assert.throws(()=>sample(joints,undefined,1,start),/video clock/)

const shot={source:{strokes:[{points:[[2,4,8],[100,4,8]],part:7}]},count:1024,set:{spin:0,dust:0,motion}}
const {data}=await compileParticleVideo('.','.',{video:{duration:3,size:[256,256],fps:30,shutter:0},
  shots:[shot,{...shot,from:2,travel:{cut:true}}]})
assert.deepEqual(data.acts[1].set.motion,motion)
if(process.argv.includes('--gpu')){
  let stage
  try{
    stage=await openStage(data,envOf('.'))
    for(const t of [2.4,1.875,2,2.25,1.98,2.4])near(motionPoint(stage.sheet(t),1,[4,4,8]),at(t))
    const frame=async t=>Buffer.from(await stage.pixels(t))
    const before=await frame(1.7)
    assert(!before.equals(await frame(2.4)))
    assert(before.equals(await frame(1.7)))
  }finally{await stage?.free();closeChip()}
}
console.log('Rigid poses OK · relative rotation, shortest arc, hierarchy, seeks, video clock and cut')
