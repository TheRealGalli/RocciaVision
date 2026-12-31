import assert from 'node:assert/strict'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'
import {createRigidPlayer,rigidMotion,rigidMotionInfo} from '../../engine/core/rigid-player.js'

const spec={seconds:.32,hz:100,fps:25,at:1.5,units:100,gravity:[0,0,0],floor:null,bodies:[
 {id:'pad',mass:4,size:[1,1,1],position:[0,0,0],rotation:[0,1,0,1]},
 {position:[0,.64,.25],radius:.1,velocity:[0,-1,0]},
 {id:'side',position:[0,.8,-.4],velocity:[0,-1,0],radius:.1},
 {id:'wall',part:99,size:[1,1,1],position:[5,0,0],fixed:true}],
 fracture:{body:'pad',mode:'groups',firstPart:10,grid:[8,1,1],energyPerArea:.15,bonds:{radius:.1}}}
const baseline=await rigidScene(spec)
const before=rigidCacheInfo()
const scene=await rigidScene({...spec,motionInfo:true})
const {motionInfo:info}=scene.report
assert.deepEqual(rigidCacheInfo(),{runs:before.runs,hits:before.hits+1})
assert.deepEqual(info,rigidMotionInfo(scene))
assert.equal(info.tracks.length,4)
assert.equal(info.clocks,1)
assert.deepEqual(info.still,[99])
assert.ok(info.expandedPoses>info.poses)
assert.deepEqual(info.tracks.find(ids=>ids.includes(12)),[12,13,14,15,16,17])
info.tracks[0].length=0
assert.deepEqual(await rigidScene(spec),baseline)
for(const v of ['yes',1,null,{}])await assert.rejects(rigidScene({...spec,motionInfo:v}),/motionInfo/)
for(const v of [{compact:1},{legacy:true},null])assert.throws(()=>rigidMotion(scene,v),/rigid player/)

function roundtrip(scene){
 const original=JSON.stringify(rigidMotion(scene)),packed=JSON.stringify(rigidMotion(scene,{compact:true}))
 assert.equal(JSON.stringify(rigidMotion(scene,{compact:false})),original)
 const v1=JSON.parse(original),v2=JSON.parse(packed)
 assert.equal(v1.format,'vision-rigid-motion-1')
 assert.equal(v2.format,'vision-rigid-motion-2')
 assert.equal(v2.tracks.length,rigidMotionInfo(scene).tracks.length)
 for(const reverse of [false,true]){
   if(reverse){v1.parts.reverse();v2.parts.reverse()}
   const a=createRigidPlayer(v1),b=createRigidPlayer(v2)
   assert.deepEqual(a.partIds,b.partIds)
   for(const t of [0,1.51,1.72,1.545,2.1,1.72,1.5,1.815,1.624]){
     assert.deepEqual(a.sample(t),b.sample(t))
     for(const id of b.partIds){
       const marker=[1,-4,9]
       assert.deepEqual(a.transform(id,marker),b.transform(id,marker))
       assert.deepEqual(a.transform(id,marker,[0,0,0],{inverse:true,direction:true}),
         b.transform(id,marker,[0,0,0],{inverse:true,direction:true}))
     }
   }
 }
 return [Buffer.byteLength(original),Buffer.byteLength(packed)]
}
const sizes=[roundtrip(scene),roundtrip(await rigidScene({...spec,reduce:{angleTolerance:.001,positionTolerance:.01}}))]
for(const [a,b] of sizes)assert(b<a/2)
const doc=rigidMotion(scene,{compact:true})
for(const change of [
 d=>d.parts[0].track=-1,d=>d.parts[0].track='0',d=>d.parts[0].track=100,
 d=>d.tracks[0].clock=-1,d=>d.tracks[0].clock=20,d=>d.tracks[0].clock=1.5,
 d=>d.tracks[0].at=0,d=>d.tracks[0].times=[],d=>d.clocks[0][1]=0,
 d=>d.clocks[0].pop(),d=>d.clocks.push([0]),d=>d.tracks.push(d.tracks[0]),
 d=>d.clocks=null,d=>d.tracks=null,d=>d.tracks[0].poses[0][0]=NaN
]){
 const bad=structuredClone(doc)
 change(bad)
 assert.throws(()=>createRigidPlayer(bad))
}
const player=createRigidPlayer(doc)
const point=player.sample(1.7).slice()
doc.tracks[0].poses[0][0]=1234
doc.clocks[0][0]=999
player.sample(1.5)
assert.deepEqual(player.sample(1.7),point)
assert.deepEqual(scene.tracks,baseline.tracks)

// Two independent bindings can use the same numerical curve. Keep a
// third curve with matching endpoints but a different interior sample.
const track={at:0,fps:2,poses:[0,1,2].map(x=>[x,0,0,0,0,0,1])}
const synthetic={report:{at:0,seconds:1,units:1,origin:[0,0,0],parts:[0,1,2].map(id=>({id,part:id}))},
 motion:[0,1,2].map(rigid=>({rigid,firstPart:rigid})),tracks:Array.from({length:3},()=>structuredClone(track))}
synthetic.tracks[2].poses[1][0]=1.01
const merged=rigidMotion(synthetic,{compact:true})
assert.deepEqual(merged.parts.map(p=>p.track),[0,0,1])
assert.equal(merged.clocks.length,0)
const curves=createRigidPlayer(merged)
curves.sample(.5)
assert.equal(curves.transform(2,[0,0,0])[0],1.01)
assert.equal(curves.transform(1,[0,0,0])[0],1)
console.log('Portable motion table OK · shared paths and clocks, exact matrices, bytes [legacy,compact]',sizes)
