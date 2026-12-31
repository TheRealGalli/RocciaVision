// Sweep elliptic sections along an open interpolating curve. Each interval
// owns a part ID, even if it takes several parametric patches to follow a bend.
import {fn} from './formula.js'

const check=(ok,message)=>{if(!ok)throw Error('profile_path: '+message)}
const add=(a,b)=>a.map((v,i)=>v+b[i])
const sub=(a,b)=>a.map((v,i)=>v-b[i])
const mul=(a,k)=>a.map(v=>v*k)
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
const len=a=>Math.hypot(...a)
const normal=a=>mul(a,1/len(a))
const perpendicular=(a,t)=>sub(a,mul(t,dot(a,t)))
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const angle=(a,b)=>Math.acos(Math.max(-1,Math.min(1,dot(a,b))))
const xyz=v=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6)

// Minimal rotation from tangent a to b. Unlike a Frenet frame this works
// through straight spans and inflections without a sign reversal.
function transport(x,a,b){
 const s=1+dot(a,b)
 check(s>1e-6,'reverse tangent, add control points')
 return normal(sub(x,mul(add(a,b),dot(x,b)/s)))
}
function hermite(p,q,a,b){
 const d=sub(q,p)
 return [p,a,sub(mul(d,3),add(mul(a,2),b)),sub(add(a,b),mul(d,2))]
}
const at=([p,a,b,c],t)=>add(p,mul(add(a,mul(add(b,mul(c,t)),t)),t))
function sample(curve,t){
 const [,a,b,c]=curve,center=at(curve,t)
 const velocity=add(a,mul(add(mul(b,2),mul(c,3*t)),t))
 const speed=len(velocity)
 check(speed>1e-9,'stationary centre, add control points')
 const tangent=normal(velocity)
 const derivative=mul(perpendicular(add(mul(b,2),mul(c,6*t)),tangent),1/speed)
 return {center,velocity,tangent,derivative}
}
function polynomial([p,a,b,c],k){
 return '('+p[k]+'+u*('+a[k]+'+u*('+b[k]+'+u*'+c[k]+')))'
}
function axes(s,x){
 const {tangent:t,derivative:d}=s
 const y=cross(t,x)
 return {...s,x,y,dx:mul(t,-dot(x,d)),dy:mul(t,-dot(y,d))}
}
function patch(start,end,j,m,r0,r1,metrics){
 const dt=1/m
 const curve=(key,slope)=>hermite(start[key],end[key],mul(start[slope],dt),mul(end[slope],dt))
 const p=curve('center','velocity'),x=curve('x','dx'),y=curve('y','dy')
 // Interpolating the section frame is approximate. Measure its departure
 // from orthonormality and from the normal plane between the native knots.
 for(let k=1;k<8;k++){
  const u=k/8,t=sample(p,u).tangent,a=at(x,u),b=at(y,u)
  check(dot(cross(a,b),t)>0,'section folded over, spread the control points')
  metrics.maxAxisError=Math.max(metrics.maxAxisError,Math.abs(len(a)-1),Math.abs(len(b)-1))
  metrics.maxDot=Math.max(metrics.maxDot,Math.abs(dot(a,t)),Math.abs(dot(b,t)),Math.abs(dot(a,b)))
 }
 const radius=k=>'('+r0[k]+'+smooth(0,1,('+j+'+u)/'+m+')*('+(r1[k]-r0[k])+'))'
 return [0,1,2].map(k=>polynomial(p,k)+'+'+polynomial(x,k)+'*'+radius(0)+'*cos(tau*v)+'+
    polynomial(y,k)+'*'+radius(1)+'*sin(tau*v)')
}

// Use the same vertex lattice, expressions and coordinate convention as
// parametricCloud.measure, including the caps. Pivots must not depend on LOD.
function bounds({grid,parametric},unit){
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
 for(const surface of parametric)for(const [k,s] of surface.position.entries()){
  check(s.length<=512,'formula exceeds native limit')
  const f=fn(s,['u','v'])
  for(let i=0;i<=grid;i++)for(let j=0;j<=grid;j++){
   const v=f(i/grid,j/grid)
   lo[k]=Math.min(lo[k],v)
   hi[k]=Math.max(hi[k],v)
  }
 }
 const extent=Math.max(...sub(hi,lo))
 check(Number.isFinite(extent)&&extent>1e-9,'invalid bounds')
 return {center:mul(add(lo,hi),.5),scale:900/extent,unit}
}

