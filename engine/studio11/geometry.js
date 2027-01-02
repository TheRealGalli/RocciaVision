// Local surfaces in metres. Order along a section, then along the path,
// gives the outward counterclockwise winding on every connected strip.
import {types} from 'node:util'

const TAU=2*Math.PI, maxVertices=65536, maxTriangles=131072
const fields={
  box:['size','round','bevelSegments'],
  cylinder:['radius','height','segments','round','bevelSegments'],
  ring:['radius','innerRadius','height','segments','round','bevelSegments'],
  sphere:['radius','segments'], sweep:['points','radius','segments','closed'],
  mesh:['positions','indices','normals']
}
function need(ok,msg) {
  if (!ok) throw TypeError('geometry: '+msg)
}
function data(obj,key) {
  const d=Object.getOwnPropertyDescriptor(obj,key)
  need(d?.enumerable && Object.hasOwn(d,'value') && d.value!==undefined,'expected JSON data')
  return d.value
}
function descriptor(raw) {
  need(raw && typeof raw==='object' && !types.isProxy(raw) &&
    [Object.prototype,null].includes(Object.getPrototypeOf(raw)),'expected a mesh descriptor')
  const type=data(raw,'type')
  need(typeof type==='string' && Object.hasOwn(fields,type),'unknown mesh type')
  const out={type}
  for(const key of Reflect.ownKeys(raw)){
    if(key==='type') continue
    need(fields[type].includes(key),'unexpected field for '+type)
    out[key]=data(raw,key)
  }
  return out
}
function array(a,lo,hi,label) {
  need(!types.isProxy(a) && Array.isArray(a) && Object.getPrototypeOf(a)===Array.prototype &&
    a.length>=lo && a.length<=hi && Reflect.ownKeys(a).length===a.length+1,'invalid '+label+' length')
  for(let i=0;i<a.length;i++) data(a,i)
  return a
}
function scalar(x,label,lo=1e-8,hi=1e6) {
  need(Number.isFinite(x) && x>=lo && x<=hi,label+' outside '+lo+'..'+hi)
  return x
}
function integer(x,lo,hi,label) {
  need(Number.isInteger(x) && x>=lo && x<=hi,'expected integer '+label+' in '+lo+'..'+hi)
  return x
}
function capacity(vertices,triangles) {
  need(vertices<=maxVertices && triangles<=maxTriangles,'reduce tessellation or path length')
}
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const sum=(a,b,k=1)=>[a[0]+k*b[0],a[1]+k*b[1],a[2]+k*b[2]]
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const length=a=>Math.hypot(a[0],a[1],a[2])
function unit(a) {
  const n=length(a)
  need(Number.isFinite(n) && n>0,'zero normal or undefined tangent')
  return [a[0]/n,a[1]/n,a[2]/n]
}
const mesh=()=>({positions:[],indices:[],normals:[]})
function vertex(m,p,n) {
  m.positions.push(...p)
  m.normals.push(...n)
  return m.positions.length/3-1
}
function strip(m,a,b,N) {
  for(let i=0;i<N;i++){
    const j=(i+1)%N
    if(a.length>1)m.indices.push(a[i],a[j],b[j%b.length])
    if(b.length>1)m.indices.push(a[i%a.length],b[j],b[i])
  }
}
function bevel(d,limit) {
  const r=scalar(d.round===undefined?0:d.round,'round',0)
  need(r<limit,'round must leave room for the flat faces')
  const steps=integer(d.bevelSegments===undefined?3:d.bevelSegments,1,16,'bevelSegments')
  return {r,steps}
}

// Subdivide each face only inside the edge bands, projecting the boundary
// onto the radius-r offset of the core. Adjacent faces share sample positions.
function box(d) {
  const half=array(d.size,3,3,'size').map(x=>scalar(x,'size')/2)
  const {r,steps}=bevel(d,Math.min(...half))
  const axes=half.map(h=>{
    if(!r)return [-h,h]
    const end=Array.from({length:steps+1},(_,i)=>i===steps?h:h-r+r*i/steps)
    return [...end.map(x=>-x).reverse(),...end]
  })
  const m=mesh(), width=axes[0].length
  capacity(6*width*width,12*(width-1)**2)
  for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
    const u=(axis+1)%3,v=(axis+2)%3
    for(let j=0;j<width;j++)for(let i=0;i<width;i++){
      const p=[0,0,0],n=[0,0,0]
      p[axis]=sign*half[axis]
      p[u]=axes[u][i];p[v]=sign*axes[v][j]
      n[axis]=sign
      let k
      if(r){
        const c=p.map((x,h)=>Math.sign(x)*Math.min(Math.abs(x),half[h]-r))
        const normal=unit(sub(p,c))
        k=vertex(m,sum(c,normal,r),normal)
      }else k=vertex(m,p,n)
      if(i && j)m.indices.push(k-width-1,k-width,k,k-width-1,k,k-1)
    }
  }
  return m
}

