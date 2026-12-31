import {arcTime,arcNormal,restContact} from './arc.js'
import {slab,coverTime} from './collision-box.js'
import {precisionTime,precisionNormal} from './precision.js'
// Fixed-step combat. SI units, XYZ, +Y up. No timers, randomness or renderer.
// fire({owner,origin,direction,speed=0,damage=1,range=100,radius=0,delay=0})
// queues a shot and snapshots the input vectors. 0 speed is a hitscan ray at
// the current pose. Positive speed tests relative motion throughout the tick.
// A delay in seconds can place a shot partway through (or after) a tick.
// step(dt, targets, boxes) returns fresh records, ordered by time within dt,
// then shot ID. Events carry shot, owner, point, normal and time in seconds.
//   hit (target, part, damage, health), break (part destroyed), kill, block
//   (box), expire (range exhausted). Hit and kill share the contact values.
// Targets: {id, center, radius, health, previousCenter?, parts?}. If provided,
// nonempty parts replace the body with world-space volumes, each with id,
// center, radius, optional previousCenter, multiplier and destructible health.
// A part may replace its single sphere with spheres: [{center, radius,
// previousCenter?}, ...] (1..64). They share the part's health, multiplier
// and ID. Only these contacts include a zero-based sphere index in the event.
// Give centers at tick end and previousCenter at tick start, omit for static.
// Targets and boxes {id,min,max} use unique integer IDs within their category.
// The owner cannot hit itself. Cover wins equal contacts, then lower IDs.
// Only health is mutated on caller objects. All query scratch space belongs
// to one simulation. forEachShot vectors are read-only views valid in callback.
const INF = Infinity
// Allow a handful of arithmetic round-offs when comparing contact times
// from independent sphere and slab solvers, especially for flush cover.
const EPS = 32 * Number.EPSILON
function check(ok, message) {
  if (!ok) throw new RangeError('combat: ' + message)
}
function nonnegative(x) { return Number.isFinite(x) && x >= 0 }
function positive(x) { return Number.isFinite(x) && x > 0 }
function vector(v) {
  return v?.length === 3 && Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2])
}
function xyz() { return [0,0,0] }
function bounds() { return {min:xyz(), max:xyz()} }

// Intersect a moving sphere in its own inertial frame. Avoid subtracting
// near-equal quadratic terms on long shots against small or grazing targets.
function sphereTime(s,best,shape) {
  const p=s.position, d=s.delta, end=shape.center, start=shape.previousCenter ?? end
  const mx=end[0]-start[0], my=end[1]-start[1], mz=end[2]-start[2]
  const x=p[0]-start[0]-mx*s.from, y=p[1]-start[1]-my*s.from, z=p[2]-start[2]-mz*s.from
  const r=s.radius+shape.radius
  if (x*x+y*y+z*z<=r*r) return 0
  const vx=d[0]-mx*s.span, vy=d[1]-my*s.span, vz=d[2]-mz*s.span
  const u=-(x*vx+y*vy+z*vz)
  if (u<=0) return INF
  const a=vx*vx+vy*vy+vz*vz, t=u/a
  const dx=x+t*vx, dy=y+t*vy, dz=z+t*vz
  const h=r*r-(dx*dx+dy*dy+dz*dz)
  if (h<0) return INF
  const entry=Math.max(0,t-Math.sqrt(h/a))
  return entry<=best?entry:INF
}

function alive(c) {
  return !c.actor || (c.actor.health>0 && (c.shape.health===undefined || c.shape.health>0))
}
function coverFirst(box,other){
  return !other||!!other.actor||box.id<other.shape.id
}
function first(c,other) {
  if (!other) return true
  if (!c.actor) return coverFirst(c.shape,other)
  if (!other.actor) return false
  if (c.actor.id!==other.actor.id) return c.actor.id<other.actor.id
  return c.shape.id<other.shape.id
}

