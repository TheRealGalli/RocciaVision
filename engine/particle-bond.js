import path from 'node:path'
import {inside} from './scenefile.js'
import {readParticles,writeParticleRows} from './particle-pack.js'

const add=(a,b)=>a.map((x,i)=>x+b[i]), sub=(a,b)=>a.map((x,i)=>x-b[i])
const mul=(a,s)=>a.map(x=>x*s), norm=a=>Math.hypot(...a), unit=a=>mul(a,1/(norm(a)||1))
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const mix=(a,b,t)=>add(mul(a,1-t),mul(b,t))
const xyz=(rows,j)=>[rows[j],rows[j+1],rows[j+2]]
const zero=[0,0,0], tau=2*Math.PI
function number(n,lo,hi,label,integer=false){
 if(!Number.isFinite(n)||n<lo||n>hi||(integer&&!Number.isInteger(n)))throw Error(label+' must be '+(integer?'an integer ':'')+'in '+lo+'..'+hi)
 return n
}
function vector(v,label,lo=-1800,hi=1800){
 if(!Array.isArray(v)||v.length!==3)throw Error(label+' needs three numbers')
 return v.map(x=>number(x,lo,hi,label))
}
function frame(d){
 const x=unit(cross(Math.abs(d[1])<.9?[0,1,0]:[1,0,0],d))
 return [x,cross(d,x)]
}
function pose({rotate=zero,scale=1,translate=zero,pivot=zero}){
 const angles=vector(rotate,'rotate',-3600,3600).map(v=>v*tau/360)
 vector(translate,'translate');vector(pivot,'pivot');number(scale,.0001,1000,'scale')
 const [cx,cy,cz]=angles.map(Math.cos),[sx,sy,sz]=angles.map(Math.sin)
 function spin([x,y,z]){
   const h=cx*y-sx*z,k=sx*y+cx*z,u=cy*x+sy*k
   return [cz*u-sz*h,sz*u+cz*h,cy*k-sy*x]
 }
 return {spin,point:p=>add(add(pivot,translate),mul(spin(sub(p,pivot)),scale))}
}
function subject(base,spec,start){
 const {file,part,anchor,count}=spec
 if(typeof file!=='string'||path.isAbsolute(file)||file.split(/[\\/]/).includes('..')||!file.toLowerCase().endsWith('.rvp'))throw Error('Use a project-relative .rvp file')
 if(part!==undefined)number(part,0,0xffffff,'part',true)
 if(count!==undefined)number(count,100,2000000,'count',true)
 const {point,spin}=pose(spec)
 const target=anchor===undefined?undefined:point(vector(anchor,'anchor'))
 const rows=readParticles(inside(base,file,'particle_bond'),count)
 const ids=new Set(),candidates=[]
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
 for(let j=0;j<rows.length;j+=12){
   const id=rows[j+11],p=point(xyz(rows,j))
   if(p.some(v=>Math.abs(v)>900.00001))throw Error(file+' exceeds ±900 after posing. Reduce scale or translation.')
   rows.set(p,j);rows.set(spin(xyz(rows,j+4)),j+4)
   ids.add(id)
   if(part!==undefined&&part!==id)continue
   candidates.push(j)
   for(let k=0;k<3;k++){
     min[k]=Math.min(p[k],min[k]);max[k]=Math.max(p[k],max[k])
   }
 }
 if(!candidates.length)throw Error(file+' has no part '+part+' at this count. Check particle_catalog.')
 const mapping=Object.fromEntries([...ids].sort((a,b)=>a-b).map((id,i)=>[id,i+start]))
 for(let j=11;j<rows.length;j+=12)rows[j]=mapping[rows[j]]
 return {rows,candidates,center:mix(min,max,.5),target,
   info:{file,count:rows.length/12,mapping,firstPart:start,lastPart:start+ids.size-1}}
}
// Snap to a measured grain, then sort its local neighbourhood around the
// common axis. Pair equal azimuths so adjacent strands stay adjacent.
function roots(body,other,fibers,radius,basis){
 const {rows,candidates}=body
 const aim=body.target??other.target??other.center
 function distance(j,p){
   return (rows[j]-p[0])**2+(rows[j+1]-p[1])**2+(rows[j+2]-p[2])**2
 }
 let best=Infinity,index
 for(const j of candidates){
   const d=distance(j,aim)
   if(d<best){best=d;index=j}
 }
 const root=xyz(rows,index)
 body.info.anchor=root
 const nearby=[]
 for(const j of candidates){
   const d=distance(j,root)
   if(d<=radius**2)nearby.push(j)
 }
 // Even a very dense patch is sampled with bounded per-strand work.
 const pool=[]
 const n=Math.min(nearby.length,Math.max(512,fibers*8))
 for(let i=0;i<n;i++)pool.push(nearby[Math.floor(i*nearby.length/n)])
 if(!pool.includes(index))pool[0]=index
 const [x,y]=basis
 const angle=j=>{const p=sub(xyz(rows,j),root);return Math.atan2(dot(p,y),dot(p,x))}
 const around=pool.filter(j=>j!==index).map(j=>[j,angle(j)]).sort((a,b)=>a[1]-b[1])
 return Array.from({length:fibers},(_,i)=>{
   const j=!i||!around.length?index:around[Math.floor((i-.5)*around.length/(fibers-1))][0]
   return rows.subarray(j,j+12)
 })
}
function bridgeRows(A,B,profile,firstPart){
 const {fibers=12,samples=384,radius=18,bend=zero,twist=.5,color}=profile
 number(fibers,1,256,'fibers',true);number(samples,8,8192,'samples',true)
 number(radius,0,900,'radius');number(twist,-16,16,'twist');vector(bend,'bend')
 if(color!==undefined)vector(color,'color',0,1)
 if(A.rows.length/12+B.rows.length/12+fibers*samples>2000000)throw Error('The composite exceeds 2000000 points. Lower input counts, fibers or samples.')
 const axis=sub(B.target??B.center,A.target??A.center)
 const basis=frame(norm(axis)>1e-6?unit(axis):[1,0,0])
 const a=roots(A,B,fibers,radius,basis),b=roots(B,A,fibers,radius,basis)
 if(norm(sub(A.info.anchor,B.info.anchor))<1e-5)throw Error('Coincident anchors. Choose different points or move one model.')
 const out=new Float32Array(fibers*samples*12)
 let longestStep=0
 for(let i=0;i<fibers;i++){
   const src=a[i],dst=b[i],p=xyz(src,0),q=xyz(dst,0)
   const delta=sub(q,p),length=norm(delta),direction=length>1e-6?unit(delta):unit(sub(B.info.anchor,A.info.anchor))
   const [ex,ey]=frame(direction)
   const tangent=g=>{
     const n=xyz(g,4)
     return mul(unit(add(direction,mul(n,dot(n,direction)<0?-.64:.64))),length*.32)
   }
   const c1=add(p,tangent(src)),c2=sub(q,tangent(dst))
   const phase=i*2.399963229728653,spread=radius*Math.sqrt((i+.5)/fibers)
   let previous
   for(let h=0;h<samples;h++){
     const j=(i*samples+h)*12,t=h/(samples-1),s=1-t,weight=16*t*t*s*s
     const angle=phase+tau*twist*t,radial=add(mul(ex,Math.cos(angle)),mul(ey,Math.sin(angle)))
     const curve=add(add(mul(p,s**3),mul(c1,3*s*s*t)),add(mul(c2,3*s*t*t),mul(q,t**3)))
     const position=add(curve,mul(add(bend,mul(radial,spread)),weight))
     if(previous)longestStep=Math.max(longestStep,norm(sub(position,previous)))
     previous=position
     if(!h||h===samples-1)out.set(!h?src:dst,j)
     else{
       out.set(position,j);out.set(radial,j+4)
       for(const k of [3,7,8,9,10]){
         const base=src[k]*s+dst[k]*t
         const mid=k===3?1:k>=8&&color?color[k-8]:base
         out[j+k]=base+(mid-base)*weight
       }
     }
     out[j+11]=firstPart+i
   }
 }
 return {rows:out,info:{firstPart,lastPart:firstPart+fibers-1,fibers,samples,longestStep}}
}
export function particleBond(base,{name,a,b,bridge={}}){
 if(typeof name!=='string'||!/^[a-zA-Z0-9_-]{1,61}$/.test(name))throw Error('Use 1–61 letters, digits, _ or - for the name')
 const A=subject(base,a,0),B=subject(base,b,A.info.lastPart+1)
 const link=bridgeRows(A,B,bridge,B.info.lastPart+1)
 const rows=new Float32Array(A.rows.length+B.rows.length+link.rows.length)
 rows.set(A.rows);rows.set(B.rows,A.rows.length);rows.set(link.rows,A.rows.length+B.rows.length)
 // RVP LODs are prefixes. Mix both solids and every filament deterministically.
 let seed=846763
 for(let i=rows.length/12-1;i>0;i--){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0
   const j=Math.floor(seed/4294967296*(i+1))
   for(let k=0;k<12;k++){
     const z=rows[i*12+k];rows[i*12+k]=rows[j*12+k];rows[j*12+k]=z
   }
 }
 const file='assets/'+name+'.rvp',meta=writeParticleRows(base,file,rows)
 return {...meta,a:A.info,b:B.info,bridge:link.info,
  shot:{source:file,count:Math.min(meta.count,1000000),material:'original',effect:'still'}}
}