// Profile order runs from the bottom outwards, up the outer wall and
// back towards the axis. Sharp edges use independent rings and normals.
function lathe(d,N) {
  const m=mesh(),R=scalar(d.radius,'radius')
  let previous
  function section(rho,y,radial,vertical,start=false) {
    const row=[]
    if(rho===0)row.push(vertex(m,[0,y,0],[0,vertical,0]))
    else for(let i=0;i<N;i++){
      const a=i*TAU/N,x=Math.cos(a),z=-Math.sin(a)
      row.push(vertex(m,[x*rho,y,z*rho],[x*radial,vertical,z*radial]))
    }
    if(previous && !start)strip(m,previous,row,N)
    previous=row
  }
  if(d.type==='sphere'){
    const bands=Math.max(2,Math.ceil(N/2))
    capacity(N*(bands-1)+2,2*N*(bands-1))
    section(0,-R,0,-1)
    for(let i=1;i<bands;i++){
      const a=Math.PI*(i/bands-.5),x=Math.cos(a),y=Math.sin(a)
      section(R*x,R*y,x,y)
    }
    section(0,R,0,1)
    return m
  }
  const h=scalar(d.height,'height')/2
  const inner=d.type==='ring'?scalar(d.innerRadius,'innerRadius'):0
  need(inner<R,'innerRadius must be smaller than radius')
  const {r,steps}=bevel(d,inner?Math.min(h,(R-inner)/2):Math.min(h,R))
  const rows=(inner?4:2)*(r?steps+1:2)
  capacity(rows*N+2,2*rows*N)
  function corner(center,y,quadrant){
    const axes=[[1,0],[0,1],[-1,0],[0,-1],[1,0]]
    const end=r?steps:1
    for(let k=0;k<=end;k++){
      const a=(quadrant+k/end)*Math.PI/2
      const [x,t]=k===0?axes[quadrant]:k===end?axes[quadrant+1]:[Math.cos(a),Math.sin(a)]
      section(center+r*x,y+r*t,x,t,!r && k===1)
    }
  }
  section(inner?inner+r:0,-h,0,-1)
  const bottom=previous
  corner(R-r,-h+r,3)
  corner(R-r,h-r,0)
  if(inner){
    corner(inner+r,h-r,1)
    // The last quarter ends on the original lower rim. Use the existing
    // ring for the seam rather than duplicating the final row.
    if(r){
      for(let k=0;k<steps;k++){
        const a=(2+k/steps)*Math.PI/2
        const x=k?Math.cos(a):-1,t=k?Math.sin(a):0
        section(inner+r+r*x,-h+r+r*t,x,t)
      }
      strip(m,previous,bottom,N)
    }else section(inner,-h,-1,0)
  }else section(0,h,0,1)
  return m
}

// Minimal rotation from tangent a to b. Each leg goes through the segment
// direction, keeping the denominator away from zero even on tight curves.
function carry(u,a,b) {
  const k=cross(a,b),v=cross(k,u)
  const moved=sum(sum(u,v),cross(k,v),1/(1+dot(a,b)))
  return unit(sum(moved,b,-dot(moved,b)))
}
function sweep(d,N) {
  const R=scalar(d.radius,'radius')
  need(d.closed===undefined || typeof d.closed==='boolean','closed must be boolean')
  const closed=d.closed===true
  const points=array(d.points,closed?3:2,4096,'points')
  for(const p of points)for(const x of array(p,3,3,'point'))scalar(x,'point',-1e6)
  const n=points.length-Number(closed && points.at(-1).every((x,i)=>x===points[0][i]))
  need(!closed || n>=3,'closed sweep requires three distinct points')
  const segments=closed?n:n-1
  capacity(n*N+(closed?0:2*(N+1)),2*n*N)
  const dirs=[],dist=[0],T=[],U=[]
  for(let i=0;i<segments;i++){
    const v=sub(points[(i+1)%n],points[i]),len=length(v)
    need(len>=1e-8,'repeated sweep point or short segment')
    dirs.push(unit(v))
    dist.push(dist[i]+len)
  }
  for(let i=0;i<n;i++){
    const left=dirs[(i+n-1)%n]??dirs[0],right=dirs[i]??dirs[n-2]
    const axis=sum(left,right)
    need(length(axis)>1e-7,'sweep reverses direction at point '+i)
    T.push(unit(axis))
  }
  const abs=T[0].map(Math.abs),seed=[0,0,0]
  seed[abs.indexOf(Math.min(...abs))]=1
  U.push(unit(cross(T[0],seed)))
  for(let i=0;i<segments;i++)
    U.push(carry(carry(U[i],T[i],dirs[i]),dirs[i],T[(i+1)%n]))
  // The transported normal may return rotated after a non-planar loop.
  // Spread the shortest correction by arc length around the entire curve.
  const roll=closed?Math.atan2(dot(T[0],cross(U[n],U[0])),dot(U[n],U[0])):0
  const m=mesh(),rings=[]
  for(let i=0;i<n;i++){
    const row=[],u=U[i],v=cross(T[i],u)
    for(let j=0;j<N;j++){
      const a=TAU*j/N+roll*dist[i]/dist[segments]
      const normal=sum(u.map(x=>x*Math.cos(a)),v,Math.sin(a))
      row.push(vertex(m,sum(points[i],normal,R),normal))
    }
    rings.push(row)
    if(i)strip(m,rings[i-1],row,N)
  }
  if(closed)strip(m,rings[n-1],rings[0],N)
  else for(const i of [0,n-1]){
    const normal=i?T[i]:T[i].map(x=>-x)
    const center=vertex(m,points[i],normal)
    const cap=rings[i].map(k=>vertex(m,m.positions.slice(3*k,3*k+3),normal))
    if(i) strip(m,cap,[center],N)
    else strip(m,[center],cap,N)
  }
  return m
}

