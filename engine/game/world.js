// Fixed-tick simulation. Numeric configuration only. No DOM, GPU, assets or
// clocks read here. World coordinates are metres, local anchors are RVP units.
import {createPrecision,updatePrecision,precisionSight} from './precision.js'
import {createHinge,mechanics} from './hinge.js'
import {bindArc,refitArc} from './arc.js'
import {createUnits} from './units.js'
import {createMap} from './map.js'
import {createRouteChecks,requirePass} from './routes.js'
import {createClock} from './clock.js'
import {createBodyContacts} from './contacts.js'
import {createRecovery} from './recovery.js'
import {createMotor} from './movement.js'
import {createMetricIndex} from './spatial.js'
import {createCombat,createWeapon} from './combat.js'
import {createMuzzle,createAllyGuard} from './muzzle.js'
import {createBrain,createSightBounds} from './brain.js'
import {createStairGuide} from './stairs-nav.js'
import {createMotion,createRig,createPoseDriver,createMotionLayer} from './animation.js'
import {createRhythm} from './rhythm.js'

const {sin,cos,min,max}=Math
const vec=()=>[0,0,0]
const copy=(a,b)=>{for(let k=0;k<3;k++)a[k]=b[k];return a}
const xyz=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)
const positive=x=>Number.isFinite(x)&&x>0
const check=(ok,name)=>{if(!ok)throw RangeError('world: '+name)}
const empty=Object.freeze({})
const mix=(a,b,t)=>a+(b-a)*t
const clamp=x=>max(0,min(1,x))

// fitParts may expand a compact recipe for many instances. Reject oversized
// expansions before serializing the page or allocating per-sphere tick state.
// Existing single-sphere definitions are outside this additional budget.
export function checkSphereBudget(config){
  let count=0
  function include(spec){
    for(const p of spec?.parts??[]){
      if(p.spheres===undefined)continue
      check(Array.isArray(p.spheres)&&p.spheres.length>0&&p.spheres.length<=64,'expected 1..64 spheres per part')
      count+=p.spheres.length
      check(count<=16384,'compound sphere budget exceeded')
    }
  }
  include(config.player)
  for(const a of config.actors??[])include(a)
  return count
}

function volume(anchor,radius,scale){
  check(xyz(anchor)&&positive(radius)&&positive(radius*scale),'body part sphere')
  return {anchor:anchor.slice(),restRadius:radius*scale,radius:radius*scale,center:vec(),previousCenter:vec()}
}
function makePart(p,scale){
  check(p.sphereCount===undefined,'sphereCount needs fitParts')
  let {anchor,radius}=p
  check(p.geometry===undefined&&p.arc===undefined,'reserved part geometry')
  if(p.cylinder!==undefined||p.box!==undefined){
    check(p.spheres===undefined&&radius===undefined,'choose one part shape')
    const geometry=createPrecision(p,scale)
    const bound=p.box?Math.hypot(...p.box.halfSize):Math.hypot(p.cylinder.radius,p.cylinder.halfHeight)
    return {...p,...volume(anchor,bound,scale),geometry}
  }
  if(p.spheres===undefined)return {...p,...volume(anchor,radius,scale)}
  // Optional parent anchor/extent remain useful to query the group, but the
  // parent never fills the opening in the narrow phase.
  const spheres=p.spheres.map(q=>{
    check(q&&q.health===undefined&&q.multiplier===undefined&&q.id===undefined,'put damage and id on the part')
    return volume(q.anchor,q.radius,scale)
  })
  if(anchor===undefined){
    anchor=vec()
    for(let k=0;k<3;k++){
      let lo=Infinity,hi=-Infinity
      for(const q of p.spheres){
        lo=min(lo,q.anchor[k]-q.radius)
        hi=max(hi,q.anchor[k]+q.radius)
      }
      anchor[k]=(lo+hi)*.5
    }
  }
  check(xyz(anchor),'body part anchor')
  if(radius===undefined){
    radius=0
    for(const q of p.spheres){
      const v=q.anchor
      radius=max(radius,Math.hypot(v[0]-anchor[0],v[1]-anchor[1],v[2]-anchor[2])+q.radius)
    }
  }
  return {...p,...volume(anchor,radius,scale),spheres}
}

// The same pivot matrices drive the GPU and moving damage volumes. Numeric
// anchors are authored once on the rest cloud, independent of render LOD.
// Compute the stretch bound just once per joint range and tick.
function moveVolume(a,q,id,stretch,c,s,first){
  const v=q.center
  copy(q.previousCenter,v)
  if(a.rig){
    a.rig.point(id,q.anchor,v)
    const next=q.restRadius*stretch
    q.radius=first?next:max(next,q.previousRadius)
    q.previousRadius=next
  }else copy(v,q.anchor)
  const x=v[0]*a.scale,z=v[2]*a.scale
  v[0]=a.center[0]+c*x-s*z
  v[1]=a.center[1]+a.scale*v[1]
  v[2]=a.center[2]+s*x+c*z
  if(first)copy(q.previousCenter,v)
}
function updateParts(a,first=false){
  const c=cos(a.angle),s=sin(a.angle)
  for(const p of a.parts){
    if(p.health===0)continue
    const stretch=a.rig?.stretch(p.id)??1
    moveVolume(a,p,p.id,stretch,c,s,first)
    if(p.geometry)updatePrecision(p.geometry,a.rig,p.id,c,s,first)
    if(p.arc)refitArc(a,p,first)
    if(p.spheres)for(const q of p.spheres)moveVolume(a,q,p.id,stretch,c,s,first)
  }
}

