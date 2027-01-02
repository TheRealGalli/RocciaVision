import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {simulateMachine, machinePlayback} from '../../engine/machine/simulate.js'
import {compileMachine, realtimeMachine} from '../../engine/machine/runtime.js'
import {compileRotors} from '../../engine/machine/player.js'
import {cloud} from '../../engine/cloud.js'
import {compileRigidPose,rigidPoseMatrix} from '../../engine/core/rigid-pose.js'
import {compileParticleMotion} from '../../engine/core/particle-motion.js'
import {validateDesignSource} from '../../engine/design-3d.js'

const example=id=>JSON.parse(readFileSync(new URL('../../examples/machine-'+id+'.json',import.meta.url)))
const eq=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b)
test('a change in rotor density changes the physical transient; no input mutation',()=>{
 const r=example('flywheel'),original=structuredClone(r)
 const a=simulateMachine({...r,steps:48})
 assert.deepEqual(r,original)
 r.model.design.parts[3].density*=4
 const b=simulateMachine({...r,steps:48})
 eq(b.loads[2].inertia,4*a.loads[2].inertia)
 assert.ok(b.final.motor.omega<a.final.motor.omega)
 eq(b.final.shafts[1].angle,-b.final.motor.angle/2)
 assert.ok(b.final.temperature>293.15)
 assert.ok(b.final.probes[0].B[1]>0)
 assert.throws(()=>simulateMachine({...r,model:{...r.model,bindings:[{part:'unknown',axis:'y',shaft:'motor'}]}}))
})
test('motor, winding, crank, thermal energy and frames converge under timestep refinement',()=>{
 const r=example('flywheel'),a=simulateMachine({...r,detail:'frames',every:11})
 const b=simulateMachine({...r,steps:960,machine:{...r.machine,hz:960}})
 assert.deepEqual(a.frames.at(-1),a.final)
 assert.deepEqual(a.final,simulateMachine(r).final)
 assert.ok(Math.abs(a.final.energy.residual)<1e-6)
 eq(a.final.motor.angle,b.final.motor.angle,.001)
 eq(a.final.temperature,b.final.temperature,.0001)
 eq(a.final.crank.slider[1],b.final.crank.slider[1],.00001)
 for(const fps of [30,60,144]){
  const update=realtimeMachine(r.machine,32)
  let result
  for(let i=0;i<fps;i++)result=update(1/fps)
  assert.deepEqual(result.state,compileMachine(r.machine).step(480))
 }
})
test('RVP browser poses agree with native particle_video tracks including eccentric pivots and reverse seeks',async()=>{
 const r=example('flywheel')
 r.model.design.parts[2].at[0]+=3
 const {source,rotors}=machinePlayback(r.machine,r.model)
 const rest=await cloud(source,2048),pose=compileRotors(rest,rotors)
 const {frames}=simulateMachine({...r,detail:'frames'})
 const {video}=simulateMachine({...r,detail:'video'})
 assert.equal(compileParticleMotion(video.set.motion).length,rotors.length)
 const tracks=new Map(video.set.motion.map(j=>[j.firstPart,compileRigidPose(j.rigid,'test')]))
 const out=new Float32Array(rest.length)
 for(const i of [60,0,35,11,60]){
  const {time,shafts}=frames[i]
  assert.equal(pose(shafts,out),out)
  const rows=new Map([...tracks].map(([id,tr])=>[id,rigidPoseMatrix(tr,time)]))
  for(let j=0;j<rest.length;j+=12){
   const matrix=rows.get(rest[j+11])
   if(!matrix){assert.deepEqual(rest.subarray(j,j+12),out.subarray(j,j+12));continue}
   for(const k of [0,4])matrix.forEach(([a,b,c,d],axis)=>{
    const p=j+k
    eq(out[p+axis],rest[p]*a+rest[p+1]*b+rest[p+2]*c+(k?0:d),.00008)
   })
   assert.equal(out[j+11],rest[j+11])
  }
 }
 assert.throws(()=>simulateMachine({...r,detail:'video',every:240}),/half turn/)
})
test('reveal and build reach the native design bit for bit and reject unsupported stages during planning',async()=>{
 const spec=example('build')
 const rest=await cloud({design:spec.design},1024)
 for(const study of [spec.study,{reveal:{axis:[1,0,0],seed:7}}]){
  const at=progress=>cloud({...spec,study:{...study,progress}},1024)
  assert.deepEqual(await at(1),rest)
  const half=await at(.5)
  assert.notDeepEqual(half,rest)
  assert.deepEqual(half,await at(.5))
  for(let i=11;i<rest.length;i+=12)assert.equal(half[i],rest[i])
 }
 spec.study.stages[0].parts=[900]
 assert.throws(()=>validateDesignSource(spec,1024))
})
test('particle probes, sample budgets, independent trace endpoints and phase warning',()=>{
 const r=example('field'),a=simulateMachine(r)
 assert.equal(a.trails.length,2)
 assert.equal(a.trails.reduce((s,t)=>s+t.points.length,0),128)
 for(const t of a.trails){
  const p=a.final.particles.find(q=>q.id===t.id)
  assert.deepEqual(t.points.at(-1),p.position.map(v=>500*v))
 }
 r.machine.hz=10
 assert.match(simulateMachine(r).warnings.join(' '),/rotation/)
 assert.throws(()=>simulateMachine({...r,steps:100000,detail:'frames',every:1}),/output/)
 assert.throws(()=>simulateMachine({...r,machine:{...r.machine,particles:Array(2).fill(r.machine.particles[0])}}),/duplicate/)
 assert.throws(()=>simulateMachine({...r,stepps:1}),/unknown/)
})
test('CLI and compact AI profile return the same numeric result without a project',()=>{
 const run=(file,args,input)=>execFileSync(process.execPath,[file,...args],{encoding:'utf8',input,timeout:15000})
 const args=example('flywheel')
 const cli=JSON.parse(run('visions.js',['machine','examples/machine-flywheel.json'],''))
 assert.deepEqual(cli,simulateMachine(args))
 const request={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'vision_run',arguments:{
  tool:'machine_sim',args,pick:['/final/motor/omega']}}}
 const reply=JSON.parse(run('mcp/ai.js',[],JSON.stringify(request)+'\n'))
 assert.ok(!reply.result.isError,JSON.stringify(reply))
 assert.ok(JSON.stringify(reply).includes(String(cli.final.motor.omega)),JSON.stringify(reply))
})
test('live viscous braking is passive and independent of display timing, even on a light shaft',()=>{
 const motor={resistance:2,inductance:.025,k:.12,inertia:.00008,friction:.0008}
 const brake=.012,hz=480,voltage=.65
 const reference=compileMachine({motor:{...motor,friction:motor.friction+brake},hz,voltage}).step(480)
 for(const fps of [10,30,60,144]){
  const update=realtimeMachine({motor,hz,voltage},48)
  let r
  assert.throws(()=>update(.01,{brake:-.1}))
  for(let i=0;i<fps;i++)r=update(1/fps,{brake})
  assert.deepEqual(r.state,reference)
  assert.ok(r.state.motor.omega>0&&r.state.motor.omega<voltage/motor.k)
 }
})
test('native slider-crank preserves both pins on reverse playback at sampled times',async()=>{
 const r=example('crank'),{video}=simulateMachine(r)
 const {design3d}=await import('../../engine/design-3d.js')
 const {parts,frame}=design3d(video.source)
 const tracks=video.set.motion.map(j=>compileRigidPose(j.rigid,'crank'))
 assert.equal(compileParticleMotion(video.set.motion).length,4)
 const [wheel,pin,,piston]=parts.map(p=>p.pivot)
 const map=(n,t,p)=>rigidPoseMatrix(tracks[n],t).map(([a,b,c,d])=>a*p[0]+b*p[1]+c*p[2]+d)
 for(const i of [0,20,60,120,31,9,0]){
  const t=i/120,lower=map(1,t,pin),upper=map(3,t,piston)
  for(const axis of [0,1]){
   eq(map(2,t,pin)[axis],lower[axis],1e-7)
   eq(map(2,t,piston)[axis],upper[axis],1e-7)
  }
  eq(Math.hypot(lower[0]-upper[0],lower[1]-upper[1])*frame.metresPerUnit,.05)
  eq(upper[0],wheel[0])
 }
 assert.throws(()=>simulateMachine({...r,linkage:{rod:'rod',slider:'rod'}}))
 assert.throws(()=>simulateMachine({...r,machine:{...r.machine,crank:{radius:.008,length:.05}}}),/centre/)
})
