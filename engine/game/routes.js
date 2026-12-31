// Test the current or a proposed static scene with a copy of a real motor.
// No access to live velocities, shots, pose layers, timers or renderer state.
import {walkBatches} from './walk.js'

const check=(ok,message)=>{if(!ok)throw RangeError('routes: '+message)}
const name=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/.test(x)
const keys=['id','actor','points','through','stairs','via','reverse','crouch']
function waypoint(p,m,id){
  check(Array.isArray(p)&&p.length===3&&[0,1,2].every(k=>Number.isFinite(p[k])&&Math.abs(p[k])<=2e4)&&
    (m.dimension!==2||p[2]===m.position[2]),id+' invalid waypoint or XY plane')
  return p.slice()
}
// Each reference is a full crossing, not just its centre. Validate the
// expanded size even if the referenced element is missing in this revision.
function itinerary(list,m,id){
  check(Array.isArray(list)&&list.length>0&&list.length<=32,id+' expected 1..32 via entries')
  let count=0
  const via=Array.from(list,(entry,i)=>{
    const label=id+' via['+i+']'
    if(Array.isArray(entry)){
      count++
      return waypoint(entry,m,label)
    }
    check(entry&&typeof entry==='object'&&Object.keys(entry).every(k=>
      k==='through'||k==='stairs'||k==='reverse'),label+' invalid reference')
    const {reverse=false}=entry
    const stairs=Object.hasOwn(entry,'stairs')
    check(stairs!==Object.hasOwn(entry,'through')&&typeof reverse==='boolean',
      label+' expected one through or stairs reference and optional boolean reverse')
    const field=stairs?'stairs':'through'
    check(name(entry[field])&&(stairs||m.dimension===3),label+' invalid reference or dimension')
    count+=2
    return {[field]:entry[field],reverse}
  })
  check(count>=2&&count<=32,id+' via must expand to 2..32 points')
  return via
}
function parse(list,motors,allowEmpty=false){
  if(list===undefined&&allowEmpty)return []
  check(Array.isArray(list)&&list.length>0&&list.length<=8,'expected 1..8 routes')
  return Array.from(list,s=>{
    check(s&&name(s.id)&&Object.keys(s).every(k=>keys.includes(k)),'invalid id or unknown field')
    const {id,actor=0,crouch=false,reverse=false,through,stairs}=s
    check(typeof crouch==='boolean'&&typeof reverse==='boolean',id+' invalid posture or direction')
    check(Number.isSafeInteger(actor)&&actor>=0&&actor<motors.length,id+' unknown actor')
    const m=motors[actor]
    if(s.via!==undefined){
      check(through===undefined&&stairs===undefined&&s.points===undefined,id+' expected via only')
      return {id,actor,crouch,reverse,via:itinerary(s.via,m,id)}
    }
    if(stairs!==undefined){
      check(name(stairs)&&through===undefined&&s.points===undefined,id+' expected a staircase id only')
      return {id,actor,crouch,reverse,stairs}
    }
    if(through!==undefined){
      check(name(through)&&s.points===undefined&&m.dimension===3,id+' expected a 3D opening')
      return {id,actor,crouch,reverse,through}
    }
    check(Array.isArray(s.points)&&s.points.length>=2&&s.points.length<=32,id+' expected 2..32 points')
    const points=Array.from(s.points,p=>waypoint(p,m,id))
    return {id,actor,crouch,reverse,points}
  })
}

// The ground line belongs to the opening. Leave a quarter metre of free
// approach on either side of the fully cleared body.
function crossing(wall,radius){
  const {opening:o,dimensions:d,center:c}=wall
  const k=o.axis==='x'?0:2,j=2-k
  const start=c.slice(),end=c.slice()
  start[k]=end[k]=c[k]+o.offset
  start[1]=end[1]=c[1]-d[1]/2
  const span=(j===2?1:-1)*(d[j]/2+radius+.25)
  start[j]+=span;end[j]-=span
  return [start,end]
}

