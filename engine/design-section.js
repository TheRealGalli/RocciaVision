// Nominal plane intersections. Coordinates and areas are in the design
// frame, never estimated from the selected RVP prefix.
import {fields,requireDesign as check} from './design-geometry.js'

const {abs,min,max,sqrt,hypot}=Math
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
const chord=(r,t)=>sqrt(max(0,(r-t)*(r+t)))
const disk=(center,radius,innerRadius=0)=>({kind:'disk',center,radius,innerRadius,
 area:Math.PI*(radius-innerRadius)*(radius+innerRadius)})

// Intersect twelve edges, keeping both ends when the edge lies in the
// plane. A convex hull removes duplicate vertices of coplanar faces.
function boxCut(p,k,at,uv){
 const local=at-p.center[k],vertices=[],hits=[]
 const scale=Math.max(...p.size),eps=16*Number.EPSILON*scale
 for(let i=0;i<8;i++){
  const v=[0,0,0]
  for(let j=0;j<3;j++){
   const h=p.size[j]*((i&(1<<j)) ? .5 : -.5)
   for(let q=0;q<3;q++)v[q]+=p.axes[j][q]*h
  }
  v[k]-=local
  if(abs(v[k])<=eps){v[k]=0;hits.push(uv(v))}
  vertices.push(v)
 }
 for(let i=0;i<8;i++)for(let j=1;j<=4;j*=2)if(!(i&j)){
  const a=vertices[i],b=vertices[i|j]
  if(a[k]*b[k]>=0)continue
  const t=a[k]/(a[k]-b[k])
  hits.push(uv(a.map((x,q)=>x+t*(b[q]-x))))
 }
 if(hits.length<3)return
 hits.sort((a,b)=>a[0]-b[0]||a[1]-b[1])
 function chain(points){
  const stack=[]
  for(const p of points){
   while(stack.length>=2&&cross(stack.at(-2),stack.at(-1),p)<=0)stack.pop()
   stack.push(p)
  }
  stack.pop()
  return stack
 }
 const poly=chain(hits).concat(chain(hits.reverse()))
 let area=0
 for(let i=2;i<poly.length;i++)area+=cross(poly[0],poly[i-1],poly[i])/2
 if(area<=0)return
 const origin=uv(p.center)
 return {kind:'polygon',vertices:poly.map(v=>v.map((x,i)=>x+origin[i])),area}
}

// In the cut plane x is along the projected cylinder axis. Each circular
// section contributes a band |y| <= sqrt(r² - (slope*x-offset)²).
// The flat ends clip x. Integrate the circular segment analytically.
function band(radius,slope,offset,left,right){
 if(!radius)return
 if(slope===0){
  if(abs(offset)>=radius)return
  return {radius,interval:[left,right],area:2*(right-left)*chord(radius,offset)}
 }
 const lo=max(left,(offset-radius)/slope),hi=min(right,(offset+radius)/slope)
 if(hi<=lo)return
 const u=max(-radius,min(radius,slope*lo-offset)),v=max(-radius,min(radius,slope*hi-offset))
 const a=chord(radius,u),b=chord(radius,v)
 // Recover the arc angle from its chord. Using the span before subtracting
 // offset avoids cancellation on nearly longitudinal cuts.
 const du=(hi-lo)*slope,dv=a+b?du*(u+v)/(a+b):0
 const d=2*Math.asin(min(1,hypot(du,dv)/(2*radius)))
 const diff=d<.01?d**3*(1/6-d*d/120+d**4/5040):d-Math.sin(d)
 const factor=((a+b)**2+(u-v)**2)/(2*radius**2)
 const area=radius**2*(diff+factor*Math.sin(d))/slope
 return {radius,interval:[lo,hi],area}
}
function cylinderCut(p,k,at,uv){
 const h=p.height/2,d=at-p.center[k],axis=p.axes[1],center=uv(p.center)
 const parallel=hypot(...uv(axis)),slope=abs(axis[k])
 if(parallel<=4*Number.EPSILON)return abs(d)<=h?disk(center,p.radius,p.innerRadius):undefined
 const along=uv(axis).map(v=>v*(axis[k]<0?-1:1)/parallel)
 const offset=parallel*d,left=(-h-slope*d)/parallel,right=(h-slope*d)/parallel
 const outer=band(p.radius,slope,offset,left,right)
 if(!outer)return
 const inner=band(p.innerRadius,slope,offset,left,right)
 const area=outer.area-(inner?.area??0)
 if(area<=0)return
 return {kind:'band',center,along,slope,offset,outer,...(inner?{inner}:{}),area}
}

export function designSection(parts,section,value){
 fields(section,['axis','at'],'section')
 const {axis}=section
 check(typeof axis==='string'&&/^[xyz]$/.test(axis),'section needs axis x, y or z')
 const k='xyz'.indexOf(axis),at=value(section.at,'section.at')
 const uv=v=>v.filter((_,i)=>i!==k)
 const rows=[]
 for(const p of parts){
  let cut
  if(p.size)cut=boxCut(p,k,at,uv)
  else if(p.height)cut=cylinderCut(p,k,at,uv)
  else cut=disk(uv(p.center),chord(p.radius,at-p.center[k]))
  if(cut?.area>0)rows.push({name:p.name,part:p.part,...cut})
 }
 return {axis,at,axes:uv(['x','y','z']),parts:rows,sumArea:rows.reduce((s,p)=>s+p.area,0)}
}
