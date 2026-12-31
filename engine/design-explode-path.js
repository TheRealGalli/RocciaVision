// Pure translation with constant orientation. Intersect the open intervals
// of projection overlap on all separating axes, rather than sampling poses.
import {boxWindow} from './core/box-sweep.js'
import {axialWindow,excludeBore} from './design-axial-path.js'
import {sphereBoxWindow} from './design-sweep.js'
import {basis,dot,sub,support} from './design-geometry.js'

const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const sphere=p=>!p.size&&!p.height

function sweep(a,b,k,travel,tol){
 if(sphere(a)&&b.size||sphere(b)&&a.size){
   const window=sphere(a)?sphereBoxWindow(a,b,k,-travel,tol):sphereBoxWindow(b,a,k,travel,tol)
   return window&&{a:a.name,b:b.name,...window}
 }
 const d=sub(b.center,a.center)
 if(a.size&&b.size){
   const v=[0,0,0]
   v[k]=travel
   const window=boxWindow(d,v,a.axes,a.size.map(x=>x/2),b.axes,b.size.map(x=>x/2),tol)
   return window&&{a:a.name,b:b.name,...window}
 }
 let enter=0,exit=1
 function clip(x,speed,r){
   if(r<=0)return false
   if(!speed)return Math.abs(x)<r
   const u=(-r-x)/speed,v=(r-x)/speed
   enter=Math.max(enter,Math.min(u,v))
   exit=Math.min(exit,Math.max(u,v))
   return enter<exit
 }
 function axis(n){
   const length=Math.hypot(...n)
   if(!length)return true
   const u=n.map(v=>v/length)
   return clip(dot(d,u),u[k]*travel,support(a,u)+support(b,u)-tol)
 }
 if(a.size&&b.height||b.size&&a.height){
   const [box,cylinder]=a.size?[a,b]:[b,a]
   const j=box.axes.findIndex(n=>Math.hypot(...cross(n,cylinder.axes[1]))<=4*Number.EPSILON)
   if(j>=0){
     const n=box.axes[j]
     if(!clip(dot(d,n),n[k]*travel,(box.size[j]+cylinder.height)/2-tol))return null
     const window=axialWindow(box,cylinder,j,d,k,travel,tol,enter,exit)
     return window&&{a:a.name,b:b.name,...window}
   }
 }
 // Parallel cylinders are a product of an axial interval and an annulus.
 // A line through the hole can produce two distinct blocked intervals.
 if(a.height&&b.height&&Math.hypot(...cross(a.axes[1],b.axes[1]))<=4*Number.EPSILON){
   const [X,Y,Z]=a.axes
   if(!clip(dot(d,Y),Y[k]*travel,(a.height+b.height)/2-tol))return null
   const x=dot(d,X),z=dot(d,Z),vx=X[k]*travel,vz=Z[k]*travel
   const speed=Math.hypot(vx,vz),outer=a.radius+b.radius-tol
   const inner=Math.max(a.innerRadius?a.innerRadius-b.radius:-Infinity,
     b.innerRadius?b.innerRadius-a.radius:-Infinity)+tol
   if(inner>=outer)return null
   if(!speed){
     const radius=Math.hypot(x,z)
     if(radius<=inner||radius>=outer)return null
   }else{
     // Resolve the transverse centre line along and across its travel.
     const along=x*(vx/speed)+z*(vz/speed)
     const lateral=Math.abs(x*(vz/speed)-z*(vx/speed))
     const chord=r=>Math.sqrt((r-lateral)*(r+lateral))
     if(lateral>=outer||!clip(along,speed,chord(outer)))return null
     if(lateral<=inner){
       const half=chord(inner),left=(-along-half)/speed,right=(-along+half)/speed
       const window=excludeBore(enter,exit,left,right)
       return window&&{a:a.name,b:b.name,...window}
     }
   }
 }else if(sphere(a)&&sphere(b)){
   const r=a.radius+b.radius-tol,lateral=Math.hypot(d[(k+1)%3],d[(k+2)%3])
   if(lateral>=r||!clip(d[k],travel,Math.sqrt((r-lateral)*(r+lateral))))return null
 }else{
   if(!basis.every(axis)||!a.axes.every(axis)||!b.axes.every(axis))return null
   return 'unresolved'
 }
 return {a:a.name,b:b.name,enter,exit}
}

export function explosionPath(rows,k,tolerance){
 let tested=0,blocked=0,unresolved=0,first,unknown
 for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
   const travel=rows[j].travel-rows[i].travel
   if(!travel)continue
   for(const a of rows[i].parts)for(const b of rows[j].parts){
     tested++
     const result=sweep(a,b,k,travel,tolerance)
     if(!result)continue
     if(result==='unresolved'){
       unresolved++
       unknown??={a:a.name,b:b.name}
     }else{
       blocked++
       if(!first||result.enter<first.enter)first=result
     }
   }
 }
 return {status:blocked?'interference':unresolved?'unresolved':tested?'clear':'stationary',
   tested,blocked,unresolved,...(first?{first}:{}),...(unknown?{unknown}:{})}
}
