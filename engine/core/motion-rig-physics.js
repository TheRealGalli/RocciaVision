// Fixed-step Verlet integration with position-based distance and contact
// constraints. The render clock never advances the solver by a variable dt.
import {contactOptions,contactSolver} from './rig-contacts.js'
import {driveCurve} from './elastic-drive.js'
export const FIBER_HZ=120
const dt=1/FIBER_HZ, eps=1e-10
const norm=(x,y,z)=>Math.sqrt(x*x+y*y+z*z)
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi))
const fields=['segments','iterations','mass','slack','gravity','damping','radius','floor','spheres','impulse','drive','guide','compliance','stiffness','contacts','path','pins','friction']
function check(ok,msg){if(!ok)throw Error('motion_rig: physics '+msg)}
function range(v,lo,hi,name,int=false){
 check(Number.isFinite(v)&&v>=lo&&v<=hi&&(!int||Number.isInteger(v)),name+' must be '+lo+'..'+hi)
 return v
}
function vector(v,name,max){
 check(Array.isArray(v)&&v.length===3,name+' requires XYZ')
 return v.map(q=>range(q,-max,max,name))
}
function keys(o,allowed){
 check(o&&typeof o==='object'&&!Array.isArray(o),'requires an object')
 for(const k of Object.keys(o))check(allowed.includes(k),'unknown field '+k)
}
export function fiberConfig(o,links){
 if(o===undefined)return
 keys(o,fields)
 const {segments=12,iterations=12,mass=1,slack=1.12,gravity=[0,-680,0],damping=1.6,radius=2,
   floor,spheres=[],impulse=[0,0,0],guide=0,compliance=0,stiffness=o.contacts?0:.22}=o
 range(segments,4,o.contacts===true?60:24,'segments',true);range(iterations,2,32,'iterations',true)
 range(mass,.05,100,'mass');range(slack,1,3,'slack')
 range(damping,0,40,'damping');range(radius,0,300,'radius')
 range(stiffness,0,1,'stiffness');range(guide,0,200,'guide');range(compliance,0,.01,'compliance')
 if(floor!==undefined)range(floor,-1800,1800,'floor')
 check(Array.isArray(spheres)&&spheres.length<=6,'expected at most six spheres')
 const obstacles=spheres.map(q=>{
   keys(q,['center','radius'])
   const center=typeof q.center==='string'?links.get(q.center):vector(q.center,'sphere.center',900)
   check(center,'unknown sphere center')
   return {center,radius:range(q.radius,.1,900,'sphere.radius')}
 })
 let drive
 if(o.drive!==undefined){
   keys(o.drive,['signal','force'])
   const {signal,force}=o.drive
   check(typeof signal==='string'&&/^[a-zA-Z][a-zA-Z0-9_]{0,59}$/.test(signal),'invalid drive.signal')
   drive={signal,force:vector(force,'drive.force',5000),gain:1}
 }
 return {...contactOptions(o,segments,radius),segments,iterations,mass,slack,drive,gravity:vector(gravity,'gravity',5000),damping,radius,
   floor,spheres:obstacles,impulse:vector(impulse,'impulse',3000),guide,compliance,stiffness}
}
function geometry(config,pose){
 const {id,segments:n,from,to,spheres,radius}=config
 const point=q=>pose.poses.get(q.name).joints[q.index]
 const a=point(from),b=point(to),bend=pose.frames[id].bend
 const distance=norm(a[0]-b[0],a[1]-b[1],a[2]-b[2])
 const obstacles=spheres.map(s=>({c:Array.isArray(s.center)?s.center:point(s.center),r:s.radius+radius}))
 return {a,b,bend,obstacles,distance,edge:Math.max(distance,config.length)/n}
}
function anchor(q,{a,b}){
 q.set(a,0);q.set(b,q.length-3)
}
// Project the closest point on every segment, including between particles.
// Barycentric weights distribute a correction without moving pinned tips.
function collide(q,{obstacles},floor){
 const end=q.length-3
 for(const {c,r} of obstacles){
   for(let j=0;j<end;j+=3){
     const x=q[j]-c[0],y=q[j+1]-c[1],z=q[j+2]-c[2]
     const dx=q[j+3]-q[j],dy=q[j+4]-q[j+1],dz=q[j+5]-q[j+2]
     const t=clamp(-(x*dx+y*dy+z*dz)/(dx*dx+dy*dy+dz*dz+eps),0,1)
     let nx=x+dx*t,ny=y+dy*t,nz=z+dz*t
     const d=norm(nx,ny,nz)
     if(d>=r)continue
     const left=j?1-t:0,right=j+3<end?t:0,weight=left*left+right*right
     if(weight<eps)continue
     if(d<eps){
       // A segment exactly through the centre has no preferred normal.
       if(Math.abs(dx)>Math.abs(dy)){nx=-dz;ny=0;nz=dx}
       else{nx=0;ny=-dz;nz=dy}
       if(norm(nx,ny,nz)<eps)nz=1
     }
     const step=Math.min(2*r,(r-d)/weight)/(d<eps?norm(nx,ny,nz):d)
     q[j]+=left*step*nx;q[j+1]+=left*step*ny;q[j+2]+=left*step*nz
     q[j+3]+=right*step*nx;q[j+4]+=right*step*ny;q[j+5]+=right*step*nz
   }
 }
 if(floor!==undefined)for(let j=4;j<end;j+=3)q[j]=Math.max(q[j],floor)
}
// Sparse Newton correction after the local passes. Adjacent edges
// share exactly one mass, so the distance Jacobian times its transpose is
// tridiagonal. Resolve all hard links together to remove the residual
// stretch left near a suddenly moved anchor. Skip for compliant springs.
function tighten(q,f,g,floor,weights){
 const n=f.segments,{directions:v,upper,rhs,trial}=f.scratch
 for(let iteration=0;iteration<2;iteration++){
   let largest=0
   for(let i=0;i<n;i++){
     const j=3*i,x=q[j+3]-q[j],y=q[j+4]-q[j+1],z=q[j+5]-q[j+2]
     const length=norm(x,y,z),error=(f.edges?f.edges[i]:g.edge)-length
     if(length<eps)return
     largest=Math.max(largest,Math.abs(error))
     const a=v[j]=x/length,b=v[j+1]=y/length,c=v[j+2]=z/length
     const left=i&&(!weights||weights[i])?-(a*v[j-3]+b*v[j-2]+c*v[j-1]):0
     const free=weights?Number(!!weights[i])+Number(!!weights[i+1]):i===0||i===n-1?1:2
     const pivot=free+1e-7-(i?left*left*upper[i-1]:0)
     // Store the reciprocal pivot until the following edge sets upper.
     rhs[i]=(error-(i?left*rhs[i-1]:0))/pivot
     upper[i]=1/pivot
     if(i)upper[i-1]*=left
   }
   if(largest<1e-6)return
   for(let i=n-2;i>=0;i--)rhs[i]-=upper[i]*rhs[i+1]
   trial.set(q)
   for(let i=1;i<n;i++)if(!weights||weights[i])for(let j=i*3;j<i*3+3;j++){
     const delta=v[j-3]*rhs[i-1]-v[j]*rhs[i]
     if(Math.abs(delta)>(f.edges?Math.min(f.edges[i-1],f.edges[i]):g.edge)*.3)return
     trial[j]+=delta
   }
   if(!weights){
     collide(trial,g,floor)
     if(g.obstacles.length)collide(trial,g,floor)
   }
   // Near a singular straight line or conflicting contacts keep the
   // bounded local solution if the nonlinear residual would get worse.
   for(let j=0;j<3*n;j+=3){
     const length=norm(trial[j+3]-trial[j],trial[j+4]-trial[j+1],trial[j+5]-trial[j+2])
     if(Math.abs(length-(f.edges?f.edges[j/3]:g.edge))>=largest)return
   }
   q.set(trial)
 }
}
function project(q,f,g,iterations=f.iterations){
 const n=f.segments,alpha=f.compliance/(dt*dt),floor=f.floor===undefined?undefined:f.floor+f.radius
 const lambda=alpha?new Float64Array(n):null
 anchor(q,g)
 for(let pass=0;pass<iterations;pass++){
   // Weak three-point bending constraints suppress folding at individual
   // nodes. The mass-weighted corrections sum to zero away from anchors.
   if(f.bending&&pass*2<iterations)for(let k=1;k<n;k++){
     const i=pass&1?n-k:k,j=i*3
     const left=i>1 ? .5 : 0,right=i<n-1 ? .5 : 0
     for(let c=j;c<j+3;c++){
       const v=((q[c-3]+q[c+3])*.5-q[c])*f.bending/(1+.5*(left+right))
       q[c]+=v;q[c-3]-=left*v;q[c+3]-=right*v
     }
   }
   // Alternate solve direction so one side is not always tighter.
   for(let k=0;k<n;k++){
     const i=pass&1?n-1-k:k,j=i*3
     let dx=q[j+3]-q[j],dy=q[j+4]-q[j+1],dz=q[j+5]-q[j+2]
     const d=norm(dx,dy,dz)
     if(d<eps){dx=1;dy=dz=0}
     const l=i?f.invMass:0,r=i+1<n?f.invMass:0
     const change=(g.edge-d-(lambda?alpha*lambda[i]:0))/(l+r+alpha)
     if(lambda)lambda[i]+=change
     const step=change/(d<eps?1:d)
     q[j]-=dx*step*l;q[j+1]-=dy*step*l;q[j+2]-=dz*step*l
     q[j+3]+=dx*step*r;q[j+4]+=dy*step*r;q[j+5]+=dz*step*r
   }
   collide(q,g,floor)
 }
 if(!alpha)tighten(q,f,g,floor)
 return q
}
function initial(f,g){
 if(f.rest){
   const q=f.rest.slice()
   for(const [k,p] of [[0,g.a],[q.length-3,g.b]])if(p.some((v,i)=>Math.abs(q[k+i]-v)>1e-5))check(false,'path endpoints must match initial anchors')
   return {q,prev:q}
 }
 // A circular arc whose equally spaced chords add up to the rest length.
 // Start at zero velocity, using the authored bend as the hanging direction.
 const n=f.segments,q=new Float64Array((n+1)*3),{a,b,distance:d,bend}=g
 const axis=a.map((v,k)=>(b[k]-v)/(d||1))
 let down=bend
 if(norm(...down)<eps){
   const dot=axis.reduce((s,v,k)=>s+v*f.gravity[k],0)
   down=f.gravity.map((v,k)=>v-axis[k]*dot)
 }
 if(norm(...down)<eps)down=Math.abs(axis[0])>.8?[-axis[1],axis[0],0]:[0,-axis[2],axis[1]]
 const size=norm(...down)
 down=size<eps?[0,-1,0]:down.map(v=>v/size)
 let lo=0,hi=Math.PI
 for(let k=0;k<50;k++){
   const h=(lo+hi)/2
   if(g.edge*Math.sin(h)/Math.sin(h/n)>d)lo=h
   else hi=h
 }
 const h=(lo+hi)/2,rad=g.edge/(2*Math.sin(h/n))
 for(let i=1;i<n;i++){
   const t=i/n,beta=h*(2*t-1)
   const u=h<1e-6?t*d:d/2+rad*Math.sin(beta)
   const v=h<1e-6?0:rad*(Math.cos(beta)-Math.cos(h))
   for(let k=0;k<3;k++)q[i*3+k]=a[k]+axis[k]*u+down[k]*v
 }
 project(q,f,g)
 // Relax initial contacts before setting velocity to zero. A bent guide
 // can start across a collider, especially at the first kick.
 if(!f.compliance&&(f.floor!==undefined||g.obstacles.length)){
   const settle={...f,bending:0}
   for(let i=0;i<8&&metrics(f,g,q).maxEdgeError>1e-4;i++)project(q,settle,g,32)
 }
 return {q,prev:q}
}
function step(f,g,state,impulse,tick){
 const area=f.curve?.impulse(tick)??0
 const {q,prev}=state,n=f.segments,next=new Float64Array(q.length)
 for(let i=1;i<n;i++){
   const t=i/n,w=4*t*(1-t)
   for(let k=0;k<3;k++){
     const j=i*3+k
     const guide=g.a[k]*(1-t)+g.b[k]*t+g.bend[k]*w
     const acceleration=f.gravity[k]+f.guide*(guide-q[j])/f.mass
     next[j]=q[j]+(q[j]-prev[j])*f.drag+acceleration*dt*dt+f.impulse[k]*w*impulse*dt/f.mass
     // The envelope integral already contains one dt. Project after all forces.
     if(area)next[j]+=f.drive.force[k]*w*area*dt/f.mass
   }
 }
 return {q:f.contacts?next:project(next,f,g),prev:q}
}
export function hitAt(clock,tick){
 // Apply each hit at the first fixed tick on or after it, never early.
 const hits=clock.hits
 if(!hits?.length)return 0
 const start=clock.from+(tick-1)*dt,end=clock.from+tick*dt
 let lo=0,hi=hits.length
 while(lo<hi){
   const m=(lo+hi)>>1
   if(tick===0?hits[m][0]<clock.from-1e-9:hits[m][0]<=start+1e-9)lo=m+1
   else hi=m
 }
 let strength=0
 for(let i=lo;i<hits.length&&hits[i][0]<=end+1e-9;i++)strength+=clamp(hits[i][1],0,1)
 return Math.min(strength,1)
}
function remember(map,tick,state,max){
 map.set(tick,state)
 if(map.size>max)map.delete(map.keys().next().value)
}
// Measured centreline residuals, including constraints incompatible with a
// pinned endpoint. These are geometric values, independent of pixel scale.
function metrics(f,g,q){
 let length=0,maxEdgeError=0,maxPenetration=0
 const n=f.segments
 for(let j=0;j<q.length;j+=3){
   if(f.floor!==undefined)maxPenetration=Math.max(maxPenetration,f.floor+f.radius-q[j+1])
   if(j===3*n)break
   const dx=q[j+3]-q[j],dy=q[j+4]-q[j+1],dz=q[j+5]-q[j+2]
   const d=norm(dx,dy,dz)
   length+=d
   maxEdgeError=Math.max(maxEdgeError,Math.abs(d-(f.edges?f.edges[j/3]:f.length/n)))
   for(const {c,r} of g.obstacles){
     const x=q[j]-c[0],y=q[j+1]-c[1],z=q[j+2]-c[2]
     const t=clamp(-(dx*x+dy*y+dz*z)/(d*d+eps),0,1)
     maxPenetration=Math.max(maxPenetration,r-norm(x+t*dx,y+t*dy,z+t*dz))
   }
 }
 return {part:f.id,restLength:f.length,length,maxEdgeError,maxPenetration,overreach:Math.max(0,g.distance-f.length)}
}
// Immutable snapshots. Recent ticks serve the second shutter sample. Sparse
// checkpoints bound memory and make backwards jumps cheap without rounding.
export function fiberSimulation(rig,clock,sample){
 const curves=new Map()
 const fibers=rig.parts.filter(part=>part.physics).map(part=>{
   const f=rig.fibers[part.index],p=part.physics
   const n=p.segments,scratch={directions:new Float64Array(3*n),upper:new Float64Array(n),
     rhs:new Float64Array(n),trial:new Float64Array(3*(n+1))}
   const signal=p.drive?.signal
   if(signal&&!curves.has(signal))curves.set(signal,driveCurve(p.drive,clock.tables,
     (clock.songStart??0)+clock.from,(clock.duration??930)+(clock.tail??0),FIBER_HZ,'motion_rig: physics.drive'))
   return {...p,curve:curves.get(signal),id:part.id,scratch,from:f.from,to:f.to,drag:Math.exp(-p.damping*dt),
     bending:1-(1-p.stiffness)**(1/Math.ceil(p.iterations/2)),invMass:(p.segments-1)/p.mass,length:p.pathLength??rig.rest.frames[part.id].size[0]*p.slack}
 })
 const atTick=tick=>{
   const t=tick*dt
   return sample(rig,clock.progress(t),clock.kick(t))
 }
 const pose=atTick(0),start=fibers.map(f=>initial(f,geometry(f,pose)))
 const resolve=contactSolver(fibers,tighten)
 if(resolve){
   const first=start.map(s=>({q:s.q.slice()}))
   resolve(start,first,fibers.map(f=>geometry(f,pose)),clock.progress(0))
 }
 const {state,cacheInfo}=fiberHistory(start,clock.duration,(s,j)=>{
   const pose=atTick(j+1),impulse=hitAt(clock,j)
   if(!resolve)return fibers.map((f,i)=>step(f,geometry(f,pose),s[i],impulse,j))
   const shapes=fibers.map(f=>geometry(f,pose))
   const next=fibers.map((f,i)=>step(f,shapes[i],s[i],impulse,j))
   resolve(next,s,shapes,clock.progress((j+1)*dt))
   return next
 })
 function at(t,current,measure){
   check(Number.isFinite(t)&&t>=-31&&t<=930,'time outside the offline timeline')
   const time=Math.max(0,t),index=time*FIBER_HZ
   const tick=Math.floor(index+1e-9),mix=Math.max(0,index-tick)
   const a=state(tick),b=mix>1e-9?state(tick+1):a
   const pose=current??sample(rig,clock.progress(time),clock.kick(time))
   let contactPose
   if(resolve){
     contactPose=a.map(({q,depth,blocked},i)=>fibers[i].contacts?{q:q.slice(),depth,blocked}:null)
     if(a!==b||t<0){
       for(const [i,s] of contactPose.entries())if(fibers[i].contacts){
         for(let j=0;j<s.q.length;j++)s.q[j]+=(b[i].q[j]-s.q[j])*mix
       }
       resolve(contactPose,a,fibers.map(f=>geometry(f,pose)),clock.progress(time),true)
     }
   }
   return fibers.map((f,i)=>{
     const g=geometry(f,pose),q=f.contacts?contactPose[i].q:a[i].q.slice()
     if(!f.contacts){
       if(a!==b)for(let j=0;j<q.length;j++)q[j]+=(b[i].q[j]-q[j])*mix
       // Off-grid samples only interpolate. Never integrate another fraction
       // of a step or feed display corrections back into the fixed trajectory.
       if(a!==b||t<0){
         for(let j=1;j<f.segments;j++){
           const w=j/f.segments
           for(let k=0;k<3;k++)q[3*j+k]+=(g.a[k]-q[k])*(1-w)+(g.b[k]-q[q.length-3+k])*w
         }
         anchor(q,g)
         collide(q,g,f.floor===undefined?undefined:f.floor+f.radius)
       }else anchor(q,g)
     }
     if(measure){
       const m=metrics(f,g,q)
       if(f.contacts){
         m.contactDepth=contactPose[i].depth
         m.blockedContact=contactPose[i].blocked
         m.maxPenetration=Math.max(m.maxPenetration,m.contactDepth)
       }
       if(f.drive){
         m.signal=f.drive.signal
         m.level=tick>0?(f.curve?.impulse(tick-1)??0)*FIBER_HZ:0
       }
       measure(m)
     }
     return {id:f.id,nodes:q,length:f.length}
   })
 }
 return {at,cacheInfo}
}

