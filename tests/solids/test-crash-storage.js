import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const root = fs.mkdtempSync(path.join(os.tmpdir(),'solids-crash-'))
const home = process.env.VISIONS_HOME = path.join(root,'projects')
const project = path.join(home,'demo')
const storage = new URL('../../engine/solids/storage.js',import.meta.url)
const scene = {schema:'roccia.solids/1',objects:[{id:'sample',shape:'box'}]}
const receipt = {
  name:'sample',revision:1,op:'photo',renderSettings:{seconds:0},
  sceneSha256:'a'.repeat(64),result:{op:'photo',file:'images/sample-v000001.png',revision:1}
}

// Kill only the child, precisely after publishing the name in this fixture.
function crash(method,value) {
  const script = `
    import fs from 'node:fs'
    import {openStore} from ${JSON.stringify(storage.href)}
    const link = fs.linkSync
    fs.linkSync = (src,dest) => {
      link(src,dest)
      if (dest.endsWith('.json')) process.kill(process.pid,'SIGKILL')
    }
    await openStore('demo','sample').${method}(${JSON.stringify(value)})
  `
  const child = spawnSync(process.execPath,['--input-type=module','-e',script],{
    cwd:root,encoding:'utf8',timeout:15000
  })
  assert.ifError(child.error)
  assert.equal(child.signal,'SIGKILL',child.stderr)
}

try {
  fs.mkdirSync(project,{recursive:true})
  const {openStore} = await import(storage.href)
  crash('save',scene)
  crash('receipt',receipt)
  const store = openStore('demo','sample')
  const dir = path.join(project,'Solidi','sample')
  const file = path.join(dir,'v000001.json')
  const scratch = path.join(dir,fs.readdirSync(dir).find(x=>x.startsWith('.solid-')))
  const twin = path.join(scratch,'output.json')
  assert.deepEqual(store.catalog(),['sample'])
  assert.deepEqual(await store.load(),scene)
  assert.deepEqual(await store.load(1),scene)
  assert.deepEqual(await store.exportRecord(),{schema:'roccia.solids.export/1',...receipt})
  assert.equal(fs.statSync(file).nlink,2)
  assert.equal(fs.statSync(twin).ino,fs.statSync(file).ino)
  const reject = async () => {
    assert.deepEqual(store.catalog(),[])
    await assert.rejects(store.load())
  }

  const outside = path.join(root,'outside.json')
  fs.linkSync(file,outside)
  await reject() // three names
  fs.unlinkSync(twin)
  await reject() // two names, one outside
  fs.symlinkSync(outside,twin)
  await reject()
  fs.unlinkSync(twin)
  fs.renameSync(outside,twin)
  const other = path.join(root,'other')
  fs.renameSync(scratch,other)
  fs.symlinkSync(other,scratch,'dir')
  await reject()
  fs.unlinkSync(scratch)
  fs.renameSync(other,scratch)
  assert.deepEqual(await store.load(),scene)

  // Exchange the second name while reading, keeping the link count at two.
  const read = fs.readSync
  function duringRead(action) {
    fs.readSync = (...args) => {
      const n = read(...args)
      fs.readSync = read
      action()
      return n
    }
  }
  try {
    duringRead(()=>fs.renameSync(twin,outside))
    await assert.rejects(store.load(),/changed while reading/)
    fs.renameSync(outside,twin)
    duringRead(()=>fs.unlinkSync(twin))
    assert.deepEqual(await store.load(),scene) // live publisher finished cleanup
  } finally { fs.readSync = read }

  const newer = {...scene,seed:47}
  crash('save',newer)
  assert.deepEqual(await store.load(),newer)
  assert.deepEqual((await store.list()).map(r=>r.revision),[2,1])
  const readdir = fs.readdirSync
  let cleaned = false
  try {
    fs.readdirSync = (folder,...args) => {
      if (path.basename(folder).startsWith('.solid-')) {
        fs.unlinkSync(path.join(folder,'output.json'))
        fs.rmdirSync(folder)
        cleaned = true
      }
      return readdir(folder,...args)
    }
    assert.deepEqual(await store.load(),newer)
    assert(cleaned)
  } finally { fs.readdirSync = readdir }
  assert.equal((await store.save(scene)).revision,3)
  assert.equal((await store.receipt(receipt)).revision,2)
  console.log('solids crash storage: interrupted revisions, receipts and link isolation OK')
} finally {
  fs.rmSync(root,{recursive:true,force:true})
}
