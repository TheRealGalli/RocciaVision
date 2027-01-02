import assert from 'node:assert/strict'
import * as optics from '../../engine/toolkit/camera.js'
import * as av from '../../engine/toolkit/sync.js'
import {normalizeScene} from '../../engine/solids/schema.js'
import {sceneAt} from '../../engine/solids/motion.js'
import {applyTiming} from '../../engine/solids/timing.js'

const base=normalizeScene({
  objects:[{id:'pin',center:[2,1,-1],size:[.2,.3,.2]}],
  lights:[{position:[4,3,2]}], duration:1, fps:30,
  tracks:[{path:'ambient',keys:[[0,1],[1,.5]]}]
})
const camera=optics.run(optics.info.example),sync=av.run(av.info.example)
const original=structuredClone({camera,sync,base})
const combined=applyTiming(base,{camera,sync})
assert.deepEqual({camera,sync,base},original)
assert.ok(Object.isFrozen(combined.tracks[0].keys))
assert.equal(combined.tracks.length,8)
assert.equal(combined.fps,30)
assert.equal(sceneAt(combined,.5).ambient,.75)
assert.deepEqual(normalizeScene(JSON.parse(JSON.stringify(combined))),combined)
for (const row of camera.samples) {
  const {camera:pose}=sceneAt(combined,row.time)
  for(const field of ['eye','target','fov'])assert.deepEqual(pose[field],row.camera[field])
  assert.equal(pose.focus,row.focusM)
  assert.equal(pose.aperture,row.focalMm/(2*1000*camera.exposure.fStop))
}
for (const {time,values} of sync.samples) {
  const view=sceneAt(combined,time)
  assert.equal(view.lights[0].power,values['light.0.power'])
  assert.deepEqual(view.objects[0].center,[2,values['object.pin.center.y'],-1])
}
assert.equal(sceneAt(combined,7.5/24).lights[0].power,5)
assert.equal(sceneAt(combined,7.5/24).objects[0].center[1],.0125)
assert.equal(sceneAt(combined,.28125).lights[0].power,3)
assert.equal(sceneAt(combined,.8).lights[0].power,2)
assert.ok(!JSON.stringify(combined).includes('reaction.'))
assert.ok(!JSON.stringify(combined).includes('sha256'))
assert.deepEqual(combined,applyTiming(applyTiming(base,{camera}),{sync}))
assert.deepEqual(applyTiming(base,{sync}).camera,base.camera)
assert.deepEqual(applyTiming(base,{camera}).objects,base.objects)
assert.throws(()=>applyTiming(combined,{sync}),/track conflict on lights.0.power/)
assert.throws(()=>applyTiming(combined,{camera}),/track conflict on camera.eye/)
assert.throws(()=>applyTiming(normalizeScene({objects:[{}]}),{sync}),/missing sync target object.pin/)

const still=optics.run({roll:30,lens:{focalMm:100,fStop:2}})
const fixed=sceneAt(applyTiming(base,{camera:still}),.75)
assert.deepEqual(fixed.camera.up,still.samples[0].camera.up)
assert.equal(fixed.camera.aperture,.025)
const short=optics.run({duration:.55,fps:3,lens:{focusM:[4,5]}})
assert.deepEqual(applyTiming(base,{camera:short}).tracks[1].keys.map(k=>k[0]),[0,1/3,.55])
assert.throws(()=>applyTiming(base,{camera:optics.run({roll:[0,80]})}),/roll/)

const extra=av.run({...av.info.example,bindings:[
  {target:'object.pin.center.x',signal:'travel',amp:.5},
  {target:'object.pin.center.z',signal:'travel',amp:-1},
  {target:'object.pin.rotation.y',signal:'travel',amp:720},
  {target:'light.0.position.x',signal:'travel',amp:2},
  {target:'light.0.radius',signal:'travel',amp:.25},
  {target:'object.pin.size.x',signal:'travel',base:1,amp:.3}
]})
const control=sceneAt(applyTiming(base,{sync:extra}),.5)
assert.deepEqual(control.objects[0].center,[.5,1,-1])
assert.deepEqual(control.objects[0].rotation,[0,720,0])
assert.deepEqual(control.objects[0].size,[1.3,.3,.2])
assert.deepEqual(control.lights[0].position,[2,3,2])
assert.equal(control.lights[0].radius,.25)
const projected=av.run({...av.info.example,objects:base.objects.map(({round,...o})=>o),
 lights:base.lights,times:[0,.5]})
assert.deepEqual(sceneAt(applyTiming(base,{sync:projected}),.5).objects[0].center,[2,1.02,-1])

for(const mutate of [
  c=>{c.duration=2},c=>{c.samples[1].time=0},c=>{c.samples[2].time=Infinity},
  c=>{c.samples[0].focusM=.01},c=>{c.samples[0].camera.fov=1},
  c=>{c.samples[1].camera.up=[0,0,0]},c=>{c.samples[0].focalMm=.05},
  c=>{c.samples[0].distanceM=6000},c=>{c.exposure.fStop=0},
  c=>{c.gate.activeMm[1]=.024},c=>{c.unit='mm'},c=>{c.samples.splice(2,1)}
]){
  const broken=structuredClone(camera)
  mutate(broken)
  assert.throws(()=>applyTiming(base,{camera:broken}))
}
for(const mutate of [
  v=>{v.schema='roccia.sync/2'},v=>{v.clock.start=2},v=>{v.clock.frames=25},
  v=>{v.clock.samples=48001},v=>{v.clock.sampleRate=1},v=>{v.samples[0].songTime=1},
  v=>{v.samples[0].frame=1},v=>{v.samples[1].values['light.0.power']=-1},
  v=>{v.samples[0].values['reaction.ring']=Infinity},v=>{v.samples.reverse()},
  v=>{v.samples[2].time=1},v=>{v.samples.splice(1,0,v.samples[0])},
  v=>{delete v.samples[1].values['object.pin.center.y']},
  v=>{v.samples[1].values['object.other.center.x']=1},
  v=>{v.samples[0].values={'reaction.ring':1}},v=>{v.samples=[]},
  v=>{v.samples[0].values={'object.__proto__.rotation.x':1}},
  v=>{v.samples[0].values={'light.00.power':1}},v=>{v.samples[0].units='ms'}
]){
  const broken=structuredClone(sync)
  mutate(broken)
  assert.throws(()=>applyTiming(base,{sync:broken}))
}
for(const invalid of [null,undefined,{},[],{sync:null},{camera:{},other:2}])assert.throws(()=>applyTiming(base,invalid))
let fired=false
const trapped=structuredClone(sync)
Object.defineProperty(trapped.samples[1].values,'light.0.power',{get(){fired=true;return 0}})
assert.throws(()=>applyTiming(base,{sync:trapped}))
assert.equal(fired,false)
assert.deepEqual({camera,sync,base},original)
