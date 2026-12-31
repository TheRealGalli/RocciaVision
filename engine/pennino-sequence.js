// Fixed-length, forward 2D articulation and pose-specific vector cels.
// Input angles are offsets in degrees relative to the preceding link.
import fs from 'node:fs'
import path from 'node:path'
import {compilePennino} from './pennino.js'
const valid=(v,m)=>{if(!v)throw Error('Pennino sequence: '+m)}
const xy=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)
export function articulate(points,turn=[],project=[]){
 valid(Array.isArray(points)&&points.length>=2&&points.length<=32&&points.every(xy),'joint positions')
 const result=[points[0].slice()]
 let rotation=0
 for(let i=1;i<points.length;i++){
   const [x,y]=points[i-1],[u,v]=points[i],length=Math.hypot(u-x,v-y)
   const depth=project[i-1]??1,offset=turn[i-1]??0
   valid(length>0&&Number.isFinite(offset)&&Number.isFinite(depth)&&depth>0&&depth<=1,'length, angle or projected fraction')
   rotation+=offset*Math.PI/180
   const a=Math.atan2(v-y,u-x)+rotation,[X,Y]=result[i-1]
   result.push([X+length*depth*Math.cos(a),Y+length*depth*Math.sin(a)])
 }
 return result
}
export function shapeFrame(points,widths){
 valid(Array.isArray(points)&&points.length>=2&&points.every(xy)&&widths.length===points.length&&widths.every(w=>Number.isFinite(w)&&w>0),'widths')
 return points.map(([x,y],i)=>{
   const a=points[Math.max(0,i-1)],b=points[Math.min(i+1,points.length-1)]
   const angle=Math.atan2(b[1]-a[1],b[0]-a[0]),c=Math.cos(angle),s=Math.sin(angle)
   return (along,across)=>[x+along*c-across*s*widths[i],y+along*s+across*c*widths[i]]
 })
}
// Tapered digit. Four centres from root to pad. A round cap makes contact
// testable along any normal in the leading half of the distal segment.
export function digitContour({p,r,scale=1}){
 valid(Number.isFinite(scale)&&scale>0,'digit scale')
 valid(p?.length===4&&r?.length===4,'four digit joints and radii')
 const pt=p=>p.map(x=>Math.round(x*100)/100).join(' ')+' '
 const M=p=>'M'+pt(p),C=(a,b,c)=>'C'+pt(a)+pt(b)+pt(c),Q=(a,b)=>'Q'+pt(a)+pt(b)
 const F=shapeFrame(p,r),[a,b,c,d]=F
 const side=k=>[a(0,k),a(55*scale,.94*k),b(-42*scale,.89*k),b(0,k),b(25*scale,1.08*k),c(-25*scale,.94*k),c(0,k),c(18*scale,.99*k),d(-16*scale,1.04*k),d(0,k)]
 const curve=([u,v,w,x,y,z,h,j,k,l])=>C(v,w,x)+C(y,z,h)+C(j,k,l)
 const ra=r[3],s=side(-1),q=side(1),cap=C(d(.5523*ra,-1),d(ra,-.5523),d(ra,0))+C(d(ra,.5523),d(.5523*ra,1),d(0,1))
 const line=M(s[0])+curve(s)+cap+curve(q.reverse())
 return {F,line,shape:line+Q(a(-r[0]*1.4,0),s[0])+'Z'}
}
export async function writeCels(P,project,name,{size,fps,frames,draw}){
 valid(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,48}$/.test(name)&&Number.isInteger(fps)&&fps>=12&&fps<=60&&Number.isInteger(frames)&&frames>=fps&&frames<=4096,'name or number of frames')
 const base=P.inside(project,'.'),dir=path.join(base,'assets')
 valid(fs.lstatSync(dir).isDirectory()&&!fs.existsSync(path.join(base,name+'.json')),'use a new work')
 const files=[]
 try{
   for(let i=0;i<frames;i++){
     const cel=await draw(i)
     valid(!cel.contacts?.length,'test cross-frame contacts on the resulting paths')
     const {content,distances}=await compilePennino(base,{...cel,size,fps,frames})
     valid(distances.every(d=>d.ok),'anchor distance at frame '+i)
     const file='assets/'+name+'-'+String(i).padStart(4,'0')+'.ink.json'
     fs.writeFileSync(path.join(base,file),content,{flag:'wx'})
     files.push(file)
   }
   const video={size,fps,duration:frames/fps,pictures:{page:{ink:files[0],cels:{fps,frames}}},acts:[{picture:'page'}]}
   await P.write(project,name,video)
   return video
 }catch(e){
   for(const f of files)fs.unlinkSync(path.join(base,f))
   throw e
 }
}
