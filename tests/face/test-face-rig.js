// CPU checks for the model world's point layout, calibration and per-layer uniforms.
import assert from 'node:assert/strict'
import model from '../../engine/core/worlds/model.js'
import {openStage} from '../../engine/core/stage.js'
import {maskRig,packRig} from '../../engine/core/face-rig.js'

const {deepEqual,throws,ok}=assert
deepEqual(packRig(),[0,-206,102,-100,129,110,80,Math.tan(9*Math.PI/180)])
deepEqual(packRig({mouth:[5,0],eyes:[95,180],eyeTilt:0,mouthWidth:84,eyeWidth:50,front:20}),
  [5,0,42,20,95,180,25,0])
for (const rig of [null, 1, [], {typo:1}, {mouth:[0]}, {eyes:[-129,110]}, {eyes:[129,-300]},
                   {mouthWidth:0}, {eyeWidth:'80'}, {eyeTilt:90}, {front:NaN}]) {
  throws(()=>model.sheet([],{}, {P:34,T:0,given:{face:{rig}}}),/set\.face\.rig/)
}
throws(()=>model.sheet([],{}, {P:34,T:0,given:{face:{poses:[{shape:'none',from:0,to:1}]}}}),/shape/)
const names=['MBP','A','EI','OU','FV']
const face={poses:names.map((shape,i)=>({shape,from:i,to:i+1})),
  expressions:[{t:0,blink:0,brow:0,smile:0},{t:6,blink:1,brow:-1,smile:.5}]}
const points=Float32Array.from({length:24},(_,i)=>i/4)
const build={cloud:async()=>points}
const get=face=>model.data({set:{scene:'m',face},build})
const base=await get(),rigged=await get(face)
deepEqual(base,Float32Array.of(2,0,0,0,...points))
deepEqual(rigged,Float32Array.of(2,1,0,0,...points,...packRig(maskRig)))
const p=Array.from({length:116},()=>[0,0,0,0])
function at(T,P=34,articulation=1) {
  model.sheet(p,{articulation}, {P,T,given:{face}})
  return p.slice(P+8,P+10)
}
const [press,a,ei,ou,fv]=names.map((_,i)=>at(i+.5))
ok(press[0][0]===0 && press[1][0]<0 && fv[1][0]>0)
ok(a[0][0]>ou[0][0] && ou[0][0]>ei[0][0] && ei[0][0]>fv[0][0])
ok(ei[0][2]>0 && ou[0][2]<0 && ou[0][3]>a[0][3])
deepEqual(at(6,84),[[0,0,0,0],[0,1,-1,.5]])
deepEqual(p.slice(42,44),fv)
deepEqual(at(1.5),a)
deepEqual(at(1.5,34,.5),[a[0].map(x=>x*.5),a[1]])
deepEqual(at(.5,34,0),press)
deepEqual(at(4.5,34,0),fv)
deepEqual(at(-1),[[0,0,0,0],[0,0,0,0]])
const untouched=structuredClone(p)
model.sheet(p,{}, {P:84,T:5,given:{}})
deepEqual(p,untouched)
// The stage maps new material controls to the extended uniform block.
deepEqual(Object.keys(model.set).slice(13,16),['form','gaze','articulation'])
deepEqual(Object.keys(model.set).slice(16+40),['wet','frost','heat','assemble'])
ok(Object.keys(model.set).length===16+40+4,'16 base, 40 extended and 4 surface values per model')
model.sheet(p,{scatter:.5,morph:.25,wet:.2,frost:.6,heat:.05,assemble:.91},{P:34,T:1.5,given:{face,target:'word.rvp'}})
deepEqual(p.slice(42,44),a,'extended controls preserve both facial rows')
// Reusing the same document after an edit must create a fresh performance.
const doc={faces:{oro:{scene:'maschera.json',track:face}},acts:[
  {world:'model',set:{face:'oro'}},{world:'model',from:2,set:{face:'oro'}}
]}
const plan=await openStage(doc,{},{plan:true})
assert.equal(plan.acts[0].layers[0].given.face,plan.acts[1].layers[0].given.face)
doc.faces.oro.track.rig={eyeWidth:-20}
await assert.rejects(openStage(doc,{},{plan:true}),/eyeWidth/)
console.log('Face rig OK · 5 visemes, expression channels, stable points, layer isolation and calibration')
