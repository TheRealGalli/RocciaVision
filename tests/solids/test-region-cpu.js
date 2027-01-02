import assert from 'node:assert/strict'
import {normalizeScene} from '../../engine/solids/schema.js'
import {renderCPU} from '../../engine/solids/cpu.js'
import {regionBounds,renderPixels} from '../../engine/solids/cpu-raster.js'

const full={x:0,y:0,width:47,height:32}
const size=[full.width,full.height]
assert.deepEqual(regionBounds(size),full)
assert.deepEqual(regionBounds(size,full),full)
assert.notEqual(regionBounds(size,full),full)
assert.deepEqual(regionBounds([1,1]),{x:0,y:0,width:1,height:1})
for (const bad of [null,[],[1,2,3],{},[1,0],[1,4097],[-2,1],[2,1.1],[NaN,5]])
  assert.throws(()=>regionBounds(bad),/size/)
for (const bad of [null,true,42,'',[],{},Object.create(full),{...full,z:0},{...full,[Symbol()]:0},
  {...full,x:-1},{...full,x:1},{...full,y:-1},{...full,y:1},{...full,width:0},{...full,height:0},
  {...full,width:11.5},{...full,x:'0'},{...full,y:Infinity},{...full,height:NaN},
  {...full,get width(){throw Error('getter called')}}])
  assert.throws(()=>regionBounds(size,bad),/region/)

let checks=0
for(const [samples,aperture,seed] of [[1,0,1],[4,0,0],[7,.4,0xffffffff]]) {
  const scene=normalizeScene({size,seed,samples,camera:{eye:[0,0,4],focus:5,aperture},
    objects:[{size:[2,2,2]}],lights:[{radius:2}]})
  const base=await renderCPU(scene)
  for(const [x,y,width,height] of [
    [0,0,47,32],[0,0,4,9],[45,30,2,2],[13,7,23,17],[16,23,1,1],[23,0,1,32],[0,17,47,1]
  ]){
    const region=Object.freeze({x,y,width,height})
    const part=await renderCPU(scene,{region})
    assert.equal(part.width,width)
    assert.equal(part.height,height)
    assert.equal(part.data.length,4*width*height)
    for(let i=0;i<height;i++){
      const start=4*((i+y)*base.width+x)
      assert.deepEqual(part.data.subarray(4*i*width,4*(i+1)*width),base.data.subarray(start,start+4*width))
    }
    checks++
  }
  const region={x:9,y:11,width:5,height:7}
  let rays=0
  await renderPixels(scene,()=>{rays++;return [1,1,1]},undefined,region)
  assert.equal(rays,region.width*region.height*samples)
  await assert.rejects(renderCPU(scene,{region:{...region,width:40}}),/region/)
  await assert.rejects(renderCPU(scene,{region,signal:AbortSignal.abort()}),{name:'AbortError'})
}
console.log('CPU regions: '+checks+' exact crops, ray counts and cancellation OK')
