import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'compare-')))
process.env.VISIONS_HOME=tmp
process.env.ROCCIA_AUTO_PREVIEW='0'
try{
  const {create,HOME}=await import('../../engine/project.js')
  assert.equal(HOME,tmp)
  const {solid}=await import('../../engine/solids/index.js')
  const project='compare',dir=create(project)
  const scene={size:[40,30],duration:1,fps:12,samples:8,seed:53,objects:[{id:'bead'}],tracks:[
    {path:'objects.bead.center',keys:[[0,[0,0,0]],[1,[1,0,0]]]}
  ]}
  const save=(name,patch)=>solid({op:'save',name,project,scene:{...scene,...patch}})
  await save('a',{})
  await save('b',{size:[80,60],fps:30,seed:42,samples:4})
  await save('b',{camera:{eye:[0,0,3]}})
  await save('short',{duration:.25,tracks:[]})
  await save('portrait',{size:[30,40]})
  await save('crossing',{tracks:[...scene.tracks,{path:'camera.eye',keys:[[0,[0,0,1]],[1,[0,0,-1]]]}]})
  const list=()=>fs.readdirSync(dir,{recursive:true}).sort().map(f=>[f,fs.statSync(path.join(dir,f)).mtimeMs])
  const before=list()
  const run=(args={},opts)=>solid({op:'compare',project,name:'a',seconds:.5,against:{name:'b'},backend:'cpu',...args},opts)
  const pinned=await run({against:{name:'b',revision:1}})
  assert.equal(pinned.b.revision,1)
  assert.equal(pinned.camerasDiffer,false)
  assert.equal(pinned.difference.changedPixels,0)
  assert.equal(pinned.samples,2)
  assert.equal(pinned.seed,53)
  assert.deepEqual(pinned.size,scene.size)
  const matched=await run()
  assert.equal(matched.b.revision,2)
  assert.equal(matched.camerasDiffer,true)
  assert.equal(matched.difference.changedPixels,0)
  const crossing={against:{name:'crossing'}}
  const fixed=await run(crossing)
  assert.equal(fixed.difference.changedPixels,0)
  assert.equal(fixed.camerasDiffer,true)
  assert.equal(fixed.b.invalidCamera,true)
  await assert.rejects(run({...crossing,cameraMode:'original'}),/camera @/)
  const native=await run({cameraMode:'original'})
  assert(native.difference.changedPixels>0)
  const ctx=native.canvas.getContext('2d')
  const read=p=>ctx.getImageData(...p.origin,...native.size).data
  const a=read(native.a),b=read(native.b)
  assert.equal(native.difference.max,a.reduce((max,v,i)=>Math.max(max,Math.abs(v-b[i])),0))
  const grade={exposure:2}
  assert.equal((await run({grade})).difference.changedPixels,0)
  assert((await run({against:{name:'a',grade}})).difference.changedPixels>0)
  for(const against of [null,{},[],{name:'a',grade:{exposure:12}},{name:'a',project:'other'},
    {name:'short'},{name:'portrait'},{name:'b',revision:0},{name:'b',revision:null},{name:'../a'},{name:'absent'}])
    await assert.rejects(run({against}))
  for(const arg of [{cameraMode:'bad'},{seconds:2},{scene},{temporal:2},{shutter:1}])await assert.rejects(run(arg))
  await assert.rejects(run({},{signal:AbortSignal.abort()}),{name:'AbortError'})
  assert.deepEqual(list(),before)
  console.log('Same-time PNG comparison, matched samples and camera, original framing, validation and read-only store OK')
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
