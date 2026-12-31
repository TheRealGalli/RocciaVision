import assert from 'node:assert/strict'
import {rigidScene} from '../../engine/rigid-scene.js'
import {createRigidPlayer,rigidMotion} from '../../engine/core/rigid-player.js'

const scene=await rigidScene({hz:120,fps:30,seconds:.5,at:1,units:20,origin:[7,6,5],
 gravity:[0,0,0],floor:null,bodies:[
  {id:'spinner',part:3,position:[1,0,0],size:[1,1,1],velocity:[1,0,0],angularVelocity:[0,0,Math.PI]},
  {id:'wall',part:8,position:[0,4,0],size:[1,1,1],fixed:true}]})
const doc=JSON.parse(JSON.stringify(rigidMotion(scene)))
const player=createRigidPlayer(doc)
assert.deepEqual(player.partIds,[3,8])
assert.equal(player.slot(8),1)
const near=(x,y)=>x.forEach((v,k)=>assert(Math.abs(v-y[k])<1e-5))
const rest=[47,6,5]
near(player.transform(3,rest),rest)
const m=player.sample(1.5)
near(player.transform(3,rest),[37,26,5])
near(player.transform(8,rest),rest)
const p=[1,0,0]
near(player.transform(3,p,p,{direction:true}),[0,1,0])
near(player.transform(3,p,p,{direction:true,inverse:true}),[1,0,0])
for(const t of [3,0,1.175,1.125,1.5,1.125]){
 assert.equal(player.sample(t),m)
 const q=player.transform(3,rest)
 near(player.transform(3,q,q,{inverse:true}),rest)
}
assert.throws(()=>player.transform(77,rest),/unknown part/)
assert.throws(()=>player.sample(NaN),/video seconds/)
for(const invalid of [{format:'new'},{origin:[]},{parts:[doc.parts[0],doc.parts[0]]},{seconds:.05}])
 assert.throws(()=>createRigidPlayer({...doc,...invalid}),/rigid player/)
const split=await rigidScene({seconds:.3,bodies:[{position:[0,.6,0],size:[1,1,1]}],
 fracture:{body:0,energy:.1,grid:[2,1,1],firstPart:12}})
const body=createRigidPlayer(rigidMotion(split))
body.sample(.3)
assert(body.transform(12,[-.25,0,0])[0]<-.25)
assert(body.transform(13,[.25,0,0])[0]>.25)
console.log('Portable rigid player OK · JSON, timing, shared buffer, marker roundtrip, break')
