import assert from 'node:assert/strict'
import {info,run} from '../../engine/toolkit/sync.js'
import {digest} from '../../engine/toolkit/sync/av.js'
import * as optics from '../../engine/toolkit/camera.js'
import {applyTiming,exceedsCut} from '../../engine/solids/timing.js'
import {sceneAt} from '../../engine/solids/motion.js'
import {build} from '../../engine/solids/build.js'

// (frame / fps) and (frame * 1001 / numerator) can differ by one ulp.
// The last key belongs to a closed edit range but the AV clip is half-open.
let checked=0
for(const numerator of [30000,60000])for(const frame of [3,7.5,15]){
  const fps=numerator/1001
  const duration=frame*1001/numerator
  const sourceTime=frame/fps
  assert.ok(sourceTime>duration)
  const base={duration,objects:[{id:'pin'}]}
  const sync=structuredClone(info.example)
  const clock=sync.score.clock
  clock.fps=fps
  clock.frames=Math.round(clock.duration*fps)
  sync.verification.sha256=digest(JSON.stringify(sync.score))
  sync.times=[0,duration-1e-9,{frame}]
  const camera={fps,duration:sourceTime,lens:{focusM:[4,5]}}
  const input={camera:optics.run(camera),sync:run(sync)}
  const original=structuredClone(input)
  const joined=applyTiming(base,input)
  const {scene}=await build({base,camera,sync})
  assert.deepEqual(scene,joined)
  assert.deepEqual(input,original)
  for(const track of scene.tracks)assert.equal(track.keys.at(-1)[0],duration)
  const values=input.sync.samples.at(-1).values
  const pose=sceneAt(scene,duration)
  assert.equal(pose.camera.focus,5)
  assert.equal(pose.objects[0].center[1],values['object.pin.center.y'])
  assert.equal(pose.lights[0].power,values['light.0.power'])
  const keys=scene.tracks.find(t=>t.path==='lights.0.power').keys
  assert.equal(keys.at(-2)[0],duration-1e-9)
  const short={...base,duration:duration-1e-9}
  assert.throws(()=>applyTiming(short,{camera:input.camera}),/camera.duration/)
  assert.throws(()=>applyTiming(short,{sync:input.sync}),/time exceeds/)
  await assert.rejects(build({base:short,camera}),/camera.duration exceeds/)
  await assert.rejects(build({base:short,sync}),/sync samples exceed/)
  const duplicate=run({...sync,times:[duration,{frame}]})
  assert.throws(()=>applyTiming(base,{sync:duplicate}),/increase strictly/)
  const end=structuredClone(input.sync)
  Object.assign(end.samples.at(-1),{frame:fps,songTime:1,time:1})
  assert.throws(()=>applyTiming({...base,duration:1},{sync:end}),/below AV duration/)
  checked++
}
assert.ok(exceedsCut(300+1e-9,300))
console.log('Closed AV and camera edit cuts, fractional rates, strict endpoint and 1 ns guards OK',checked)
