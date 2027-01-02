// Temporary projects only. No server, personal files or rendering.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {listDrafts,readDraft,saveDraft} from '../../engine/monitor/store.js'

const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'monitor-store-'))
const root=path.join(tmp,'Project A')
const second=path.join(tmp,'Project B')
const home=path.join(root,'.monitor')
const name='edit-03_a'
const dir=path.join(home,'d-'+name)
const limit=512*1024
const stale=n=>err=>err.code==='CONFLICT'&&err.status===409&&err.currentRevision===n
try{
 assert.throws(()=>saveDraft(root,name,0,{}),/project/)
 fs.mkdirSync(root)
 fs.mkdirSync(second)
 assert.equal(readDraft(root,name),null)
 assert.deepEqual(listDrafts(root),[])
 assert.throws(()=>saveDraft(root,name,1,{}),stale(0))
 for(const key of [null,false,1,[],['foo'],'','..','../file','a/b','a\\b','a\n','FOO','-a','a.b','a'.repeat(62)]){
  assert.throws(()=>readDraft(root,key),/name/)
  assert.throws(()=>saveDraft(root,key,0,{}),/name/)
 }
 for(const v of [null,NaN,'1',-1,2.1,Number.MAX_SAFE_INTEGER+1]){
  assert.throws(()=>readDraft(root,name,v),/revision/)
  assert.throws(()=>saveDraft(root,name,v,{}),/revision/)
 }
 assert.throws(()=>readDraft(root,name,0),/revision/)
 assert.throws(()=>saveDraft(root,name,0,'à'.repeat(limit/2)),/512/)
 assert.deepEqual(fs.readdirSync(root),[])

 const original={cuts:['one','two'],label:'Scène'}
 const a=saveDraft(root,name,0,original)
 assert.deepEqual(a,{revision:1,draft:original})
 original.cuts.reverse()
 assert.deepEqual(a.draft.cuts,['one','two'])
 assert.deepEqual(readDraft(root,name),a)
 assert.equal(readDraft(second,name),null)
 assert.equal(readDraft(root,name,2),null)
 assert.throws(()=>saveDraft(root,name,0,{}),stale(1))
 assert.throws(()=>saveDraft(root,name,4,{}),stale(1))
 for(let i=2;i<=11;i++)assert.equal(saveDraft(root,name,i-1,{i}).revision,i)
 fs.writeFileSync(path.join(dir,'.incomplete.tmp'),'{"')
 assert.deepEqual(readDraft(root,name),{revision:11,draft:{i:11}})
 assert.deepEqual(readDraft(root,name,1),a)
 const max='à'.repeat(limit/2-1)
 saveDraft(root,'alpha',0,max)
 assert.equal(readDraft(root,'alpha').draft,max)
 assert.deepEqual(listDrafts(root),[{name:'alpha',revision:1},{name,revision:11}])
 assert.deepEqual(fs.readdirSync(root),['.monitor'])

 // Two Node processes may start from the same revision. Only one publishes.
 const url=new URL('../../engine/monitor/store.js',import.meta.url).href
 const child=`
 import {saveDraft} from ${JSON.stringify(url)}
 const [root,name,id]=process.argv.slice(1)
 try {saveDraft(root,name,11,{id});console.log('saved')}
 catch(e){if(e.code!=='CONFLICT'||e.currentRevision!==12)throw e;console.log('conflict')}
 `
 const results=await Promise.all(['a','b'].map(async id=>{
  const r=await promisify(execFile)(process.execPath,['--input-type=module','-e',child,root,name,id])
  return r.stdout.trim()
 }))
 assert.deepEqual([...results].sort(),['conflict','saved'])
 assert.deepEqual(readDraft(root,name),{revision:12,draft:{id:['a','b'][results.indexOf('saved')]}})
 assert.deepEqual(readDraft(root,name,11),{revision:11,draft:{i:11}})
 assert.deepEqual(fs.readdirSync(dir).filter(f=>f.endsWith('.tmp')),['.incomplete.tmp'])

 // Symlinks must never supply a saved draft, a project, or an output path.
 if(process.platform!=='win32'){
  const alias=path.join(tmp,'alias')
  fs.symlinkSync(root,alias)
  assert.throws(()=>readDraft(alias,name),/symlinks/)
  assert.throws(()=>saveDraft(alias,name,12,{}),/symlinks/)
  fs.symlinkSync(home,path.join(second,'.monitor'))
  assert.throws(()=>listDrafts(second),/symlinks/)
  assert.throws(()=>saveDraft(second,name,12,{}),/symlinks/)
  fs.symlinkSync(dir,path.join(home,'d-alias'))
  assert.throws(()=>saveDraft(root,'alias',0,{}),/symlinks/)
  assert.throws(()=>readDraft(root,'alias'),/symlinks/)
  assert.equal(listDrafts(root).length,2)
  fs.symlinkSync(path.join(dir,'r1.json'),path.join(dir,'r13.json'))
  assert.throws(()=>readDraft(root,name,13),/revision file/)
  assert.throws(()=>readDraft(root,name),/revision file/)
  assert.throws(()=>saveDraft(root,name,12,{}),/revision file/)
  assert.deepEqual(readDraft(root,name,1),a)
 }
 fs.writeFileSync(path.join(home,'d-alpha','r2.json'),' '.repeat(limit+1))
 assert.throws(()=>readDraft(root,'alpha'),/512/)
 console.log('Monitor draft store OK · revisions, project isolation, size, symlinks, concurrent writers')
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