function testCover(s,box){
  const limit=s.best+EPS
  const start=slab(s.position,s.delta,box,s.radius,limit)
  if(start===INF)return
  const t=coverTime(s.position,s.delta,box,s.radius,start,limit)
  if(t<s.best-EPS||(t<=limit&&coverFirst(box,s.contact))){
    s.best=Math.min(t,1)
    s.cover??={actor:null,shape:null}
    s.cover.shape=box
    s.contact=s.cover
    s.sphere=-1
  }
}
// Static solids share the same tree and rounded-edge contacts for shots
// and for the short segment connecting a body to its firing joint.
function visitMetric(s,metric){
  const {nodes,order,boxes}=metric
  for(let i=0,end=nodes[0].next;i<end;){
    const node=nodes[i++]
    if(slab(s.position,s.delta,node,s.radius,s.best+EPS)===INF){i=node.next;continue}
    if(node.next!==i)continue
    for(let j=node.low;j<node.high;j++)testCover(s,boxes[order[j]])
  }
}
// Unlike a public ray, a barrel can have a zero-length link. Test the
// initial overlap even in that case, without allocating a shot ID.
export function createCoverProbe(){
  const s={position:null,delta:xyz(),radius:0,best:1,contact:null,cover:{actor:null,shape:null},sphere:-1}
  return function probe(from,to,radius,boxes,tree){
    s.position=from;s.radius=radius;s.best=1;s.contact=null
    for(let k=0;k<3;k++)s.delta[k]=to[k]-from[k]
    const prefix=tree?tree.first:boxes.length
    for(let i=0;i<prefix;i++)testCover(s,boxes[i])
    if(prefix<boxes.length)visitMetric(s,tree)
    const result=s.cover.shape
    s.position=s.cover.shape=s.contact=null
    return result
  }
}

