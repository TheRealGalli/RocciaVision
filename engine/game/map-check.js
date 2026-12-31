// Read one JSON request from stdin. Nothing is written to the project.
// The caller retains the original scene and may keep the returned revision.
import {elementDiff,mutation,survey} from './commands.js'
import {createRecovery} from './recovery.js'
import {createMap,supportTurns} from './map.js'
import {turnXZ} from './transform.js'
import {unpackCapture} from './capture.js'
import {createWorld} from './world.js'
import {createClock} from './clock.js'
import {createMotor} from './movement.js'
import {createRouteChecks,requirePass} from './routes.js'
import {pathToFileURL} from 'node:url'

// Offline inspection uses motor dimensions only. Models and score files
// are deliberately never loaded. An open session also validates live spawns.
function solids(scene){
  return (scene.boxes??[]).map((b,id)=>{
    if(![b.min,b.max].every(v=>Array.isArray(v)&&v.length===3&&[0,1,2].every(k=>Number.isFinite(v[k])))||
       b.min.some((v,k)=>v>=b.max[k]))throw Error('map: invalid solid')
    if(!Number.isSafeInteger(b.id??id))throw Error('map: invalid solid id')
    return {min:b.min,max:b.max,id:b.id??id}
  })
}
function inspector(scene,routes,transform,legacy){
  if(routes===undefined&&scene.requiredRoutes===undefined&&!transform)return null
  const dimension=scene.dimension??3
  const specs=[scene.player??{},...(scene.actors??[])]
  const motors=specs.map(a=>
    createMotor({...a.motor,dimension,position:a.position}))
  const guards=transform?specs.map((a,i)=>createRecovery(a.recovery,motors[i])).filter(Boolean):[]
  const checks=createRouteChecks(motors,createClock(scene.clock).dt,scene.requiredRoutes)
  return snapshot=>{
    const boxes=legacy.concat(snapshot.boxes)
    if(dimension===2){
      const z=motors[0].position[2]
      if(motors.some(m=>m.position[2]!==z)||boxes.some(b=>b.min[2]>=z||b.max[2]<=z))
        throw Error('map: XY plane')
    }
    for(const guard of guards)guard.resolve(snapshot,legacy)
    return checks.evaluate(snapshot,boxes,routes)
  }
}
// A saved scene starts a new map with no live history. Materialize the
// rotation of local recovery offsets when serializing, without touching
// authored absolute positions or any unrelated actor data.
function persistOffsets(scene,turns){
  function update(actor){
    const points=actor?.recovery?.points
    if(!points)return actor
    let changed=false
    const next=points.map(site=>{
      if(!site.on||!site.offset)return site
      const count=turns.get(site.on)
      if(!count)return site
      if(!Array.isArray(site.offset)||site.offset.length!==2)throw Error('map: invalid recovery offset')
      const offset=turnXZ(site.offset[0],site.offset[1],count)
      changed=true
      return {...site,offset}
    })
    return changed?{...actor,recovery:{...actor.recovery,points:next}}:actor
  }
  if(scene.player)scene.player=update(scene.player)
  if(scene.actors){
    const actors=scene.actors.map(update)
    if(actors.some((a,i)=>a!==scene.actors[i]))scene.actors=actors
  }
}

// Rebase on the original local configuration. Only the metric records and
// their dependent XZ references come from the page. A new world checks
// original spawns (which the player may have left), routes and supports.
// Loading models, fitting hit regions and resolving score files stay in host.
export function restoreScene(scene,pages,expectedVersion){
  if(!scene||typeof scene!=='object'||Array.isArray(scene))throw Error('capture: source scene required')
  const {elements,turns}=unpackCapture(pages,expectedVersion,scene.dimension??3)
  const revised={...scene,elements}
  if(turns.size)persistOffsets(revised,turns)
  const actor=a=>a?.fitParts?{...a,fitParts:undefined}:a
  const world=createWorld({...revised,player:actor(revised.player),
    actors:revised.actors?.map(actor),music:undefined},{deferRigs:true})
  revised.elements=world.map.elements
  return {version:expectedVersion,scene:revised}
}

