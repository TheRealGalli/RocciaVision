import fs from 'node:fs'
import path from 'node:path'
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {see,MODEL} from './photo.js'

// Leaves store the top-left (u16 x,y), side, mean relative near and light.
// Never combine foreground and background, even at the coarsest tolerance.
export function reduceDepth({w,h,d},inside,light,tolerance=.04){
 if(!(Number.isFinite(tolerance)&&tolerance>=.005&&tolerance<=.25))throw Error('tolerance 0.005..0.25')
 if(![w,h].every(k=>Number.isInteger(k)&&k>0&&k<=4096)||w*h>1e6||[inside,light,d].some(v=>v.length!==w*h))throw Error('R3D grid mismatch')
 const z=Float32Array.from(d).filter((_,i)=>inside[i]).sort()
 if(!z.length||!z.every(Number.isFinite))throw Error('Depth unavailable')
 const low=z[Math.floor(z.length*.01)],high=z[Math.floor(z.length*.99)]
 if(high-low<1e-6)throw Error('No usable depth variation')
 const near=Float32Array.from(d,k=>Math.max(0,Math.min(1,(k-low)/(high-low))))
 const packed=Buffer.alloc(z.length*7)
 let bytes=0,err=0,peak=0,total=0
 function tile(x,y,r){
  let a=1,b=0,sum=0,k=0,intensity=0
  for(let j=y;j<Math.min(h,y+r);j++)for(let i=x;i<Math.min(w,x+r);i++){
   const p=j*w+i
   if(!inside[p])continue
   const v=near[p];a=Math.min(a,v);b=Math.max(b,v);sum+=v;k++;intensity+=light[p]
  }
  if(!k)return
  if(r>1&&(k!==r*r||b-a>tolerance)){
   for(const dy of [0,r/2])for(const dx of [0,r/2])tile(x+dx,y+dy,r/2)
   return
  }
  const q=Math.round(sum/k*255)
  packed.writeUInt16LE(x,bytes);packed.writeUInt16LE(y,bytes+2)
  packed[bytes+4]=r;packed[bytes+5]=q;packed[bytes+6]=Math.round(intensity/k)
  for(let j=y;j<y+r;j++)for(let i=x;i<x+r;i++){
   const delta=Math.abs(near[j*w+i]-q/255)
   peak=Math.max(peak,delta);err+=delta;total++
  }
  bytes+=7
 }
 for(let y=0;y<h;y+=8)for(let x=0;x<w;x+=8)tile(x,y,8)
 if(total!==z.length)throw Error('R3D coverage')
 return {kind:12,name:'Visible relief',size:[w,h],points:packed.subarray(0,bytes).toString('base64'),
 stats:{source:total,points:bytes/7,meanError:err/total,maxError:peak,tolerance,low,high}}
}

export async function depthPoints(base,{file,name,tolerance=.04,background=false,preview=false,blackMatte=false,right,rectified=false,focalPx,baselineMm}){
 if(!/^assets\/[\w.-]+\.(?:png|webp|jpe?g)$/i.test(file)||!/^[\w-]{1,60}$/.test(name||''))throw Error('Choose an imported image and a new asset name')
 const src=path.join(base,file),target='assets/'+name+'.r3d',dest=path.join(base,target)
 if(!fs.lstatSync(path.join(base,'assets')).isDirectory()||!fs.lstatSync(src).isFile()||fs.statSync(src).size>32e6||fs.existsSync(dest))throw Error('Use a regular image below 32 MB and an unused name')
 if(!right&&!fs.existsSync(MODEL))throw Error('Depth Anything V2 Small required. A silhouette alone cannot supply depth.')
 const im=await loadImage(src)
 if(im.width*im.height>32e6)throw Error('Image too large')
 let depth,mask,inliers,calibration
 if(right!==undefined){
  if(!rectified||!/^assets\/[\w.-]+\.(?:png|webp|jpe?g)$/i.test(right)||right===file)throw Error('Use two distinct rectified stereo views')
  const other=path.join(base,right)
  if(!fs.lstatSync(other).isFile()||fs.statSync(other).size>32e6||im.width*im.height>1e6)throw Error('Stereo limit 1 MP per view, 32 MB per file')
  const im2=await loadImage(other)
  if(im.width!==im2.width||im.height!==im2.height)throw Error('Stereo view dimensions differ')
  if(baselineMm!==undefined||focalPx!==undefined){
   if(![baselineMm,focalPx].every(k=>Number.isFinite(k)&&k>0))throw Error('Provide positive baselineMm and focalPx together')
   calibration={baselineMm,focalPx,principalPoint:'matched'}
  }
  const {disparities}=await import('./stereo-points.js')
  ;({depth,inliers}=await disparities(src,other,im.width,im.height))
 }else{
  if(rectified||baselineMm!==undefined||focalPx!==undefined)throw Error('A stereo pair is required for calibration')
  ;({depth,mask}=await see(src))
 }
 const {w,h}=depth
 if(!inliers&&!mask&&!background)throw Error('No isolated subject. Use background=true for the entire frame.')
 const ctx=createCanvas(w,h).getContext('2d');ctx.drawImage(im,0,0,w,h)
 const rgba=ctx.getImageData(0,0,w,h).data
 const light=Uint8Array.from({length:w*h},(_,i)=>Math.round(.2126*rgba[4*i]+.7152*rgba[4*i+1]+.0722*rgba[4*i+2]))
 const inside=inliers||Uint8Array.from({length:w*h},(_,i)=>background||mask.d[Math.floor(i%w*mask.w/w)+mask.w*Math.floor(Math.floor(i/w)*mask.h/h)]>=128)
 if(blackMatte)for(let i=0;i<inside.length;i++)if(light[i]===0)inside[i]=0
 const part=reduceDepth(depth,inside,light,tolerance)
 part.aspect=im.width/im.height
 const data={format:'roccia-points-2',name,source:file,right,calibration,method:right?'OpenCV StereoSGBM LR':'Depth Anything V2 Small F16',coverage:right?'matched-only':'visible-only',units:right?'disparity-px':'relative-near',parts:[part]}
 const out=JSON.stringify(data)
 let page,html
 if(preview){
  page='out/'+name+'.html'
  const dir=path.join(base,'out')
  fs.mkdirSync(dir,{recursive:true})
  if(!fs.lstatSync(dir).isDirectory()||fs.existsSync(path.join(base,page)))throw Error('Choose a new preview name')
  const {reliefPage}=await import('./relief-page.js')
  html=await reliefPage(data)
 }
 fs.writeFileSync(dest,out,{flag:'wx'})
 if(page)fs.writeFileSync(path.join(base,page),html,{flag:'wx'})
 return {file:target,page,bytes:Buffer.byteLength(out),...part.stats,coverage:data.coverage,units:data.units}
}
