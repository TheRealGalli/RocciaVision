// CPU rigid grains, in the author's length / mass / second units.
// Capsules have a spherical inertia approximation and one continuous spine.
// Boxes keep their corners and their three moments, see rigid-box.js.
// State is separate from the decorative GPU sand world.
import {checkLinearCCD,firstCrossing,addCCD,warnCCD} from './rigid-ccd.js'
import {selectGranularPairs} from './granular-pairs.js'
import {axialPatch,boxInertia,boxContacts,frameBox,momentum,planeContacts,turn} from './rigid-box.js'
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const norm=a=>Math.sqrt(dot(a,a))
const add=(a,b,s)=>[a[0]+s*b[0],a[1]+s*b[1],a[2]+s*b[2]]
function move(a,b,s){a[0]+=s*b[0];a[1]+=s*b[1];a[2]+=s*b[2]}
const zero=[0,0,0],clamp=(x,l,h)=>Math.max(l,Math.min(h,x))
function check(ok,msg){if(!ok)throw Error('granular: '+msg)}
function fields(o,names){
 check(o&&typeof o==='object'&&!Array.isArray(o),'expected an object')
 for(const k of Object.keys(o))check(names.includes(k),'unknown field '+k)
}
function number(x,lo,hi,name,int=false){
 check(Number.isFinite(x)&&x>=lo&&x<=hi&&(!int||Number.isInteger(x)),name+' outside '+lo+'..'+hi)
 return x
}
function vector(a,name,n=3){
 check(Array.isArray(a)&&a.length===n&&Array.from(a).every(x=>Number.isFinite(x)&&Math.abs(x)<=1e12),name+' needs '+n+' finite components')
 return a.slice()
}
function unit(a){
 const m=Math.hypot(...a)
 check(m>1e-14,'zero axis or rotation')
 return a.map(v=>v/m)
}
// A support follows positions of its own. A list is linear between its rows,
// Node callers can pass a function of the time in seconds.
function path(track){
 if(track===undefined)return
 if(typeof track==='function')return track
 check(Array.isArray(track)&&track.length>0&&track.length<=200000,'track needs rows of [time,x,y,z]')
 const rows=track.map(q=>vector(q,'track row',4))
 for(let i=1;i<rows.length;i++)check(rows[i][0]>rows[i-1][0],'track times must increase')
 return t=>{
   let lo=0,hi=rows.length-1
   if(t<=rows[0][0])return rows[0].slice(1)
   if(t>=rows[hi][0])return rows[hi].slice(1)
   while(hi-lo>1){const m=lo+hi>>1;if(rows[m][0]<=t)lo=m;else hi=m}
   const a=rows[lo],b=rows[hi],k=(t-a[0])/(b[0]-a[0])
   return [1,2,3].map(i=>a[i]+(b[i]-a[i])*k)
 }
}
function kickList(list=[]){
 check(Array.isArray(list)&&list.length<=4096,'kicks needs a list')
 return list.map(q=>{
   fields(q,['time','velocity','angularVelocity'])
   return {time:number(q.time,0,1e9,'kick time'),velocity:vector(q.velocity??zero,'kick velocity'),angularVelocity:vector(q.angularVelocity??zero,'kick angularVelocity')}
 }).sort((a,b)=>a.time-b.time)
}
function box(o,index){
 fields(o,['id','position','rotation','velocity','angularVelocity','heldVelocity','heldAngularVelocity','mass','size','release','restitution','friction','inertia','fixed','track','spring','kicks','planar'])
 const {size,mass=1,inertia,fixed=false,spring,planar=false}=o
 check(typeof planar==='boolean','planar must be boolean')
 const lengths=vector(size,'size');for(const v of lengths)number(v,1e-10,2e9,'size')
 check(spring===undefined||fixed,'spring belongs to a fixed body')
 if(spring!==undefined){fields(spring,['hz','damping']);number(spring.hz,1e-6,1e5,'spring.hz');number(spring.damping??.3,0,10,'spring.damping')}
 number(mass,1e-15,1e15,'mass')
 const moments=inertia===undefined?boxInertia(mass,lengths):vector(inertia,'inertia');for(const v of moments)number(v,1e-40,1e36,'inertia')
 // Validate what every body shares through the round grain of the same reach.
 const {size:_,inertia:__,spring:___,planar:____,...rest}=o,reach=Math.hypot(...lengths)/2
 const b=grain({...rest,radius:Math.min(...lengths)/2},index)
 if(planar)check(Math.hypot(b.rotation[0],b.rotation[1])<1e-9,'a planar body turns only about Z')
 return Object.assign(b,{box:lengths.map(v=>v/2),moments,inertia:moments,half:reach,length:2*reach,axes:[[1,0,0],[0,1,0],[0,0,1]],
   planar,depth:b.position[2],...(spring?{spring:{w:2*Math.PI*spring.hz,z:spring.damping??.3},home:b.position.slice()}:{})})
}
function grain(o,index){
 if(o?.size!==undefined)return box(o,index)
 fields(o,['id','position','rotation','velocity','angularVelocity','heldVelocity','heldAngularVelocity','mass','radius','length','axis','release','restitution','friction','inertia','fixed','track','kicks'])
 const {id=index,rotation=[0,0,0,1],velocity=zero,angularVelocity=zero,axis=[0,1,0],mass=1,
   radius,length=2*radius,release=0,restitution=.25,friction=.45,fixed=false,track,kicks}=o
 check(typeof fixed==='boolean','fixed must be boolean')
 check(!fixed||o.release===undefined,'a fixed body has no release')
 check(typeof id==='string'&&id.length>0&&id.length<=128||Number.isSafeInteger(id),'bad body id')
 number(mass,1e-15,1e15,'mass');number(radius,1e-10,1e9,'radius');number(length,2*radius,2e10,'length')
 number(release,0,1e9,'release');number(restitution,0,1,'restitution');number(friction,0,4,'friction')
 const half=length*.5-radius,inertia=o.inertia??mass*(.4*radius*radius+half*half/3)
 number(inertia,1e-40,1e36,'inertia')
 return {id,index,position:vector(o.position,'position'),rotation:unit(vector(rotation,'rotation',4)),
   velocity:vector(velocity,'velocity'),angularVelocity:vector(angularVelocity,'angularVelocity'),mass,
   heldVelocity:vector(o.heldVelocity??zero,'heldVelocity'),heldAngularVelocity:vector(o.heldAngularVelocity??zero,'heldAngularVelocity'),
   radius,length,axis:unit(vector(axis,'axis')),release:fixed?Infinity:release,restitution,friction,inertia,active:!fixed&&release===0,
   fixed,track:path(track),kicks:kickList(kicks),kick:0,
   inv:0,spin:0,half,d:[0,0,0],lo:[0,0,0],hi:[0,0,0]}
}
function orient(b){
 const [x,y,z,w]=b.rotation,[a,c,d]=b.axis
 const i=2*(y*d-z*c),j=2*(z*a-x*d),k=2*(x*c-y*a)
 b.d[0]=a+w*i+y*k-z*j
 b.d[1]=c+w*j+z*i-x*k
 b.d[2]=d+w*k+x*j-y*i
}
function advanceBox(b,g,end,h,freeFall){
 if(b.spring){
   // A yielding support. It never turns, it gives way and swings back.
   const goal=b.track?b.track(end):b.home,{w,z}=b.spring,was=b.track&&h>0?b.track(end-h):goal
   b.active=true;b.inv=1/b.mass;b.spin=0
   for(let k=0;k<3;k++)if(h>0){
     const v=(goal[k]-was[k])/h
     b.velocity[k]+=(w*w*(goal[k]-b.position[k])+2*z*w*(v-b.velocity[k]))*h
     b.position[k]+=b.velocity[k]*h
   }
   return frameBox(b)
 }
 b.active=end>=b.release
 b.inv=b.active?1/b.mass:0
 b.spin=b.active?1:0
 const dt=Math.min(h,end-b.release)
 if(dt>0){
   // In flight the parabola is exact. On a support the fall of this step is
   // cancelled by the contact, so adding it here would creep down a slope.
   move(b.position,b.velocity,dt);if(freeFall||!b.touch)move(b.position,g,.5*dt*dt);move(b.velocity,g,dt)
   const speed=norm(b.angularVelocity)
   if(speed>0){
     const L=momentum(b)
     rotate(b,dt,speed);frameBox(b)
     b.angularVelocity=turn(b,L)
   }
 }
 frameBox(b)
}
// Pushes act between two ticks, on the first one at or after their time.
function kick(b,time){
 while(b.kick<b.kicks.length&&b.kicks[b.kick].time<=time+1e-9){
   const q=b.kicks[b.kick++];move(b.velocity,q.velocity,1);move(b.angularVelocity,q.angularVelocity,1)
 }
}
// Keep a body in the plane it started from: it may only turn about Z.
function flatten(b){
 b.velocity[2]=0;b.angularVelocity[0]=b.angularVelocity[1]=0;b.position[2]=b.depth
 const q=b.rotation,m=Math.hypot(q[2],q[3]);q[0]=q[1]=0;q[2]/=m;q[3]/=m
}
function rotate(b,dt,speed){
 // Record the rate actually integrated, after kicks and before a contact
 // can stop the body. Held launch velocities never enter this path.
 if(b.spinMeter&&speed>b.spinMeter.peak)b.spinMeter.peak=speed
 const omega=b.angularVelocity,q=b.rotation,[x,y,z,w]=q,t=.5*dt*speed,c=Math.cos(t),s=Math.sin(t)/speed
 const a=omega[0]*s,r=omega[1]*s,d=omega[2]*s
 q[0]=c*x+a*w+r*z-d*y;q[1]=c*y+r*w+d*x-a*z;q[2]=c*z+d*w+a*y-r*x;q[3]=c*w-a*x-r*y-d*z
 const scale=1/Math.sqrt(dot(q,q)+q[3]*q[3])
 for(let k=0;k<4;k++)q[k]*=scale
}
function advance(b,g,end,h,freeFall=false){
 // Evaluate a held pose up to the exact release, including a partial tick.
 // Keep launch velocity independent of the velocity imparted while held.
 if(b.track&&!b.spring&&!b.active&&end-h<b.release){
   const t=Math.min(end,b.release),p=b.track(t),dt=t-(end-h)
   for(let k=0;k<3;k++){
     if(dt>1e-12)b.heldVelocity[k]=(p[k]-b.position[k])/dt
     b.position[k]=p[k]
   }
 }
 if(b.box)return advanceBox(b,g,end,h,freeFall)
 const dt=Math.min(h,end-b.release)
 b.active=end>=b.release
 b.inv=b.active?1/b.mass:0
 b.spin=b.active?1/b.inertia:0
 if(dt>0){
   move(b.position,b.velocity,dt);move(b.position,g,.5*dt*dt);move(b.velocity,g,dt)
   const speed=norm(b.angularVelocity)
   if(speed>0)rotate(b,dt,speed)
 }
 orient(b)
 for(let k=0;k<3;k++){
   const ext=b.radius+b.half*Math.abs(b.d[k])
   b.lo[k]=b.position[k]-ext;b.hi[k]=b.position[k]+ext
 }
}

