// Short, local CLI/MCP commit lock. A populated directory appears at once.
// Never steal on timeout or unlink a shared name after a PID check.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {createHash,randomUUID} from 'node:crypto'

const stat=file=>fs.lstatSync(file,{bigint:true,throwIfNoEntry:false})
const same=(a,b)=>a?.isDirectory()&&b?.dev===a.dev&&b.ino===a.ino
const busy=()=>Object.assign(Error('Save already in progress or lock unrecognized. Reload before retrying.'),{code:'EEXIST'})
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/

// Bind a local owner token to the directory that was published. A different
// machine, moved copy or legacy PID-only file must be checked by the owner.
function tag(dir){
  return createHash('sha256').update(['rv-save-1',os.hostname(),process.getuid?.(),dir.dev,dir.ino].join('/'))
    .digest('hex').slice(0,32)
}

function retire(lock,dir,owner,token){
  const child=path.join(lock,owner)
  if(!same(dir,stat(lock))||!same(token,stat(child)))return false
  // Only the winner of this exact token removal may retire the empty root.
  // A racing successor always arrives nonempty with a new UUID.
  try{
    fs.rmdirSync(child)
    if(same(dir,stat(lock)))fs.rmdirSync(lock)
    return true
  }catch(e){
    if(['ENOENT','ENOTEMPTY','EEXIST','ENOTDIR'].includes(e.code))return false
    throw e
  }
}

function reclaim(lock,dir){
  if(!dir.isDirectory())throw busy()
  const entries=fs.readdirSync(lock)
  if(entries.length!==1)throw busy()
  const [owner]=entries
  const [version,host,id,nonce,...extra]=owner.split('.')
  if(version!=='rv1'||host!==tag(dir)||extra.length||!uuid.test(nonce)||
     !/^[1-9]\d{0,9}$/.test(id)||Number(id)>2147483647)throw busy()
  const token=stat(path.join(lock,owner))
  if(!token?.isDirectory())throw busy()
  try{process.kill(Number(id),0)}
  catch(e){
    if(e.code==='ESRCH'&&retire(lock,dir,owner,token))return
  }
  throw busy()
}

export function acquireSaveLock(file){
  const lock=path.resolve(file),parent=path.dirname(lock),root=stat(parent)
  if(!root?.isDirectory())throw busy()
  const current=stat(lock)
  if(current){
    try{reclaim(lock,current)}
    catch(e){
      if(['ENOENT','ENOTDIR'].includes(e.code))throw busy()
      throw e
    }
  }
  const tmp=fs.mkdtempSync(path.join(parent,'.rv-save-'))
  const dir=stat(tmp),owner='rv1.'+tag(dir)+'.'+process.pid+'.'+randomUUID()
  const child=path.join(tmp,owner)
  let token
  try{
    fs.mkdirSync(child,{mode:0o700})
    token=stat(child)
    if(!same(root,stat(parent))||!same(dir,stat(tmp))||!token?.isDirectory()||stat(lock))throw busy()
    // rename cannot replace a non-empty directory, including another new owner.
    fs.renameSync(tmp,lock)
  }catch(e){
    if(token)retire(tmp,dir,owner,token)
    else if(same(dir,stat(tmp)))fs.rmdirSync(tmp)
    if(['EEXIST','ENOTEMPTY','ENOTDIR'].includes(e.code))throw busy()
    throw e
  }
  let released=false
  return ()=>{
    if(released)return
    released=true
    if(same(root,stat(parent)))retire(lock,dir,owner,token)
  }
}
