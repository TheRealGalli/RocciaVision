// Optional neutral-clock study. This measures the two simulated centrelines
// without writing contacts back into Verlet or changing the rendered rig.
import {fiberSimulation,FIBER_HZ} from './motion-rig-physics.js'
import {sampleRig} from './motion-rig.js'

const tolerance=1e-6
const clamp=t=>Math.max(0,Math.min(1,t))

// Test all four edges of the parameter square and the stationary point
// inside it. Degenerate and parallel edges need only the boundary tests.
function closest(a,i,b,j){
 const x=a[i]-b[j],y=a[i+1]-b[j+1],z=a[i+2]-b[j+2]
 const u=a[i+3]-a[i],v=a[i+4]-a[i+1],w=a[i+5]-a[i+2]
 const r=b[j+3]-b[j],s=b[j+4]-b[j+1],t=b[j+5]-b[j+2]
 const uu=u*u+v*v+w*w,rr=r*r+s*s+t*t,ur=u*r+v*s+w*t
 const ux=u*x+v*y+w*z,rx=r*x+s*y+t*z
 let best=Infinity,dx,dy,dz
 function test(h,k){
   const X=x+h*u-k*r,Y=y+h*v-k*s,Z=z+h*w-k*t,d=X*X+Y*Y+Z*Z
   if(d<best){best=d;dx=X;dy=Y;dz=Z}
 }
 test(0,rr?clamp(rx/rr):0)
 test(1,rr?clamp((rx+ur)/rr):0)
 test(uu?clamp(-ux/uu):0,0)
 test(uu?clamp((ur-ux)/uu):0,1)
 const nx=v*t-w*s,ny=w*r-u*t,nz=u*s-v*r,d=nx*nx+ny*ny+nz*nz
 if(d){
   const h=((s*z-t*y)*nx+(t*x-r*z)*ny+(r*y-s*x)*nz)/d
   const k=((v*z-w*y)*nx+(w*x-u*z)*ny+(u*y-v*x)*nz)/d
   if(h>0&&h<1&&k>0&&k<1)test(h,k)
 }
 return {distance:Math.sqrt(best),dx,dy,dz}
}

// Project all four endpoint differences on a separating axis. Their
// minimum over both times bounds every convex combination in this cell.
function projection(a,i,b,j,{distance,dx,dy,dz}){
 const p=(q,k)=>q[k]*dx+q[k+1]*dy+q[k+2]*dz
 return (Math.min(p(a,i),p(a,i+3))-Math.max(p(b,j),p(b,j+3)))/distance
}
function midpoint(a,b){
 const q=new Float64Array(a.length)
 for(let i=0;i<q.length;i++)q[i]=(a[i]+b[i])*.5
 return q
}

export function fiberClearance(nodes,ticks,radius){
 let best=Infinity,atTicks=Infinity,lower=Infinity,closestPair,evaluations=0,limited=false
 // Every interval gets a midpoint even if earlier refinements hit the cap.
 let remaining=500000
 function measure(a,b,time,left,right){
   let bound=Infinity
   for(let i=0;i<a.length-3;i+=3)for(let j=0;j<b.length-3;j+=3){
     const q=closest(a,i,b,j),d=q.distance
     if(!Number.isFinite(d))throw Error('motion_rig: invalid fiberCheck simulation')
     evaluations++
     if(d<best){
       best=d
       closestPair={tick:time,seconds:time/FIBER_HZ,segments:[i/3,j/3]}
     }
     if(!left)atTicks=Math.min(atTicks,d)
     else if(!d)bound=0
     else if(bound>0)bound=Math.min(bound,projection(left[0],i,left[1],j,q),projection(right[0],i,right[1],j,q))
   }
   return Math.max(0,bound)
 }
 function sweep(left,right,t,dt,depth){
   const middle=[midpoint(left[0],right[0]),midpoint(left[1],right[1])]
   const bound=measure(...middle,t+dt/2,left,right)
   if(bound>=best-tolerance)return bound
   const cost=2*(left[0].length/3-1)*(left[1].length/3-1)
   if(depth===24||remaining<cost){limited=true;return bound}
   remaining-=cost
   return Math.min(sweep(left,middle,t,dt/2,depth+1),sweep(middle,right,t+dt/2,dt/2,depth+1))
 }
 let prev=nodes(0)
 measure(...prev,0)
 for(let tick=1;tick<=ticks;tick++){
   const next=nodes(tick)
   measure(...next,tick)
   lower=Math.min(lower,sweep(prev,next,tick-1,1,0))
   prev=next
 }
 const clearance=best-radius,lowerBound=Math.min(lower,best)-radius
 const status=clearance < -tolerance?'overlap':lowerBound>tolerance?'clear':
   lowerBound>=-tolerance&&clearance<=tolerance?'touch':'uncertain'
 return {status,clearance,lowerBound,tickClearance:atTicks-radius,closest:closestPair,tolerance,limited,evaluations}
}

export function checkFiberPair(rig,option){
 const fail=()=>{throw Error('motion_rig: fiberCheck needs pair [two distinct zero-based fibers with physics] and ticks 1..720')}
 if(!option||typeof option!=='object'||Array.isArray(option)||Object.keys(option).some(k=>k!=='pair'&&k!=='ticks'))fail()
 const {pair,ticks}=option
 if(!Number.isInteger(ticks)||ticks<1||ticks>720||!Array.isArray(pair)||pair.length!==2||
    !Number.isInteger(pair[0])||!Number.isInteger(pair[1])||pair[0]===pair[1])fail()
 const parts=rig.parts.filter(p=>p.physics)
 const indices=pair.map(id=>parts.findIndex(p=>p.index===id))
 if(indices.includes(-1))fail()
 const radii=indices.map(i=>parts[i].physics.radius)
 const duration=ticks/FIBER_HZ
 const sim=fiberSimulation(rig,{from:0,hits:[],progress:t=>Math.min(1,t/duration),kick:()=>0,duration},sampleRig)
 const nodes=tick=>{
   const pose=sim.at(tick/FIBER_HZ)
   return indices.map(i=>pose[i].nodes)
 }
 return {pair,parts:indices.map(i=>parts[i].id),radii,ticks,hz:FIBER_HZ,duration,
   study:'Linear progress, no music, piecewise linear centreline motion between ticks.',
   ...fiberClearance(nodes,ticks,radii[0]+radii[1])}
}
