// Optional upright kinematic bodies. A motor first proposes a static-safe
// endpoint. Test relative sweeps before firing or sampling animated hitboxes.
// Each constraint only shortens motion toward the obstacle. No impulses are
// transferred to a stationary body, and a slide retains its tangent motion.
import {collectMetric} from './movement.js'
const eps=1e-8
const {min,max,abs}=Math
function overlaps(a,b,n){
  const u=a.start,v=b.start,r=a.m.radius+b.m.radius
  return abs(u[0]-v[0])<r-eps&&(n===2||abs(u[2]-v[2])<r-eps)&&
    u[1]+a.m.height>v[1]+eps&&v[1]+b.m.height>u[1]+eps
}

// Swept slabs of the two motor boxes over one normalized simulation tick.
// An exact graze has no interior, thus doesn't impede tangent motion.
function impact(a,b,box,n){
  let enter=-Infinity,leave=Infinity,axis=-1
  const r=a.m.radius+(b?b.m.radius:0)
  for(let k=0;k<n;k++){
    const p=a.start[k]-(b?b.start[k]:0)
    const v=a.d[k]-(b?b.d[k]:0)
    const lo=(b?0:box.min[k])-(k===1?a.m.height:r)
    const hi=(b?(k===1?b.m.height:0):box.max[k])+(k===1?0:r)
    if(abs(v)<1e-14){
      if(p<=lo+eps||p>=hi-eps)return -1
      continue
    }
    if(v>0?p>=hi-eps:p<=lo+eps)return -1
    const gap=v>0?lo-p:hi-p
    const t=abs(gap)<=eps?0:gap/v
    if(t>enter||t===enter&&k===1){enter=t;axis=k}
    leave=min(leave,((v>0?hi:lo)-p)/v)
    if(enter>=leave||enter>=1)return -1
  }
  if(enter<0||axis<0||leave<=0)return -1
  a.time=enter
  return axis
}

function stop(b,k,d){
  if(abs(d-b.d[k])<1e-12)return false
  b.d[k]=d
  b.m.velocity[k]=0
  b.changed=true
  return true
}

// Shortening one axis can expose a corner along the new diagonal. Check the
// revised entire segment against static boxes, including very thin walls.
function guard(b,boxes,n,bounds,nearby){
  // Corrections only shorten a displacement component. The swept XZ
  // rectangle stays conservative for all six attempts, including dashes.
  const legacy=boxes.length-(bounds?bounds.length/4:0)
  let count=legacy
  if(bounds){
    const p=b.start,d=b.d,r=b.m.radius+eps
    count+=collectMetric(nearby,0,legacy,bounds,
      p[0]+min(0,d[0])-r,p[0]+max(0,d[0])+r,
      p[2]+min(0,d[2])-r,p[2]+max(0,d[2])+r,n)
  }
  for(let pass=0;pass<6;pass++){
    let first=1,axis=-1
    for(let i=0;i<count;i++){
      const box=boxes[i<legacy?i:nearby[i-legacy]]
      // The motor climbed vertically before moving over a tread. A straight
      // diagonal through that same riser would falsely block a shortened
      // horizontal move. Only allow surfaces at or below the remaining rise.
      if(b.m.stepped&&b.d[1]>eps&&box.max[1]<=b.start[1]+b.d[1]+eps)continue
      const k=impact(b,null,box,n)
      if(k>=0&&b.time<first){first=b.time;axis=k}
    }
    if(axis<0||!stop(b,axis,b.d[axis]*first))return
  }
  freeze(b,n)
}

// A horizontal restriction can cancel the planned climb or shorten a step
// down. The static guard may then have stopped Y at the *old* tread. Probe
// only within the original height change and never through another actor.
// The final XZ endpoints are fixed. Any subsequent correction is downwards.
function supportDrop(b,active,n){
  const {m,start,d}=b
  if(!m.grounded||m.jumped||m.landed)return 0
  const y=start[1]+d[1],goal=m.position[1]
  let drop=y-min(start[1],goal)
  if(drop<=eps||goal>=start[1]&&!m.stepped)return 0
  for(const a of active){
    if(a===b)continue
    const r=a.m.radius+m.radius
    if(abs(start[0]+d[0]-a.start[0]-a.d[0])>=r-eps||
       n===3&&abs(start[2]+d[2]-a.start[2]-a.d[2])>=r-eps)continue
    const top=a.start[1]+a.d[1]+a.m.height
    if(top<=y+eps)drop=min(drop,max(0,y-top))
  }
  return drop
}
function freeze(b,n){
  for(let k=0;k<n;k++)stop(b,k,0)
}
function restrict(a,b,k,t){
  const x=a.d[k],y=b.d[k]
  // When moving the same way, the leader keeps its full displacement.
  // The follower may use the gap plus that displacement, never more.
  if(x*y>0){
    if(abs(x)>abs(y))return stop(a,k,y+(x-y)*t)
    return stop(b,k,x+(y-x)*t)
  }
  const ca=stop(a,k,x*t),cb=stop(b,k,y*t)
  return ca||cb
}

