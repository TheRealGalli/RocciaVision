import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {setTimeout as sleep} from 'node:timers/promises'
import assert from 'node:assert/strict'
const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'rv-commit-')))
process.env.VISIONS_HOME=home
process.env.ROCCIA_AUTO_PREVIEW='0'
process.env.ROCCIA_MUSIC_LOCK=path.join(home,'lock')
const P=await import('../../engine/project.js')
const proj='local',name='sphere',dir=P.create(proj)
const file=path.join(dir,name+'.json')
const scene=title=>({title,objects:[{name:'ball',shape:'sphere',r:1.2,material:'gold'}]})
const publish=d=>P.write(proj,name,d)
const read=()=>P.read(proj,name)
const wait=async id=>{
  for(let i=0;i<200;i++){
    const j=P.job(id)
    assert.notEqual(j.pid,process.pid)
    if(j.state!=='running'){
      assert.equal(j.state,'done',j.error)
      return
    }
    await sleep(50)
  }
  throw Error('job timed out')
}
try{
  await publish(scene('first'))
  const broken=publish({objects:[{shape:'broken'}]})
  assert.equal(read().title,'first')
  fs.writeFileSync(file,JSON.stringify(scene('external')))
  await assert.rejects(broken,/nothing was saved/)
  assert.equal(read().title,'external')
  const stale=publish(scene('obsolete'))
  fs.writeFileSync(file,JSON.stringify(scene('another')))
  await assert.rejects(stale,/changed during validation/)
  assert.equal(read().title,'another')
  assert.deepEqual(P.versions(proj,name),[])
  const pair=await Promise.allSettled([publish(scene('A')),publish(scene('B'))])
  assert.equal(pair.filter(x=>x.status==='fulfilled').length,1)
  assert.match(pair.find(x=>x.status==='rejected').reason.message,/changed during validation/)
  const winner=read()
  await assert.rejects(publish({extends:name}),/circle/)
  assert.deepEqual(read(),winner)
  await P.write(proj,'child',{extends:name,title:'derived'})
  assert.deepEqual(P.load(proj,'child').objects,winner.objects)
  await assert.rejects(publish({extends:'child'}),/circle/)
  const folder=path.join(dir,'versions',name)
  assert.equal(P.versions(proj,name).length,1)
  const archive=path.join(folder,'1000.json')
  fs.writeFileSync(archive,JSON.stringify(scene('preserved')))
  fs.writeFileSync(path.join(folder,'.archive.tmp'),'ignore')
  await publish(scene('latest'))
  assert.deepEqual(P.versions(proj,name).map(x=>x.version),[1,1000,1001])
  assert.equal(JSON.parse(fs.readFileSync(archive)).title,'preserved')
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(folder,'1001.json'))),winner)
  // Two very fast jobs can share a timestamp. The second must not erase the first.
  const now=Date.now,instant=now()
  const launch=()=>{
    try{Date.now=()=>instant;return P.start(proj,name,{as:'text',width:24})}
    finally{Date.now=now}
  }
  const first=launch()
  await wait(first.id)
  const second=launch()
  await wait(second.id)
  assert.notEqual(first.id,second.id)
  assert.equal(P.job(first.id).pid,first.pid)
  assert.equal(P.job(second.id).pid,second.pid)
  assert.equal(P.allJobs().length,2)
  console.log('OK · transaction, stale writes, cycles, revision gaps, two jobs at one timestamp')
}finally{
  await P.closeAll()
  fs.rmSync(home,{recursive:true,force:true})
}
