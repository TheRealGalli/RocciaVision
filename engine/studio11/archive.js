// Append-only project revisions. No absolute paths, object hooks or external
// references cross this boundary. Scene interpretation belongs to the engine.
import fs from 'node:fs'
import path from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {types} from 'node:util'
import {HOME,dir} from '../project.js'

const schema='roccia.studio11.revision/1'
const maxFile=8*1024*1024
const stat=p=>fs.lstatSync(p,{throwIfNoEntry:false,bigint:true})
const same=(a,b)=>a&&b&&a.dev===b.dev&&a.ino===b.ino
const safeKey=k=>!Object.hasOwn(Object.prototype,k)
const sceneName=k=>typeof k==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(k)&&safeKey(k)
const digest=json=>createHash('sha256').update(json).digest('hex')
class ArchiveError extends Error{}
function check(test,reason){
  if(!test)throw new ArchiveError('Studio11 archive: '+reason)
}
function guard(fn){
  try{return fn()}
  catch(e){
    if(e instanceof ArchiveError)throw e
    // Native errors can contain absolute file names and JSON fragments.
    throw new ArchiveError('Studio11 archive: invalid revision or local I/O error')
  }
}

// Bound repeated references as well as depth before serializing. JSON.stringify
// on an unchecked input could execute a toJSON method, hide a hole or turn NaN
// into null. Use descriptors so validation never has to invoke a getter.
function sceneJSON(scene){
  check(scene!==null&&typeof scene==='object'&&!Array.isArray(scene),'expected a scene object')
  let left=maxFile,nodes=1000000
  function charge(n){check((left-=n)>=0,'scene exceeds 8 MiB')}
  function string(s){
    check(s.length<=left,'string exceeds scene budget')
    charge(Buffer.byteLength(JSON.stringify(s)))
  }
  function visit(v,depth){
    check(depth<=48&&--nodes>=0,'scene too deep or large')
    if(typeof v==='string')return string(v)
    if(v===null||typeof v==='boolean'||Number.isFinite(v))return charge(JSON.stringify(v).length)
    check(typeof v==='object'&&!types.isProxy(v),'expected plain JSON data')
    const array=Array.isArray(v),proto=Object.getPrototypeOf(v)
    check(array?proto===Array.prototype:proto===Object.prototype||proto===null,'expected plain JSON data')
    if(array)check(v.length<=nodes,'array too large')
    const keys=Reflect.ownKeys(v)
    const length=array?v.length:keys.length
    check(length<=nodes&&(!array||keys.length===length+1),'invalid JSON collection')
    charge(2+Math.max(0,length-1))
    for(let i=0;i<length;i++){
      const key=keys[i]
      check(array?key===String(i):typeof key==='string'&&safeKey(key),'unsafe JSON key or sparse array')
      const d=Object.getOwnPropertyDescriptor(v,key)
      check(d?.enumerable&&Object.hasOwn(d,'value'),'expected plain JSON fields')
      if(!array){string(key);charge(1)}
      visit(d.value,depth+1)
    }
  }
  visit(scene,0)
  return JSON.stringify(scene)
}

