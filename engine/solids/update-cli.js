// Offline delta between clean Vision distributions. The installed utility
// reads the extracted package strictly as data. It never imports its code.
import fs from 'node:fs'
import path from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {fileURLToPath} from 'node:url'
import {acquireSaveLock} from './save-lock.js'

const schema='roccia.vision.update/1'
const rootFiles=new Set(['package.json','visions.js','LICENSE','NOTICE','README.md','CHANGELOG.md',
  'AGENTS.md','CLAUDE.md','Apri Roccia Vision.command','Apri Monitor Vision.command'])
const types={
  engine:/\.(?:js|jsx|py|m|metal|wgsl|md|css|html)$/,mcp:/\.js$/,native:/\.m$/,
  live:/\.(?:js|html|css)$/,web:/\.(?:js|jsx)$/,guides:/\.md$/,LICENSES:/\.txt$/,
  examples:/\.(?:js|json|html|md)$/
}
const special=new Set(['engine/requirements-acting.txt','engine/vendor/fullik/LICENSE',
  'engine/vendor/fullik/THREE-LICENSE','examples/models/corona.glb',
  ...['anton','manrope','mono'].map(n=>'engine/fonts/'+n+'.woff2')])
const check=(ok,message)=>{if(!ok)throw Error('Vision update: '+message)}
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const stat=f=>fs.lstatSync(f,{bigint:true,throwIfNoEntry:false})
const same=(a,b)=>a&&b&&a.dev===b.dev&&a.ino===b.ino
const regular=s=>s?.isFile()&&s.nlink===1n
const digest=/^[a-f0-9]{64}$/
const limit=16*1024*1024
const cache='.cache/vision-updates'
const version=/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/

