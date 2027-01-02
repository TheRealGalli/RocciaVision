import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {manifest,update} from '../../engine/solids/update-cli.js'
import {acquireSaveLock} from '../../engine/solids/save-lock.js'

const cli=fileURLToPath(new URL('../../engine/solids/update-cli.js',import.meta.url))
const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'rv-update-')))
const [old,release,installed,delta]=['old','new','Vision installed','delta.json'].map(n=>path.join(home,n))
const hash=s=>createHash('sha256').update(s).digest('hex')
const at=(dir,file)=>path.join(dir,file)
const write=(dir,file,text)=>{
  const out=at(dir,file)
  fs.mkdirSync(path.dirname(out),{recursive:true})
  fs.writeFileSync(out,text)
}
const read=(dir,file)=>fs.readFileSync(at(dir,file),'utf8')
function build(dir,version){
  write(dir,'package.json',JSON.stringify({name:'roccia-visions',private:true,type:'module',version}))
  write(dir,'mcp/server.js','throw Error("must not execute package code")')
  write(dir,'visions.js','never run')
  write(dir,'engine/a.js','sample '+version)
  write(dir,'engine/b.js','test '+version)
}
const run=(...args)=>execFileSync(process.execPath,[cli,...args],{cwd:home,encoding:'utf8',stdio:'pipe'})
try{
  build(old,'0.10.0')
  build(release,'1.0.0')
  write(old,'engine/old.js','superseded')
  write(release,'engine/new/tool.js','new')
  fs.cpSync(old,installed,{recursive:true})
  const protectedFiles=['projects/watch/assets/ring.rvp','projects/watch/extensions/parts.json',
    'extensions/parts.json','archivio/history.md','engine/extensions/mine.js','engine/mine.js',
    '.env','node_modules/local.js','CLAUDE.md','STATO.md']
  for(const name of protectedFiles)write(installed,name,'local data')
  const intact=()=>{for(const f of protectedFiles)assert.equal(read(installed,f),'local data')}
  const bytes=run('manifest',old,release)
  const pin=hash(bytes),doc=JSON.parse(bytes)
  assert.deepEqual(doc,manifest(old,release))
  fs.writeFileSync(delta,bytes)
  const args=[installed,release,delta,pin]
  const apply=()=>update('apply',...args)
  const plan=JSON.parse(run('plan',...args))
  assert.equal(plan.applied,false)
  assert.equal(plan.changes.length,5)
  assert.equal(fs.existsSync(at(installed,'.cache')),false)
  assert.equal(read(installed,'engine/a.js'),'sample 0.10.0')
  const a=at(installed,'engine/a.js')
  const lock=acquireSaveLock(at(installed,'.vision-update.lock'))
  assert.throws(apply,/progress/)
  lock()
  assert.throws(()=>update('apply',installed,release,delta,'0'.repeat(64)),/SHA-256/)
  for(const bad of ['projects/data.json','engine/extensions/own.js','engine/../mcp/server.js',
      'engine/p.js\\..\\id.js','engine/.env','/engine/absolute.js','examples/secret.json',
      'examples/song.timing.json','guides/private.md','engine/con.js','engine/A.js']){
    const altered=JSON.stringify({...doc,files:[...doc.files,{file:bad,before:null,after:'0'.repeat(64)}]})
    fs.writeFileSync(delta,altered)
    assert.throws(()=>update('plan',installed,release,delta,hash(altered)),/excluded|duplicate/)
  }
  fs.writeFileSync(delta,bytes)
  write(release,'engine/credentials.js','personal')
  assert.throws(apply,/excluded/)
  fs.unlinkSync(at(release,'engine/credentials.js'))
  write(release,'engine/a.js','tamper')
  assert.throws(apply,/source digest/)
  write(release,'engine/a.js','sample 1.0.0')
  fs.symlinkSync(a,at(release,'engine/link.js'))
  assert.throws(apply,/link/)
  fs.unlinkSync(at(release,'engine/link.js'))
  write(installed,'engine/a.js','edited')
  assert.throws(apply,/changed file/)
  write(installed,'engine/a.js','sample 0.10.0')
  fs.linkSync(a,at(home,'sibling'))
  assert.throws(apply,/without links/)
  fs.unlinkSync(at(home,'sibling'))
  fs.symlinkSync(at(installed,'projects'),at(installed,'engine/new'),'dir')
  assert.throws(apply,/alias or link/)
  fs.unlinkSync(at(installed,'engine/new'))
  fs.symlinkSync(at(installed,'projects'),at(installed,'.cache'),'dir')
  assert.throws(apply,/alias or link/)
  fs.unlinkSync(at(installed,'.cache'))
  assert(!fs.existsSync(at(installed,'projects/vision-updates')))
  intact()

  // Force a late edit between validation and the second rename. The old
  // content of the first file and the edit of the second must both survive.
  const rename=fs.renameSync,b=at(installed,'engine/b.js')
  try{
    fs.renameSync=(src,dest)=>{
      if(src===b)fs.writeFileSync(src,'concurrent')
      rename(src,dest)
    }
    assert.throws(apply,/concurrent edit.*rolled back/)
  }finally{fs.renameSync=rename}
  assert.equal(read(installed,'engine/a.js'),'sample 0.10.0')
  assert.equal(read(installed,'engine/b.js'),'concurrent')
  write(installed,'engine/b.js','test 0.10.0')
  // An editor may recreate the path after its old inode has moved away.
  const link=fs.linkSync
  try{
    fs.linkSync=(src,dest)=>{
      if(dest===b&&!fs.existsSync(b))fs.writeFileSync(b,'fresh edit',{flag:'wx'})
      link(src,dest)
    }
    assert.throws(apply,/manual recovery needed for engine\/b.js/)
  }finally{fs.linkSync=link}
  assert.equal(read(installed,'engine/b.js'),'fresh edit')
  assert.equal(read(installed,'engine/a.js'),'sample 0.10.0')
  write(installed,'engine/b.js','test 0.10.0')

  const done=JSON.parse(run('apply',...args))
  assert.equal(done.applied,true)
  const undo=[installed,done.backup,pin]
  assert.equal(read(installed,'engine/a.js'),'sample 1.0.0')
  assert.equal(read(installed,'engine/new/tool.js'),'new')
  assert(!fs.existsSync(at(installed,'engine/old.js')))
  assert.equal(JSON.parse(run('plan-rollback',...undo)).applied,false)
  const restore=()=>update('rollback',installed,done.backup,null,pin)
  const backup=at(installed,'.cache/vision-updates/'+done.backup+'/before')
  write(backup,'engine/a.js','changed backup')
  assert.throws(restore,/changed file/)
  write(backup,'engine/a.js','sample 0.10.0')
  write(installed,'engine/new/tool.js','post-update edit')
  assert.throws(restore,/changed file/)
  assert.equal(read(installed,'engine/new/tool.js'),'post-update edit')
  write(installed,'engine/new/tool.js','new')
  assert.equal(JSON.parse(run('rollback',...undo)).applied,true)
  assert.equal(read(installed,'engine/a.js'),'sample 0.10.0')
  assert.equal(read(installed,'engine/b.js'),'test 0.10.0')
  assert.equal(read(installed,'engine/old.js'),'superseded')
  assert(!fs.existsSync(at(installed,'engine/new/tool.js')))
  assert.equal(JSON.parse(read(installed,'package.json')).version,'0.10.0')
  intact()
  console.log('OK · offline delta, 5 changes, 10 private files, concurrent edits, backup verification and rollback')
}finally{fs.rmSync(home,{recursive:true,force:true})}
