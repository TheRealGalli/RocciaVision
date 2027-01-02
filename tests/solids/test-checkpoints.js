import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {openCache} from '../../engine/solids/checkpoints.js'

// Every fixture is inside this disposable test directory, including the
// pretend external target. Never open or change a real project.
const scratch = fs.mkdtempSync(fileURLToPath(new URL('./.test-cache-',import.meta.url)))
const dir = name => { const p=path.join(scratch,name); fs.mkdirSync(p); return p }
const root = dir('draft')
const size = {width:16,height:16,frames:4,maxBytes:3072}
const input = {scene:{objects:[{id:'one',rotation:[0,1,2]}]},backend:'cpu'}
const frame = value => new Uint8ClampedArray(1024).fill(value)
const store = path.join(root,'.solids-checkpoints-v1')
try {
  const cache = openCache(root,input,size)
  const another = openCache(root,{backend:'cpu',scene:input.scene},size)
  assert.equal(another.key,cache.key)
  for(const other of [{width:17},{height:15},{frames:3}])
    assert.notEqual(openCache(root,input,{...size,...other}).key,cache.key)
  assert.notEqual(openCache(root,{...input,backend:'gpu'},size).key,cache.key)
  assert.notEqual(openCache(root,{...input,seed:1},size).key,cache.key)
  const accessor={get backend(){assert.fail('getter called')}}
  for(const invalid of [accessor,{d:NaN},{d:undefined},{f(){ }},{data:[,2]},new Date()])
    assert.throws(()=>openCache(root,invalid,size),TypeError)
  assert.throws(()=>openCache('.',input,size))
  for(const invalid of [{width:0},{frames:18001},{height:4097},{maxBytes:-1}])
    assert.throws(()=>openCache(root,input,{...size,...invalid}),RangeError)
  for(const index of [4,-1,1.3,'../bad',NaN]) {
    await assert.rejects(cache.put(index,frame(1)),RangeError)
    await assert.rejects(cache.get(index),RangeError)
  }
  await assert.rejects(cache.put(0,new Float32Array(256)),TypeError)
  await assert.rejects(cache.put(0,new Uint8Array(100)),TypeError)
  assert.equal(await cache.get(0),null)
  assert.equal(await openCache(root,input,{...size,maxBytes:0}).put(0,frame(0)),false)
  assert.equal(await openCache(root,input,{...size,maxBytes:1023}).put(0,frame(0)),false)
  assert.deepEqual(fs.readdirSync(root),[])

  const src=frame(5)
  const saved=cache.put(0,src)
  src.fill(11)
  assert.equal(await saved,true)
  const loaded=await another.get(0)
  assert.deepEqual(loaded,frame(5))
  loaded.fill(22)
  assert.deepEqual(await cache.get(0),frame(5))
  assert.deepEqual(await Promise.all([another.put(1,frame(6)),cache.put(2,frame(7))]),[true,true])
  assert.equal(await cache.put(3,frame(8)),false)
  assert.deepEqual(await cache.get(2),frame(7))
  const files=()=>fs.readdirSync(store).filter(name=>name.endsWith('.rgba')).map(name=>path.join(store,name))
  const locate=n=>files().find(name=>name.includes(cache.key+'.'+n+'.'))
  assert.equal(files().length,3)
  // Corruption, replacement, truncation and a second hard link cannot be used.
  fs.writeFileSync(locate(0),frame(8))
  assert.equal(await cache.get(0),null)
  assert.equal(await cache.put(0,frame(9)),true)
  assert.deepEqual(await another.get(0),frame(9))
  fs.truncateSync(locate(1),15)
  assert.equal(await another.get(1),null)
  assert.equal(await another.put(1,frame(10)),true)
  const race=await Promise.all([cache.put(2,frame(3)),another.put(2,frame(4))])
  assert.deepEqual(race,[true,true])
  assert.equal(files().length,3)
  assert([3,4].includes((await cache.get(2))[0]))
  const second=openCache(root,{...input,backend:'gpu'},size)
  assert.equal(await second.get(2),null)
  assert.equal(await second.put(0,frame(13)),true)
  assert.equal(files().length,3)
  const foreign=path.join(store,'keep.rgba')
  fs.writeFileSync(foreign,'keep')
  const target=files().find(name=>name.includes(cache.key))
  const ext=path.join(scratch,'hardlink')
  fs.linkSync(target,ext)
  assert.equal(await cache.get(Number(path.basename(target).split('.')[1])),null)
  assert.equal(await cache.clear(),true)
  assert.equal(fs.readFileSync(foreign,'utf8'),'keep')
  assert(fs.existsSync(target))
  assert.deepEqual(await second.get(0),frame(13))
  await second.clear()
  assert.equal(await second.get(0),null)

  // A dead writer leaves an uncommitted frame, never a readable result.
  const owner=fs.readFileSync(path.join(store,'.owner'),'utf8')
  const writer=path.join(store,'.staging','active')
  fs.mkdirSync(writer)
  fs.writeFileSync(path.join(writer,owner+'.2147483647.'+randomUUID()),Buffer.from('partial'))
  assert.equal(await second.put(0,frame(19)),true)
  assert.deepEqual(await second.get(0),frame(19))
  assert(!fs.existsSync(writer))

  const file=files().find(name=>name.includes(second.key))
  const other=path.join(scratch,'do-not-delete')
  fs.writeFileSync(other,frame(19))
  fs.unlinkSync(file)
  fs.symlinkSync(other,file)
  assert.equal(await second.get(0),null)
  await second.clear()
  assert(fs.lstatSync(file).isSymbolicLink())
  assert.equal(fs.readFileSync(other).length,1024)

  // A swapped cache path must not make writes or cleanup escape the project.
  const real=path.join(root,'.old')
  fs.renameSync(store,real)
  const external=dir('outside')
  fs.symlinkSync(external,store,'dir')
  assert.equal(await cache.put(1,frame(9)),false)
  assert.equal(await cache.clear(),false)
  assert.equal(await openCache(root,input,size).put(1,frame(9)),false)
  assert.deepEqual(fs.readdirSync(external),[])
  const alias=path.join(scratch,'alias')
  fs.symlinkSync(root,alias,'dir')
  assert.throws(()=>openCache(alias,input,size))
  // A pre-existing unmarked namespace is not adopted by the engine.
  const unowned=dir('unowned')
  const space=path.join(unowned,'.solids-checkpoints-v1')
  fs.mkdirSync(space)
  const safe=openCache(unowned,input,size)
  assert.equal(await safe.put(1,frame(1)),false)
  assert.equal(await safe.clear(),false)
  assert.deepEqual(fs.readdirSync(space),[])

  const lowered=dir('lowered')
  // Reopen with a fresh directory listing. Keep the earliest frame numbers,
  // even when a listing returns frame 10 before frame 2 or writes are unordered.
  const large={...size,frames:18,maxBytes:16*1024}
  const big=openCache(lowered,input,large)
  for(let i=15;i>=0;i--)assert.equal(await big.put(i,frame(i)),true)
  const small=openCache(lowered,input,{...large,maxBytes:6*1024})
  assert.equal(await small.put(16,frame(16)),false)
  const kept=fs.readdirSync(path.join(lowered,'.solids-checkpoints-v1')).filter(f=>f.endsWith('.rgba'))
  assert.deepEqual(kept.map(f=>Number(f.split('.')[1])).sort((a,b)=>a-b),[0,1,2,3,4,5])
  for(let i=0;i<6;i++)assert.deepEqual(await small.get(i),frame(i))
  await small.clear()
  console.log('solids checkpoints OK')
} finally {
  fs.rmSync(scratch,{recursive:true,force:true})
}
