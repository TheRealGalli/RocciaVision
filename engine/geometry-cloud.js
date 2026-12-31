// Convert compiled geometry directly, before any camera projection.
// Image coordinates are y down. Cloud coordinates are y up, z towards the eye.
import fs from 'node:fs'
import {branchesAt,poseAt,validateGeometry} from './core/geometry-player.js'

function check(ok,msg){if(!ok)throw Error('geometryCloud: '+msg)}
const {abs,min,max,hypot,sin,cos,PI}=Math

function bounds(){
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
 return {
  include(x,y,z){
   lo[0]=min(lo[0],x);lo[1]=min(lo[1],y);lo[2]=min(lo[2],z)
   hi[0]=max(hi[0],x);hi[1]=max(hi[1],y);hi[2]=max(hi[2],z)
  },
  center:()=>lo.map((x,i)=>(x+hi[i])/2),
  side:()=>max(...lo.map((x,i)=>hi[i]-x))
 }
}

// The perimeter is exact. A sweep between vertex heights triangulates the
// front and back faces with an even-odd fill, preserving interior openings.
function extrude(rings,triangle){
 const box=bounds(),events=new Map()
 for(const ring of rings)for(const [x,y] of ring)box.include(x,-y,0)
 const h=box.side()*.035
 check(h>0,'empty contour')
 function event(y,edge){
  if(!events.has(y))events.set(y,[])
  events.get(y).push(edge)
 }
 for(const [id,ring] of rings.entries()){
  let area=0
  for(let i=1;i<ring.length;i++)area+=ring[i][0]*ring[i-1][1]-ring[i][1]*ring[i-1][0]
  check(area!==0&&ring[0][0]===ring.at(-1)[0]&&ring[0][1]===ring.at(-1)[1],'expected closed rings')
  const flip=(area<0)!==(id>0)
  for(let i=1;i<ring.length;i++){
   const [x,y]=ring[i-1],[u,v]=ring[i]
   const a=[x,-y,-h],b=[u,-v,-h],c=[u,-v,h],d=[x,-y,h]
   triangle(a,b,c,id,flip);triangle(a,c,d,id,flip)
   if(y!==v){
    const edge=Y=>x+(u-x)*((Y+y)/(y-v))
    event(-y,edge);event(-v,edge)
   }
  }
 }
 const levels=[...events.keys()].sort((a,b)=>a-b),active=new Set()
 let work=0
 for(let i=1;i<levels.length;i++){
  const y=levels[i-1],v=levels[i]
  for(const edge of events.get(y))if(!active.delete(edge))active.add(edge)
  work+=active.size
  check(work<=160000&&active.size%2===0,'contour too complex, increase trace tolerance')
  const mid=(y+v)/2,edges=[...active].sort((a,b)=>a(mid)-b(mid))
  for(let j=0;j<edges.length;j+=2){
   const left=edges[j],right=edges[j+1]
   for(const z of [-h,h]){
    const a=[left(y),y,z],b=[right(y),y,z],c=[right(v),v,z],d=[left(v),v,z]
    triangle(a,b,c,0,z<0);triangle(a,c,d,0,z<0)
   }
  }
 }
}

