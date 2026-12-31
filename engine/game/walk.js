// Fixed-tick walkability audit. Points are feet in world metres. Segment
// numbers are zero-based. No live actor, contact solver, clock or input IO.
// This checks the specified straight segments, never a detour around a wall.
import {createMotor} from './movement.js'

const EPS=1e-8, arrival=1e-6
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const finite=Number.isFinite
function check(value,message){
  if(!value)throw RangeError('walkRoute: '+message)
}
function vector(v,n){
  return Array.isArray(v)&&(v.length===n||v.length===3)&&
    finite(v[0])&&finite(v[1])&&(v.length===2||finite(v[2]))
}

// Parameter interval of strict horizontal overlap with an expanded slab.
// A tangent glide at exactly the corridor width must remain clear.
function interval(p,dx,dz,b,r,dimension,out){
  let lo=0,hi=1
  for(let k=0;k<dimension;k+=2){
    const x=p[k],d=k===0?dx:dz,a=b.min[k]-r+EPS,z=b.max[k]+r-EPS
    if(Math.abs(d)<1e-14){
      if(x<=a||x>=z)return false
    }else{
      lo=Math.max(lo,((d>0?a:z)-x)/d)
      hi=Math.min(hi,((d>0?z:a)-x)/d)
      if(lo>=hi)return false
    }
  }
  out[0]=lo;out[1]=hi
  return true
}

// The live motor probes support at the end of each tick. For the audit also
// verify the union of floor footprints *between* those probes. A gap slightly
// wider than the body could otherwise disappear at a low simulation rate.
function supported(p,q,boxes,r,dimension,span){
  const low=Math.min(p[1],q[1])-EPS,high=Math.max(p[1],q[1])+EPS
  const dx=q[0]-p[0],dz=q[2]-p[2]
  let intervals
  for(const b of boxes){
    if(b.max[1]<low||b.max[1]>high||!interval(p,dx,dz,b,r,dimension,span))continue
    if(span[0]===0&&span[1]===1)return true
    intervals??=[]
    intervals.push(span.slice())
  }
  if(!intervals)return false
  intervals.sort((a,b)=>a[0]-b[0])
  let end=0
  for(const [a,b] of intervals){
    if(a>end)return false
    end=Math.max(end,b)
    if(end===1)return true
  }
  return false
}

// Keep a short stretch of the route in the motor's working set. Refresh on
// *actual* position, not tick count. The one-tick halo covers motion in any
// direction. This audit never jumps or dashes and requires support after
// every tick. A single move can climb at most eight times and snaps down
// once. Include those limits in the vertical halo, plus the whole body.
function walkWindow(boxes,p,r,dimension,stride,height,stepHeight){
  const reach=r+stride+arrival
  const length=Math.max(.25,Math.min(1,12*stride))
  const flat=dimension===2,local=[]
  // Cache immutable XYZ bounds in input order. The motor's fallback ID is an
  // index into its argument, so make original indices explicit before culling.
  const bounds=new Float64Array(boxes.length*6)
  const source=boxes.map((b,i)=>{
    const at=i*6
    bounds[at+4]=b.min[1];bounds[at+5]=b.max[1]
    bounds[at]=b.min[0];bounds[at+1]=b.max[0]
    if(!flat){bounds[at+2]=b.min[2];bounds[at+3]=b.max[2]}
    return b.id==null?{min:b.min,max:b.max,id:i}:b
  })
  let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity,y0=Infinity,y1=-Infinity
  return (ux,uz)=>{
    const x=p[0],z=p[2]
    if(x>=x0&&x<=x1&&p[1]>=y0&&p[1]<=y1&&(flat||z>=z0&&z<=z1))return local
    y0=p[1]-.5;y1=p[1]+.5
    const low=y0-stepHeight-arrival,high=y1+height+8*stepHeight+arrival
    x0=x+Math.min(0,length*ux)-arrival;x1=x+Math.max(0,length*ux)+arrival
    z0=z+Math.min(0,length*uz)-arrival;z1=z+Math.max(0,length*uz)+arrival
    const left=x0-reach,right=x1+reach,back=z0-reach,front=z1+reach
    let size=0
    for(let k=0;k<bounds.length;k+=6){
      if(bounds[k]<=right&&bounds[k+1]>=left&&
         (flat||bounds[k+2]<=front&&bounds[k+3]>=back)&&
         bounds[k+4]<=high&&bounds[k+5]>=low)local[size++]=source[k/6]
    }
    local.length=size
    return local
  }
}

export function walkRoute(route,boxes,options){
  return walkBatches(route,boxes,options).next().value
}

