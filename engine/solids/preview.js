// Each project has one Studio stream. checkpoint owns the run ID, atomic writes,
// JPEG budget and throttling. Never start a second stream at publication time.
import fs from 'node:fs'
import path from 'node:path'
import {checkpoint} from '../studio-preview.js'

const inactive=Object.freeze({
 async frame(){}, async finish(){}, async stop(){}
})

// Match Studio's indexed output directory. Neither a scratch file nor an
// uncommitted export can be advertised as a working film.
function published(dir,relative){
 if(typeof relative!=='string'||relative.length>255||
   !/^out\/[^.\/\\:\x00-\x1f\x7f][^\/\\:\x00-\x1f\x7f]*\.mp4$/i.test(relative)||
   !relative.startsWith('out/')||/\.part\.mp4$/i.test(relative))return false
 try{
  if(!fs.lstatSync(dir).isDirectory()||!fs.lstatSync(path.join(dir,'out')).isDirectory())return false
  const file=fs.lstatSync(path.join(dir,relative))
  return file.isFile()&&file.size>0
 }catch{return false}
}

export function createPreview(dir,{name,frames,fps,kind}){
 // Studio detects native RVP changes directly. A new automatic receipt here
 // would mask the model behind a still or interrupt a film in the same project.
 if(kind==='model'||process.env.ROCCIA_AUTO_PREVIEW==='0')return inactive
 if(kind!=='film')throw new TypeError('Expected film or model')
 if(typeof dir!=='string'||!path.isAbsolute(dir))throw new TypeError('Expected absolute project directory')
 if(typeof name!=='string'||!name.trim()||name.length>128||/[\/\\\x00-\x1f\x7f]/.test(name))
  throw new TypeError('Invalid preview name')
 if(!Number.isSafeInteger(frames)||frames<1||frames>10000000||
    !Number.isFinite(fps)||fps<=0||fps>240)throw new RangeError('Invalid preview timeline')

 const stream=checkpoint(dir,name,{frames,fps,retainPrevious:false,rendering:true,boundedRGBA:true})
 if(!stream)return inactive
 let closed=false,last=-1,w,h

 // No await while borrowing RGBA. Encoders may immediately reuse this storage.
 async function frame(index,{width,height,data}={}){
  if(closed)return
  if(!Number.isInteger(index)||index<0||index>=frames)throw new RangeError('Invalid frame index')
  if(index<=last)return
  if(![width,height].every(x=>Number.isInteger(x)&&x>=1&&x<=4096)||
     (last>=0&&(width!==w||height!==h)))throw new RangeError('Invalid preview dimensions')
  if(!(data instanceof Uint8ClampedArray||data instanceof Uint8Array)||data.byteLength!==width*height*4)
   throw new TypeError('Expected one RGBA8 frame')
  last=index;w=width;h=height
  stream.show(index+1,data,width,height)
 }
 async function finish(relativePath){
  if(closed)return
  closed=true
  stream.finish(published(dir,relativePath),relativePath)
 }
 async function stop(){
  if(closed)return
  closed=true
  stream.finish(false)
 }
 return {frame,finish,stop}
}
