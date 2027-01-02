import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {acquireSaveLock} from '../../engine/solids/save-lock.js'

const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'rv-lock-')))
const lock=path.join(root,'.scene.save-lock')
const src=new URL('../../engine/solids/save-lock.js',import.meta.url).href
const take=()=>acquireSaveLock(lock)
const busy=()=>assert.throws(take,{code:'EEXIST'})
const left=()=>fs.readdirSync(root)
const crash=()=>{
  const child=spawnSync(process.execPath,['--input-type=module','-e',`
    import {acquireSaveLock} from ${JSON.stringify(src)}
    acquireSaveLock(${JSON.stringify(lock)})
    process.kill(process.pid,'SIGKILL')
  `],{cwd:root,timeout:5000,encoding:'utf8'})
  assert.ifError(child.error)
  assert.equal(child.signal,'SIGKILL',child.stderr)
  assert.equal(fs.readdirSync(lock).length,1)
}
try{
  const a=take()
  busy()
  a()
  const b=take()
  a()
  busy()
  b()
  assert.deepEqual(left(),[])
  crash()
  const recovered=take()
  busy()
  recovered()
  assert.deepEqual(left(),[])

  // Legacy files, unfamiliar directories, symlinks, extra files and
  // replaced owner paths cannot be treated as stale engine locks.
  fs.writeFileSync(lock,'2147483647')
  busy()
  assert.equal(fs.readFileSync(lock,'utf8'),'2147483647')
  fs.unlinkSync(lock)
  fs.mkdirSync(lock)
  busy()
  const unknown=path.join(lock,'something-else')
  fs.writeFileSync(unknown,'keep')
  busy()
  assert.equal(fs.readFileSync(unknown,'utf8'),'keep')
  fs.unlinkSync(unknown)
  fs.rmdirSync(lock)
  const outside=path.join(root,'unrelated')
  fs.mkdirSync(outside)
  fs.symlinkSync(outside,lock,'dir')
  busy()
  assert(fs.lstatSync(lock).isSymbolicLink())
  fs.unlinkSync(lock)
  const release=take()
  const token=path.join(lock,fs.readdirSync(lock)[0])
  fs.rmdirSync(token)
  fs.symlinkSync(outside,token,'dir')
  release()
  busy()
  assert(fs.lstatSync(token).isSymbolicLink())
  assert.deepEqual(fs.readdirSync(outside),[])
  fs.unlinkSync(token)
  fs.rmdirSync(lock)
  fs.rmdirSync(outside)

  // A second process can win publication after this process's last check.
  // Inject that ordering deterministically with a separate acquisition.
  const rename=fs.renameSync
  let winner
  try{
    fs.renameSync=(from,to)=>{
      fs.renameSync=rename
      winner=take()
      return rename(from,to)
    }
    busy()
  }finally{fs.renameSync=rename}
  assert.equal(typeof winner,'function')
  busy()
  winner()
  assert.deepEqual(left(),[])

  // Two contenders saw a dead PID. The first is paused just before
  // removing the old token. The second recovers and commits a new token.
  crash()
  const rmdir=fs.rmdirSync
  let successor
  try{
    fs.rmdirSync=target=>{
      fs.rmdirSync=rmdir
      successor=take()
      return rmdir(target)
    }
    busy()
  }finally{fs.rmdirSync=rmdir}
  assert.equal(typeof successor,'function')
  busy()
  successor()
  assert.deepEqual(left(),[])
  console.log('OK · local save lock, SIGKILL recovery, live and foreign paths, two recovery races')
}finally{
  fs.rmSync(root,{recursive:true,force:true})
}
