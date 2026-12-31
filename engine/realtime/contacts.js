// Browser and Node. Positions are fractions of the frame (X right, Y down).
// Z is a signed coordinate supplied by a tracker, never inferred from XY.
// Time is in seconds. A missing point breaks the trajectory immediately.
const MAX_GAP=.20,EPS=1e-12
const fail=message=>{throw Error('contacts: '+message)}
function range(n,key,lo,hi){
 if(!Number.isFinite(n)||n<lo||n>hi)fail(key+' must be in '+lo+'..'+hi)
 return n
}
function identity(item,seen,kind){
 if(!item||typeof item!=='object'||Array.isArray(item))fail('expected a '+kind+' object')
 const {id}=item
 if(typeof id!=='string'||!id.trim()||id.length>96)fail('invalid '+kind+' id')
 if(seen.has(id))fail('duplicate '+kind+' id '+id)
 range(item.x,'x',0,1)
 range(item.y,'y',0,1)
}
function fields(item,allowed){
 for(const key of Object.keys(item))if(!allowed.includes(key))fail('unknown field '+key)
}
const volume=shape=>shape==='sphere'||shape==='box'
const radial=shape=>shape==='circle'||shape==='sphere'

export function validateZones(zones){
 if(!Array.isArray(zones)||zones.length>64)fail('expected at most 64 zones')
 const seen=new Set(),out=[]
 for(const zone of zones){
  identity(zone,seen,'zone')
  const {id,shape,x,y,cooldown=.08,hysteresis=.01,minSpeed=.15}=zone
  if(!['circle','rect','sphere','box'].includes(shape))fail('unknown shape')
  const z={id,shape,x,y,cooldown,hysteresis,minSpeed}
  seen.add(id)
  range(cooldown,'cooldown',0,10)
  range(hysteresis,'hysteresis',0,1)
  range(minSpeed,'minSpeed',0,1000)
  if(volume(shape))z.z=range(zone.z,'z',-2,2)
  if(radial(shape))z.r=range(zone.r,'r',1e-6,2)
  else{
   z.width=range(zone.width,'width',1e-6,2)
   z.height=range(zone.height,'height',1e-6,2)
   if(volume(shape))z.depth=range(zone.depth,'depth',1e-6,2)
  }
  fields(zone,Object.keys(z))
  out.push(z)
 }
 return out
}

export function snapshot(points){
 if(!Array.isArray(points)||points.length>128)fail('expected at most 128 points')
 const out=new Map()
 for(const p of points){
  identity(p,out,'point')
  fields(p,['id','x','y','z'])
  const pos=[p.x,p.y]
  if(p.z!==undefined)pos.push(range(p.z,'z',-2,2))
  out.set(p.id,pos)
 }
 return out
}

// Intersect the complete line a + u*(b-a) with the zone, then clip to
// [0,1] in update. Require penetration: a tangent does not count as a hit.
// With padding, departure from a latched zone uses the expanded boundary.
function interval(zone,a,b,pad){
 const {center,half,r}=zone
 if(r!==undefined){
  let length2=0,dot=0
  for(let i=0;i<center.length;i++){
   const d=b[i]-a[i]
   length2+=d*d
   dot+=(center[i]-a[i])*d
  }
  if(!length2)return null
  const u=dot/length2
  let dist2=0
  for(let i=0;i<center.length;i++)dist2+=(a[i]-center[i]+u*(b[i]-a[i]))**2
  const chord2=(r+pad)**2-dist2
  if(chord2<=EPS*(r+pad))return null
  const du=Math.sqrt(chord2/length2)
  return [u-du,u+du]
 }
 let near=-Infinity,far=Infinity
 for(let i=0;i<center.length;i++){
  const d=b[i]-a[i],s=center[i]-a[i],h=half[i]+pad
  if(!d){
   if(Math.abs(s)>=h-EPS)return null
   continue
  }
  const t0=(s-h)/d,t1=(s+h)/d
  near=Math.max(near,Math.min(t0,t1))
  far=Math.min(far,Math.max(t0,t1))
  if(near>=far)return null
 }
 return [near,far]
}

function inside({center,half,r},p,pad){
 let dist2=0
 for(let i=0;i<center.length;i++){
  const d=p[i]-center[i]
  if(r!==undefined)dist2+=d*d
  else if(Math.abs(d)>=half[i]+pad-EPS)return false
 }
 return r===undefined||dist2<(r+pad-EPS)**2
}

export class Contacts{
 #zones
 #previous
 #time
 constructor(zones){
  this.#zones=new Map(validateZones(zones).map(z=>[z.id,{
   ...z,center:volume(z.shape)?[z.x,z.y,z.z]:[z.x,z.y],
   half:radial(z.shape)?null:[z.width/2,z.height/2,(z.depth??0)/2],active:new Set()
  }]))
  this.reset()
 }
 reset(){
  this.#previous=new Map()
  this.#time=undefined
  for(const z of this.#zones.values()){z.active.clear();z.lastHit=-Infinity}
 }
 update(t,points){
  if(!Number.isFinite(t)||t<0||t<this.#time)fail('time must be finite, nonnegative and monotonic')
  // Validate and copy the whole input before touching the contact state.
  const next=snapshot(points),events=[]
  const dt=t-(this.#time??t),gap=dt>MAX_GAP+EPS
  for(const zone of this.#zones.values()){
   const {id:zoneId,active,center,hysteresis}=zone
   const emit=(type,point,time,speed=0)=>events.push({type,zone:zoneId,point,t:time,speed,strength:0})
   for(const id of active){
    if(!gap&&next.get(id)?.length>=center.length)continue
    emit('exit',id,t)
    active.delete(id)
   }
   for(const [id,b] of next){
    if(b.length<center.length)continue
    const a=this.#previous.get(id)
    const track=!gap&&dt>=1e-8&&a?.length>=center.length
    const held=active.has(id)
    if(held&&inside(zone,b,hysteresis))continue
    let speed=0
    if(track){
     for(let i=0;i<center.length;i++)speed+=(b[i]-a[i])**2
     speed=Math.sqrt(speed)/dt
    }
    const at=u=>u<=0?this.#time:u>=1?t:this.#time+u*dt
    if(!held){
     let start=t
     if(track&&speed>0){
      const cross=interval(zone,a,b,0)
      if(!cross||(Math.min(1,cross[1])-Math.max(0,cross[0]))*dt*speed<=EPS)continue
      start=at(cross[0])
     }else if(!inside(zone,b,0))continue
     active.add(id)
     emit('enter',id,start,speed)
     if(speed>0&&speed>=zone.minSpeed)emit('hit',id,start,speed)
     if(inside(zone,b,hysteresis))continue
    }
    // A fast stroke may enter and leave between two camera samples.
    const exit=track?interval(zone,a,b,hysteresis):null
    emit('exit',id,exit?at(exit[1]):t,speed)
    active.delete(id)
   }
  }
  this.#previous=next
  this.#time=t
  // Apply cooldown in contact-time order, independent of tracker array order
  // for hits at different instants. Enter/exit transitions are never suppressed.
  events.sort((a,b)=>a.t-b.t)
  return events.filter(event=>{
   if(event.type!=='hit')return true
   const z=this.#zones.get(event.zone)
   if(event.t-z.lastHit+EPS<z.cooldown)return false
   z.lastHit=event.t
   event.strength=Math.min(1,event.speed/2)
   return true
  })
 }
}
