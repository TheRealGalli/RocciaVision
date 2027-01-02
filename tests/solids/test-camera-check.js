import assert from 'node:assert/strict'
import {normalizeScene} from '../../engine/solids/schema.js'
import {checkCameraSamples,exposureTime} from '../../engine/solids/camera-check.js'
import {sceneAt} from '../../engine/solids/motion.js'

const scene=(...tracks)=>normalizeScene({duration:1,fps:4,objects:[{id:'ball'}],tracks})
const eye=(start,end,ease='linear')=>({path:'camera.eye',keys:[[0,start],[1,end]],ease})
const through=scene(eye([0,0,1],[0,0,-1]))
assert.throws(()=>checkCameraSamples(through),/frame 2, sample 1\/1 at 0\.5s: camera.eye/)
assert.throws(()=>checkCameraSamples(scene(eye([0,2,1],[0,2,-1],'smooth'))),/frame 2.*camera.up/)
// Only the poses that the renderer actually uses should block a film.
assert.equal(checkCameraSamples(through,{fps:3}),3)
assert.equal(checkCameraSamples(through,{temporal:2}),8)
assert.throws(()=>checkCameraSamples(through,{temporal:2,shutter:0}),/frame 2.*camera.eye/)
assert.equal(checkCameraSamples(scene(eye([0,0,1],[0,0,-1],'hold'))),0)
assert.equal(checkCameraSamples(scene({path:'objects.ball.center',keys:[[0,[0,0,0]],[1,[0,0,1]]]})),0)
assert.equal(checkCameraSamples(scene({path:'camera.target',keys:[[0,[0,0,1]]]})),0)

const between=scene(eye([0,0,1],[0,0,-7]))
// No reservation, WebGPU initialization or encoder should precede validation.
const {render}=await import('../../engine/solids/render.js')
await assert.rejects(render(between,{op:'film',backend:'gpu',fps:2,temporal:2,shutter:1},
  {reserve(){assert.fail('unexpected output')}}),/film frame 0, sample 2.*camera.eye/)
assert.equal(checkCameraSamples(between),4)
assert.throws(()=>checkCameraSamples(between,{fps:2,temporal:2,shutter:1}),
  /frame 0, sample 2\/2 at 0\.125s: camera.eye/)
assert.throws(()=>checkCameraSamples(between,{fps:2,temporal:2,shutter:1,backend:'gpu'}),
  /frame 0, sample 2\/2 at 0\.125s: camera.eye/)
assert.equal(exposureTime(0,0,8,1,2,1),0)
assert.equal(exposureTime(1,7,8,1,2,1),1)
assert.equal(exposureTime(0,1,2,1,2,1),.125)

// With a moving target the eye's hold track still matters.
const targetOnly={path:'camera.target',keys:[[0,[0,0,-1]],[1,[0,0,1]]]}
const composed=scene({path:'camera.eye',keys:[[0,[2,0,0]],[.4,[0,0,0]]],ease:'hold'},targetOnly)
assert.throws(()=>checkCameraSamples(composed),/frame 2.*camera.eye/)
const movingTarget=scene({path:'camera.target',keys:[[0,[3,2,4]],[1,[3,2,6]]]})
assert.throws(()=>checkCameraSamples(movingTarget),/frame 2.*camera.eye/)

// Compare with full sceneAt on a range of fractional clocks and shutters.
for (const input of [through,between,composed,movingTarget]) {
  for (const fps of [1,2,3.8,24,30000/1001]) for (const temporal of [1,2,3,8]) for (const shutter of [0,.5,1]) {
    const samples=shutter?temporal:1
    let bad=null
    outer: for (let frame=0;frame<Math.round(fps);frame++) for (let k=0;k<samples;k++) {
      const time=exposureTime(frame/fps,k,samples,shutter,fps,input.duration)
      try {sceneAt(input,time)}
      catch (e) {
        assert.match(e.message,/camera/)
        bad='frame '+frame+', sample '+(k+1)+'/'+samples+' at '+time+'s'
        break outer
      }
    }
    const test=()=>checkCameraSamples(input,{fps,temporal,shutter})
    if (bad) assert.throws(test,e=>e instanceof RangeError && e.message.includes(bad))
    else assert.equal(test(),Math.round(fps)*samples)
  }
}
assert.throws(()=>checkCameraSamples(through,{signal:AbortSignal.abort()}),{name:'AbortError'})
for (const bad of [{temporal:9},{temporal:1.5},{shutter:1.1},{fps:Infinity}])
  assert.throws(()=>checkCameraSamples(through,bad),RangeError)