// Nearest points of two finite axes. Prefer the overlap midpoint for
// parallel axes so a head-on broadside impact doesn't create false spin.
function contact(a,b){
 const w=sub(a.position,b.position),u=a.d,v=b.d
 const r=a.radius+b.radius,p=u[0]*v[0]+u[1]*v[1]+u[2]*v[2],du=dot(u,w),dv=dot(v,w)
 const den=1-p*p
 let s=0
 if(den>1e-12)s=clamp((p*dv-du)/den,-a.half,a.half)
 else{
   const lo=Math.max(-a.half,-du-b.half),hi=Math.min(a.half,-du+b.half)
   if(hi>=lo)s=(lo+hi)*.5
 }
 const t=clamp(dv+p*s,-b.half,b.half)
 s=clamp(p*t-du,-a.half,a.half)
 const n=add(add(w,u,s),v,-t),d=norm(n)
 if(d>r)return
 if(d>r*1e-12){n[0]/=d;n[1]/=d;n[2]/=d}
 else{
   // Intersecting axes have no unique normal. Separate perpendicular
   // to both spines, or transverse to their common axis when parallel.
   let axis=a.half&&b.half?cross(u,v):zero
   const incoming=sub(b.active?b.velocity:b.heldVelocity,a.active?a.velocity:a.heldVelocity)
   if(norm(axis)<1e-10){
     const spine=a.half?u:b.half?v:null
     axis=spine?add(incoming,spine,-dot(incoming,spine)):incoming
     if(norm(axis)<1e-12)axis=spine?cross(spine,Math.abs(spine[0])<.9?[1,0,0]:[0,1,0]):[1,0,0]
   }
   const sign=dot(axis,incoming)<0?-1:1
   const scale=sign/norm(axis)
   for(let k=0;k<3;k++)n[k]=scale*axis[k]
 }
 const depth=r-d
 return {n,depth,point:add(add(a.position,u,s),n,.5*depth-a.radius)}
}
const at=(body,arm)=>body.active?add(body.velocity,cross(body.angularVelocity,arm),1):
 body.id===null?zero:add(body.heldVelocity,cross(body.heldAngularVelocity,arm),1)
