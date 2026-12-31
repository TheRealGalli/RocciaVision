// One drawing at a time. Cache at most two backgrounds (overview and detail).
import fs from 'node:fs'
import path from 'node:path'
import {createCanvas,ImageData} from '@napi-rs/canvas'
import ink,{sampleInk} from './sources/ink.js'
import {compilePennino,savePennino} from './pennino.js'
const check=(v,m)=>{if(!v)throw Error('pennino_prova: '+m)}
let last
function read(base,name){
 check(typeof name==='string'&&/^[A-Za-z0-9][\w-]{0,59}$/.test(name),'use a Pennino work')
 const dir=path.join(base,'assets'),f=path.join(dir,name+'.ink.json'),s=fs.lstatSync(f)
 check(fs.lstatSync(dir).isDirectory()&&s.isFile()&&s.size<=4e6,'invalid Ink file')
 const key=JSON.stringify([f,s.ino,s.ctimeMs,s.size])
 if(last?.key===key)return last
 const drawing=JSON.parse(fs.readFileSync(f,'utf8'))
 return last={key,drawing,images:new Map()}
}
async function raster(drawing,W,H,base){
 const stage=await ink.open({ink:drawing},{W,H,base})
 try{
   const data=await stage.frame(drawing.camera[0][0])
   const canvas=createCanvas(W,H)
   canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data),W,H),0,0)
   return canvas
 }finally{await stage.close()}
}
export async function previewPen(P,{project,name,frame=0,region,size=384,paths=[],saveAs,fresh=false}){
 const base=P.inside(project,'.'),work=P.read(project,name),page=work.pictures?.page
 const sequence=page?.cels
 check(page?.ink==='assets/'+name+(sequence?'-0000':'')+'.ink.json','expected original Pennino page')
 if(sequence){
   check(sequence.fps===work.fps&&frame<sequence.frames,'expected original cel clock')
   check(!saveAs,'edit the sequence source to save a new animation')
 }
 const [w,h]=work.size,t=frame/work.fps
 check(Number.isInteger(frame)&&frame>=0&&t<work.duration,'frame')
 const entry=read(base,sequence?name+'-'+String(frame).padStart(4,'0'):name)
 check(Number.isInteger(size)&&size>=64&&size<=2160,'size')
 check(Array.isArray(paths)&&paths.length<=512,'up to 512 trial strokes')
 const rect=region??[0,0,w,h]
 check(Array.isArray(rect)&&rect.length===4&&rect.every(Number.isFinite),'region in page pixels')
 const [u,v,rw,rh]=rect
 check(u>=0&&v>=0&&rw>=1&&rh>=1&&u+rw<=w&&v+rh<=h,'outside frame')
 const W=Math.max(1,Math.round(size*rw/Math.max(rw,rh))),H=Math.max(1,Math.round(size*rh/Math.max(rw,rh)))
 const [,x,y,width,angle]=sampleInk(entry.drawing.camera,t,true)
 const a=angle*Math.PI/180,dx=(u+rw/2-w/2)*width/w,dy=(v+rh/2-h/2)*width/w
 const camera=[[t,x+dx*Math.cos(a)-dy*Math.sin(a),y+dx*Math.sin(a)+dy*Math.cos(a),width*rw/w,angle,0]]
 check(camera[0][3]>=1,'zoom too large')
 const key=JSON.stringify([W,H,camera])
 let image=!fresh&&entry.images.get(key)
 const hit=!!image
 if(!image){
   image=await raster({...entry.drawing,camera},W,H,base)
   if(!fresh){
     if(entry.images.size>=2)entry.images.delete(entry.images.keys().next().value)
     entry.images.set(key,image)
   }
 }
 const canvas=createCanvas(W,H),g=canvas.getContext('2d')
 g.drawImage(image,0,0)
 const layer={name:'prova-'+name,paths}
 if(paths.length){
   const {drawing}=await compilePennino(base,{size:[w,h],camera,layers:[layer],fps:work.fps,paper:null})
   g.drawImage(await raster(drawing,W,H,base),0,0)
 }
 let saved
 if(saveAs){
   check(paths.length&&!entry.drawing.study,'saveAs needs strokes and an original drawing')
   const src=path.join(base,'assets',name+'.pen.json')
   check(fs.lstatSync(src).isFile(),'expected local recipe')
   const recipe=JSON.parse(fs.readFileSync(src,'utf8'))
   check(!recipe.reference&&!recipe.grid,'save only original drawings without grid')
   check((await compilePennino(base,recipe)).content===JSON.stringify(entry.drawing),'source has changed')
   recipe.layers.push(layer)
   saved=await savePennino(P,project,saveAs,recipe)
 }
 return {canvas,info:{frame,region:rect,size:[W,H],camera:camera[0],backgroundReused:hit,saved}}
}
