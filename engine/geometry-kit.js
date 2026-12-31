// Compilers only. Playback reads compact data and never imports the solvers.
import fs from 'node:fs'
import path from 'node:path'
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {goodName} from './formula.js'
import {turnOutline} from './geometry.js'

function check(ok,msg){if(!ok)throw Error(msg)}
function range(v,lo,hi,integer=false){
 check(Number.isFinite(v)&&v>=lo&&v<=hi&&(!integer||Number.isInteger(v)),'Expected '+lo+' to '+hi+(integer?' (integer)':''))
 return v
}
const round=x=>Math.round(x*1e5)/1e5
const tuple=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(x=>Number.isFinite(x)&&Math.abs(x)<=100000)
function random(seed){
 let x=range(seed,0,4294967295,true)
 return ()=>((x=(Math.imul(x,1664525)+1013904223)>>>0)/4294967296)
}
function assets(base){
 const dir=path.join(base,'assets')
 check(fs.lstatSync(base).isDirectory()&&fs.lstatSync(dir).isDirectory(),'Use an existing project and local assets directory')
 return dir
}
async function field(base,{file,crop,channel='light',blur=0},grid){
 check(typeof file==='string'&&/^assets\/[\w .-]+\.png$/i.test(file),'Use assets/name.png')
 const f=path.join(assets(base),path.basename(file)),st=fs.lstatSync(f)
 check(st.isFile()&&st.size<=32e6,'Use a local PNG up to 32 MB')
 const buf=fs.readFileSync(f)
 check(buf.length>32&&buf.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&buf.toString('ascii',12,16)==='IHDR'&&buf.readUInt32BE(16)*buf.readUInt32BE(20)<=20000000,'Use a PNG up to 20 MP')
 const img=await loadImage(buf)
 crop??=[0,0,img.width,img.height]
 check(tuple(crop,4)&&crop.every(Number.isInteger),'crop is [x,y,width,height]')
 const [x,y,w,h]=crop
 check(x>=0&&y>=0&&w>=2&&h>=2&&x+w<=img.width&&y+h<=img.height,'Crop outside image')
 const scale=Math.min(1,1536/Math.max(w,h))
 const W=grid||Math.max(2,Math.round(w*scale)),H=grid||Math.max(2,Math.round(h*scale))
 const g=createCanvas(W,H).getContext('2d')
 g.imageSmoothingQuality='high'
 g.drawImage(img,x,y,w,h,0,0,W,H)
 const raw=g.getImageData(0,0,W,H).data,values=new Float32Array(W*H)
 check(['light','dark','alpha'].includes(channel),'channel is light, dark or alpha')
 for(let j=0;j<values.length;j++){
  const i=j*4,l=.2126*raw[i]+.7152*raw[i+1]+.0722*raw[i+2]
  values[j]=channel==='alpha'?raw[i+3]:(channel==='dark'?255-l:l)*raw[i+3]/255
 }
 if(range(blur,0,32,true)){
  const tmp=new Float32Array(values.length)
  function box(a,b,rows,cols,step,stride){
   for(let r=0;r<rows;r++){
    const at=i=>a[r*stride+Math.min(cols-1,Math.max(0,i))*step]
    let sum=0
    for(let i=-blur;i<=blur;i++)sum+=at(i)
    for(let i=0;i<cols;i++){b[r*stride+i*step]=sum/(2*blur+1);sum+=at(i+blur+1)-at(i-blur)}
   }
  }
  box(values,tmp,H,W,1,W);box(tmp,values,W,H,W,1)
 }
 return {W,H,values,crop}
}
function area(r){
 let a=0
 for(let i=1;i<r.length;i++)a+=r[i][0]*r[i-1][1]-r[i][1]*r[i-1][0]
 return Math.abs(a/2)
}
async function outline(base,a){
 const [{contours},{default:simplify}]=await Promise.all([import('d3-contour'),import('simplify-js')])
 const {W,H,values,crop}=await field(base,a)
 const level=range(a.threshold??128,1,254),tolerance=range(a.tolerance??1,0,12)
 // Bound contour allocation on noisy masks before building any polygon arrays.
 let edges=0
 for(let i=0;i<values.length;i++){
  const inside=values[i]>=level
  if(i%W&&inside!==(values[i-1]>=level))edges++
  if(i>=W&&inside!==(values[i-W]>=level))edges++
 }
 check(edges<250000,'Too many mask edges. Increase blur or crop')
 const minHole=range(a.minHole??12,0,1e6)
 const polys=contours().size([W,H]).contour(values,level).coordinates
 const poly=polys.reduce((best,p)=>!best||area(p[0])>area(best[0])?p:best,null)
 check(poly,'No contour at this threshold')
 const holes=poly.slice(1).filter(r=>area(r)>=minHole)
 const selected=[poly[0],...holes]
 check(selected.length<=512&&selected.reduce((s,r)=>s+r.length,0)<=80000,'Too noisy. Increase blur or minHole, or crop')
 let before=0,after=0,maxError=0
 const rings=selected.map(r=>{
  const src=r.map(([x,y],i)=>({x:x/W*1080,y:y/W*1080,i}))
  before+=src.length
  let out
  try{out=tolerance?simplify(src,tolerance,true):src}catch{throw Error('Contour too complex. Increase blur or crop')}
  if(out.length<4)out=src
  after+=out.length
  // Bound the deviation for each original sample against its corresponding segment.
  for(let i=1;i<out.length;i++){
   const p=out[i-1],q=out[i],dx=q.x-p.x,dy=q.y-p.y
   for(let j=p.i+1;j<q.i;j++){
    const x=src[j].x-p.x,y=src[j].y-p.y,k=Math.min(1,Math.max(0,(x*dx+y*dy)/(dx*dx+dy*dy||1)))
    maxError=Math.max(maxError,Math.hypot(x-k*dx,y-k*dy))
   }
  }
  return out.map(p=>[p.x/1080,p.y/1080])
 })
 check(after<=25000,'Too many points. Increase tolerance or blur')
 const stats={crop,sampled:[W,H],components:polys.length,holes:holes.length,discardedHoles:poly.length-selected.length,before,after,maxErrorAt1080:round(maxError)}
 if(a.turnHeight!==undefined){
  check(poly.length===1,'Turning requires a solid mask without holes')
  stats.turned=turnOutline(rings[0].map(p=>p.map(x=>1080*x)),a.turnHeight)
 }
 return {data:{rings,aspect:H/W},stats}
}

