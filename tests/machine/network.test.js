import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {simulateMachine} from '../../engine/machine/simulate.js'
import {realtimeMachine} from '../../engine/machine/runtime.js'
import {advanceSwarm} from '../../engine/machine/swarm.js'
const read=id=>JSON.parse(readFileSync(new URL('../../examples/machine-'+id+'.json',import.meta.url)))
const {machine}=read('circuit')
const eq=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b)
test('RLC and voice coil exchange power, settle and obey KCL at each step',()=>{
 const {final,frames}=simulateMachine({machine,steps:4000,detail:'frames',every:11})
 assert.equal(frames[0].circuit,null)
 assert.deepEqual(frames.at(-1),final)
 for(const f of frames.slice(1)){
  const a=f.circuit.amps
  eq(a.line,a.filter+a['@actuator'])
  eq(f.energy.residual,0)
 }
 eq(final.circuit.volts.coil,2)
 eq(final.actuator.current,1)
 eq(final.actuator.position,.01)
 eq(final.energy.stored,.015)
 const unloaded=simulateMachine({machine:{hz:4000,circuit:{elements:machine.circuit.elements}},steps:4000})
 eq(unloaded.final.circuit.volts.coil,4)
})
test('voice coil agrees with direct supply, including nonzero load, initial state and back EMF',()=>{
 const initial={current:.25,position:-.003,velocity:.4}
 const common={actuator:machine.actuator,load:[[0,.1],[.01,-.1]],hz:4000,initial}
 const run=patch=>simulateMachine({machine:{...common,...patch},steps:120,detail:'frames'}).frames
 const a=run({voltage:4}),b=run({circuit:{elements:machine.circuit.elements.slice(0,1),output:'supply'}})
 for(let i=1;i<a.length;i++){
  assert.deepEqual(a[i].actuator,b[i].actuator)
  eq(b[i].circuit.amps['@actuator'],(a[i].actuator.current+a[i-1].actuator.current)/2)
 }
})
test('coupled RL step converges to the analytical transient when mechanical coupling is weak',()=>{
 const actuator={...machine.actuator,k:1e-9}
 const circuit={...machine.circuit,elements:machine.circuit.elements.slice(0,2)}
 const exact=1-Math.exp(-4*.005/.01)
 const error=hz=>Math.abs(simulateMachine({machine:{actuator,circuit,hz},steps:.005*hz}).final.actuator.current-exact)
 assert.ok(error(8000)<error(4000)*.26)
})
test('reject silent overrides, dangling terminals and oversized output',()=>{
 for(const patch of [{voltage:1},{motor:{}},{circuit:{...machine.circuit,output:'ghost'}},{circuit:{...machine.circuit,output:'0'}}])
  assert.throws(()=>simulateMachine({machine:{...machine,...patch}}))
 assert.throws(()=>simulateMachine({machine,steps:5000,detail:'frames'}),/output/)
 assert.throws(()=>simulateMachine({machine,model:{}}))
 assert.throws(()=>simulateMachine({machine,build:{}}))
})
test('assembly recipe exports native part-specific tracks, requiring a fixed sample count when rotating',()=>{
 const {design,study:{stages}}=read('build')
 assert.throws(()=>simulateMachine({build:{design,stages}}),/count/)
 const {video}=simulateMachine({build:{design,stages,count:1024}})
 assert.equal(video.count,1024)
 assert.equal(video.set.motion.length,2)
 assert.equal(video.set.motion[1].firstPart,3)
})
test('failed real-time probe restores the clock fraction as well as the machine',()=>{
 const update=realtimeMachine({hz:100,motor:{k:1,resistance:1,inductance:.1,inertia:1},
  coil:{center:[0,0,0],axis:[0,1,0],radius:.1,turns:1},probes:[[.1,0,0]]})
 update(.004)
 assert.throws(()=>update(.009,{voltage:2}))
 assert.equal(update(.006).state.tick,1)
})
test('uniform accelerated path matches independent single steps across batches and warns on coarse sampling',()=>{
 const r=read('field').machine
 const {frames,warnings}=simulateMachine({machine:{...r,hz:50},steps:15,every:5,detail:'frames'})
 assert.match(warnings.join(' '),/magnetic/)
 let expected=r.particles
 for(let i=1;i<=15;i++){
  expected=advanceSwarm(expected,.02,()=>({E:r.field.electric,B:r.field.magnetic}),[0,0,0])
  if(i%5===0)assert.deepEqual(frames[i/5].particles,expected)
 }
})
test('linear video moves the selected part by the simulated stroke, in metres',async()=>{
 const {compileRigidPose,rigidPoseMatrix}=await import('../../engine/core/rigid-pose.js')
 const {design3d}=await import('../../engine/design-3d.js')
 const {design}=read('build')
 const model={design,bindings:[{part:'crown',shaft:'actuator',axis:'y'}]}
 const run={machine,model,steps:4000,detail:'video',every:32}
 const {video,final}=simulateMachine(run)
 const [joint]=video.set.motion
 assert.equal(joint.firstPart,3)
 const track=compileRigidPose(joint.rigid,'stroke')
 const {frame}=design3d({design})
 eq(rigidPoseMatrix(track,1)[1][3]*frame.metresPerUnit,final.actuator.position)
 eq(rigidPoseMatrix(track,0)[1][3],0)
 assert.throws(()=>simulateMachine({...run,model:{design,bindings:[...model.bindings,...model.bindings]}}))
})
