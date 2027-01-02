import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {openCache} from '../../engine/solids/checkpoints.js'

const root=fs.mkdtempSync(fileURLToPath(new URL('./.test-links-',import.meta.url)))
const dir=path.join(root,'.solids-checkpoints-v1')
const alias=path.join(root,'second-name')
const frame=n=>new Uint8ClampedArray(16).fill(n)
const open=(key='one',maxBytes=1024)=>openCache(root,{key},{width:2,height:2,frames:64,maxBytes})
const original=fs.opendirSync
try {
  const producer=open()
  for(let i=0;i<32;i++)assert(await producer.put(i,frame(i)))
  const locate=n=>path.join(dir,fs.readdirSync(dir).find(f=>f.startsWith(producer.key+'.'+n+'.')))
  const first=locate(0)
  fs.linkSync(first,alias)
  const reader=open()
  let scans=0
  fs.opendirSync=function(file,...args) {
    if(file===dir)scans++
    return original.call(this,file,...args)
  }
  const start=performance.now()
  for(let i=0;i<32;i++) {
    assert.equal(await reader.get(0),null)
    assert.deepEqual(await reader.get(1+i%31),frame(1+i%31))
  }
  console.log('32 blocked and 32 valid reads, scans:',scans,'elapsed ms:',Math.round(performance.now()-start))
  assert.equal(scans,1)
  assert.equal(await reader.put(0,frame(7)),false)
  assert(await reader.put(32,frame(32)))
  assert.deepEqual(await reader.get(32),frame(32))
  // Publication ends outside the checkpoint directory. No change to its
  // mtime is needed for the reader to see this frame become single-linked.
  fs.unlinkSync(alias)
  assert.deepEqual(await reader.get(0),frame(0))
  assert.equal(scans,1)
  // A new hard link to an already indexed frame must also be noticed.
  fs.linkSync(first,alias)
  assert.equal(await reader.get(0),null)
  assert(await reader.clear())
  assert.deepEqual(fs.readFileSync(first),Buffer.from(frame(0)))
  assert.deepEqual(fs.readFileSync(alias),Buffer.from(frame(0)))
  assert.equal(await reader.get(1),null)
  const tight=open('two',16)
  assert.equal(await tight.put(0,frame(9)),false)
  fs.unlinkSync(alias)
  assert(await tight.put(0,frame(9)))
  assert.deepEqual(await tight.get(0),frame(9))
  assert(!fs.existsSync(first))

  // Observe a real publication after linkSync but before the temporary
  // token is unlinked. Never expose the frame until that step completes.
  const link=fs.linkSync
  const observer=open()
  let inFlight
  try {
    fs.linkSync=function(src,dst) {
      link(src,dst)
      if(path.dirname(dst)===dir)inFlight=observer.get(4)
    }
    assert(await producer.put(4,frame(4)))
  } finally { fs.linkSync=link }
  assert.equal(await inFlight,null)
  const before=scans
  assert.deepEqual(await observer.get(4),frame(4))
  assert.equal(scans,before)

  // Readers must still check the digest if a linked payload was changed.
  assert(await producer.put(2,frame(2)))
  const changed=locate(2)
  fs.linkSync(changed,alias)
  const other=open()
  assert.equal(await other.get(2),null)
  fs.writeFileSync(alias,frame(3))
  fs.unlinkSync(alias)
  assert.equal(await other.get(2),null)
  assert.equal(await other.get(2),null)
} finally {
  fs.opendirSync=original
  fs.rmSync(root,{recursive:true,force:true})
}
