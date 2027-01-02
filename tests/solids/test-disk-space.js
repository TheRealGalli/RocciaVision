// Tiny real encoder and project. Only filesystem capacity is simulated.
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'rv-space-')))
process.env.VISIONS_HOME=home
process.env.ROCCIA_AUTO_PREVIEW='0'
const original=fsp.statfs
try{
  const P=await import('../../engine/project.js')
  const {solid,runSolidJob}=await import('../../engine/solids/index.js')
  const project='space',name='trial',dir=P.create(project)
  const scene={size:[48,32],samples:1,fps:8,duration:.5,objects:[{id:'ball'}]}
  const {revision}=await solid({op:'save',project,name,scene})
  const options={op:'film',revision,backend:'cpu',cacheMiB:1}
  const cache=path.join(dir,'.solids-checkpoints-v1')
  const frames=()=>fs.readdirSync(cache).filter(x=>x.endsWith('.rgba')).length
  const run=extra=>runSolidJob(project,name,{...options,...extra})
  const calls=[]
  let available=10002n
  fsp.statfs=async(root,options)=>{
    calls.push([root,options.bigint])
    return {blocks:1000000n,bsize:4096n,bavail:available,bfree:900000n}
  }
  // 6144-byte frames occupy two blocks. Just one frame fits above 1%.
  const control=new AbortController()
  let writes=0
  await assert.rejects(run({signal:control.signal,onProgress(){
    available=10001n
    if(++writes===3)control.abort()
  }}),{name:'AbortError'})
  assert.equal(writes,3)
  assert.equal(frames(),1)
  assert.ok(calls.length>=2)
  assert.ok(calls.every(([root,bigint])=>root===dir&&bigint===true))
  assert.deepEqual(fs.readdirSync(path.join(dir,'out')),[])
  const resumed=await run()
  assert.equal(resumed.reused,1)
  assert.deepEqual(resumed.checkpoints,{capacity:4,written:0,skipped:3,lowSpace:3})
  assert.equal(resumed.warnings.length,1)
  assert.match(resumed.warnings[0],/Low disk space/)
  assert.equal(frames(),0)
  assert.ok(fs.statSync(path.join(dir,resumed.file)).size>0)
  const record=await solid({op:'receipt',project,name})
  assert.deepEqual(record.result.checkpoints,resumed.checkpoints)
  // Large volumes cap the reserve at 512 MiB. No new disk-size data is persisted.
  fsp.statfs=async()=>({blocks:1000000000n,bsize:4096n,bavail:131080n})
  const enough=await run()
  assert.deepEqual(enough.checkpoints,{capacity:4,written:4,skipped:0})
  assert.equal(enough.warnings,undefined)
  // Temporarily low space at the very first frame. When room returns
  // the next two frames can fill the two slots, even past index 1.
  let checks=0
  fsp.statfs=async()=>({blocks:1000000n,bsize:4096n,bavail:++checks===1?10001n:15000n})
  const {render}=await import('../../engine/solids/render.js')
  const {openStore}=await import('../../engine/solids/storage.js')
  const source=(await solid({op:'read',project,name})).scene
  const clock=performance.now
  let elapsed=0,recovered
  try{
    Object.defineProperty(performance,'now',{configurable:true,value:()=>clock.call(performance)+elapsed})
    recovered=await render(source,{...options,name,cacheMiB:2*48*32*4/1048576,onProgress:()=>{elapsed+=1050}},openStore(project,name))
  }finally{delete performance.now}
  assert.deepEqual(recovered.checkpoints,{capacity:2,written:2,skipped:2,lowSpace:1})
  fsp.statfs=async()=>{throw Error('not supported')}
  const fallback=await run()
  assert.deepEqual(fallback.checkpoints,enough.checkpoints)
  console.log('OK · interrupted under low space, reused 1/4, skipped 3, film and receipt intact')
}finally{
  fsp.statfs=original
  fs.rmSync(home,{recursive:true,force:true})
}
