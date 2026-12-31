// Fixed-length, freely jointed links with lumped masses. No render, IK or
// project imports: the caller supplies the same kinematic sampler as the rig.
import {chainContacts} from './rig-contacts.js'
import {FIBER_HZ,fiberHistory,hitAt} from './motion-rig-physics.js'

const dt=1/FIBER_HZ,eps=1e-10
const fields=['gravity','damping','pinTip','iterations','floor','stiffness','mass','impulse','maxBend','selfContact']
function check(ok,msg){
 if(!ok)throw Error('motion_rig: chain physics '+msg)
}
function number(x,min,max,key){
 check(Number.isFinite(x)&&x>=min&&x<=max,key+' must be '+min+'..'+max)
 return x
}
function vector(v,max,key){
 check(Array.isArray(v)&&v.length===3,key+' requires XYZ')
 return Array.from(v,x=>number(x,-max,max,key))
}
export function chainConfig(o){
 if(o===undefined)return
 check(o&&typeof o==='object'&&!Array.isArray(o),'requires an object')
 for(const k of Object.keys(o))check(fields.includes(k),'unknown field '+k)
 const {pinTip=false,selfContact=false,gravity=[0,-680,0],damping=1.6,iterations=16,stiffness=0,
   mass=1,impulse=[0,0,0],floor,maxBend}=o
 check(typeof selfContact==='boolean','selfContact must be boolean')
 check(typeof pinTip==='boolean','pinTip must be boolean')
 check(Number.isInteger(iterations),'iterations must be integer')
 if(floor!==undefined)number(floor,-1800,1800,'floor')
 if(maxBend!==undefined)number(maxBend,10,175,'maxBend')
 return {pinTip,selfContact,gravity:vector(gravity,5000,'gravity'),damping:number(damping,0,40,'damping'),
   iterations:number(iterations,2,32,'iterations'),stiffness:number(stiffness,0,1,'stiffness'),
   mass:number(mass,.05,100,'mass'),impulse:vector(impulse,3000,'impulse'),floor,maxBend}
}

const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const add=(a,b,f)=>[a[0]+f*b[0],a[1]+f*b[1],a[2]+f*b[2]]
const norm=v=>Math.sqrt(dot(v,v))
const row=(q,i)=>[q[i],q[i+1],q[i+2]]
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
function unit(v,fallback){
 const l=norm(v)
 return l>eps?[v[0]/l,v[1]/l,v[2]/l]:fallback
}
function perpendicular(axis,v){
 const up=Math.abs(axis[1])<.9?[0,1,0]:[1,0,0]
 const w=add(v,axis,-dot(axis,v))
 return unit(w)??unit(add(up,axis,-dot(axis,up)))
}

// Project a unilateral bending constraint using the angle gradients at the
// three masses. A fully folded pair needs a deterministic opening direction.
function limitJoint(q,c,i){
 const j=i*3,a=row(q,j-3),b=row(q,j),d=row(q,j+3)
 const u=unit(sub(b,a)),v=unit(sub(d,b))
 if(!u||!v)return 0
 const cosine=dot(u,v)
 if(cosine>=c.limit)return 0
 const excess=Math.acos(Math.max(-1,cosine))-c.angle
 const normal=perpendicular(u,v),back=add(add([0,0,0],u,Math.sqrt(Math.max(0,1-cosine*cosine))),normal,-cosine)
 const left=add([0,0,0],normal,1/c.lengths[i-1])
 const right=add([0,0,0],back,-1/c.lengths[i])
 const mid=add(left,right,1)
 const weight=dot(mid,mid)+(i>1?dot(left,left):0)+(i<c.movable?dot(right,right):0)
 if(weight>eps){
   const step=Math.min(.5,excess)/weight
   if(i>1)q.set(add(a,left,-step),j-3)
   q.set(add(b,mid,step),j)
   if(i<c.movable)q.set(add(d,right,-step),j+3)
 }
 return excess
}