// SI is opt-in. Time and burn are dimensionless with respect to the
// spatial conversion. Ground refers to a fixed world Y, not a local offset.
function fractureInUnits(spec,scale){
  if(spec.fractureMetres===undefined)return spec.fracture
  const f=spec.fractureMetres
  check(!spec.fracture&&f&&typeof f==='object'&&!Array.isArray(f),'ambiguous fracture')
  const units=createUnits({scale}).toLocal
  const result={}
  for(const key of Object.keys(f)){
    const value=f[key]
    if(['impulse','cell','gravity','radius'].includes(key)){
      check(!['radius','gravity'].includes(key)||positive(value),'fracture '+key)
      result[key]=units.length(value)
    }else if(key==='groundY')check(Number.isFinite(value),'groundY')
    else if(key==='duration'||key==='burn'){
      check(key==='duration'?positive(value):Number.isFinite(value)&&value>=0&&value<=1,key)
      result[key]=value
    }else throw Error('world: unknown fractureMetres.'+key)
  }
  return result
}

function actor(spec,id,dimension,player,interpolate,tracks){
  check(spec.bodyContact===undefined||typeof spec.bodyContact==='boolean','bodyContact')
  check(spec.partFractures===undefined||typeof spec.partFractures==='boolean','partFractures')
  const motor=createMotor({...spec.motor,position:spec.position,dimension})
  const center=copy(vec(),motor.position)
  center[1]+=motor.height*.5
  const scale=spec.scale??1/900,health=spec.health??100
  check(positive(scale)&&positive(health),'scale/health')
  check(spec.emission===undefined||Number.isFinite(spec.emission)&&spec.emission>=0&&spec.emission<=4,'emission')
  const yaw=spec.yaw??0,pitch=spec.pitch??0
  check(Number.isFinite(yaw)&&Number.isFinite(pitch),'look')
  const track=tracks&&spec.key!==undefined&&Object.hasOwn(tracks,spec.key)?tracks[spec.key]:null
  check(spec.continuous===undefined||typeof spec.continuous==='boolean','continuous')
  const hinge=createHinge(spec,scale)
  const continuous=spec.continuous??!!hinge
  const rig=spec.motion?createRig(spec.motion,{interpolate:continuous||interpolate&&!!(track||spec.poses?.length),
    constrain:hinge?.constrain}):null
  const poses=(spec.poses??[]).map(layer=>{
    check(!layer.driver||!layer.signal,'pose must select either driver or signal')
    check(Number.isFinite(layer.gain??1)&&Number.isFinite(layer.bias??0),'pose gain/bias')
    const drive=layer.driver===undefined?null:createPoseDriver({...layer,signal:layer.driver})
    return {...layer,drive,weight:0,at:null}
  })
  if(track)poses.unshift(createMotionLayer(spec.motion,track))
  check(!poses.length||rig,'poses require motion')
  rig?.sample(poses,true)
  const ids=new Set()
  check(spec.castContact===undefined||typeof spec.castContact==='boolean','castContact')
  const parts=(spec.parts??[]).map(p=>{
    check(Number.isSafeInteger(p.id)&&!ids.has(p.id)&&
      positive(p.multiplier??1)&&positive(p.health??1),'body part')
    ids.add(p.id)
    return makePart(p,scale)
  })
  check(!spec.fitParts,'fitParts must be resolved by the host')
  check(spec.recognizeParts===undefined,'recognizeParts must be resolved by the host')
  check(!parts.length||parts.some(p=>p.health===undefined)||parts.reduce((sum,p)=>sum+p.health,0)>=health,
    'destructible parts can leave an invulnerable body, add a core without part health')
  check(!(spec.ai?.sync&&spec.fireOn),'use either ai.sync or fireOn')
  const brain=()=>!player&&spec.ai?createBrain({projectileSpeed:spec.shot?.speed??0,...spec.ai,dimension}):null
  const a={spec,continuous,hinge,recovery:createRecovery(spec.recovery,motor),recoveries:0,recoveryPending:false,fracture:fractureInUnits(spec,scale),id,motor,center,previousCenter:center.slice(),velocity:motor.velocity,
    height:motor.height,radius:spec.radius??motor.radius,health,parts,yaw,pitch,
    angle:dimension===2?0:yaw,scale,rig,poses,weapon:createWeapon(spec.weapon),
    muzzle:createMuzzle(spec.shot,parts,scale,dimension,player),
    brain:brain(),resetBrain:brain,
    input:empty,fired:0,damage:0,contactAt:null,impact:null,death:null,
    visual:{broken:[],key:spec.key,scale,rig,position:vec(),emission:spec.emission,size:spec.size,tint:spec.tint,boundsRadius:spec.boundsRadius}}
  if(interpolate){
    a.visual.poseInterpolation=true
    a.previousAngle=a.angle
    if(spec.partFractures)a.effects=[]
  }
  check(positive(a.radius),'actor radius')
  if(spec.partFractures){
    check(parts.every(p=>p.id>=0&&p.id<=0xffffff),'partFractures needs RVP ids')
    a.visual.partImpacts=[]
  }
  if(poses.some(l=>l.driver==='stride')){
    const fade=spec.strideFade===undefined ? .1 : spec.strideFade
    check(Number.isFinite(fade)&&fade>=0,'strideFade')
    a.stride={distance:0,amount:0,ramp:0,fade}
  }
  if(poses.some(l=>l.drive))syncPose(a,{signals:{}},0)
  if(interpolate||continuous)rig?.snap()
  if(continuous){
    a.previousAngle=a.angle
    for(const p of parts)if(p.geometry)bindArc(a,p,track)
  }
  updateParts(a,true)
  return a
}