export function revise({scene,changes,transform,copy,align,restore,steps,inspect:selection,anchors,survey:query,capture,expectedVersion,
  version=capture===undefined?0:expectedVersion,preview=false,routes}){
  if(restore!==undefined||steps!==undefined)throw Error('map: history requires a live session')
  if(copy!==undefined)throw Error('copy must be inside transform')
  if(align!==undefined)throw Error('align must be inside transform')
  if(anchors!==undefined&&selection===undefined)throw Error('anchors require inspect')
  if(capture!==undefined){
    if(version!==expectedVersion||preview!==false||[changes,transform,selection,query,routes].some(o=>o!==undefined))
      throw Error('map: capture requires a separate restore at the expected version')
    return restoreScene(scene,capture,expectedVersion)
  }
  if(!scene||typeof scene!=='object'||!Array.isArray(scene.elements))throw Error('map: scene.elements required')
  if(!Number.isSafeInteger(version)||version<0||version>=Number.MAX_SAFE_INTEGER||
     (expectedVersion!==undefined&&expectedVersion!==version))throw Error('map: invalid or stale revision')
  const editing=changes!==undefined||transform!==undefined
  if(typeof preview!=='boolean'||(preview&&!editing))throw Error('map: preview requires changes or transform')
  if(editing&&selection!==undefined)throw Error('map: inspect cannot edit')
  if(query!==undefined&&(editing||selection!==undefined||routes!==undefined))
    throw Error('map: survey must be a separate read')
  const payload=editing?mutation({changes,transform}):null
  const points=scene.lighting?.points??[]
  if(!Array.isArray(points))throw Error('map: invalid lighting.points')
  const legacy=selection!==undefined||routes!==undefined||scene.requiredRoutes!==undefined||transform!==undefined
    ?solids(scene):[]
  const map=createMap(scene.elements,{dimension:scene.dimension??3,historyDepth:scene.historyDepth,
    reservedLights:points.length,fixedBoxes:legacy,deferRigs:true})
  if(query!==undefined)return {version,survey:survey(map.current,query)}
  const initial=map.current,inspect=inspector(scene,routes,transform!==undefined,legacy)
  let group=selection!==undefined?map.inspect(selection,0,anchors):undefined
  if(preview){
    const candidate=map.preview(payload,0,(_,context)=>{group=context.group})
    const result=inspect?.(candidate)??[]
    return {scene,version,proposedVersion:version+1,pass:result.every(r=>r.pass)&&(!group?.required||group.clear),
      ...(group?{group}:{}),
      before:inspect?.(initial)??[],routes:result,proposedLamps:candidate.lamps,
      ...elementDiff(initial.elements,candidate.elements)}
  }
  let result
  const snapshot=editing?map.edit(payload,0,inspect?(candidate,context)=>{
    group=context.group
    result=inspect(candidate)
    requirePass(result)
  }:undefined):initial
  if(!editing&&inspect)result=inspect(snapshot)
  const source=new Map(initial.elements.map((o,i)=>[o,scene.elements[i]]))
  const elements=snapshot.elements.map(item=>source.get(item)??item)
  const revised={...scene,elements}
  if(transform!==undefined)persistOffsets(revised,new Map(snapshot.elements.map(item=>[item.id,supportTurns(item)])))
  return {version:version+snapshot.version,scene:revised,components:snapshot.boxes,lamps:snapshot.lamps,...(group?{group}:{}),
    ...(result?{routes:result,pass:result.every(r=>r.pass)}:{})}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  try{
    let request=''
    process.stdin.setEncoding('utf8')
    for await(const text of process.stdin){
      request+=text
      if(request.length>8*1024*1024)throw Error('map: request too long')
    }
    const result=revise(JSON.parse(request))
    console.log(JSON.stringify(result))
  }catch(error){console.error(error.message);process.exitCode=1}
}
