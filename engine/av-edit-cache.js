// Cache scope is the encoded, silent frame interval. Work JSON and asset bytes
// are included separately. GUI, delivery, audio muxing and review have no role.
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID,createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {check,digest,fingerprint} from './av-edit-media.js'

export const defaultCacheBytes=512*1024*1024
export const maxCacheBytes=64*1024*1024*1024
const here=path.dirname(fileURLToPath(import.meta.url))

// A long-lived CLI/MCP process keeps its static ES modules in memory. Tie
// those hashes to the loaded instance, never to a later on-disk replacement.
// Named adapters, shaders and fonts may be loaded later and are read afresh.
const staticModules=new Map()
function readModule(base,name){
 const data=fs.readFileSync(path.join(base,name))
 const hash=createHash('sha256').update(data).digest('hex')
 const refs=[]
 if(name.endsWith('.js')){
  for(const [,kind,ref] of data.toString('utf8').matchAll(/\b(from\s*|import\s*\(?\s*)['"](\.{1,2}\/[^'"]+\.js)['"]/g)){
   const dependency=path.posix.normalize(path.posix.join(path.posix.dirname(name),ref))
   check(!dependency.startsWith('../'),'dipendenza esterna al renderer')
   refs.push({name:dependency,lazy:kind.includes('(')})
  }
 }
 return {hash,refs}
}
function snapshot(name){
 if(staticModules.has(name))return
 const module=readModule(here,name)
 staticModules.set(name,module)
 for(const ref of module.refs)if(!ref.lazy)snapshot(ref.name)
}
snapshot('video.js')
snapshot('film.js')

export function rendererSignature(kind,base=here){
 const files=new Map()
 function add(name){
  if(files.has(name))return
  const {hash,refs}=(base===here&&staticModules.get(name))||readModule(base,name)
  files.set(name,hash)
  for(const ref of refs)add(ref.name)
 }
 const list=dir=>fs.existsSync(path.join(base,dir))?fs.readdirSync(path.join(base,dir)):[]
 add(kind==='film'?'film.js':'video.js')
 if(kind==='video'){
  for(const f of list('sources'))if(f.endsWith('.js')&&f!=='web.js')add('sources/'+f)
  for(const f of list('core'))if(f.endsWith('.wgsl'))add('core/'+f)
 }
 for(const f of list('fonts'))if(/\.(ttf|otf|woff2?)$/.test(f))add('fonts/'+f)
 for(const mod of ['webgpu','@napi-rs/canvas']){
  const file=path.resolve(base,'..','node_modules',mod,'package.json')
  if(fs.existsSync(file))files.set(mod,JSON.parse(fs.readFileSync(file)).version)
 }
 return digest([...files].sort())
}

const regular=(f)=>{const s=fs.lstatSync(f,{throwIfNoEntry:false});return s?.isFile()&&s.nlink===1?s:null}
const same=(a,b)=>a&&b&&a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.ctimeMs===b.ctimeMs
const format=/^([0-9a-f]{64})-(\d{1,5})-(\d{1,5})-([0-9a-f]{64})-([0-9a-f]{64})\.mp4$/
const marker='.roccia-av-frames-v2'
const token=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/

function ensure(parent,name){
 const dir=path.join(parent,name)
 let created=false
 try{fs.mkdirSync(dir,{mode:0o700});created=true}catch(e){if(e.code!=='EEXIST')throw e}
 const st=fs.lstatSync(dir)
 check(st.isDirectory(),'cartella cache non sicura '+name)
 return {dir,created,st}
}

// Content, bounds, key and inode must still be ours at eviction time. A marker
// in a new namespace leaves legacy 0.6 blocks completely untouched. No recursive
// deletion, no glob-based cleanup, no following links, no user-editable paths.
export function editCache(out,limit,warnings){
 const report={limitBytes:limit,enabled:limit>0,bytesBefore:0,bytes:0,blocks:0,
  writtenBytes:0,evictedBytes:0,evictedBlocks:0,skippedBlocks:0,protectedFiles:0,protectedBytes:0}
 const entries=[]
 const disabled={report,find:()=>[],add(){},async commit(){}}
 if(!limit)return disabled
 const old=ensure(out,'.av-cache'),space=ensure(old.dir,'frames-v2')
 const {dir}=space,ownerFile=path.join(dir,marker)
 if(space.created)fs.writeFileSync(ownerFile,randomUUID(),{flag:'wx',mode:0o600})
 const ownerStat=regular(ownerFile)
 const owner=ownerStat?.size===36?fs.readFileSync(ownerFile,'utf8'):''
 if(!token.test(owner)){
  warnings.push('Cache senza marcatore valido. Esportazione senza riuso o pulizia.')
  report.enabled=false
  return disabled
 }
 function trusted(){
  for(const {dir,st} of [old,space]){
   const now=fs.lstatSync(dir,{throwIfNoEntry:false})
   if(!now?.isDirectory()||now.dev!==st.dev||now.ino!==st.ino)return false
  }
  return same(ownerStat,regular(ownerFile))
 }
 const signature=(key,a,b,sha,st)=>digest([owner,key,a,b,sha,st.dev,st.ino,st.size])
 function protect(st){report.protectedFiles++;report.protectedBytes+=st?.isFile()?st.size:0}
 function scan(){
  const found=[]
  for(const name of fs.readdirSync(dir).sort()){
   if(name===marker)continue
   const file=path.join(dir,name),m=format.exec(name),st=regular(file)
   if(!st||!m||+m[2]>=+m[3]||+m[3]>54000||signature(m[1],+m[2],+m[3],m[4],st)!==m[5]){
    protect(fs.lstatSync(file,{throwIfNoEntry:false}));continue
   }
   found.push({key:m[1],a:+m[2],b:+m[3],sha:m[4],st,file})
  }
  return found
 }
 entries.push(...scan())
 const sum=rows=>rows.reduce((n,x)=>n+x.st.size,0)
 report.bytesBefore=report.bytes=sum(entries)
 report.blocks=entries.length
 let order=0
 const valid=e=>trusted()&&same(e.st,regular(e.file))
 return {
  report,
  find(key,a,b){return entries.filter(e=>!e.bad&&e.key===key&&e.a<b&&e.b>a)},
  async use(e){
   if(!e.pending&&(!valid(e)||await fingerprint(e.file)!==e.sha||!valid(e))){
    e.bad=true
    return false
   }
   e.order=++order
   return true
  },
  async add(key,a,b,file){
   const st=regular(file)
   check(st,'blocco temporaneo non valido')
   if(st.size>limit){report.skippedBlocks++;return}
   entries.push({pending:true,key,a,b,file,st,sha:await fingerprint(file),order:++order})
  },
  async commit(inputs=new Set()){
   // Delay changes to the persistent store until mux, review and all reads
   // succeed. The heavy-job lock serializes CLI/MCP exports across processes.
   check(trusted(),'cartella cache cambiata durante il render')
   const stored=entries.filter(e=>!e.pending)
   const keep=new Set()
   let free=limit
   const recent=entries.filter(e=>!e.bad).sort((a,b)=>(b.order??0)-(a.order??0)||b.st.mtimeMs-a.st.mtimeMs||a.file.localeCompare(b.file))
   for(const e of recent)if(e.st.size<=free){free-=e.st.size;keep.add(e)}
   for(const e of stored){
    if(e.bad||!valid(e)||inputs.has(e.file)){
     protect(e.st)
    }else if(!keep.has(e)){
     if(await fingerprint(e.file)!==e.sha||!valid(e)){protect(e.st);continue}
     fs.unlinkSync(e.file)
     report.evictedBlocks++
     report.evictedBytes+=e.st.size
     report.bytes-=e.st.size;report.blocks--
    }else if(e.order){
     const time=new Date()
     fs.utimesSync(e.file,time,time)
    }
   }
   for(const e of entries.filter(e=>e.pending).sort((a,b)=>b.order-a.order)){
    if(!keep.has(e)||report.bytes+e.st.size>limit){report.skippedBlocks++;continue}
    check(trusted()&&same(e.st,regular(e.file)),'blocco temporaneo cambiato')
    const {key,a,b,sha,st}=e
    const name=[key,a,b,sha,signature(key,a,b,sha,st)].join('-')+'.mp4'
    try{fs.linkSync(e.file,path.join(dir,name))}
    catch(error){if(error.code!=='EEXIST')throw error;report.skippedBlocks++;continue}
    fs.unlinkSync(e.file)
    report.bytes+=st.size;report.blocks++;report.writtenBytes+=st.size
   }
   if(report.protectedFiles)warnings.push('Cache con file estranei o modificati. Conservati '+report.protectedFiles+' elementi.')
   if(report.bytes>limit)warnings.push('Limite della cache superato da blocchi modificati o protetti.')
  }
 }
}
