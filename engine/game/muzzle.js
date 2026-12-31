// Optional firing joint. Author the tip in native coordinates, test and
// emit in metres. Only the emission origin follows the joint. The sight
// line is still the camera's or the observation accepted by the brain.
import {createCoverProbe} from './combat.js'

const {cos,sin,hypot,min,max}=Math
function check(value,why){
  if(!value)throw RangeError('world: shot.muzzle '+why)
}
// One pre-recoil pose per ally, evaluated only on ticks on which an
// articulated weapon can fire. Bodies may have tips far outside their
// motor radius. Never substitute a compound's enclosing sphere for a limb.
export function createAllyGuard(actors){
  const rows=actors.map(a=>{
    if(a.id===0)return null
    let count=0
    for(const part of a.parts)count+=part.spheres?.length??1
    return {data:new Float64Array(4*count),used:0,x0:0,x1:0,y0:0,y1:0,z0:0,z1:0}
  })
  const local=[0,0,0]
  function stage(a,rig){
    const row=rows[a.id],data=row.data
    const c=cos(a.angle),s=sin(a.angle)
    let used=0,x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity,z0=Infinity,z1=-Infinity
    for(const part of a.parts){
      if(part.health<=0)continue
      const list=part.spheres,stretch=rig?.stretch(part.id)??1
      for(let j=0;j<(list?list.length:1);j++){
        const q=list?list[j]:part,v=rig?rig.point(part.id,q.anchor,local):q.anchor
        const x=v[0]*a.scale,z=v[2]*a.scale
        const px=a.center[0]+c*x-s*z,py=a.center[1]+a.scale*v[1],pz=a.center[2]+s*x+c*z
        const radius=max(q.restRadius*stretch,q.previousRadius??0)
        data[used++]=px;data[used++]=py;data[used++]=pz;data[used++]=radius
        x0=min(x0,px-radius);x1=max(x1,px+radius)
        y0=min(y0,py-radius);y1=max(y1,py+radius)
        z0=min(z0,pz-radius);z1=max(z1,pz+radius)
      }
    }
    row.used=used
    row.x0=x0;row.x1=x1;row.y0=y0;row.y1=y1;row.z0=z0;row.z1=z1
  }
  return {stage,rows}
}

function friendly(p,q,actors,self,r,guard){
  const x=q[0]-p[0],y=q[1]-p[1],z=q[2]-p[2],d=x*x+y*y+z*z
  // All motors have already resolved contacts. Read the same end pose
  // regardless of the order in which the actors' shots are processed.
  for(let i=1;i<actors.length;i++){
    const a=actors[i]
    if(a===self||a.health<=0||a.recoveryPending)continue
    const v=a.center
    const dx=v[0]-p[0],dy=v[1]-p[1],dz=v[2]-p[2]
    const t=d?min(1,max(0,(dx*x+dy*y+dz*z)/d)):0
    if((dx-t*x)**2+(dy-t*y)**2+(dz-t*z)**2<=(a.radius+.05+r)**2)return true
    const row=guard?.rows[i]
    if(!row?.used||row.x0>max(p[0],q[0])+r||row.x1<min(p[0],q[0])-r||
        row.y0>max(p[1],q[1])+r||row.y1<min(p[1],q[1])-r||
        row.z0>max(p[2],q[2])+r||row.z1<min(p[2],q[2])-r)continue
    const data=row.data
    for(let k=0;k<row.used;k+=4){
      const cx=data[k]-p[0],cy=data[k+1]-p[1],cz=data[k+2]-p[2]
      const f=d?min(1,max(0,(cx*x+cy*y+cz*z)/d)):0
      if((cx-f*x)**2+(cy-f*y)**2+(cz-f*z)**2<=(data[k+3]+r)**2)return true
    }
  }
  return false
}

