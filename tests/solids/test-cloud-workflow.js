import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const home=fs.mkdtempSync(path.join(os.tmpdir(),'solids-flow-'))
const old=process.env.VISIONS_HOME
process.env.VISIONS_HOME=home
try {
  const P=await import('../../engine/project.js')
  assert.equal(P.HOME,home)
  const {solid,runSolidJob}=await import('../../engine/solids/index.js')
  const {registerParticles}=await import('../../mcp/particles.js')
  const tools=new Map()
  registerParticles((name,title,help,schema,required,handle)=>tools.set(name,handle),
    {P,proj:{type:'string'},s:()=>({type:'string'}),n:()=>({type:'number'}),txt:v=>v})
  const project='studio', name='cursore'
  P.create(project)
  const scene={seed:73,objects:[
    {id:'asse',shape:'cylinder',size:[80,400,80]},
    {id:'anello',shape:'torus',size:[160,40,160]}
  ]}
  const {revision}=await solid({project,name,op:'save',scene})
  const model=await runSolidJob(project,name,{revision,op:'model',points:4096})
  assert.deepEqual(model.partIds,['asse','anello'])
  assert.equal(model.file,'assets/cursore-v000001.rvp')
  const [catalog]=await tools.get('particle_catalog')({project,file:model.file})
  assert.equal(catalog.totalParts,2)
  assert.equal(catalog.count,4096)
  assert.deepEqual(catalog.parts.map(p=>p.id).sort(),[1,2])
  const ring=catalog.parts.find(p=>model.partIds[p.id-1]==='anello')
  assert.ok(ring.count>0 && ring.count<catalog.count)
  const [video]=await tools.get('particle_video')({
    project,name:'scorrimento',direction:'manual',
    video:{size:[320,320],fps:24,duration:2},
    shots:[{source:model.file,count:4096,effect:'still',camera:'locked',
      set:{motion:[{firstPart:ring.id,lastPart:ring.id,shift:[0,'120*sin(pi*T)',0]}]}}]
  })
  assert.equal(video.frames,48)
  assert.equal(video.quality.status,'pass')
  assert.equal(video.packs[model.file],4096)
  assert.deepEqual(video.inputs,[])
  const recipe=P.read(project,'scorrimento')
  assert.ok(!recipe.music?.file)
  const {set}=recipe.acts[0]
  assert.equal(set.scene,model.file)
  // Evaluate the saved joint recipe against an actual RVP point without a device.
  const {readParticles}=await import('../../engine/particle-pack.js')
  const {fn}=await import('../../engine/formula.js')
  const {compileParticleMotion,writeParticleMotion,motionRows,motionPoint}=await import('../../engine/core/particle-motion.js')
  const {NR}=await import('../../engine/core/gpu.js')
  const rows=readParticles(path.join(P.dir(project),model.file))
  const joints=compileParticleMotion(set.motion)
  const table=Array.from({length:motionRows(joints.length)},()=>[0,0,0,0])
  assert.equal(joints.length,1)
  for(const [seconds,dy] of [[0,0],[.5,120],[1,0],[1.5,-120]]){
    writeParticleMotion(table,34,joints,x=>typeof x==='number'?x:fn(x,['T'])(seconds))
    const [first,last]=table[table[NR][1]]
    assert.equal(first,ring.id)
    assert.equal(last,ring.id)
    let moved=0
    for(let i=0;i<rows.length;i+=12) {
      const id=rows[i+11]
      if(id<first||id>last){assert.equal(id,1);continue}
      const [x,y,z]=motionPoint(table,0,rows.subarray(i,i+3))
      assert.equal(x,rows[i])
      assert.ok(Math.abs(y-rows[i+1]-dy)<1e-4)
      assert.equal(z,rows[i+2])
      moved++
    }
    assert.equal(moved,ring.count)
  }
} finally {
  if(old===undefined)delete process.env.VISIONS_HOME
  else process.env.VISIONS_HOME=old
  fs.rmSync(home,{recursive:true,force:true})
}