// Compare the actual interpolated surface with every sample, independently of RTIN's split criterion.
function residual(n,h,v,t){
 let max=0,covered=0
 const seen=new Uint8Array(n*n)
 for(let i=0;i<t.length;i+=3){
  const [a,b,c]=t.slice(i,i+3).map(k=>v[k]),[x,y,z]=a
  const dx=b[0]-x,dy=b[1]-y,ex=c[0]-x,ey=c[1]-y,det=dx*ey-ex*dy
  for(let j=Math.min(y,b[1],c[1]);j<=Math.max(y,b[1],c[1]);j++){
   for(let k=Math.min(x,b[0],c[0]);k<=Math.max(x,b[0],c[0]);k++){
    const id=j*n+k
    if(seen[id])continue
    const u=((k-x)*ey-(j-y)*ex)/det,w=((j-y)*dx-(k-x)*dy)/det
    if(u<0||w<0||u+w>1)continue
    seen[id]=1;covered++
    max=Math.max(max,Math.abs(h[id]-z-u*(b[2]-z)-w*(c[2]-z)))
   }
  }
 }
 check(covered===n*n,'Incomplete terrain')
 return max
}
async function terrain(base,a){
 const {default:Martini}=await import('@mapbox/martini')
 const n=a.grid??129
 check([33,65,129,257].includes(n),'Use grid 33, 65, 129 or 257')
 const amplitude=range(a.height??.42,.01,1),budget=range(a.error??.005,0,.2)
 const h=new Float32Array(n*n)
 if(a.file!==undefined){
  check(a.seed===undefined,'Choose a height map or a procedural seed')
  const {values}=await field(base,a,n)
  for(let i=0;i<h.length;i++)h[i]=amplitude*values[i]/255
 }else{
  check(!a.crop&&!a.channel&&a.blur===undefined,'Image controls need a height map')
  const rand=random(a.seed??42),phase=rand()*6.28
  for(let i=0;i<h.length;i++){
   const x=i%n/(n-1)-.5,y=Math.floor(i/n)/(n-1)-.5,r=Math.hypot(x,y)
   let height=0
   for(let f=1;f<=32;f*=2)height+=Math.abs(Math.sin(8*x*f+phase+Math.sin(7*y*f))*Math.cos(6*y*f-phase))/f
   h[i]=amplitude*Math.max(0,1-1.82*r)**1.25*(.54+.34*height)
  }
 }
 const tile=new Martini(n).createTile(h)
 let split=budget,v,t,max
 for(let pass=0;pass<6;pass++){
  if(pass===5)split=0
  const m=tile.getMesh(split);t=Array.from(m.triangles);v=[]
  for(let j=0;j<m.vertices.length;j+=2){
   const x=m.vertices[j],y=m.vertices[j+1]
   v.push([x,y,h[y*n+x]])
  }
  max=residual(n,h,v,t)
  if(max<=budget+1e-7)break
  split/=2
 }
 check(max<=budget+1e-7,'Terrain error exceeded')
 return {data:{n,v,t},stats:{input:a.file?'height map':'procedural',grid:n,vertices:v.length,triangles:t.length/3,full:2*(n-1)**2,maxError:round(max),budget}}
}