// Closest admissible direction on the bend cone. If its preferred azimuth
// violates a floor or tail plane, test the intersections around that circle.
function bendCone(axis,u,c,planes){
 if(dot(axis,u)>=c.limit)return u
 const origin=add([0,0,0],axis,c.limit),radius=Math.sin(c.angle)
 const desired=add(origin,perpendicular(axis,u),radius)
 const valid=p=>planes.every(([n,h])=>dot(n,p)>=h-1e-12)
 if(valid(desired))return desired
 let best,score=-Infinity
 for(const [n,h] of planes){
   const projected=add(n,axis,-dot(n,axis)),span=norm(projected)
   if(span<=eps)continue
   const x=(h-dot(n,origin))/span
   if(Math.abs(x)>radius+eps)continue
   const [a,b,d]=axis,[e,f,g]=unit(projected)
   const side=[b*g-d*f,d*e-a*g,a*f-b*e]
   const centre=add(origin,projected,x/span),y=Math.sqrt(Math.max(0,radius*radius-x*x))
   for(const p of [add(centre,side,y),add(centre,side,-y)]){
     if(valid(p)&&dot(p,u)>score){best=p;score=dot(p,u)}
   }
 }
 return best??u
}

// A free tail must leave enough vertical distance to turn horizontal before
// it hits the floor. Search only if the current tilt would run out of room.
function clearance(c,i,y){
 const tilt=Math.PI/2
 function drop(x){
   let d=0
   for(let k=i;k<c.n&&x>0;k++,x-=c.angle)d+=c.lengths[k]*Math.sin(x)
   return d
 }
 if(drop(tilt)<=y)return -1
 let lo=0,hi=tilt
 for(let k=0;k<48;k++){
   const x=(lo+hi)*.5
   if(drop(x)>y)hi=x
   else lo=x
 }
 return -Math.sin(lo)
}

// Keep the section's own normal in every checkpoint. Transport it with the
// minimum rotation between consecutive link directions, including out of plane.
function orient(q,c,pose,previous){
 for(let k=0;k<c.n;k++){
   const j=3*k,z=c.axes+j
   const x=unit(sub(row(q,j+3),row(q,j)))
   let w=pose.z
   // Adjacent rings retain their relative twist as the chain turns.
   // Transport along the current spine, starting at the first timed axis.
   if(c.links&&k||previous){
     const prior=c.links&&k?q:previous,offset=c.links&&k?3:0
     const u=unit(sub(row(prior,j+3-offset),row(prior,j-offset))),s=1+dot(u,x)
     w=row(prior,z-offset)
     if(s>1e-7)w=add(w,add(u,x,1),-dot(w,x)/s)
   }
   q.set(perpendicular(x,w),z)
 }
}

// After symmetric constraint passes, remove the last residual exactly. With
// a second pin each candidate also has to leave a reachable tail. At a floor
// contact intersect its cone of directions with the upward half-space.
function closeLinks(q,c,pose){
 const {lengths,n,movable,ground,ranges}=c
 const end=row(q,3*n)
 for(let i=0;i<movable;i++){
   const j=i*3,r=lengths[i],a=row(q,j)
   let u=unit(sub(row(q,j+3),a))??unit(sub(pose.joints[i+1],pose.joints[i]),[1,0,0])
   let h=clamp((ground-a[1])/r,-1,1)
   if(c.angle&&!c.pinTip&&ground!==-Infinity&&i+1<n){
     // The cone projection can tilt a currently feasible direction down.
     // Bound every direction it may choose, including near the floor.
     h=Math.max(h,clearance(c,i,a[1]-ground))
   }
   const planes=c.angle&&i?(h> -1?[[[0,1,0],h]]:[]):null
   const b=c.pinTip?sub(end,a):null,d=b?norm(b):0
   if(c.pinTip&&d>eps){
     const axis=unit(b),[inner,outer,limited]=ranges[i]
     const cosine=L=>clamp((r*r+(d-L)*(d+L))/(2*d*r),-1,1)
     const lo=cosine(outer),hi=cosine(limited<=d+r?limited:inner)
     if(planes)planes.push([axis,lo],[sub([0,0,0],axis),-hi])
     let t=clamp(dot(axis,u),lo,hi)
     const y=axis[1],w=Math.sqrt(Math.max(0,1-y*y))
     // Feasible dot products with axis on the cap u.y >= h.
     if(h> -1){
       const span=w*Math.sqrt(1-h*h)
       const lower=Math.max(lo,-y>=h?-1:h*y-span)
       const upper=Math.min(hi,y>=h?1:h*y+span)
       t=lower<=upper?clamp(t,lower,upper):clamp(y,lo,hi)
     }
     const v=Math.sqrt(Math.max(0,1-t*t))
     let lateral=perpendicular(axis,u)
     if(t*y+v*lateral[1]<h&&v*w>eps){
       const up=unit(add([0,1,0],axis,-y)),side=[axis[2]/w,0,-axis[0]/w]
       const alpha=clamp((h-t*y)/(v*w),-1,1)
       const beta=Math.sqrt(1-alpha*alpha)*(dot(side,lateral)<0?-1:1)
       lateral=add(add([0,0,0],up,alpha),side,beta)
     }
     u=add(add([0,0,0],axis,t),lateral,v)
   }else if(u[1]<h){
     const v=Math.sqrt(1-h*h)
     u=add([0,h,0],unit([u[0],0,u[2]],[1,0,0]),v)
   }
   if(planes)u=unit(bendCone(unit(sub(a,row(q,j-3))),u,c,planes))
   q.set(add(a,u,r),j+3)
 }
}

