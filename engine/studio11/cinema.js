// Stateless camera in world metres. Frame order and frame rate are irrelevant.
export const example = {
  track:[
    {time:0,eye:[-2,.6,3],target:[0,.2,0],up:[0,1,0],fov:48},
    {time:1.2,eye:[0,1.1,2.4],target:[0,.45,0],up:[0,1,0],fov:36,roll:7},
    {time:3,eye:[2,.7,2],target:[0,.3,0],up:[0,1,0],fov:44}
  ],
  time:1.5,margin:.1,obstacles:[{center:[0,.4,0],radius:.8}]
}

const sub=(a,b)=>a.map((v,i)=>v-b[i])
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const len=v=>Math.hypot(...v)
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t)
function check(ok,msg) {
  if(!ok) throw new TypeError('cinema: '+msg)
}
function unit(v,msg) {
  const size=len(v)
  check(size>=1e-6,msg)
  return v.map(q=>q/size)
}
function data(obj,key) {
  const d=Object.getOwnPropertyDescriptor(obj,key)
  check(d?.enumerable && Object.hasOwn(d,'value'),'atteso un dato JSON')
  return d.value
}
function array(a,min,max,label) {
  check(Array.isArray(a)&&a.length>=min&&a.length<=max&&Reflect.ownKeys(a).length===a.length+1,
    label+' richiede da '+min+' a '+max+' valori')
  return Array.from({length:a.length},(_,i)=>data(a,i))
}
function record(obj,keys) {
  check(obj && typeof obj==='object' && [null,Object.prototype].includes(Object.getPrototypeOf(obj)),
    'atteso un oggetto JSON')
  const out=Object.create(null)
  for(const key of Reflect.ownKeys(obj)) {
    check(keys.includes(key),'campo sconosciuto '+String(key))
    out[key]=data(obj,key)
    check(out[key]!==undefined,'campo mancante '+key)
  }
  return out
}
function number(v,lo,hi,label) {
  check(Number.isFinite(v)&&v>=lo&&v<=hi,label+' fuori intervallo')
  return v
}
const vec=(v,label)=>array(v,3,3,label).map(x=>number(x,-1e6,1e6,label))

// Shortest rotation between view axes, applied to a perpendicular vector.
function carry(up,from,to) {
  const denom=1+dot(from,to)
  check(denom>1e-8,'aggiungi una chiave prima di invertire lo sguardo')
  const r=dot(up,to)/denom
  return unit(up.map((v,i)=>v-r*(from[i]+to[i])),'orientamento ambiguo')
}
function angle(a,b,axis) {
  return Math.atan2(dot(axis,cross(a,b)),dot(a,b))
}
function keys(track) {
  let prev
  const k=array(track,1,1024,'track').map((raw,i)=>{
    const {time,eye,target,up,fov=45,roll=0}=record(raw,['time','eye','target','up','fov','roll'])
    number(time,0,1e7,'time')
    check(!prev||time-prev.time>=1e-7,'tempi non crescenti o troppo vicini alla chiave '+i)
    const p=vec(eye,'eye'), q=vec(target,'target'), delta=sub(q,p)
    check(len(delta)>=1e-5,'eye coincide con target alla chiave '+i)
    const forward=unit(delta,'target')
    const last=prev && carry(prev.up,prev.forward,forward)
    // An omitted up carries the preceding frame without a world-up pole flip.
    const hint=up===undefined ? last??(Math.abs(forward[1])>.999?[0,0,1]:[0,1,0]) : unit(vec(up,'up'),'up nullo')
    const right=unit(cross(forward,hint),'up parallelo allo sguardo')
    prev={time,forward,up:cross(right,forward),
      values:[...p,...q,number(fov,1,175,'fov'),number(roll,-36000,36000,'roll')]}
    return prev
  })
  // Keep the entire view arc in one open hemisphere. This catches a pass
  // through the subject even when it falls between two sampled frames.
  for(let i=0;i<k.length-1;i++) {
    const axis=unit(mix(k[i].forward,k[i+1].forward,.5),'sguardi opposti')
    const projection=curve(k,i).map(p=>dot(axis,sub(p.slice(3,6),p.slice(0,3))))
    check(positive(projection,0),'eye e target troppo vicini o inversione, aggiungi una chiave al segmento '+i)
  }
  return k
}

function positive([a,b,c,d],depth) {
  if(Math.min(a,b,c,d)>=1e-5) return true
  if(depth===10||Math.min(a,d)<1e-5) return false
  const p=(a+b)/2, q=(b+c)/2, r=(c+d)/2
  const s=(p+q)/2, t=(q+r)/2, m=(s+t)/2
  return positive([a,p,s,m],depth+1)&&positive([m,t,r,d],depth+1)
}

