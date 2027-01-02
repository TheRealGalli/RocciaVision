import assert from 'node:assert/strict'
import {areas,toolkit} from '../../engine/toolkit/index.js'
import {solid} from '../../engine/solids/index.js'
import {build} from '../../engine/solids/build.js'
import {sceneAt} from '../../engine/solids/motion.js'

const examples={}
assert.equal((await toolkit()).length,9)
for(const area of areas){
  const {example,description}=await toolkit({area})
  assert(description&&example)
  const before=JSON.stringify(example)
  const result=await toolkit({area,input:example})
  assert(result)
  assert.equal(JSON.stringify(example),before)
  assert.deepEqual(result,await toolkit({area,input:JSON.parse(before)}))
  examples[area]=example
}
const {assembly,recipes,lighting,camera,sync}=examples
const wheels=await solid({op:'validate',build:{assembly}})
assert.equal(wheels.objects,4)
assert(wheels.idMap['pair[0]/rim'])
const rail=await solid({op:'validate',build:{recipes,lighting}})
assert(rail.objects>=1)
const base={size:[40,30],objects:[{id:'pin'}]}
const animated=await build({base:{...base,tracks:[{path:'lights.1.power',keys:[[0,1],[1,4]]}]},lighting})
assert.equal(sceneAt(animated.scene,1).lights[1].power,4)
await assert.rejects(solid({op:'validate',scene:base,name:false}))
await assert.rejects(solid({op:'validate',scene:base,project:0}))
const spec={base,camera,sync,lighting}
const {scene}=await build(spec)
const pose=sceneAt(scene,.3125)
assert.equal(pose.lights.length,3)
assert.equal(pose.lights[0].power,5)
assert(Math.abs(pose.objects[0].center[1]-.0125)<1e-8)
const {canvas}=await solid({op:'preview',build:spec,seconds:.3125,backend:'cpu'})
assert.equal(canvas.width,40)
await assert.rejects(toolkit({area:'../project'}))
await assert.rejects(toolkit({area:'brief',input:{},exec:'forbidden'}))
await assert.rejects(build({base,unknown:true}))
await assert.rejects(build({base,assembly,recipes}))
await assert.rejects(solid({op:'preview',scene:base,build:{base}}))
console.log('Nine local tools, assembly, camera, light and sync integration OK')
