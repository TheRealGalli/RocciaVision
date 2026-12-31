// Orthographic ink layers. Only paths and colour stops, in local drawing units.
// Camera rows [time, centreX, centreY, frameWidth, rollDegrees, cut].
// Pose rows [time, dx, dy, angleDegrees, poseMix]. All times use the song clock.
import {createCanvas,Path2D} from '@napi-rs/canvas'
import {readGeometry} from './geometry.js'
import {validateGeometry,poseAt} from '../core/geometry-player.js'
import {bindStroke} from './joints.js'
import fs from 'node:fs'
import path from 'node:path'
const numbers=/-?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][+-]?\d+)?/g
const check=(condition,why)=>{if(!condition)throw Error('ink: '+why)}
const coord=(r,n)=>Array.isArray(r)&&r.length===n&&r.every(Number.isFinite)
function timeline(rows,n){
 check(Array.isArray(rows)&&rows.length>0&&rows.length<=8192&&rows.every((r,i)=>coord(r,n)&&(!i||r[0]>rows[i-1][0])),'invalid or unordered keys')
}
export function sampleInk(keys,t,cam=false){
 let i=0
 while(i+1<keys.length&&t>=keys[i+1][0])i++
 const a=keys[i],b=keys[i+1]
 if(!b||t<=a[0]||cam&&b[5])return a
 const x=(t-a[0])/(b[0]-a[0]),f=x*x*(3-2*x)
 return a.map((v,k)=>v+f*(b[k]-v))
}
function data(s,base){
 let d=s.ink
 if(typeof d==='string'){
   check(/^assets\/[\w-]+\.ink\.json$/.test(d),'use assets/name.ink.json')
   const file=path.join(base,d),st=fs.lstatSync(file)
   check(st.isFile()&&st.size<=4e6&&fs.lstatSync(path.dirname(file)).isDirectory(),'expected a local ink file')
   d=JSON.parse(fs.readFileSync(file,'utf8'))
 }
 check(d?.format==='vision-ink-1','expected vision-ink-1')
 if(s.chain!==undefined){
   const doc=readGeometry({geometry:s.chain},base)
   validateGeometry(doc)
   check(doc.kind==='solve_chain','chain requires solve_chain')
   d={...d,solved:doc.data}
 }else if(d.solved!==undefined)throw Error('Use chain on the picture')
 if(s.camera)d={...d,camera:s.camera}
 if(s.joints)d={...d,joints:s.joints}
 if(d.joints){
   check(Array.isArray(d.joints)&&d.joints.length<=32,'joint list')
   for(const j of d.joints){
     check(coord(d.anchors?.[j.at],2)&&coord(j.tip,2)&&Number.isFinite(j.radius)&&j.radius>0,'joint anchor, tip or radius')
     const [a,b]=d.anchors[j.at]
     check(Math.hypot(j.tip[0]-a,j.tip[1]-b)>0,'joint length')
     timeline(j.keys,2)
   }
 }
 timeline(d.camera,6)
 check(d.camera.every(r=>r[3]>=1),'camera width')
 check(Array.isArray(d.layers)&&d.layers.length>0&&d.layers.length<=128,'missing layers')
 let count=0
 for(const layer of d.layers){
   if(layer.bone!==undefined)check(d.solved&&Number.isInteger(layer.bone)&&layer.bone>=0&&layer.bone<d.solved.lengths.length&&!layer.pose&&!layer.pivot,'bone index or conflicting pose')
   if(layer.exposure!==undefined)check(Array.isArray(layer.exposure)&&layer.exposure.length<=4096&&layer.exposure.every(r=>coord(r,2)&&r[0]>=0&&r[0]<r[1]),'exposure')
   if(layer.pose)timeline(layer.pose,5)
   if(layer.opacity){
     timeline(layer.opacity,2)
     check(layer.opacity.every(r=>r[1]>=0&&r[1]<=1),'opacity')
   }
   if(layer.fade)check(coord(layer.fade,4)&&(layer.fade[0]!==layer.fade[2]||layer.fade[1]!==layer.fade[3]),'fade axis')
   if(layer.clipTo)check(typeof layer.clip==='string'&&typeof layer.clipTo==='string'&&layer.clip.replace(numbers,'#')===layer.clipTo.replace(numbers,'#'),'clip keys')
   if(layer.pivot)check(coord(layer.pivot,2),'pivot')
   check(Array.isArray(layer.paths)&&(count+=layer.paths.length)<=8000,'too many paths')
   for(const p of layer.paths){
     check(typeof p.d==='string'&&p.d.length<500000,'path')
     if(p.to)check(typeof p.to==='string'&&p.to.replace(numbers,'#')===p.d.replace(numbers,'#'),'key drawings need matching commands')
     for(const paint of [p.fill,p.stroke])if(paint&&typeof paint!=='string'){
       check((coord(paint.at,4)||coord(paint.at,6))&&Array.isArray(paint.stops)&&paint.stops.every(r=>r.length===2&&r[0]>=0&&r[0]<=1&&typeof r[1]==='string'),'gradient')
     }
   }
 }
 return d
}
function animate(p){
 if(!p.to){const shape=new Path2D(p.d);return ()=>shape}
 const a=p.d.match(numbers).map(Number),b=p.to.match(numbers).map(Number)
 return mix=>{let i=0;return new Path2D(p.d.replace(numbers,()=>String(a[i]+(b[i]-a[i++])*mix)))}
}
function paint(g,c){
 if(typeof c==='string')return c
 const grad=c.at.length===4?g.createLinearGradient(...c.at):g.createRadialGradient(...c.at)
 for(const [x,color] of c.stops)grad.addColorStop(x,color)
 return grad
}
function celAt(s,t){
 const {fps,frames}=s.cels
 check(typeof s.ink==='string'&&/^assets\/[\w-]+-0000\.ink\.json$/.test(s.ink)&&Number.isInteger(fps)&&fps>=12&&fps<=60&&Number.isInteger(frames)&&frames>0&&frames<=4096,'invalid cel sequence')
 const i=Math.min(frames-1,Math.max(0,Math.floor(t*fps+1e-6)))
 const {cels,...spec}=s
 return {...spec,ink:s.ink.replace('-0000.ink.json','-'+String(i).padStart(4,'0')+'.ink.json')}
}
const source={name:'ink',key:'ink',about:'Draw moving silhouettes, details and shadows in 2D with timed vector paths and an independent camera.',
 async check(s,{base}){
 if(!s.cels){data(s,base);return}
 data(celAt(s,0),base)
 for(let i=1;i<s.cels.frames;i++){
   const st=fs.lstatSync(path.join(base,celAt(s,i/s.cels.fps).ink))
   check(st.isFile()&&st.size>0&&st.size<=4e6,'invalid cel '+i)
 }
 },
 async open(s,{W,H,base}){
 if(s.cels){
   let current=null,stage=null
   return {alpha:true,still:false,async frame(t){
     const spec=celAt(s,t)
     if(current!==spec.ink){
       await stage?.close()
       stage=await source.open(spec,{W,H,base})
       current=spec.ink
     }
     return stage.frame(t)
   },async close(){await stage?.close()}}
 }
 const d=data(s,base),canvas=createCanvas(W,H),g=canvas.getContext('2d')
 const page=g,matte=d.layers.some(l=>l.fade)?createCanvas(W,H):null
 const buffer=matte?.getContext('2d')
 const joints=(d.joints||[]).map(j=>{
   const [x,y]=d.anchors[j.at],dx=j.tip[0]-x,dy=j.tip[1]-y,length=Math.hypot(dx,dy)
   return {...j,x,y,length,vx:dx/length,vy:dy/length}
 })
 const layers=d.layers.map(l=>({...l,paths:l.paths.map(p=>({...p,shape:joints.length?bindStroke(p,joints):animate(p)})),mask:l.clip?animate({d:l.clip,to:l.clipTo}):null}))
 return {alpha:true,still:false,async frame(t){
   const [,x,y,width,angle]=sampleInk(d.camera,t,true),scale=W/width
   const keys=joints.map(j=>{
    const angle=sampleInk(j.keys,t)[1]*Math.PI/180
    return {c:Math.cos(angle)-1,s:Math.sin(angle)}
   })
   g.resetTransform();g.clearRect(0,0,W,H)
   if(d.paper){g.fillStyle=d.paper;g.fillRect(0,0,W,H)}
   g.lineJoin='round';g.lineCap='round'
   const points=d.solved?poseAt(d.solved,t):null
   for(const l of layers){
     if(l.exposure&&!l.exposure.some(([a,b])=>t+1e-8>=a&&t+1e-8<b))continue
     const g=l.fade?buffer:page
     if(l.fade){g.resetTransform();g.clearRect(0,0,W,H);g.lineJoin='round';g.lineCap='round'}
     let [,dx,dy,roll,mix]=l.pose?sampleInk(l.pose,t):[0,0,0,0,0]
     if(l.bone!==undefined){
       const [x,y]=points[l.bone],[X,Y]=points[l.bone+1]
       dx=x;dy=y;roll=Math.atan2(Y-y,X-x)*180/Math.PI
     }
     const opacity=l.opacity?sampleInk(l.opacity,t)[1]:1
     const [a,b]=l.pivot||[0,0]
     g.save()
     g.translate(.5*W,.5*H);g.rotate(-angle*Math.PI/180);g.scale(scale,scale)
     g.translate(-x+a+dx,-y+b+dy);g.rotate(roll*Math.PI/180);g.translate(-a,-b)
     if(l.mask)g.clip(l.mask(mix))
     for(const p of l.paths){
       const shape=p.shape(mix,keys)
       g.globalAlpha=(p.alpha??1)*opacity
       if(p.fill){g.fillStyle=paint(g,p.fill);g.fill(shape)}
       if(p.stroke){g.strokeStyle=paint(g,p.stroke);g.lineWidth=p.width??1;g.stroke(shape)}
     }
     if(l.fade){
       const span=(W+H)/scale+1
       g.globalAlpha=1
       g.globalCompositeOperation='destination-in'
       g.fillStyle=paint(g,{at:l.fade,stops:[[0,'#00000000'],[1,'#000000']]})
       const angle=-roll*Math.PI/180,u=x-a-dx,v=y-b-dy
       const cx=a+u*Math.cos(angle)-v*Math.sin(angle),cy=b+u*Math.sin(angle)+v*Math.cos(angle)
       g.fillRect(cx-span,cy-span,2*span,2*span)
     }
     g.restore()
     if(l.fade)page.drawImage(matte,0,0)
   }
   return new Uint8Array(g.getImageData(0,0,W,H).data)
 },async close(){}}
 }}

export default source
