// Nominal static clearances for validated parts in one design frame.
// A positive gap is Euclidean distance except for 'separation-bound'.
// Negative means overlapping interiors. For a bore this signed margin
// need not be the travel required to extract the other part.
import {dot,sub,support} from './design-geometry.js'

const {abs,hypot,min,max}=Math
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const parallel=(a,b)=>hypot(...cross(a,b))<=4*Number.EPSILON
const sphere=p=>!p.size&&p.height===undefined

// Signed distance to a Cartesian product, e.g. radial section × height.
function product(x,y,z=-Infinity){
 return max(x,y,z)>0?hypot(max(x,0),max(y,0),max(z,0)):max(x,y,z)
}
function ball(s,p){
 const d=sub(s.center,p.center)
 if(sphere(p))return {gap:hypot(...d)-(s.radius+p.radius),method:'sphere-sphere'}
 const [x,y,z]=p.axes.map(a=>abs(dot(d,a)))
 if(p.size){
  const [w,h,l]=p.size
  return {gap:product(x-w/2,y-h/2,z-l/2)-s.radius,method:'sphere-box'}
 }
 const r=hypot(x,z),radial=max(r-p.radius,p.innerRadius?p.innerRadius-r:-Infinity)
 return {gap:product(radial,y-p.height/2)-s.radius,method:'sphere-cylinder'}
}

function cylinders(a,b,d){
 const axis=a.axes[1],r=hypot(...cross(axis,d))
 const radial=max(r-(a.radius+b.radius),
   a.innerRadius?a.innerRadius-b.radius-r:-Infinity,
   b.innerRadius?b.innerRadius-a.radius-r:-Infinity)
 const end=abs(dot(axis,d))-(a.height+b.height)/2
 return {gap:product(radial,end),method:'parallel-cylinders'}
}

// Cylinder axis normal to a box face. The rectangular cross section
// covers all radial distances between its nearest and farthest points.
function axialBox(box,cylinder,k,d){
 const u=(k+1)%3,v=(k+2)%3
 const x=abs(dot(box.axes[u],d)),y=abs(dot(box.axes[v],d))
 const w=box.size[u]/2,h=box.size[v]/2
 const outer=product(x-w,y-h)-cylinder.radius
 const inner=cylinder.innerRadius?cylinder.innerRadius-hypot(x+w,y+h):-Infinity
 const end=abs(dot(box.axes[k],d))-(box.size[k]+cylinder.height)/2
 return {gap:product(max(outer,inner),end),method:'axial-box-cylinder'}
}

export function separation(a,b,d,axisOut){
 let gap=-Infinity
 function test(n){
  const length=hypot(...n)
  if(length>0){
   const u=n.map(v=>v/length)
   const projection=dot(d,u),candidate=abs(projection)-(support(a,u)+support(b,u))
   if(candidate>gap){
    gap=candidate
    if(axisOut)axisOut.normal=projection<0?u.map(x=>-x):u
   }
  }
 }
 const A=a.size?a.axes:[a.axes[1]],B=b.size?b.axes:[b.axes[1]]
 for(const axis of A)test(axis)
 for(const axis of B)test(axis)
 for(const x of A)for(const y of B)test(cross(x,y))
 if(!a.size||!b.size){
  // Extra directions for curved walls. A finite set cannot prove
  // intersection. A separate bound also tests containment in a bore.
  test(d)
  for(const p of [a,b])if(!p.size){
   const axis=p.axes[1],q=p===a?b:a
   test(cross(axis,cross(d,axis)))
   if(p.innerRadius){
    // Project the whole other part onto the tube's transverse plane.
    // The projected radius cannot exceed the sum of those of its spans.
    const span=q.size?q.size.reduce((s,v,i)=>s+v/2*hypot(...cross(q.axes[i],axis)),0):
     q.radius+q.height/2*hypot(...cross(q.axes[1],axis))
    gap=max(gap,p.innerRadius-hypot(...cross(d,axis))-span)
   }
  }
 }
 return gap
}

// Positive SAT gaps alone underestimate diagonal clearance. For separated
// boxes a closest pair exists with at least one point on an edge. In the
// opposite box's frame, squared distance along that edge is quadratic
// between adjacent crossings of the six face planes.
export function edgeDistance(a,b,closest){
 const c=sub(a.center,b.center),half=b.size.map(v=>v/2)
 const center=b.axes.map(n=>dot(c,n))
 const dirs=a.axes.map((u,i)=>b.axes.map(n=>dot(u,n)*a.size[i]/2))
 let best=Infinity
 for(let k=0;k<3;k++)for(const s of [-1,1])for(const t of [-1,1]){
  const dir=dirs[k],p=center.map((v,i)=>v+s*dirs[(k+1)%3][i]+t*dirs[(k+2)%3][i])
  const cuts=[-1,1]
  for(let i=0;i<3;i++)if(dir[i]!==0)for(const y of [-half[i],half[i]]){
   const u=(y-p[i])/dir[i]
   if(u>-1&&u<1)cuts.push(u)
  }
  cuts.sort((x,y)=>x-y)
  for(let j=1;j<cuts.length;j++){
   const lo=cuts[j-1],hi=cuts[j],mid=(lo+hi)/2
   let den=0,num=0
   for(let i=0;i<3;i++){
    const v=p[i]+dir[i]*mid
    if(abs(v)<=half[i])continue
    den+=dir[i]*dir[i]
    num+=dir[i]*((v>0?half[i]:-half[i])-p[i])
   }
   const u=den?max(lo,min(hi,num/den)):mid
   let squared=0
   for(let i=0;i<3;i++)squared+=max(0,abs(p[i]+u*dir[i])-half[i])**2
   if(squared<best){
    best=squared
    if(closest){
     // Both witnesses in B's frame, before converting back to world
     // coordinates. Keep the short normal independent of the origin.
     closest.from=p.map((x,k)=>x+u*dir[k])
     closest.to=closest.from.map((x,k)=>max(-half[k],min(half[k],x)))
    }
   }
  }
 }
 return Math.sqrt(best)
}

export function designContact(a,b){
 if(sphere(a))return ball(a,b)
 if(sphere(b))return ball(b,a)
 const d=sub(a.center,b.center)
 if(a.size&&b.size){
  const aligned=a.axes.map(n=>b.axes.findIndex(m=>parallel(n,m)))
  if(!aligned.includes(-1)){
   const gaps=aligned.map((j,i)=>abs(dot(d,a.axes[i]))-(a.size[i]+b.size[j])/2)
   return {gap:product(...gaps),method:'aligned-boxes'}
  }
  const sat=separation(a,b,d)
  return {gap:sat<=0?sat:min(edgeDistance(a,b),edgeDistance(b,a)),method:'oriented-boxes'}
 }
 if(!a.size&&!b.size){
  if(parallel(a.axes[1],b.axes[1]))return cylinders(a,b,d)
 }else{
  const [box,cylinder]=a.size?[a,b]:[b,a]
  const k=box.axes.findIndex(n=>parallel(n,cylinder.axes[1]))
  if(k>=0)return axialBox(box,cylinder,k,d)
 }
 const lower=separation(a,b,d)
 // Do not infer separation from a positive rounding error at tangency.
 const scale=max(hypot(...d),...(a.size??[a.radius,a.height]),...(b.size??[b.radius,b.height]))
 return {gap:lower>32*Number.EPSILON*scale?lower:null,method:'separation-bound'}
}
