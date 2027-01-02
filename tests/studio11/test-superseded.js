// An obsolete preview must surrender its queue position even if another
// client is still using the rendering slot.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createHash} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import {fileURLToPath} from 'node:url'
import {checkpoint} from '../../engine/studio-preview.js'
import {withHeavyJob} from '../../engine/heavy.js'
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'studio-stale-'))
process.env.VISIONS_HOME=tmp
process.env.ROCCIA_MUSIC_LOCK=path.join(tmp,'heavy.lock')
delete process.env.ROCCIA_MUSIC_NO_LOCK
const dir=path.join(tmp,'demo')
fs.mkdirSync(dir)
const raw=JSON.stringify({objects:[{shape:'sphere',r:1}]})
const hash=createHash('sha256').update(raw).digest('hex')
fs.writeFileSync(path.join(dir,'old.json'),raw)
process.env.ROCCIA_AUTO_PREVIEW='1'
const {foreground}=await import('../../engine/project.js')
const slot=checkpoint(dir,'old')
const worker=fileURLToPath(new URL('../../engine/draft-worker.js',import.meta.url))
let proc
try{
 await withHeavyJob('test',async()=>{
   proc=spawn(process.execPath,[worker,'demo','old',slot.run,hash,'0'],{stdio:'ignore'})
   const exit=once(proc,'exit')
   await wait(1800)
   assert.equal(proc.exitCode,null)
   await foreground('demo','old',{as:'particles'},async()=>{
     const preparing=JSON.parse(fs.readFileSync(path.join(dir,'studio/vision-live.json'),'utf8'))
     assert.equal(preparing.phase,'preparing')
     assert.equal(preparing.kind,'model')
     assert.notEqual(preparing.run,slot.run)
     return {files:['assets/old.rvp']}
   })
   const receipt=path.join(dir,'studio/vision-live.json')
   const before=fs.readFileSync(receipt,'utf8')
   assert.equal(JSON.parse(before).phase,'ready')
   assert.equal(JSON.parse(before).final,'assets/old.rvp')
   const terminated=await Promise.race([exit,wait(4500,null,{ref:false})])
   assert.deepEqual(terminated,[0,null])
   assert.equal(fs.readFileSync(receipt,'utf8'),before)
 })
}finally{
 if(proc&&proc.exitCode===null)proc.kill()
 fs.rmSync(tmp,{force:true,recursive:true})
}