// Refit a compact bounding-volume hierarchy from the swept bounds. The pool
// grows only to the largest scene seen. Tiny scenes stay a linear scan.
function collisionIndex() {
  const colliders=[], nodes=[]
  let count, used, root, extentCount, metric
  // Reuse a single packed array. BVH partitioning shuffles collider slots,
  // so per-slot buffers could grow to the largest group ever seen in each.
  let extents=new Float64Array(0)
  // One hierarchy leaf per damage recipient. The swept union is refit
  // once, including all child motion. Test those child spheres only when
  // the shot enters this part. Never trust a user-supplied parent radius.
  function add(actor,shape,spheres) {
    const c=colliders[count] ??= bounds()
    count++
    c.actor=actor
    c.shape=shape
    c.spheres=spheres
    c.offset=0
    if (actor) {
      check(shape.multiplier===undefined || nonnegative(shape.multiplier),'invalid damage multiplier')
      const n=spheres?spheres.length:1
      if(n>1){
        c.offset=extentCount
        extentCount+=6*n
        if(extentCount>extents.length){
          const next=new Float64Array(Math.max(384,extentCount,extents.length*2))
          next.set(extents)
          extents=next
        }
      }
      for(let j=0;j<n;j++){
        const volume=spheres?spheres[j]:shape
        check(volume!=null,'invalid collision sphere')
        const a=volume.center, b=volume.previousCenter ?? a, r=volume.radius+(volume.arc?.pad??0)
        check(vector(a) && vector(b) && nonnegative(r),'invalid collision sphere')
        for (let i=0;i<3;i++) {
          const lo=Math.min(a[i],b[i])-r, hi=Math.max(a[i],b[i])+r
          if(n>1){
            const base=c.offset+6*j+2*i
            extents[base]=lo
            extents[base+1]=hi
          }
          c.min[i]=j===0?lo:Math.min(lo,c.min[i])
          c.max[i]=j===0?hi:Math.max(hi,c.max[i])
        }
      }
    } else {
      check(vector(shape.min) && vector(shape.max),'invalid box')
      for (let i=0;i<3;i++) {
        check(shape.min[i]<=shape.max[i],'inverted box')
        c.min[i]=shape.min[i]
        c.max[i]=shape.max[i]
      }
    }
  }
  function build(low,high,depth) {
    const n=nodes[used] ??= bounds()
    used++
    n.low=low; n.high=high
    let axis=0, longest=-1
    for (let k=0;k<3;k++) {
      let a=INF,b=-INF
      for (let i=low;i<high;i++) {
        const c=colliders[i]
        a=Math.min(a,c.min[k]); b=Math.max(b,c.max[k])
      }
      n.min[k]=a; n.max[k]=b
      if (b-a>longest) { longest=b-a; axis=k }
    }
    n.left=null
    if (high-low>6 && depth<24) {
      const pivot=n.min[axis]+n.max[axis]
      let mid=low
      for (let i=low;i<high;i++) {
        const c=colliders[i]
        if (c.min[axis]+c.max[axis]<pivot) {
          colliders[i]=colliders[mid]; colliders[mid++]=c
        }
      }
      if (mid===low || mid===high) mid=(low+high)>>>1
      n.left=build(low,mid,depth+1)
      n.right=build(mid,high,depth+1)
    }
    return n
  }
  function prepare(targets,boxes,tree) {
    count=used=0
    metric=tree&&tree.first<boxes.length?tree:null
    extentCount=0
    for (const actor of targets) {
      check(Number.isSafeInteger(actor.id) && Number.isFinite(actor.health),'invalid target')
      if (actor.health<=0) continue
      if (actor.parts?.length) {
        for (const part of actor.parts) {
          check(Number.isSafeInteger(part.id) && (part.health===undefined || Number.isFinite(part.health)),'invalid part')
          if (part.health!==undefined && part.health<=0) continue
          const spheres=part.spheres
          if (spheres===undefined) add(actor,part)
          else {
            check(Array.isArray(spheres) && spheres.length>0 && spheres.length<=64,'part requires 1..64 spheres')
            add(actor,part,spheres)
          }
        }
      } else add(actor,actor)
    }
    if(metric){
      for(let i=0;i<metric.first;i++)add(null,boxes[i])
    }else for(const b of boxes)add(null,b)
    root=count>12?build(0,count,0):null
  }
  function scan(s,low,high) {
    for (let i=low;i<high;i++) {
      const c=colliders[i]
      if (c.actor?.id===s.owner || (s.solidsOnly&&c.actor) || !alive(c)) continue
      const limit=s.best+EPS
      let t=INF, sphere=-1
      if (c.spheres) {
        if (slab(s.position,s.delta,c,s.radius,limit)===INF) continue
        // Input order wins exact ties. Keep the chosen index on the shot:
        // other projectiles may hit different spheres of this same part.
        const ext=extents
        for(let j=0;j<c.spheres.length;j++){
          const k=c.offset+6*j
          if(c.spheres.length>1&&(ext[k]>s.x1||ext[k+1]<s.x0||ext[k+2]>s.y1||ext[k+3]<s.y0||
            ext[k+4]>s.z1||ext[k+5]<s.z0))continue
          const hit=sphereTime(s,Math.min(t,limit),c.spheres[j])
          if(hit<t-EPS){t=hit;sphere=j}
          if(t===0)break
        }
      } else if (c.actor && c.shape.geometry) {
        if(slab(s.position,s.delta,c,s.radius,limit)===INF)continue
        t=s.span&&c.shape.arc?.moving?arcTime(s,limit,c.shape):precisionTime(s,limit,c.shape)
      } else if (c.actor) t=sphereTime(s,limit,c.shape)
      else t=coverTime(s.position,s.delta,c,s.radius,slab(s.position,s.delta,c,s.radius,limit),limit)
      if (t<s.best-EPS || (t<=limit && first(c,s.contact))) {
        s.best=Math.min(t,1)
        s.contact=c
        s.sphere=sphere
      }
    }
  }
  function visit(s,n) {
    if (slab(s.position,s.delta,n,s.radius,s.best+EPS)===INF) return
    if (n.left) { visit(s,n.left); visit(s,n.right) }
    else scan(s,n.low,n.high)
  }
  function trace(s) {
    s.best=1; s.contact=null
    if(extentCount){
      // A conservative prism over the whole tick removes most off-axis
      // spheres without evaluating the moving quadratic on each child.
      const p=s.position,d=s.delta
      const r=s.radius+EPS*(1+Math.abs(d[0])+Math.abs(d[1])+Math.abs(d[2])+
        Math.abs(p[0])+Math.abs(p[1])+Math.abs(p[2]))
      s.x0=p[0]+Math.min(0,d[0])-r;s.x1=p[0]+Math.max(0,d[0])+r
      s.y0=p[1]+Math.min(0,d[1])-r;s.y1=p[1]+Math.max(0,d[1])+r
      s.z0=p[2]+Math.min(0,d[2])-r;s.z1=p[2]+Math.max(0,d[2])+r
    }
    if (root) visit(s,root)
    else scan(s,0,count)
    if(metric)visitMetric(s,metric)
  }
  function clear() {
    metric=null
    for (let i=0;i<count;i++) colliders[i].actor=colliders[i].shape=colliders[i].spheres=null
  }
  return {prepare,trace,clear}
}

