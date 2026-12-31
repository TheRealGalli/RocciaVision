import {checkStorage} from './rvp-codec.js'
// Import a complete local model as a reusable particle asset. Receipts contain
// project-relative paths and content digests only. Originals are never replaced.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {inside} from './scenefile.js'
import {objDependencies} from './obj.js'
import {bakeParticles,measureParticlePack,packHeader,repackParticles} from './particle-pack.js'
import {plyPoseCount} from './ply.js'

const ext=/\.(geo\.json|glb|obj|stl|ply|rvp)$/i
const limits={obj:64e6,stl:128e6,ply:128e6,'geo.json':4e6,rvp:96_002_048}
const exists=f=>fs.lstatSync(f,{throwIfNoEntry:false})!==undefined
const relative=(dir,f)=>path.relative(dir,f).split(path.sep).join('/')

function digest(file){
 const h=createHash('sha256'),buf=Buffer.allocUnsafe(256*1024),fd=fs.openSync(file,'r')
 try{
  for(let n;(n=fs.readSync(fd,buf,0,buf.length));)h.update(buf.subarray(0,n))
  return h.digest('hex')
 }finally{fs.closeSync(fd)}
}

function manifest(from){
 const dir=path.dirname(from),kind=from.match(ext)?.[1].toLowerCase()
 if(!kind)throw Error('Use .glb, .obj, .stl, .ply, .geo.json or .rvp')
 const files=[from,...(kind==='obj'?objDependencies(from,dir):[])]
 let bytes=0
 const hashes=files.map((f,i)=>{
   const st=fs.statSync(f,{throwIfNoEntry:false})
   if(!st?.isFile())throw Error('Missing source or dependency: '+relative(dir,f))
   bytes+=st.size
   if(bytes>800e6||(!i&&st.size>(limits[kind]??800e6)))throw Error('Model or dependency set too large')
   return [i?relative(dir,f):kind,digest(f)]
 })
 const poseCount=kind==='ply'?plyPoseCount(from):undefined
 const version=poseCount?'ply-rvp-1':kind==='glb'?'glb-rig-1':null
 const key=createHash('sha256').update(JSON.stringify(version?[version,...hashes]:hashes)).digest('hex')
 return {files,key,kind,poseCount}
}

function packInfo(file,origin){
 const meta=measureParticlePack(origin)
 if(meta.storage==='raw')delete meta.storage
 return {file,...meta}
}
function result(pack,source,reused){
 const {file,count,bytes}=pack
 return {...pack,type:'model',source,reused,mb:+(bytes/1e6).toFixed(2),
   act:{world:'model',set:{scene:file,count:Math.min(count,1_000_000),dust:0,spin:0}}}
}

// Check both sides. A deleted or edited source, an obsolete receipt or a
// replaced pack never causes us to return an unrelated asset.
function findImport(assets,index,key,count,time,storage){
 if(!exists(index))return {}
 let source
 const checked=new Map()
 for(const entry of fs.readdirSync(index,{withFileTypes:true})){
   if(!entry.isFile()||!entry.name.endsWith('.json'))continue
   const receipt=path.join(index,entry.name)
   try{
     if(fs.statSync(receipt).size>8192)continue
     const r=JSON.parse(fs.readFileSync(receipt,'utf8'))
     if(r.version!==1||r.key!==key||!r.source?.startsWith('assets/'))continue
     const input=inside(assets,r.source.slice(7),'model')
     if(!checked.has(input))checked.set(input,manifest(input).key)
     if(checked.get(input)!==key)continue
     source=r.source
     if(r.count!==count||r.time!==time||(r.storage??'raw')!==storage)continue
     const name=entry.name.slice(0,-5)+'.rvp',out=inside(assets,name,'model')
     const stat=fs.statSync(out)
     if(!stat.isFile()||stat.size>limits.rvp||digest(out)!==r.output||packHeader(out).storage!==storage)continue
     return {hit:result(packInfo('assets/'+name,out),source,true)}
   }catch{/* Stale metadata is ignored. The associated files stay untouched. */}
 }
 return {source}
}