function constrain(q,c,pose,previous){
 const {lengths,n,movable,ground}=c
 q.set(pose.joints[0])
 if(c.pinTip){
   check(pose.error<=1e-6,'unreachable pinned tip '+c.name)
   q.set(pose.joints[n],3*n)
 }
 const prior=c.project?(previous??q.slice()):null
 for(let pass=0;pass<c.iterations;pass++){
   let largest=0
   for(let k=0;k<n;k++){
     const i=pass%2?n-1-k:k,j=i*3
     const left=i>0,right=i<movable
     if(!left&&!right)continue
     const x=q[j+3]-q[j],y=q[j+4]-q[j+1],z=q[j+5]-q[j+2]
     const d=Math.sqrt(x*x+y*y+z*z)
     if(d<eps)continue
     const error=d-lengths[i],s=error/d/(left&&right?2:1)
     largest=Math.max(largest,Math.abs(error))
     if(left){q[j]+=s*x;q[j+1]+=s*y;q[j+2]+=s*z}
     if(right){q[j+3]-=s*x;q[j+4]-=s*y;q[j+5]-=s*z}
   }
   if(c.angle&&!(n===2&&c.pinTip))for(let k=1;k<n;k++){
     largest=Math.max(largest,limitJoint(q,c,pass%2?n-k:k))
   }
   if(ground!==-Infinity)for(let k=1;k<=movable;k++){
     const j=k*3+1
     largest=Math.max(largest,ground-q[j])
     q[j]=Math.max(ground,q[j])
   }
   if(c.project)c.project(q,prior)
   else if(largest<1e-8)break
 }
 closeLinks(q,c,pose)
}

function initial(c,pose){
 // q stores positions followed by per-link Z axes. This keeps fiberHistory's
 // accounting exact and avoids a second cache for the twist state.
 const q=new Float64Array(c.axes+3*c.n)
 for(let i=0;i<=c.n;i++)q.set(pose.joints[i],3*i)
 constrain(q,c,pose)
 orient(q,c,pose)
 return {q,prev:q}
}
function advance(c,pose,{q,prev},hit){
 const next=q.slice()
 next.set(pose.joints[0])
 // Equal point masses. The impulse is distributed across all moving joints.
 for(let i=1;i<=c.movable;i++)for(let k=0;k<3;k++){
   const j=i*3+k
   next[j]+=(q[j]-prev[j])*c.drag+c.gravity[k]*dt*dt+hit*c.impulse[k]*dt/c.mass
 }
 // Straightening spring at the interior joint, length-weighted so collinear
 // unequal links exert zero force. Equal opposite forces go to the neighbours.
 if(c.stiffness)for(let i=1;i<c.n;i++){
   const w=c.lengths[i-1]/(c.lengths[i-1]+c.lengths[i])
   for(let j=i*3;j<i*3+3;j++){
     const push=((1-w)*q[j-3]+w*q[j+3]-q[j])*.04*c.stiffness/c.mass
     next[j]+=push
     if(i>1)next[j-3]-=(1-w)*push
     if(i<c.movable)next[j+3]-=w*push
   }
 }
 constrain(next,c,pose,q)
 orient(next,c,pose,q)
 return {q:next,prev:q}
}
function describe(chain){
 const {physics:p,lengths,name,radius}=chain,n=lengths.length
 const angle=p.maxBend?p.maxBend*Math.PI/180:0
 const ranges=lengths.map((_,i)=>{
   const tail=lengths.slice(i+1),total=tail.reduce((a,b)=>a+b,0)
   // Each pair k places apart has dot product >= cos(min(pi,k*angle)).
   // This lower bound on squared reach is exact for a two-link tail.
   const inner=Math.max(0,2*Math.max(0,...tail)-total)
   let bound=0
   if(p.pinTip&&angle)for(let k=0;k<tail.length;k++){
     bound+=tail[k]*tail[k]
     for(let j=0;j<k;j++)bound+=2*tail[k]*tail[j]*Math.cos(Math.min(Math.PI,(k-j)*angle))
   }
   return [inner,total,Math.sqrt(Math.max(inner*inner,bound))]
 })
 const restLength=lengths.reduce((a,b)=>a+b,0),minReach=Math.max(0,2*Math.max(...lengths)-restLength)
 return {...p,links:chain.links,project:p.selfContact?chainContacts(n,(chain.links?1.16:1.32)*radius,p.pinTip):null,lengths,name,n,ranges,angle,limit:Math.cos(angle),axes:3*(n+1),movable:n-Number(p.pinTip),
   ground:p.floor===undefined?-Infinity:p.floor+1.32*radius,
   drag:Math.exp(-p.damping*dt),restLength,minReach,root:chain.root,target:chain.target}
}

