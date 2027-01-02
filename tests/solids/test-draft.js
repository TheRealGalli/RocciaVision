import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import {checkpoint} from '../../engine/studio-preview.js'
const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'rv-draft-')))
process.env.VISIONS_HOME=home
process.env.ROCCIA_AUTO_PREVIEW='1'
try{
  const P=await import('../../engine/project.js')
  const project='draft'
  const dir=P.create(project)
  const receipt=()=>fs.readFileSync(path.join(dir,'studio/vision-live.json'),'utf8')
  const pixels=Buffer.alloc(64*64*4,247)
  fs.writeFileSync(path.join(dir,'take.json'),'{}')
  const first=checkpoint(dir,'take')
  assert(first.run)
  assert(!checkpoint(dir,'another',{resumeRun:first.run}))
  const pending=checkpoint(dir,'take',{resumeRun:first.run})
  assert(pending)
  const latest=checkpoint(dir,'take',{frames:22,fps:24,rendering:true})
  latest.show(3,pixels,64,64)
  const before=receipt()
  assert.equal(JSON.parse(before).phase,'render')
  pending.show(2,pixels,64,64)
  pending.finish(false)
  assert.equal(receipt(),before)
  assert(!checkpoint(dir,'take',{resumeRun:first.run}))
  await P.renderSavedDraft(project,'take',first.run,'stale',0)
  assert.equal(receipt(),before)
  const actual=checkpoint(dir,'take')
  await P.renderSavedDraft(project,'take',actual.run,'wrong-scene',0)
  assert.equal(JSON.parse(receipt()).phase,'stopped')
  fs.rmSync(path.join(dir,'studio'),{recursive:true})
  assert(!checkpoint(dir,'take',{resumeRun:first.run}))
  assert(!fs.existsSync(path.join(dir,'studio')))
  console.log('OK · obsolete preview, wrong revision, deleted folder')
}finally{fs.rmSync(home,{recursive:true,force:true})}
