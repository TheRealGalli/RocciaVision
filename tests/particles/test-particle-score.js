import assert from 'node:assert/strict'
import {directAct} from '../../engine/particle-score.js'
import {openVideo} from '../../engine/video.js'
import {fn} from '../../engine/formula.js'
import {compileParticleVideo} from '../../engine/particle-video.js'

const act={
  world:[{name:'model',set:{scene:{objects:[{shape:'sphere',r:1}]},texture:.6}},'fractal',
    {name:'mist',share:.18,set:{density:.9}}],
  marks:{shape:'pixel',size:.6},camera:{distance:'1900-200*p',tilt:8},light:{glow:.12}
}
const original=structuredClone(act)
const bindings=[
  {target:'set.wave',signal:'kick',base:.1,amp:.8,range:[0,1]},
  {target:'layers.0.set.wave',signal:'bass',amp:.3},
  {target:'layers.1.set.twist',signal:'snare',amp:-.8},
  {target:'layers.2.set.density',signal:'voice',amp:.5},
  {target:'marks.size',signal:'melody',amp:.2},
  {target:'camera.distance',signal:'bass',amp:-40},
  {target:'light.exposure',signal:'kick',amp:.4,range:[.6,1.3]},
  {target:'set.spin',signal:'bass',base:12,amp:30,mode:'speed',from:-32},
  {target:'camera.turn',signal:'kick',base:-4,amp:6,mode:'speed',range:[-12,0]}
]
const curves=[
  {target:'set.ring',keys:[[0,0],[.25,1],[.5,1],[.75,0],[1,0]]},
  {target:'set.scatter',time:'t',keys:[[2,0],[3,1],[4,0]],easing:'linear'},
  {target:'light.exposure',keys:[[0,.6],[.5,.9],[1,1.1]]},
  {target:'layers.1.set.turn',mode:'speed',keys:[[0,5],[1,12]]}
]
const directed=directAct(act,{bindings,curves})
assert.deepEqual(act,original)
assert.deepEqual(directAct(act),act)
assert.deepEqual(directed,JSON.parse(JSON.stringify(directed)))
assert.equal(directed.camera.tilt,8)
assert.equal(directed.light.glow,.12)
assert.equal(directed.world[0].set.texture,.6)
assert.equal(directed.world[1].name,'fractal')
assert.equal(directed.world[2].share,.18)
const timing={hits:{kick:[1,2],snare:[1.5]},signals:{melody:{fps:1,values:[0,.2,1,.6,0]}}}
const plan=await openVideo({size:[256,256],duration:4,acts:[directed],music:{timing}},'.',{plan:true})
assert.deepEqual(plan.worlds,['model','fractal','mist'])
assert(plan.signals.includes('melody'))
const [model,fractal,mist]=plan.acts[0].layers
const evaluate=(expr,values)=>fn(expr,Object.keys(values))(...Object.values(values))
const near=(a,b)=>assert(Math.abs(a-b)<1e-8,`${a} vs ${b}`)
for(const [p,expected] of [[0,0],[.0625,.15625],[.25,1],[.4,1],[.625,.5],[1,0]])
  near(evaluate(model.set.ring,{p}),expected)
for(const [t,expected] of [[-1,0],[1,0],[2.25,.25],[3,1],[3.5,.5],[5,0]])
  near(evaluate(model.set.scatter,{t}),expected)
near(evaluate(model.set.wave,{kick:1,bass:1}),1)
near(evaluate(model.set.wave,{kick:.5,bass:0}),.5)
near(evaluate(fractal.set.twist,{snare:1}),-.8)
near(evaluate(mist.set.density,{voice:.5}),1.15)
near(evaluate(directed.camera.distance,{bass:.5,p:.5}),1780)
near(evaluate(directed.light.exposure,{p:.5,kick:1}),1.3)
near(evaluate(directed.marks.size,{melody:.5}),.7)
assert.equal(model.set.spin.from,-32)
near(evaluate(model.set.spin.speed,{bass:1}),42)
near(evaluate(model.set.spin.speed,{bass:-1}),0)
near(evaluate(directed.camera.turn.speed,{kick:1}),0)
near(evaluate(directed.camera.turn.speed,{kick:0}),-4)
near(evaluate(fractal.com.turn.speed,{p:.5}),8.5)
const single=directAct({world:'fractal'},{bindings:[{target:'layers.0.set.wave',signal:'bass'}]})
assert.equal(single.world,'fractal')
near(evaluate(single.set.wave,{bass:.6}),.6)
for(const target of ['layers.3.set.twist','set.scene','set.morph','set.constructor','marks.shape','marks.cell','light.color','camera.pan','world.0','set.__proto__'])
  assert.throws(()=>directAct(act,{bindings:[{target,signal:'kick'}]}),/directAct/)
for(const change of [{signal:'1*voice'},{signal:'p'},{amp:null},{base:NaN},{range:[1,0]},{mode:'speed',range:[-1,1]},{from:1},{wrong:1}])
  assert.throws(()=>directAct(act,{bindings:[{...bindings[0],...change}]}),/directAct/)
for(const change of [{time:'beat'},{easing:'step'},{keys:[[0,0],[2,1]]},{keys:[[0,0],[0,1]]},{keys:[[0,0],[.3,Infinity]]}])
  assert.throws(()=>directAct(act,{curves:[{...curves[0],...change}]}),/directAct/)
assert.throws(()=>directAct(act,{curves:[curves[0],{...curves[0],target:'layers.0.set.ring'}]}),/duplicate/)
assert.throws(()=>directAct(act,{curves,bindings:[{...bindings[0],target:'set.ring'}]}),/base/)
assert.throws(()=>directAct(act,{bindings:[bindings[0],{...bindings[0],base:.9}]}),/conflicting/)
// The compiler must keep custom score channels during its per-shot preflight.
// Nothing is baked, rendered or written by this test.
const {data,report}=await compileParticleVideo('.','.',{
  video:{size:[256,320],fps:30,duration:12,music:{timing:{
    bpm:120,hits:{low:[1.9,6.1,8.2],mid:[.2,4.2]},signals:timing.signals,
    sections:[{name:'bridge',from:4,to:8}]
  }}},
  shots:[
    {source:act.world[0].set.scene,environment:'menger',layers:[{environment:'mist'}],
      bindings:bindings.filter(b=>!['bass','voice'].includes(b.signal)),curves,cue:{at:.5,prefer:'kick'}},
    {from:{section:'bridge'},environment:'lattice',travel:{seconds:2,before:.25}},
    {from:{bar:4},environment:'gyroid',travel:{cut:true},bindings:[{target:'camera.roll',mode:'speed',amp:8,signal:'snare'}]}
  ]
})
assert.equal(report.timeline[0].frame,57)
assert.deepEqual(report.timeline.map(x=>x.from),[0,4,8])
assert.equal(report.timeline[0].transition,undefined)
assert.deepEqual(report.timeline[1].transition,{start:3.5,end:5.5,cut:false})
assert.deepEqual(report.timeline[2].transition,{start:8,end:8,cut:true})
assert.equal(report.frames,360)
assert.deepEqual(report.timeline[0].worlds,['model','fractal','mist'])
assert.match(data.acts[0].marks.size,/melody/)
assert.equal(report.warnings.some(w=>w.includes('missing music input')),false)
console.log('✓ score bindings, bounded speed, curves, layers, timed shot list and native plan')
