// Continuous sphere vs a rigid, articulated part. Move the probe into
// rest space, in metres. Only the probe's curve needs to be bounded.
// Pose interpolation matches animation.js, before float32 conversion.
import {createPrecision,precisionTime,precisionNormal,precisionAnchor} from './precision.js'

const {abs,min,max,hypot,sin,cos,acos,sqrt}=Math
const vec=()=>[0,0,0]
const zero=vec(),INF=Infinity
const scratch=new WeakMap()
function node(){
  return {a:[0,0,0,1],b:[0,0,0,1],p:vec(),d:vec(),turn:0,omega:0,offset:0,travel:0}
}
function prepare(n,linearAngle=false){
  const a=n.a,b=n.b,dot=a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3]
  if(dot<0)for(let k=0;k<4;k++)b[k]=-b[k]
  const chord=hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2],a[3]-b[3])
  n.turn=linearAngle?2*Math.asin(chord*.5):abs(dot)<.999999?acos(abs(dot)):0
  n.inv=n.turn?1/sin(n.turn):0
  // Maximum angular speed on a unit tick. Normalized linear blend on
  // short arcs reaches its maximum at the quaternion chord midpoint.
  n.omega=n.turn?2*n.turn:2*chord/sqrt(1-chord*chord*.25)
  n.travel=hypot(...n.d)
  n.offset=max(hypot(...n.p),hypot(n.p[0]+n.d[0],n.p[1]+n.d[1],n.p[2]+n.d[2]))
}
function rotate(n,t,p,inverse){
  const q=n.a,b=n.b
  let l=1-t,r=t
  if(n.turn){l=sin(l*n.turn)*n.inv;r=sin(r*n.turn)*n.inv}
  let x=l*q[0]+r*b[0],y=l*q[1]+r*b[1],z=l*q[2]+r*b[2],w=l*q[3]+r*b[3]
  const norm=1/sqrt(x*x+y*y+z*z+w*w)
  x*=norm;y*=norm;z*=norm;w*=inverse?-norm:norm
  const u=2*(y*p[2]-z*p[1]),v=2*(z*p[0]-x*p[2]),h=2*(x*p[1]-y*p[0])
  p[0]+=w*u+y*h-z*v;p[1]+=w*v+z*u-x*h;p[2]+=w*h+x*v-y*u
}

// A rotation about the cylinder axis leaves the surface invariant. A
// single rotating joint also preserves projection on its own axis, so
// a probe skimming past either end can be rejected without subdivision.
function symmetry(arc){
  const g=arc.solid.geometry,n=arc.path.at(-1)
  arc.spin=null;arc.plane=false
  if(!n.omega)return
  const a=n.a,b=n.b
  const i=a[3]*b[0]-a[0]*b[3]-a[1]*b[2]+a[2]*b[1]
  const j=a[3]*b[1]-a[1]*b[3]-a[2]*b[0]+a[0]*b[2]
  const k=a[3]*b[2]-a[2]*b[3]-a[0]*b[1]+a[1]*b[0]
  const length=hypot(i,j,k)
  if(!length)return
  const normal=arc.normal??=vec()
  normal[0]=i/length;normal[1]=j/length;normal[2]=k/length
  if(g.kind==='cylinder'){
    const [u,v,w]=g.axis,[x,y,z]=arc.tip
    if(i*v===j*u&&i*w===k*u&&j*w===k*v&&x*v===y*u&&x*w===z*u&&y*w===z*v)arc.spin=n
    arc.support=(abs(i*u+j*v+k*w)*g.halfHeight+hypot(j*w-k*v,k*u-i*w,i*v-j*u)*g.radius)/length
  }else{
    const axes=g.axes,h=g.halfSize
    arc.support=0
    for(let d=0;d<9;d+=3)
      arc.support+=abs(i*axes[d]+j*axes[d+1]+k*axes[d+2])*h[d/3]/length
  }
  arc.plane=arc.path.every(p=>p===n||!p.omega)
}

export function bindArc(actor,part,track){
  const chain=actor.rig?.arcChain?.(part.id)??[]
  for(const {id,key} of chain){
    if(track?.outputs.some(o=>o.id===id&&o.field==='scale'))
      throw RangeError('continuous: animated scales are unsupported')
    if(actor.poses.some(layer=>layer.pose?.[key]?.scale!==undefined&& !layer.readMotion))
      throw RangeError('continuous: pose scales are unsupported')
  }
  const path=Array.from({length:chain.length+1},node)
  // A fixed rig can still rotate with the actor. Its local transform
  // needs a history pair too, even with no pose drivers.
  part.arc={chain,path,tip:vec(),moving:false,pad:0,scale:0,solid:null}
}

