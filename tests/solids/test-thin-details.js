import assert from 'node:assert/strict'
import {normalizeScene} from '../../engine/solids/schema.js'
import {inspectScene} from '../../engine/solids/contacts.js'
import {renderCPU} from '../../engine/solids/cpu.js'
import {detail} from '../../engine/solids/detail.js'

function wire(samples,offset=0,size=[.125,36,.001]) {
  const h=32
  return normalizeScene({size:[33,h],samples,
    camera:{eye:[0,0,1000],fov:2*Math.atan(h/2000)*180/Math.PI},
    objects:[{shape:'box',id:'wire',size,center:[offset,0,0]}],
    materials:{default:{color:'#ffffff',emission:1}},lights:[],background:'#000000',ambient:0})
}
const check=scene=>inspectScene(scene,{steps:1}).sampling
const report=check(wire(4))
assert.equal(report.atRisk,1)
assert.equal(report.examples[0].trySamples,8)
assert.equal(report.examples[0].id,'wire')
assert.equal(report.examples[0].widthPx,.125)
assert.equal(check(wire(8)),undefined)
assert.equal(check(wire(4,20)),undefined)
assert.equal(check(wire(4,0,[4,.125,.001])).examples[0].trySamples,8)
assert.equal(check(wire(4,0,[.25,.25,.001])).examples[0].trySamples,16)
assert.equal(check(wire(4,0,[.001,.001,.001])).examples[0].trySamples,null)
assert.equal(check(wire(4,0,[.001,.001,.001])).examples[0].overLimit,true)
const motion=normalizeScene({...wire(4),duration:1,fps:3,tracks:[
  {path:'objects.wire.size',keys:[[0,[1,36,.001]],[1/3,[.125,36,.001]],[2/3,[.0625,36,.001]]]}]})
const moving=inspectScene(motion)
assert.equal(moving.sampling.atRisk,1)
assert.equal(moving.sampling.examples[0].frame,2)
assert.equal(moving.sampling.examples[0].trySamples,16)
// The suggestion can go directly into the CPU diagnostic without changing
// rendering settings or creating files. Only inspect the larger scenes below.
assert.deepEqual(report.examples[0].detail,{op:'detail',seconds:0,
  region:{x:0,y:0,width:33,height:32},testSamples:8})
const pair=await detail(wire(4),{...report.examples[0].detail,backend:'cpu'})
assert.equal(pair.difference.changedPixels,32)
const move=moving.sampling.examples[0].detail
assert.equal(move.seconds,2/3)
assert.equal(move.testSamples,16)
assert.equal((await detail(motion,{...move,backend:'cpu'})).difference.changedPixels,32)

function probe(center,size,samples=4) {
  const scene=normalizeScene({size:[512,384],samples,
    camera:{eye:[0,0,1000],fov:2*Math.atan(384/2000)*180/Math.PI},
    objects:[{id:'wire',shape:'box',size,center}]})
  const {detail}=check(scene).examples[0]
  if (detail) {
    const {x,y,width,height}=detail.region
    assert.ok(x>=0 && y>=0 && x+width<=512 && y+height<=384)
    assert.ok((samples+detail.testSamples)*width*height<=294912)
  }
  return detail
}
assert.deepEqual(probe([100,70,0],[.125,10,.001]).region,{x:292,y:58,width:128,height:128})
// The centre of the object is below or beyond the visible portion. Both
// axes should be clipped before centring the region to within one pixel.
for (const sign of [-1,1]) {
  const {x,y}=probe([sign*248,-sign*162,0],[.125,330,.001]).region
  assert.equal(x,sign===1?384:0)
  assert.ok(Math.abs(y+64-(192+sign*94.5))<=.51)
}
const partial=probe([264,70,0],[330,.125,.001]).region
assert.ok(Math.abs(partial.x+64-433.5)<=.51)
assert.equal(partial.y,58)
const limit=probe([100,70,0],[.001,.001,.001],255)
assert.equal(limit.testSamples,256)
assert.equal(limit.region.width,24)
assert.equal(probe([100,70,0],[.001,.001,.001],256),undefined)

const many=normalizeScene({...wire(4),objects:Array.from({length:20},(_,i)=>({...wire(4).objects[0],id:'f'+i}))})
assert.equal(check(many).atRisk,20)
assert.equal(check(many).examples.length,8)

for(const samples of [4,8,16]){
  let missing=0
  for(let i=0;i<16;i++){
    const {data}=await renderCPU(wire(samples,(i+.37)/64))
    if(!data.some((v,i)=>i%4===0&&v))missing++
  }
  console.log({samples,missing,poses:16})
  assert.equal(missing,samples===4?8:0)
}
