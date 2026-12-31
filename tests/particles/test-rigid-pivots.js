import assert from 'node:assert/strict'
import {compileRigidPose,rigidPoseMatrix} from '../../engine/core/rigid-pose.js'
import {writeRigidPoseInto} from '../../engine/core/rigid-pose-buffer.js'
import {rigidMotion,createRigidPlayer} from '../../engine/core/rigid-player.js'
import {reduceRigidTrack} from '../../engine/core/rigid-reduce.js'

// Identical pose knots, different mass centres, including a return to the
// original pivot. Compare against chords between analytically rotated arms.
const at=1.5,times=[0,.125,.5,.75,1],fps=4
const pose=t=>[3+2*t,4-t,5,0,0,Math.sin(t+.3),Math.cos(t+.3)]
const base={at,fps,times,poses:times.map(pose)}
const A=[2,-1,.5],B=[-1,2,-.25],zero=[0,0,0]
const track={...base,pivots:[[.125,...A],[.5,...B],[.75,...zero]]}
const compiled=compileRigidPose(track,'cut')
const scene={report:{at,seconds:1,units:1,origin:zero,parts:[0,1,2].map(part=>({part,id:part}))},
 tracks:[base,track,structuredClone(track)],motion:[0,1,2].map(rigid=>({rigid,firstPart:rigid}))}
const documents=[false,true].map(compact=>JSON.parse(JSON.stringify(rigidMotion(scene,{compact}))))
assert.equal(documents[1].tracks.length,2)
assert.deepEqual(documents[1].pivots,[null,track.pivots])
const players=documents.map(createRigidPlayer)
const apply=(t,[x,y,z])=>[3+2*t+x*Math.cos(2*t)-y*Math.sin(2*t),4-t+x*Math.sin(2*t)+y*Math.cos(2*t),5+z]
const near=(a,b)=>a.forEach((v,k)=>assert(Math.abs(v-b[k])<1e-12))
for(const i of [3,0,2,1,0]){
 const arm=[zero,A,B,zero][i]
 const from=times[i],to=times[i+1]
 for(const f of [.5,1,.25,0]){
   const t=from+f*(to-from),expected=apply(from,arm).map((v,k)=>(1-f)*v+f*apply(to,arm)[k])
   const rows=rigidPoseMatrix(compiled,at+t).flat()
   const flat=writeRigidPoseInto(compiled,at+t,new Float32Array(14),1)
   assert.deepEqual(Array.from(flat.slice(1,13)),rows.map(Math.fround))
   for(const p of players){
     const m=p.sample(at+t)
     assert.deepEqual(Array.from(m.slice(12,24)),rows)
     assert.deepEqual(m.slice(12,24),m.slice(24))
     near(p.transform(1,[3+arm[0],4+arm[1],5+arm[2]]),expected)
     near(p.transform(0,[3,4,5]),apply(t,zero))
   }
 }
}
assert.throws(()=>writeRigidPoseInto(compiled,at,compiled.arms),/buffer/)
for(const pivots of [null,[],[null],[[0,0,0]],[[.125,1,2,NaN]],[[.25,...A]],[[1,...B]],
 [[.5,...B],[.5,...B]],[[.75,...B],[.5,...A]],Array(32).fill([0,...B])])
 assert.throws(()=>compileRigidPose({...base,pivots},'bad'),/pivots/)
assert.throws(()=>createRigidPlayer({...documents[1],pivots:[null]}),/pivot table/)
assert.throws(()=>createRigidPlayer({...documents[1],pivots:[null,[[1,...A]]]}),/pivots/)
const uniform={at,fps:32,poses:Array.from({length:33},(_,i)=>pose(i/32)),pivots:track.pivots}
const reduced=reduceRigidTrack(uniform,{positionTolerance:10,angleTolerance:1})
assert.equal(reduced.reason,'reduced')
assert.deepEqual(reduced.track.times,times)
assert.deepEqual(reduced.track.pivots,track.pivots)
console.log('Rigid pivots OK · mass centres, transitions, reverse seeks, shared clocks and reduction')

// Rotated, uneven cells with a second cut in a moving island. The group
// containing parts 11 and 12 weighs 3:1. Its centre sits at -10, not -20.
const {rigidScene}=await import('../../engine/rigid-scene.js')
const spec={hz:100,fps:25,gravity:[0,0,0],floor:null,at,origin:[3,7,-4],seconds:.32,units:100,bodies:[
 {id:'pad',mass:4,size:[1,1,1],position:zero,rotation:[0,1,0,1]},
 {position:[0,.64,.25],radius:.1,velocity:[0,-1,0]},
 {id:'side',position:[0,.8,-.4],velocity:[0,-1,0],radius:.1}],
 fracture:{body:'pad',mode:'groups',firstPart:10,cuts:[[.2,.8],[],[]],energyPerArea:.29,
 bonds:{radius:.1},progressive:true,accumulate:true}}
for(const options of [{},{reduce:{positionTolerance:.01,angleTolerance:.001}}]){
 const scene=await rigidScene({...spec,...options})
 const get=id=>scene.tracks[scene.motion.find(m=>m.firstPart===id).rigid]
 const left=get(11),right=get(12)
 const cut=left.times.indexOf(.22)
 assert(cut>0)
 for(const [t,x,y,z] of left.pivots)near([t,x,y,z],t===.04?[.04,0,0,-10]:[.22,0,0,0])
 assert.deepEqual(left.pivots.map(row=>row[0]),[.04,.22])
 near(right.pivots[1],[.22,0,0,-40])
 assert.deepEqual(left.poses.slice(0,cut+1),right.poses.slice(0,cut+1))
 assert.notEqual(left.poses[cut],right.poses[cut])
 const player=createRigidPlayer(JSON.parse(JSON.stringify(rigidMotion(scene,{compact:true}))))
 for(const t of [.22,.21,.17,.06,0]){
   player.sample(at+t)
   assert.deepEqual(player.transform(11,[5,9,-34]),player.transform(12,[5,9,-34]))
 }
}
console.log('Rotated two-stage split OK · weighted centres, independent histories and exact seams')