export function createMuzzle(shot,parts,scale,dimension,player){
  const spec=shot?.muzzle
  if(spec===undefined)return null
  check(spec&&typeof spec==='object'&&!Array.isArray(spec),'expected object')
  for(const key of Object.keys(spec))check(['part','anchor','zero'].includes(key),'unknown field '+key)
  const {part,zero}=spec
  const mount=parts.find(p=>p.id===part)
  check(mount&&Number.isInteger(part)&&part>=0&&part<=0xffffff,'expected a registered part')
  const anchor=spec.anchor===undefined?mount.anchor:spec.anchor
  check(Array.isArray(anchor)&&anchor.length===3&&[0,1,2].every(k=>Number.isFinite(anchor[k]*scale)&&
    Number.isFinite(anchor[k])),'expected local anchor')
  check(zero===undefined||player&&Number.isFinite(zero)&&zero>0,'zero requires a positive player distance')
  check(shot.radius===undefined||Number.isFinite(shot.radius)&&shot.radius>=0,'invalid projectile radius')
  const local=anchor.slice(),probe=createCoverProbe()
  const origin=[0,0,0],direction=[0,0,0],goal=[0,0,0]
  let tick=-1,delay=0,status=null,box=null,elementId=null,serial=null,version=0
  function pose(a,rig,out){
    if(rig)rig.point(part,local,out)
    else for(let k=0;k<3;k++)out[k]=local[k]
    const x=out[0]*scale,z=out[2]*scale,c=cos(a.angle),s=sin(a.angle)
    out[0]=a.center[0]+c*x-s*z
    out[1]=a.center[1]+out[1]*scale
    out[2]=dimension===2?a.center[2]:a.center[2]+s*x+c*z
    check(out.every(Number.isFinite),'invalid world point')
    return out
  }
  function reject(reason,b){
    status=reason
    box=b?.id??null
    elementId=b?.elementId??null
    return false
  }
  function prepare(a,base,axis,actors,boxes,tree,step,offset,dt,revision,rig,guard){
    const first=step!==tick
    tick=step;delay=offset;version=revision
    status=box=elementId=serial=null
    if(mount.health<=0)return reject('broken')
    if(first)pose(a,rig,origin)
    const radius=shot.radius??0
    const obstruction=probe(base,origin,radius,boxes,tree)
    if(obstruction)return reject('covered',obstruction)
    const length=hypot(...axis)
    for(let k=0;k<3;k++)direction[k]=axis[k]/length
    if(!player){
      // Hitscan tests the pose at the end of the tick. A moving projectile
      // starts at its actual delay and requires its own lead from this tip.
      if(!a.brain?.aimFrom(origin,goal,shot.speed?offset:dt))return reject('unseen')
    }else if(zero!==undefined){
      for(let k=0;k<3;k++)goal[k]=base[k]+direction[k]*zero
    }else return true
    if(dimension===2)goal[2]=origin[2]
    for(let k=0;k<3;k++)direction[k]=goal[k]-origin[k]
    const distance=hypot(...direction)
    if(!(distance>1e-10)||direction[0]*axis[0]+direction[1]*axis[1]+direction[2]*axis[2]<=0)
      return reject('behind')
    for(let k=0;k<3;k++)direction[k]/=distance
    if(!player){
      const cover=probe(origin,goal,radius,boxes,tree)
      if(cover)return reject('screened',cover)
      if(friendly(base,origin,actors,a,radius,guard)||friendly(origin,goal,actors,a,radius,guard))return reject('ally')
    }
    return true
  }
  function record(id){
    status=id?'fired':'capacity'
    serial=id||null
  }
  function read(a){
    const active=a.health>0&&!a.recoveryPending&&!(mount.health<=0)
    const last=status?{version,tick,delay,status,box,elementId,shot:serial,
      origin:status==='broken'?null:origin.slice(),
      direction:status==='fired'?direction.slice():null}:null
    return {part,active,anchor:local.slice(),origin:active?pose(a,a.rig,[0,0,0]):null,last}
  }
  return {part,origin,direction,prepare,record,read}
}