function effective(a,b,ra,rb,n){
 const x=cross(ra,n),y=cross(rb,n)
 return a.inv+b.inv+a.spin*dot(x,x)+b.spin*dot(y,y)
}
function apply(a,b,ra,rb,n,j){
 if(a.inv){move(a.velocity,n,j*a.inv);move(a.angularVelocity,cross(ra,n),j*a.spin)}
 if(b.inv){move(b.velocity,n,-j*b.inv);move(b.angularVelocity,cross(rb,n),-j*b.spin)}
}
// Several points can carry the same box. Impulses accumulate over the passes,
// so an early push that proves too strong can be taken back, never below zero.
function gather(a,b,list,world){
 const out=[]
 for(const {n,point,depth,axial} of list){
   const ra=sub(point,a.position),rb=b.id!==null?sub(point,b.position):zero
   const speed=-dot(n,sub(at(a,ra),at(b,rb)))
   const e=speed<=world.bounceThreshold?0:Math.min(a.restitution,b.restitution)
   let inverse=a.inv+b.inv
   if(!axial){
     const xa=cross(ra,n),xb=cross(rb,n)
     inverse+=dot(xa,turn(a,xa))
     inverse+=dot(xb,turn(b,xb))
   }
   out.push({n,point,depth,ra,rb,axial,speed,goal:e*speed,mass:1/inverse,p:0,f:[0,0,0]})
 }
 // Start from the push that held the same corner a moment ago. Resting boxes
 // then agree in a few passes instead of trembling.
 const old=world.held.get(pairKey(a,b,world))
 // A corner already in touch does not bounce again.
 if(old)for(const c of out){
   const near=old.find(q=>norm(sub(q.arm,c.ra))<.04*(a.box??b.box)[0])
   if(!near)continue
   c.goal=0
   if(c.axial)continue
   c.p=.95*near.p;c.f=near.f.map(v=>.95*v)
   push(a,b,c,[0,1,2].map(k=>c.n[k]*c.p+c.f[k]))
 }
 return out
}
const pairKey=(a,b,world)=>(a.index+1)*(world.bodies.length+1)+b.index+1
function push(a,b,c,v){
 if(a.inv){move(a.velocity,v,a.inv);if(a.spin&&!c.axial)move(a.angularVelocity,turn(a,cross(c.ra,v)),1)}
 if(b.inv){move(b.velocity,v,-b.inv);if(b.spin&&!c.axial)move(b.angularVelocity,turn(b,cross(c.rb,v)),-1)}
}
function settle(a,b,list,back){
 const mu=b.id===null?a.friction:Math.sqrt(a.friction*b.friction)
 // Alternate the order: one fixed corner first would make a stack creep.
 for(let i=0;i<list.length;i++){
   const c=list[back?list.length-1-i:i]
   const {n}=c
   let v=sub(at(a,c.ra),at(b,c.rb)),was=c.p
   c.p=Math.max(0,was+(c.goal-dot(n,v))*c.mass)
   push(a,b,c,n.map(q=>q*(c.p-was)))
   if(!mu||c.axial)continue
   v=sub(at(a,c.ra),at(b,c.rb))
   const t=add(v,n,-dot(v,n)),m=norm(t)
   if(m<1e-14)continue
   for(let k=0;k<3;k++)t[k]/=m
   const xa=cross(c.ra,t),xb=cross(c.rb,t),j=m/(a.inv+b.inv+dot(xa,turn(a,xa))+dot(xb,turn(b,xb)))
   const next=[0,1,2].map(k=>c.f[k]-t[k]*j),size=norm(next),limit=mu*c.p
   if(size>limit)for(let k=0;k<3;k++)next[k]*=limit/size
   push(a,b,c,[0,1,2].map(k=>next[k]-c.f[k]));c.f=next
 }
}
function conclude(a,b,list,world,time){
 let deep=null,hit=null,impulse=0,work=0
 for(const c of list){
   if(!deep||c.depth>deep.depth)deep=c
   if(c.p>0&&c.speed>world.minImpactSpeed){
     impulse+=c.p
     // Fracture needs each corner's approach speed and actual bounce
     // target before combining contact points and repeated impacts.
     if(world.impactWork)work+=.5*c.p*(c.speed-c.goal)
     if(!hit||c.p>hit.p)hit=c
   }
 }
 if(hit){
   const key=pairKey(a,b,world),prev=world.byPair.get(key)
   const meter=world.impactWork?.tracks(a,b)?world.impactWork:null
   // Only progressive fracture distinguishes a return after contact
   // was lost. Keep consecutive support pushes in the same event.
   const fresh=meter?.progressive&&!world.held.has(key)
   if(prev&&!fresh){
     prev.impulse+=impulse
     if(meter)meter.records.get(prev).work+=work
   }else{
     const event={a:a.id,b:b.id,time,point:hit.point,normal:hit.n,speed:hit.speed,impulse}
     world.events.push(event);world.byPair.set(key,event)
     if(meter)meter.records.set(event,{key,work,fresh,repeat:!!prev})
     world.observeImpact?.(event,a,b,hit.ra,hit.rb,hit.depth)
   }
   if(meter?.contact&&work>0){
     const record=meter.records.get(world.byPair.get(key))
     for(const c of list)if(c.p>0&&c.speed>world.minImpactSpeed){
       const share=.5*c.p*(c.speed-c.goal)
       if(share>0)meter.contact(record,a,b,c,share)
     }
   }
 }
 world.next.set(pairKey(a,b,world),list.map(c=>({arm:c.ra,p:c.p,f:c.f})))
 if(hit===null){if(a.box)a.touch=true;if(b.box)b.touch=true}
 // A little overlap keeps a resting box in contact instead of making it hop.
 // It must exceed the fall of one substep or contact would flicker.
 const reach=Math.min(...(a.box??b.box)),slop=Math.min(.004*reach,4e-4*reach+2*world.drop)
 const correction=Math.max(0,deep.depth-slop)*.35
 if(correction>0){
   // A positional projection is not a physical compression. If there is a
   // free partner, put the entire overlap correction there, not into spring
   // potential. The impulses above still use both physical inverse masses.
   if(a.spring&&b.inv&&!b.spring)move(b.position,deep.n,-correction)
   else if(b.spring&&a.inv&&!a.spring)move(a.position,deep.n,correction)
   else{
     const q=correction/(a.inv+b.inv)
     move(a.position,deep.n,q*a.inv)
     if(b.inv)move(b.position,deep.n,-q*b.inv)
   }
 }
 world.stats.maxPenetration=Math.max(world.stats.maxPenetration,deep.depth)
}
function resolve(a,b,c,world,time,pass){
 const {n,point,depth}=c,ra=sub(point,a.position),rb=b.id!==null?sub(point,b.position):zero
 const speed=-dot(n,sub(at(a,ra),at(b,rb)))
 if(speed>0){
   const e=pass||speed<=world.bounceThreshold?0:Math.min(a.restitution,b.restitution)
   const impulse=(1+e)*speed/effective(a,b,ra,rb,n)
   apply(a,b,ra,rb,n,impulse)
   const mu=b.id===null?a.friction:Math.sqrt(a.friction*b.friction)
   if(mu){
     const v=sub(at(a,ra),at(b,rb)),t=add(v,n,-dot(v,n)),m=norm(t)
     if(m>1e-14){
       for(let k=0;k<3;k++)t[k]/=m
       apply(a,b,ra,rb,t,-Math.min(mu*impulse,m/effective(a,b,ra,rb,t)))
     }
   }
   if(speed>world.minImpactSpeed){
     const key=(a.index+1)*(world.bodies.length+1)+b.index+1
     const prev=world.byPair.get(key)
     if(prev)prev.impulse+=impulse
     else{
       const event={a:a.id,b:b.id,time,point,normal:n,speed,impulse}
       world.events.push(event);world.byPair.set(key,event)
       world.observeImpact?.(event,a,b,ra,rb,depth)
     }
   }
 }
 // Split positional correction. Never add separating velocity for overlap.
 if(depth>0){
   const q=depth/(a.inv+b.inv)
   move(a.position,n,q*a.inv)
   if(b.inv)move(b.position,n,-q*b.inv)
 }
 world.stats.maxPenetration=Math.max(world.stats.maxPenetration,depth)
}
function collide(world,end){
 const {ordered,floor,plane,contacts,pairs,iterations}=world
 const round=selectGranularPairs(ordered,pairs,contacts)
 world.stats.candidates+=pairs.length/2
 // Count candidate neighbours once. An unrelated contact cannot
 // change the treatment of an otherwise isolated face collision.
 const degree=world.ccdDegree
 if(degree&&pairs.length>2){
   degree.fill(0)
   for(const body of pairs)degree[body.index]++
 }
 const flats=[]
 for(const b of ordered)if(b.box)b.touch=false
 world.next=new Map()
 for(let i=0;i<pairs.length;i+=2)if(pairs[i].box||pairs[i+1].box){
   const a=pairs[i],b=pairs[i+1],list=boxContacts(a,b)
   if(!list.length)continue
   const isolated=degree&&a.box&&b.box&&(pairs.length===2||
     (a.fixed||degree[a.index]===1)&&(b.fixed||degree[b.index]===1))
   flats.push([a,b,gather(a,b,isolated?axialPatch(a,b,list):list,world)])
 }
 if(floor!==null)for(const a of ordered)if(a.box&&a.active&&!a.fixed&&a.lo[1]<=floor){
   const list=planeContacts(a,floor)
   if(list.length)flats.push([a,plane,gather(a,plane,list,world)])
 }
 for(let pass=0;pass<iterations;pass++){
   for(let i=0;i<flats.length;i++){const [a,b,list]=flats[pass&1?flats.length-1-i:i];settle(a,b,list,(pass>>1&1)!==0)}
   if(!round)continue
   for(let i=0;i<pairs.length;i+=2){
     if(pairs[i].box||pairs[i+1].box)continue
     const a=pairs[i],b=pairs[i+1],c=contact(a,b)
     if(c)resolve(a,b,c,world,end,pass)
   }
   if(floor!==null)for(const a of ordered)if(a.active&&!a.box){
     // Both tips land together on a parallel axis. Resolve at the centre
     // unless spin makes one tip approach faster than the other.
     let arm=a.d[1]>0?-a.half:a.half
     if(Math.abs(a.d[1])<1e-12){
       const w=a.angularVelocity,rate=w[2]*a.d[0]-w[0]*a.d[2]
       arm=Math.abs(rate)<1e-12?0:-Math.sign(rate)*a.half
     }
     const depth=floor+a.radius-a.position[1]-arm*a.d[1]
     if(depth>=0)resolve(a,plane,{depth,n:[0,1,0],point:[a.position[0]+a.d[0]*arm,floor,a.position[2]+a.d[2]*arm]},world,end,pass)
   }
 }
 for(const [a,b,list] of flats)conclude(a,b,list,world,end)
 for(const b of ordered)if(b.planar&&b.active)flatten(b)
 world.held=world.next
}
// Centre the velocity bounds, independently on each axis. A common drift
// then cancels from the adaptive clock without touching lab-frame motion.
// The displacement of a pair is still bounded by the sum of its two
// centred displacements. The midpoint is independent of body order.
function velocityCentre(bodies,out){
 let x=Infinity,y=Infinity,z=Infinity,X=-Infinity,Y=-Infinity,Z=-Infinity
 for(const b of bodies){
   const v=b.velocity
   x=Math.min(x,v[0]);X=Math.max(X,v[0])
   y=Math.min(y,v[1]);Y=Math.max(Y,v[1])
   z=Math.min(z,v[2]);Z=Math.max(Z,v[2])
 }
 out[0]=(x+X)*.5;out[1]=(y+Y)*.5;out[2]=(z+Z)*.5
}
export function createGranular(o,{spinMeter}={}){
 fields(o,['bodies','hz','gravity','floor','contacts','iterations','maxSubsteps','linearCCD','substepFrame','minImpactSpeed','bounceThreshold'])
 const {hz=240,gravity=[0,-9.81,0],floor=0,contacts=true,iterations=4,maxSubsteps=64,linearCCD=false,substepFrame='world'}=o
 check(Array.isArray(o.bodies)&&o.bodies.length>0&&o.bodies.length<=8192,'need 1..8192 bodies')
 number(hz,1,10000,'hz',true);number(iterations,1,32,'iterations',true);number(maxSubsteps,1,512,'maxSubsteps',true)
 if(floor!==null)number(floor,-1e12,1e12,'floor')
 check(typeof contacts==='boolean','contacts must be boolean')
 const bodies=Array.from(o.bodies,grain),g=vector(gravity,'gravity')
 check(new Set(bodies.map(b=>b.id)).size===bodies.length,'duplicate id')
 check(typeof linearCCD==='boolean','linearCCD must be boolean')
 if(linearCCD)checkLinearCCD(bodies,g,floor,contacts)
 check(substepFrame==='world'||substepFrame==='relative','substepFrame must be world or relative')
 // Optional observer owned by a single scene, separate from saved physics.
 if(spinMeter)for(const b of bodies)if(!spinMeter.hidden.has(b.id))b.spinMeter=spinMeter
 const drift=substepFrame==='relative'?[0,0,0]:null
 if(drift)check(floor===null&&bodies.every(b=>!b.fixed&&!b.track&&b.release===0&&!b.planar),
   'relative substeps require floor null and free 3D bodies released at zero')
 // In linear CCD every participant shares the same acceleration.
 // Gravity contributes to world travel, never to relative approach,
 // bounce thresholds or numerical overlap at a support.
 const stepG=norm(g)/hz,relativeG=linearCCD?0:stepG
 const minImpactSpeed=number(o.minImpactSpeed??1.1*relativeG,0,1e12,'minImpactSpeed')
 const plane={id:null,index:-1,inv:0,spin:0,velocity:zero,angularVelocity:zero,restitution:1}
 const paths=bodies.filter(b=>b.track&&!b.spring)
 const world={time:0,tick:0,hz,bodies,gravity:g,floor,contacts,iterations,minImpactSpeed,
   bounceThreshold:number(o.bounceThreshold??1.5*relativeG,0,1e12,'bounceThreshold'),
   events:[],ordered:bodies.slice(),pairs:[],byPair:new Map(),held:new Map(),drop:norm(g)/(hz*hz),plane,
   stats:{substeps:0,candidates:0,maxPenetration:0,limited:false},step,prime,save,load}
 const ccd=linearCCD?{splits:0,skipped:0,exhausted:0}:null
 if(ccd){world.stats.linearCCD=ccd;world.ccdDegree=new Uint8Array(bodies.length)}
 // Poses at time zero, before the first step. Supports sit on their track.
 function prime(){for(const b of bodies)advance(b,g,0,0);return world}
 // A complete copy of the moving state, to try several futures from one instant.
 function save(){
   return {tick:world.tick,time:world.time,held:new Map(world.held),bodies:bodies.map(b=>[b.position,b.rotation,b.velocity,b.angularVelocity,b.heldVelocity,b.active,b.inv,b.spin,b.kick,b.touch].map(v=>Array.isArray(v)?v.slice():v))}
 }
 function load(s){
   world.tick=s.tick;world.time=s.time;world.held=new Map(s.held);world.events.length=0;world.byPair.clear()
   for(const [i,[p,q,v,w,held,active,inv,spin,kick,touch]] of s.bodies.entries()){
     const b=bodies[i];b.position=p.slice();b.rotation=q.slice();b.velocity=v.slice();b.angularVelocity=w.slice();b.heldVelocity=held.slice()
     Object.assign(b,{active,inv,spin,kick,touch})
     if(b.box)frameBox(b);else orient(b)
   }
   return world
 }
 function step(){
   world.events.length=0;world.byPair.clear()
   const stats=world.stats,end=(world.tick+1)/hz
   if(ccd)ccd.splits=ccd.skipped=ccd.exhausted=0
   stats.candidates=0;stats.maxPenetration=0
   if(!world.tick){
     for(const b of bodies)advance(b,g,0,0)
     collide(world,0)
   }
   for(const b of bodies)if(b.kicks?.length&&b.active&&!b.fixed)kick(b,world.time)
   if(drift)velocityCentre(bodies,drift)
   let ratio=0,live=0
   for(const b of bodies)if(b.release<=end||b.spring){
     live++
     const v=b.velocity
     const linear=drift?Math.hypot(v[0]-drift[0],v[1]-drift[1],v[2]-drift[2]):norm(v)
     const speed=linear+(drift?relativeG:stepG)+norm(b.angularVelocity)*b.half
     ratio=Math.max(ratio,speed/(hz*b.radius))
   }
   // A prescribed collider can cross a stationary grain in a single tick.
   // Advance its path even when every dynamic body is still held.
   if(paths.length){
     let smallest=Infinity
     if(live&&contacts)for(const b of bodies)if(b.release<=end||b.spring)smallest=Math.min(smallest,b.radius)
     for(const b of paths)if(!b.active){
       live++
       if(smallest!==Infinity){
         const travel=norm(sub(b.track(Math.min(end,b.release)),b.position))
         ratio=Math.max(ratio,travel/Math.min(smallest,b.radius))
       }
     }
   }
   const need=floor===null&&(!contacts||bodies.length===1)?1:Math.max(1,Math.ceil(ratio*2.5))
   const count=stats.substeps=Math.min(need,maxSubsteps)
   stats.limited=count<need
   const h=1/(count*hz)
   world.drop=linearCCD?0:norm(g)*h*h
   if(live)for(let i=1;i<=count;i++){
     const t=i===count?end:world.time+i*h
     let remaining=h
     if(ccd){
       // Each split consumes time from this same interval. Recompute
       // the earliest crossing after impulses changed the free flight.
       while(!ccd.exhausted){
         const fraction=firstCrossing(bodies,remaining,ccd)
         if(fraction===1)break
         if(ccd.splits>=4){ccd.exhausted=1;break}
         const dt=remaining*fraction
         remaining-=dt
         const impact=t-remaining
         for(const b of bodies)advance(b,g,impact,dt,true)
         collide(world,impact)
         ccd.splits++;stats.substeps++
         world.observeSplit?.(impact)
       }
     }
     for(const b of bodies)advance(b,g,t,remaining,linearCCD)
     collide(world,t)
   }
   world.tick++;world.time=end
   return world
 }
 return world
}