function normal(s,c) {
  const p=s.position, shape=s.sphere<0?c.shape:c.spheres[s.sphere], n=xyz()
  if (c.actor) {
    if(s.span&&shape.arc?.moving)return arcNormal(s,shape,n)
    if(shape.geometry)return precisionNormal(s,shape,n)
    const end=shape.center, start=shape.previousCenter ?? end
    const t=s.from+s.best*s.span
    for (let k=0;k<3;k++) n[k]=p[k]-start[k]-(end[k]-start[k])*t
  } else {
    let face=0, sign=1, distance=INF
    for (let k=0;k<3;k++) {
      const a=p[k]-shape.min[k], b=shape.max[k]-p[k]
      if (Math.min(a,b)<distance) { distance=Math.min(a,b); face=k; sign=a<b?-1:1 }
      n[k]=a<0?a:b<0?-b:0
    }
    if (s.radius===0 || distance>=0) { n.fill(0); n[face]=sign }
  }
  const len=Math.hypot(...n)
  for (let k=0;k<3;k++) n[k]=len?n[k]/len:-s.direction[k]
  return n
}
function impact(s,events) {
  const c=s.contact, n=c?normal(s,c):null, point=s.position.slice()
  if (n) for (let k=0;k<3;k++) point[k]-=s.radius*n[k]
  const event={shot:s.id,owner:s.owner,time:s.time,point,normal:n}
  if (!c) { events.push({...event,type:'expire'}); return }
  if (!c.actor) { events.push({...event,type:'block',box:c.shape.id}); return }
  const target=c.actor, part=c.shape===target?null:c.shape
  const amount=s.damage*(c.shape.multiplier ?? 1)
  const damage=Math.min(target.health,amount)
  target.health-=damage
  Object.assign(event,{type:'hit',target:target.id,part:part?.id ?? null,damage,health:target.health})
  if(part?.geometry)restContact(event,s,target,part)
  if (s.sphere>=0) event.sphere=s.sphere
  if (part?.health!==undefined) {
    part.health=Math.max(0,part.health-amount)
    event.partHealth=part.health
  }
  events.push(event)
  if (part?.health===0) events.push({...event,type:'break'})
  if (target.health===0) events.push({...event,type:'kill'})
}

// Min heap for chronological damage. If another projectile destroyed a body
// or part before a pending impact, only that projectile needs a new query.
function earlier(a,b) { return a.time<b.time || (a.time===b.time && a.id<b.id) }
function enqueue(heap,s) {
  let i=heap.length
  while (i>0) {
    const p=(i-1)>>1
    if (!earlier(s,heap[p])) break
    heap[i]=heap[p]; i=p
  }
  heap[i]=s
}
function pop(heap) {
  const first=heap[0], last=heap.pop()
  if (heap.length) {
    let i=0
    while (i*2+1<heap.length) {
      let j=i*2+1
      if (j+1<heap.length && earlier(heap[j+1],heap[j])) j++
      if (!earlier(heap[j],last)) break
      heap[i]=heap[j]; i=j
    }
    heap[i]=last
  }
  return first
}

