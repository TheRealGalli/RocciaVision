// Local capsules. Endpoints are inverse-mass zero. The test uses segments,
// never distances between the sampled RVP rows. No scene units are inferred.
const clamp=x=>Math.max(0,Math.min(1,x))
const tiny=1e-10
const norm=(x,y,z)=>Math.sqrt(x*x+y*y+z*z)
export function contactOptions(o,n,radius){
 const fail=s=>{throw Error('motion_rig: physics '+s)}
 if(o.contacts!==undefined&&typeof o.contacts!=='boolean')fail('contacts must be boolean')
 if(!o.contacts){
  if(o.path!==undefined||o.pins!==undefined||o.friction!==undefined)fail('path, pins and friction require contacts:true')
  return {}
 }
 if(!(radius>0))fail('contacts requires positive radius')
 if(o.compliance)fail('contacts requires zero compliance')
 const {friction=.35,path,pins=[]}=o
 if(!(Number.isFinite(friction)&&friction>=0&&friction<=2))fail('friction must be 0..2')
 let rest,edges,length
 const xyz=(p,size)=>Array.isArray(p)&&p.length===size&&p.every(x=>Number.isFinite(x)&&Math.abs(x)<=900)
 if(path!==undefined){
  if(o.slack!==undefined)fail('path sets the rest length, omit slack')
  if(!Array.isArray(path)||path.length!==n+1||!path.every(p=>xyz(p,3)))fail('path needs segments+1 XYZ positions')
  rest=Float64Array.from(path.flat())
  edges=new Float64Array(n);length=0
  for(let i=0;i<n;i++){
   const j=3*i
   const d=norm(rest[j+3]-rest[j],rest[j+4]-rest[j+1],rest[j+5]-rest[j+2])
   if(d<2*radius)fail('each path edge must be at least one diameter')
   edges[i]=d;length+=d
  }
 }
 if(!Array.isArray(pins)||pins.length>8)fail('expected up to eight internal pins')
 const seen=new Set()
 const constraints=pins.map(p=>{
  if(!p||typeof p!=='object'||Object.keys(p).some(k=>!['index','track','from','to'].includes(k)))fail('invalid pin')
  const {index,track,from=0,to=1}=p
  if(!Number.isInteger(index)||index<1||index>=n||seen.has(index))fail('pin index must be unique and internal')
  seen.add(index)
  if(!Number.isFinite(from)||!Number.isFinite(to)||from<0||to>1||from>=to)fail('pin interval must be ordered in 0..1')
  if(!Array.isArray(track)||track.length<2||track.length>64||track.some((v,i)=>!xyz(v,4)||v[0]<0||v[0]>1||i&&v[0]<=track[i-1][0]))fail('pin needs ordered [p,x,y,z] keys')
  return {index,track:track.map(x=>x.slice()),from,to}
 })
 return {contacts:true,rest,edges,pathLength:length,friction,pins:constraints}
}

function pin(body,p){
 const {q,f,w,g}=body
 w.fill(f.invMass);w[0]=w[f.segments]=0
 q.set(g.a,0);q.set(g.b,q.length-3)
 for(const {track,index,from,to} of f.pins){
  if(p<from||p>to)continue
  w[index]=0
  let i=1
  while(i<track.length-1&&track[i][0]<p)i++
  const a=track[i-1],b=track[i],t=clamp((p-a[0])/(b[0]-a[0])),s=t*t*(3-2*t)
  for(let k=0;k<3;k++)q[3*index+k]=a[k+1]+s*(b[k+1]-a[k+1])
 }
}

