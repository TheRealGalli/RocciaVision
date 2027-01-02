import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {loadImage} from '@napi-rs/canvas'
import {checkpoint} from '../../engine/studio-preview.js'
const base=fs.mkdtempSync(path.join(os.tmpdir(),'studio-preview-'))
const dir=path.join(base,'studio')
const receipt=()=>JSON.parse(fs.readFileSync(path.join(dir,'vision-live.json')))
const img=path.join(dir,'vision-live.jpg')
const cfg={frames:6,fps:24,final:'out/test.mp4'}
try{
 const rgba=Buffer.alloc(960*480*4,255)
 const first=checkpoint(base,'test',cfg)
 first.show(1,rgba,960,480)
 assert.equal(receipt().phase,'render')
 assert.equal(receipt().frame,1)
 const picture=await loadImage(img)
 assert.deepEqual([picture.width,picture.height],[768,384])
 const second=checkpoint(base,'new',cfg)
 assert.equal(receipt().size,fs.statSync(img).size)
 second.show(1,rgba,960,480)
 first.show(6,rgba,960,480)
 first.finish(true)
 assert.equal(receipt().work,'new')
 assert.equal(receipt().frame,1)
 second.show(6,rgba,960,480)
 second.finish(true)
 assert.equal(receipt().phase,'ready')
 assert.equal(receipt().final,cfg.final)
 const stopped=checkpoint(base,'cancelled',cfg)
 stopped.finish(false)
 assert.equal(receipt().phase,'stopped')
 assert.equal(receipt().final,undefined)
 fs.unlinkSync(img)
 fs.writeFileSync(path.join(dir,'vision-live.json'),'unmanaged')
 assert.equal(checkpoint(base,'skip',cfg),undefined)
 assert.equal(fs.readFileSync(path.join(dir,'vision-live.json'),'utf8'),'unmanaged')
 fs.renameSync(dir,dir+'-saved')
 if(process.platform!=='win32'){
  fs.symlinkSync(dir+'-saved',dir,'dir')
  assert.equal(checkpoint(base,'skip',cfg),undefined)
 }
}finally{fs.rmSync(base,{recursive:true,force:true})}