// Bounded recipes for AI and CLI inspection. For longer productions the
// caller owns streaming, frame interpolation and retention of sound events.
export function granularRecipe(recipe,{preview=false}={}){
 check(recipe&&typeof recipe==='object'&&!Array.isArray(recipe),'expected recipe')
 const {steps,every=steps,...config}=recipe
 number(steps,1,preview?2400:100000,'steps',true)
 number(every,1,steps,'every',true)
 if(preview)check(Array.isArray(config.bodies)&&config.bodies.length<=32,'preview needs 1..32 bodies')
 const world=createGranular(config),n=world.bodies.length
 const limit=preview?32:50000
 check(n*(1+Math.ceil(steps/every))<=(preview?96:250000),'too many poses, increase every or use createGranular')
 if(preview){
   const work=n*n*(1+steps*((config.maxSubsteps??64)+(config.linearCCD?4:0)))*world.iterations
   check(n<=32&&work<=3000000,'reduce preview bodies, steps, iterations or maxSubsteps, or use the CLI')
 }
 const events=[],frames=[],diagnostics={limitedTicks:0,maxPenetration:0,maxSubsteps:0,candidates:0,impacts:0}
 function capture(){
   frames.push({time:world.time,bodies:world.bodies.map(b=>({id:b.id,active:b.active,
     position:b.position.slice(),rotation:b.rotation.slice(),velocity:b.velocity.slice(),angularVelocity:b.angularVelocity.slice()}))})
 }
 capture()
 for(let tick=1;tick<=steps;tick++){
   world.step()
   const s=world.stats
   addCCD(diagnostics,s)
   diagnostics.limitedTicks+=Number(s.limited)
   diagnostics.maxPenetration=Math.max(diagnostics.maxPenetration,s.maxPenetration)
   diagnostics.maxSubsteps=Math.max(diagnostics.maxSubsteps,s.substeps)
   diagnostics.candidates+=s.candidates
   diagnostics.impacts+=world.events.length
   for(const event of world.events)if(events.length<limit)events.push(event)
   if(tick%every===0||tick===steps)capture()
 }
 const warnings=[]
 warnCCD(diagnostics,warnings)
 if(diagnostics.limitedTicks)warnings.push('Substep limit reached. Increase hz or maxSubsteps and compare impacts.')
 if(diagnostics.impacts>limit)warnings.push('Event list truncated. Use createGranular to stream all impacts.')
 return {hz:world.hz,steps,duration:world.time,frames,events,diagnostics,warnings}
}
