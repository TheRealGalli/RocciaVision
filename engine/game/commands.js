import {capturePage} from './capture.js'
import {createUnits} from './units.js'

// No text evaluation. Keep response sizes bounded even for large scenes.
// Mutations run as one task between frames, including during input pause.
// Object identity is meaningful within one map. Array offsets can change
// when removing a sibling, so always compare by the stable element name.
export function elementDiff(previous,current){
  const old=new Map(previous.map(o=>[o.id,o]))
  const changed=[],added=[]
  for(const item of current){
    if(item!==old.get(item.id))changed.push(item)
    if(!old.delete(item.id))added.push(item.id)
  }
  return {changed,added,removed:[...old.keys()]}
}

// The wire protocol accepts exactly one mutation payload. Both live
// commands and offline revisions use the same guarded map transaction.
export function mutation({op,changes,transform,copy,align,restore,steps}){
  if(copy!==undefined)throw Error('copy must be inside transform')
  if(align!==undefined)throw Error('align must be inside transform')
  if(restore!==undefined){
    if(op!=='preview'||!['undo','redo'].includes(restore)||changes!==undefined||transform!==undefined)
      throw Error('restore requires a separate undo or redo preview')
    return {restore,steps}
  }
  if(steps!==undefined)throw Error('steps requires history')
  if(transform!==undefined){
    if(changes!==undefined)throw Error('choose changes or transform')
    return {transform}
  }
  if(!Array.isArray(changes))throw Error('changes or transform required')
  return changes
}

// Check before the channel strips fields, so a malformed history request
// cannot be reduced to a valid single-step mutation in transit.
export function validateHistory(request){
  const {op,steps,restore}=request
  if(restore!==undefined&&op!=='preview')throw Error('restore requires preview')
  if(op==='undo'||op==='redo'){
    if(!Number.isSafeInteger(request.expectedVersion)||request.changes!==undefined||
      request.copy!==undefined||request.align!==undefined||request.preview!==undefined)
      throw Error('history requires expectedVersion and no changes')
  }else if(steps!==undefined&&restore===undefined)throw Error('steps requires history')
  if(steps!==undefined&&(!Number.isSafeInteger(steps)||steps<1||steps>16))
    throw Error('history steps must be 1..16')
}

// Discover authored IDs before an inspect/edit, without copying a whole
// scene into the reply. A query never advances time or retains old maps.
export function survey(snapshot,query={}){
  const record=o=>o&&typeof o==='object'&&!Array.isArray(o)
  const vector=v=>Array.isArray(v)&&v.length===3&&[0,1,2].every(k=>Number.isFinite(v[k]))
  if(!record(query)||Object.keys(query).some(k=>!['offset','limit','kind','geometry','bounds'].includes(k)))
    throw Error('survey: invalid query')
  const {offset=0,limit=32,kind,geometry='extent',bounds}=query
  if(!Number.isSafeInteger(offset)||offset<0||offset>1024)throw Error('survey: invalid offset')
  if(!Number.isSafeInteger(limit)||limit<1||limit>64)throw Error('survey: limit must be 1..64')
  if(kind!==undefined&&!['opening','stairs','box','lamp'].includes(kind))throw Error('survey: invalid kind')
  if(!['extent','parts','solid'].includes(geometry))throw Error('survey: invalid geometry')
  if(bounds!==undefined&&(!record(bounds)||Object.keys(bounds).some(k=>k!=='min'&&k!=='max')||
    !vector(bounds.min)||!vector(bounds.max)||bounds.min.some((v,k)=>v>=bounds.max[k])))
    throw Error('survey: invalid bounds')
  function intersects(c,d,box){
    if(!bounds)return true
    for(let k=0;k<3;k++){
      const lo=box?box.min[k]:c[k]-d[k]*.5
      const hi=box?box.max[k]:c[k]+d[k]*.5
      if(hi<=bounds.min[k]+1e-10||lo>=bounds.max[k]-1e-10)return false
    }
    return true
  }
  // Both components and elements are flattened in map record order.
  // A single cursor skips empty definitions and repeated treads without
  // allocating an ID table. Use exact physical edges on solid queries.
  const solid=geometry==='solid'
  const rows=solid?snapshot.boxes:geometry==='parts'?snapshot.instances:null
  const elements=[]
  let total=0,cursor=0
  for(const item of snapshot.elements){
    const accept=!kind||(kind==='box'?!item.opening&&!item.stairs:!!item[kind])
    if(rows){
      let found=false
      while(cursor<rows.length&&rows[cursor].elementId===item.id){
        const row=rows[cursor++]
        if(accept&&!found)found=solid?intersects(null,null,row):intersects(row.position,row.dimensions)
      }
      if(!found)continue
    }else if(!accept||!intersects(item.center,item.dimensions))continue
    if(total++>=offset&&elements.length<limit)elements.push(item)
  }
  const end=offset+elements.length
  return {offset,total,next:end<total?end:null,elements}
}