// Both moving rigs and strings attached to existing parts use this clock.
// The integrator never mutates a state already exposed to a shutter or a seek.
export function fiberHistory(start,duration,advance){
 const recent=new Map(),saved=new Map()
 const interval=FIBER_HZ*Math.max(2,Math.ceil((duration??0)/64))
 let latest=0
 function state(tick){
   if(tick===0)return start
   if(recent.has(tick))return recent.get(tick)
   if(saved.has(tick))return saved.get(tick)
   // The next progressive sample can start from the last immutable
   // state directly. Only a backwards miss needs a checkpoint search.
   let from=tick>latest?latest:0,s=from?recent.get(from):start
   if(!from)for(const map of [recent,saved])for(const [k,v] of map)if(k>from&&k<tick){from=k;s=v}
   for(let j=from;j<tick;j++){
     s=advance(s,j)
     if((j+1)%interval===0)remember(saved,j+1,s,64)
     if(tick-j<=12)remember(recent,j+1,s,16)
   }
   latest=tick
   return s
 }
 function cacheInfo(){
   const arrays=new Set()
   for(const state of [start,...recent.values(),...saved.values()])for(const {q,prev} of state){
     arrays.add(q);arrays.add(prev)
   }
   return {checkpoints:saved.size,recent:recent.size,arrayBytes:[...arrays].reduce((s,a)=>s+a.byteLength,0)}
 }
 return {state,cacheInfo}
}