function face(p,i,j,k) {
  const a=3*i,b=3*j,c=3*k
  return cross([p[b]-p[a],p[b+1]-p[a+1],p[b+2]-p[a+2]],
    [p[c]-p[a],p[c+1]-p[a+1],p[c+2]-p[a+2]])
}
function explicit(d) {
  const p=array(d.positions,9,maxVertices*3,'positions')
  const ids=array(d.indices,3,maxTriangles*3,'indices')
  need(p.length%3===0 && ids.length%3===0,'expected complete vertices and triangles')
  for(const x of p)scalar(x,'position',-1e6)
  for(const i of ids)integer(i,0,p.length/3-1,'index')
  const normals=d.normals===undefined?Array(p.length).fill(0):
    array(d.normals,p.length,p.length,'normals').map(x=>scalar(x,'normal',-1e6))
  for(let i=0;i<ids.length;i+=3){
    const vector=face(p,ids[i],ids[i+1],ids[i+2])
    need(length(vector)>0,'degenerate triangle '+i/3)
    if(d.normals===undefined){
      for(let j=i;j<i+3;j++)for(let k=0;k<3;k++)normals[3*ids[j]+k]+=vector[k]
    }
  }
  for(let i=0;i<normals.length;i+=3){
    const n=unit(normals.slice(i,i+3))
    normals[i]=n[0]; normals[i+1]=n[1]; normals[i+2]=n[2]
  }
  return {positions:p.slice(),indices:ids.slice(),normals}
}

export function makeMesh(desc) {
  const d=descriptor(desc)
  if(d.type==='mesh')return explicit(d)
  const N=integer(d.segments===undefined?(d.type==='sweep'?12:32):d.segments,3,256,'segments')
  const m=d.type==='box'?box(d):d.type==='sweep'?sweep(d,N):lathe(d,N)
  const {positions:p,indices:idx,normals:n}=m
  // Local folds arise when a bend is too short for the tube diameter.
  // Do not silently return back-facing panels or collapsed bevels.
  for(let i=0;i<idx.length;i+=3){
    const a=idx[i],b=idx[i+1],c=idx[i+2],f=face(p,a,b,c)
    const facing=f[0]*(n[3*a]+n[3*b]+n[3*c])+f[1]*(n[3*a+1]+n[3*b+1]+n[3*c+1])+
      f[2]*(n[3*a+2]+n[3*b+2]+n[3*c+2])
    need(facing>0,d.type==='sweep'?'folded sweep, reduce radius or smooth the path':'collapsed geometry')
  }
  return m
}

export const example={type:'sweep',points:[[0,.32,0],[.4,.28,.1],[.48,0,-.04],
  [.36,-.22,.12],[-.34,-.24,0],[-.46,.06,-.18],[-.3,.28,.1]],closed:true,radius:.042,segments:16}

export function run(input) {
  const {positions:p,indices:ids}=makeMesh(input)
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
  let area=0
  for(let i=0;i<p.length;i++){
    min[i%3]=Math.min(min[i%3],p[i])
    max[i%3]=Math.max(max[i%3],p[i])
  }
  for(let i=0;i<ids.length;i+=3)area+=length(face(p,ids[i],ids[i+1],ids[i+2]))/2
  return {type:input.type,vertices:p.length/3,triangles:ids.length/3,bounds:{min,max},area}
}
