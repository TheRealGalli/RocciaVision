import {driveSpec,driveCurve} from './elastic-drive.js'
import {volumeConstraints,volumeMetrics} from './volume.js'
// Fixed-time linear elastodynamics in material space. The regular lattice
// carries momentum. Render particles sample its trilinear deformation and
// transform their normal with the cofactor of the local Jacobian.
const rate=120,dt=1/rate
const faces=['none','left','right','bottom','top','back','front','rim']
const fail=s=>{throw Error('set.elastic: '+s)}
const finite=(v,min,max,k)=>Number.isFinite(v)&&v>=min&&v<=max?v:fail(k+' outside '+min+'..'+max)
function vec(a,k,lim=2000){
 if(!Array.isArray(a)||a.length!==3)fail(k+' needs XYZ')
 return a.map(x=>finite(x,-lim,lim,k))
}
// Resolve the same shot/film origin and song offset used by the solver.
// The report can choose relevant frames before allocating any GPU storage.
export function firstElasticEvent(o,hits,start,from,to,tables){
 const base=o.clock==='film'?0:from
 if(o.gravity?.some(x=>x!==0))return base
 if(o.pressure===0&&!o.twist&&!o.push?.some(x=>x!==0))return null
 const drive=driveSpec(o.drive)
 const key=o.hit??(drive?null:'kick'),alias={kick:'low',snare:'mid',hat:'high'}
 const list=key?(hits?.[key]??hits?.[alias[key]]):null
 const curve=driveCurve(drive,tables,start+base,to-base,rate)
 let first=curve?base+curve.first:Infinity
 if(Array.isArray(list))for(const item of list){
  const [time,value=1]=Array.isArray(item)?item:[item]
  const t=time-start
  if(value&&t>=base&&t<to)first=Math.min(first,t)
 }
 for(const [t,h] of o.impulses??[])if(h&&base+t<to)first=Math.min(first,base+t)
 return Number.isFinite(first)?first:null
}

export function elasticSpec(o){
 const allowed=['grid','span','center','origin','radius','speed','frequency','damping','pin','mass','pressure','twist','push','gravity','hit','impulses','clock','volume','drive']
 if(!o||typeof o!=='object'||Array.isArray(o))fail('expected an object')
 for(const k of Object.keys(o))if(!allowed.includes(k))fail('unknown '+k)
 const grid=finite(o.grid??9,4,15,'grid')
 if(!Number.isInteger(grid))fail('integer grid')
 const span=finite(o.span??1050,100,3600,'span'),spacing=span/(grid-1)
 const speed=finite(o.speed??Math.min(680,spacing*40),0,6000,'speed')
 const frequency=finite(o.frequency??1.4,0,9,'frequency')
 const omega=2*Math.PI*frequency
 // Largest graph-Laplacian eigenvalue <=12. Stability bound for leapfrog is 2.
 const stability=dt*Math.sqrt(omega*omega+12*(speed/spacing)**2)
 if(stability>=1.8)fail('wave speed is unstable for this grid. Reduce speed or increase span')
 const drive=driveSpec(o.drive)
 const pin=o.pin??'none',hit=o.hit??(drive?null:'kick'),clock=o.clock??'shot'
 if(!faces.includes(pin)||!['film','shot'].includes(clock))fail('invalid pin or clock')
 if(hit!==null&&(typeof hit!=='string'||!/^[a-zA-Z][a-zA-Z0-9_]{0,59}$/.test(hit)))fail('choose a hit track')
 const impulses=o.impulses??[]
 if(!Array.isArray(impulses)||impulses.length>512)fail('up to 512 impulses')
 const events=impulses.map(p=>{
  if(!Array.isArray(p)||p.length!==2)fail('impulses are [seconds,amplitude]')
  return [finite(p[0],0,900,'impulse time'),finite(p[1],-4,4,'impulse amplitude')]
 })
 const center=vec(o.center??[0,0,0],'center')
 return {grid,spacing,volume:finite(o.volume??0,0,1,'volume'),center,origin:vec(o.origin??center,'origin'),pin,hit,clock,events,drive,
  speed,omega,stability,radius:finite(o.radius??span*.27,spacing*.4,5000,'radius'),
  mass:finite(o.mass??1,.1,100,'mass'),pressure:finite(o.pressure??720,-4000,4000,'pressure'),
  twist:finite(o.twist??0,-4000,4000,'twist'),push:vec(o.push??[0,0,0],'push',4000),
  gravity:vec(o.gravity??[0,0,0],'gravity'),damping:finite(o.damping??3,0,80,'damping')}
}

