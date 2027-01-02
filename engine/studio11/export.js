// Feed a single borrowed RGBA frame at a time through the native Vision
// encoder. Publication and version allocation share the append-only store.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {createCanvas,ImageData} from '@napi-rs/canvas'
import {withHeavyJob} from '../heavy.js'
import {openStore} from '../solids/storage.js'
import {openEncoder} from '../solids/encode.js'
import {createPreview} from '../solids/preview.js'

const stat=file=>fs.lstatSync(file,{bigint:true,throwIfNoEntry:false})
const same=(a,b)=>a&&b&&a.dev===b.dev&&a.ino===b.ino
function check(value,msg){
  if(!value)throw Error('Studio export: '+msg)
}
function pin(dir){
  const before=stat(dir)
  check(before?.isDirectory(),'unsafe directory')
  return ()=>check(same(before,stat(dir)),'directory changed')
}

// Project storage names are limited to 61 characters. Distinguish Studio
// deliveries from surface exports, even when both use the same scene name.
function stem(name){
  if(name.length<=52)return 'studio11-'+name
  const tag=createHash('sha256').update(name).digest('hex').slice(0,16)
  return 'studio11-'+name.slice(0,35)+'-'+tag
}
async function pixels(frame,i,bytes,signal){
  signal?.throwIfAborted()
  const pending=frame(i)
  let data
  if(signal && typeof pending?.then==='function'){
    let cancel
    const interrupted=new Promise((_,reject)=>{
      cancel=()=>reject(signal.reason)
      if(signal.aborted)cancel()
      else signal.addEventListener('abort',cancel,{once:true})
    })
    try{data=await Promise.race([pending,interrupted])}
    finally{signal.removeEventListener('abort',cancel)}
  }else data=await pending
  signal?.throwIfAborted()
  check((data instanceof Uint8Array || data instanceof Uint8ClampedArray) && data.byteLength===bytes,
    'expected a complete RGBA8 buffer for frame '+i)
  return data
}
async function png(data,width,height){
  const canvas=createCanvas(width,height)
  const rgba=new Uint8ClampedArray(data.buffer,data.byteOffset,data.byteLength)
  canvas.getContext('2d').putImageData(new ImageData(rgba,width,height),0,0)
  return canvas.encode('png')
}

export async function output({project,name,width,height,fps,frames,frame,signal}){
  check(typeof project==='string' && !Object.hasOwn(Object.prototype,project) &&
    typeof name==='string' && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(name) &&
    !Object.hasOwn(Object.prototype,name) && name!=='prototype' && project!=='prototype','invalid project or scene name')
  check(Number.isInteger(frames) && frames>=1 && frames<=18000,'expected 1..18000 frames')
  const film=frames>1,kind=film?'film':'photo'
  if(!film && fps===undefined)fps=1
  check(Number.isFinite(fps) && fps>=1 && fps<=60,'expected 1..60 fps')
  check([width,height].every(x=>Number.isInteger(x)&&x>=1&&x<=4096),'invalid dimensions')
  if(film)check([width,height].every(x=>x>=16&&x%2===0),'film needs even dimensions of at least 16')
  check(typeof frame==='function','expected a frame callback')
  check(signal===undefined || signal instanceof AbortSignal,'invalid AbortSignal')
  signal?.throwIfAborted()

  const store=openStore(project,stem(name))
  const home=pin(path.dirname(store.dir)),root=pin(store.dir)
  return withHeavyJob('studio11 '+project,async()=>{
    signal?.throwIfAborted()
    home();root()
    const slot=await store.reserve(kind)
    const tmp=path.dirname(slot.file)
    const target=pin(path.dirname(tmp)),scratch=pin(tmp)
    const verify=()=>{home();root();target();scratch()}
    const ready=()=>{signal?.throwIfAborted();verify()}
    let preview,encoder,own,bytes,container
    try{
      ready()
      if(film){
        preview=createPreview(store.dir,{name,frames,fps,kind})
        encoder=await openEncoder(slot.file,{width,height,fps,signal})
        own=stat(slot.file)
        for(let i=0;i<frames;i++){
          const data=await pixels(frame,i,width*height*4,signal)
          ready()
          await preview.frame(i,{data,width,height})
          await encoder.write(data)
        }
        const report=await encoder.finish()
        bytes=report.bytes
        container=report.container
      }else{
        const data=await pixels(frame,0,width*height*4,signal)
        const image=await png(data,width,height)
        ready()
        fs.writeFileSync(slot.file,image,{flag:'wx',mode:0o600})
        own=stat(slot.file)
        bytes=image.length
      }
      ready()
      const current=stat(slot.file)
      check(same(own,current) && current.isFile() && current.nlink===1n &&
        Number(current.size)===bytes,'output changed before publication')
      const file=await slot.publish()
      if(preview)await preview.finish(file)
      return {path:file,kind,width,height,frames,fps,bytes,seconds:film?container.seconds:0}
    }catch(error){
      await encoder?.abort()
      // Never delete a replacement, follow a swapped directory, or write a
      // stopped receipt into another project while unwinding a failed run.
      home();root()
      await preview?.stop()
      verify()
      const current=stat(slot.file)
      if(!current || same(own,current))await slot.abort()
      throw error
    }
  },{signal})
}
