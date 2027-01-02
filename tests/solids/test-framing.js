import assert from 'node:assert/strict'
import {solid} from '../../engine/solids/index.js'

async function preview(w,h,expected){
  const scene={size:[w,h],samples:1,lights:[],objects:[{id:'ball',shape:'sphere'}]}
  const out=await solid({op:'preview',scene,backend:'cpu'})
  assert.equal(out.backend,'cpu')
  const size=[out.width,out.height]
  assert.deepEqual(size,expected)
  assert.deepEqual([out.canvas.width,out.canvas.height],size)
  assert.deepEqual(scene.size,[w,h])
  assert.ok(Math.max(...size)<=384 && Math.min(...size)>=1)
  const a=out.width*h,b=out.height*w
  assert.ok(Math.abs(a-b)<=.01*Math.min(a,b))
}

for(const [w,h,width,height] of [
  [16,4096,1,256], [26,4096,2,315], [32,4096,3,384],
  [1920,1080,384,216], [47,23,47,23]
]){
  await preview(w,h,[width,height])
  await preview(h,w,[height,width])
}
console.log('Solid CPU preview framing OK · 10 landscape and portrait cases')