export async function importParticles(base,from,{as,count,time=0,storage}={}){
 if(typeof from!=='string'||!path.isAbsolute(from))throw Error('Expected an absolute local model path')
 if(!fs.statSync(base).isDirectory())throw Error('Expected an existing project')
 if(as!==undefined&&(typeof as!=='string'||!as.trim()||/[\\/]/.test(as)))throw Error('as must be a model name without a path')
 if(count!==undefined&&(!Number.isSafeInteger(count)||count<100||count>1_000_000))throw Error('count must be 100..1000000')
 if(!Number.isFinite(time)||time<0)throw Error('time must be a non-negative number of seconds')
 base=path.resolve(base)
 from=path.resolve(from)
 const assets=inside(base,'assets','model'),index=inside(base,'assets/.rvp-imports','model')
 const name=(as||path.basename(from)).replace(ext,'').replace(/[^\w-]+/g,'-').replace(/^[-_]+|[-_]+$/g,'').slice(0,60)||'model'
 const {files,key,kind,poseCount}=manifest(from)
 const inAssets=from.startsWith(assets+path.sep)
 if(inAssets)inside(assets,from,'model')
 const original=kind==='rvp'?packHeader(from):null
 const originalStorage=original?.storage??'raw'
 if(storage===undefined)storage=originalStorage
 checkStorage(storage)
 const passthrough=storage===originalStorage
 if(original&&passthrough&&inAssets&&(count??Infinity)>=original.count){
   const file=relative(base,from)
   return result(packInfo(file,from),file,true)
 }
 count??=original?.count??poseCount??(1<<18)
 const previous=findImport(assets,index,key,count,time,storage)
 // Imports validate even the unselected rows. A full recode or a direct
 // copy performs this check while writing or measuring the result below.
 if(original&&(previous.hit||count<original.count))measureParticlePack(from)
 if(previous.hit)return previous.hit

 let id=name
 for(let i=2;exists(path.join(assets,id+'.rvp'))||exists(path.join(index,id+'.json'))||exists(path.join(assets,id+'.source'));i++)
   id=name+'-'+i
 const file='assets/'+id+'.rvp',out=path.join(base,file),created=[],dirs=[]
 function mkdir(dir){
   if(exists(dir))return
   mkdir(path.dirname(dir))
   fs.mkdirSync(dir)
   dirs.push(dir)
 }
 function copy(src,dest){
   mkdir(path.dirname(dest))
   fs.copyFileSync(src,dest,fs.constants.COPYFILE_EXCL|fs.constants.COPYFILE_FICLONE)
   created.push(dest)
 }
 try{
   mkdir(assets)
   let source=inAssets?relative(base,from):previous.source,pack
   if(original&&passthrough&&count>=original.count){
     pack=packInfo(file,from)
     copy(from,out)
     source=file
   }else{
     if(!source){
       const folder=path.join(assets,id+'.source')
       for(const f of files)copy(f,path.join(folder,path.relative(path.dirname(from),f)))
       source=relative(base,path.join(folder,path.basename(from)))
     }
     pack=original
       ?repackParticles(base,inside(base,source,'model'),Math.min(count,original.count),file,storage).result
       :await bakeParticles(source,{base,file,count,time,storage})
     created.push(out)
   }
   if(manifest(inside(base,source,'model')).key!==key)throw Error('Model changed during import, retry')
   mkdir(index)
   const record=path.join(index,id+'.json')
   const fd=fs.openSync(record,'wx')
   created.push(record)
   try{fs.writeFileSync(fd,JSON.stringify({version:1,key,source,count,time,storage,output:digest(out)}))}
   finally{fs.closeSync(fd)}
   return result(pack,source,false)
 }catch(error){
   for(const f of created.reverse())fs.rmSync(f,{force:true})
   for(const dir of dirs.reverse()){
     try{fs.rmdirSync(dir)}catch(e){if(!['ENOENT','ENOTEMPTY'].includes(e.code))throw e}
   }
   throw error
 }
}
