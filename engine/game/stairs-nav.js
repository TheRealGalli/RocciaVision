// Local, deterministic access to a metric stair. The brain passes only
// previously observed coordinates. No direct access to the target or its
// motor is needed. The real motor remains the sole authority on motion.
import {ascent,nearby} from './routes.js'
import {walkBatches} from './walk.js'
const {abs,min,max,sqrt}=Math
const eps=1e-7

function descriptor(item,index){
  const k=item.stairs.axis==='x'?0:2,side=2-k
  const dir=item.stairs.reverse?-1:1
  const {center,dimensions}=item
  const length=dimensions[k],height=dimensions[1]
  return {item,index,k,side,dir,length,mid:center[side],half:dimensions[side]/2,
    base:center[k]-dir*length/2,bottom:center[1]-height/2,top:center[1]+height/2,
    rise:height/item.stairs.count,tread:length/item.stairs.count}
}

// The static certification is shared by every matching motor. A change to
// mutable legacy bounds also counts as a new scene, even with no map edit.
export function createStairGuide(actors,dt,dimension){
  const groups=new Map(),profiles=[],tracking=[]
  const stats={version:null,flights:0,profiles:0,checks:0,slices:0,hits:0,pending:0,following:0,blocked:0}
  const flat=dimension===2
  for(const a of actors)if(a.brain){
    const profile=a.motor.profile,key=JSON.stringify(profile)
    if(!groups.has(key))groups.set(key,{profile,results:new Map()})
    profiles[a.id]=groups.get(key)
    tracking[a.id]={flight:null,sign:0}
  }
  stats.profiles=groups.size
  const bySupport=new Map()
  let snapshot,solids,flights=[],legacy=[],offset=0,budget,job
  function match(boxes){
    const frozen=snapshot.boxes
    if(boxes.length!==legacy.length+frozen.length)return false
    for(let i=0;i<frozen.length;i++)if(boxes[offset+i]!==frozen[i])return false
    for(let i=0;i<legacy.length;i++){
      const a=legacy[i],b=boxes[i<offset?i:i+frozen.length]
      for(let j=0;j<3;j++)if(a.min[j]!==b.min[j]||a.max[j]!==b.max[j])return false
    }
    return true
  }
  function invalidate(boxes){
    job=null
    for(const entry of groups.values())entry.results.clear()
    // Legacy boxes can precede the metric block or be pushed after it.
    // Replacing a metric collider directly invalidates the whole guide.
    legacy=[]
    const frozen=snapshot.boxes
    offset=boxes.indexOf(frozen[0])
    if(offset<0)return false
    for(let i=0;i<frozen.length;i++)if(boxes[i+offset]!==frozen[i])return false
    for(let i=0;i<boxes.length;i++){
      if(i>=offset&&i<offset+frozen.length)continue
      legacy.push({min:boxes[i].min.slice(),max:boxes[i].max.slice()})
    }
    return true
  }
  function begin(map,boxes){
    stats.pending=stats.following=stats.blocked=0
    const changed=map!==snapshot
    if(changed){
      snapshot=map
      stats.version=map.version
      job=null
      flights=map.elements.filter(o=>o.stairs&&o.solid).map(descriptor)
      stats.flights=flights.length
      bySupport.clear()
      if(flights.length){
        const byName=new Map(flights.map(f=>[f.item.id,f]))
        for(const box of map.boxes){
          const f=byName.get(box.elementId)
          if(f)bySupport.set(box.id,f)
        }
      }
      for(const entry of tracking)if(entry)entry.flight=null
      if(!flights.length){
        legacy=[]
        for(const entry of groups.values())entry.results.clear()
      }
    }
    if(!flights.length)return
    if((changed||!match(boxes))&&!invalidate(boxes))return
    solids=boxes
    budget=1
    if(job)advance()
    return navigation
  }
  // Remember an observed support by immutable identity, never just by a
  // numeric collider slot that can be reused after a structural edit.
  function support(id,p,y,r,vy){
    if(id!=null)return bySupport.get(id)?.item
    // On the first tick the motor has not yet probed its ground ID. A
    // visible stationary body can still be matched to the actual tread.
    if(vy!==0)return
    for(const box of snapshot.boxes){
      if(abs(y-box.max[1])>eps||p[0]+r<=box.min[0]+eps||p[0]-r>=box.max[0]-eps||
         !flat&&(p[2]+r<=box.min[2]+eps||p[2]-r>=box.max[2]-eps))continue
      const stair=bySupport.get(box.id)
      if(stair)return stair.item
    }
  }
  const navigation={steer,support}
  function advance(){
    budget--
    stats.slices++
    const {value,done}=job.walk.next()
    if(!done)return
    job.results.set(job.key,value.pass)
    job=null
    return value.pass
  }
  function certified(f,down,self){
    const {profile,results}=profiles[self.id]
    const key=f.index*2+Number(down)
    if(results.has(key)){stats.hits++;return results.get(key)}
    if(!budget){stats.pending++;return}
    stats.checks++
    const points=ascent(f.item,profile.radius,flat?self.center[2]:undefined)
    if(down)points.reverse()
    const local=nearby(solids,points,profile.radius+1+profile.maxSpeed*dt,dimension)
    job={results,key,walk:walkBatches({id:f.item.id,points},local,{motor:profile,dimension,dt},2048)}
    const pass=advance()
    if(pass===undefined)stats.pending++
    return pass
  }

  function steer(self,last,feet,support,targetRadius,out,neighbors,spacing,sy,cy){
    const {motor:m}=self,p=m.position,r=m.radius
    const {maxSpeed:speed,acceleration:accel,stepHeight}=m.profile
    const state=tracking[self.id]
    const current=bySupport.get(m.groundId)
    let best=Infinity,flight,sign,remain,entry,lateral,goal,closed=false
    for(const f of flights){
      const onFlight=f.item===support&&feet>=f.bottom-eps&&feet<=f.top+eps
      if(!onFlight&&abs(feet-f.top)>eps&&abs(feet-f.bottom)>eps)continue
      const up=onFlight?(last[f.k]-p[f.k])*f.dir>=0:abs(feet-f.top)<=eps
      const dir=up?f.dir:-f.dir
      const start=up?f.base:f.base+f.dir*f.length
      const along=(p[f.k]-start)*dir,end=f.length-along,dest=(last[f.k]-start)*dir
      const error=flat?0:f.mid-p[f.side]
      const continuing=state.flight===f&&state.sign===dir&&self.input.stairs===f.item.id
      if(!onFlight&&dest<f.length-targetRadius-eps||end< -r-.25||abs(error)>f.half+.5||
         p[1]<f.bottom-eps||p[1]>f.top+eps)continue
      if(!continuing&&current!==f){
        if(abs(feet-p[1])<eps||end<0||along< -r-6||
          along< -r&&(abs(p[1]-(up?f.bottom:f.top))>eps||spacing>=dest-along))continue
      }
      if(!speed||!accel||f.rise>stepHeight+eps||!flat&&f.half+eps<r||
         profiles[self.id].results.get(f.index*2+Number(!up))===false){
        closed=true
        continue
      }
      const cost=abs(error)+max(0,-along)+max(0,end)+(flat?0:abs(last[f.side]-f.mid))-(continuing?2:0)
      if(cost>=best)continue
      best=cost;flight=f;sign=dir;remain=end;entry=-along;lateral=error;goal=dest-along
    }
    if(!flight){
      state.flight=null
      if(closed)stats.blocked++
      return closed
    }
    const f=flight
    const ready=certified(f,sign!==f.dir,self)
    if(!ready){
      state.flight=null
      if(ready===false)stats.blocked++
      return true
    }
    state.flight=f;state.sign=sign
    out.stairs=f.item.id
    stats.following++
    // A single centre line is shared by attackers. Keep the rear body out
    // of the merge until there is longitudinal room for both radii.
    if(!flat&&self.bodyContact){
      for(const other of neighbors){
        if(other===self||!other.brain||!other.bodyContact||other.health<=0||other.recoveryPending)continue
        const u=other.motor.position,lead=(u[f.k]-p[f.k])*sign
        const separation=r+other.motor.radius
        if(lead< -eps||lead>=separation+.04||lead<=eps&&other.id>self.id||
           abs(u[1]-p[1])>=m.height||abs(u[f.side]-f.mid)>f.half)continue
        if(abs(lateral)<separation&&entry>r){
          const away=lateral>0?-1:1
          const v=away*min(1,max(0,f.half-r-abs(lateral))/dt/speed)
          out.x=f.side===0?v*cy:v*sy
          out.z=f.side===0?v*sy:-v*cy
        }
        return true
      }
    }
    // Accelerate onto the middle of the approach before crossing the
    // edge. Clear the last riser even if weapon spacing would stop early.
    const delta=abs(lateral)
    // Keep a reserve of acceleration for the other axis. With a one-tick
    // proportional gain the motor can oscillate around a sub-centimetre
    // error and repeatedly abort its approach while braking.
    const side=delta<eps?0:Math.sign(lateral)*min(speed,.4*delta/dt,sqrt(.8*accel*delta))
    // The target can already rest on the top platform while its centre
    // still projects over the last tread. Do not rush into an occupied exit.
    const short=f.item===support||goal-remain<r+.03+(self.bodyContact?r+targetRadius:0)
    const distance=short?max(0,goal-spacing):
      max(0,remain+r+.06,min(remain+r+.5,goal-spacing))
    const line=delta>.001&&entry>r?max(0,entry-r-.03):Infinity
    const forward=sign*min(speed,f.tread/dt,distance/dt,sqrt(1.3*accel*distance),sqrt(accel*line))
    const x=f.k===0?forward:side,z=f.k===2?forward:side
    const norm=max(speed,sqrt(x*x+z*z))
    out.x=flat?x/norm:(x*cy+z*sy)/norm
    out.z=flat?0:(x*sy-z*cy)/norm
    return true
  }
  return {begin,stats}
}