export function profilePath(input){
 check(input&&typeof input==='object'&&!Array.isArray(input),'expected an object')
 for(const k of Object.keys(input))check(['points','radii','firstPart','unit','color','metal','up','caps'].includes(k),'unknown key '+k)
 const {points,firstPart=0,unit='unit',color='#eeeeee',metal=.35,up,caps=true}=input
 check(Array.isArray(points)&&points.length>=2&&points.length<=33&&points.every(xyz),'expected 2..33 XYZ points')
 const n=points.length-1
 check(Number.isInteger(firstPart)&&firstPart>=0&&firstPart+n-1<=0xffffff,'invalid firstPart')
 check(typeof unit==='string'&&/^[A-Za-z]{1,12}$/.test(unit),'invalid unit')
 check(typeof color==='string'&&/^#[a-fA-F0-9]{6}$/.test(color),'expected color #RRGGBB')
 check(Number.isFinite(metal)&&metal>=0&&metal<=1,'metal must be 0..1')
 check(typeof caps==='boolean','caps must be boolean')
 const {radii=points.map(()=>1)}=input
 check(Array.isArray(radii)&&radii.length===points.length,'one radius or radius pair per point')
 const rs=radii.map(r=>{
  const pair=Array.isArray(r)?r:[r,r]
  check(pair.length===2&&pair.every(t=>Number.isFinite(t)&&t>=1e-6&&t<=1e6),'expected positive radii in [0.000001,1000000]')
  return [...pair]
 })
 const chords=points.slice(1).map((p,i)=>sub(p,points[i]))
 check(chords.every(d=>len(d)>1e-7),'consecutive points too close')
 check(len(sub(points[0],points[n]))>1e-7,'expected an open path')
 const dirs=chords.map(normal)
 const tangents=points.map((_,i)=>{
  if(i===0)return dirs[0]
  if(i===n)return dirs[n-1]
  const sum=add(dirs[i-1],dirs[i])
  check(len(sum)>1e-4,'reverse tangent, add control points')
  return normal(sum)
 })
 const t=tangents[0]
 const basis=up===undefined?[[1,0,0],[0,1,0],[0,0,1]].sort((a,b)=>Math.abs(dot(a,t))-Math.abs(dot(b,t)))[0]:up
 check(xyz(basis)&&len(basis)>0&&len(perpendicular(normal(basis),t))>1e-6,'up must be transverse to the first tangent')
 let x=normal(perpendicular(basis,t))
 const source={grid:16,parametric:[]},warnings=[],frames=[],metrics={maxAxisError:0,maxDot:0}
 function surface(i,position,flip){
  source.parametric.push({part:firstPart+i,position,flip,color,metal})
 }
 function cap(i,flip){
  const [a,b]=rs[i],{x,y}=frames[i]
  surface(i===0?0:n-1,points[i].map((p,k)=>p+'+u*('+(a*x[k])+'*cos(tau*v)+'+(b*y[k])+'*sin(tau*v))'),flip)
 }
 // Reserve one patch for every span. Give additional patches to the
 // largest angular changes, respecting the native 64 surface ceiling.
 const turns=dirs.map((d,i)=>angle(d,tangents[i])+angle(d,tangents[i+1]))
 const steps=turns.map(()=>1)
 for(let left=64-(caps?2:0)-n;left>0;left--){
  const scores=turns.map((v,i)=>v/steps[i])
  const worst=Math.max(...scores)
  if(worst<=Math.PI/18)break
  steps[scores.indexOf(worst)]++
 }
 for(let i=0;i<n;i++){
  const h=len(chords[i]),m=steps[i]
  const c=hermite(points[i],points[i+1],mul(tangents[i],h),mul(tangents[i+1],h))
  let a=axes(sample(c,0),x)
  frames.push(a)
  const radius=t=>rs[i].map((r,j)=>r+(rs[i+1][j]-r)*t*t*(3-2*t))
  // Check for a tube folding back into a tight bend. This is a local
  // curvature bound, not a test of collisions between distant intervals.
  let risk=false
  for(let j=0;j<=8*m;j++){
   const s=sample(c,j/(8*m))
   if(len(s.derivative)*Math.max(...radius(j/(8*m)))>=len(s.velocity))risk=true
  }
  if(risk)warnings.push('Part '+(firstPart+i)+': tight bend, reduce radii or move control points')
  for(let j=0;j<m;j++){
   const b=sample(c,(j+1)/m)
   x=transport(x,a.tangent,b.tangent)
   const next=axes(b,x)
   surface(i,patch(a,next,j,m,rs[i],rs[i+1],metrics),true)
   a=next
  }
  if(i===n-1)frames.push(a)
 }
 if(metrics.maxAxisError>.01||metrics.maxDot>.02)
  warnings.push('Section frame drift, soften bends or split the path')
 if(caps){cap(0,true);cap(n,false)}
 const frame=bounds(source,unit)
 const joints=points.map((p,i)=>({
  point:[...p],pivot:mul(sub(p,frame.center),frame.scale),tangent:tangents[i],axis:frames[i].x,
  ...(i>0?{incoming:firstPart+i-1}:{}),...(i<n?{outgoing:firstPart+i}:{})
 }))
 const motion=joints.slice(0,n).map(({pivot,outgoing:id},i)=>({
  name:'span'+id,firstPart:id,...(i?{parent:'span'+(id-1)}:{}),pivot:[...pivot],rotate:[0,0,0]
 }))
 return {source,motion,joints,frame,warnings,metrics}
}
