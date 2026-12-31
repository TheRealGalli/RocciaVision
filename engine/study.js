// Vector isophotes for an isolated study. Thresholds use the luminance of the
// subject on black. Each boundary retains its winding, including internal holes.
import fs from 'node:fs'
import path from 'node:path'
import {createCanvas,loadImage} from '@napi-rs/canvas'
import ink from './sources/ink.js'
const check=(ok,message)=>{if(!ok)throw Error('study: '+message)}
export function planStudy({subject,style='realistic',generator='unknown'}){
 check(typeof subject==='string'&&subject.trim().length>0,'describe the subject, angle and pose')
 const request=generator==='available'?'Use the host image generator for one authorised study. Inspect before tracing.':generator==='unavailable'?'Tell the user image generation is unavailable here. Use an existing or open reference, or offer a connected image MCP or a capable host.':'Check host generation capability and authorisation. If unavailable, disclose it and use a local reference or an authorised catalogue.'
 return {phase:'sketch',prompt:[subject,style,'One isolated subject, match the line sketch, clear silhouette on pure black, directional key light, rim light, full working margins, no text.'].join('. '),request,next:'After checking anatomy and lighting, import via asset and call study with project, name and file. No network request was made.'}
}
function loops(field,w,h,level,scale){
 const step=w+1,edges=new Map()
 const add=(a,b)=>{if(!edges.has(a))edges.set(a,[b]);else edges.get(a).push(b)}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,j=y*step+x
  if(field[i]<level)continue
  if(!y||field[i-w]<level)add(j,j+1)
  if(x===w-1||field[i+1]<level)add(j+1,j+step+1)
  if(y===h-1||field[i+w]<level)add(j+step+1,j+step)
  if(!x||field[i-1]<level)add(j+step,j)
 }
 const chunks=[]
 for(const start of edges.keys())while(edges.has(start)){
  const ring=[]
  let k=start
  do{
   ring.push([k%step,Math.floor(k/step)])
   const e=edges.get(k),q=e.pop()
   if(!e.length)edges.delete(k)
   k=q
  }while(k!==start)
  if(ring.length<12)continue
  // Symmetric low-pass on the boundary, drawing units remain source pixels.
  const len=ring.length
  let d=''
  for(let i=0;i<len;i+=3){
   const b=ring[i],a=ring[(i+len-2)%len],c=ring[(i+2)%len]
   d+=(i?'L':'M')+Math.round(scale*(a[0]+2*b[0]+c[0])/4)+' '+Math.round(scale*(a[1]+2*b[1]+c[1])/4)
  }
  chunks.push(d+'Z')
 }
 return chunks.join('')
}
export async function studyContours(base,{file,levels=32,anchors={},style='silver',origin='reference'}){

 check(typeof file==='string'&&/^assets\/[\w.-]+\.(?:png|webp|jpe?g)$/i.test(file),'choose an imported raster in assets/')
 check(Number.isInteger(levels)&&levels>=4&&levels<=48,'levels 4..48')
 const assets=path.join(base,'assets'),src=path.join(base,file)
 check(fs.lstatSync(assets).isDirectory()&&fs.lstatSync(src).isFile()&&fs.statSync(src).size<32e6,'use a local image below 32 MB')
 const img=await loadImage(src)
 const W=img.width,H=img.height
 check(W>0&&H>0&&W*H<32e6&&Math.max(W,H)/Math.min(W,H)<=6,'unsupported image size')
 check(anchors&&typeof anchors==='object'&&Object.keys(anchors).length<=256&&Object.values(anchors).every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>=0&&p[0]<=W&&p[1]>=0&&p[1]<=H),'anchors must be source coordinates')
 const scale=Math.max(1,Math.max(W,H)/640),w=Math.round(W/scale),h=Math.round(H/scale)
 const g=createCanvas(w,h).getContext('2d')
 g.imageSmoothingQuality='high';g.drawImage(img,0,0,w,h)
 const rgba=g.getImageData(0,0,w,h).data,light=new Float32Array(w*h),field=new Float32Array(w*h)
 for(let i=0;i<w*h;i++){
  const j=i*4
  light[i]=(.27*rgba[j]+.56*rgba[j+1]+.17*rgba[j+2])*rgba[j+3]/255
 }
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const k=y*w+x
  field[k]=x&&y&&x<w-1&&y<h-1?(4*light[k]+2*(light[k-1]+light[k+1]+light[k-w]+light[k+w])+light[k-w-1]+light[k+w+1]+light[k-w+1]+light[k+w-1])/16:light[k]
 }
 const layers=[]
 for(let i=0;i<levels;i++){
  const level=5+Math.round(i*242/levels),d=loops(field,w,h,level,scale)
  if(!d)continue
  const l=level+112/levels
  const channels=style==='warm'?[1.09,.98,.93]:[.91,.99,1.1]
  const fill='#'+channels.map(v=>Math.min(255,Math.round(v*l)).toString(16).padStart(2,'0')).join('')
  layers.push({name:'L'+level,paths:[{d,fill}]})
 }
 check(layers.length,'no subject detected on black')
 const data={format:'vision-ink-1',study:{file,origin,size:[W,H],levels,style},anchors,camera:[[0,W/2,H/2,W,0,0]],layers}
 return data
}
export async function traceStudy(base,{name,...options}){
 check(typeof name==='string'&&/^[a-zA-Z0-9_-]{1,60}$/.test(name),'invalid name')
 const data=await studyContours(base,options)
 const {layers,study:{size:[W,H]}}=data
 const content=JSON.stringify(data)
 check(Buffer.byteLength(content)<=4e6,'reduce levels')
 await ink.check({ink:data},{base})
 const out='assets/'+name+'.ink.json'
 fs.writeFileSync(path.join(base,out),content,{flag:'wx'})
 return {phase:'traced',file:out,picture:{ink:out},size:[W,H],bands:layers.length,points:layers.reduce((n,l)=>n+l.paths[0].d.match(/[ML]/g).length,0),next:'Inspect the traced silhouette. Set camera and articulate verified pivots. See guide drawing.'}
}