// Dynamic chains are independent and have no kinematic kicks or contacts.
// After seeding with IK, only the pin tracks change. Avoid re-solving the
// entire rig and rebuilding unrelated render frames at every physics tick.
function anchors(c,p,seed){
 const joints=seed.joints.slice()
 joints[0]=c.root(p)
 if(c.pinTip){
   // Match solveRigChain's endpoint arithmetic, including the singular
   // direction. A rounding difference can change a later grazing contact.
   const target=c.target(p),delta=sub(target,joints[0]),d=Math.hypot(...delta)
   const reach=clamp(d,c.minReach,c.restLength)
   const axis=d<1e-8?[1,0,0]:delta.map(x=>x*(1/d))
   joints[c.n]=add(joints[0],axis,reach)
   check(Math.hypot(...sub(joints[c.n],target))<=1e-6,'unreachable pinned tip '+c.name)
 }
 return {joints,error:0}
}
function metrics(c,pose){
 let maxEdgeError=0,maxPenetration=0,length=0,maxBendError=0,previous
 for(let k=0;k<=c.n;k++){
   const p=pose.joints[k]
   maxPenetration=Math.max(maxPenetration,c.ground-p[1])
   if(!k)continue
   const d=norm(sub(p,pose.joints[k-1]))
   length+=d
   maxEdgeError=Math.max(maxEdgeError,Math.abs(d-c.lengths[k-1]))
   if(c.angle){
     const axis=unit(sub(p,pose.joints[k-1]))
     if(previous)maxBendError=Math.max(maxBendError,Math.acos(clamp(dot(axis,previous),-1,1))*180/Math.PI-c.maxBend)
     previous=axis
   }
 }
 return {chain:c.name,restLength:c.restLength,length,maxEdgeError,maxPenetration,maxBendError,overreach:c.pinTip?pose.error:0}
}

export function chainDynamics(rig,clock,sample){
 const chains=rig.chains.filter(c=>c.physics).map(describe)
 const origin=sample(rig,clock.progress(0),clock.kick(0)).poses
 const start=chains.map(c=>initial(c,origin.get(c.name)))
 const {state,cacheInfo}=fiberHistory(start,clock.duration,(s,j)=>{
   const p=clock.progress((j+1)*dt),hit=hitAt(clock,j)
   return chains.map((c,i)=>advance(c,anchors(c,p,origin.get(c.name)),s[i],hit))
 })
 function at(t,pose,measure){
   check(Number.isFinite(t)&&t>=-31&&t<=930,'time outside the offline timeline')
   const time=Math.max(0,t)*FIBER_HZ,tick=Math.floor(time+1e-9),mix=time-tick
   const a=state(tick),b=mix>1e-9?state(tick+1):a
   for(const [i,c] of chains.entries()){
     const current=pose.poses.get(c.name)
     let q=a[i].q
     // Correct interpolated positions to preserve rod lengths and exact
     // animated pins without modifying any stored trajectory.
     if(a!==b||t<0){
       q=q.slice()
       for(let j=0;j<c.axes;j++)q[j]+=(b[i].q[j]-q[j])*mix
       constrain(q,c,current,a[i].q)
       orient(q,c,current,a[i].q)
     }
     const axesZ=[]
     for(let k=0;k<=c.n;k++){
       current.joints[k]=row(q,k*3)
       axesZ.push(row(q,c.axes+3*Math.min(k,c.n-1)))
     }
     current.axesZ=axesZ
     current.z=axesZ[0]
     if(measure){
       const m=metrics(c,current)
       if(c.project){
         m.contactDepth=c.project(q,q,true)
         m.maxPenetration=Math.max(m.maxPenetration,m.contactDepth)
       }
       measure(m)
     }
   }
   return pose
 }
 return {at,cacheInfo}
}
