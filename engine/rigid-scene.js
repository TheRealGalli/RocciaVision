// One solver clock for the whole film. Geometry, timing maps and cameras
// stay independent. The client never has to transcribe per-frame transforms.
import {isDeepStrictEqual} from 'node:util'
import {addCCD,warnCCD} from './core/rigid-ccd.js'
import {createGranular} from './core/granular.js'
import {checkGroupInfo,rigidGroupInfo} from './rigid-group-info.js'
import {rigidWorkInfo} from './rigid-work-info.js'
import {createBreakWorld} from './core/rigid-break.js'
import {rotationSampling,rotationWarning} from './core/rigid-sampling.js'
import {rigidSource} from './rigid-source.js'
import {rigidCapture} from './rigid-capture.js'
import {contactObserver,contactTarget,rigidContact} from './rigid-contact.js'

const check=(ok,msg)=>{if(!ok)throw Error('rigid: '+msg)}
const record=v=>v&&typeof v==='object'&&!Array.isArray(v)
const validPart=v=>Number.isSafeInteger(v)&&v>=0&&v<=0xffffff
const round=x=>+x.toFixed(7)

// Select the first audible events in the simulated interval. The timing
// map is in song seconds, hits consumed by the solver are local seconds.
function goals(beat,timing,start,at,seconds,release){
 check(record(beat),'expected beat options')
 if(beat.track===undefined)return beat
 const {track,supports,...options}=beat
 check(typeof track==='string'&&Object.hasOwn(timing?.hits??{},track)&&Array.isArray(timing.hits[track]),'missing timing.hits.'+track)
 check(options.hits===undefined&&Array.isArray(supports)&&supports.length>0&&supports.length<=16,'track requires 1..16 supports instead of hits')
 check(Number.isFinite(start),'invalid music.start')
 const times=[]
 for(const hit of timing.hits[track]){
   if(Array.isArray(hit)&&(hit[1]??1)<=0)continue
   const value=Array.isArray(hit)?hit[0]:hit
   check(Number.isFinite(value),'invalid event in '+track)
   const t=value-start-at
   if(t>(beat.from??release??0)+1e-9&&t<=seconds+1e-9)times.push(Math.min(seconds,t))
 }
 times.sort((a,b)=>a-b)
 const unique=[...new Set(times)]
 check(unique.length>=supports.length,'not enough audible '+track+' events in the selected interval')
 return {...options,hits:supports.map((on,i)=>({on,time:unique[i]}))}
}

// Changing a camera should not start a search over thousands of trajectories.
// Keep one small search result and one CPU simulation per process. No files,
// raw timing maps, audio or particle buffers enter these caches.
let previous,simulation
// Process-local counters for callers profiling reuse. Keep the tool report
// deterministic and do not expose scene inputs or contact coordinates.
let runs=0,hits=0
export function rigidCacheInfo(){return {runs,hits}}
async function solve(recipe,options,seconds){
 const key=[recipe,options,seconds]
 if(previous&&isDeepStrictEqual(previous.key,key))return structuredClone(previous.result)
 const {searchWorker}=await import('./rigid-worker.js')
 const result=await searchWorker(recipe,options,seconds)
 if(JSON.stringify(key).length<=65536)previous=structuredClone({key,result})
 return result
}

// A detached island translates about its own mass centre. Its displacement
// from the common reference is expressed once in the initial model frame.
// Emit a change only for the island that actually split at that tick.
function islandPivots(world,units){
 const masses=new Map(world.bodies.map(b=>[b.id,b.mass]))
 const cells=new Map(world.fragments.map(f=>[f.firstPart,{
   mass:masses.get(f.id),arm:f.position.map((v,k)=>(v-world.material.position[k])*units)
 }]))
 return (part,track)=>{
   if(!cells.has(part))return
   const {poses,times,fps}=track
   const time=i=>times?times[i]:i/fps
   const pivots=[]
   let i=0
   for(const cut of world.breaks){
     if(cut.sourceParts&&!cut.sourceParts.includes(part))continue
     const t=cut.tick/world.hz
     while(i<poses.length&&time(i)<(times?t:t-1e-9))i++
     if(i>=poses.length-1)break
     const ids=cut.groups?.find(group=>group.includes(part))??[part]
     const mass=ids.reduce((m,id)=>m+cells.get(id).mass,0)
     const arm=[0,1,2].map(k=>ids.reduce((sum,id)=>{
       const cell=cells.get(id)
       return sum+cell.arm[k]*(cell.mass/mass)
     },0))
     const offset=arm.map(round)
     check(offset.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e8),'unstable pivot, check scale')
     if(offset.some((x,k)=>x!==(pivots.at(-1)?.[k+1]??0)))pivots.push([time(i),...offset])
   }
   if(!pivots.length)return
   // Translation alone needs no correction, even for different mass centres.
   const last=poses.at(-1)
   for(let j=poses.length-2;j>=0&&time(j)>=pivots[0][0];j--){
     if(poses[j].some((x,k)=>k>=3&&x!==last[k])){
       track.pivots=pivots
       return
     }
   }
 }
}

