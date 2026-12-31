// Horizontal support under vertical gravity. All parts move as a single
// rigid body. Compute the hull of the actual contact patches, not their AABB.
import {basis,fields,requireDesign as check,support,nativePoint} from './design-geometry.js'

const {abs,acos,atan2,cos,sin,hypot,min,max,PI}=Math
const tau=2*PI,eps=32*Number.EPSILON
const angle=t=>t<0?t+tau:t>=tau?t-tau:t
const height=(p,t)=>p.x*cos(t)+p.z*sin(t)+p.r

// A vertex is a disk of radius zero. On any interval where two disks
// support their respective hulls, their support functions cross at most
// twice. Merge upper envelopes so a tube needs no polygonal approximation.
function envelope(points,start=0,end=points.length){
 if(end-start===1)return [{p:points[start],to:tau}]
 const mid=(start+end)>>1
 const a=envelope(points,start,mid),b=envelope(points,mid,end),out=[]
 let i=0,j=0,from=0
 function emit(p,to){
  if(out.at(-1)?.p===p)out.at(-1).to=to
  else out.push({p,to})
 }
 while(from<tau){
  const u=a[i],v=b[j],to=min(u.to,v.to)
  const dx=u.p.x-v.p.x,dz=u.p.z-v.p.z,dr=u.p.r-v.p.r,d=hypot(dx,dz)
  if(d<=abs(dr))emit(dr>=0?u.p:v.p,to)
  else{
   const phi=atan2(dz,dx),alpha=acos(-dr/d)
   const cuts=[angle(phi-alpha),angle(phi+alpha)].filter(t=>t>from+eps&&t<to-eps)
   if(cuts.length===2&&cuts[0]>cuts[1])cuts.reverse()
   let left=from
   for(const right of [...cuts,to]){
    const t=(left+right)/2
    emit(dx*cos(t)+dz*sin(t)+dr>=0?u.p:v.p,right)
    left=right
   }
  }
  if(to===u.to)i++
  if(to===v.to)j++
  from=to
 }
 return out
}

function boundary(points,projection,tolerance,summary){
 const spans=envelope(points)
 // h(n) = max_i ((centre_i - projection) · n + radius_i).
 // Its minimum over unit normals is the signed Euclidean distance to
 // the boundary, including the nearest vertex for an exterior corner.
 let margin=Infinity,normal,from=0
 for(const {p,to} of spans){
  const opposite=angle(atan2(-p.z,-p.x))
  for(const t of [from,to,opposite])if(t>=from&&t<=to){
   const h=height(p,t)
   if(h<margin){margin=h;normal=[cos(t),sin(t)]}
  }
  from=to
 }
 const result={status:margin>tolerance?'inside':margin< -tolerance?'outside':'edge',
  margin,nearest:projection.map((x,k)=>x+margin*normal[k]),outward:normal}
 if(summary)return result
 // Join the initial and final angular runs when they own the same arc.
 if(spans.length>1&&spans[0].p===spans.at(-1).p){
  const head=spans.shift()
  spans[spans.length-1].to+=head.to
  from=head.to
 }else from=0
 const centre=p=>[projection[0]+p.x,projection[1]+p.z]
 if(spans.every(s=>!s.p.r))result.polygon=spans.map(s=>centre(s.p))
 else result.arcs=spans.map(({p,to})=>{
  const arc={center:centre(p),radius:p.r,from,to}
  from=to
  return arc
 })
 return result
}

export function designBalance(parts,report,options,value,summary){
 const opts=options===true?{}:options
 fields(opts,['floor','tolerance'],'balance')
 return supportBalance(parts,report,supportPlane(opts,report,value,'balance'),summary)
}

export function supportPlane(opts,report,value,label){
 const floor=value(opts.floor===undefined?0:opts.floor,label+'.floor')
 const tolerance=opts.tolerance===undefined?report.tolerance:value(opts.tolerance,label+'.tolerance')
 check(tolerance>=0,label+'.tolerance must be nonnegative')
 return {floor,tolerance}
}

export function supportBalance(parts,report,{floor,tolerance},summary){
 const result={model:'rigidAssembly',gravity:'-Y',unit:report.unit,floor,tolerance}
 const unresolved=(reason,extra)=>({...result,status:'unresolved',margin:null,reason,...extra})
 if(!report.constrained)return unresolved('unresolvedPlacement')
 if(!report.pass)return unresolved('rejectedDesign')
 const mass=report.massProperties
 if(!mass?.complete)return unresolved('missingDensity',{missing:mass?.missing??parts.map(p=>p.name)})
 const metres={mm:.001,cm:.01,m:1}[report.unit]
 const [x,y,z]=mass.centerOfMass.map(v=>v/metres)
 result.projection=[x,z]
 result.centerHeight=y-floor
 result.overlapCheck=mass.overlapCheck
 const points=[],contacts=[],issues=[]
 let scale=max(1e-12,abs(x),abs(z),abs(floor))
 for(const p of parts){
  const [cx,cy,cz]=p.center,h=support(p,basis[1])
  const gap=(cy-floor)-h
  // Distinguish roundoff at a large global origin from the user's
  // nominal tolerance on the height of a foot.
  const rounding=eps*max(abs(floor),abs(cy),h)
  if(gap>tolerance+rounding)continue
  const info={name:p.name,part:p.part,gap}
  if(gap< -tolerance-rounding){issues.push({...info,reason:'belowPlane'});continue}
  scale=max(scale,abs(cx),abs(cz),abs(cx-x),abs(cz-z))
  if(p.size){
   const k=p.axes.findIndex(a=>hypot(a[0],a[2])<=eps)
   if(k<0){issues.push({...info,reason:'tiltedBox'});continue}
   const a=(k+1)%3,b=(k+2)%3
   const u=p.axes[a],v=p.axes[b],w=p.size[a]/2,d=p.size[b]/2
   scale=max(scale,w,d)
   for(const s of [-w,w])for(const t of [-d,d]){
    points.push({x:cx-x+s*u[0]+t*v[0],z:cz-z+s*u[2]+t*v[2],r:0})
   }
   contacts.push({...info,face:'rectangle',area:4*w*d})
  }else if(p.height){
   const axis=p.axes[1]
   if(hypot(axis[0],axis[2])>eps){
    issues.push({...info,reason:abs(axis[1])<=eps?'lineContact':'tiltedCylinder'})
    continue
   }
   // The convex hull of an annulus is its outer disk. The actual area
   // of the load-bearing surface still excludes the central bore.
   scale=max(scale,p.radius)
   points.push({x:cx-x,z:cz-z,r:p.radius})
   contacts.push({...info,face:p.innerRadius?'annulus':'disk',area:PI*(p.radius-p.innerRadius)*(p.radius+p.innerRadius)})
  }else issues.push({...info,reason:'pointContact'})
 }
 result.contactCount=contacts.length
 if(!summary)result.contacts=contacts
 if(issues.length)return unresolved(issues[0].reason,{issues:issues.slice(0,16),issueCount:issues.length})
 if(!points.length)return unresolved('noContact')
 result.effectiveTolerance=tolerance+eps*scale
 const limit=boundary(points,result.projection,result.effectiveTolerance,summary)
 // Reference only. Positive rotation about this line carries the upward
 // direction towards the outward normal. Actual motion may meet other stops.
 const [nx,nz]=limit.outward,[px,pz]=limit.nearest
 result.tip={pivot:nativePoint([px,floor,pz],report.frame),axis:[nz,0,-nx]}
 return {...result,...limit}
}
