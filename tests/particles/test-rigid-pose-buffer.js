import assert from 'node:assert/strict'
import {compileRigidPose,rigidPoseMatrix} from '../../engine/core/rigid-pose.js'
import {createRigidPlayer} from '../../engine/core/rigid-player.js'
import {writeRigidPoseInto,writeRigidPoseRows} from '../../engine/core/rigid-pose-buffer.js'

const at=1.625,seconds=1
// Analytic quarter of a 90 degree turn. Linear quaternion interpolation
// would not give pi/8 here. The centre moves while the rest pivot rotates.
const pivot=compileRigidPose({at,fps:60,times:[0,.5],poses:[
 [1,2,-3,0,0,0,1],[5,4,1,0,0,-1,-1]
]},'pivot')
const c=Math.cos(Math.PI/8),s=Math.sin(Math.PI/8)
const expectedTurn=[c,-s,0,2-(c-2*s),s,c,0,2.5-(s+2*c),0,0,1,1]
const turn=writeRigidPoseInto(pivot,at+.125,new Float64Array(12))
expectedTurn.forEach((v,i)=>assert(Math.abs(turn[i]-v)<1e-14))
const times=[0,.03,.10001,.10002,.25,.5,.8125,1]
const angles=[0,1e-8,.06,.124,1.9,3.8,5.9,7.2]
function makeTrack(id){
 const poses=angles.map((angle,i)=>{
   const a=(angle+id*.231)/2
   // Non-unit, alternating quaternion signs and a rotated rest frame.
   const s=(i%2?-1:1)*(i+1),x=Math.sin(.14+id*.01),w=Math.cos(.14+id*.01)
   return [(id+1)*1.23456789+i,-i/7,1e6-i*.01,
     s*Math.cos(a)*x,s*Math.sin(a)*x,s*Math.sin(a)*w,s*Math.cos(a)*w]
 })
 if(id===0)return {at,fps:7,poses:poses.slice(0,1),times:[0]}
 return {at,fps:7,poses,...(id%2?{times}: {})}
}
const parts=Array.from({length:32},(_,i)=>({id:i,part:100-i,track:makeTrack(i)}))
parts.splice(7,0,{id:'static',part:0})
const curves=parts.map(p=>p.track?compileRigidPose(p.track,'test'):null)
const source=structuredClone(curves)
const player=createRigidPlayer({format:'vision-rigid-motion-1',at,seconds,units:1,origin:[0,0,0],parts})
const width=parts.length*12,flat=new Float64Array(width+6).fill(-11)
const view=flat.subarray(2,-2),f32=new Float32Array(14).fill(-22)
const table=Array.from({length:5},()=>[-33,-33,-33,-33])
const refs=table.slice()
for(let i=0;i<parts.length;i++)if(!curves[i]){
 const o=1+12*i
 view.fill(0,o,o+12)
 view[o]=view[o+5]=view[o+10]=1
}
const bytes=a=>new Uint8Array(a.buffer,a.byteOffset,a.byteLength)
let matrices=0
for(const local of [-2,0,.001,.03,.100015,1,.10002,.99,.1,.10001,.5,.8125,.25,2,.8125,-1]){
 const t=at+local,expected=player.sample(t)
 for(let i=0;i<parts.length;i++){
   const curve=curves[i]
   if(!curve)continue
   const goal=rigidPoseMatrix(curve,t),o=1+12*i
   assert.equal(writeRigidPoseInto(curve,t,view,o),view)
   assert.equal(writeRigidPoseInto(curve,t,f32,1),f32)
   assert.equal(writeRigidPoseRows(curve,t,table,1),table)
   for(let r=0;r<3;r++)for(let c=0;c<4;c++){
     assert.equal(table[r+1][c],goal[r][c])
     assert.equal(view[o+4*r+c],goal[r][c])
     assert.equal(f32[1+4*r+c],Math.fround(goal[r][c]))
   }
   matrices++
 }
 assert.deepEqual(bytes(view.subarray(1,-1)),bytes(expected))
}
assert.deepEqual(curves,source)
refs.forEach((v,i)=>assert.equal(v,table[i]))
for(const r of [0,4])assert.deepEqual(table[r],[-33,-33,-33,-33])
assert.deepEqual([...flat.slice(0,3),...flat.slice(-3)],Array(6).fill(-11))
assert.equal(f32[0],-22);assert.equal(f32.at(-1),-22)
// Never hold on to the last output, including across two exposures.
const other=[[],[],[]],saved=structuredClone(table)
writeRigidPoseRows(curves[1],at+.13,other)
assert.deepEqual(table,saved)
const curve=curves[1],tooShort=new Float64Array(11)
for(const out of [tooShort,new Int32Array(12),curve.data,curve.data.subarray(3)])
 assert.throws(()=>writeRigidPoseInto(curve,at,out),/matrix buffer/)
for(const offset of [-1,.5,3])assert.throws(()=>writeRigidPoseInto(curve,at,f32,offset),/matrix buffer/)
assert.throws(()=>writeRigidPoseRows(curve,at,table,3),/row range/)
assert.throws(()=>writeRigidPoseRows(curve,at,[other[0],other[0],other[2]]),/distinct rows/)
assert.deepEqual(curves,source)
console.log('✓ Native pose buffers, irregular contacts, reverse seeks, 32 moving and one fixed part',{matrices,cells:12*matrices})
