// Split a ballistic segment before a body can cross its obstacle.
// The existing solver owns the impulse, friction and damage response.
import {boxWindow} from './box-sweep.js'
import {boxLine,line} from './linear-sweep.js'

const {abs,max,min,sqrt}=Math
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const moving=v=>v[0]!==0||v[1]!==0||v[2]!==0
const velocity=(a,k)=>a.fixed?0:a.velocity[k]

export function checkLinearCCD(bodies,g,floor,contacts){
 if(bodies.length>32||floor!==null||!contacts||
    bodies.some(b=>!b.box&&b.half||b.track||b.spring||b.planar||!b.fixed&&b.release||
     b.fixed&&(moving(g)||moving(b.heldVelocity)||moving(b.heldAngularVelocity))))
   throw Error('granular: linearCCD needs up to 32 spheres or boxes, zero gravity with fixed supports, floor:null, contacts and immediate release or stationary fixed supports, without tracks, springs or planar constraints')
}

function sphereWindow(d,v,r){
 const {speed,lateral,along}=line(d,v)
 if(!speed||along>=-32*Number.EPSILON*r||lateral>=r)return
 const chord=sqrt((r-lateral)*(r+lateral))
 const enter=max(0,(-along-chord)/speed),exit=min(1,(-along+chord)/speed)
 if(enter<exit)return {enter,exit}
}

function crossing(a,b,h){
 // Cheap world-space rejection using enclosing spheres, even just
 // after a positional correction invalidated the previous bounds.
 const width=(a.box?a.half:a.radius)+(b.box?b.half:b.radius)
 let speed=0,scale=width
 for(let k=0;k<3;k++){
   const x=a.position[k]-b.position[k],u=h*(velocity(a,k)-velocity(b,k))
   if(min(x,x+u)>width||max(x,x+u)<-width)return
   speed=max(speed,abs(u))
   scale=max(scale,abs(a.position[k]),abs(b.position[k]),h*abs(velocity(a,k)),h*abs(velocity(b,k)))
 }
 if(!speed)return
 const d=a.position.map((x,k)=>x-b.position[k]),v=d.map((_,k)=>h*(velocity(a,k)-velocity(b,k)))
 let window
 if(a.box){
   window=boxWindow(d,v,a.axes,a.box,b.axes,b.box,0,true)
 }else if(b.box){
   const x=b.axes.map(axis=>dot(axis,d)),u=b.axes.map(axis=>dot(axis,v))
   // Distance to a convex solid cannot start increasing and then
   // decrease on this segment. Ignore resting or separating pairs.
   let rate=0
   for(let k=0;k<3;k++)rate+=u[k]*(x[k]-max(-b.box[k],min(x[k],b.box[k])))
   // Suppress roundoff in the normal speed after a perfectly
   // inelastic hit. A tangential slide must not drain the split budget.
   if(rate>=-32*Number.EPSILON*width*speed)return
   window=boxLine(x,u,b.box,a.radius,false)
 }else window=sphereWindow(d,v,width)
 if(!window)return
 // Step a few rounding units inside the open window, never beyond
 // its midpoint. This lets the ordinary narrow phase see the contact.
 const {enter,exit}=window
 return enter+min((exit-enter)*.5,32*Number.EPSILON*scale/speed,1e-8)
}

export function firstCrossing(bodies,h,stats){
 let fraction=1
 for(let i=0;i<bodies.length;i++)for(let j=i+1;j<bodies.length;j++){
   const a=bodies[i],b=bodies[j]
   if(a.fixed&&b.fixed)continue
   if(a.box&&!a.fixed&&moving(a.angularVelocity)||b.box&&!b.fixed&&moving(b.angularVelocity)){
     stats.skipped++
     continue
   }
   const t=a.box&&!b.box?crossing(b,a,h):crossing(a,b,h)
   if(t>0&&t<fraction)fraction=t
 }
 return fraction
}

export function addCCD(diagnostics,s){
 if(!s.linearCCD)return
 const total=diagnostics.linearCCD??={splits:0,skipped:0,exhausted:0}
 total.splits+=s.linearCCD.splits
 total.skipped+=s.linearCCD.skipped
 total.exhausted+=s.linearCCD.exhausted
}
export function warnCCD(diagnostics,warnings){
 if(diagnostics.linearCCD?.skipped)warnings.push('linearCCD left rotating boxes to discrete contacts.')
 if(diagnostics.linearCCD?.exhausted)warnings.push('linearCCD split limit reached. Increase hz or maxSubsteps and compare impacts.')
}
