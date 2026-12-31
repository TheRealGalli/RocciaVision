// Planar, rigid hinge. All dimensional inputs except gapMetres are taken
// from the actual part definitions. Solve once, constrain at rig evaluation.
import {pinSeat} from './pin-seat.js'
import {swingTime} from './arc.js'
import {createPrecision} from './precision.js'

const {abs,min,max,hypot,sin,cos,atan2,PI}=Math
const rad=PI/180
function check(value,msg){if(!value)throw RangeError('hinge: '+msg)}
function gap(arm,post,axial){
  const a=arm.geometry.axes,h=arm.geometry.halfSize
  const x=post.center[0]-arm.center[0],y=post.center[1]-arm.center[1],z=post.center[2]-arm.center[2]
  let d=0
  for(let i=0;i<3;i++){
    if(i===axial)continue
    const n=3*i
    const e=max(0,abs(x*a[n]+y*a[n+1]+z*a[n+2])-h[i])
    d+=e*e
  }
  return Math.sqrt(d)-post.geometry.radius
}
export function createHinge(actor,scale){
  const h=actor.hinge
  if(h===undefined)return null
  const keys=['pin','seat','arm','stops','minDegrees','maxDegrees','gapMetres']
  check(h&&typeof h==='object'&&Object.keys(h).every(k=>keys.includes(k)),'definition')
  const {pin,seat,arm,stops,minDegrees=-90,maxDegrees=90,gapMetres=0}=h
  check(Array.isArray(stops)&&stops.length>0&&stops.length<=16,'expected 1..16 stops')
  const ids=[pin,seat,arm,...stops]
  check(ids.every(Number.isSafeInteger)&&new Set(ids).size===ids.length,'distinct part ids')
  check(Number.isFinite(minDegrees)&&Number.isFinite(maxDegrees)&&minDegrees<=0&&maxDegrees>=0&&
    minDegrees<maxDegrees&&maxDegrees-minDegrees<=180,'range must include zero and span at most 180 degrees')
  check(Number.isFinite(gapMetres)&&gapMetres>=0,'gapMetres')
  function part(id){
    const p=actor.parts?.find(q=>q.id===id)
    check(p&&p.health===undefined&&Array.isArray(p.anchor)&&p.anchor.length===3&&
      p.anchor.every(Number.isFinite),'expected persistent part with anchor '+id)
    const geometry=createPrecision(p,scale)
    return {id,geometry,center:p.anchor.map(v=>v*scale),
      radius:p.box?hypot(...geometry.halfSize):hypot(geometry.radius,geometry.halfHeight)}
  }
  const shaft=part(pin),bore=part(seat),blade=part(arm)
  const fit=pinSeat(shaft,bore)
  check(fit.fits,'pin must fit the seat and overlap it')
  check(blade.geometry.kind==='box','arm must be a box')
  const axis=shaft.geometry.axis.findIndex(v=>abs(v)>1-1e-14)
  check(axis>=0,'pin axis must follow local X, Y or Z')
  const axial=[0,1,2].find(i=>abs(blade.geometry.axes[3*i+axis])>1-1e-14)
  check(axial!==undefined,'arm must turn in the plane normal to the pin')
  const linked=id=>actor.motion?.findIndex(j=>j.firstPart<=id&&(j.lastPart??j.firstPart)>=id)??-1
  const joint=linked(arm)
  check(joint>=0&&actor.motion[joint].parent===undefined,'arm needs a root joint')
  check([pin,seat,...stops].every(id=>linked(id)<0),'pin, seat and stops must stay fixed on this actor')
  const pivot=(actor.motion[joint].pivot??[0,0,0]).map(v=>v*scale)
  for(let i=0;i<3;i++)if(i!==axis)
    check(abs(shaft.center[i]-pivot[i])<=1e-10,'pivot must coincide with the pin axis')
  let lo=minDegrees*rad,hi=maxDegrees*rad,low=null,high=null
  // Leave enough margin for the common f32 matrix applied after solving.
  const pad=2e-7*(hypot(...pivot)+hypot(...blade.center)+blade.radius)
  for(const id of stops){
    const post=part(id),g=post.geometry
    check(g.kind==='cylinder'&&!g.innerRadius&&abs(g.axis[axis])>1-1e-14,'stop must be a parallel solid cylinder')
    check(abs(post.center[axis]-blade.center[axis])<g.halfHeight+blade.geometry.halfSize[axial],
      'stop must overlap arm axially')
    check(gap(blade,post,axial)>gapMetres+pad,'initial arm must be clear of each stop')
    const point=post.center.slice()
    point[axis]=blade.center[axis]
    for(const angle of [lo,hi]){
      if(!angle)continue
      const t=swingTime(blade,pivot,axis,angle,point,g.radius+gapMetres+pad)
      if(t<=1){
        if(angle<0){lo=angle*t;low=id}
        else {hi=angle*t;high=id}
      }
    }
  }
  let angle=0,requested=0
  function constrain(id,q,stretch,shift,commit){
    if(id!==joint)return
    for(let i=0;i<3;i++)check((i===axis||abs(q[i])<1e-10)&&stretch[i]===1&&shift[i]===0,
      'arm supports only rotation about its pin')
    let value=2*atan2(q[axis],q[3])
    if(value>PI)value-=2*PI
    if(value< -PI)value+=2*PI
    const applied=max(lo,min(hi,value))
    if(commit){requested=value;angle=applied}
    q.fill(0);q[axis]=sin(applied*.5);q[3]=cos(applied*.5)
  }
  function read(a){
    const get=id=>a.parts.find(p=>p.id===id)
    const moving=get(arm)
    return {actor:a.id,pin,seat,arm,requestedDegrees:requested/rad,angleDegrees:angle/rad,
      minDegrees:lo/rad,maxDegrees:hi/rad,stopped:angle!==requested,
      stop:angle===lo?low:angle===hi?high:null,
      gapMetres:min(...stops.map(id=>gap(moving,get(id),axial))),requiredGapMetres:gapMetres,
      fit:pinSeat(get(pin),get(seat))}
  }
  return {constrain,read}
}

export function mechanics(actors,requests=[]){
  check(Array.isArray(requests)&&requests.length<=32,'up to 32 pairs')
  function resolve(ref){
    const a=Number.isSafeInteger(ref?.actor)&&actors[ref.actor]
    check(a&&a.health>0&&!a.recoveryPending,'active actor required')
    const p=a.parts.find(part=>part.id===ref.part)
    check(p,'part id')
    return p
  }
  const fits=requests.map(q=>pinSeat(resolve(q?.pin),resolve(q?.seat)))
  const hinges=[]
  for(const a of actors)if(a.hinge&&a.health>0&&!a.recoveryPending)hinges.push(a.hinge.read(a))
  return {fits,hinges:hinges.slice(0,64),hingeCount:hinges.length}
}