export function refitArc(actor,part,reset){
  const arc=part.arc,{path,chain,tip}=arc
  if(!chain.length&&(reset||actor.previousAngle===actor.angle)){
    arc.pad=0;arc.moving=false
    return
  }
  const start=actor.rig?.arcStart?.(),end=actor.rig?.arcEnd?.()
  const yaw=path[0],a=reset?actor.angle:actor.previousAngle,b=actor.angle
  yaw.a[1]=-sin(.5*a);yaw.a[3]=cos(.5*a)
  yaw.b[1]=-sin(.5*b);yaw.b[3]=cos(.5*b)
  prepare(yaw,true)
  const origin=reset?actor.center:actor.previousCenter
  for(let k=0;k<3;k++){
    yaw.p[k]=origin[k];yaw.d[k]=actor.center[k]-origin[k]
    tip[k]=0
  }
  let scale=actor.scale,rotating=yaw.omega>0
  for(let j=0;j<chain.length;j++){
    const {offset:i,pivot}=chain[j],n=path[j+1],before=reset?end:start
    const factor=end[i+4]
    for(let k=0;k<3;k++){
      if(end[i+4+k]!==factor||before[i+4+k]!==factor)
        throw RangeError('continuous: joint scales must be uniform and constant')
      n.p[k]=scale*(pivot[k]+before[i+7+k])-tip[k]
      n.d[k]=scale*(end[i+7+k]-before[i+7+k])
      tip[k]=pivot[k]*scale*factor
    }
    for(let k=0;k<4;k++){n.a[k]=before[i+k];n.b[k]=end[i+k]}
    scale*=factor
    prepare(n)
    rotating||=n.omega>0
  }
  for(let k=0;k<3;k++)tip[k]=part.anchor[k]*scale-tip[k]
  if(arc.scale!==scale){
    arc.scale=scale
    arc.solid={center:zero,geometry:createPrecision(part,scale)}
  }
  arc.moving=!reset&&rotating
  arc.pad=0
  if(!arc.moving)return
  symmetry(arc)
  // Bound centre deviation from its endpoint chord, including every
  // eccentric pivot. Rigid rotations preserve vector lengths. The bound
  // on acceleration adds the centripetal, angular and Coriolis terms.
  let reach=hypot(...tip),speed=0,acc=0
  for(let i=path.length-1;i>=0;i--){
    const n=path[i],w=n.omega
    acc+=2*w*speed+(n.turn?1:2)*w*w*reach
    speed+=w*reach+n.travel
    if(i)reach+=n.offset
  }
  // Existing endpoint centres are uploaded f32 transforms.
  arc.pad=min(acc/8,speed*.5)+1e-6*(reach+part.radius)
}

// Transform a world point through inverse local rotations in parent order.
// Offsets are relative to the preceding pivot, so no large inverse matrix
// or mesh is ever constructed. Translation does not apply to directions.
function local(arc,t,p,omitSpin=false){
  for(const n of arc.path){
    for(let k=0;k<3;k++)p[k]-=n.p[k]+n.d[k]*t
    rotate(n,omitSpin&&n===arc.spin?0:t,p,true)
  }
  for(let k=0;k<3;k++)p[k]-=arc.tip[k]
  return p
}
function at(q,t,p){
  const s=q.shot
  for(let k=0;k<3;k++)p[k]=s.position[k]+s.delta[k]*t
  return local(q.arc,s.from+t*s.span,p,true)
}

// The maximum distance from a twice differentiable path to its chord
// is bounded by max|x''| h² / 8. Test the entire chord, inflated by that
// deviation, before descending. Search earlier intervals first, including
// grazing contacts with no change in the sign of the distance.
function interval(q,a,b,p,r,depth){
  const line=q.line,h=b-a,err=q.bend*h*h
  for(let k=0;k<3;k++)line.delta[k]=r[k]-p[k]
  line.position=p
  line.radius=q.shot.radius+err+q.round
  const u=precisionTime(line,1,q.arc.solid)
  if(u===INF)return INF
  if(err<=q.tolerance||depth===44)return a+u*h
  const mid=(a+b)*.5,v=q.rows[depth]??=vec()
  at(q,mid,v)
  const first=interval(q,a,mid,p,v,depth+1)
  return first===INF?interval(q,mid,b,v,r,depth+1):first
}

