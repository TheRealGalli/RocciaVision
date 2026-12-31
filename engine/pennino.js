// Pennino. The control points stay in the recipe. Only vector paths go to Ink.
import fs from 'node:fs'
import path from 'node:path'
import {Path2D} from '@napi-rs/canvas'
import {curve} from './drawing.js'
import {studyContours} from './study.js'
import ink,{sampleInk} from './sources/ink.js'

const check=(ok,message)=>{if(!ok)throw Error('pennino: '+message)}
const pair=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)
const round=x=>Math.round(x*100)/100
const xy=p=>p.map(round).join(' ')
const list=(x,n)=>Array.isArray(x)&&x.length<=n

// A pen follows a smooth centreline. Project an elliptical nib on its local normal.
// Sample both poses at the same parameters so Ink can interpolate their boundaries.
export function nib(points,{width=3,angle=0,flatness=1}={}){
 check(list(points,2000)&&points.length>=2&&points.every(p=>list(p,3)&&p.length>=2&&p.every(Number.isFinite)&&
   Math.abs(p[0])<1e6&&Math.abs(p[1])<1e6&&(p[2]??1)>=0&&(p[2]??1)<=10),'use [x,y,pressure] points')
 check([width,angle,flatness].every(Number.isFinite)&&width>0&&width<=5000&&flatness>0&&flatness<=1,'nib width, angle or flatness')
 const line=curve(points.map(([x,y,p=1])=>[x,y,p]),false,6)
 const left=[],right=[],theta=angle*Math.PI/180
 for(const [i,[x,y,p]] of line.entries()){
   const a=line[Math.max(0,i-1)],b=line[Math.min(i+1,line.length-1)]
   const phi=Math.atan2(b[1]-a[1],b[0]-a[0])+Math.PI/2
   const r=.5*width*Math.max(0,p)*Math.hypot(Math.cos(phi-theta),flatness*Math.sin(phi-theta))
   const u=r*Math.cos(phi),v=r*Math.sin(phi)
   left.push(xy([x+u,y+v]));right.push(xy([x-u,y-v]))
 }
 return 'M'+left.concat(right.reverse()).join(' L')+' Z'
}

// Port of the periodic spring from Pennino prova 001, in seconds, for any scalar channel.
export function spring(values,fps,{k=260,damping=13}={}){
 check(list(values,8192)&&values.length>0&&values.every(Number.isFinite)&&fps>=1&&fps<=120&&
   Number.isFinite(k)&&k>0&&k<=2000&&Number.isFinite(damping)&&damping>0&&damping<=100,'spring parameters')
 const n=Math.max(12,Math.ceil(180/fps)),dt=1/(n*fps),out=[]
 let x=values[0],v=0
 for(let loop=0;loop<4;loop++)for(const [i,a] of values.entries()){
   if(loop===3)out.push(x)
   const b=values[(i+1)%values.length]
   for(let j=0;j<n;j++){
     const target=a+(b-a)*j/n
     v+=(k*(target-x)-damping*v)*dt
     x+=v*dt
   }
 }
 return out
}