// Both ends lie beyond the stair footprint. The live motor must find the
// floor and the upper landing independently and negotiate every riser. No
// injected vertical velocities or intermediate waypoints on a tread.
export function ascent(element,radius,plane){
  const {center,dimensions,stairs}=element
  const k=stairs.axis==='z'?2:0
  const extent=(dimensions[k]/2+radius+.25)*(stairs.reverse?-1:1)
  const start=center.slice(),end=center.slice()
  start[k]-=extent;end[k]+=extent
  start[1]-=dimensions[1]/2;end[1]+=dimensions[1]/2
  if(plane!==undefined)start[2]=end[2]=plane
  return [start,end]
}

function reference(entry,element,m){
  if(!element)return 'missing'
  if(entry.stairs){
    if(!element.stairs)return 'no-stairs'
    if(!element.solid)return 'not-solid'
    if(m.dimension===2&&element.stairs.axis==='z')return 'wrong-axis'
    return ascent(element,m.profile.radius,m.dimension===2?m.position[2]:undefined)
  }
  if(!element.opening)return 'no-opening'
  if(!element.solid)return 'not-solid'
  return crossing(element,m.profile.radius)
}

// Keep one continuous motor, support audit and tick budget. Original entry
// indices remain meaningful even when the caller reverses the whole walk.
function resolveVia(spec,m,find){
  const {via,reverse}=spec,points=[],owners=[]
  for(let n=0;n<via.length;n++){
    const i=reverse?via.length-1-n:n
    const entry=via[i]
    if(Array.isArray(entry)){
      points.push(entry)
      owners.push(i)
      continue
    }
    const elementId=entry.stairs??entry.through
    const pair=reference(entry,find(elementId),m)
    if(typeof pair==='string')return {failure:{pass:false,elementId,reason:pair,ticks:0,
      segment:points.length,position:null,viaFrom:i,viaTo:i}}
    const first=entry.reverse===reverse?0:1
    points.push(pair[first],pair[1-first])
    owners.push(i,i)
  }
  return {points,owners}
}

export function nearby(boxes,points,margin,dimension){
  let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity
  for(const p of points){
    x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0])
    z0=Math.min(z0,p[2]);z1=Math.max(z1,p[2])
  }
  // Keep the motor's hot slab loop on one shape of numeric array. An
  // authored scene can mix frozen map vectors and user-supplied arrays.
  const local=[]
  for(const b of boxes){
    const lo=b.min,hi=b.max
    if(lo[0]>x1+margin||hi[0]<x0-margin||dimension===3&&(lo[2]>z1+margin||hi[2]<z0-margin))continue
    local.push({id:b.id,elementId:b.elementId,
      min:[lo[0],lo[1],lo[2]],max:[hi[0],hi[1],hi[2]]})
  }
  return local
}

export function requirePass(results){
  for(const r of results)if(!r.pass)
    throw RangeError('route '+r.id+' failed at segment '+r.segment+': '+r.reason+
      (r.elementId?' ('+r.elementId+')':'')+
      (r.viaFrom===undefined?'':' via['+r.viaFrom+'] to via['+r.viaTo+']'))
}

// Route guards often survive changes to lights, material and geometry
// outside the corridor. Compare the exact input of the isolated motor,
// including order and IDs since the reported blocker depends on them.
function matches(c,boxes){
  if(c.length!==boxes.length)return false
  for(let i=0;i<boxes.length;i++){
    const a=c[i],b=boxes[i]
    if(a.id!==b.id||a.elementId!==b.elementId)return false
    for(let k=0;k<3;k++)if(a.min[k]!==b.min[k]||a.max[k]!==b.max[k])return false
  }
  return true
}
function samePath(a,b){
  if(a.length!==b.length)return false
  for(let i=0;i<a.length;i++)for(let k=0;k<3;k++)if(!Object.is(a[i][k],b[i][k]))return false
  return true
}