// Positive allowlist, independent of the incoming package.json files list.
function allowed(name,directory=false){
  check(typeof name==='string'&&name.length<=240,'invalid file name')
  if(!directory&&(rootFiles.has(name)||special.has(name)))return
  const parts=name.split('/'),area=parts[0]
  check(Object.hasOwn(types,area)&&parts.length<=12&&parts.every(x=>
    /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(x)&&!x.endsWith('.')&&
    !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(x)&&
    !/^(?:projects|progetti|archivio|archive|extensions|node_modules|ricerca|images|film|assets|out|renders|suoni-miei|arrangements|backup|personal|private|secrets|credentials|local)$/i.test(x))&&
    !/(?:^|[\/._-])(?:private|personal|secrets?|credentials?|local|backup|timing\.json|performance\.json|commands\.json|registro\.json|pianeti\.json)(?:[\/._-]|$)/i.test(name)&&
    (directory||types[area].test(name)),'excluded path '+name)
}
function absolute(value){
  const file=path.resolve(value)
  for(let p=file;p!==path.dirname(p);p=path.dirname(p)){
    if(process.platform==='darwin'&&['/var','/tmp'].includes(p))continue
    check(!stat(p)?.isSymbolicLink(),'symbolic link in path')
  }
  return fs.realpathSync(file)
}
function root(value){
  const dir=absolute(value),id=stat(dir)
  check(id?.isDirectory()&&dir!==path.parse(dir).root,'expected a package directory')
  return {dir,id}
}
function separate(a,b){
  const inside=(x,y)=>y.startsWith(x+path.sep)
  check(!same(a.id,b.id)&&!inside(a.dir,b.dir)&&!inside(b.dir,a.dir),'overlapping roots')
}
// Re-walk each managed path. Ignore unrelated installed files entirely.
function locate(base,name,create=false){
  let dir=base.dir
  check(same(base.id,stat(dir)),'directory changed')
  const parts=name.split('/')
  for(const [i,p] of parts.entries()){
    const file=path.join(dir,p)
    let s=stat(file)
    if(!s&&create&&i<parts.length-1){
      fs.mkdirSync(file,{mode:0o700})
      s=stat(file)
    }
    if(s){
      check(!s.isSymbolicLink()&&fs.readdirSync(dir).includes(p),'alias or link at '+name)
      if(i<parts.length-1)check(s.isDirectory(),'directory expected at '+name)
    }
    dir=file
  }
  return dir
}
function read(file,max=limit){
  const before=stat(file)
  check(regular(before)&&before.size<=max,'expected one bounded file without links at '+path.basename(file))
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
  try{
    const stable=s=>regular(s)&&same(before,s)&&before.size===s.size&&before.ctimeNs===s.ctimeNs
    check(stable(fs.fstatSync(fd,{bigint:true})),'changed before read')
    const bytes=Buffer.alloc(Number(before.size))
    for(let i=0;i<bytes.length;){
      const n=fs.readSync(fd,bytes,i,bytes.length-i,i)
      check(n,'truncated file')
      i+=n
    }
    check(stable(fs.fstatSync(fd,{bigint:true}))&&stable(stat(file)),'changed during read')
    return {bytes,id:before,hash:sha(bytes),mode:Number(before.mode&0o777n)}
  }finally{fs.closeSync(fd)}
}
function metadata(bytes){
  const pkg=JSON.parse(bytes)
  check(pkg.name==='roccia-visions'&&pkg.type==='module'&&pkg.private===true&&
    typeof pkg.version==='string'&&version.test(pkg.version),'wrong package identity')
  return pkg
}
function compatible(a,b){
  for(const key of ['dependencies','optionalDependencies','peerDependencies','engines'])
    check(isDeepStrictEqual(a[key],b[key]),'changed '+key+' needs a separate installation')
}
function scan(base){
  const pkg=metadata(read(locate(base,'package.json'),1048576).bytes)
  const files=new Map(),seen=new Set()
  let total=0
  function visit(folder){
    const dir=folder?locate(base,folder):base.dir
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
      const name=folder?folder+'/'+entry.name:entry.name
      allowed(name,entry.isDirectory())
      check(seen.size<8192&&!seen.has(name.toLowerCase()),'duplicate path or oversized package')
      seen.add(name.toLowerCase())
      if(entry.isDirectory()){visit(name);continue}
      const {hash,id}=read(locate(base,name))
      total+=Number(id.size)
      check(total<=64*1024*1024,'package exceeds 64 MiB')
      files.set(name,hash)
    }
  }
  visit('')
  check(files.has('mcp/server.js')&&files.has('visions.js'),'incomplete package')
  return {pkg,files}
}
export function manifest(previous,incoming){
  const a=root(previous),b=root(incoming)
  separate(a,b)
  const old=scan(a),next=scan(b)
  compatible(old.pkg,next.pkg)
  const paths=[...new Set([...old.files.keys(),...next.files.keys()])].sort()
  check(paths.length<=8192&&new Set(paths.map(f=>f.toLowerCase())).size===paths.length,
    'too many paths or case-only rename')
  return {schema,from:old.pkg.version,to:next.pkg.version,files:paths.map(file=>({
    file,before:old.files.get(file)??null,after:next.files.get(file)??null
  }))}
}
function parseManifest(bytes,pin){
  check(typeof pin==='string'&&digest.test(pin)&&sha(bytes)===pin,'wrong manifest SHA-256')
  const doc=JSON.parse(bytes)
  check(doc?.schema===schema&&version.test(doc.from)&&version.test(doc.to)&&
    Array.isArray(doc.files)&&doc.files.length<=8192,'invalid manifest')
  const seen=new Set()
  for(const {file,before,after} of doc.files){
    allowed(file)
    check(!seen.has(file.toLowerCase())&&[before,after].every(h=>h===null||
      (typeof h==='string'&&digest.test(h)))&&(before||after),'duplicate or invalid entry '+file)
    seen.add(file.toLowerCase())
  }
  for(const name of ['package.json','mcp/server.js','visions.js'])
    check(doc.files.some(e=>e.file===name&&e.before&&e.after),'missing '+name)
  return doc
}
function expected(base,name,hash){
  const file=locate(base,name)
  if(hash===null){check(!stat(file),'unexpected local file '+name);return null}
  const item=read(file)
  check(item.hash===hash,'changed file '+name)
  return item
}
function planInstall(target,source,doc,reverse){
  if(!reverse)separate(target,source)
  const rows=doc.files.map(e=>reverse?{file:e.file,before:e.after,after:e.before}:e)
  const from=reverse?doc.to:doc.from,to=reverse?doc.from:doc.to
  const installed=metadata(read(locate(target,'package.json'),1048576).bytes)
  check(installed.version===from,'wrong installed version')
  if(!reverse){
    const pkg=scan(source)
    compatible(installed,pkg.pkg)
    check(pkg.pkg.version===to&&pkg.files.size===rows.filter(e=>e.after).length,'package does not match manifest')
    for(const e of rows)check((pkg.files.get(e.file)??null)===e.after,'wrong source digest '+e.file)
  }
  for(const e of rows){
    expected(target,e.file,e.before)
    if(reverse&&e.after&&e.before!==e.after)expected(source,e.file,e.after)
  }
  const changes=rows.filter(e=>e.before!==e.after)
  // Publish the version stamp only after the other files are in place.
  changes.sort((a,b)=>Number(a.file==='package.json')-Number(b.file==='package.json'))
  return {rows,changes,reverse,report:{from,to,changes:changes.map(e=>({
    file:e.file,action:e.before===null?'add':e.after===null?'remove':'replace'
  }))}}
}