// Minimise |A+sU-B-tV| on the closed parameter square.
function nearest(a,i,b,j,out){
 const x=a[i]-b[j],y=a[i+1]-b[j+1],z=a[i+2]-b[j+2]
 const u=a[i+3]-a[i],v=a[i+4]-a[i+1],w=a[i+5]-a[i+2]
 const r=b[j+3]-b[j],s=b[j+4]-b[j+1],t=b[j+5]-b[j+2]
 const uu=u*u+v*v+w*w,rr=r*r+s*s+t*t,ur=u*r+v*s+w*t
 const ux=u*x+v*y+w*z,rx=r*x+s*y+t*z
 let h=0,k=0
 if(uu>tiny){
  if(rr>tiny){
   const nx=v*t-w*s,ny=w*r-u*t,nz=u*s-v*r,d=nx*nx+ny*ny+nz*nz
   if(d>tiny*tiny)h=clamp(((s*z-t*y)*nx+(t*x-r*z)*ny+(r*y-s*x)*nz)/d)
   k=(rx+ur*h)/rr
   if(k<0){k=0;h=clamp(-ux/uu)}
   else if(k>1){k=1;h=clamp((ur-ux)/uu)}
  }else h=clamp(-ux/uu)
 }else if(rr>tiny)k=clamp(rx/rr)
 out.h=h;out.k=k
 out.x=x+h*u-k*r;out.y=y+h*v-k*s;out.z=z+h*w-k*t
 out.d=norm(out.x,out.y,out.z)
 if(out.d<tiny){
  let X=v*t-w*s,Y=w*r-u*t,Z=u*s-v*r
  if(norm(X,Y,Z)<tiny){
   if(Math.abs(u)>Math.abs(v)){X=-w;Y=0;Z=u}
   else{X=0;Y=-w;Z=v}
  }
  const m=norm(X,Y,Z)
  out.x=m?X/m:0;out.y=m?Y/m:0;out.z=m?Z/m:1
 }else{out.x/=out.d;out.y/=out.d;out.z/=out.d}
 return out
}
function mixSegment(a,i,time,out){
 for(let k=0;k<6;k++)out[k]=a.old[i+k]+time*(a.q[i+k]-a.old[i+k])
}
// Conservative advancement. The largest projected relative closing speed
// bounds every material pair while endpoints move linearly in a tick.
function swept(A,i,B,j,r,scratch){
 const {a,b,hit}=scratch
 let time=0
 for(let pass=0;pass<24;pass++){
  mixSegment(A,i,time,a);mixSegment(B,j,time,b)
  nearest(a,0,b,0,hit)
  if(hit.d<=r+1e-7)return hit
  const proj=(body,k)=>(body.q[k]-body.old[k])*hit.x+(body.q[k+1]-body.old[k+1])*hit.y+(body.q[k+2]-body.old[k+2])*hit.z
  const closing=Math.max(proj(B,j),proj(B,j+3))-Math.min(proj(A,i),proj(A,i+3))
  if(closing<=tiny)return null
  time+=(hit.d-r)/closing
  if(time>1)return null
 }
 return hit
}
function push(A,i,B,j,c,r){
 const {x,y,z,h,k}=c
 const a=A.q,b=B.q
 const l=(1-h)*A.w[i/3],m=h*A.w[i/3+1],u=(1-k)*B.w[j/3],v=k*B.w[j/3+1]
 const denom=l*(1-h)+m*h+u*(1-k)+v*k
 const gap=(a,b,t)=>a[i+t]*(1-h)+a[i+3+t]*h-b[j+t]*(1-k)-b[j+3+t]*k
 const X=gap(a,b,0),Y=gap(a,b,1),Z=gap(a,b,2)
 const error=r-X*x-Y*y-Z*z
 if(error<=0)return
 if(denom<tiny){
  if(error>1e-7)A.blocked=B.blocked=true
  return
 }
 let dx=error*x,dy=error*y,dz=error*z
 const mu=Math.min(A.f.friction,B.f.friction)
 if(mu){
  const tx=X-gap(A.old,B.old,0),ty=Y-gap(A.old,B.old,1),tz=Z-gap(A.old,B.old,2)
  const dot=tx*x+ty*y+tz*z
  const sx=tx-dot*x,sy=ty-dot*y,sz=tz-dot*z
  const f=Math.min(1,mu*error/(norm(sx,sy,sz)+tiny))
  dx-=sx*f;dy-=sy*f;dz-=sz*f
 }
 const factor=Math.min(1/denom,2*r/(Math.max(l,m,u,v)*norm(dx,dy,dz)+tiny))
 dx*=factor;dy*=factor;dz*=factor
 a[i]+=dx*l;a[i+1]+=dy*l;a[i+2]+=dz*l
 a[i+3]+=dx*m;a[i+4]+=dy*m;a[i+5]+=dz*m
 b[j]-=dx*u;b[j+1]-=dy*u;b[j+2]-=dz*u
 b[j+3]-=dx*v;b[j+4]-=dy*v;b[j+5]-=dz*v
}
function edges({q,f,w,g},reverse){
 for(let k=0;k<f.segments;k++){
  const i=reverse?f.segments-1-k:k,j=i*3,weight=w[i]+w[i+1]
  if(!weight)continue
  const x=q[j+3]-q[j],y=q[j+4]-q[j+1],z=q[j+5]-q[j+2],d=norm(x,y,z)
  if(d<tiny)continue
  const s=((f.edges?f.edges[i]:g.edge)/d-1)/weight
  const l=s*w[i],r=s*w[i+1]
  q[j]-=l*x;q[j+1]-=l*y;q[j+2]-=l*z
  q[j+3]+=r*x;q[j+4]+=r*y;q[j+5]+=r*z
 }
}
function bounds(A){
 const {q,old,box}=A
 for(let i=0;i<q.length-3;i+=3)for(let k=i;k<i+3;k++){
  box[2*k]=Math.min(q[k],q[k+3],old[k],old[k+3])
  box[2*k+1]=Math.max(q[k],q[k+3],old[k],old[k+3])
 }
}
// Reuse a conservative list across projection sweeps. If any endpoint has
// moved farther than its margin, refit before the next sweep or measurement.
function candidates(list,scratch,reset){
 if(!reset){
  for(const A of list){
   for(let k=0;k<A.q.length;k++)if(Math.abs(A.q[k]-A.ref[k])>A.skin){reset=true;break}
   if(reset)break
  }
  if(!reset)return
 }
 for(const A of list){bounds(A);A.ref.set(A.q)}
 let count=0
 for(let ia=0;ia<list.length;ia++)for(let ib=ia;ib<list.length;ib++){
  const A=list[ia],B=list[ib],a=A.box,b=B.box
  const r=A.f.radius+B.f.radius+A.skin+B.skin
  for(let i=0;i<A.q.length-3;i+=3){
   const I=i*2
   for(let j=A===B?i+6:0;j<B.q.length-3;j+=3){
    const J=j*2
    if(a[I]>b[J+1]+r||a[I+1]+r<b[J]||a[I+2]>b[J+3]+r||a[I+3]+r<b[J+2]||a[I+4]>b[J+5]+r||a[I+5]+r<b[J+4])continue
    scratch.pairs[count++]=(ia<<24)|(ib<<16)|(i<<8)|j
   }
  }
 }
 scratch.count=count
}
function pair(A,i,B,j,r,scratch,measure){
 if(!measure){
  const hit=swept(A,i,B,j,r,scratch)
  if(hit)push(A,i,B,j,hit,r)
 }
 const c=nearest(A.q,i,B.q,j,scratch.end)
 if(c.d>=r)return
 if(measure){
  A.depth=Math.max(A.depth,r-c.d)
  B.depth=Math.max(B.depth,r-c.d)
 }else push(A,i,B,j,c,r)
}
function pairs(list,scratch,measure,reset=false){
 candidates(list,scratch,reset)
 for(let t=0;t<scratch.count;t++){
  const bits=scratch.pairs[t],A=list[bits>>>24],B=list[(bits>>>16)&255]
  pair(A,(bits>>>8)&255,B,bits&255,A.f.radius+B.f.radius,scratch,measure)
 }
 for(const A of list)for(const B of A.spheres){
  for(let i=0;i<A.q.length-3;i+=3)pair(A,i,B,0,B.r,scratch,measure)
 }
}
function bend({f,q,w}){
 for(let i=1;i<f.segments;i++)if(w[i]){
  const l=w[i-1] ? .5 : 0,r=w[i+1] ? .5 : 0
  for(let j=3*i;j<3*i+3;j++){
   const shift=((q[j-3]+q[j+3])*.5-q[j])*f.bending/(1+.5*(l+r))
   q[j]+=shift;q[j-3]-=l*shift;q[j+3]-=r*shift
  }
 }
}
export function contactSolver(fibers,tighten){
 const bodies=[]
 let n=0
 for(const [index,f] of fibers.entries())if(f.contacts){
  n+=f.segments
  bodies.push({index,f,w:new Float64Array(f.segments+1),box:new Float64Array(f.segments*6),
    skin:f.radius*.25,ref:new Float64Array((f.segments+1)*3),
    spheres:f.spheres.map(()=>({q:new Float64Array(6),old:new Float64Array(6),w:[0,0],f}))})
 }
 if(!n)return
 const scratch={a:new Float64Array(6),b:new Float64Array(6),hit:{},end:{},pairs:new Uint32Array(n*(n-1)/2)}
 const passes=Math.max(...bodies.map(b=>b.f.iterations))
 return function resolve(next,last,geometry,progress,display=false){
  for(const body of bodies){
   const {index,spheres}=body
   body.q=next[index].q;body.old=last[index].q;body.g=geometry[index];body.depth=0;body.blocked=false
   if(spheres.length){
    const current=next[index].obstacles=body.g.obstacles
    const prior=last[index].obstacles??current
    for(let i=0;i<spheres.length;i++){
     const B=spheres[i]
     B.r=current[i].r;B.depth=0
     for(const j of [0,3]){B.q.set(current[i].c,j);B.old.set(prior[i].c,j)}
    }
   }
   pin(body,progress)
  }
  // A shutter sample must converge to the cached endpoints. Extra
  // distance iterations on that sample would introduce a one-sided jump.
  const iterations=display?0:passes
  for(let it=0;it<iterations+2;it++){
   for(const body of bodies){
    const {q,f,w}=body
    if(it<iterations){
     if(f.bending&&it*2<f.iterations)bend(body)
     edges(body,it&1)
     if(f.edges&&(it===Math.floor(iterations/3)||it===Math.floor(2*iterations/3)))tighten(q,f,body.g,undefined,w)
    }
    if(f.floor!==undefined)for(let i=1;i<f.segments;i++)if(w[i])q[3*i+1]=Math.max(q[3*i+1],f.floor+f.radius)
   }
   pairs(bodies,scratch,false,it===0)
  }
  pairs(bodies,scratch,true)
  for(const body of bodies){
   next[body.index].depth=body.depth
   next[body.index].blocked=body.blocked
  }
 }
}

// The rigid-link solver owns its exact length and angle constraints. Share
// capsule response, but never include the stored orientation vectors.
export function chainContacts(n,radius,pinTip){
 const w=new Float64Array(n+1).fill(1)
 w[0]=0
 if(pinTip)w[n]=0
 const A={f:{friction:.35},w,box:new Float64Array(6*n)}
 const scratch={a:new Float64Array(6),b:new Float64Array(6),hit:{},end:{}}
 const r=2*radius
 return function project(q,previous,measure=false){
  A.q=q.subarray(0,3*n+3)
  A.old=previous.subarray(0,3*n+3)
  A.depth=0
  bounds(A)
  const a=A.box
  for(let i=0;i<3*n;i+=3)for(let j=i+6;j<3*n;j+=3){
   const I=i*2,J=j*2
   if(a[I]>a[J+1]+r||a[I+1]+r<a[J]||a[I+2]>a[J+3]+r||a[I+3]+r<a[J+2]||a[I+4]>a[J+5]+r||a[I+5]+r<a[J+4])continue
   pair(A,i,A,j,r,scratch,measure)
  }
  return A.depth
 }
}