// Shape-preserving cubic Hermite derivatives in seconds. Zero at both holds.
function velocity(k,i,j) {
  if(i===0||i===k.length-1) return 0
  const p=k[i-1], c=k[i], n=k[i+1]
  const h=c.time-p.time, g=n.time-c.time
  const a=(c.values[j]-p.values[j])/h, b=(n.values[j]-c.values[j])/g
  if(a*b<=0) return 0
  return 3*(g+h)/((2*g+h)/a+(2*h+g)/b)
}
function curve(k,i) {
  const a=k[i].values,b=k[i+1].values,dt=(k[i+1].time-k[i].time)/3
  return [a,a.map((v,j)=>v+dt*velocity(k,i,j)),b.map((v,j)=>v-dt*velocity(k,i+1,j)),b]
}
function split([a,b,c,d],u) {
  const p=mix(a,b,u),q=mix(b,c,u),r=mix(c,d,u)
  const s=mix(p,q,u),t=mix(q,r,u),mid=mix(s,t,u)
  return [[a,p,s,mid],[mid,t,r,d]]
}
function sample(k,time) {
  check(Number.isFinite(time),'time non valido')
  let i=0
  while(i+1<k.length&&k[i+1].time<=time) i++
  const a=k[i],b=k[i+1]
  const u=b&&time>a.time?(time-a.time)/(b.time-a.time):0
  const values=u===0?a.values:split(curve(k,i),u)[0][3]
  const eye=values.slice(0,3),target=values.slice(3,6),delta=sub(target,eye)
  check(len(delta)>=1e-5,'eye troppo vicino a target, aggiungi una chiave')
  const forward=unit(delta,'target')
  const start=carry(a.up,a.forward,forward)
  let theta=values[7]*Math.PI/180
  if(u>0) {
    // Express both key ups in the current image plane. Unwrap near ±π.
    const goal=carry(b.up,b.forward,forward)
    const base=angle(carry(a.up,a.forward,b.forward),b.up,b.forward)
    const twist=angle(start,goal,forward)
    const turn=2*Math.PI
    theta+=(twist+turn*Math.round((base-twist)/turn))*u*u*(3-2*u)
  }
  const right=cross(forward,start)
  const up=start.map((v,j)=>Math.cos(theta)*v+Math.sin(theta)*right[j])
  return {eye,target,up,fov:values[6]}
}

export function cameraAt(track,time) {
  return sample(keys(track),time)
}

// A cubic stays within its control hull. Reject distant boxes, subdivide
// uncertain arcs, and never report a clear path on budget exhaustion.
function inspect(k,obstacles,margin) {
  let budget=32768
  const warnings=[]
  function visit(points,center,radius,depth) {
    if(--budget<0) return 'uncertain'
    let d2=0
    for(let j=0;j<3;j++) {
      const a=points[0][j],b=points[1][j],c=points[2][j],d=points[3][j]
      const gap=Math.max(0,Math.min(a,b,c,d)-center[j],center[j]-Math.max(a,b,c,d))
      d2+=gap*gap
    }
    if(d2>(radius+1e-8)**2) return null
    if(len(sub(points[0],center))<=radius||len(sub(points[3],center))<=radius) return 'contact'
    if(depth===16) return 'uncertain'
    const [left,right]=split(points,.5)
    return visit(left,center,radius,depth+1)||visit(right,center,radius,depth+1)
  }
  for(let i=0;i<Math.max(1,k.length-1)&&obstacles.length;i++) {
    const points=(k.length===1?Array(4).fill(k[0].values):curve(k,i)).map(p=>p.slice(0,3))
    for(const [obstacle,{center,radius}] of obstacles.entries()) {
      const status=visit(points,center,radius+margin,0)
      if(status) warnings.push({segment:i,obstacle,status})
      if(warnings.length>=32||budget<0) return {clear:false,complete:false,warnings}
    }
  }
  return {clear:!warnings.length,complete:true,warnings}
}
export function run(input) {
  const {track,time=0,obstacles=[],margin=0}=record(input,['track','time','obstacles','margin'])
  const k=keys(track)
  const spheres=array(obstacles,0,64,'obstacles').map(o=>{
    const {center,radius}=record(o,['center','radius'])
    return {center:vec(center,'center'),radius:number(radius,1e-8,1e6,'radius')}
  })
  const camera=sample(k,time)
  return {camera,time,focusDistance:len(sub(camera.eye,camera.target)),
    clearance:inspect(k,spheres,number(margin,0,1e6,'margin'))}
}