// A unique private vault holds the previous inodes. The new name is
// exclusive: a fresh editor file at that name must never be replaced.
function transaction(target,source,plan,bytes){
  const id=randomUUID(),relative=cache+'/'+id
  fs.mkdirSync(locate(target,relative,true),{mode:0o700})
  const vault=root(locate(target,relative)),stack=[]
  const ensure=()=>check(same(vault.id,stat(locate(target,relative))),'backup directory changed')
  const inside=(name,create=false)=>{ensure();return locate(vault,name,create)}
  const write=(name,data,mode=0o600)=>{
    const dest=inside(name,true)
    const fd=fs.openSync(dest,'wx',mode)
    try{
      fs.writeFileSync(fd,data)
      fs.fchmodSync(fd,mode)
    }finally{fs.closeSync(fd)}
    return dest
  }
  function restore(row){
    const {file,after,added,moved}=row
    const dest=locate(target,file)
    if(added){
      const live=expected(target,file,after)
      check(same(added,live.id),'concurrent replacement '+file)
      const retired=inside('reverted/'+file,true)
      check(!stat(retired),'reserved rollback path occupied')
      fs.renameSync(dest,retired)
      const captured=read(retired)
      if(!same(added,captured.id)||captured.hash!==after){
        fs.linkSync(retired,dest)
        fs.unlinkSync(retired)
        throw Error('concurrent edit '+file)
      }
    }
    if(moved){
      const old=inside('before/'+file)
      const captured=read(old)
      // Restore only the captured inode. This also preserves a late edit
      // between the last check and the original rename.
      check(same(captured.id,moved)&&captured.hash===row.savedHash,'backup changed '+file)
      fs.linkSync(old,locate(target,file))
      fs.unlinkSync(old)
    }
  }
  try{
    write('manifest.json',bytes)
    fs.mkdirSync(inside('before'),{mode:0o700})
    for(const e of plan.changes){
      if(!e.after)continue
      const {bytes:data,mode}=expected(source,e.file,e.after)
      const tmp=write('next/'+e.file,data,plan.reverse?mode:mode&0o755)
      check(read(tmp).hash===e.after,'staging failed '+e.file)
    }
    for(const e of plan.changes){
      const {file,before,after}=e
      const row={...e}
      stack.push(row)
      const dest=locate(target,file,true)
      if(before){
        const backup=inside('before/'+file,true)
        check(!stat(backup),'reserved backup path occupied')
        const old=expected(target,file,before)
        fs.renameSync(dest,backup)
        row.moved=stat(backup)
        const saved=read(backup)
        row.savedHash=saved.hash
        check(same(old.id,saved.id)&&saved.hash===before,'concurrent edit '+file)
      }
      if(after){
        const tmp=inside('next/'+file)
        const prepared=read(tmp)
        check(prepared.hash===after,'staging changed '+file)
        fs.linkSync(tmp,locate(target,file))
        row.added=prepared.id
        fs.unlinkSync(tmp)
      }
      expected(target,file,after)
    }
    for(const e of plan.rows)expected(target,e.file,e.after)
    for(const e of plan.changes)if(e.before)expected(vault,'before/'+e.file,e.before)
    write(plan.reverse?'rolled-back':'complete',Buffer.from(sha(bytes)))
    return {...plan.report,applied:true,backup:id}
  }catch(error){
    const conflicts=[]
    for(const row of stack.reverse()){
      try{restore(row)}catch{conflicts.push(row.file)}
    }
    throw Error(error.message+'; backup '+id+'; '+(conflicts.length
      ?'manual recovery needed for '+conflicts.join(', '):'changes rolled back'))
  }
}

export function update(command,installation,entry,manifestPath,pin){
  check(['plan','apply','plan-rollback','rollback'].includes(command),'invalid operation')
  const target=root(installation),reverse=command.endsWith('rollback')
  const dry=command.startsWith('plan')
  let source,bytes
  if(reverse){
    check(typeof entry==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(entry),'invalid backup ID')
    const backup=cache+'/'+entry
    bytes=read(locate(target,backup+'/manifest.json'),4*1024*1024).bytes
    check(read(locate(target,backup+'/complete'),64).bytes.toString()===pin,'incomplete backup')
    source=root(locate(target,backup+'/before'))
  }else{
    source=root(entry)
    bytes=read(absolute(manifestPath),4*1024*1024).bytes
  }
  const doc=parseManifest(bytes,pin)
  const release=dry?null:acquireSaveLock(path.join(target.dir,'.vision-update.lock'))
  try{
    const plan=planInstall(target,source,doc,reverse)
    if(dry||!plan.changes.length)return {...plan.report,applied:false}
    return transaction(target,source,plan,bytes)
  }finally{release?.()}
}

if(process.argv[1]&&fs.existsSync(process.argv[1])&&fs.realpathSync(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const [command,...args]=process.argv.slice(2)
    if(command==='manifest'){
      check(args.length===2,'manifest OLD_PACKAGE NEW_PACKAGE')
      const bytes=JSON.stringify(manifest(...args),null,2)+'\n'
      console.error('SHA-256 '+sha(bytes))
      process.stdout.write(bytes)
    }else{
      if(command?.endsWith('rollback')){
        check(args.length===3,'plan-rollback|rollback INSTANCE BACKUP_ID SHA256')
        args.splice(2,0,null)
      }else check(args.length===4,'plan|apply INSTANCE NEW_PACKAGE MANIFEST SHA256')
      console.log(JSON.stringify(update(command,...args),null,2))
    }
  }catch(e){console.error(e.message);process.exitCode=1}
}
