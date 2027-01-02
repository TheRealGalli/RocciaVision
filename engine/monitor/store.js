// Project-local, append-only snapshots. Payload schema belongs to the caller.
// No mutable HEAD file: the successful link of rN.json is the commit.
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'

const limit=512*1024
const validName=name=>typeof name==='string'&&/^[a-z0-9][a-z0-9_-]{0,60}$/.test(name)
const info=file=>fs.lstatSync(file,{throwIfNoEntry:false})
function check(ok,message){
 if(!ok)throw Error('monitor: '+message)
}
function conflict(currentRevision){
 throw Object.assign(Error('monitor: revision conflict, reload revision '+currentRevision),
  {code:'CONFLICT',status:409,currentRevision})
}

function directory(parent,child,create){
 const dir=path.join(parent,child)
 if(create){
  try{fs.mkdirSync(dir,{mode:0o700})}
  catch(e){if(e.code!=='EEXIST')throw e}
 }
 const st=info(dir)
 if(!st&&!create)return null
 check(st?.isDirectory(),'expected a directory without symlinks')
 return dir
}
function home(root,create){
 check(typeof root==='string'&&root.length&&info(path.resolve(root))?.isDirectory(),'expected an existing project directory without symlinks')
 return directory(fs.realpathSync(root),'.monitor',create)
}
function folder(root,name,create=false){
 check(validName(name),'invalid draft name')
 const dir=home(root,create)
 return dir&&directory(dir,'d-'+name,create)
}

function latest(dir){
 let last=0
 for(const file of fs.readdirSync(dir,{withFileTypes:true})){
  const match=/^r([1-9][0-9]*)\.json$/.exec(file.name)
  if(!match)continue
  const n=Number(match[1])
  check(Number.isSafeInteger(n)&&file.isFile(),'invalid revision file')
  last=Math.max(last,n)
 }
 return last
}

export function listDrafts(root){
 const dir=home(root,false),result=[]
 if(!dir)return result
 for(const item of fs.readdirSync(dir,{withFileTypes:true})){
  const name=item.name.slice(2)
  if(!item.isDirectory()||!item.name.startsWith('d-')||!validName(name))continue
  const sub=directory(dir,item.name,false)
  const revision=sub&&latest(sub)
  if(revision)result.push({name,revision})
 }
 return result.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)
}

export function readDraft(root,name,revision){
 if(revision!==undefined)check(Number.isSafeInteger(revision)&&revision>0,'invalid revision')
 const dir=folder(root,name)
 if(!dir)return null
 revision??=latest(dir)
 if(!revision)return null
 const file=path.join(dir,'r'+revision+'.json')
 const st=info(file)
 if(!st)return null
 check(st.isFile(),'invalid revision file')
 const {O_RDONLY,O_NOFOLLOW,O_NONBLOCK}=fs.constants
 const fd=fs.openSync(file,O_RDONLY|O_NOFOLLOW|O_NONBLOCK)
 try{
  const actual=fs.fstatSync(fd)
  check(actual.isFile()&&actual.dev===st.dev&&actual.ino===st.ino,'revision changed during read')
  check(actual.size<=limit,'draft exceeds 512 KiB')
  const bytes=fs.readFileSync(fd)
  check(bytes.length===actual.size,'revision changed during read')
  return {revision,draft:JSON.parse(bytes.toString('utf8'))}
 }finally{fs.closeSync(fd)}
}

export function saveDraft(root,name,baseRevision,draft){
 check(Number.isSafeInteger(baseRevision)&&baseRevision>=0&&baseRevision<Number.MAX_SAFE_INTEGER,'invalid base revision')
 const json=JSON.stringify(draft)
 check(json!==undefined&&Buffer.byteLength(json)<=limit,'expected JSON up to 512 KiB')
 const dir=folder(root,name,baseRevision===0)
 const current=dir?latest(dir):0
 if(current!==baseRevision)conflict(current)

 const revision=baseRevision+1
 const file=path.join(dir,'r'+revision+'.json')
 const tmp=path.join(dir,'.'+randomUUID()+'.tmp')
 const fd=fs.openSync(tmp,'wx',0o600)
 try{
  try{fs.writeFileSync(fd,json);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
  // Concurrent editors of the same base contend for exactly the same path.
  try{fs.linkSync(tmp,file)}
  catch(e){
   if(e.code!=='EEXIST')throw e
   conflict(latest(dir))
  }
 }finally{fs.unlinkSync(tmp)}
 return {revision,draft:JSON.parse(json)}
}