export function elasticField(spec,track=[],from=0,tables={},songStart=0){
 const {grid:g,spacing,center,origin,omega,speed,pin,radius,push,twist,pressure,mass,gravity}=spec
 const total=g**3,N=total*3,K=(speed/spacing)**2,rest=omega*omega,atten=Math.exp(-spec.damping*dt)
 const a=new Float32Array(N),v=new Float32Array(N+1),force=new Float32Array(N)
 const edges=[],pins=new Uint8Array(total)
 const times=new Map()
 const start=spec.clock==='film'?0:from
 const curve=driveCurve(spec.drive,tables,songStart+start,1000,rate)
 for(const [t,h] of [...(spec.hit?track:[]).map(([t,h])=>[t-start,h]),...spec.events]){
  if(t<0||t>902)continue
  if(!Number.isFinite(t)||!Number.isFinite(h))fail('invalid impulse')
  const step=Math.round(t*rate)
  times.set(step,Math.max(-8,Math.min(8,(times.get(step)||0)+h)))
 }
 for(let z=0,j=0;z<g;z++)for(let y=0;y<g;y++)for(let x=0;x<g;x++,j++){
  const i=j*3
  if(x)edges.push(i-3,i)
  if(y)edges.push(i-3*g,i)
  if(z)edges.push(i-3*g*g,i)
  const wall=[false,x===0,x===g-1,y===0,y===g-1,z===0,z===g-1]
  pins[j]=pin==='rim'?+wall.some(Boolean):+wall[faces.indexOf(pin)]
  const [dx,dy,dz]=[x,y,z].map((s,k)=>center[k]+(s-(g-1)*.5)*spacing-origin[k])
  const r2=dx*dx+dy*dy+dz*dz,w=Math.exp(-.5*r2/(radius*radius))/mass
  const p=pressure/Math.sqrt(r2+spacing**2*.16)
  force[i]=(push[0]+p*dx-twist*dy/radius)*w
  force[i+1]=(push[1]+p*dy+twist*dx/radius)*w
  force[i+2]=(push[2]+p*dz)*w
 }
 const project=spec.volume?volumeConstraints(g,pins,spec.volume):null
 let first=gravity.some(x=>x!==0)?0:curve?Math.floor(curve.first*rate):Infinity
 for(const [step,h] of times)if(h)first=Math.min(first,step)
 const links=Uint16Array.from(edges),previous=new Float32Array(N)
 let tick=0,integrated=0,stamp=0
 const history=new Map(),capacity=12
 // Keep seconds that actually supplied a frame ahead of those merely
 // traversed in a long seek. Recycle the oldest spare buffers in place.
 function checkpoint(target){
  if(!tick||history.has(tick)||tick<target-(capacity-1)*rate)return
  let slot
  if(history.size===capacity){
   let oldest
   for(const [t,h] of history)if(!slot||h.used<slot.used){slot=h;oldest=t}
   if(slot.used&&tick!==target)return
   history.delete(oldest)
  }else slot={x:new Float32Array(N),v:new Float32Array(N+1)}
  slot.x.set(a);slot.v.set(v);slot.used=0
  history.set(tick,slot)
 }
 function advance(){
  previous.set(a)
  const impulse=(times.get(tick)||0)+(curve?curve.impulse(tick):0)
  for(let i=0;i<N;i+=3)for(let k=0;k<3;k++){
   const j=i+k
   v[j]+=force[j]*impulse+dt*(gravity[k]-rest*a[j])
  }
  for(let j=0;j<links.length;j+=2){
   const q=links[j],r=links[j+1]
   for(let k=0;k<3;k++){
    const f=dt*K*(a[r+k]-a[q+k])
    v[q+k]+=f;v[r+k]-=f
   }
  }
  for(let i=0,j=0;i<N;i+=3,j++)for(let k=i;k<i+3;k++){
   if(pins[j])v[k]=0
   else v[k]*=atten
  }
  if(project)project(v)
  for(let k=0;k<N;k++)a[k]+=dt*v[k]
  tick++
 }
 function at(t,out,offset=0){
  const pos=Math.max(0,finite(t,-1000,1000,'time'))*rate,next=Math.ceil(pos)
  // Strictly earlier, even for an integer time. One integration step
  // reconstructs both sides of the interpolation and the exact energy.
  const target=Math.floor((next-1)/rate)*rate
  if(tick>next||target>tick&&history.size){
   let best=tick>next?0:tick
   for(const time of history.keys())if(time<=target&&time>best)best=time
   if(best!==tick){
    tick=best
    if(tick){const state=history.get(tick);a.set(state.x);v.set(state.v)}
    else {a.fill(0);v.fill(0)}
    previous.set(a)
   }
  }
  // The field stays at rest until the first nonzero external force.
  if(tick<first)tick=Math.min(first,next)
  integrated+=next-tick
  while(tick<next){
   if(tick%rate===0)checkpoint(target)
   advance()
  }
  const used=history.get(target)
  if(used)used.used=++stamp
  const back=next-pos
  for(let k=0,j=offset;k<N;k+=3,j+=4){
   for(let d=0;d<3;d++){
    const x=a[k+d]+(previous[k+d]-a[k+d])*back
    if(!(Math.abs(x)<=10000))fail('excessive displacement, reduce impulse or increase damping/frequency')
    out[j+d]=x
   }
  }
 }
 // Discrete work invariant for staggered positions & velocities. With no
 // forcing, damping or gravity this remains constant up to float rounding.
 return {at,first:first/rate,energy(){
  let e=0
  for(let k=0;k<N;k++)e+=v[k]**2+rest*a[k]*previous[k]
  for(let i=0;i<links.length;i+=2)for(let k=0;k<3;k++)e+=K*(a[links[i]+k]-a[links[i+1]+k])*(previous[links[i]+k]-previous[links[i+1]+k])
  return e*mass*.5
 },get tick(){return tick},get integrated(){return integrated},get cached(){return history.size}}
}

