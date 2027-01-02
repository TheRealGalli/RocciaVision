// A project inventory is an observation, never a request to render. Walk only
// the store's fixed depth. Never open media or follow a path supplied by JSON.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {HOME} from '../project.js'
import {normalizeScene} from './schema.js'
import {validatePhoto} from './photo.js'

const id=/^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$/
const version=/^v(?!000000)\d{6}\.json$/
const limits={entries:16384,scenes:128,documents:512,bytes:32*1024*1024}
const stat=p=>fs.lstatSync(p,{throwIfNoEntry:false,bigint:true})
const same=(a,b)=>a&&b&&a.dev===b.dev&&a.ino===b.ino
const unchanged=(a,b)=>same(a,b)&&a.ctimeNs===b.ctimeNs&&a.size===b.size
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const check=ok=>{if(!ok)throw Error('Solids: invalid inventory entry')}
const media={model:['assets','rvp'],photo:['images','png'],film:['out','mp4']}

function directory(file,parent){
  const before=stat(file)
  check(before?.isDirectory())
  const verify=()=>{parent?.verify();check(same(before,stat(file)))}
  verify()
  return {file,verify}
}

// Shared budget includes unrelated directory entries, even hidden ones.
function scanner(){
  const remaining={...limits}
  const stop=Symbol('inventory limit')
  function spend(key,n=1){
    if((remaining[key]-=n)<0)throw stop
  }
  function names(dir,accept,first=false){
    dir.verify()
    const stream=fs.opendirSync(dir.file)
    const result=[]
    try{
      for(let entry;(entry=stream.readSync());){
        spend('entries')
        if(!accept(entry.name))continue
        result.push(entry.name)
        if(first)break
      }
    }finally{stream.closeSync()}
    dir.verify()
    return result.sort()
  }
  function read(dir,name){
    spend('documents')
    dir.verify()
    const file=path.join(dir.file,name)
    const before=stat(file)
    check(before?.isFile()&&before.nlink===1n&&before.size>0n&&before.size<=8388608n)
    spend('bytes',Number(before.size))
    const {O_RDONLY,O_NOFOLLOW,O_NONBLOCK}=fs.constants
    const fd=fs.openSync(file,O_RDONLY|O_NOFOLLOW|O_NONBLOCK)
    try{
      dir.verify()
      check(unchanged(before,fs.fstatSync(fd,{bigint:true})))
      const data=Buffer.alloc(Number(before.size))
      for(let pos=0;pos<data.length;){
        const n=fs.readSync(fd,data,pos,data.length-pos,pos)
        check(n>0)
        pos+=n
      }
      dir.verify()
      check(unchanged(before,fs.fstatSync(fd,{bigint:true}))&&unchanged(before,stat(file)))
      return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data))
    }finally{fs.closeSync(fd)}
  }
  return {stop,spend,names,read}
}

function receipt(data,name){
  check(data?.schema==='roccia.solids.export/1'&&data.name===name)
  const {revision,op,result,sceneSha256}=data
  check(typeof op==='string'&&Object.hasOwn(media,op)&&result?.op===op&&result.revision===revision)
  check(Number.isInteger(revision)&&revision>=1&&revision<=999999)
  check(typeof sceneSha256==='string'&&/^[a-f0-9]{64}$/.test(sceneSha256))
  const [area,extension]=media[op]
  const file=result.file
  check(typeof file==='string'&&new RegExp('^'+area+'/'+name+'-v(?!000000)\\d{6}\\.'+extension+'$').test(file))
  return {revision,op,file,sceneSha256}
}

// Whitelist individual rendering fields. A receipt must not override its
// operation, project, revision or supply arbitrary input for a new job.
function replay(project,name,data,source){
  const {revision,op,renderSettings:s,result}=data
  const args={op,project,name,revision}
  check(record(s))
  const keys=op==='model'?['points','seconds']:['grade','temporal','shutter',...(op==='photo'?['seconds']:[])]
  check(Object.keys(s).length===keys.length&&keys.every(k=>Object.hasOwn(s,k)))
  if(op!=='film'){
    check(Number.isFinite(s.seconds)&&s.seconds>=0&&s.seconds<=source.duration)
    args.seconds=s.seconds
  }else check(source.size.every(n=>n%2===0))
  if(op==='model'){
    check(Number.isInteger(s.points)&&s.points>=Math.max(100,source.objects)&&s.points<=1000000)
    args.points=s.points
  }else{
    check(Number.isInteger(s.temporal)&&s.temporal>=1&&s.temporal<=8)
    check(Number.isFinite(s.shutter)&&s.shutter>=0&&s.shutter<=1)
    args.grade=validatePhoto(s.grade)
    args.temporal=s.temporal
    args.shutter=s.shutter
    if(result.backend!==undefined){
      check(['cpu','gpu'].includes(result.backend))
      args.backend=result.backend
    }
  }
  return args
}

