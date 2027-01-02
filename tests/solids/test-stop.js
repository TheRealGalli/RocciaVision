import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import assert from 'node:assert/strict'
const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'rv-cancel-')))
process.env.VISIONS_HOME=home
process.env.ROCCIA_MUSIC_LOCK=path.join(home,'lock')
delete process.env.ROCCIA_MUSIC_NO_LOCK
const {withHeavyJob}=await import('../../engine/heavy.js')
const {create,job,stop}=await import('../../engine/project.js')
const {solid}=await import('../../engine/solids/index.js')
const project='demo',name='release'
const dir=create(project)
const render=()=>solid({op:'film',project,name,backend:'cpu'},{background:true})
const stopped=async id=>{
  const until=Date.now()+15000
  while(Date.now()<until){
    const j=job(id)
    if(j.state==='stopped'){
      assert(j.finished>=j.started)
      assert(!j.result)
      return
    }
    assert.equal(j.state,'stopping')
    await sleep(50)
  }
  throw Error('stop timed out')
}
try{
  await solid({project,name,op:'save',scene:{size:[128,128],duration:6,samples:2,objects:[{id:'one'}]}})
  const first=await render()
  assert.equal(stop(first.id).state,'stopping')
  await stopped(first.id)
  await withHeavyJob('test holds lock',async()=>{
    const second=await render()
    await sleep(950)
    assert.equal(job(second.id).progress,0)
    stop(second.id)
    await stopped(second.id)
  })
  const third=await render()
  const limit=Date.now()+15000
  while(job(third.id).progress===0&&Date.now()<limit)await sleep(60)
  assert(job(third.id).progress>0)
  stop(third.id)
  await stopped(third.id)
  assert.deepEqual(fs.readdirSync(path.join(dir,'out')),[])
  console.log('OK · stop at launch, waiting for lock, and rendering')
}finally{fs.rmSync(home,{recursive:true,force:true})}