export async function rigidScene(spec,context={}){
 if(spec?.compare!==undefined){
   const {compareRigid}=await import('./rigid-compare.js')
   return compareRigid(spec,context,simulate)
 }
 return simulate(spec,context)
}

async function simulate(spec,{duration,timing,start=0},trial){
 const light=trial?.light
 check(record(spec),'expected a simulation')
 const {contactWet,reduce,exchange,eventLimit=8,motionInfo=false,groupInfo=false,workInfo=false,...physical}=spec
 check(typeof motionInfo==='boolean','motionInfo must be boolean')
 const portable=motionInfo?await import('./core/rigid-player.js'):null
 spec=physical
 const design=spec.design
 if(design!==undefined){
   const {rigidDesign}=await import('./rigid-design.js')
   spec=rigidDesign(spec)
 }
 if(trial)spec=trial.launch(spec)
 const {at=0,seconds=duration-at,units=1,origin=[0,0,0],fps,beat,fracture,bodies,...config}=spec
 check(Number.isInteger(eventLimit)&&eventLimit>=0&&eventLimit<=256,'eventLimit must be an integer in 0..256')
 check(Number.isFinite(at)&&at>=0&&at<900,'invalid start in video seconds')
 check(Number.isFinite(seconds)&&seconds>0&&seconds+at<=900+1e-9,'set seconds or video.duration within 900 seconds')
 if(duration!==undefined)check(Number.isFinite(duration)&&seconds+at<=duration+1e-9,'simulation ends after video.duration')
 check(Array.isArray(bodies)&&bodies.length>0&&bodies.length<=32,'expected 1..32 bodies')
 check(Number.isFinite(units)&&units>0&&Array.isArray(origin)&&origin.length===3&&origin.every(Number.isFinite),'choose positive units and XYZ origin')
 check(fracture===undefined||record(fracture),'expected fracture options')
 checkGroupInfo(groupInfo,fracture)
 check(typeof workInfo==='boolean','workInfo must be boolean')
 check(!workInfo||fracture,'workInfo requires fracture')
 // Bond detail is a view of the same motion and damage history.
 // Normalize only after checking the type, also on cache hits.
 const faceDetail=fracture?.bonds?.detail
 check(faceDetail===undefined||typeof faceDetail==='boolean'||
    faceDetail==='planes'&&fracture.planeEnergyPerArea!==undefined,
   'bonds.detail must be boolean or "planes" with planeEnergyPerArea')
 const description=new Map()
 const recipe={...config,bodies:bodies.map((b,i)=>{
   check(record(b),'invalid body '+i)
   const {part,color,...body}=b
   check(part===undefined||part===null||validPart(part),'invalid body part')
   description.set(body.id??i,{...body,part,color})
   return body
 })}
 const spinMeter={peak:0,hidden:new Set()}
 for(const [id,b] of description)if(b.part===null)spinMeter.hidden.add(id)
 let world=createGranular(recipe,{spinMeter})
 const hz=world.hz,rate=fps??hz/Math.ceil(hz/60),stride=hz/rate
 check(Number.isFinite(rate)&&rate>=1&&rate<=480&&Math.abs(stride-Math.round(stride))<1e-8,'fps must divide hz and be in 1..480')
 const every=Math.round(stride),steps=Math.floor(seconds*hz+1e-8),samples=Math.ceil(steps/every)
 check(samples>=1&&steps<=100000,'choose 1..100000 physics steps')
 if(trial)check(steps*trial.budget.count<=100000,'compare exceeds 100000 total simulation steps')
 const options=beat===undefined?undefined:goals(beat,timing,start,at,seconds,description.get(beat?.body)?.release)
 // The score is reduced to the requested instants before comparing scenes.
 // An explicit duration is part of the key even when inherited from video.
 // Windows below eight share identical pose knots. A larger window
 // can require extra samples, even if the caller only wants a report.
 const captureLimit=Math.max(8,eventLimit)
 if(contactWet!==undefined)contactTarget(contactWet,eventLimit)
 const metric=exchange===undefined?null:await import('./rigid-exchange.js')
 if(design&&metric)check(record(exchange)&&exchange.metresPerUnit===undefined&&exchange.kilogramsPerUnit===undefined,
   'design already supplies metric units for exchange')
 // Cache the numerical simulation before optional playback edits. Different
 // tolerances must always start from the original, uncompressed poses.
 const reducer=reduce===undefined?null:await import('./rigid-reduction.js')
 const tolerance=reducer?.reductionOptions(reduce)
 function finish(scene,frames,locked,cache,groupLog=cache?.groupLog,workLog=cache?.workLog){
   const report=scene.report
   trial?.observe(report,workLog)
   if(report.events.length>eventLimit)report.events.length=eventLimit
   if(report.events.length<report.diagnostics.impacts)
     report.warnings.push('Showing '+report.events.length+' of '+report.diagnostics.impacts+' impacts. Adjust rigid.eventLimit.')
   if(metric)report.exchange=metric.rigidExchange(report,design?{...exchange,metresPerUnit:1,kilogramsPerUnit:1}:exchange)
   if(report.damage?.bonds&&faceDetail!==true){
     if(!faceDetail)delete report.damage.bonds.planes
     delete report.damage.bonds.faces
     delete report.damage.bonds.groups
   }
   if(workInfo)report.workInfo=rigidWorkInfo(report,workLog,fracture,design,exchange)
   if(groupInfo){
     const parent=description.get(fracture.body)
     const declared=parent.mass!==undefined
     const massSource=!declared?'default':design&&physical.properties?.[fracture.body]?.mass===undefined?'density':'mass'
     report.groupInfo=rigidGroupInfo(report,groupLog,groupInfo,design,exchange,massSource,parent.size)
   }
   if(contactWet!==undefined)report.contact=rigidContact(scene,contactWet,frames)
   if(reducer&&!scene.report.reduction){
     reducer.reduceScene(scene,tolerance,locked)
     // Store at most one small playback variant. It must not include
     // caller-owned marks or replace the full samples used for revisions.
     const {poses,reduction}=scene.report
     if(cache&&poses<=2048)cache.compact=structuredClone({tolerance,tracks:scene.tracks,poses,reduction})
   }
   if(portable)scene.report.motionInfo=portable.rigidMotionInfo(scene)
   return scene
 }
 const key={spec:{...spec,seconds,beat:options,fps:rate},design}
 if(record(fracture?.bonds)){
   key.spec.fracture={...fracture,bonds:{...fracture.bonds,detail:true}}
 }
 const candidate=simulation?.alternate?.scene.report.fps===rate?simulation.alternate:simulation
 if(candidate&&isDeepStrictEqual(candidate.key,key)&&
    candidate.scene.report.events.length===Math.min(captureLimit,candidate.scene.report.diagnostics.impacts)){
   if(light){
     trial.observe(candidate.scene.report,candidate.workLog)
     hits++
     return
   }
   const {scene,compact,frames,locked}=candidate
   const reuse=compact&&isDeepStrictEqual(compact.tolerance,tolerance)
   const result=reuse?{...scene,tracks:compact.tracks,
     report:{...scene.report,poses:compact.poses,reduction:compact.reduction}}:scene
   const output=finish(structuredClone(result),frames,locked,candidate)
   hits++
   return output
 }
 let solved
 if(beat!==undefined){
   // An intact-box search cannot predict a second landing after a split.
   if(fracture)check(options.body===fracture.body&&options.hits?.length===1&&!options.rest,'fracture supports only one targeted landing of its own body, without rest')
   solved=await solve(recipe,options,seconds)
 }
 const ready=solved?.recipe??recipe
 if(fracture!==undefined){
   const parent=description.get(fracture.body)
   check(parent&&parent.part===undefined,'put the breaking part range in fracture.firstPart')
   // A comparison probe only reads peak and residual damage. It
   // never needs the expanded list of faces, groups or cut planes.
   const material=light&&fracture.bonds?{...fracture,bonds:{...fracture.bonds,detail:false}}:key.spec.fracture
   world=createBreakWorld(ready,material,{spinMeter,recordGroups:!light,recordWork:true})
   for(const cell of world.fragments)description.set(cell.id,{...cell,part:cell.firstPart,color:parent.color})
 }else if(solved)world=createGranular(ready,{spinMeter})
 world.prime()
 const reserved=new Set()
 for(const b of world.bodies){
   const {part}=description.get(b.id)
   if(part==null)continue
   check(!reserved.has(part),'duplicate part '+part)
   reserved.add(part)
 }
 let next=0
 const visible=[],moving=[],parts=[],hidden=[]
 for(const [index,b] of world.bodies.entries()){
   const info=description.get(b.id)
   if(info.part===null){hidden.push(b.id);continue}
   while(reserved.has(next))next++
   const firstPart=info.part??next++
   const {size,radius,length,axis,color}=info
   visible.push({firstPart,position:b.position.slice(),rotation:b.rotation.slice(),size,radius,length,axis,color})
   parts.push({id:b.id,part:firstPart})
   if(!b.fixed||b.track||b.spring)moving.push({index,firstPart})
 }
 check(visible.length&&moving.length<=32,'need visible geometry and at most 32 moving parts')
 check((samples+1)*moving.length<=10000,'over 10000 poses, lower fps or seconds')
 const source=light?null:design&&!fracture?{design:structuredClone(design)}:rigidSource(visible,{units,origin})
 const observe=light?null:contactObserver(captureLimit,parts,visible,fracture,world.material)
 if(!light)world.observeImpact=observe
 runs++
 const diagnostics={impacts:0,limitedTicks:0,maxPenetration:0,maxSubsteps:0,candidates:0}
 const events=[],warnings=[],mandatory=[]
 const cacheable=!light&&!bodies.some(b=>typeof b.track==='function')&&JSON.stringify(key).length<=65536
 const primary=light?null:rigidCapture(world,moving,at,rate,units,origin,10000)
 const initial=primary?.capture()
 check(!initial,initial)
 let work=0,alternate,extra=0
 if(!light&&recipe.linearCCD)world.observeSplit=time=>{
   // Keep the change of direction in the particle path, even if it
   // occurs between film frames or the event window is truncated.
   if(time<=world.time||time>=(world.tick+1)/hz)return
   const error=primary.impact(time)
   check(!error,error)
   extra++
 }
 for(let tick=1;tick<=steps;tick++){
   const impacts=diagnostics.impacts,broken=world.breaks?.length
   world.step()
   const s=world.stats
   work+=world.bodies.length**2*s.substeps*(recipe.iterations??4)
   check(work<=(trial?.budget.work??30000000),'work limit reached, reduce seconds, body count, subdivisions or speed')
   addCCD(diagnostics,s)
   diagnostics.limitedTicks+=Number(s.limited)
   diagnostics.maxPenetration=Math.max(diagnostics.maxPenetration,s.maxPenetration)
   diagnostics.maxSubsteps=Math.max(diagnostics.maxSubsteps,s.substeps)
   diagnostics.candidates+=s.candidates
   for(const e of world.events){
     if(e.time>seconds+1e-9)continue
     diagnostics.impacts++
     if(events.length<(light?1:captureLimit))events.push({a:e.a,b:e.b,time:at+e.time,tick,point:e.point,normal:e.normal,speed:e.speed,impulse:e.impulse})
   }
   if(light)continue
   // Keep the first impacts, targeted landings and the exact detachment
   // tick even if none of them lies on a frame boundary.
   // Asking for a shorter report must never remove the default pose knots.
   const keepContact=impacts<captureLimit&&diagnostics.impacts>impacts
   const landmark=broken!==world.breaks?.length||
     solved?.landings.some(l=>Math.ceil((l.time+l.replay)*hz-1e-8)===tick)
   if(keepContact||landmark)mandatory.push(tick)
   const forced=tick===steps||keepContact||landmark
   const hit=diagnostics.impacts>impacts||landmark,split=broken!==world.breaks?.length
   // A fast launch can be corrected without integrating the scene twice.
   // Observe a second small grid only if the first tick already needs it.
   if(tick===1&&!recipe.linearCCD&&cacheable&&every>1&&spinMeter.peak>=Math.PI*rate){
     const forecast=rotationSampling(spinMeter.peak,hz,rate,steps,moving.length,mandatory,extra)
     if(forecast?.poses<=1024)alternate=primary.fromRest(forecast.recommendedFps,1024)
   }
   const error=primary.step(tick,forced,hit,split)
   check(!error,error)
   if(alternate&&(spinMeter.peak>=Math.PI*alternate.fps||alternate.step(tick,forced,hit,split)))alternate=null
 }
 const breaks=(world.breaks??[]).map(b=>({...b,time:b.time+at,detachedAt:b.detachedAt+at}))
 if(trial)trial.budget.work-=work
 const damage=world.damage
 const workLog=world.workTotals?.()
 if(light){
   trial.observe({events,diagnostics,breaks,damage},workLog)
   return
 }
 if(solved)check(solved.landings.every(l=>l.time+l.replay<=world.time+1e-9),'landing after last simulated tick, increase seconds')
 if(seconds-world.time>1e-8)warnings.push('Last pose held from the final complete solver tick.')
 if(fracture&&!breaks.length)warnings.push('No fracture. Check impact energy, contact and minImpactSpeed.')
 warnCCD(diagnostics,warnings)
 if(diagnostics.limitedTicks)warnings.push('Substep limit reached. Increase hz or maxSubsteps and compare impacts.')
 const sampling=rotationSampling(spinMeter.peak,hz,rate,steps,moving.length,mandatory,extra)
 if(sampling)warnings.push(rotationWarning(sampling))
 if(solved&&breaks.length)check(Math.abs(breaks[0].time-at-solved.landings[0].time-solved.landings[0].replay)<1e-6,
   'fracture occurred outside the requested landing')
 const addPivots=breaks.length?islandPivots(world,units):null
 const {tracks,motion,count}=primary.finish(addPivots)
 const report={at,seconds,hz,fps:rate,units,origin:origin.slice(),parts,poses:count,
   diagnostics,events,breaks,warnings,...(sampling?{sampling}:{}),...(hidden.length?{hidden}:{}),
   ...(fracture?{fracture:{body:fracture.body,firstPart:fracture.firstPart??0,count:world.fragments.length},damage}:{})}
 if(fracture?.mode==='groups')report.fracture.mode='groups'
 if(fracture?.progressive)report.fracture.progressive=true
 if(fracture?.cuts!==undefined){
   report.fracture.cuts=fracture.cuts.map(axis=>axis.slice())
   const masses=new Map(world.bodies.map(b=>[b.id,b.mass]))
   report.fracture.masses=world.fragments.map(f=>masses.get(f.id))
 }
 if(solved)report.beat={landings:solved.landings.map(l=>({on:l.on,time:at+l.time,actual:at+l.time+l.replay,error:l.replay})),
   kicks:solved.kicks.slice(-solved.landings.length-Number(beat.rest!==undefined)),cost:solved.cost}
 const scene={source,tracks,motion,report}
 const groupLog=world.groupHistory?.()
 const {locked}=primary
 const cache=cacheable&&count<=4096?structuredClone({key,scene,frames:observe.frames,locked,groupLog,workLog}):null
 if(cache&&alternate&&alternate.fps===sampling?.recommendedFps){
   const {tracks,motion,count}=alternate.finish(addPivots)
   const {sampling:omitted,...base}=cache.scene.report
   const fps=alternate.fps
   // Cache only private numerical data. The rotation warning was added
   // last, before any optional projection or contact truncation.
   const report={...base,fps,poses:count,warnings:base.warnings.slice(0,-1)}
   cache.alternate={key:{...cache.key,spec:{...cache.key.spec,fps}},frames:cache.frames,locked:alternate.locked,groupLog:cache.groupLog,workLog:cache.workLog,
     scene:{source:cache.scene.source,report,tracks,motion}}
 }
 const output=finish(scene,observe.frames,locked,cache,groupLog,workLog)
 if(cache)simulation=cache
 return output
}

