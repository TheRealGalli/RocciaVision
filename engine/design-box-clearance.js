// Minimum signed distance of two oriented boxes under relative translation.
// All inputs stay in the design unit. No pose sampling or time stepping.
import {dot,support} from './design-geometry.js'
import {designContact} from './design-contact.js'
import {boxLine} from './core/linear-sweep.js'

const {abs,hypot,min,max}=Math
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const neg=x=>-x
const zero=[0,0,0]

// A signed plane separation is affine in progress. For overlapping
// solids the maximum over the face and edge axes is signed penetration.
// Build its upper envelope by increasing slope. The first nonnegative
// slope gives the earliest minimum, including a flat interval.
function separatingMinimum(a,b,d,v,speed){
 const lines=[]
 function axis(u){
   const length=hypot(...u)
   if(!length)return
   const n=u.map(x=>x/length)
   const r=support(a,n)+support(b,n),x=dot(d,n),delta=dot(v,n)
   const slope=abs(delta)<=8*Number.EPSILON*speed?0:delta
   lines.push({x:x-r,slope},{x:-x-r,slope:-slope})
 }
 for(const u of a.axes)axis(u)
 for(const u of b.axes)axis(u)
 for(const u of a.axes)for(const w of b.axes)axis(cross(u,w))
 lines.sort((u,w)=>u.slope-w.slope||w.x-u.x)
 const hull=[]
 for(const line of lines){
   if(hull.at(-1)?.slope===line.slope)continue
   while(hull.length){
     const prev=hull.at(-1)
     line.from=(prev.x-line.x)/(line.slope-prev.slope)
     if(line.from>prev.from)break
     hull.pop()
   }
   if(!hull.length)line.from=-Infinity
   hull.push(line)
 }
 const p=max(0,min(1,hull.find(l=>l.slope>=0).from))
 let gap=-Infinity
 for(const l of hull)gap=max(gap,l.x+p*l.slope)
 return {p,gap}
}

function local(axes,x){
 const eps=8*Number.EPSILON*hypot(...x)
 return axes.map(u=>{
   const value=dot(u,x)
   return abs(value)<=eps?0:value
 })
}

// Euclidean separation can exceed every individual SAT gap. For a
// positive interior minimum, either a vertex realizes it, or closest
// points lie on two edge interiors. Skew infinite lines have affine
// signed separation. A positive minimum in their interiors must be
// constant until a segment endpoint is reached, or until t=0. Parallel
// edges admit a closest endpoint directly. Test vertices in both frames
// and the full static edge distances at t=0 and t=1.
function vertices(a,b,d,v,observe){
 const half=b.size.map(n=>n/2),x=b.axes.map(u=>dot(d,u)),delta=local(b.axes,v)
 const arms=a.axes.map((u,k)=>local(b.axes,u).map(s=>s*a.size[k]/2))
 for(let i=0;i<8;i++){
   const q=x.slice()
   for(let j=0;j<3;j++){
     const sign=(i>>j)&1?1:-1
     for(let k=0;k<3;k++)q[k]+=sign*arms[j][k]
   }
   observe(boxLine(q,delta,half,0,true))
 }
}

export function boxClearance(a,b,d,v){
 const speed=hypot(...v)
 const at=center=>designContact({...a,center},{...b,center:zero}).gap
 if(!speed)return {p:0,gap:at(d)}
 // Co-oriented boxes, including axis permutations and sign changes,
 // reduce to a single point against the sum of their half extents.
 const match=a.axes.map(u=>b.axes.findIndex(w=>hypot(...cross(u,w))<=4*Number.EPSILON))
 if(!match.includes(-1)){
   const h=match.map((j,i)=>(a.size[i]+b.size[j])/2)
   return boxLine(a.axes.map(u=>dot(d,u)),local(a.axes,v),h,0,true)
 }
 const sat=separatingMinimum(a,b,d,v,speed)
 if(sat.gap<=0)return sat
 const eps=16*Number.EPSILON*max(...a.size,...b.size)
 let best={p:0,gap:at(d)}
 function observe(hit){
   if(hit.gap<best.gap-eps||abs(hit.gap-best.gap)<=eps&&hit.p<best.p)best=hit
 }
 observe({p:1,gap:at(d.map((x,k)=>x+v[k]))})
 vertices(a,b,d,v,observe)
 vertices(b,a,d.map(neg),v.map(neg),observe)
 return best
}
