// Optional, local presentation data. Never move a render or modify a live receipt.
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {acquireSaveLock} from './save-lock.js'

const schema='roccia.archive-titles/1'
const manifest='studio-archive.json'
const limit=128*1024
const stat=f=>fs.lstatSync(f,{bigint:true,throwIfNoEntry:false})
const same=(a,b)=>a&&b&&a.dev===b.dev&&a.ino===b.ino
const untouched=(a,b)=>same(a,b)&&a.ctimeNs===b.ctimeNs&&a.size===b.size
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
function check(ok,msg){
  if(!ok)throw Error('Vision archive: '+msg)
}

function plain(value,max){
  check(typeof value==='string'&&value.length<=2*max&&value.trim()&&[...value.trim()].length<=max&&
    !/[<>\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\p{Cs}]/u.test(value),
    'expected plain text up to '+max+' characters')
  return value.trim()
}
export function archiveLabel(input){
  check(record(input),'provide a title or a description')
  const label={}
  for(const key of Object.keys(input)){
    check(key==='title'||key==='description','unexpected label field')
    label[key]=plain(input[key],key==='title'?120:320)
  }
  check(Object.keys(label).length,'empty label')
  return label
}

function hasEntry(dir,name){
  const listing=fs.opendirSync(dir)
  try{
    for(let entry;(entry=listing.readSync());)if(entry.name===name)return true
    return false
  }finally{listing.closeSync()}
}

function media(root,file){
  check(typeof file==='string'&&file.length<=4096,'invalid media path')
  const parts=file.split('/')
  check(parts.length>=2&&parts.length<=17&&['images','assets','sources','out','film'].includes(parts[0])&&
    /\.(?:mp4|mov|m4v|webm|mkv|avif|gif|png|jpe?g|webp|heic|heif|stl|glb|rvp|obj|ply)$/i.test(file)&&
    !/\.(?:part|tmp|temp|partial|crdownload)\.[^.]+$/i.test(file),'choose an archived image, video or model')
  let dir=root
  const pins=[]
  for(const [i,name] of parts.entries()){
    const last=i===parts.length-1
    check(/^[^.~\\:\x00-\x1f\x7f][^\\:\x00-\x1f\x7f]*$/.test(name),'invalid path component')
    if(!last)check(!/^(?:node_modules|venv|__pycache__|vendor|dist|cache|caches|tmp|temp|frames?|fotogrammi|__MACOSX|\$RECYCLE\.BIN|System Volume Information)$|\.(?:source|tmp|part|cache)$/i.test(name),'temporary folder')
    const child=path.join(dir,name)
    const s=stat(child)
    check(last?s?.isFile()&&s.size>0n:s?.isDirectory(),'missing media or unsafe path')
    // Keep the spelling used by the index, including on case-folding volumes.
    check(hasEntry(dir,name),'use the exact indexed path')
    pins.push([child,s])
    dir=child
  }
  return ()=>pins.every(([p,s])=>s.isFile()?untouched(s,stat(p)):same(s,stat(p)))
}

function readLabels(file,before){
  if(!before)return {schema,files:{}}
  check(before.isFile()&&before.nlink===1n&&before.size>0n&&before.size<=limit,'existing manifest is not a small regular file')
  const {O_RDONLY,O_NOFOLLOW,O_NONBLOCK}=fs.constants
  const fd=fs.openSync(file,O_RDONLY|O_NOFOLLOW|O_NONBLOCK)
  try{
    check(untouched(before,fs.fstatSync(fd,{bigint:true})),'manifest changed before reading')
    const bytes=Buffer.alloc(Number(before.size))
    for(let offset=0;offset<bytes.length;){
      const read=fs.readSync(fd,bytes,offset,bytes.length-offset,offset)
      check(read>0,'short read')
      offset+=read
    }
    const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
    check(data?.schema===schema&&Object.keys(data).every(k=>['schema','title','files'].includes(k)),'unrecognized manifest')
    if(Object.hasOwn(data,'title'))plain(data.title,120)
    if(data.files===undefined)data.files={}
    check(record(data.files)&&Object.keys(data.files).length<=512,'invalid file index')
    for(const entry of Object.values(data.files))archiveLabel(entry)
    return data
  }finally{fs.closeSync(fd)}
}

export function labelMedia(dir,file,input,{newExport=false}={}){
  const label=archiveLabel(input)
  const root=stat(dir)
  check(root?.isDirectory(),'invalid project directory')
  const target=path.join(dir,manifest)
  const tmp=path.join(dir,'.archive-'+randomUUID()+'.tmp')
  const release=acquireSaveLock(path.join(dir,'.studio-archive.lock'))
  let staged
  try{
    const valid=media(dir,file)
    const before=stat(target)
    if(before)check(hasEntry(dir,manifest),'use the exact archive filename')
    const data=readLabels(target,before)
    const old=data.files[file]
    check(!newExport||!old,'a title already exists for this path')
    data.files[file]={...old,...label}
    check(Object.keys(data.files).length<=512,'file limit reached')
    const bytes=Buffer.from(JSON.stringify(data)+'\n')
    check(bytes.length<=limit,'manifest exceeds 128 KiB')
    const fd=fs.openSync(tmp,'wx',0o600)
    try{
      staged=fs.fstatSync(fd,{bigint:true})
      fs.writeFileSync(fd,bytes)
    }finally{fs.closeSync(fd)}
    check(same(root,stat(dir))&&same(staged,stat(tmp))&&valid(),'project or file changed during update')
    if(before){
      check(untouched(before,stat(target)),'manifest changed during update')
      fs.renameSync(tmp,target)
    }else fs.linkSync(tmp,target)
    return {file,label:data.files[file]}
  }finally{
    try{if(staged&&same(root,stat(dir))&&same(staged,stat(tmp)))fs.unlinkSync(tmp)}
    finally{release()}
  }
}
