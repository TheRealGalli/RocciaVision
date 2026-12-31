import {cameraCrossingWarnings} from './camera-crossing.js'
import {timeEffectCamera} from './camera-tempo.js'
import {timeStrike,strikeWarnings} from './strike-timing.js'
import {timeSources,sourceWarnings} from './source-timing.js'
import {thermalPointWarnings} from './thermal-continuity.js'
import {particleCamera} from './particle-camera.js'
import {directAct} from './particle-score.js'
import {strokeCloud} from './stroke-cloud.js'
import {figureStrokes} from './core/line-figure.js'
import {stringReport} from './core/string-motion.js'
import {driveLandmarks} from './core/elastic-drive.js'
import {elasticRows,firstElasticEvent} from './core/elastic.js'
import {qualityReport,rigKick} from './quality.js'
import {expandImpactShots} from './impact.js'
import {sigilloShots,sigilloReport} from './sigillo.js'
import {cinemaRecipe,choreograph,restView,automaticView} from './cinema.js'
import {modelWindow,storageLimit} from './core/model-window.js'
// Compile a reusable shot list into the native video language. Everything on disk
// remains readable with write / patch / versions and independent of preset edits.
import fs from 'node:fs'
import {particles,coilEnvelope} from './particles.js'
import {layerCounts} from './core/particle-order.js'
import {inside} from './scenefile.js'
import {openVideo} from './video.js'
import {checkParticleRoute} from './shot-policy.js'
import {readParticles} from './particle-pack.js'
import {probeParticlePack} from './particle-probes.js'
import {MAX_JOINTS} from './core/particle-motion.js'
import {macroShot,resolveMacro,macroReport} from './particle-macro.js'

