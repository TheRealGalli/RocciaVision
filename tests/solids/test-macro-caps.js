import assert from 'node:assert/strict'
import {normalizeScene} from '../../engine/solids/schema.js'
import {renderCPU} from '../../engine/solids/cpu.js'
import {buildWorld} from '../../engine/solids/geometry.js'

let reference
for (const s of [0,1000,999999,-999999]) {
  const center=[s,s,s],eye=[s,s+.004,s]
  const cylinder={shape:'cylinder',center,size:[.001,.001,.001]}
  const scene=normalizeScene({size:[32,32],samples:1,camera:{eye,target:center,up:[0,0,1],fov:20},
    lights:[{position:eye,radius:0,power:.025}],ambient:0,background:'#000000',objects:[cylinder]})
  const {data}=await renderCPU(scene)
  reference??=data
  assert(data[528*4]>200)
  assert.deepEqual(data,reference)
  const world=buildWorld([cylinder])
  for (const sign of [-1,1]) {
    const cap=world.hit([s+.00005,s+sign*.004,s],[0,-sign,0])
    assert.equal(cap.normal[1],sign)
    assert.equal(world.hit(center,[0,sign,0]).normal[1],sign)
    assert(Math.abs(world.hit([s+sign*.004,s+.00049999,s],[-sign,0,0]).normal[0]-sign)<1e-12)
    const tilted=buildWorld([{...cylinder,size:[.001,.0002,.004],rotation:[0,0,90]}])
    assert.equal(tilted.hit([s+sign*.004,s,s+.001999],[-sign,0,0]).normal[0],sign)
  }
}
// An earlier side hit must win over the far cap, including rays starting inside.
const w=buildWorld([{shape:'cylinder',center:[0,0,0],size:[2,2,2]}])
assert.deepEqual(w.hit([0,0,0],[1,.5,0]).normal,[1,0,0])
assert.deepEqual(w.hit([2,0,0],[-1,-.5,0]).normal,[1,0,0])
