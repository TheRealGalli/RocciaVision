import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import {openCache} from '../../engine/solids/checkpoints.js'

const root=fs.mkdtempSync(fileURLToPath(new URL('./.test-busy-',import.meta.url)))
const dir=path.join(root,'.solids-checkpoints-v1')
const frame=n=>new Uint8Array(16).fill(n)
const open=opts=>openCache(root,{}, {width:2,height:2,frames:40,maxBytes:128,...opts})
try {
  const cache=open()
  assert(await cache.put(0,frame(1)))
  assert(await cache.put(1,frame(2)))
  const active=path.join(dir,'.staging','active')
  const owner=fs.readFileSync(path.join(dir,'.owner'),'utf8')
  fs.mkdirSync(active)
  const token=path.join(active,owner+'.'+process.pid+'.'+randomUUID())
  fs.writeFileSync(token,'untouched')
  const waiting=open({waitMs:80})
  const start=performance.now()
  for(let i=2;i<34;i++)assert.equal(await waiting.put(i,frame(5)),false)
  assert.equal(await waiting.clear(),false)
  const elapsed=performance.now()-start
  assert(elapsed<1200,'32 waits should share one budget')
  assert.deepEqual(await waiting.get(1),new Uint8ClampedArray(frame(2)))
  const stop=new AbortController()
  const pending=open({signal:stop.signal}).put(3,frame(4))
  stop.abort()
  assert.equal(await pending,false)
  assert.equal(fs.readFileSync(token,'utf8'),'untouched')
  fs.unlinkSync(token)
  fs.rmdirSync(active)
  assert(await cache.put(2,frame(3)))
  const locate=()=>path.join(dir,fs.readdirSync(dir).find(n=>n.includes(cache.key+'.0.')))
  const first=locate()
  const link=path.join(root,'alias')
  fs.linkSync(first,link)
  assert.equal(await open().put(0,frame(4)),false)
  fs.unlinkSync(link)

  // Recreate two previously published, valid, conflicting records for index 0.
  fs.renameSync(first,link)
  assert(await open().put(0,frame(4)))
  const second=locate()
  fs.renameSync(link,first)
  const fresh=open()
  assert.equal(await fresh.get(0),null)
  assert.equal(await fresh.put(0,frame(6)),false)
  assert.deepEqual(await fresh.get(1),new Uint8ClampedArray(frame(2)))
  assert(await fresh.put(3,frame(7)))
  assert(await fresh.clear())
  assert.equal(await fresh.get(1),null)
  assert(fs.existsSync(first) && fs.existsSync(second))
  console.log('32 contended writes + cleanup, shared 80 ms budget, elapsed',Math.round(elapsed),'ms. Duplicate isolated.')
} finally {
  fs.rmSync(root,{recursive:true,force:true})
}