export function dispatch(world,request){
  return execute(world,request)
}

function execute(world,request,walked){
  if(request.op==='capture')return capturePage(world,request)
  validateHistory(request)
  if(request.transform!==undefined&&request.op!=='edit'&&request.op!=='preview')
    throw Error('transform requires edit or preview')
  let previous,revision
  if(request.op==='edit'||request.op==='preview'){
    if(!Number.isSafeInteger(request.expectedVersion))throw Error('expectedVersion required')
    previous=world.map.elements
    const stage=request.op==='preview'?world.previewElements:world.commitElements
    revision=walked??stage(mutation(request),request.expectedVersion,request.routes)
  }else if(request.op==='undo'||request.op==='redo'){
    previous=world.map.elements
    revision=world.restoreElements(request.op,request.expectedVersion,request.routes,request.steps)
  }else if(!['state','trace','sweep','mechanics','walk','inspect','survey'].includes(request.op))throw Error('unknown command')
  const {player,map,clock}=world
  const state={version:map.version,history:world.history,historyCounts:world.historyCounts,tick:clock.tick,count:map.elements.length,
    boxes:world.boxes.length,position:player.motor.position.slice(),health:player.health,
    grounded:player.motor.grounded,jammed:player.motor.stuck,dropped:clock.dropped}
  if(map.lamps.length||previous)state.lamps=map.lamps
  if(request.op==='survey'){
    if(!Number.isSafeInteger(request.expectedVersion))throw Error('expectedVersion required')
    if(request.expectedVersion!==map.version)throw Error('survey: stale revision')
    if(request.changes!==undefined)throw Error('survey: cannot edit')
    state.survey=survey(map,request.query)
  }
  if(request.op==='inspect'){
    if(!Number.isSafeInteger(request.expectedVersion))throw Error('expectedVersion required')
    state.group=world.inspectElements(request.ids,request.expectedVersion,request.anchors)
  }
  if(request.op==='walk'){
    state.routes=walked??world.checkRoutes(request.routes,request.expectedVersion)
    state.pass=state.routes.every(r=>r.pass)
  }
  if(request.op==='mechanics')Object.assign(state,world.mechanics(request.fits))
  if(request.op==='trace'||request.op==='sweep')state.rays=world[request.op](request.rays,request.expectedVersion)
  if(request.op==='state'){
    if(request.markers!==undefined){
      const units=createUnits()
      state.markers=request.markers.map(({actor,index,part,anchor})=>{
        const a=world.actors[actor]
        const active=a.health>0&&!a.recoveryPending&&!a.visual.broken.some(p=>p.id===part)
        const local=a.rig?a.rig.point(part,anchor):anchor
        const point=units.set({scale:a.scale,position:a.center,yaw:a.angle}).toWorld.point(local)
        return {actor,index,part,active,metresPerUnit:a.scale,local,point}
      })
    }
    if(request.ids!==undefined){
      if(!Array.isArray(request.ids)||request.ids.length>64||request.ids.some(id=>typeof id!=='string'||id.length>63))
        throw Error('expected up to 64 element ids')
      const byId=new Map(map.elements.map(o=>[o.id,o]))
      state.elements=request.ids.map(id=>byId.get(id)??null)
    }
    if(world.contacts)state.contacts={...world.contacts}
    if(request.hits===true){
      const e=world.lastHit
      state.lastHit=e?{...e,point:e.point.slice(),normal:e.normal.slice(),...(e.local?{local:e.local.slice(),localNormal:e.localNormal.slice()}:{})}:null
    }
    state.recoveryPending=player.recoveryPending
    state.recoveries=player.recoveries
    state.ammo=Number.isFinite(player.weapon.ammo)?player.weapon.ammo:null
    state.actors=world.actors.slice(1,65).map(a=>({id:a.id,health:a.health,recoveries:a.recoveries,position:a.motor.position.slice()}))
    state.actorCount=world.actors.length-1
    if(request.muzzles===true){
      state.muzzle=player.muzzle?.read(player)??null
      for(const actor of state.actors){
        const a=world.actors[actor.id]
        actor.muzzle=a.muzzle?.read(a)??null
      }
    }
    if(request.stride===true){
      const read=s=>s?{distance:s.distance,amount:s.amount}:null
      state.stride=read(player.stride)
      for(const actor of state.actors)actor.stride=read(world.actors[actor.id].stride)
    }
    if(request.navigation===true){
      const current=world.navigation?.version===map.version
      state.navigation=current?{...world.navigation}:null
      if(current)for(const actor of state.actors)actor.stairs=world.actors[actor.id].input.stairs??null
    }
    if(request.perception===true){
      // The last physical decision is meaningful only on the revision
      // that produced it. Never run a brain from a read-only command.
      const current=world.navigation?.version===map.version
      for(const actor of state.actors){
        const a=world.actors[actor.id],u=a.input
        actor.perception=current&&a.brain&&a.health>0&&!a.recoveryPending&&u?.state?
          {state:u.state,visible:u.visible,fire:u.fire,fired:a.fired,telegraph:u.telegraph,
            attackAt:u.attackAt??null,aimPart:u.aimPart??null,aimSphere:u.aimSphere??null}:null
      }
    }
  }
  if(previous){
    const {snapshot,routes,group}=revision
    if(group)state.group=group
    if(request.op==='preview'){
      state.proposedLamps=snapshot.lamps
      state.proposedVersion=snapshot.version
      state.proposedCount=snapshot.elements.length
      state.proposedBoxes=snapshot.boxes.length+world.boxes.length-map.boxes.length
      state.before=revision.before
    }
    if(routes){
      state.routes=routes
      state.pass=revision.pass??routes.every(r=>r.pass)
    }
    const {changed,added,removed}=elementDiff(previous,snapshot.elements)
    state.changedCount=changed.length
    if(changed.length<=64)state.changed=changed
    state.addedCount=added.length
    state.removedCount=removed.length
    if(added.length<=64)state.added=added
    if(removed.length<=64)state.removed=removed
  }
  return state
}