export function createRouteChecks(motors,dt,requiredRoutes){
  const fixed=parse(requiredRoutes,motors,true)
  const unique=list=>check(new Set(list.map(s=>s.id)).size===list.length,'duplicate route id')
  unique(fixed)
  // Only copied local obstacles and numeric waypoints survive. No snapshot,
  // instance, joint, actor or previous revision is retained. The time step
  // is fixed per checker. Explicit walk commands always take a fresh sample.
  const recent=[]
  let retained=0
  function* audit(id,points,crouch,local,motor,dimension,reuse,budget){
    const cacheable=reuse&&Object.isFrozen(motor)&&local.length<=1024
    if(cacheable)for(let i=recent.length-1;i>=0;i--){
      const prev=recent[i]
      if(prev.motor!==motor||prev.dimension!==dimension||prev.crouch!==crouch||
        prev.local.length!==local.length||!samePath(prev.points,points)||!matches(prev.local,local))continue
      if(i!==recent.length-1){recent.splice(i,1);recent.push(prev)}
      return {...prev.result,id,position:prev.result.position.slice()}
    }
    const result=yield* walkBatches({id,points,crouch},local,{motor,dimension,dt},budget||Infinity)
    if(!cacheable)return result
    while(recent.length>=32||retained+local.length>4096)retained-=recent.shift().local.length
    retained+=local.length
    recent.push({motor,dimension,crouch,local,points,result:{...result,position:result.position.slice()}})
    return result
  }
  function parseRoutes(routes){
    const specs=routes===undefined?fixed:fixed.concat(parse(routes,motors))
    if(routes!==undefined)unique(specs)
    return specs
  }
  function* evaluateSteps(snapshot,boxes,specs,reuse,budget){
    if(!specs.length)return []
    let index
    function find(id){
      index??=new Map(snapshot.elements.map(e=>[e.id,e]))
      return index.get(id)
    }
    const results=[]
    for(const spec of specs){
      if(budget&&results.length)yield
      const {id,crouch,actor,through,stairs,reverse}=spec
      const {profile:motor,dimension}=motors[actor]
      const info={id,actor,crouch,radius:motor.radius,height:crouch?motor.crouchHeight:motor.height}
      let points=spec.points,owners
      if(spec.via){
        const path=resolveVia(spec,motors[actor],find)
        if(path.failure){
          results.push({...info,...path.failure})
          continue
        }
        points=path.points
        owners=path.owners
      }else if(stairs||through){
        const elementId=stairs??through
        info[stairs?'stairs':'through']=elementId
        points=reference(spec,snapshot.elements.find(o=>o.id===elementId),motors[actor])
        if(typeof points==='string'){
          results.push({...info,pass:false,elementId,reason:points,ticks:0,segment:0,position:null})
          continue
        }
      }
      if(reverse&&!owners)points=points.slice().reverse()
      const margin=motor.radius+1+Math.max(motor.crouchSpeed,motor.maxSpeed)*dt
      const local=nearby(boxes,points,margin,dimension)
      const route=yield* audit(id,points,crouch,local,motor,dimension,reuse,budget)
      if(owners){
        const i=route.segment
        info.viaFrom=owners[i]
        info.viaTo=owners[i+1]
        info.pointCount=points.length
        info.segmentFrom=points[i].slice()
        info.segmentTo=points[i+1].slice()
      }
      results.push({...info,from:points[0].slice(),to:points.at(-1).slice(),...route})
    }
    return results
  }
  function evaluate(snapshot,boxes,routes,reuse=false){
    return evaluateSteps(snapshot,boxes,parseRoutes(routes),reuse,0).next().value
  }
  function* batches(snapshot,boxes,routes,proposal,candidateBoxes){
    // The local host edits metric geometry transactionally. Programmatic
    // callers may also mutate legacy boxes between two slices. Evaluate
    // the original geometry and reject a result for a changed scene.
    const specs=parseRoutes(routes)
    if(!specs.length)return proposal?{before:[],routes:[]}:[]
    const copy=list=>list.map(b=>Object.isFrozen(b)&&Object.isFrozen(b.min)&&Object.isFrozen(b.max)
      ?b:{id:b.id,elementId:b.elementId,min:b.min.slice(),max:b.max.slice()})
    const original=copy(boxes),candidate=proposal&&copy(candidateBoxes)
    const results=yield* evaluateSteps(snapshot,original,specs,!!proposal,1024)
    if(proposal){
      yield
      const after=yield* evaluateSteps(proposal,candidate,specs,true,1024)
      check(matches(original,boxes)&&matches(candidate,candidateBoxes),'stale geometry')
      return {before:results,routes:after}
    }
    check(matches(original,boxes),'stale geometry')
    return results
  }
  return {evaluate,batches,required:fixed.length,reset(){recent.length=0;retained=0}}
}