// A persistent face contact requires area on all other axes. Test the final
// pose so a later restriction cannot trigger a spurious touch behind a body.
function face(a,b,n){
  const u=a.m.position,v=b.m.position,r=a.m.radius+b.m.radius
  let axis=-1
  for(let k=0;k<n;k++){
    const gap=k===1?max(u[1]-v[1]-b.m.height,v[1]-u[1]-a.m.height):abs(u[k]-v[k])-r
    if(gap>eps)return -1
    if(gap>=-eps){
      if(axis!==-1)return -1
      axis=k
    }
  }
  return axis
}

const order=(a,b)=>a.lo-b.lo||a.actor.id-b.actor.id
export function createBodyContacts(actors,n,boxes){
  const bodies=actors.filter(a=>a.spec.bodyContact!==false).map(actor=>({
    actor,m:actor.motor,start:[0,0,0],d:[0,0,0],changed:false,lo:0,hi:0,time:0,height:0
  }))
  const stats={passes:0,pairs:0,clips:0,limited:0,touching:0,entered:0}
  const held=new Map()
  function publish(tick,dt,events){
    for(let i=0;i<active.length;i++){
      const a=active[i]
      for(let j=i+1;j<active.length;j++){
        const b=active[j]
        if(b.lo>a.hi+eps)break
        const k=face(a,b,n)
        if(k<0)continue
        const lo=min(a.actor.id,b.actor.id),hi=max(a.actor.id,b.actor.id)
        const key=lo*actors.length+hi
        if(!held.has(key)){
          a.actor.contactAt=b.actor.contactAt=tick*dt
          stats.entered++
          events.push({type:'contact',a:lo,b:hi,axis:'xyz'[k],tick})
        }
        held.set(key,tick)
      }
    }
    for(const [key,last] of held)if(last!==tick)held.delete(key)
    stats.touching=held.size
  }
  const active=[],nearby=[]
  function begin(){
    active.length=0
    for(const b of bodies){
      if(b.actor.health<=0)continue
      const {m,start}=b
      for(let k=0;k<3;k++)start[k]=m.position[k]
      b.height=m.height;b.changed=false
      active.push(b)
    }
  }
  begin()
  for(let i=0;i<active.length;i++){
    const b=active[i],p=b.start,r=b.m.radius
    for(let j=0;j<i;j++)if(overlaps(b,active[j],n))
      throw RangeError('contacts: actors '+active[j].actor.id+' and '+b.actor.id+' overlap at spawn')
    for(const box of boxes)if(p[0]+r>box.min[0]+eps&&p[0]-r<box.max[0]-eps&&
      p[1]+b.height>box.min[1]+eps&&p[1]<box.max[1]-eps&&
      (n===2||p[2]+r>box.min[2]+eps&&p[2]-r<box.max[2]-eps))
      throw RangeError('contacts: actor '+b.actor.id+' overlaps solid at spawn')
  }
  function solve(tick,dt,events,bounds){
    stats.passes=stats.pairs=stats.clips=0
    if(active.length<2){held.clear();stats.touching=0;return}
    for(const b of active){
      const {m,start,d}=b,p=m.position
      for(let k=0;k<n;k++)d[k]=p[k]-start[k]
      b.lo=min(p[0],start[0])-m.radius
      b.hi=max(p[0],start[0])+m.radius
    }
    active.sort(order)
    // Volumes only shrink, so the initial broad phase remains conservative.
    // Alternate sweep order to propagate constraints down queues of actors.
    for(let pass=0;pass<12;pass++){
      let again=false
      stats.passes++
      for(let i=0;i<active.length;i++){
        const s=pass%2?active.length-1-i:i,a=active[s]
        for(let j=s+1;j<active.length;j++){
          const b=active[j]
          if(b.lo>=a.hi-eps)break
          stats.pairs++
          // A crouching body cannot stand through another actor.
          if(pass===0&&(a.m.height>a.height||b.m.height>b.height)&&overlaps(a,b,n)){
            const lower=a.start[1]<b.start[1]?a:b
            if(lower.m.height>lower.height){
              lower.m.height=lower.height
              lower.m.crouched=true
            }
          }
          const k=impact(a,b,null,n)
          if(k<0||!restrict(a,b,k,a.time))continue
          if(a.changed)guard(a,boxes,n,bounds,nearby)
          if(b.changed)guard(b,boxes,n,bounds,nearby)
          stats.clips++
          again=true
        }
      }
      if(!again)break
      if(pass===11){
        // Bounded failure mode for a pathological pressure chain. The whole
        // group started in valid poses. Never publish a penetrating result.
        for(const b of active)freeze(b,n)
        stats.limited++
      }
    }
    for(const b of active){
      if(!b.changed)continue
      const {m,start,d}=b
      const drop=supportDrop(b,active,n)
      for(let k=0;k<n;k++)m.position[k]=start[k]+d[k]
      m.reconcile(boxes,bounds,drop)
      if(m.stepped&&m.position[1]<=start[1]+eps)m.stepped=false
    }
    publish(tick,dt,events)
  }
  return {begin,solve,stats}
}