function keys(value,allowed,where){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error(where+' must be an object')
 for(const k of Object.keys(value))if(!allowed.includes(k))throw Error(where+': unknown field '+k)
}
// Check the actual prefix used on screen. A small preview can omit a tiny part.
function checkMotion(set,base,index,warnings,probe,wetPart){
 if((!set.motion?.length&&wetPart===undefined)||typeof set.scene!=='string'||!set.scene.toLowerCase().endsWith('.rvp'))return
 const limit=set.count??262144
 const ranges=set.motion??[]
 const remaining=new Set(ranges)
 const surface=wetPart===undefined?null:{firstPart:wetPart}
 if(surface)remaining.add(surface)
 const visit=part=>{
   for(const joint of remaining)if(part>=joint.firstPart&&part<=(joint.lastPart??joint.firstPart))remaining.delete(joint)
 }
 // Generated joints can appear after the list of declared ranges was collected.
 if(probe&&limit<=probe.maxCount&&(!surface||probe.ranges.has(wetPart+':'+wetPart))&&ranges.every(j=>probe.ranges.has(j.firstPart+':'+(j.lastPart??j.firstPart)))){
   for(const [part,row] of probe.first)if(row<limit&&remaining.size)visit(part)
 }else{
   const points=readParticles(inside(base,set.scene,'model'),limit)
   for(let row=11;row<points.length&&remaining.size;row+=12)visit(points[row])
 }
 if(surface&&remaining.has(surface))throw Error('rigid: '+set.scene+' has no sampled points for contact part '+wetPart)
 // A simulated fragment without any matching point silently loses mass
 // on screen. Reject it before the project writer creates a new revision.
 for(const joint of remaining)if(Number.isInteger(joint.rigid))
   throw Error('rigid: '+set.scene+' has no sampled points for moving part '+joint.firstPart+'. Check partition.firstPart and minCount.')
 // A pivot can be intentionally hidden while its children remain visible.
 const parents=new Set(ranges.map(j=>j.parent).filter(Boolean))
 for(const joint of remaining)if(!parents.has(joint.name))warnings.push('Shot '+index+': '+set.scene+' has no sampled points in motion range '+joint.firstPart+'..'+(joint.lastPart??joint.firstPart)+'. Check part IDs or increase count.')
}
// The first pass of strokeCloud includes one sample per stroke copy.
// Retain only the first index of each accessory, not a second cloud.
function gripRows(rows){
 const ids={}
 for(let j=11;j<rows.length;j+=12){
   const part=rows[j]
   if(part===11||part===12)ids[part===11?'far':'near']??=(j-11)/12
 }
 return ids
}
const choices=['source','target','count','material','effect','mark','camera','motion','environment','share','set','ambient','layers','background','bindings','curves']
export async function compileParticleVideo(home,base,{video={},shots,rigid,direction='manual',target='generic'}){
 if(!['manual','cinema','sigillo'].includes(direction))throw Error('Choose cinema, sigillo or manual')
 const sigillo=direction==='sigillo',cinema=sigillo||direction==='cinema'
 keys(video,['title','size','duration','pointOrder','pointFilter','staticGrain','shutter','fps','music','marks','mode','background','colors','note','vars','hold','finish','occlusion'],'video')
 if(!Array.isArray(shots)||!shots.length||shots.length>128)throw Error('Choose 1 to 128 particle shots')
 const {music={}}=video
 for(const file of [music.file,music.voice,typeof music.timing==='string'&&music.timing].filter(Boolean)){
   if(!fs.statSync(inside(base,file,'music')).isFile())throw Error('Expected local project music')
 }
 const timing=typeof music.timing==='string'?JSON.parse(fs.readFileSync(inside(base,music.timing),'utf8')):music.timing||{}
 let simulation
 if(rigid!==undefined){
   if(sigillo)throw Error('rigid requires manual or cinema direction')
   const {rigidScene,rigidShots}=await import('./rigid-scene.js')
   simulation=await rigidScene(rigid,{duration:video.duration,timing,start:music.start})
   shots=rigidShots(shots,simulation)
   video={duration:Math.max(1,simulation.report.at+simulation.report.seconds),...video,rigidTracks:simulation.tracks}
 }
 shots=expandImpactShots(shots)
 if(shots.some(s=>s?.macro!==undefined)){
   if(sigillo)throw Error('macro requires manual or cinema direction')
   shots=shots.map(macroShot)
   if(shots.every(s=>s?.macro))video={pointOrder:'balanced',shutter:0,...video}
 }
 if(sigillo)shots=sigilloShots(shots,video)
 const rolls=new Map()
 const acts=[],warnings=[...(simulation?.report.warnings??[])],packs=new Map(),estimates=new Map(),views=[]
 // One existing integrity pass per pack. Retain tiny summaries only.
 const prefixes=new Map(),anchors=new Map(),handPacks=new Set(),gripMap=new Map()
 const requests=new Map(),probes=new Map()
 const wetPart=simulation?.report.contact?.contactWet.part
 for(const shot of shots)for(const layer of [shot,...(Array.isArray(shot?.layers)?shot.layers:[])]){
   if(layer?.set?.motion?.kind==='walk'&&typeof layer.source==='string')handPacks.add(layer.source)
   const file=layer?.source
   if(typeof file!=='string'||!/[.]rvp$/i.test(file))continue
   const request=requests.get(file)??{indices:[],ranges:[],maxCount:0}
   if(layer===shot&&shot.macro?.index!==undefined)request.indices.push(shot.macro.index)
   const joints=layer.set?.motion
   if(Array.isArray(joints)&&joints.length<=MAX_JOINTS){
     const n=layer.count??layer.set.count??262144
     if(Number.isInteger(n)&&n>=100&&n<=1e6)request.maxCount=Math.max(request.maxCount,n)
     if(wetPart!==undefined&&layer===shot&&layer.set.contactWet?.part===wetPart)request.ranges.push({firstPart:wetPart})
     for(const j of joints)if(Number.isInteger(j?.firstPart)&&Number.isInteger(j.lastPart??j.firstPart))request.ranges.push(j)
   }
   requests.set(file,request)
 }
 if(direction==='cinema')for(const s of shots){
   if(typeof s?.source!=='string'||!/[.]rvp$/i.test(s.source)||!automaticView(s))continue
   const sizes=prefixes.get(s.source)??new Set()
   sizes.add(Number.isInteger(s.count)&&s.count>=100?Math.min(s.count,4096):4096)
   prefixes.set(s.source,sizes)
 }
 const inputs=new Set([...Object.keys(timing.signals||{}),...Object.keys(timing.hits||{})])
 for(const [a,b] of [['low','kick'],['mid','snare'],['high','hat']])if(inputs.has(a))inputs.add(b)
 const inertia=(timing.hits?.kick??timing.hits?.low)?.length>0 &&
   !inputs.has('kickMotion')&&!Object.hasOwn(video.vars||{},'kickMotion')
 if(inertia)inputs.add('kickMotion')
 if(!music.file)warnings.push('Silent video. Timing data alone drives events without adding audio.')
 if(music.file||music.voice)for(const k of ['energy','voice','harmony','effects','bass'])inputs.add(k)
 for(const [i,s] of shots.entries()){
   try{
     keys(s,[...choices,'from','name','travel','cue','cameraTiming','strikeTiming','sourceTiming','macro','slowMotion','autoVeil','light','colors','marks','mode','note'],'shot')
     if(i===0&&s.from!==undefined&&s.from!==0)throw Error('The first shot starts at 0')
     if(i>0&&s.from===undefined)throw Error('Choose from in seconds, beats or sections')
     if(s.autoVeil!==undefined&&typeof s.autoVeil!=='boolean')throw Error('autoVeil must be boolean')
     const {name,from,travel,cue,macro,cameraTiming,strikeTiming,sourceTiming,slowMotion,autoVeil,light,colors,marks,mode,note,...recipe}=cinema?cinemaRecipe(s,video):s
     if(['unroll','rewind'].includes(recipe.effect)&&recipe.set?.coil===undefined){
       const phase=cue?(cue.at??.72):.5
       if(Number.isFinite(phase)&&phase>0&&phase<1){
         const envelope=coilEnvelope(recipe.effect,phase)
         recipe.set={...recipe.set,coil:envelope}
         rolls.set(i,{phase,envelope,kind:recipe.effect})
       }
     }
     const {act}=await particles(home,base,recipe,{vars:video.vars,rigidTracks:video.rigidTracks,signals:[...inputs],traceContext:{tables:timing.signals,offset:music.start??0},overrides:{light,colors,marks}})
     for(const [k,v] of Object.entries({name,from,travel,cue,slowMotion,mode,note}))if(v!==undefined)act[k]=v
     for(const binding of (s.bindings||[]))if(!inputs.has(binding.signal)&&!Object.hasOwn(video.vars||{},binding.signal))
       warnings.push('Shot '+i+': missing music input '+binding.signal)
     for(const l of (Array.isArray(act.world)?act.world:[{name:act.world,set:act.set}])){
       if(l.name!=='model')continue
       const {scene,target,midPose}=l.set
       for(const file of [scene,target,midPose]){
         if(typeof file==='string'&&/\.rvp$/i.test(file)&&!packs.has(file)){
           const resolved=inside(base,file,'model')
           const sizes=prefixes.get(file)
           const {indices=[],ranges=[],maxCount=0}=requests.get(file)??{}
           const prefix=Math.max(handPacks.has(file)?4096:32,...(sizes??[]))
           const {rows,count:packCount,storage,samples,first}=probeParticlePack(resolved,prefix,indices,!!ranges.length,ranges,maxCount)
           probes.set(file,{count:packCount,storage,samples,first,maxCount,ranges:new Set(ranges.map(j=>j.firstPart+':'+(j.lastPart??j.firstPart)))})
           if(handPacks.has(file))gripMap.set(file,gripRows(rows))
           anchors.set(file,rows.slice(0,32*12))
           if(sizes)estimates.set(file,new Map([...sizes].map(n=>[n,restView(rows.subarray(0,n*12))])))
           packs.set(file,packCount)
         }
       }
       checkMotion(l.set,base,i,warnings,probes.get(scene),l.set.contactWet?.part===wetPart?wetPart:undefined)
       if(l.set.motion?.kind==='walk'){
         const body=figureStrokes(l.set.motion.figure)
         const expected=strokeCloud({strokes:body},body.length)
         const actual=anchors.get(scene)??strokeCloud(scene,32)
         const hands=gripMap.get(scene)??gripRows(strokeCloud(scene,l.set.motion.grips?.length?4096:32))
         const grips=l.set.motion.grips??[]
         if(!Array.isArray(grips)||['far','near'].some(side=>grips.includes(side)!==Object.hasOwn(hands,side)))
           throw Error('walk: grips differ from the original shot')
         if(Object.values(hands).some(row=>row>=(l.set.count??262144)))
           throw Error('walk: increase count to include both held objects')
         // The initial samples are deterministic stroke centres. Allow half
         // a compact XYZ quantisation step plus float rounding.
         for(let j=0;j<expected.length;j+=12){
           if(expected[j+11]!==actual[j+11]||[0,1,2].some(k=>Math.abs(expected[j+k]-actual[j+k])>.014))
             throw Error('walk: shape differs from its rest figure. Reuse the shot returned by particles.')
         }
       }
       if(midPose||(l.set.posePath&&packs.has(scene)&&packs.has(target))){
         const n=Math.min(l.set.count??262144,packs.get(scene))
         if(packs.get(target)<n||(midPose&&packs.get(midPose)<n))
           throw Error(midPose?'Matched RVP counts differ. Use the same prefix for all three poses.':
             'posePath: matched RVP counts differ. Use the same prefix for both poses.')
       }
     }
     if(macro)act.macro=resolveMacro(macro,Array.isArray(act.world)?act.world[0].set:act.set,probes.get(s.source))
     if(estimates.has(s.source)&&automaticView(s)){
       views[i]=estimates.get(s.source).get(Math.min(4096,s.count??4096))
     }
     acts.push(act)
   }catch(e){throw Error('shots['+i+']: '+e.message)}
 }
 const data={...video,acts}
 checkParticleRoute(data)
 let stage=await openVideo(data,base,{plan:true})
 const cameraReports=[],guidedCameras=[],strikeReports=[],sourceReports=[]
 let retimed=false
 for(const [i,s] of shots.entries())if(s.sourceTiming!==undefined){
   try{
     if(s.strikeTiming!==undefined)throw Error('choose sourceTiming or strikeTiming')
     sourceReports[i]=timeSources(s.sourceTiming,acts[i],stage.acts[i],stage.fps,stage.frames)
     retimed=true
   }catch(e){throw Error('shots['+i+'].sourceTiming: '+e.message)}
 }
 for(const [i,s] of shots.entries())if(s.strikeTiming!==undefined){
   try{
     strikeReports[i]=timeStrike(s.strikeTiming,acts[i],stage.acts[i],stage.fps,stage.frames)
     retimed=true
   }catch(e){throw Error('shots['+i+'].strikeTiming: '+e.message)}
 }
 for(const [i,s] of shots.entries())if(s.cameraTiming!==undefined){
   try{
     const act=stage.acts[i]
     const {patch,report}=timeEffectCamera(s,act,stage.fps)
     cameraReports[i]=report
     guidedCameras[i]=patch??s
     if(patch){
       const camera=particleCamera(patch.camera,patch.motion)
       acts[i].camera=directAct({camera},{curves:patch.curves}).camera
       retimed=true
     }
     if(report.referenceInside===false)warnings.push('Shot '+i+': the camera reference sphere is outside the safe framing margin.')
     if(report.slowFrames<3)warnings.push('Shot '+i+': fewer than three frames in the slow camera passage.')
     if(stage.acts.some(a=>a.a1>a.a0&&act.cue.snap>=a.a0&&act.cue.snap<a.a1))
       warnings.push('Shot '+i+': the camera accent overlaps a transition. Limits apply to the individual shot.')
   }catch(e){throw Error('shots['+i+'].cameraTiming: '+e.message)}
 }
 if(cinema)data.acts=choreograph(acts,shots,stage,inputs,video,inertia,views)
 if(cinema||retimed)stage=await openVideo(data,base,{plan:true})
 strikeReports.forEach((r,i)=>warnings.push(...strikeWarnings(r,stage.acts,i,stage.fps,video.shutter)))
 warnings.push(...sourceWarnings(stage.acts,sourceReports))
 warnings.push(...thermalPointWarnings(stage,video.pointOrder))
 if(!cinema&&guidedCameras.length>1)warnings.push(...cameraCrossingWarnings(stage.acts,guidedCameras))
 for(const a of stage.acts)for(const note of a.slowMotion?.notes??[])warnings.push('Shot '+a.i+' slowMotion: '+note)
 const window=modelWindow(stage.acts,s=>packs.get(s))
 const fieldBytes=elasticRows(stage.acts)*16
 if(window.bytes+fieldBytes>storageLimit)throw Error('Adjacent shots exceed 128 MiB. Reduce count or use a cut.')
 // Events use absolute song seconds, while shot boundaries use video seconds.
 const offset=music.start??0
 const kicks=(timing.hits?.kick??timing.hits?.low??[]).filter(h=>!Array.isArray(h)||(h[1]??1)>0)
   .map(h=>(Array.isArray(h)?h[0]:h)-offset).sort((a,b)=>a-b)
 const before=t=>{
   let lo=0,hi=kicks.length
   while(lo<hi){const mid=(lo+hi)>>1;if(kicks[mid]<t)lo=mid+1;else hi=mid}
   return lo
 }
 const fiberSignals=l=>Array.isArray(l.given.motion)?
   l.given.motion.flatMap(j=>j.string?[j.string.drive,j.string.hold].filter(Boolean).map(d=>d.signal):[]):l.given.motion?.kind==='rig'?
   (l.given.motion.fibers??[]).flatMap(f=>f.physics?.drive?[f.physics.drive.signal]:[]):[]
 const onlyDriven=stage.acts.every(a=>a.layers.every(l=>
   (strikeReports[a.i]&&l.B.name==='arc')||!(l.given.wave>0)&&!l.elastic?.hit&&
   (l.B.name==='model'&&!l.elastic&&(!l.given.motion||Array.isArray(l.given.motion))&&!l.given.wave&&!l.given.strata?
     !rigKick(l.given.motion)&&!Object.values(l.given).some(v=>typeof v==='string'&&/\bkick(?:Motion)?\b/.test(v)):
    l.given.motion?.kind==='walk'?!rigKick(l.given.motion):
    fiberSignals(l).length?!rigKick(l.given.motion):l.elastic?.drive&&!l.given.motion)))
 if(!onlyDriven&&(!inputs.has('kick')||!(timing.hits?.kick??timing.hits?.low)?.length))
   warnings.push(music.worldTracks?.kick?
     'No kick hits. World pulses use '+music.worldTracks.kick+'. Event-driven motion still needs kick or low hits.':
     'No kick hits. Beat-triggered waves need music.timing.hits.kick or low.')
 if(!onlyDriven&&kicks.length&&before(stage.end)===before(0))warnings.push('No kick hits inside the selected music interval. Check music.start and duration.')
 if(video.pointFilter==='quadratic'&&stage.occlusion?.threshold>.25)
   warnings.push('With a quadratic footprint, a centered tap peaks at 0.5625 and a corner at 0.25. For uniform depth coverage use an occlusion threshold up to 0.25.')
 const timeline=stage.acts.map(({i,from,to,cue,slowMotion,rainRelief,layers,a0,a1})=>({index:i,from,to,
   ...(i?{transition:{start:a0,end:a1,cut:a1===a0}}:{}),kickHits:before(to)-before(from),...(views[i]?{restView:views[i]}:{}),worlds:layers.map(l=>l.B.name),
   ...(layers.some(l=>l.flameHeat)?{flameHeat:layers.flatMap(({flameHeat:h},layer)=>h?[{
     layer,emitter:h.source,inertia:h.inertia,phaseChange:h.phaseChange,
     ...(h.clock==='sequence'?{clock:h.clock,first:h.first}:{})}]:[])}:{}),
   ...(layers.some(l=>l.snowMap)?{snowSettle:layers.flatMap(({snowMap:m},layer)=>m?[{
     layer,resolution:m.resolution,slope:m.slope,radius:m.radius,tolerance:m.tolerance,strength:m.strength,
     roof:!!m.roof,maxBytes:m.rows*16}]:[])}:{}),
   ...(rainRelief?{rainRelief:{resolution:rainRelief.resolution,radius:rainRelief.radius,tolerance:rainRelief.tolerance,
     model:rainRelief.model,rain:rainRelief.rain,coat:rainRelief.coat,bytes:rainRelief.rows*16}}:{}),
   ...(video.pointOrder==='balanced'?{layerPoints:layerCounts(layers,stage.W*stage.H)}:{}),
   ...(stage.acts[i].macro?{macro:macroReport(stage.acts[i],probes.get(shots[i].source),stage,video,warnings)}:{}),
   ...(slowMotion?{slowMotion:slowMotion.report}:{}),
   ...(cameraReports[i]?{cameraTiming:cameraReports[i]}:{}),
   ...(strikeReports[i]?{strikeTiming:strikeReports[i]}:{}),
   ...(sourceReports[i]?{sourceTiming:sourceReports[i]}:{}),
   ...(cue?{cue:cue.source,at:cue.snap,frame:cue.frame}:{})}))
 // Only report the preset midpoint when the final expression is intact.
 // Explicit curves or envelopes may move the crossing or remove it.
 for(const [i,{phase,envelope,kind}] of rolls){
   const {layers,from,to,cue}=stage.acts[i]
   if(layers[0].set.coil!==envelope)continue
   const at=cue?.snap??(from+phase*(to-from))
   const frame=Math.min(stage.frames-1,Math.max(0,Math.round(at*stage.fps)))
   timeline[i].poseKeys=[{layer:0,phase,at,frame,kind}]
 }
 for(const act of stage.acts)for(const [layer,l] of act.layers.entries())if(l.walk){
   const {i}=act,span=l.sequence??act
   const complete=l.walk.end<=span.to+1e-8
   ;(timeline[i].walks??=[]).push({layer,...l.walk,complete})
   if(!complete&&i===(span.first??i))
     warnings.push('Shot '+i+', layer '+layer+': walk ends at '+l.walk.end.toFixed(3)+'s, after the last linked shot at '+span.to.toFixed(3)+'s. Adjust beatsPerStep or duration.')
 }
 // A GLB key is expressed in gesture progress. Invert the monotone
 // musical warp to preview the actual turn, even when the cue is elsewhere.
 for(const {i,layers,from,to,cue} of stage.acts)for(const [layer,l] of layers.entries()){
   // No single frame describes a distributed pose. Report the station
   // envelope in morph units, even with custom curves or a music cue.
   const path=l.given.posePath
   if(path){
     const {points,at,span,radius}=path
     const first=at?.[0]??0,last=at?.at(-1)??(1-span)
     ;(timeline[i].posePaths??=[]).push({layer,stations:points.length,first,last,
       span,end:Math.min(1,last+span),...(radius===undefined?{}:{radius})})
     continue
   }
   const phase=l.given.midAt
   if(phase===undefined||l.set.morph!=='p')continue
   let at=from+phase*(to-from)
   if(cue&&cue.source!=='none'){
     if(cue.at===phase)at=cue.snap
     else{
       let lo=from,hi=to
       for(let n=0;n<48;n++){
         const t=(lo+hi)/2
         if(cue.progress(t)<phase)lo=t
         else hi=t
       }
       at=(lo+hi)/2
     }
   }
   const frame=Math.min(stage.frames-1,Math.max(0,Math.round(at*stage.fps)))
   ;(timeline[i].poseKeys??=[]).push({layer,phase,at,frame})
 }
 for(const {i,layers} of stage.acts)for(const [layer,l] of layers.entries())if(l.sequence){
   const {first,last,from,to}=l.sequence
   ;(timeline[i].rigs??=[]).push({layer,first,last,from,to})
 }
 for(const {i,from,to,layers} of stage.acts)for(const l of layers)if(l.elastic){
   const {drive,hit}=l.elastic
   if(drive&&!Object.hasOwn(timing.signals??{},drive.signal))
     warnings.push('Shot '+i+': missing music.timing.signals.'+drive.signal+'. Continuous force unavailable.')
   const t=firstElasticEvent(l.given.elastic,timing.hits,offset,from,to,timing.signals)
   const landmarks=driveLandmarks(drive,timing.signals,offset,from,to)
   if(landmarks)(timeline[i].drives??=[]).push(landmarks)
   if(t===null)warnings.push('Shot '+i+': elastic field at rest. Check '+(drive?'signals.'+drive.signal:'hits.'+hit)+' or add set.elastic.impulses.')
   else timeline[i].elasticAt=Math.min(timeline[i].elasticAt??Infinity,Math.max(t,from))
 }
 stringReport(stage,timing.signals,offset,timeline,warnings)
 for(const {i,from,to,layers} of stage.acts)for(const signal of new Set(layers.flatMap(fiberSignals))){
   if(timeline[i].drives?.some(d=>d.signal===signal))continue
   const landmarks=driveLandmarks({signal,gain:1},timing.signals,offset,from,to)
   if(landmarks)(timeline[i].drives??=[]).push(landmarks)
   else if(!timeline[i].strings?.some(s=>s.signal===signal&&s.peakExcursion>0))
     warnings.push('Shot '+i+': missing or silent music.timing.signals.'+signal+'. Fiber force unavailable.')
 }
 const continuity=sigillo?sigilloReport(stage,shots,warnings):undefined
 if(simulation&&JSON.stringify(data,null,1).length>2e6)
   throw Error('rigid: film exceeds the project size limit, reduce rigid.fps, duration or parts')
 return {data,report:{...(simulation?{rigid:simulation.report}:{}),...(stage.occlusion?{occlusion:stage.occlusion,depthBytes:4*stage.W*stage.H}:{}),quality:qualityReport(data,{stage,timing,direction,target}),direction,...(sigillo?{continuity}:{}),fps:stage.fps,frames:stage.frames,duration:stage.end,timeline,modelBytes:window.bytes,fieldBytes,allModelBytes:window.totalBytes,streaming:window.stream,
   packs:Object.fromEntries(packs),inputs:[...inputs],warnings:[...new Set(warnings)]}}
}
