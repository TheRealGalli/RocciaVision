// A pose that passes along a path: arrivals, packed rows, limits and reuse. No GPU.
import assert from 'node:assert/strict'
import model from '../../engine/core/worlds/model.js'
import {modelWindow,skinKey} from '../../engine/core/model-window.js'
import {posePath,writeArcLengths} from '../../engine/core/wave-path.js'
const points=[[0,0,0],[100,0,0],[100,300,0]],at=[0,.5,.6],spec={points,at,span:.4}
const rows=new Float32Array(12*5)
for(const [i,p] of [[0,0,0],[50,9,0],[100,0,0],[103,150,0],[100,300,20]].entries())rows.set(p,i*12)
const out=new Float32Array(8)
writeArcLengths(posePath(spec),rows,out)
assert.deepEqual([...out.slice(0,5)].map(x=>+x.toFixed(4)),[0,.25,.5,.55,.6]) // slow then fast: arrivals, not distances
const build={cloud:async()=>rows},base={scene:'a.rvp',target:'a.rvp',paired:true,midPose:'a.rvp'},set={...base,posePath:spec}
const plain=await model.data({set:base,build}),data=await model.data({set,build})
assert.equal(data.length,plain.length+8)
assert.equal(data[1],-2);assert.equal(plain[1],0);assert.equal(data[2],-1)
assert.deepEqual([...data.slice(-8)],[...out])
const sheet=[];model.sheet(sheet,{},{P:0,given:{...set,midAt:.3}});assert.deepEqual(sheet[8],[.3,.4,0,0])
const layer=given=>[{tr:{seconds:.2},layers:[{B:model,given}]}]
assert.equal(modelWindow(layer(set),()=>5).bytes,data.byteLength)
for(const bad of [{points,at:[0,.5],span:.4},{points,at:[0,.6,.5],span:.4},{points,at,span:.5},{points,at,span:0},{points:[points[0],points[0]],at:[0,.1],span:.1},{...spec,loop:true}])
 assert.throws(()=>posePath(bad),/posePath/)
await assert.rejects(model.data({set:{...set,paired:false},build}),/posePath/)
await assert.rejects(model.data({set:{...set,wavePath:{points}},build}),/posePath/)


// A two-pose change leaves a mark. At constant speed the first leg gets
// a quarter of the available time, regardless of the number of stations.
const pair={...base,midPose:undefined,posePath:{points,span:.2,radius:9}}
const two=await model.data({set:pair,build})
assert.equal(two[2],0)
assert.equal(two[3],15)
assert.equal(two[1],-2)
assert.deepEqual([...two.slice(-8)].map(x=>+x.toFixed(5)),[0,.1,.2,.5,2,0,0,0])
assert.equal(two.byteLength,modelWindow(layer(pair),()=>5).bytes)
const shift=(set,update)=>({...set,posePath:{...set.posePath,...update}})
assert.notEqual(skinKey(pair),skinKey(shift(pair,{span:.3})))
assert.notEqual(skinKey(pair),skinKey(shift(pair,{radius:10})))
assert.equal(skinKey(set),skinKey(shift(set,{span:.2})))
assert.notEqual(skinKey(set),skinKey(shift(set,{at:[.1,.2,.3]})))
const shots=[set,shift(set,{span:.2}),pair].flatMap(layer)
assert.equal(modelWindow(shots,()=>5).bytes,data.byteLength+two.byteLength)
assert(!model.shaderFor([base]).includes('let arrive='))
assert(model.shaderFor([pair,base]).includes('let arrive='))
assert(model.wgsl.includes('let arrive='))
// A crossing is resolved in 3D first. Equal-distance ties use the earlier pass.
const crossing={points:[[-10,0,0],[10,0,0],[0,-10,1],[0,10,1]],at:[0,.2,.5,.7],span:.3}
const cloud=new Float32Array(36)
cloud[14]=1
cloud[26]=.5
const arrivals=new Float32Array(3)
writeArcLengths(posePath(crossing),cloud,arrivals)
assert.deepEqual([...arrivals].map(x=>+x.toFixed(5)),[.1,.6,.1])
for(const radius of [0,-1,Infinity,NaN,null,100001])assert.throws(()=>posePath({...spec,radius}),/radius/)
for(const at of [[0,,.3],[0,NaN,.3],null])assert.throws(()=>posePath({...spec,at}),/posePath/)
for(const points of [[[0,0,0],[1,1,Infinity]],Array.from({length:129},(_,i)=>[i,0,0])])
 assert.throws(()=>posePath({points,span:.5}),/posePath/)
for(const field of [{face:{}},{target:undefined},{pen:{}}])
 await assert.rejects(model.data({set:{...pair,...field},build}),/posePath|pen/)
console.log('Pose path OK · 2/3 poses, arrival times, radius, 3D ties, packing and reuse')
