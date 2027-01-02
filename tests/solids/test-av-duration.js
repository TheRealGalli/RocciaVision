import assert from 'node:assert/strict'
import {build} from '../../engine/solids/build.js'
import {normalizeScene} from '../../engine/solids/schema.js'
import {sceneAt} from '../../engine/solids/motion.js'
import {info} from '../../engine/toolkit/sync.js'
import {digest} from '../../engine/toolkit/sync/av.js'
import {info as assembly} from '../../engine/toolkit/assembly.js'
import {info as recipes} from '../../engine/toolkit/recipes.js'

// Keep all input synthetic, including the clock and its checked snapshots.
function fixture(duration=1,fps=24,start=0){
  const sync=structuredClone(info.example)
  sync.times=[0]
  sync.bindings=[{target:'light.0.power',signal:'travel',base:2,amp:3}]
  sync.timing.seconds=start+duration
  const c=sync.score.clock
  Object.assign(c,{duration,start,fps,frames:Math.round(duration*fps),samples:Math.round(duration*c.sampleRate)})
  sync.score.timingSha256=digest(JSON.stringify(sync.timing))
  sync.verification.sha256=digest(JSON.stringify(sync.score))
  return sync
}

const base={objects:[{id:'pin'}]}
const sync=structuredClone(info.example)
delete sync.times
sync.grid={cues:true}
const original=structuredClone({base,sync})
const inherited=await build({base,sync})
assert.deepEqual({base,sync},original)
assert.equal(inherited.scene.duration,1)
assert.equal(inherited.scene.fps,30)
assert.equal(inherited.scene.tracks[0].keys.at(-1)[0],.999999999)
assert.equal(sceneAt(inherited.scene,.3125).lights[0].power,5)
assert.deepEqual(Object.keys(inherited),['scene'])
assert.deepEqual(normalizeScene(inherited.scene),inherited.scene)
assert.ok(Object.isFrozen(inherited.scene))
assert.equal((await build({base})).scene.duration,2)

// Duration is the whole checked AV section, even with page offsets or
// sparse query times, not its song time, latest key or original song length.
const clipped=fixture(3,24,7)
delete clipped.times
clipped.grid={fromFrame:24,frames:2}
const tracked={...base,tracks:[{path:'ambient',keys:[[0,.1],[3,.4]]}]}
const long=await build({base:tracked,sync:clipped})
assert.equal(long.scene.duration,3)
assert.equal(long.scene.tracks[1].keys[0][0],1)
assert.equal(long.warnings.length,1)
assert.match(long.warnings[0],/Partial AV grid.*24 through 25 of 72/)
assert.equal((await build({base,sync:{...clipped,grid:{fromFrame:0,frames:72}}})).warnings,undefined)
const recipe=await build({recipes:recipes.example,sync:fixture(3)})
assert.equal(recipe.scene.duration,3)
const assembled=await build({assembly:assembly.example,sync:fixture(3)})
assert.equal(assembled.scene.duration,3)
assert.ok(assembled.idMap['pair[0]/rim'])

// Intentional tails are valid. No warning or AV metadata enters the scene.
const tail=await build({base:{...base,duration:300},sync})
assert.equal(tail.scene.duration,300)
assert.equal(tail.warnings.length,1)
assert.match(tail.warnings[0],/base.duration 300 s differs from AV duration 1 s/)
assert.equal(sceneAt(tail.scene,299).lights[0].power,1)
assert.equal('warnings' in tail.scene,false)
assert.deepEqual(normalizeScene(tail.scene),tail.scene)
const short=await build({base:{...base,duration:.5},sync:fixture()})
assert.equal(short.scene.duration,.5)
assert.match(short.warnings[0],/Explicit base.duration/)
await assert.rejects(build({base:{...base,duration:.5},sync}),/sync samples exceed base.duration/)
await assert.rejects(build({base,camera:{duration:1.2},sync}),/camera.duration exceeds/)

// Timing constraints are checked independently for AV, scene and film.
const half=await build({base,sync:fixture(2.05,30)})
assert(half.warnings.some(w=>/AV clock has 61 frames.*62 frames/.test(w)))
const low=await build({base,sync:fixture(.01,100)})
assert.equal(low.scene.duration,.01)
assert.match(low.warnings[0],/At 30 fps, 1 frame covers 0.033333333 s/)
const ntsc=await build({base:{...base,fps:30000/1001},sync})
assert.match(ntsc.warnings[0],/30 frames cover 1.001 s/)
assert.equal((await build({base,sync:fixture(300)})).scene.duration,300)
for(const bad of [fixture(.005,240),fixture(301)]){
  await assert.rejects(build({base,sync:bad}),/cannot inherit AV duration.*0.01\.\.300/)
  const explicit=await build({base:{...base,duration:1},sync:bad})
  assert.equal(explicit.scene.duration,1)
  assert.match(explicit.warnings[0],/Explicit base.duration/)
}
const corrupted=fixture()
corrupted.score.clock.duration=4
await assert.rejects(build({base,sync:corrupted}),/mismatch/)
const huge=fixture(301)
delete huge.times
await assert.rejects(build({base,sync:huge}),/4096 samples per page.*0.01\.\.300/)
await assert.rejects(build({base:{...base,duration:null},sync}),/duration/)
console.log('Verified AV duration, explicit edits, clock limits and output frame rounding OK')