// Reuse the same two displacement fields for all particles of one layer.
// The previous and current shutter positions are uploaded once per active layer.
export function elasticRows(acts){
 let largest=0,layers=0
 for(const a of acts){
  let count=0
  for(const l of a.layers)if(l.elastic){
   largest=Math.max(largest,l.elastic.grid**3)
   count++
  }
  layers=Math.max(layers,count)
 }
 if(!largest)return 0
 const stride=2+2*largest,slots=layers*Math.min(acts.length,2)
 return stride*slots
}
export function elasticWindow(acts,hits,tables={},songStart=0){
 const rows=elasticRows(acts)
 if(!rows)return null
 const block=new Float32Array(rows*4),states=new Map()
 return {rows,upload(pair,base,write,b,a,stats){
  const shared=new Map()
  let row=0
  for(const [j,act] of pair.entries())if(act)for(const [k,l] of act.layers.entries()){
   const s=l.elastic
   if(!s)continue
   const location=34+30*j+10*k,off=4*row
   const start=s.clock==='film'?0:act.from
   const key=JSON.stringify([start,s])
   const cached=shared.get(key)
   if(cached){
    a[location][3]=b[location][3]=cached
    continue
   }
   let solver=states.get(key)
   if(!solver){
    if(states.size>=6)states.delete(states.keys().next().value)
    solver=elasticField(s,s.hit&&Object.hasOwn(hits,s.hit)?hits[s.hit]:[],start,tables,songStart)
    states.set(key,solver)
   }
   if(a[0][0]-start<=solver.first)continue
   const n=s.grid**3
   block.set([...s.center,s.spacing],off)
   block.set([s.grid,0,0,0],off+4)
   solver.at(b[0][0]-start,block,off+8)
   solver.at(a[0][0]-start,block,off+8+4*n)
   a[location][3]=b[location][3]=-(base+row+1)
   shared.set(key,a[location][3])
   if(stats)(stats.elastic??=[]).push({act:act.i,layer:k,...volumeMetrics(block,off+8+4*n,s)})
   row+=2+2*n
  }
  if(row)write(base,block.subarray(0,4*row))
 }}
}

export const elasticWGSL=`
fn rv_disp(i:u32,n:u32)->vec3f{return mix(C[i].xyz,C[i+n].xyz,hh);}
fn rv_elastic(addr:u32,pos:vec3f,norm:vec3f)->mat2x3f{
 let cell=C[addr];let g=u32(C[addr+1u].x);
 let q=clamp((pos-cell.xyz)/cell.w+vec3f(f32(g-1u)*.5),vec3f(0.),vec3f(f32(g-1u)));
 let ijk=min(vec3u(q),vec3u(g-2u));let r=q-vec3f(ijk);
 let i=addr+2u+ijk.x+g*(ijk.y+g*ijk.z);let n=g*g*g;
 let a=rv_disp(i,n);let b=rv_disp(i+1u,n);let c=rv_disp(i+g,n);let d=rv_disp(i+g+1u,n);
 let j=i+g*g;
 let e=rv_disp(j,n);let f=rv_disp(j+1u,n);let h0=rv_disp(j+g,n);let k=rv_disp(j+g+1u,n);
 let ab=mix(a,b,r.x);let cd=mix(c,d,r.x);let ef=mix(e,f,r.x);let hk=mix(h0,k,r.x);
 let low=mix(ab,cd,r.y);let high=mix(ef,hk,r.y);
 let dx=vec3f(1,0,0)+mix(mix(b-a,d-c,r.y),mix(f-e,k-h0,r.y),r.z)/cell.w;
 let dy=vec3f(0,1,0)+mix(cd-ab,hk-ef,r.z)/cell.w;
 let dz=vec3f(0,0,1)+(high-low)/cell.w;
 let nn=norm.x*cross(dy,dz)+norm.y*cross(dz,dx)+norm.z*cross(dx,dy);
 return mat2x3f(pos+mix(low,high,r.z),select(norm,nn/max(length(nn),.00001),length(nn)>.00001));
}
`