export function rigidShots(shots,scene){
 let used=false
 const result=shots.map((s,i)=>{
   check(record(s),'expected shot '+i)
   const {rigid=true,...shot}=s
   check(typeof rigid==='boolean','shot rigid is a boolean')
   if(!rigid)return shot
   used=true
   check(shot.impact===undefined&&shot.target===undefined&&shot.slowMotion===undefined,'use a separate shot for impact, target or slowMotion')
   check(shot.set===undefined||record(shot.set),'expected set in shot '+i)
   check(shot.set?.scene===undefined&&shot.set?.motion===undefined,'use source and let rigid supply set.motion')
   check(shot.source===undefined||typeof shot.source==='string'&&/\.rvp$/i.test(shot.source),'use a matching RVP or omit source for the simulated solids')
   const wet=scene.report.contact?.contactWet
   if(wet)check(shot.set?.contactWet===undefined&&shot.set?.wetSource===undefined,'contactWet requires a free wet source slot')
   return {source:scene.source,mark:'pixel',effect:'still',camera:'locked',autoVeil:false,...(i?{travel:{cut:true}}:{}),...shot,
     set:{...(wet?{wet:1,contactWet:wet}:{}),...shot.set,motion:scene.motion}}
 })
 check(used,'enable at least one rigid shot')
 return result
}