// Synchronous audits use an unlimited slice. For live navigation the
// caller owns an immutable snapshot, resumes at tick boundaries and may
// abandon the generator at any revision. Count candidate tests, not time.
export function* walkBatches(route,boxes,{motor={},dimension=3,dt=1/120,maxTicks=2400}={},budget=Infinity){
  let spent=0
  check(record(route)&&Object.keys(route).every(k=>['id','points','crouch'].includes(k)),'route')
  const {id,points,crouch=false}=route
  check(typeof id==='string'&&id.trim().length>0&&typeof crouch==='boolean','id/crouch')
  check(record(motor)&&(dimension===2||dimension===3),'motor/dimension')
  check(finite(dt)&&dt>0&&dt<=1&&Number.isSafeInteger(maxTicks)&&maxTicks>0,'time limit')
  check(Array.isArray(points)&&points.length>=2&&points.length<=32,'point count')
  for(const p of points){
    check(vector(p,3),'point XYZ')
    if(dimension===2)check(p[2]===points[0][2],'XY plane')
  }
  check(Array.isArray(boxes),'boxes')
  for(const b of boxes){
    check(record(b)&&vector(b.min,dimension)&&vector(b.max,dimension)&&
      b.min[0]<=b.max[0]&&b.min[1]<=b.max[1]&&(dimension===2||b.min[2]<=b.max[2]),'box')
  }
  const m=createMotor({...motor,dimension,position:points[0]})
  const p=m.position,r=m.radius,c=m.profile,span=[0,0],before=p.slice()
  const height=crouch?c.crouchHeight:c.height
  const speed=height<c.height?c.crouchSpeed:c.maxSpeed
  let segment=0,ticks=0
  function report(reason,index=-1){
    const result={id,pass:reason==='ok',reason,ticks,segment,position:p.slice()}
    if(index>=0){
      const b=boxes[index]
      result.box=b.id??index
      if(b.elementId!==undefined)result.elementId=b.elementId
    }
    return result
  }
  function blocker(from,dx,dz){
    let best=Infinity,index=-1
    for(let i=0;i<boxes.length;i++){
      const b=boxes[i]
      if(from[1]+height<=b.min[1]+EPS||from[1]>=b.max[1]-EPS)continue
      if(interval(from,dx,dz,b,r,dimension,span)&&span[0]<best){
        best=span[0];index=i
      }
    }
    return index
  }

  // Reject an invalid spawn before step() can repair the starting overlap.
  const occupied=blocker(p,0,0)
  if(occupied>=0)return report('start-blocked',occupied)
  m.reconcile(boxes)
  if(!m.grounded)return report('unsupported')
  const select=boxes.length>16?walkWindow(boxes,p,r,dimension,speed*dt,height,c.stepHeight):null
  const input={x:0,z:0,crouch}
  const dv=c.acceleration*dt*.5
  for(;segment+1<points.length;segment++){
    const a=points[segment],b=points[segment+1]
    const dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz)
    check(finite(length),'segment length')
    const ux=length?dx/length:0,uz=length?dz/length:0
    let previous=0
    while(Math.hypot(b[0]-p[0],b[2]-p[2])>arrival){
      if(ticks>=maxTicks)return report('timeout')
      if(!speed||!dv||!length)return report('stalled')
      // Solve the discrete stopping distance for a ramp of n ticks. End
      // and begin at <= half a tick of acceleration so even a 180° turn
      // stays feasible without teleporting or overwriting motor velocity.
      const distance=(b[0]-p[0])*ux+(b[2]-p[2])*uz
      if(distance<=0)return report('blocked')
      const n=Math.max(1,Math.ceil((Math.sqrt(1+8*distance/(dv*dt))-1)*.5))
      const target=Math.min(speed,previous+dv,distance/(dt*n)+dv*(n-1)*.5)
      input.x=ux*target/speed
      input.z=-uz*target/speed
      before[0]=p[0];before[1]=p[1];before[2]=p[2]
      const local=select?select(ux,uz):boxes
      if(spent>=budget){yield;spent=0}
      spent+=local.length+1
      m.step(dt,input,local)
      ticks++
      const x=ux*target*dt,z=uz*target*dt
      if(!m.grounded||!supported(before,p,local,r,dimension,span))return report('unsupported')
      if(m.stuck||Math.hypot(p[0]-before[0]-x,p[2]-before[2]-z)>EPS||
         Math.abs((p[0]-a[0])*uz-(p[2]-a[2])*ux)>arrival)
        return report('blocked',blocker(before,x,z))
      if(p[0]===before[0]&&p[2]===before[2])return report('stalled')
      previous=Math.hypot(m.velocity[0],m.velocity[2])
    }
    if(Math.abs(p[1]-b[1])>arrival)return report('height')
  }
  segment--
  return report('ok')
}