async function growth(base,{seed=42,rounds=5,angle=24,axiom='X',ruleX='F[+X][-X]FX',ruleF='FF'}){
 const {default:LSystem}=await import('lindenmayer')
 const rand=random(seed),rad=range(angle,1,100)*Math.PI/180
 range(rounds,1,9,true)
 const rules={X:ruleX,F:ruleF}
 for(const s of [axiom,ruleX,ruleF]){
  check(typeof s==='string'&&/^[FX+\-\[\]]{1,100}$/.test(s),'Allowed symbols F X + - [ ]')
  let depth=0
  for(const c of s){if(c==='[')depth++;if(c===']')depth--;check(depth>=0,'Unbalanced grammar')}
  check(!depth,'Unbalanced grammar')
 }
 let counts={X:1,F:1}
 const cost=s=>[...s].reduce((k,c)=>k+(counts[c]??1),0)
 for(let i=0;i<rounds;i++){
  counts={X:cost(ruleX),F:cost(ruleF)}
  check(cost(axiom)<=24000,'Growth exceeds 24000 symbols')
 }
 const l=new LSystem({axiom,productions:rules})
 l.iterate(rounds)
 const word=l.getString(),segments=[],stack=[]
 let parent=-1,theta=-Math.PI/2,depth=0
 for(const c of word){
  if(c==='[')stack.push([parent,theta,depth])
  if(c===']')[parent,theta,depth]=stack.pop()
  if(c==='+'||c==='-')theta+=(c==='+'?1:-1)*rad*(.8+.4*rand())
  if(c==='F'){
   theta+=(rand()-.5)*.09
   const len=(.88+.24*rand())*Math.pow(.86,stack.length)
   segments.push([parent,round(theta),round(len),stack.length,depth++])
   parent=segments.length-1
  }
 }
 check(segments.length&&segments.length<=6000,'Use 1 to 6000 segments')
 return {data:{segments},stats:{symbols:word.length,segments:segments.length,levels:1+Math.max(...segments.map(s=>s[4]))}}
}
async function chain(base,{root=[0,0],lengths=[120,96],limits,targets,fps=24}){
 const {Bone2D,Chain2D,V2}=await import('./vendor/fullik/solver.js')
 range(fps,1,60,true)
 check(tuple(root,2)&&Array.isArray(lengths)&&lengths.length>=2&&lengths.length<=12,'Use root [x,y] and 2–12 lengths')
 lengths.forEach(x=>range(x,1,5000))
 limits??=lengths.slice(1).map(()=>[160,160])
 check(Array.isArray(limits)&&limits.length===lengths.length-1&&limits.every(p=>tuple(p,2)&&p.every(x=>x>=0&&x<=180)),'Use [negative,positive] degrees per joint')
 check(Array.isArray(targets)&&targets.length>0&&targets.length<=512&&targets.every((r,i)=>tuple(r,3)&&(i?r[0]>targets[i-1][0]:r[0]===0)),'Use increasing [seconds,x,y] targets starting at zero')
 const duration=targets.at(-1)[0],steps=Math.ceil(duration*fps)
 check(steps<=8191,'Use at most 8192 samples per clip')
 const c=new Chain2D(),frames=[]
 c.solveDistanceThreshold=.001;c.minIterationChange=.0001;c.maxIteration=56
 c.addBone(new Bone2D(new V2(...root),new V2(root[0]+lengths[0],root[1])))
 for(let j=1;j<lengths.length;j++)c.addConsecutiveBone(new V2(1,limits[j-1][1]>=limits[j-1][0]?.7:-.7),lengths[j],...limits[j-1])
 const reach=lengths.reduce((x,y)=>x+y),minReach=Math.max(0,2*Math.max(...lengths)-reach)
 let idx=1,unreachable=0,maxLengthError=0,maxTipError=0,maxStepDegrees=0,misses=0
 for(let i=0;i<=steps;i++){
  const t=Math.min(duration,i/fps)
  while(idx<targets.length-1&&targets[idx][0]<t)idx++
  const a=targets[idx-1],b=targets[idx]||a,u=(t-a[0])/(b[0]-a[0]||1),x=a[1]+u*(b[1]-a[1]),y=a[2]+u*(b[2]-a[2])
  const distance=Math.hypot(x-root[0],y-root[1])
  if(distance>reach+1e-6||distance<minReach-1e-6)unreachable++
  c.solveForTarget(new V2(x,y))
  let px=root[0],py=root[1],prev=0
  const row=[t]
  for(const [j,bone] of c.bones.entries()){
   const dx=bone.end.x-bone.start.x,dy=bone.end.y-bone.start.y
   const delta=Math.atan2(dy,dx)-prev
   let angle=Math.atan2(Math.sin(delta),Math.cos(delta))
   if(j===0&&i){
    const last=frames[i-1][1]
    angle=last+Math.atan2(Math.sin(angle-last),Math.cos(angle-last))
   }
   if(j>0)angle=Math.min(limits[j-1][1]*Math.PI/180,Math.max(-limits[j-1][0]*Math.PI/180,angle))
   check(Number.isFinite(angle),'Unstable solve')
   if(i)maxStepDegrees=Math.max(maxStepDegrees,Math.abs(angle-frames[i-1][j+1])*180/Math.PI)
   row.push(angle);prev+=angle
   px+=lengths[j]*Math.cos(prev);py+=lengths[j]*Math.sin(prev)
   maxLengthError=Math.max(maxLengthError,Math.abs(Math.hypot(dx,dy)-lengths[j]))
  }
  frames.push(row)
  const miss=Math.hypot(px-x,py-y)
  maxTipError=Math.max(maxTipError,miss)
  if(miss>1)misses++
 }
 return {data:{root,lengths,frames},stats:{samples:frames.length,duration,unreachable,missesOverOne:misses,maxTipError:round(maxTipError),maxLengthError:round(maxLengthError),maxStepDegrees:round(maxStepDegrees)}}
}
const compilers={trace_outline:outline,terrain_mesh:terrain,branch_growth:growth,solve_chain:chain}
export async function buildGeometry(base,kind,{name,...input}){
 check(Object.hasOwn(compilers,kind),'Unknown geometry')
 check(typeof name==='string'&&/^[A-Za-z0-9][\w-]{0,50}$/.test(name),'Use a short asset name')
 goodName(name,'picture')
 const dir=assets(base),file=name+'.geo.json',dest=path.join(dir,file)
 const {stats,data}=await compilers[kind](base,input)
 const doc={format:'vision-geometry-1',kind,input,stats,data}
 const raw=JSON.stringify(doc),bytes=Buffer.byteLength(raw)
 check(bytes<=4e6,'Geometry exceeds 4 MB. Reduce detail')
 let reused=false
 try{fs.writeFileSync(dest,raw,{flag:'wx'})}
 catch(e){
  if(e.code!=='EEXIST')throw e
  const st=fs.lstatSync(dest)
  check(st.isFile()&&st.size===bytes&&fs.readFileSync(dest,'utf8')===raw,'Asset exists. Choose a new name')
  reused=true
 }
 return {kind,bytes,reused,stats,pictures:{[name]:{geometry:'assets/'+file}},act:{picture:name,set:{wave:0,relief:0}}}
}