// Let input and animation proceed during long read-only walks. The same
// motor and route limits apply in synchronous Node and the local browser.
// Wall-clock time controls scheduling only, never simulation results.
export async function dispatchLive(world,request){
  const preview=request.op==='preview'
  if(!preview&&(request.op!=='walk'||request.transform!==undefined))return dispatch(world,request)
  if(preview&&!Number.isSafeInteger(request.expectedVersion))throw Error('expectedVersion required')
  const {op,expectedVersion}=request
  let start=performance.now(),slices=0,pauses=0
  const work=world.checkRouteBatches(request.routes,expectedVersion,preview?mutation(request):undefined)
  for(;;){
    const part=work.next()
    slices++
    if(part.done){
      const state=execute(world,{op,expectedVersion},part.value)
      state.walkSlices=slices
      state.walkPauses=pauses
      return state
    }
    if(performance.now()-start<1.5)continue
    // A high-priority continuation can starve RAF and GPU fence callbacks.
    if(globalThis.scheduler?.postTask)await globalThis.scheduler.postTask(()=>{},{priority:'background'})
    else await new Promise(resolve=>setTimeout(resolve,0))
    pauses++
    start=performance.now()
  }
}

export function linkSession(session){
  const events=new EventSource('./control')
  events.onmessage=async e=>{
    const request=JSON.parse(e.data)
    const reply={id:request.id}
    try{
      // Pick and report synchronously from one completed submission.
      reply.state=request.op==='pick'||request.op==='locate'
        ?session.pick(request):await dispatchLive(session.world,request)
      if(request.op!=='capture')reply.state.gpu=session.report(request.op==='state'&&request.timings===true)
    }
    catch(error){reply.error=error.message}
    try{
      await fetch('./ack',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(reply)})
    }catch{events.close()}
  }
  const close=()=>events.close()
  events.onerror=close
  return close
}