export function createCombat({capacity=2048}={},recordFlights=false) {
  check(Number.isInteger(capacity) && capacity>0 && capacity<=65536,'capacity must be 1..65536')
  const active=[], free=[], heap=[], index=collisionIndex()
  // Optional display history lasts exactly one step. Snapshot the segment
  // before the pool can recycle it. End time is patched after chronological
  // damage resolution, including any resweep through a destroyed part.
  let serial=0,flights,used=0
  function saveFlight(s){
    if(!flights||used===flights.length){
      const size=Math.min(capacity*10,used?used*2:320)
      const next=new Float64Array(size)
      if(flights)next.set(flights)
      flights=next
    }
    const i=used
    s.row=i
    flights[i]=s.id
    flights[i+1]=s.from
    flights[i+2]=s.span
    flights[i+3]=1
    for(let k=0;k<3;k++){
      flights[i+4+k]=s.position[k]
      flights[i+7+k]=s.delta[k]
    }
    used+=10
  }
  function forEachFlight(alpha,emit){
    check(Number.isFinite(alpha)&&alpha>=0&&alpha<=1,'flight alpha')
    if(!recordFlights||alpha===1){
      for(const s of active)if(!s.delay&&s.speed)emit(s.id,s.position[0],s.position[1],s.position[2])
      return
    }
    for(let i=0;i<used;i+=10){
      if(alpha<flights[i+1]||alpha>=flights[i+3])continue
      const t=flights[i+2]?Math.min(1,(alpha-flights[i+1])/flights[i+2]):0
      emit(flights[i],flights[i+4]+t*flights[i+7],flights[i+5]+t*flights[i+8],flights[i+6]+t*flights[i+9])
    }
  }
  function fire({owner,origin,direction,speed=0,damage=1,range=100,radius=0,delay=0}) {
    if (active.length===capacity) return 0
    check(Number.isSafeInteger(owner) && vector(origin) && vector(direction),'invalid owner, origin or direction')
    const length=Math.hypot(...direction)
    check(positive(length) && nonnegative(speed) && nonnegative(damage) &&
      positive(range) && nonnegative(radius) && nonnegative(delay),'invalid shot parameters')
    const s=free.pop() ?? {origin:xyz(),position:xyz(),direction:xyz(),delta:xyz()}
    s.id=++serial
    for (let i=0;i<3;i++) {
      s.position[i]=s.origin[i]=origin[i]
      s.direction[i]=direction[i]/length
    }
    s.owner=owner; s.speed=speed; s.damage=damage; s.range=range; s.travel=0; s.error=0
    s.radius=radius; s.delay=delay; s.done=false
    active.push(s)
    return s.id
  }
  // Read-only queries use the exact same spatial index, cover priority and
  // sphere tests as a shot, at the end pose. No shot ID or pool slot used.
  let prepared=false
  function invalidate(){
    if(prepared)index.clear()
    prepared=false
  }
  function trace(rays,targets=[],boxes=[],tree,dt,reuse=false){
    check(Array.isArray(rays)&&rays.length>0&&rays.length<=64,'expected 1..64 rays')
    const s={from:dt?0:1,span:dt?1:0,position:xyz(),delta:xyz(),direction:xyz()}
    const endpoint=v=>Array.isArray(v)&&vector(v)&&v.every(x=>Math.abs(x)<=1e6)
    const result=[]
    // The world owns a stable pose between simulation steps and edits.
    // Standalone callers can supply arbitrary arrays and always refit.
    if(!reuse)invalidate()
    try{
      if(!prepared){index.prepare(targets,boxes,tree);prepared=reuse}
      for(const ray of rays){
        check(endpoint(ray?.from)&&endpoint(ray?.to),'invalid ray endpoints')
        const {from,to,radius=0,ignore=null,solidsOnly=false}=ray
        check(nonnegative(radius)&&radius<=10000&&(ignore===null||Number.isSafeInteger(ignore))&&
          typeof solidsOnly==='boolean','invalid ray options')
        s.owner=ignore;s.solidsOnly=solidsOnly;s.radius=radius
        for(let k=0;k<3;k++){
          s.position[k]=from[k]
          s.delta[k]=to[k]-from[k]
        }
        const length=Math.hypot(...s.delta)
        check(dt||length>1e-10,'zero length ray')
        for(let k=0;k<3;k++)s.direction[k]=length?s.delta[k]/length:0
        index.trace(s)
        const c=s.contact
        for(let k=0;k<3;k++)s.position[k]+=s.best*s.delta[k]
        const n=c?normal(s,c):null,point=s.position.slice()
        if(n)for(let k=0;k<3;k++)point[k]-=radius*n[k]
        const hit={type:!c?'clear':c.actor?'actor':'solid',distance:s.best*length,
          position:s.position.slice(),point,normal:n}
        if(dt){hit.fraction=s.best;hit.time=s.best*dt}
        if(c?.actor){
          if(c.shape.geometry)restContact(hit,s,c.actor,c.shape)
          hit.target=c.actor.id
          hit.part=c.actor===c.shape?null:c.shape.id
          if(s.sphere>=0)hit.sphere=s.sphere
        }else if(c){
          hit.box=c.shape.id
          if(c.shape.elementId!==undefined)hit.elementId=c.shape.elementId
        }
        result.push(hit)
      }
    }finally{if(!prepared)index.clear()}
    return result
  }
  function schedule(s) {
    index.trace(s)
    if (s.contact || s.travel===s.range) {
      s.time=s.delay+s.best*s.duration
      enqueue(heap,s)
    }
  }
  function step(dt,targets=[],boxes=[],tree) {
    check(positive(dt),'dt must be positive')
    const events=[]
    used=0
    if (!active.length) return events
    invalidate()
    index.prepare(targets,boxes,tree)
    for (const s of active) {
      if (s.delay>=dt) continue
      // Compensated distance from launch avoids an extra tick at the range
      // endpoint, and avoids cumulative drift in the position components.
      const period=dt-s.delay, old=s.travel
      const step=s.speed?period*s.speed-s.error:s.range
      const next=old+step
      s.travel=next>=s.range*(1-EPS)?s.range:next
      s.error=(next-old)-step
      s.duration=s.speed?Math.min(period,(s.travel-old)/s.speed):0
      s.from=s.speed?s.delay/dt:1
      s.span=s.duration/dt
      for (let k=0;k<3;k++) s.delta[k]=s.origin[k]+s.direction[k]*s.travel-s.position[k]
      if(recordFlights&&s.speed)saveFlight(s)
      schedule(s)
    }
    while (heap.length) {
      const s=pop(heap)
      if (s.contact && !alive(s.contact)) { schedule(s); continue }
      for (let k=0;k<3;k++) s.position[k]+=s.best*s.delta[k]
      if(recordFlights&&s.speed)flights[s.row+3]=s.time/dt
      impact(s,events)
      if(s.cover)s.cover.shape=null
      s.contact=null; s.done=true
    }
    let count=0
    for (const s of active) {
      if (s.done) { free.push(s); continue }
      if (s.delay>=dt) s.delay-=dt
      else {
        for (let k=0;k<3;k++) s.position[k]+=s.delta[k]
        s.delay=0
      }
      active[count++]=s
    }
    active.length=count
    index.clear()
    return events
  }
  return {
    fire,step,trace,invalidate,capacity,forEachFlight,
    get count() { return active.length },
    forEachShot(callback) {
      for (const s of active) if (!s.delay && s.speed) callback(s.id,s.position,s.direction,s.owner,s.speed)
    },
    reset() { while (active.length) free.push(active.pop()); serial=used=0 }
  }
}