// One odometer per actor, shared by every joint. Count only the horizontal
// segment left after both wall and actor constraints. A support height change
// must not advance the gait. Ignore take-off and landing ticks with mixed support.
function advanceStride(s,m,dt){
  const distance=m.grounded&&!m.jumped&&!m.landed&&!m.dashing&&!m.sliding?
    Math.hypot(m.position[0]-m.startX,m.position[2]-m.startZ):0
  const moving=distance>1e-9
  if(moving)s.distance+=distance
  let t=s.fade?clamp(s.ramp+(moving?dt:-dt)/s.fade):Number(moving)
  if(t<1e-12)t=0
  if(t>1-1e-12)t=1
  s.ramp=t
  s.amount=t*t*(3-2*t)
}

function drivePose(a,layer,time){
  switch(layer.driver){
    case 'stride':return layer.drive(a.stride.distance,a.stride.amount)
    case 'cycle':return layer.drive(time)
    case 'contact':return layer.drive(time,a.contactAt)
    case 'impact':return layer.drive(time,a.impact?.start)
    case 'jump':if(a.motor.jumped)layer.at=time;break
    case 'land':if(a.motor.landed)layer.at=time;break
    case 'dash':if(a.motor.dashStarted)layer.at=time;break
    case 'shot':if(a.fired)layer.at=time;break
  }
  return layer.drive(time,layer.at)
}

function poseWeights(a,score,time){
  for(const layer of a.poses){
    if(layer.readMotion){layer.readMotion(time);continue}
    const value=layer.drive?drivePose(a,layer,time):layer.signal==='charge'?a.input.telegraph:
      layer.signal==='fire'?a.fired:layer.signal==='speed'?Math.hypot(...a.velocity):
      score.signals[layer.signal]
    layer.weight=clamp((value??0)*(layer.gain??1)+(layer.bias??0))
  }
}
function syncPose(a,score,time){
  if(!a.poses.length)return
  const layer=a.poses[0]
  if(a.poses.length===1&&layer.readMotion){
    // A speculative muzzle pose can already have read this sample.
    // Compare with the last *committed* tick. Snap once after the final
    // transition, then keep the immutable rows, including for drawing.
    const index=layer.readMotion(time)
    if(index===layer.committed){
      if(!layer.held){a.rig.snap();layer.held=true}
      return
    }
    a.rig.sample(a.poses)
    layer.committed=index
    layer.held=false
    return
  }
  poseWeights(a,score,time)
  a.rig.sample(a.poses)
}

function putEffect(list,effect,index){
  if(effect.id===undefined){list.length=0;return}
  if(index>=0)list.splice(index,1)
  if(list.length===8)list.shift()
  list.push(effect)
}

// Keep only the current tick's overwritten references. A delayed hit may
// replace an ongoing fracture after the requested presentation instant.
// Combat delivers hits in time order, including reswept projectiles.
function priorEffect(a,until){
  const {head,parts,changes}=a.replacements
  const out=a.visual.partImpacts
  if(out){
    out.length=0
    for(const part of parts)out.push(part)
  }
  let current=head
  for(const effect of changes){
    if(effect.start>=until)break
    current=effect
    if(out)putEffect(out,effect,out.findIndex(p=>p.id===effect.id))
  }
  return current
}