export function geometryCloud(file,n,time=0){
 check(Number.isInteger(n)&&n>=1&&n<=2000000,'expected 1 to 2000000 samples')
 check(Number.isFinite(time)&&time>=0,'invalid time')
 const stat=fs.statSync(file)
 check(stat.isFile()&&stat.size<=4e6,'expected a local geometry asset up to 4 MB')
 const doc=JSON.parse(fs.readFileSync(file,'utf8'))
 validateGeometry(doc)
 const {kind,data}=doc,box=bounds(),primitives=[],cdf=[]
 let total=0
 function add(area,p){
  primitives.push(p);cdf.push(total+=area)
 }
 function triangle(a,b,c,id,flip=false){
  const [x,y,z]=a,u=b[0]-x,v=b[1]-y,w=b[2]-z,s=c[0]-x,t=c[1]-y,r=c[2]-z
  const i=v*r-w*t,j=w*s-u*r,k=u*t-v*s,len=hypot(i,j,k)
  if(!len)return
  const f=(flip?-1:1)/len
  box.include(...a);box.include(...b);box.include(...c)
  add(len/2,[x,y,z,u,v,w,s,t,r,i*f,j*f,k*f,id])
 }
 const tubes=kind==='branch_growth'||kind==='solve_chain'
 if(kind==='terrain_mesh'){
  const {v,t,n:grid}=data,points=v.map(([x,z,y])=>[x/(grid-1),y,z/(grid-1)])
  for(let i=0;i<t.length;i+=3){
   const a=points[t[i]],b=points[t[i+1]],c=points[t[i+2]]
   const up=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2])
   check(up!==0,'degenerate terrain triangle')
   triangle(a,b,c,0,up<0)
  }
 }else if(kind==='trace_outline'){
  check(data.rings.reduce((n,r)=>n+r.length,0)<=25000,'too many ring points')
  extrude(data.rings,triangle)
 }else{
  const tree=kind==='branch_growth'
  const points=tree?null:poseAt(data,time)
  const lines=tree?branchesAt(data.segments,0,0,0):points.slice(1).map((p,i)=>[...points[i],...p])
  const xy=bounds()
  for(const [x,y,X,Y] of lines){xy.include(x,y,0);xy.include(X,Y,0)}
  // Retain every original centreline, assigning a cylindrical skin to each segment.
  for(const [id,[x,y,X,Y,order,life]] of lines.entries()){
   const u=X-x,v=y-Y,len=hypot(u,v)
   if(!len)continue
   const radius=xy.side()*(tree?.0015+.009*life/(order+1):.024)
   const dx=-v/len,dy=u/len
   for(const [a,b] of [[x,-y],[X,-Y]])for(const r of [-radius,radius])box.include(a+dx*r,b+dy*r,r)
   add(2*PI*radius*len,[x,-y,u,v,radius,dx,dy,id])
  }
 }
 check(total>0&&Number.isFinite(total)&&box.side()>1e-12,'empty geometry')
 const [cx,cy,cz]=box.center(),scale=900/box.side(),out=new Float32Array(n*12)
 // Systematic area sampling with a deterministic 2-D low discrepancy sequence.
 // Insert into shuffled order so taking just a prefix still covers the full object.
 let seed=42,j=0
 for(let index=0;index<n;index++){
  const at=(index+.5)/n*total
  while(j<cdf.length-1&&cdf[j]<=at)j++
  const U=.5+(index+1)*.7548776662466927,V=.5+(index+1)*.5698402909980532
  let a=U-Math.floor(U),b=V-Math.floor(V)
  let x,y,z,nx,ny,nz,id
  const p=primitives[j]
  if(tubes){
   // Base XY, axis XY, radius, perpendicular XY and part.
   const angle=2*PI*b,c=cos(angle),r=p[4]
   nx=p[5]*c;ny=p[6]*c;nz=sin(angle)
   x=p[0]+a*p[2]+r*nx;y=p[1]+a*p[3]+r*ny;z=r*nz;id=p[7]
  }else{
   if(a+b>1){a=1-a;b=1-b}
   // Vertex, two edge vectors, normal and part.
   x=p[0]+a*p[3]+b*p[6];y=p[1]+a*p[4]+b*p[7];z=p[2]+a*p[5]+b*p[8]
   nx=p[9];ny=p[10];nz=p[11];id=p[12]
  }
  seed=(Math.imul(seed,1664525)+1013904223)>>>0
  const o=Math.floor(seed/4294967296*(index+1))*12
  if(o!==12*index)out.copyWithin(12*index,o,o+12)
  out[o]=(x-cx)*scale;out[o+1]=(y-cy)*scale;out[o+2]=(z-cz)*scale
  out[o+3]=.28+.72*max(0,-.48*nx+.72*ny+.50*nz)
  out[o+4]=nx;out[o+5]=ny;out[o+6]=nz
  out[o+7]=kind==='solve_chain'?.7:.08
  const tint=kind==='terrain_mesh'?.43+.57*y:.94
  out[o+8]=.84*tint;out[o+9]=.92*tint;out[o+10]=tint;out[o+11]=id
 }
 return out
}