// One clock per weapon. step(dt,{trigger,reload},emit) calls emit(delay)
// for every shot in [0,dt). Forward delay to combat.fire for accurate travel.
// The default magazine is unlimited. Finite magazines auto-reload while
// firing. Returning false or 0 from emit preserves ammunition on overflow.
export function createWeapon({interval=.1,magazine=INF,reload=1,automatic=true}={}) {
  check(positive(interval) && (magazine===INF || (Number.isSafeInteger(magazine) && magazine>0)) &&
    nonnegative(reload),'invalid weapon options')
  let ammo, cooldown, reloading, held
  function reset() { ammo=magazine; cooldown=reloading=0; held=false }
  reset()
  function beginReload() {
    if (!reloading && ammo<magazine) {
      reloading=reload
      if (!reload) ammo=magazine
    }
  }
  function step(dt,input,emit) {
    check(positive(dt) && dt/interval<=4096,'invalid weapon dt or excessive fire rate')
    const trigger=!!input.trigger
    let firing=trigger && (automatic || !held), t=0, fired=0
    held=trigger
    if (input.reload) beginReload()
    // Normalize endpoint drift so a shot exactly on a boundary belongs
    // to the next tick, regardless of accumulation in the previous ticks.
    const eps=EPS*Math.max(dt,reloading,interval)
    while (t<dt) {
      const wait=firing?Math.max(cooldown,reloading):dt-t
      const elapsed=Math.min(wait,dt-t)
      t+=elapsed
      cooldown=Math.max(0,cooldown-elapsed)
      if (cooldown<=eps) cooldown=0
      if (reloading) {
        reloading-=elapsed
        if (reloading<=eps) { reloading=0; ammo=magazine }
      }
      if (!firing || t>=dt-eps) break
      const accepted=emit(t)
      if (accepted===false || accepted===0) { firing=false; continue }
      fired++; ammo--; cooldown=interval
      if (ammo===0) beginReload()
      if (!automatic) firing=false
    }
    return fired
  }
  return {
    step,reset,
    get ammo() { return ammo },
    get cooldown() { return cooldown },
    get reloading() { return reloading }
  }
}