function strike(a,e,time){
  a.damage+=e.damage
  const c=cos(a.angle),s=sin(a.angle),p=e.point
  const x=p[0]-a.center[0],z=p[2]-a.center[2]
  const part=a.parts.find(part=>part.id===e.part)
  // Fracture tests the original RVP home coordinates before joint motion.
  const center=e.local?.slice()??part?.spheres?.[e.sphere]?.anchor??part?.anchor??[(c*x+s*z)/a.scale,(p[1]-a.center[1])/a.scale,(c*z-s*x)/a.scale]
  a.impact={...a.fracture,center,age:0,start:time,radius:e.health>0?(a.fracture?.radius??150):3000}
  const ground=a.spec.fractureMetres?.groundY
  if(ground!==undefined)a.impact.floor=(ground-a.center[1])/a.scale
  // At most eight independent fracture clocks per model. Refresh the
  // struck part only. A fatal hit switches back to the full-body effect.
  // Interpolated frames may be read out of order. Never expire a physical
  // record while sampling a frame or feed its visual age back into a pose.
  const interpolate=a.visual.poseInterpolation
  const effect=interpolate?{...a.impact,start:time+e.time}:a.impact
  const list=a.effects??a.visual.partImpacts
  if(list&&e.health&&part)a.impact.id=effect.id=e.part
  const index=list?.findIndex(v=>v.id===effect.id)??-1
  if(interpolate){
    if(a.effect&&e.time>0&&(a.replacements?.head||effect.id===undefined||
      a.effect.id===undefined||index>=0||list?.length===8)){
      const r=a.replacements??={head:null,parts:[],changes:[]}
      if(!r.head){
        r.head=a.effect
        if(list)for(const p of list)r.parts.push(p)
      }
      r.changes.push(effect)
    }
    a.effect=effect
  }
  if(list)putEffect(list,effect,index)
  if(!e.health)a.death=time
}

