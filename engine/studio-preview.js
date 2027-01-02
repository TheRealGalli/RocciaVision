// Local Studio checkpoints. One bounded still per project, never a second film.
// The renderer lends its RGBA buffer synchronously. Do not retain it.
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {createRequire} from 'node:module'
// A stale draft only checks its receipt. Load the native canvas on first use.
const require=createRequire(import.meta.url)
const createCanvas=(w,h)=>require('@napi-rs/canvas').createCanvas(w,h)

const schema='roccia.preview/1'
const absent=file=>!fs.lstatSync(file,{throwIfNoEntry:false})
function write(file,bytes){
 const tmp=file+'.'+randomUUID()+'.tmp'
 fs.writeFileSync(tmp,bytes,{flag:'wx'})
 try{fs.renameSync(tmp,file)}finally{fs.rmSync(tmp,{force:true})}
}
function receipt(file){
 if(absent(file))return null
 const st=fs.lstatSync(file)
 if(!st.isFile()||st.size>4096)throw Error('Reserved preview path')
 const data=JSON.parse(fs.readFileSync(file,'utf8'))
 if(data.schema!==schema)throw Error('Unmanaged preview')
 return data
}
// Integrate each destination pixel over its exact source footprint. Integer
// overlap lengths avoid seams at fractional scales. JPEG has no alpha, so
// weight RGB by opacity over black. No full-size scratch pixels or canvas.
function reducedFrame(source,w,h,cache){
 const scale=Math.min(1,768/Math.max(w,h))
 const width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale))
 if(cache.canvas?.width!==width||cache.canvas.height!==height){
  cache.canvas=createCanvas(width,height)
  cache.ctx=cache.canvas.getContext('2d')
  cache.pixels=cache.ctx.createImageData(width,height)
 }
 const dst=cache.pixels.data
 if(width===w&&height===h)dst.set(source)
 else{
  // Horizontal lengths are in 1/width units, vertical in 1/height.
  // Hence every output cell spans exactly w*h units of area.
  const norm=1/(255*w*h)
  let out=0
  for(let y=0;y<height;y++){
   const top=y*h,bottom=top+h,y0=Math.floor(top/height)
   for(let x=0;x<width;x++){
    const left=x*w,right=left+w,x0=Math.floor(left/width)
    let r=0,g=0,b=0
    for(let j=y0;j*height<bottom;j++){
     const dy=Math.min(bottom,(j+1)*height)-Math.max(top,j*height)
     let k=(j*w+x0)*4
     for(let i=x0;i*width<right;i++,k+=4){
      const dx=Math.min(right,(i+1)*width)-Math.max(left,i*width)
      const weight=source[k+3]*dx*dy
      r+=source[k]*weight;g+=source[k+1]*weight;b+=source[k+2]*weight
     }
    }
    dst[out++]=Math.round(r*norm)
    dst[out++]=Math.round(g*norm)
    dst[out++]=Math.round(b*norm)
    dst[out++]=255
   }
  }
 }
 cache.ctx.putImageData(cache.pixels,0,0)
 return cache.canvas
}

export function checkpoint(base,work,{
 frames=1,fps=1,final,model=false,retainPrevious=true,rendering=!!final,boundedRGBA=false,resumeRun
}={}){
 if(process.env.ROCCIA_AUTO_PREVIEW==='0')return
 const dir=path.join(base,'studio'),file=path.join(dir,'vision-live.json'),image=path.join(dir,'vision-live.jpg')
 const run=resumeRun??randomUUID(),reduced={}
 let last=-Infinity,first=true,buffer,pixels,closed=false
 const stamp={schema,run,work,frames,fps,frame:0,kind:model?'model':'video'}
 function check(){
  if(!fs.lstatSync(base).isDirectory()||!fs.lstatSync(dir).isDirectory())throw Error('Unsafe preview path')
  const old=receipt(file)
  if(!absent(image)&&(!old||!fs.lstatSync(image).isFile()))throw Error('Reserved preview image')
  if(resumeRun!==undefined&&(old?.run!==run||old.work!==work))throw Error('Stale preview')
  if(!first&&old?.run!==run)throw Error('Superseded preview')
 }
 function update(data){
  check()
  Object.assign(stamp,data)
  write(file,JSON.stringify(stamp))
  first=false
 }
 try{
  if(!fs.lstatSync(base).isDirectory())return
  if(resumeRun!==undefined&&absent(dir))return
  if(absent(dir))fs.mkdirSync(dir)
  check()
  // Keep the last complete still on screen while the next shot opens.
  if(retainPrevious&&!absent(image))stamp.size=fs.lstatSync(image).size
  // Claim the run before awaiting the first pixels. A late render must
  // never replace the preview of a more recent edit.
  if(resumeRun===undefined)update({phase:'preparing'})
  else first=false
 }catch{return}
 function due(frame){return !closed&&(performance.now()-last>=850||frame===frames)}
 function show(frame,source,w,h){
  if(!due(frame))return
  const now=performance.now()
  try{
   check()
   let small
   if(boundedRGBA&&w)small=reducedFrame(source,w,h,reduced)
   else{
    if(w){
     buffer??=createCanvas(w,h)
     const ctx=buffer.getContext('2d')
     pixels??=ctx.createImageData(w,h)
     pixels.data.set(source)
     ctx.putImageData(pixels,0,0)
     source=buffer
    }
    const scale=Math.min(1,768/Math.max(source.width,source.height))
    small=createCanvas(Math.max(1,Math.round(source.width*scale)),Math.max(1,Math.round(source.height*scale)))
    const ctx=small.getContext('2d')
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(source,0,0,small.width,small.height)
   }
   const jpeg=small.toBuffer('image/jpeg',86)
   check()
   write(image,jpeg)
   update({frame,phase:rendering?'render':'draft',size:jpeg.length})
   last=now
  }catch{closed=true} // Studio is optional. Do not fail an export for a preview.
 }
 // A versioned export can defer its relative path until publication succeeds.
 function finish(success,relative=final){
  if(closed)return
  closed=true
  try{update(success&&relative?{phase:'ready',frame:frames,final:relative}:{phase:success?'draft':'stopped'})}catch{}
 }
 function timeline(video){
  frames=stamp.frames=video.frames
  stamp.fps=video.fps
 }
 return {show,finish,timeline,due,run}
}