function filename(n){
  check(Number.isSafeInteger(n)&&n>=1&&n<=999999,'expected revision 1..999999')
  return 'v'+String(n).padStart(6,'0')+'.json'
}
function checkProject(project){
  check(typeof project==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$/.test(project)&&safeKey(project),'invalid project')
}
// Different roots and envelope schemas prevent a portable recipe from being
// interpreted as a complete scene (or the reverse).
function collection(directory,schema){
function metadata(name,revision,sha256){
  return {name,revision,sha256,file:directory+'/'+name+'/'+filename(revision)}
}
function envelope(project,name,revision,sha256,json){
  const header=JSON.stringify({schema,project,name,revision,sha256})
  return header.slice(0,-1)+',"scene":'+json+'}\n'
}

function store(project,create=false){
  checkProject(project)
  let entries=32768,bytes=64*1024*1024,records=1024
  function names(folder,accept,first=false){
    folder.verify()
    const stream=fs.opendirSync(folder.file)
    const result=[]
    try{
      for(let entry;(entry=stream.readSync());){
        check(--entries>=0,'directory scan limit')
        if(!accept(entry.name))continue
        result.push(entry.name)
        if(first)break
      }
    }finally{stream.closeSync()}
    folder.verify()
    return result.sort()
  }
  function pin(file,parent){
    parent?.verify()
    const s=stat(file)
    check(s?.isDirectory(),'expected an existing directory without links')
    const verify=()=>{
      parent?.verify()
      check(same(s,stat(file)),'directory changed')
    }
    verify()
    return {file,verify}
  }
  function child(parent,key,make=false){
    parent.verify()
    const file=path.join(parent.file,key)
    if(!stat(file)){
      if(!make)return null
      try{fs.mkdirSync(file,{mode:0o700})}
      catch(e){if(e.code!=='EEXIST')throw e}
    }
    check(names(parent,n=>n===key,true).length,'check spelling and case')
    return pin(file,parent)
  }
  const home=pin(HOME)
  const base=child(home,project)
  check(base&&base.file===dir(project),'project not found')
  const root=child(base,directory,create)
  function revisions(folder){
    return names(folder,n=>!n.startsWith('.')&&/\.json$/i.test(n)).map(n=>{
      check(/^v(?!000000)\d{6}\.json$/.test(n),'invalid revision name')
      return Number(n.slice(1,7))
    }).reverse()
  }
  function read(folder,name,revision){
    const file=path.join(folder.file,filename(revision))
    folder.verify()
    const s=stat(file)
    check(s?.isFile()&&s.nlink===1n&&s.size>0n&&s.size<=BigInt(maxFile),'expected a regular revision without links')
    check(--records>=0&&(bytes-=Number(s.size))>=0,'archive read limit')
    const stable=t=>same(s,t)&&s.ctimeNs===t.ctimeNs&&s.size===t.size
    const {O_RDONLY,O_NONBLOCK,O_NOFOLLOW}=fs.constants
    const fd=fs.openSync(file,O_RDONLY|O_NONBLOCK|O_NOFOLLOW)
    let text
    try{
      folder.verify()
      check(stable(fs.fstatSync(fd,{bigint:true})),'revision changed')
      const data=Buffer.alloc(Number(s.size))
      for(let at=0;at<data.length;){
        const n=fs.readSync(fd,data,at,data.length-at,at)
        check(n>0,'short revision read')
        at+=n
      }
      folder.verify()
      check(stable(fs.fstatSync(fd,{bigint:true}))&&stable(stat(file)),'revision changed')
      text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(data)
    }finally{fs.closeSync(fd)}
    const {scene}=JSON.parse(text)
    const json=sceneJSON(scene),sha256=digest(json)
    check(text===envelope(project,name,revision,sha256,json),'revision identity or digest mismatch')
    return {scene,info:metadata(name,revision,sha256)}
  }
  return {root,child,names,revisions,read,pin}
}

function save(project,name,scene){
  return guard(()=>{
    check(sceneName(name),'invalid scene name')
    checkProject(project)
    const json=sceneJSON(scene),sha256=digest(json)
    check(Buffer.byteLength(envelope(project,name,1,sha256,json))<=maxFile,'revision exceeds 8 MiB')
    const db=store(project,true)
    const folder=db.child(db.root,name,true)
    const last=db.revisions(folder)[0]??0
    if(last)db.read(folder,name,last)
    const revision=last+1
    const output=path.join(folder.file,filename(revision))
    const temp=path.join(folder.file,'.revision-'+randomUUID())
    folder.verify()
    const fd=fs.openSync(temp,'wx',0o600)
    const source=fs.fstatSync(fd,{bigint:true})
    try{
      fs.writeFileSync(fd,envelope(project,name,revision,sha256,json))
      fs.fsyncSync(fd)
      folder.verify()
      const current=stat(temp)
      check(same(source,current)&&current.nlink===1n,'staged revision changed')
      // Atomic, exclusive publication: even a racing writer cannot overwrite.
      try{fs.linkSync(temp,output)}
      catch(e){
        check(e.code!=='EEXIST','concurrent save, reload and retry')
        throw e
      }
      folder.verify()
      check(same(source,stat(output)),'published revision changed')
    }finally{
      fs.closeSync(fd)
      folder.verify()
      if(same(source,stat(temp)))fs.unlinkSync(temp)
    }
    return metadata(name,revision,sha256)
  })
}

function load(project,name,revision){
  return guard(()=>{
    check(sceneName(name),'invalid scene name')
    if(revision!==undefined)filename(revision)
    const db=store(project)
    const folder=db.root&&db.child(db.root,name)
    check(folder,'scene not found')
    const ids=db.revisions(folder)
    const selected=revision===undefined?ids[0]:revision
    check(ids.includes(selected),'revision not found')
    return db.read(folder,name,selected).scene
  })
}

function list(project){
  return guard(()=>{
    const db=store(project)
    if(!db.root)return []
    const result=[]
    for(const name of db.names(db.root,sceneName)){
      const folder=db.pin(path.join(db.root.file,name),db.root)
      for(const revision of db.revisions(folder))result.push(db.read(folder,name,revision).info)
    }
    return result
  })
}

return {save,load,list}
}

export const {save,load,list}=collection('Studio11',schema)
export const recipes=collection('Studio11Recipes','roccia.studio11.recipe/1')
