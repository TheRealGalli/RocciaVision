import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {examples} from '../../examples/machine-lab.js'
import {simulateMachine} from '../../engine/machine/simulate.js'
import {studyKinds} from '../../engine/machine/studies.js'
import {cloud} from '../../engine/cloud.js'
import {particles} from '../../engine/particles.js'
import {compileRigidPose,rigidPoseMatrix} from '../../engine/core/rigid-pose.js'
const home=fileURLToPath(new URL('../../',import.meta.url))
const run=(kind,input=examples[kind],full=true)=>simulateMachine({study:{kind,input,full}}).result
const near=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b)
test('every study can run on JSON, compact or detailed, without overwriting inputs',()=>{
 assert.deepEqual(Object.keys(examples).sort(),[...studyKinds].sort())
 for(const kind of studyKinds){
  const before=JSON.stringify(examples[kind])
  const compact=run(kind,undefined,false),all=run(kind)
  assert.ok(JSON.stringify(compact).length<=2500,kind)
  assert.deepEqual(JSON.parse(JSON.stringify(all)),all,kind)
  assert.equal(JSON.stringify(examples[kind]),before)
 }
 for(const item of [{kind:'constructor',input:{}},{kind:'gearMesh',input:examples.gearMesh,full:1},
  {kind:'fluid',input:{},evil:true}])assert.throws(()=>simulateMachine({study:item}))
})
test('elastic tetrahedron patch with free centre, reversed orientation and balanced reactions',()=>{
 const s=structuredClone(examples.solid)
 s.nodes.push([.25,.25,.25]);s.forces.push([0,0,0]);s.fixed.push([false,false,false])
 s.cells=[[0,1,2,4],[0,2,3,4],[3,1,0,4],[1,2,3,4]]
 const r=run('solid',s)
 s.nodes.forEach((v,i)=>v.forEach((x,j)=>near(r.displacements[i][j],x*(j===2?60:-15)*1e-6)))
 for(const v of r.stress)near(v.vonMises,60)
 near(r.reactions.reduce((f,v)=>f+v[2],0),-10)
})
test('pair study passes real cloud sampling, particle planning and native rigid playback',async()=>{
 const req={study:{kind:'pair',input:examples.pair},detail:'video',model:{thickness:.008,boreA:.007,boreB:.014,scale:6000}}
 const {video,final}=simulateMachine(req)
 const rows=await cloud(video.source,1000)
 assert.equal(rows.length,12000)
 const {act}=await particles(home,home,{...video,count:1000})
 assert.ok(act)
 for(const j of video.set.motion){
  const tr=compileRigidPose(j.rigid,'gear')
  const m=rigidPoseMatrix(tr,final.time)
  near(m[0][0],Math.cos(final['angle'+j.firstPart]))
  near(rigidPoseMatrix(tr,0)[0][0],1)
 }
 assert.throws(()=>simulateMachine({...req,model:{...req.model,boreA:2}}))
 const coarse=structuredClone(req)
 Object.assign(coarse.study.input.drive,{every:12000,steps:12000})
 assert.throws(()=>simulateMachine(coarse),/sample/)
})
test('piston load reaches native video and changes wheel phase',()=>{
 const {model,linkage}=JSON.parse(readFileSync(home+'examples/machine-crank.json'))
 const setup={model,linkage,detail:'video'}
 const pose=load=>simulateMachine({...setup,study:{kind:'piston',input:{...examples.piston,load}}})
 const a=pose(0),b=pose(1)
 assert.notEqual(a.final.angle,b.final.angle)
 assert.equal(b.video.set.motion.length,4)
 const [wheel]=b.video.set.motion
 near(rigidPoseMatrix(compileRigidPose(wheel.rigid,'wheel'),1)[0][0],Math.cos(b.final.angle))
})
test('coupon feeds cohesive separation and native free flight without counting rupture work as launch energy',()=>{
 const r=run('rupture')
 near(r.material.toughness,1000)
 near(r.dissipated,.1)
 assert.deepEqual(r.groups,[[0,1],[2]])
 assert.equal(r.flight.bodies.length,2)
 for(const j of r.flight.set.motion)assert.ok(compileRigidPose(j.rigid,'release'))
 const unbroken=structuredClone(examples.rupture)
 unbroken.specimen.frames.length=1
 assert.throws(()=>run('rupture',unbroken),/fractured/)
})
test('superposed gridded fields use same samples as individual solvers',()=>{
 const {shape,dx,electric,magnetic,...p}=examples.coupledField
 const {E}=run('dielectric',{shape,dx,...electric})
 const {B}=run('magnet',{shape,dx,...magnetic})
 const f=run('coupledField')
 assert.deepEqual(f.final,run('gridFlight',{shape,dx,E,B,...p}).final)
 assert.ok(f.field.magneticResidual<1e-8)
})
test('compact AI can select just the failed bond count across calibration, rupture and release', async()=>{
 const {execFileSync}=await import('node:child_process')
 const args={study:{kind:'rupture',input:examples.rupture}}
 const request={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'vision_run',arguments:{
  tool:'machine_sim',args,pick:['/result/failedBonds']}}}
 const reply=JSON.parse(execFileSync(process.execPath,['mcp/ai.js'],{
  cwd:home,encoding:'utf8',input:JSON.stringify(request)+'\n',timeout:20000}))
 assert.ok(!reply.result.isError,JSON.stringify(reply))
 const s=reply.result.content[0].text
 assert.ok(s.includes('1')&&!s.includes('flight'),s)
})
test('FEM on design source converts mm to m about the frame centre before deforming RVP points',async()=>{
 const design={unit:'mm',parts:[{name:'sample',part:7,at:[100,100,100],size:[90,80,40]}]}
 const mesh=examples.solid
 const rest=await cloud({design},300)
 const deformed=await cloud({design,fem:{mesh,amplify:1000}},300)
 for(let i=0;i<rest.length;i+=12){
  for(let k=0;k<3;k++){
   const strain=k===2?.06:-.015
   near(deformed[i+k],rest[i+k]+(rest[i+k]+1000)*strain,4e-5)
  }
  assert.equal(deformed[i+11],7)
 }
 assert.deepEqual(rest,await cloud({design,fem:{mesh,amplify:0}},300))
 await assert.rejects(cloud({design,fem:{mesh,amplify:-1}},300))
 const outside={...design,parts:[{...design.parts[0],at:[900,900,900]}]}
 await assert.rejects(cloud({design:outside,fem:{mesh}},300),/outside/)
})
test('dynamic separation travels from node simulation to native tracks at the correct scale',()=>{
 const study={kind:'damage',input:examples.damage}
 const model={partIds:[2,4,8],scale:1200}
 const {video,final}=simulateMachine({study,detail:'video',model})
 assert.deepEqual(final.groups,[[0,1],[2]])
 for(const [i,t] of video.set.motion.entries()){
  const m=rigidPoseMatrix(compileRigidPose(t.rigid,'damage'),final.time)
  near(m[0][3],(final.nodes[i][0]-examples.damage.nodes[i][0])*model.scale)
  assert.equal(t.firstPart,model.partIds[i])
 }
 assert.throws(()=>simulateMachine({study,detail:'video',model:{...model,partIds:[2,4,4]}}))
})