export async function inventory(project){
  if(typeof project!=='string'||!id.test(project))throw Error('Solids: invalid project')
  const scan=scanner()
  const scenes=[],alerts=[]
  let complete=true
  function problem(error,code,details={}){
    if(error===scan.stop)throw error
    complete=false
    alerts.push({code,...details})
  }
  function inspect(root,solidDir,name,folders){
    scan.spend('scenes')
    const sceneDir=directory(path.join(solidDir.file,name),solidDir)
    const files=scan.names(sceneDir,n=>version.test(n)||n==='exports')
    if(!files.length)return
    const revisions=[],exports=[]
    scenes.push({name,revisions,exports})
    const byRevision=new Map()
    for(const f of files.reverse()){
      if(f==='exports')continue
      const revision=Number(f.slice(1,7))
      const row={revision,file:'Solidi/'+name+'/'+f,sceneSha256:null}
      try{
        const raw=scan.read(sceneDir,f)
        check(raw?.schema==='roccia.solids/1')
        const scene=normalizeScene(raw)
        row.sceneSha256=createHash('sha256').update(JSON.stringify(scene)).digest('hex')
        row.objects=scene.objects.length
        row.size=scene.size
        row.duration=scene.duration
        row.fps=scene.fps
      }catch(e){problem(e,'invalid_revision',{name,revision})}
      revisions.push(row)
      byRevision.set(revision,row)
    }
    if(!files.includes('exports'))return
    const receipts=directory(path.join(sceneDir.file,'exports'),sceneDir)
    for(const f of scan.names(receipts,n=>version.test(n)).reverse()){
      const exportNumber=Number(f.slice(1,7))
      const info={name,exportNumber}
      let data,row
      try{
        data=scan.read(receipts,f)
        row={exportNumber,receiptFile:'Solidi/'+name+'/exports/'+f,...receipt(data,name),available:false,replay:null}
      }catch(e){problem(e,'invalid_receipt',info);continue}
      const {revision,file,sceneSha256}=row
      const source=byRevision.get(revision)
      if(!source)alerts.push({code:'missing_revision',...info,revision})
      else if(source.sceneSha256!==sceneSha256)alerts.push({code:'revision_mismatch',...info,revision})
      else{
        try{row.replay=replay(project,name,data,source)}
        catch{alerts.push({code:'invalid_settings',...info,revision})}
      }
      const [area,base]=file.split('/')
      try{
        if(folders.get(area)===true){
          const dir=directory(path.join(root.file,area),root)
          folders.set(area,{dir,files:new Set(scan.names(dir,n=>!n.startsWith('.')))})
        }
        const folder=folders.get(area)
        if(!folder?.files.has(base))alerts.push({code:'missing_output',...info,file})
        else{
          folder.dir.verify()
          const s=stat(path.join(folder.dir.file,base))
          check(s?.isFile()&&s.nlink===1n&&s.size>0n)
          folder.dir.verify()
          row.available=true
        }
      }catch(e){problem(e,'unsafe_output',{...info,file})}
      exports.push(row)
    }
  }
  try{
    const home=directory(HOME)
    if(!scan.names(home,n=>n===project,true).length)throw Error('Solids: check project name and case')
    const root=directory(path.join(HOME,project),home)
    const folders=new Map(scan.names(root,n=>['Solidi','out','images','assets'].includes(n)).map(n=>[n,true]))
    if(folders.has('Solidi')){
      const solidDir=directory(path.join(root.file,'Solidi'),root)
      for(const name of scan.names(solidDir,n=>id.test(n))){
        try{inspect(root,solidDir,name,folders)}
        catch(e){problem(e,'invalid_scene_directory',{name})}
      }
      solidDir.verify()
    }
    root.verify()
  }catch(e){
    if(e!==scan.stop)throw e
    complete=false
    alerts.push({code:'scan_limit',limits:{...limits}})
  }
  const total=key=>scenes.reduce((n,s)=>n+s[key].length,0)
  const counts={scenes:scenes.length,revisions:total('revisions'),exports:total('exports'),alerts:alerts.length}
  return {schema:'roccia.solids.inventory/1',project,complete,counts,scenes,alerts}
}
