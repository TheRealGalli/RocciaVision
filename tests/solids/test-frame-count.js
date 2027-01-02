import assert from 'node:assert/strict'
import {filmFrames} from '../../engine/solids/frame-count.js'
import {checkCameraSamples} from '../../engine/solids/camera-check.js'
import {normalizeScene} from '../../engine/solids/schema.js'
import {inspectScene} from '../../engine/solids/contacts.js'

assert.equal(filmFrames({duration:2.05,fps:30}),62)
assert.equal(filmFrames({duration:.58,fps:25}),15)
assert.equal(filmFrames({duration:.01,fps:1}),1)
const f=new Float64Array(1),bits=new BigUint64Array(f.buffer)
let count=0
for(const fps of [24,25,30,50,60,24000/1001,30000/1001,60000/1001]){
  for(let i=1;i+.5<=300*fps;i++){
    f[0]=(i+.5)/fps
    assert.equal(filmFrames({duration:f[0],fps}),i+1)
    bits[0]--
    assert.equal(filmFrames({duration:f[0],fps}),i)
    count++
  }
}
const scene=normalizeScene({duration:2.05,fps:30,objects:[{}],tracks:[
  {path:'camera.eye',keys:[[0,[0,0,1]],[61/30-.01,[0,0,1]],[61/30+.01,[0,0,-1]]]}
]})
const last=inspectScene(scene).frames.at(-1)
assert.equal(last.frame,61)
assert.equal(last.camera.degenerate,true)
assert.throws(()=>checkCameraSamples(scene),/frame 61/)
console.log('Verified '+count+' half-frame boundaries and adjacent doubles, including last camera pose')