export function perspective(vanishing,near,t){
 check(pair(vanishing)&&pair(near)&&Number.isFinite(t)&&t>=0,'perspective arguments')
 return near.map((p,i)=>vanishing[i]+(p-vanishing[i])/(1+t))
}
export function guides([w,h],{step=80,vanishing=[],axes=[]}={},anchors={}){
 check(Number.isFinite(step)&&step>=Math.max(w,h)/160&&list(vanishing,3)&&vanishing.every(pair)&&
   list(axes,256)&&axes.every(a=>list(a,2)&&a.length===2&&a.every(pair)),'grid')
 const paths=[]
 const line=(a,b,stroke,width=1)=>paths.push({d:'M'+xy(a)+' L'+xy(b),stroke,width})
 for(let i=step;i<w;i+=step)line([i,0],[i,h],'#0098be56')
 for(let j=step;j<h;j+=step)line([0,j],[w,j],'#0098be56')
 for(const v of vanishing){
   line([0,v[1]],[w,v[1]],'#e6374caa',1.5)
   for(let i=-6;i<=18;i++)line(v,[w*i/12,h],'#e6374c77')
 }
 for(const [a,b] of axes)line(a,b,'#0084b3cc',2)
 for(const [x,y] of Object.values(anchors)){
   line([x-7,y],[x+7,y],'#f33042',2)
   line([x,y-7],[x,y+7],'#f33042',2)
 }
 return {name:'guide',paths}
}
function compileLayer(layer,fps,budget){
 const {paths,expose,...rest}=layer
 for(const d of [layer.clip,layer.clipTo])if(d!==undefined)new Path2D(d)
 check(list(paths,8000)&&(budget.paths-=paths.length)>=0,'path count')
 const result={...rest,paths:paths.map(p=>{
   check(p&&typeof p==='object'&&(!('alpha' in p)||Number.isFinite(p.alpha)&&p.alpha>=0&&p.alpha<=1),'alpha')
   if(!p.points){
     check(typeof p.d==='string'&&p.d.length<500000,'path d or points')
     new Path2D(p.d)
     if(p.to)new Path2D(p.to)
     return p
   }
   check(!p.d&&!p.to&&!p.fill&&(!p.target||p.target.length===p.points.length),'use target with matching point count')
   check((budget.points-=p.points.length*(p.target?2:1))>=0,'point budget')
   return {d:nib(p.points,p),...(p.target?{to:nib(p.target,p)}:{}),fill:p.stroke??'#191622',alpha:p.alpha}
 })}
 if(expose){
   check(list(expose,4096)&&expose.every(a=>pair(a)&&a.every(Number.isInteger)&&a[0]>=0&&a[1]>a[0]),'expose needs [first,end) frames')
   result.exposure=expose.map(([a,b])=>[a/fps,b/fps])
 }
 return result
}
export async function compilePennino(base,recipe){
 const {contacts=[],size,fps=24,frames=fps,anchors={},measures=[],layers=[],reference,grid,camera,paper='#ffffff'}=recipe
 check(pair(size)&&size.every(v=>Number.isInteger(v)&&v>=256&&v<=2160&&v%2===0)&&size[0]%8===0&&size[0]*size[1]<=3.7e6,'size [width multiple of 8, even height]')
 check(Number.isInteger(fps)&&fps>=12&&fps<=60&&Number.isInteger(frames)&&frames>=fps&&frames<=fps*900,'frames or fps')
 check(list(layers,128)&&list(measures,256)&&Object.values(anchors).length<=256&&Object.values(anchors).every(pair),'layers, measures or anchors')
 const [w,h]=size,distances=measures.map(([from,to,expected,tolerance=1])=>{
   const a=anchors[from],b=anchors[to]
   check(pair(a)&&pair(b)&&Number.isFinite(expected)&&Number.isFinite(tolerance)&&tolerance>=0,'anchor measurement')
   const actual=Math.hypot(b[0]-a[0],b[1]-a[1])
   return {from,to,actual:round(actual),expected,tolerance,ok:Math.abs(actual-expected)<=tolerance}
 })
 const budget={points:120000,paths:8000}
 const drawing={format:'vision-ink-1',paper,anchors,camera:camera??[[0,w/2,h/2,w,0,0]],layers:[]}
 if(reference){
   check(['silver','warm'].includes(reference.style??'silver'),'reference style')
   const traced=await studyContours(base,{...reference,anchors})
   check(traced.study.size.every((v,i)=>size[i]===v)||camera,'set camera for different source size')
   drawing.study=traced.study
   drawing.layers.push(...traced.layers)
 }
 drawing.layers.push(...layers.map(l=>compileLayer(l,fps,budget)))
 if(grid) drawing.layers.push(guides(size,grid,anchors))
 const content=JSON.stringify(drawing)
 check(Buffer.byteLength(content)<=4e6,'ink exceeds 4 MB')
 await ink.check({ink:drawing},{base})
 const tracking=trackContacts(drawing,contacts,frames,fps)
 return {drawing,content,distances,tracking,video:{size,fps,duration:frames/fps,acts:[{picture:'page'}]}}
}

// Pins are drawn in layer space and can optionally follow the second drawing.
function trackContacts(drawing,contacts,frames,fps){
 check(list(contacts,64),'contact count')
 let budget=250000
 function pin({layer,at,target=at}){
   const layers=drawing.layers.filter(l=>l.name===layer)
   check(typeof layer==='string'&&layers.length===1&&pair(at)&&pair(target),'use a unique layer and [x,y] pin')
   const {pivot:[a,b]=[0,0],pose,exposure}=layers[0]
   return t=>{
     check(!exposure||exposure.some(([x,y])=>t+1e-8>=x&&t+1e-8<y),'contact on hidden layer')
     const [,dx,dy,angle,mix]=pose?sampleInk(pose,t):[0,0,0,0,0]
     const u=at[0]-a+mix*(target[0]-at[0]),v=at[1]-b+mix*(target[1]-at[1])
     const r=angle*Math.PI/180
     return [a+dx+u*Math.cos(r)-v*Math.sin(r),b+dy+u*Math.sin(r)+v*Math.cos(r)]
   }
 }
 return contacts.map(({a,b,from=0,end=frames,tolerance=1})=>{
   check(Number.isInteger(from)&&Number.isInteger(end)&&from>=0&&from<end&&end<=frames&&
     Number.isFinite(tolerance)&&tolerance>=0&&(budget-=end-from)>=0,'contact interval')
   const A=pin(a),B=pin(b)
   let max=-1,worst=from
   for(let i=from;i<end;i++){
     const [x,y]=A(i/fps),[u,v]=B(i/fps),gap=Math.hypot(x-u,y-v)
     if(gap>max){max=gap;worst=i}
   }
   return {layers:[a.layer,b.layer],from,end,worst,max:round(max),tolerance,ok:max<=tolerance}
 })
}

export async function savePennino(P,project,name,recipe){
 check(typeof name==='string'&&/^[A-Za-z0-9][\w-]{0,59}$/.test(name),'use a new work name')
 const base=P.inside(project,'.'),file='assets/'+name+'.ink.json',source='assets/'+name+'.pen.json'
 check(fs.lstatSync(path.join(base,'assets')).isDirectory()&&!fs.existsSync(path.join(base,name+'.json')),'use a new project work name and a local assets folder')
 const {drawing,content,distances,tracking,video}=await compilePennino(base,recipe)
 video.pictures={page:{ink:file}}
 const created=[]
 try{
   for(const [f,data] of [[source,JSON.stringify(recipe)],[file,content]]){
     fs.writeFileSync(path.join(base,f),data,{flag:'wx'})
     created.push(f)
   }
   await P.write(project,name,video)
 }catch(e){
   for(const f of created)fs.unlinkSync(path.join(base,f))
   throw e
 }
 return {project,name,source,file,layers:drawing.layers.length,paths:drawing.layers.reduce((n,l)=>n+l.paths.length,0),
   distances,tracking,reference:drawing.study?.file??null,frames:Math.round(video.duration*video.fps),fps:video.fps}
}