export function arcTime(s,limit,part){
  const arc=part.arc
  let q=scratch.get(arc)
  if(!q){
    q={arc,rows:[],p:vec(),r:vec(),line:{from:1,span:0,delta:vec(),position:null,radius:0}}
    scratch.set(arc,q)
  }
  const span=s.span,root=arc.path[0],p=s.position,d=s.delta
  const dx=d[0]-root.d[0]*span,dy=d[1]-root.d[1]*span,dz=d[2]-root.d[2]*span
  const x=p[0]-root.p[0]-root.d[0]*s.from,y=p[1]-root.p[1]-root.d[1]*s.from,z=p[2]-root.p[2]-root.d[2]*s.from
  let reach=max(hypot(x,y,z),hypot(x+dx,y+dy,z+dz)),speed=hypot(dx,dy,dz),acc=0
  for(let i=0;i<arc.path.length;i++){
    const n=arc.path[i],w=n===arc.spin?0:n.omega*span
    if(i){reach+=n.offset;speed+=n.travel*span}
    acc+=2*w*speed+(n.turn?1:2)*w*w*reach
    speed+=w*reach
  }
  q.bend=acc/8
  q.round=32*Number.EPSILON*max(reach,abs(p[0]),abs(p[1]),abs(p[2]),part.radius)
  q.tolerance=max(q.round,1e-12)
  q.shot=s
  limit=min(1,limit)
  at(q,0,q.p);at(q,limit,q.r)
  if(arc.plane){
    const n=arc.normal,a=q.p,b=q.r
    const u=n[0]*a[0]+n[1]*a[1]+n[2]*a[2],v=n[0]*b[0]+n[1]*b[1]+n[2]*b[2]
    const extent=arc.support+s.radius+q.round
    if(min(u,v)>extent||max(u,v)<-extent){q.shot=null;return INF}
  }
  const t=interval(q,0,limit,q.p,q.r,0)
  q.shot=null
  return t
}

export function arcNormal(s,part,out){
  const arc=part.arc,t=s.from+s.span*s.best
  const position=local(arc,t,s.position.slice())
  precisionNormal({position,best:0,from:1,span:0,radius:s.radius},arc.solid,out)
  for(let i=arc.path.length-1;i>=0;i--)rotate(arc.path[i],t,out,false)
  return out
}

export function restContact(hit,s,actor,part){
  const t=s.from+s.span*s.best,n=hit.localNormal=hit.normal.slice()
  if(s.span&&part.arc?.moving){
    const arc=part.arc,p=hit.local=local(arc,t,hit.point.slice())
    for(let k=0;k<3;k++)p[k]=part.anchor[k]+p[k]/arc.scale
    for(const node of arc.path)rotate(node,t,n,true)
    return
  }
  hit.local=precisionAnchor(actor,part,hit.point,t)
  // Pull the surface normal back by the transpose of the forward map.
  const c=cos(actor.angle),v=sin(actor.angle),x=c*n[0]+v*n[2],y=n[1],z=c*n[2]-v*n[0]
  const slot=actor.rig?.index(part.id)??-1
  if(slot<0){n[0]=x;n[2]=z;return}
  const m=actor.rig.matrices,i=slot*12
  for(let k=0;k<3;k++)n[k]=x*m[i+k]+y*m[i+k+4]+z*m[i+k+8]
  const length=hypot(...n)
  for(let k=0;k<3;k++)n[k]/=length
}

// A planar rotating arm against an axially overlapping post is exactly a
// sphere against the arm's middle section. Reuse the curved path solver to
// find the first stop, even if the commanded end pose is already clear.
export function swingTime(arm,pivot,axis,angle,position,radius){
  const n=node()
  n.b[axis]=sin(angle*.5);n.b[3]=cos(angle*.5)
  prepare(n)
  const tip=arm.center.map((v,k)=>v-pivot[k])
  const arc={path:[n],tip,solid:{center:zero,geometry:arm.geometry}}
  return arcTime({position:position.map((v,k)=>v-pivot[k]),delta:zero,radius,from:0,span:1},1,
    {arc,radius:arm.radius})
}