export function createWorld(config={},{ensureMetric,mapStart,deferRigs=false}={}){
  checkSphereBudget(config)
  const dimension=config.dimension??3
  check(dimension===2||dimension===3,'dimension')
  const {poseInterpolation=false}=config
  check(typeof poseInterpolation==='boolean','poseInterpolation')
  const clock=createClock(config.clock),combat=createCombat(config.combat,poseInterpolation&&!!config.projectile)
  const rhythm=createRhythm(config.music),score={}
  const boxes=(config.boxes??[]).map((b,id)=>{
    check(xyz(b.min)&&xyz(b.max)&&b.max.every((v,k)=>v>b.min[k]),'solid bounds')
    return {...b,id:b.id??id}
  })
  check(boxes.every(b=>Number.isSafeInteger(b.id))&&new Set(boxes.map(b=>b.id)).size===boxes.length,'solid ids')
  const player=actor(config.player??{},0,dimension,true,poseInterpolation,config.motionTracks)
  const actors=[player,...(config.actors??[]).map((a,i)=>actor(a,i+1,dimension,false,poseInterpolation,config.motionTracks))]
  const motion=createMotion(config.comfort)
  const {stepSmooth=0}=config.comfort??{}
  check(Number.isFinite(stepSmooth)&&stepSmooth>=0&&stepSmooth<=.25,'comfort.stepSmooth (seconds, 0..0.25)')
  const stepTime=dimension===3&&stepSmooth?clock.dt/stepSmooth:0
  // Limit initial speed to one riser in 40% of the requested interval,
  // then ease the remaining distance down to about 1% at the end.
  const relaxation=-Math.expm1(-7*stepTime)
  let stairOffset=0,previousOffset=0,stepLimit=0
  const camera={position:vec(),near:.03,far:1000,...config.camera}
  camera.position=vec()
  if(dimension===2){
    camera.orthoHeight??=12
    check(actors.every(a=>a.center[2]===player.center[2])&&
      boxes.every(b=>b.min[2]<player.center[2]&&b.max[2]>player.center[2]),'XY plane')
  }
  const legacy=boxes.slice()
  const recovering=actors.filter(a=>a.recovery)
  const safeByMap=new WeakMap()
  const checks=createRouteChecks(actors.map(a=>a.motor),clock.dt,config.requiredRoutes)
  const fixedLights=config.lighting?.points??[]
  check(Array.isArray(fixedLights)&&fixedLights.length<=2,'lighting.points')
  function validateScene(snapshot,{preview}){
    const ids=new Set(legacy.map(b=>b.id))
    const visible=(config.instances?.length??0)+actors.filter(a=>a.visual.key&&(a!==player||dimension===2)).length
    check(!snapshot.instances.length||visible+snapshot.instances.length<=1024,'instance limit')
    for(const b of snapshot.boxes){
      check(!ids.has(b.id),'legacy box id conflicts with metric component')
      if(dimension===2)check(b.min[2]<player.center[2]&&b.max[2]>player.center[2],'XY plane')
      for(const a of actors){
        if(!a.health)continue
        const p=a.motor.position,r=a.motor.radius
        check(!(p[1]+a.height>b.min[1]+1e-8&&p[1]<b.max[1]-1e-8&&
          p[0]+r>b.min[0]+1e-8&&p[0]-r<b.max[0]-1e-8&&
          (dimension===2||p[2]+r>b.min[2]+1e-8&&p[2]-r<b.max[2]-1e-8)),
          'element '+b.elementId+' intersects actor '+a.id)
      }
    }
    if(snapshot.version===(mapStart?.version??0)&&checks.required)
      requirePass(checks.evaluate(snapshot,legacy.concat(snapshot.boxes),undefined,true))
    // Recovery belongs to a specific immutable revision. A veto by an
    // extra route guard cannot replace the last valid recovery positions.
    if(recovering.length){
      const next=new Map()
      for(const a of recovering)next.set(a,a.recovery.resolve(snapshot,legacy))
      if(!preview)safeByMap.set(snapshot,next)
    }
  }
  const map=createMap(config.elements,{dimension,start:mapStart,deferRigs,fixedBoxes:legacy,
    historyDepth:config.historyDepth,reservedLights:fixedLights.length,validate:validateScene})
  boxes.push(...map.current.boxes)
  // Metric colliders are deeply frozen. Pack their horizontal bounds once
  // per published revision, leaving legacy data live. Public world.boxes
  // can be changed directly, so check the entire suffix before each tick.
  // Never attach an index to a preview or keep discarded revisions alive.
  let indexed,packed,tree,built=false
  function motorBounds(){
    const solids=map.current.boxes
    if(solids.length<32||boxes.length!==legacy.length+solids.length)return
    for(let i=0;i<solids.length;i++)if(boxes[legacy.length+i]!==solids[i])return
    if(indexed!==solids){
      const size=4*solids.length
      if(!packed||packed.length!==size)packed=new Float64Array(size)
      for(let i=0,j=0;i<solids.length;i++){
        const {min,max}=solids[i]
        packed[j++]=min[0];packed[j++]=max[0]
        packed[j++]=min[2];packed[j++]=max[2]
      }
      built=false
      indexed=solids
    }
    return packed
  }
  // Build lazily, once per revision. Worlds with movement only still use
  // just the four horizontal coordinates per metric box.
  function spatial(bounds){
    if(!bounds)return
    if(!built){
      tree??=createMetricIndex(boxes,legacy.length)
      tree.rebuild()
      built=true
    }
    return tree
  }
  check(config.bodyContacts===undefined||typeof config.bodyContacts==='boolean','bodyContacts')
  for(const a of actors)a.bodyContact=!!config.bodyContacts&&a.spec.bodyContact!==false
  const guide=actors.some(a=>a.brain)?createStairGuide(actors,clock.dt,dimension):null
  const sightBounds=player.parts.length&&actors.some(a=>a.spec.ai?.aimParts)?createSightBounds():null
  const observe=sightBounds&&precisionSight(player)
  const contacts=config.bodyContacts?createBodyContacts(actors,dimension,boxes):null
  let cueVersion=-1
  function checkRoutes(routes,expectedVersion=map.current.version){
    check(expectedVersion===map.current.version,'stale revision')
    check(routes!==undefined||checks.required,'expected routes')
    return checks.evaluate(map.current,boxes,routes)
  }
  function* checkRouteBatches(routes,expectedVersion=map.current.version,changes){
    check(expectedVersion===map.current.version,'stale revision')
    const proposed=changes===undefined?null:stagePreview(changes,expectedVersion)
    check(proposed||routes!==undefined||checks.required,'expected routes')
    const work=checks.batches(map.current,boxes,routes,proposed?.snapshot,
      proposed&&legacy.concat(proposed.snapshot.boxes))
    let resumed=false
    for(;;){
      check(expectedVersion===map.current.version,'stale revision')
      const part=work.next()
      if(part.done){
        if(!proposed)return part.value
        // A body can enter a proposed solid while the motor audit yields.
        // Recheck the live occupants before returning an affirmative preview.
        if(resumed)validateScene(proposed.snapshot,{preview:true})
        return previewResult(proposed,part.value.before,part.value.routes)
      }
      resumed=true
      yield
    }
  }
  function stagePreview(changes,expectedVersion){
    let group
    const snapshot=map.preview(changes,expectedVersion,changes?.transform?
      (_,context)=>{group=context.group}:undefined)
    if(snapshot.instances.length&&!map.current.instances.length)ensureMetric?.(true)
    return {snapshot,group}
  }
  function previewResult({snapshot,group},before,after){
    return {snapshot,before,routes:after,...(group?{group}:{}),pass:after.every(r=>r.pass)&&(!group?.required||group.clear)}
  }
  function previewElements(changes,expectedVersion,routes){
    const proposal=stagePreview(changes,expectedVersion)
    const before=checks.evaluate(map.current,boxes,routes,true)
    const after=checks.evaluate(proposal.snapshot,legacy.concat(proposal.snapshot.boxes),routes,true)
    return previewResult(proposal,before,after)
  }
  // The host can edit a floor while the clock is paused. Only refresh
  // motors whose supporting face changed. Preserve dash, input, and gait
  // state on unrelated edits. Overlap is tested at the current foot height.
  function supportAt(solids,m){
    const p=m.position,r=m.radius
    for(let i=solids.length-1;i>=0;i--){
      const b=solids[i]
      if(Math.abs(b.max[1]-p[1])<=2e-8&&p[0]+r>b.min[0]+1e-8&&p[0]-r<b.max[0]-1e-8&&
         (dimension===2||p[2]+r>b.min[2]+1e-8&&p[2]-r<b.max[2]-1e-8))return b
    }
  }
  function publishElements(changes,expectedVersion,routes,op,steps){
    let results,group
    function examine(snapshot,context){
      group=context.group
      if(checks.required||routes!==undefined){
        results=checks.evaluate(snapshot,legacy.concat(snapshot.boxes),routes,true)
        requirePass(results)
      }
      if(snapshot.instances.length&&!map.current.instances.length)ensureMetric?.(false)
    }
    const previous=map.current
    const checkCandidate=checks.required||routes!==undefined||ensureMetric||changes?.transform?examine:undefined
    const snapshot=op==='edit'?map.edit(changes,expectedVersion,checkCandidate):
      map.restore(op,expectedVersion,checkCandidate,steps)
    combat.invalidate()
    indexed=undefined
    boxes.length=legacy.length
    boxes.push(...snapshot.boxes)
    for(const a of actors){
      const m=a.motor
      if(a.health<=0||a.recoveryPending||supportAt(previous.boxes,m)===supportAt(snapshot.boxes,m))continue
      if(a===player)stairOffset=previousOffset=0
      m.reconcile(boxes)
      if(a.center[1]!==m.position[1]+m.height*.5){
        a.center[1]=m.position[1]+m.height*.5
        a.previousCenter[1]=a.center[1]
        updateParts(a,true)
      }
    }
    return {snapshot,routes:results,...(group?{group}:{})}
  }
  function commitElements(changes,expectedVersion,routes){
    return publishElements(changes,expectedVersion,routes,'edit')
  }
  function restoreElements(op,expectedVersion,routes,steps){
    check(op==='undo'||op==='redo','invalid restore operation')
    return publishElements(undefined,expectedVersion,routes,op,steps)
  }
  function editElements(changes,expectedVersion,routes){
    return commitElements(changes,expectedVersion,routes).snapshot
  }
  let view=motion.reset(),previousHeight=player.height
  const events=[],instances=[],shots=[],axis=vec(),origin=vec()
  function trace(rays,expectedVersion=map.current.version){
    check(expectedVersion===map.current.version,'stale revision')
    return combat.trace(rays,actors,boxes,spatial(motorBounds()),undefined,true)
  }
  function sweep(rays,expectedVersion=map.current.version){
    check(expectedVersion===map.current.version,'stale revision')
    return combat.trace(rays,actors,boxes,spatial(motorBounds()),clock.dt,true)
  }
  // A candidate preview must never move a lamp. Resolve from the published
  // revision only. Keep the existing lighting object for static scenes.
  let litMap,lighting
  function currentLighting(){
    const snapshot=map.current
    if(litMap!==snapshot){
      litMap=snapshot
      lighting=snapshot.lamps.length
        ?Object.freeze({...config.lighting,points:Object.freeze(fixedLights.concat(snapshot.lamps))})
        :config.lighting
    }
    return lighting
  }
  let allyGuard
  const world={get navigation(){return guide?.stats},get lighting(){return currentLighting()},inspectElements:map.inspect,trace,sweep,invalidateContacts:combat.invalidate,checkRoutes,checkRouteBatches,previewElements,commitElements,restoreElements,
    get history(){return map.history},get historyCounts(){return map.historyCounts},
    mechanics:requests=>mechanics(actors,requests),contacts:contacts?.stats,editElements,get map(){return map.current},clock,combat,rhythm,score,actors,boxes,player,events,advance,frame,camera,instances}
  function step(dt,tick,input){
    combat.invalidate()
    const time=tick*dt
    rhythm.sample(time,score)
    previousHeight=player.height
    const feet=player.motor.position[1],supported=player.motor.grounded
    previousOffset=stairOffset
    contacts?.begin()
    if(contacts){
      for(const a of actors)a.passage=a.brain&&cueVersion===map.current.version?a.input.passage:null
      cueVersion=map.current.version
    }
    const stairs=guide?.begin(map.current,boxes)
    const bounds=motorBounds()
    const scene=guide?spatial(bounds):undefined
    const target=observe?observe():player
    const corners=sightBounds?.(target.parts)
    let guard
    // Decide from a common snapshot, independent of the order of movement.
    for(const a of actors){
      a.fired=a.damage=0
      a.input=a.health<=0||a.recoveryPending?empty:a===player?input:a.brain?.step(dt,a,target,boxes,actors,rhythm,stairs,scene,corners)??empty
      if(actors.length>2&&a.muzzle&&a.brain&&a.input.fire&&a.weapon.cooldown<dt&&a.weapon.reloading<dt)
        guard=allyGuard??=createAllyGuard(actors)
    }
    for(const a of actors){
      copy(a.previousCenter,a.center)
      if(poseInterpolation||a.continuous)a.previousAngle=a.angle
      if(poseInterpolation){
        const r=a.replacements
        if(r?.head){r.head=null;r.parts.length=r.changes.length=0}
        // At alpha=0 the effect age is already time-start. Retire only
        // once no presentation of this tick can still show the last hit.
        if(a.effect&&time-a.effect.start>=(a.fracture?.duration??.55)){
          a.effect=null
          if(a.effects)a.effects.length=a.visual.partImpacts.length=0
        }
      }
      if(!a.health)continue
      const u=a.input,m=a.motor
      a.yaw=u.yaw??a.yaw;a.pitch=u.pitch??a.pitch
      check(Number.isFinite(a.yaw)&&Number.isFinite(a.pitch),'input look')
      a.angle=dimension===2?0:a.yaw
      if(!a.recoveryPending)m.step(dt,u.yaw===undefined?{...u,yaw:a.yaw}:u,boxes,bounds)
    }
    contacts?.solve(tick,dt,events,bounds)
    // Fire and sample joints only after every motor has its final pose.
    for(const a of actors){
      if(!a.health)continue
      const u=a.input,m=a.motor
      const fell=a.recovery&&m.position[1]<a.recovery.below
      if(fell){
        if(a===player)stairOffset=previousOffset=0
        const point=a.recovery.select(safeByMap.get(map.current).get(a),actors,!!contacts&&a.spec.bodyContact!==false)
        if(!point){
          a.recoveryPending=true
          m.velocity.fill(0)
          a.height=m.height
          copy(a.center,m.position);a.center[1]+=m.height*.5
          updateParts(a)
          continue
        }
        a.recoveryPending=false
        m.reset(point.position)
        m.grounded=true
        m.groundId=point.groundId
        a.recoveries++
        a.input=empty
        a.impact=a.contactAt=null
        if(a.stride)a.stride.distance=a.stride.amount=a.stride.ramp=0
        for(const layer of a.poses)layer.at=null
        if(poseInterpolation){
          a.effect=null
          if(a.effects)a.effects.length=0
        }
        if(a.visual.partImpacts)a.visual.partImpacts.length=0
        a.brain=a.resetBrain()
        if(a===player){view=motion.reset();previousHeight=m.height}
        events.push({type:'recover',actor:a.id,tick,point:point.index,position:m.position.slice()})
      }
      a.height=m.height
      copy(a.center,m.position);a.center[1]+=m.height*.5
      if(a.stride&&!fell)advanceStride(a.stride,m,dt)
      // Compensate only changes between supports. Relax at fixed ticks,
      // including after take-off. Keep the eye inside the actor and share
      // the same offset between optical sampling and the muzzle ray.
      if(a===player&&stepTime&&!fell){
        const rise=m.position[1]-feet
        if(m.grounded&&!m.jumped&&!m.landed&&(m.stepped||supported&&rise<0)&&Math.abs(rise)>1e-8){
          stairOffset-=rise
          stepLimit=2.5*stepTime*max(Math.abs(rise),Math.abs(stairOffset)*.5)
        }
        stairOffset-=max(-stepLimit,min(stepLimit,stairOffset*relaxation))
        stairOffset=max(-.35*m.height,min(.11*m.height,stairOffset))
        if(Math.abs(stairOffset)<1e-8)stairOffset=0
      }
      if(guard){
        a.recoveredOnStep=!!fell
        if(a!==player){
          a.launchRig=beforeShot(a,score,time)
          guard.stage(a,a.launchRig)
        }
      }else fireAndPose(a,u,fell)
    }
    // A protruding joint must be checked at the same physical time whether
    // the ally precedes or follows the shooter in the configuration.
    if(guard)for(const a of actors)if(a.health>0&&!a.recoveryPending)
      fireAndPose(a,a.input,a.recoveredOnStep)
    function fireAndPose(a,u,fell){
      const gate=a.spec.fireOn
      const trigger=!fell&&u.fire&&(!gate||(gate==='beat'?score.beats:score.hits[gate])>0)
      let staged=guard&&a!==player?a.launchRig:null
      a.fired=a.weapon.step(dt,{trigger,reload:u.reload},delay=>{
        const eye=a===player&&dimension===3
        const yaw=a.yaw+(eye?view.yaw:0),pitch=a.pitch+(eye?view.pitch:0)
        axis[0]=sin(yaw)*cos(pitch);axis[1]=sin(pitch);axis[2]=dimension===2?0:-cos(yaw)*cos(pitch)
        if(dimension===2&&Math.abs(axis[0])+Math.abs(axis[1])<1e-8)axis[0]=1
        copy(origin,a.center)
        if(eye)eyePosition(origin,a.center,a.height)
        const nozzle=a.muzzle
        if(nozzle){
          staged??=beforeShot(a,score,time)
          if(!nozzle.prepare(a,origin,axis,actors,boxes,spatial(bounds),tick,delay,dt,map.current.version,staged,guard))return 0
          const shot=combat.fire({...a.spec.shot,owner:a.id,origin:nozzle.origin,direction:nozzle.direction,delay})
          nozzle.record(shot)
          if(shot)events.push({type:'fire',owner:a.id,shot,tick,delay,part:nozzle.part,
            origin:nozzle.origin.slice(),direction:nozzle.direction.slice()})
          return shot
        }
        const shot=combat.fire({...a.spec.shot,owner:a.id,origin,direction:axis,delay})
        if(shot)events.push({type:'fire',owner:a.id,shot,tick,delay})
        return shot
      })
      syncPose(a,score,time)
      if(fell){
        copy(a.previousCenter,a.center)
        if(poseInterpolation){
          a.previousAngle=a.angle
          a.rig?.snap()
        }
      }
      updateParts(a,!!fell)
    }
    let lastHit
    for(const e of combat.step(dt,actors,boxes,combat.count?spatial(bounds):undefined)){
      if(e.type==='hit'){
        strike(actors[e.target],e,time)
        lastHit=e
      }
      if(e.type==='break')actors[e.target].visual.broken.push({id:e.part,at:time})
      e.tick=tick;events.push(e)
    }
    if(lastHit)world.lastHit={...lastHit,point:lastHit.point.slice(),normal:lastHit.normal.slice(),...(lastHit.local?{local:lastHit.local.slice(),localNormal:lastHit.localNormal.slice()}:{})}
    const p=player,m=p.motor
    view=motion.step(dt,{velocity:p.velocity,yaw:p.yaw,pitch:p.pitch,grounded:m.grounded,
      dashing:m.dashing,sliding:m.sliding,landed:m.landed,fire:p.fired,damage:p.damage})
  }
  function beforeShot(a,score,time){
    if(!a.poses.length)return a.rig
    poseWeights(a,score,time)
    return a.rig.previewPose(a.poses)
  }
  function eyePosition(out,center,height,offset=stairOffset){
    const c=cos(player.yaw),s=sin(player.yaw),v=view.offset
    out[0]=center[0]+c*v[0]-s*v[2]
    out[1]=center[1]+height*.38+v[1]
    if(offset)out[1]+=max(-.86*height-v[1],min(.11*height-v[1],offset))
    out[2]=center[2]+s*v[0]+c*v[2]
  }
  function advance(seconds,read=()=>empty){
    events.length=0
    clock.advance(seconds,(dt,tick)=>step(dt,tick,read(dt,tick)??empty))
    return world
  }
  function angleAt(a,b,t){
    if(t===1||a===b)return b
    if(t===0)return a
    const delta=b-a
    if(Math.abs(delta)<=Math.PI)return a+delta*t
    const from=Math.atan2(sin(a),cos(a)),to=Math.atan2(sin(b),cos(b))
    return from+Math.atan2(sin(to-from),cos(to-from))*t
  }
  let shotCount=0
  function displayFlight(id,x,y,z){
    const v=shots[shotCount++]??={...config.projectile,position:vec()}
    v.position[0]=x;v.position[1]=y;v.position[2]=z
    instances.push(v)
  }
  // Outputs are borrowed until next frame. Rendering never advances simulation.
  function frame(alpha=clock.alpha){
    check(Number.isFinite(alpha)&&alpha>=0&&alpha<=1,'interpolation')
    instances.length=0
    for(const item of config.instances??[])instances.push(item)
    for(const item of map.current.instances)instances.push(item)
    const now=clock.tick*clock.dt
    const shown=poseInterpolation&&clock.tick?(clock.tick-1+alpha)*clock.dt:now
    for(const a of actors){
      const v=a.visual
      for(let k=0;k<3;k++)v.position[k]=mix(a.previousCenter[k],a.center[k],alpha)
      v.yaw=poseInterpolation?angleAt(a.previousAngle,a.angle,alpha):a.angle
      if(poseInterpolation&&a.rig){
        // A dead or waiting actor has no new pose in this tick. Replaying
        // its final pair of frames would animate it in a loop.
        v.rig=a.recoveryPending||(!a.health&&a.death!==now)?a.rig:a.rig.frame(alpha)
      }
      v.time=shown
      v.impact=null
      const prior=poseInterpolation&&a.replacements?.head&&shown+clock.dt<=a.effect.start
      const impact=prior?priorEffect(a,shown+clock.dt):poseInterpolation?a.effect:a.impact
      if(impact){
        const duration=a.fracture?.duration??.55
        if(v.partImpacts&&impact.id!==undefined){
          let count=0
          const parts=prior?v.partImpacts:(a.effects??v.partImpacts)
          for(const effect of parts){
            effect.age=max(0,shown-effect.start+clock.dt)
            if(effect.age<duration)v.partImpacts[count++]=effect
          }
          v.partImpacts.length=count
        }else{
          if(v.partImpacts)v.partImpacts.length=0
          impact.age=max(0,shown-impact.start+clock.dt)
          if(impact.age<duration)v.impact=impact
        }
      }
      if(v.key&&(a!==player||dimension===2)&&(a.health>0||v.impact||prior))instances.push(v)
    }
    if(config.projectile){
      shotCount=0
      combat.forEachFlight(alpha,displayFlight)
    }
    const center=player.visual.position
    if(dimension===2){
      copy(camera.position,center);camera.position[2]+=config.camera?.distance??10
      camera.yaw=camera.pitch=camera.roll=0
    }else{
      eyePosition(camera.position,center,mix(previousHeight,player.height,alpha),mix(previousOffset,stairOffset,alpha))
      camera.yaw=player.yaw+view.yaw;camera.pitch=player.pitch+view.pitch;camera.roll=view.roll
      camera.fov=(config.camera?.fov??1.25)+view.fov
    }
    return world
  }
  return world
}
