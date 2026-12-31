// A representative pair of surface points at the minimum signed gap.
// A positive normal displacement moves B away from A at this pose.
import {add,sub,dot,mul,localToWorld,support} from './design-geometry.js'
import {separation,edgeDistance} from './design-contact.js'

const {min,max,abs,hypot}=Math
const unit=v=>mul(v,1/hypot(...v))
const local=(part,point)=>part.axes.map(axis=>dot(axis,sub(point,part.center)))
const world=(part,p)=>add(part.center,localToWorld(part.axes,p))

function round(a,b){
 const delta=sub(b.center,a.center)
 const n=hypot(...delta)?unit(delta):[1,0,0]
 return {normal:n,pointA:add(a.center,mul(n,a.radius)),pointB:sub(b.center,mul(n,b.radius))}
}

function mixed(box,ball,reverse){
 const x=local(box,ball.center),h=box.size.map(s=>s/2)
 const q=x.map((v,k)=>min(h[k],max(-h[k],v))),d=sub(x,q)
 let n
 if(hypot(...d))n=unit(localToWorld(box.axes,d))
 else{
  // Inside the box, choose a nearest face. Its outward normal is
  // a shortest escape direction for the sphere centre.
  let j=0
  for(let k=1;k<3;k++)if(h[k]-abs(x[k])<h[j]-abs(x[j]))j=k
  const side=x[j]<0?-1:1
  q[j]=side*h[j]
  n=mul(box.axes[j],side)
 }
 const face=world(box,q),tip=sub(ball.center,mul(n,ball.radius))
 return reverse?{pointA:tip,pointB:face,normal:mul(n,-1)}:{pointA:face,pointB:tip,normal:n}
}

function boxes(a,b){
 const axis={}
 const depth=max(0,-separation(a,b,sub(b.center,a.center),axis))
 // For penetration, first separate the boxes by the shortest translation.
 // Find a touching pair and carry B's material point back to its pose.
 const offset=mul(axis.normal,depth),moved={...b,center:add(b.center,offset)}
 const ab={},ba={}
 const reverse=edgeDistance(a,moved,ab)>edgeDistance(moved,a,ba)
 const frame=reverse?a:moved,{from,to}=reverse?ba:ab
 const x=reverse?to:from,y=reverse?from:to
 const d=localToWorld(frame.axes,sub(y,x))
 // At tangency the residual between the reconstructed points may
 // be just roundoff. Its direction is not a contact normal.
 const eps=64*Number.EPSILON*max(...a.size,...b.size)
 const normal=depth||hypot(...d)<=eps?axis.normal:unit(d)
 return {pointA:world(frame,x),pointB:sub(world(frame,y),offset),normal}
}

export function clearanceWitness(posed,hit){
 const a=posed(hit.a),b=posed(hit.b)
 const pair=a.size?(b.size?boxes(a,b):mixed(a,b,false)):b.size?mixed(b,a,true):round(a,b)
 const {pointA,pointB,normal:n}=pair
 // Report only a geometrically consistent pair. The two support
 // planes and their signed distance must agree with the sweep.
 const ra=support(a,n),rb=support(b,n)
 const eps=1e-8*min(ra,rb)+128*Number.EPSILON*max(ra,rb,abs(hit.gap))
 const error=max(hypot(...sub(sub(pointB,pointA),mul(n,hit.gap))),
   abs(dot(sub(pointA,a.center),n)-ra),abs(dot(sub(b.center,pointB),n)-rb))
 if(!Number.isFinite(error)||error>eps)return null
 return {partA:a.part,partB:b.part,...pair,localA:local(a,pointA),localB:local(b,pointB)}
}
