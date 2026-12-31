import {motionClock} from '../../engine/core/world-time.js'
import {worldMotion} from '../../engine/core/world-motion.js'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {particleCatalog} from '../../engine/particles.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {guideSection} from '../../mcp/guide-sections.js'
import {sessionCatalog} from '../../mcp/particles.js'
import {effectIdeas,atmospherePresets,surfaceEffects} from '../../engine/effect-ideas.js'
import {library} from '../../engine/core/worlds/index.js'
import {fn} from '../../engine/formula.js'
import {compileHeatSource} from '../../engine/core/heat-source.js'
import {compileWetSource} from '../../engine/core/wet-source.js'
import {motionRows,writeMaterialRows} from '../../engine/core/particle-motion.js'
import {NR} from '../../engine/core/gpu.js'
import {worldRoutes} from '../../engine/core/world-tracks.js'
import {planCue} from '../../engine/core/cue.js'
import {peakForFrame,peakFrameForTick} from '../../engine/core/frame-peaks.js'
const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-states-'))
const root=fileURLToPath(new URL('../../',import.meta.url))
const source={sampling:'stratified',parametric:[{position:['cos(tau*u)*sin(pi*v)*355','-cos(pi*v)*355','-sin(tau*u)*sin(pi*v)*355'],color:'#a76a45'}]}
const video={size:[320,400],duration:6,fps:30,hold:0,music:{bpm:80}}
const map={pendulums:'Onda di pendoli',caustics:'Caustiche subacquee',strings:'Un ventaglio di corde tese',nodalPlate:'Figure di Chladni su una piastra vibrante',rainToSnow:'Prima pioggia, poi neve',jet:'fontana a ventaglio',vortexRing:'due anelli di fumo',dust:'raffica di polvere',orbital:'comete in orbita',fabric:'tessuto sospeso',crystal:'cristallo in crescita',ripples:'onde concentriche',rainBasin:'pioggia sullo stagno',leaves:'foglie al vento',sand:'sabbia nella clessidra',ignition:'un fulmine accende il fuoco',snowToRain:'dalla neve alla pioggia',boil:'bolle e vapore',thunderstorm:'temporale con fulmini',smoke:'fumo senza fuoco',bubbles:'bolle di gas',ferrofluid:'fluido magnetico',shelter:'pioggia sulla tettoia',fireRing:'anello di fuoco',wildfire:'fiamme',downpour:'forte pioggia',quench:'si accende, arriva un acquazzone e si spegne',blizzard:'bufera di neve',thaw:'disgelo',discharge:'scarica elettrica',ink:'inchiostro',embers:'braci',drizzle:'pioviggine',aurora:'aurora',squall:'burrasca',steam:'vapore'}
const signals=['scorePulse','scoreDrive','scoreDrums','scoreBass','scoreMusic','scoreEffects','scoreVoice','energy','lowEnergy','midEnergy','highEnergy','attackFlux','stereoWidth']
const timing={schema:'roccia.timing/1',bpm:80,seconds:6,hits:{kick:[1,3]},signals:Object.fromEntries(signals.map(k=>[k,{fps:60,values:Array.from({length:361},(_,i)=>+(i%60<5))}]))}
const setup={brief:map.quench,seed:87,count:1,signals,forModel:true}
try{
 fs.mkdirSync(path.join(home,'assets'))
 const build=(shot,use)=>compileParticleVideo(home,home,{direction:'manual',video:use?{...video,music:{bpm:80,timing}}:video,shots:[shot]})
 assert(!library.model.shaderFor([{assembly:{mode:'rise'}}]).includes('rv_shard'))
 assert(library.model.shaderFor([{assembly:{mode:'shards'}}]).includes('rv_shard'))
 const drops=library.model.shaderFor([{assembly:{mode:'coalesce'}}])
 const ordered=await compileParticleVideo(home,home,{direction:'manual',video:{...video,pointOrder:'balanced'},
   shots:[{source,count:4096,environment:'dustSweep',share:.27,layers:[{environment:'keplerBelt',share:.21}]}]})
 assert.deepEqual(ordered.report.timeline[0].layerPoints,[66560,34560,26880])
 assert.equal(ordered.data.pointOrder,'balanced')
 await assert.rejects(compileParticleVideo(home,home,{video:{...video,pointOrder:'wrong'},shots:[{environment:'dustSweep'}]}),/pointOrder/)
 assert(drops.includes('rv_coalesce')&&!drops.includes('rv_shard'))
 const mixed=library.model.shaderFor([{assembly:{mode:'coalesce'}},{assembly:{mode:'shards'}}])
 assert(mixed.indexOf('if(cfg.x>4.5)')>=0&&mixed.indexOf('if(cfg.x>4.5)')<mixed.indexOf('if(cfg.x>3.5)'))
 const rainWorld=library.rain
 const onCloud={forModel:true,relief:{resolution:64},seed:0,count:1,brief:'Fai piovere ma senza bagnare il modello'}
 const dryRain=effectIdeas(onCloud).ideas[0]
 assert.equal(dryRain.id,'downpour')
 assert.equal(dryRain.shot.set.wet,undefined)
 assert.equal(dryRain.shot.ambient.windZ,0)
 const rainShot={...dryRain.shot,source,count:4096}
 const fields=(await build(rainShot)).report.timeline[0]
 assert.equal(fields.rainRelief.bytes,16*(64*64+5))
 assert.equal(fields.rainRelief.coat,true)
 const rainExample=particleCatalog(null,{controls:'rain'}).examples.relief
 await build({...rainExample,source,count:4096})
 const snowy=particleCatalog(null,{controls:'model'}).examples.snowSettle
 const icy=(await build({...rainShot,set:snowy})).report.timeline[0]
 assert.equal(icy.snowSettle[0].slope,58)
 assert.equal(icy.snowSettle[0].maxBytes,4096*4)
 for(const bad of [{relief:{radius:0}},{assembly:{}},{forModel:false},{brief:'pioggia obliqua'},
                    {relief:{resolution:31}},{relief:{tolerance:-2}},{states:{assemble:'rise'}}])
   assert.throws(()=>effectIdeas({...onCloud,...bad}),/relief/)
 for(const brief of ['no rain','fiamme'])assert(!effectIdeas({...onCloud,brief}).ideas.length)
 assert.deepEqual(effectIdeas({...onCloud,brief:'pioggia senza tettoia',count:6}).ideas.map(q=>q.id),['downpour','drizzle'])
 const dryOff=effectIdeas({...onCloud,brief:'Piove sulla tettoia e il soggetto si asciuga'}).ideas[0]
 assert.equal(dryOff.shot.ambient.relief.coat,false)
 assert.match(dryOff.why,/si asciuga/)
 assert.equal(effectIdeas({...onCloud,brief:'pioggia sulla tettoia',states:{wet:'hold'}}).ideas[0].shot.set.wet,1)
 for(const brief of ['Rain turns into snow','Dalla pioggia alla neve','Prima pioggia, poi neve sullo sfondo']){
   const {ideas}=effectIdeas({brief,count:3,forModel:true,seed:0})
   assert.equal(ideas[0].id,'rainToSnow')
   assert(!ideas.some(q=>q.id==='snowToRain'))
   const rain=fn(ideas[0].shot.ambient.intensity,['p']),snow=fn(ideas[0].shot.layers[0].set.intensity,['p'])
   assert(rain(0)>0&&snow(0)===0&&rain(1)===0&&snow(1)>0)
 }
 for(const brief of ['Pioggia verticale, spruzzi sulla superficie del modello','Vertical rain, splashes on the model surface'])
   assert(effectIdeas({brief,count:1,forModel:true}).ideas[0].shot.ambient.relief)
 assert(effectIdeas({brief:'Rain in the background. Do not leave the model dry.',count:1,forModel:true}).ideas[0].shot.set.wet)
 for(const brief of ['Pioggia e neve insieme','rain and snow throughout']){
   const together=effectIdeas({brief,count:1,seed:0}).ideas[0]
   assert.equal(together.id,'snowToRain')
   assert(together.shot.ambient.intensity>0&&together.shot.layers[0].set.intensity>0)
   assert.match(together.why,/insieme/)
 }
 for(const brief of ['piove, fulmine senza ramificazioni','rain, lightning without branches'])
   assert.equal(effectIdeas({brief,count:1}).ideas[0].shot.layers[0].set.branches,0)
 for(const brief of ['disgelo senza vapore','thaw without steam']){
   const thaw=effectIdeas({brief,count:1}).ideas[0]
   assert(!thaw.shot.layers&&thaw.shot.environment==='lightSnow')
   assert.doesNotMatch(thaw.why,/vapore/)
 }
 for(const brief of ['Disgelo senza neve né vapore','Il ghiaccio sul modello si scioglie senza neve né vapore']){
   const base={brief,count:1,signals:['scoreDrive','scorePulse'],seed:0,slowMotion:{}}
   assert.equal(effectIdeas(base).ideas.length,0)
   assert.equal(effectIdeas({...base,forModel:true,surface:'preserve'}).ideas.length,0)
   const bare=effectIdeas({...base,forModel:true,assembly:{}}).ideas[0]
   assert.equal(bare.id,'thaw')
   assert(!bare.shot.environment&&!bare.shot.layers&&!bare.worldTracks&&!bare.shot.slowMotion)
   assert.deepEqual(bare.signals,['scoreDrive'])
   await build({...bare.shot,source,count:4096},true)
   const lone=effectIdeas({...base,forModel:true}).ideas[0]
   const {report}=await compileParticleVideo(home,home,{direction:'cinema',video:{...video,music:{bpm:80,timing}},
     shots:[{...lone.shot,source,count:4096}]})
   assert.deepEqual(report.timeline[0].worlds,['model'])
 }
 assert.equal(effectIdeas({brief:'un anello di fumo',count:1}).ideas[0].shot.environment,'smokeHalo')
 assert.equal(effectIdeas({brief:'fast vortex rings',count:1}).ideas[0].shot.environment,'jetRings')
 const plane=rainWorld.shaderFor([{}, {sphereRadius:0}])
 assert(!plane.includes('rain_sphere')&&!plane.includes('rain_roof'))
 assert.equal(rainWorld.set.roofRadius[0],0)
 assert.equal(rainWorld.shaderFor([{roofDepth:12}]),plane)
 const roofOnly=rainWorld.shaderFor([{roofRadius:230}])
 assert(roofOnly.includes('rain_roof')&&!roofOnly.includes('rain_sphere'))
 assert.equal(rainWorld.shaderFor([{roofRadius:100},{sphereRadius:180},{relief:{}}]),rainWorld.wgsl)
 assert(!rainWorld.shaderFor([{roofRadius:100},{sphereRadius:180}]).includes('rv_relief_sample'))
 const flame=library.flame
 assert(!flame.shaderFor([{}]).includes('flame_wave'))
 assert(flame.shaderFor([{ringRadius:210}]).includes('flame_wave'))
 assert.equal(flame.shaderFor([{ringRadius:100},{}]),flame.wgsl)
 assert.equal(flame.shaderFor([{ringRadius:'210+p'}]),flame.wgsl)
 assert.equal(rainWorld.set.sphereRadius[0],0)
 for(const sphereRadius of [240,'240+60*p']){
  const code=rainWorld.shaderFor([{sphereRadius:0},{sphereRadius}])
  assert(code.includes('rain_sphere')&&!code.includes('rain_roof'))
 }
 assert(rainWorld.wgsl.includes('rain_sphere'))
 await build({environment:'downpour',ambient:{sphereX:50,sphereY:160,sphereZ:-30,sphereRadius:245}})
 for(const k of Object.keys(atmospherePresets)){
  const item=atmospherePresets[k]
  assert(library[item.name])
  for(const key of Object.keys(item.set))assert(Object.hasOwn(library[item.name].set,key),key)
  await build({environment:k})
 }
 for(const effect of Object.keys(surfaceEffects))await build({effect,source,count:4096})
 const localWet={center:[-360,1050,90],radius:1100,wind:[560,-140],speed:1100,gravity:1900,
  from:0,duration:1.5,halfLife:1.75,shelter:{center:[-150,400,0],radius:180,depth:130}}
 const wetRows=compileWetSource(localWet)
 const discRows=compileWetSource({...localWet,shelter:{center:[0,430,0],radius:220}})
 assert.equal(discRows.length,4)
 assert.equal(wetRows.length,5)
 assert.equal(wetRows[3][3],-180)
 assert.equal(wetRows[4][0],130)
 assert.equal(motionRows(0),NR)
 assert.equal(motionRows(0,0,true),NR+6)
 const headers=Array.from({length:motionRows(0,0,true)},()=>[0,0,0,0])
 for(const i of [1,3,5])writeMaterialRows(headers,34+10*i,null,null,0,null,true)
 assert.deepEqual(headers.slice(NR).map(row=>row[3]),[0,2097152,0,2097152,0,2097152])
 await assert.rejects(build({source,set:{coating:'unknown'},count:4096}),/coating/)
 await build({source,set:{coating:'natural',wet:1},count:4096})
 assert(motionRows(32,5)*32<=32768)
 const sheets=Array.from({length:motionRows(32,5)},()=>[0,0,0,0])
 for(let i=0;i<6;i++){
  const rows=i%2?wetRows:discRows
  writeMaterialRows(sheets,34+10*i,rows,null,32)
  const head=sheets[NR+i][3]
  assert(head>=NR+6+i*133+128)
  assert.deepEqual(sheets.slice(head,head+rows.length),rows)
 }
 assert.throws(()=>writeMaterialRows(sheets,94,wetRows,null),/overflow/)
 assert.throws(()=>writeMaterialRows(sheets,34,wetRows,null,33),/overflow/)
 assert(!library.model.shaderFor([{}]).includes('rv_wet_source'))
 assert(library.model.shaderFor([{}, {wetSource:{}}]).includes('rv_wet_source'))
 await build({source,environment:'rain',ambient:{roofRadius:180,roofDepth:130},
  set:{wet:1,wetSource:localWet},count:4096})
 for(const bad of [{radius:0},{from:Infinity},{center:[0,1]},{wind:[0,NaN]},{halfLife:0},{unknown:true},
  {shelter:{radius:200,center:[0,1051,0]}},{shelter:{radius:200,center:[0,0,0],depth:-1}}]){
   await assert.rejects(build({source,set:{wet:1,wetSource:{...localWet,...bad}}}),/wetSource/)
 }
 assert.equal(motionRows(32,6)*32,32000)
 const both=Array.from({length:motionRows(32,6)},()=>[0,0,0,0])
 for(let i=0;i<6;i++){
  const cfg=[1,i,1,.43]
  writeMaterialRows(both,34+10*i,wetRows,cfg,32)
  const slot=both[NR+i][3],j=slot>>10,w=slot&1023
  assert.equal(j,NR+6+(i+1)*134-1)
  assert.equal(w,j-5)
  assert.deepEqual(both[j],cfg)
  assert.deepEqual(both.slice(w,j),wetRows)
 }
 for(const mode of ['rise','weave','shell','shards','coalesce','capillary']){
  await build({source,set:{assembly:{mode,seed:42},assemble:'p',wetSource:localWet,wet:.7},count:4096})
 }
 for(const assembly of [{mode:'bad'},{mode:'weave',seed:-2},{mode:'rise',span:20},{mode:'shell',stagger:.9}])
   await assert.rejects(build({source,set:{assembly},count:4096}),/assembly/)
 const allWorlds=particleCatalog(home,{kind:'environment'}).environment
 for(const [controls,preset] of Object.entries(allWorlds)){
  const result=particleCatalog(null,{controls})
  assert.equal(result.world,preset.name)
  for(const [key,v] of Object.entries(preset.set||{}))assert.deepEqual(result.parameters[key].default,v,controls+'.'+key)
  assert.deepEqual(result.shot,{environment:controls,ambient:{}})
 }
 const metric={frame:{scale:.002},roof:{center:[0,.6,0],width:1,depth:.8},wetSource:{}}
 const metres=particleCatalog(null,{rainMetres:metric})
 const gutter=particleCatalog(null,{rainMetres:{...metric,runoff:1.8}})
 assert.equal(gutter.shot.ambient.runoff,900)
 assert.match(gutter.warnings.join(' '),/direct rain/)
 for(const bad of [{roof:undefined},{runoff:.1},{runoff:20},{sphere:{center:[0,0,0],radius:.12}}])
   assert.throws(()=>particleCatalog(null,{rainMetres:{...metric,runoff:1.8,...bad}}))
 const arcAnchors={from:[-900,0,50],to:[100,0,50],speed:2000,forModel:true,strike:{at:.503,heat:{}}}
 const anchored=particleCatalog(null,{arcAnchors})
 assert.equal(anchored.propagation.delay,.5)
 assert.throws(()=>particleCatalog(null,{arcAnchors,rainMetres:metric}),/alone/)
 assert.equal(metres.shot.ambient.roofRadius,250)
 assert.equal(metres.shot.ambient.roofDepth,200)
 assert.equal(metres.shot.set.wetSource.shelter.depth,200)
 assert.equal(metres.shot.set.wetSource.shelter.center[1],300)
 assert.equal(metres.shot.set.spin,0)
 await build({...metres.shot,source,count:4096})
 const dome=particleCatalog(null,{rainMetres:{frame:{scale:.001,position:[1,0,2],yaw:Math.PI/2},
   sphere:{center:[1.2,.15,2.1],radius:.11},wind:[.23,.14]}})
 assert(Math.abs(dome.shot.ambient.sphereX-100)<1e-8)
 assert(Math.abs(dome.shot.ambient.sphereZ+200)<1e-8)
 assert(Math.abs(dome.shot.ambient.wind-140)<1e-8)
 assert(!dome.shot.set)
 await build(dome.shot)
 for(const bad of [{},{frame:{scale:0}},{frame:{scale:1,roll:1}},{...metric,roof:{...metric.roof,radius:1}}])
   assert.throws(()=>particleCatalog(null,{rainMetres:bad}))
 assert.throws(()=>particleCatalog(null,{rainMetres:metric,ideas:{}}))
 const controls=particleCatalog(null,{controls:'model'})
 assert.equal(controls.parameters.wet.default,0)
 assert.equal(controls.parameters.assemble.default,1)
 for(const set of Object.values(controls.examples))await build({source,set,count:4096})
 const rainPreset=particleCatalog(null,{controls:'shelter'})
 assert.equal(rainPreset.parameters.roofRadius.native,0)
 assert.equal(rainPreset.parameters.roofRadius.default,540)
 rainPreset.parameters.roofRadius.default=-1
 assert.equal(particleCatalog(null,{controls:'shelter'}).parameters.roofRadius.default,540)
 for(const bad of [{controls:'unknown'},{controls:'__proto__'},{controls:'rain',ideas:{}}])assert.throws(()=>particleCatalog(null,bad))
 for(const effect of ['materialize','materializeRise','materializeWeave','materializeShell','materializeShards','materializeDrops','materializeCapillary']){
   const {data}=await compileParticleVideo(home,home,{direction:'cinema',video,shots:[{effect,source,count:4096}]})
   const act=data.acts[0]
   assert.equal(act.world,'model')
   assert.equal(act.set.spin,0)
   assert(act.set.assemble)
   assert(!act.set.turn&&!act.set.tilt&&!act.set.roll&&!act.set.loose)
   assert(!act.camera.turn&&!act.camera.tilt&&!act.camera.roll)
   assert.equal(act.marks?.shape??data.marks?.shape,'pixel')
 }
 const localHeat={center:[-320,0,180],radius:1160,speed:390,from:.25,rise:.36,hold:.55,cooldown:1.28}
 const thermal=compileHeatSource(localHeat)
 assert.equal(thermal.length,3)
 assert.equal(motionRows(32,9)*32,32576)
 const full=Array.from({length:motionRows(32,9)},()=>[0,0,0,0])
 for(let i=0;i<6;i++){
  const config=[3,102+i,.8,.44]
  writeMaterialRows(full,34+10*i,wetRows,config,32,thermal)
  const slot=full[NR+i][3],j=(slot>>10)&1023,w=slot&1023
  assert.equal(slot>>20,1)
  assert.equal(Math.fround(slot),slot)
  assert.equal(w,NR+6+i*137+128)
  assert.deepEqual(full.slice(w,w+5),wetRows)
  assert.deepEqual(full[j],config)
  assert.deepEqual(full.slice(j+1,j+4),thermal)
  writeMaterialRows(full,34+10*i,wetRows,config,32,thermal,true)
  assert.equal(full[NR+i][3],slot+2097152)
  assert.equal(Math.fround(full[NR+i][3]),slot+2097152)
  assert.deepEqual(full.slice(j+1,j+4),thermal)
 }
 const pc={...localHeat,phaseChange:true,track:3}
 assert.equal(compileHeatSource(pc)[2][2],11)
 assert(library.model.shaderFor([{heatSource:pc}]).includes('fn rv_phase_change'))
 assert(!library.model.shaderFor([{heatSource:localHeat}]).includes('fn rv_phase_change'))
 await build({source,set:{heatSource:pc,heat:.31,frost:1,wet:0},count:4096})
 for(const key of ['heat','wet','frost']){
   await assert.rejects(build({source,set:{heatSource:pc,heat:1,[key]:'p'},count:4096}),/phaseChange/)
 }
 assert.throws(()=>compileHeatSource({...pc,phaseChange:1}),/phaseChange/)
 const args={heatSource:localHeat,heat:1,wetSource:localWet,wet:.7,assemble:'p',assembly:{mode:'rise'}}
 await build({source,set:args,count:4096})
 for(const bad of [{speed:0},{from:NaN},{radius:-1},{center:[0]},{pulse:.9},{cooldown:0},{track:5}])
  await assert.rejects(build({source,set:{...args,heatSource:bad},count:4096}),/heatSource/)
 const controlled=id=>particleCatalog(null,{controls:id})
 assert.equal(controlled('dustPress').localBounds.contained,true)
 assert.equal(controlled('dustPress').localBounds.depth,45)
 assert.equal(controlled('model').examples.vapor.heatSource.vapor,.18)
 assert.equal(controlled('shelter').examples.runoff.ambient.runoff,900)
 assert.equal(controlled('embers').examples.sparksOnly.ambient.sparksOnly,1)
 assert.equal(particleCatalog(null,controlled('discharge').anchorRequest).shot.strikeTiming,'arrival')
 const directFlame=particleCatalog(null,{controls:'torch'}).examples.flameHeat
 await build({...directFlame,source,count:4096})
 for(const brief of ['getto ad arco con onde','Fontana con onde','Cascata nel bacino con increspature','Jet with waves on a pool']){
   for(const forModel of [false,true]){
     const q=effectIdeas({brief,forModel,count:1,signals:['scoreDrums','scoreMusic'],seed:0}).ideas[0]
     assert.equal(q.id,'jet')
     assert.equal(q.shot.layers[0].set.jetLink,1)
     assert.equal(q.shot.ambient.floorY,q.shot.layers[0].set.floorY)
     assert.deepEqual(q.worldTracks,{kick:'scoreDrums'})
     assert.equal(q.signals.length,0)
     assert.deepEqual(q.requiredSignals,['scoreDrums'])
     await build(forModel?{...q.shot,source,count:4096}:q.shot)
   }
 }
 assert(!effectIdeas({brief:'Fontana senza onde',count:1}).ideas[0].shot.layers)
 // Changing the grain seed alone can leave a fixed-view jet almost identical.
 for(const forModel of [false,true]){
   const seen=[],profiles=[]
   for(let j=0;j<20;j++){
     const {ideas}=effectIdeas({count:10,seconds:10,forModel,seed:19,recent:seen.slice(-64).reverse()})
     seen.push(...ideas.map(q=>q.id))
     for(const q of ideas)if(q.id==='jet')profiles.push(q.shot.environment)
   }
   assert.deepEqual(new Set(profiles),new Set(['aqueductJet','fanFountain','weirSheet']))
   assert.notEqual(profiles[1],profiles[2])
 }
 for(const [brief,expected] of [['Getto ad arco','aqueductJet'],['Fontana a ventaglio','fanFountain'],['Cascata','weirSheet']])
   for(const seed of [0,1,2])assert.equal(effectIdeas({brief,count:1,seed}).ideas[0].shot.environment,expected)
 const heatRequest={brief:'La fiamma a sinistra scioglie la brina sul modello',forModel:true,count:1,seed:0}
 for(const side of ['left','right','center']){
   const {shot}=effectIdeas({...heatRequest,flameHeat:{side,inertia:.46}}).ideas[0]
   assert.equal(Math.sign(shot.ambient.x),side==='left'?-1:side==='right'?1:0)
   assert.equal(shot.set.frost,1)
   const {report}=await build({...shot,source,count:4096})
   assert.deepEqual(report.timeline[0].flameHeat,[{layer:0,emitter:1,inertia:.46,phaseChange:true}])
 }
 for(const bad of [{side:'up'},{inertia:0},{power:2},{phaseChange:1},{watts:360},null])
   assert.throws(()=>effectIdeas({...heatRequest,flameHeat:bad}),/flameHeat|heatSource\.flame|phaseChange/)
 const therm=effectIdeas({...heatRequest,brief:'Fire melts the ice on the model'}).ideas[0].shot
 assert.equal(therm.set.heatSource.flame,true)
 for(const bad of [{assembly:{}},{surface:'preserve'},{surface:'dry'},{states:{frost:'off'}},{states:{heat:'off'}}])
   assert.throws(()=>effectIdeas({...heatRequest,...bad}),/flameHeat/)
 const waterfall=effectIdeas({brief:'cascata senza spruzzi e senza schiuma',count:1}).ideas[0].shot
 assert.equal(waterfall.environment,'weirSheet')
 assert.equal(waterfall.ambient.foam,0)
 assert.equal(waterfall.ambient.splash,0)
 assert(particleCatalog(null,{controls:'aqueductJet'}).localBounds.lifetime>1)
 const calls=[]
 for(const [id,brief] of Object.entries(map)){
  for(const forModel of [false,true])for(const list of [[],signals]){
   const ideas={brief,forModel,seed:39,count:1,signals:list}
   const r=particleCatalog(home,{ideas}),q=r.ideas[0]
   assert.equal(q.id,id)
   assert.deepEqual(r,effectIdeas(ideas))
   if(list.length)assert(q.signals.length)
   else assert.deepEqual(q.signals,[])
   const {report}=await build(forModel?{...q.shot,source,count:8192}:q.shot,list.length)
   assert.equal(report.frames,180)
   assert(!report.warnings.some(x=>x.includes('missing music input')))
   calls.push(id)
  }
 }
 for(const [id,brief] of Object.entries(map)){
  const a=effectIdeas({brief,count:1,camera:'guided',seconds:6,radius:480,seed:77}).ideas[0]
  assert.equal(a.id,id)
  assert(a.shot.curves?.length)
  assert(a.shot.curves.every(c=>c.easing==='c2'&&c.time==='p'&&c.target.startsWith('camera.')))
  await build(a.shot)
 }
 for(const brief of ['Non muovere la camera mentre piove','no camera motion during rain','pioggia con camera fissa']){
  const a=effectIdeas({brief,camera:'guided',seed:1}).ideas[0]
  assert.equal(a.id,'downpour')
  assert.equal(a.shot.curves,undefined)
 }
 const slide=effectIdeas({brief:'Pioggia con movimento laterale della camera',seed:0}).ideas[0]
 assert.equal(slide.id,'downpour')
 assert.deepEqual(slide.shot.curves.map(c=>c.target),['camera.x'])
 assert.equal(effectIdeas({brief:'sotto un ombrello',seed:0}).ideas[0].shot.ambient.roofDepth,0)
 for(let seed=0;seed<12;seed++)assert.equal(effectIdeas({seed,count:6}).ideas.filter(a=>a.shot.curves).length,2)
 for(const bad of [{seconds:0},{radius:-1},{camera:'free'}])assert.throws(()=>effectIdeas(bad))
 for(const [brief,id,absent] of [
  ['Neve senza brina','blizzard','frost'],['Snow, no ice on the model','blizzard','frost'],
  ['Fiamme senza scaldare il modello','wildfire','heat'],['Rain without getting it wet','downpour','wet'],
  ['Pioggia ma il modello non deve bagnarsi','downpour','wet'],['Ferrofluido senza ricomporre il modello','ferrofluid','assemble']]){
   const q=effectIdeas({brief,count:1,seed:1,forModel:true}).ideas[0]
   assert.equal(q.id,id)
   assert(!(absent in q.shot.set))
 }
 for(const brief of ['Pioggia fuori fuoco','Pioggia senza carrellata laterale','Pioggia e camera in diagonale']){
   assert.equal(effectIdeas({brief,count:1,seed:1}).ideas[0].id,'downpour')
 }
 const idea=(brief,forModel=true)=>effectIdeas({brief,forModel,seed:1,count:1}).ideas[0]
 const wetCloth=idea('Tessuto sotto la pioggia senza spruzzi')
 assert.equal(idea('Pioggia in primo piano').shot.set.coating,'macro')
 assert.equal(idea('Pioggia in primo piano senza bagnare il modello').shot.set.coating,undefined)
 assert.equal(idea('Pioggia').shot.set.coating,undefined)
 assert.equal(wetCloth.id,'fabric')
 assert.equal(wetCloth.shot.layers[0].environment,'downpour')
 assert.equal(wetCloth.shot.layers[0].set.splash,0)
 await build({...wetCloth.shot,source,count:4096,slowMotion:{}})
 const frost=idea('The crystal melts, keep frost on the model')
 assert.equal(frost.shot.set.frost,1)
 assert(frost.shot.ambient.clock.includes('-t'))
 const growth=idea('Il cristallo cresce mentre si scioglie la brina sul modello')
 assert.equal(growth.shot.ambient.clock,undefined)
 assert.equal(fn(growth.shot.set.frost,['p'])(1),0)
 assert.equal(idea('Una goccia ogni due secondi, senza spruzzi').shot.environment,'singleDrop')
 const fixed=idea('Tessuto senza vento né impulsi musicali')
 assert.equal(fixed.shot.ambient.pulse,0)
 assert(!fixed.worldMotion)
 const recentViews=[]
 let moves=0
 for(let n=0;n<27;n++){
   const next=effectIdeas({recent:recentViews,seed:0,count:1}).ideas[0]
   if(next.shot.curves)moves++
   recentViews.unshift(next.id)
 }
 assert.equal(moves,9)
 const forming={forModel:true,seed:4,count:5,assembly:{from:.6,to:.9}}
 const shapes=effectIdeas(forming).ideas
 assert.equal(new Set(shapes.map(x=>x.shot.set.assembly.mode)).size,5)
 for(const {shot} of shapes){
   const wave=fn(shot.set.assemble,['p'])
   assert.equal(wave(0),0)
   assert.equal(wave(.6),0)
   assert(Math.abs(wave(.75)-.5)<1e-10)
   assert.equal(wave(.95),1)
   await build({...shot,source,count:4096})
 }
 const accent={brief:'Outro, solo il modello',forModel:true,seed:53,count:1,
   signals:['attackFlux'],cue:{prefer:'attackFlux',window:.4},assembly:{to:.85,onCue:true}}
 const landed=effectIdeas(accent).ideas[0]
 assert.equal(landed.shot.cue.at,.85)
 assert.deepEqual(landed.framePeaks,['attackFlux'])
 const singlePeak={fps:60,values:Array.from({length:421},(_,i)=>+(i===307))}
 const eventScore={signals:{attackFlux:singlePeak},hits:{}}
 for(const rate of [12,24,25,30,50,60]){
   const music={bpm:80,timing:eventScore,start:.137,framePeaks:landed.framePeaks}
   const {report}=await compileParticleVideo(home,home,{direction:'manual',video:{...video,music,fps:rate},
     shots:[{...landed.shot,source,count:4096}]})
   const t=report.timeline[0]
   assert.equal(t.cue,'attackFlux')
   assert.equal(t.frame,Math.floor((307/60-.137)*rate))
   const cue=planCue({...eventScore,from:0,to:6,fps:rate,start:.137,framePeaks:music.framePeaks,cue:landed.shot.cue})
   const evalProgress=fn(landed.shot.set.assemble,['p'])
   assert(evalProgress(cue.progress(t.at-1/rate))<1)
   assert(evalProgress(cue.progress(t.at))>1-1e-10)
 }
 for(const bad of [{cue:undefined},{cue:{at:.7}},{assembly:{onCue:true,to:1}},{assembly:{onCue:'yes'}}])
   assert.throws(()=>effectIdeas({...accent,...bad}),/assembly.onCue/)
 for(const id of ['smoke','wildfire','quench','steam','fireRing']){
   const pick=extra=>effectIdeas({brief:id+' '+extra,count:1,forModel:false,seed:0}).ideas[0].shot.ambient
   const warm=pick(''),cold=pick('dal buio')
   const initial=s=>id==='fireRing'?-(s.frontStart??0):fn(s.intensity,['p'])(0)
   assert(initial(warm)>0,id)
   assert.equal(Math.abs(initial(cold)),0,id)
 }
 for(const options of [
   {brief:'Pioggia che colpisce il modello mentre la fiamma scalda solo il lato sinistro'},
   {brief:'Rain hits the model, with local heat from the fire',surface:'dry'},
   {brief:'Pioggia che colpisce il modello con calore localizzato a destra, poi spegne il fuoco'},
   {relief:{resolution:64},flameHeat:{side:'right'}},
 ]){
   const q=effectIdeas({forModel:true,count:1,seed:3,...options}).ideas[0]
   assert(q.shot.set.heatSource.flame)
   assert(!q.shot.ambient.relief&&q.shot.layers[0].set.relief)
   assert.equal(q.shot.layers[0].set.windZ,0)
   assert.equal(Boolean(q.shot.set.wet),options.surface!=='dry')
   const {report}=await build({...q.shot,source,count:4096})
   assert.deepEqual(report.timeline[0].worlds,['model','flame','rain'])
 }
 assert.throws(()=>effectIdeas({...heatRequest,relief:{}}),/phaseChange/)
 const chosenDrive={brief:'Fontana con onde',seed:82,count:1,signals:['scoreVoice','scoreDrums','scoreBass','attackFlux','lowEnergy','energy']}
 assert.deepEqual(effectIdeas({...chosenDrive,drive:'scoreVoice'}).ideas[0].worldTracks,{kick:'scoreVoice'})
 assert.deepEqual(effectIdeas({...chosenDrive,signals:['lowEnergy','energy']}).ideas[0].worldTracks,{kick:'lowEnergy'})
 assert.deepEqual(effectIdeas({...chosenDrive,brief:'ferrofluido con due poli',drive:'scoreVoice'}).ideas[0].worldTracks,{bass:'scoreVoice'})
 for(const drive of ['missing','attackFlux',true,1,null,[]])assert.throws(()=>effectIdeas({...chosenDrive,drive}),/drive/)
 assert.throws(()=>effectIdeas({...chosenDrive,brief:'Tessuto senza impulsi',drive:'scoreVoice'}),/drive/)
 assert.throws(()=>effectIdeas({...chosenDrive,brief:'Ricomponi il modello senza ambiente',forModel:true,drive:'scoreVoice'}),/drive/)
 for(const drive of ['Voce 1','sin','t','0p','a'.repeat(32)])assert.throws(()=>effectIdeas({...chosenDrive,drive,signals:[drive]}),/drive/)
 const twoPoles={brief:'Ferrofluido con due poli',count:1,seed:0,signals:['bass']}
 assert.deepEqual(effectIdeas(twoPoles).ideas[0].requiredSignals,['bass'])
 assert.deepEqual(effectIdeas({...twoPoles,signals:['scoreVoice','bass'],drive:'scoreVoice'}).ideas[0].requiredSignals,['scoreVoice'])
 const musicBrief={...chosenDrive,brief:'Corde',signals:['scoreMusic','voceAlta','scoreVoice'],drive:'voceAlta',
   cue:{prefer:'scoreVoice',at:.5}}
 const [joined]=effectIdeas(musicBrief).ideas
 assert.deepEqual(joined.requiredSignals,['scoreMusic','voceAlta','scoreVoice'])
 const reduced={...timing,signals:Object.fromEntries(joined.requiredSignals.map(k=>[k,timing.signals[k]??timing.signals.scoreDrums]))}
 const replay=await compileParticleVideo(home,home,{video:{...video,music:{timing:reduced,
   worldTracks:joined.worldTracks,worldMotion:joined.worldMotion}},shots:[joined.shot]})
 assert.equal(replay.report.timeline[0].cue,'scoreVoice')
 assert.equal(replay.report.timeline[0].frame,90)
 const cli=(flag,val)=>JSON.parse(execFileSync(process.execPath,[path.join(root,'visions.js'),'catalog',flag,val],
   {encoding:'utf8',env:{...process.env,VISIONS_HOME:home}}))
 assert.deepEqual(cli('--ideas',JSON.stringify(musicBrief)),JSON.parse(JSON.stringify(effectIdeas(musicBrief))))
 assert.equal(cli('--controls','rain').world,'rain')
 const byIndex=[]
 for(let index=0;index<18;index++){
   const series={index}
   const group=effectIdeas({brief:'OutRo senza rotazione',forModel:true,count:1,seed:42+index,assembly:{series}}).ideas[0]
   const {shot}=group
   assert.equal(group.id,'surface')
   assert(!shot.environment&&shot.autoVeil===false)
   assert.equal(shot.set.spin,0)
   assert.equal(shot.set.dust,0)
   assert(!shot.curves&&shot.motion.turn===0&&shot.motion.tilt===0)
   assert(!Object.hasOwn(shot.set.assembly,'series'))
   const f=fn(shot.set.assemble,['p'])
   assert.equal(f(.6),0)
   assert.equal(f(1),1)
   byIndex.push(shot.set.assembly.mode)
   if(index%3)assert.equal(byIndex[index],byIndex[index-1])
   if(index%3===0)await build({...shot,source,count:4096})
   const more=effectIdeas({...forming,seed:index,assembly:{series}}).ideas
   assert(more.every(q=>q.shot.set.assembly.mode===byIndex[index]))
 }
 assert.equal(new Set(byIndex).size,6)
 for(const series of [null,{},[],{index:-1},{index:.1},{index:0,every:0},{index:2,every:65},{index:2,other:2}]){
   assert.throws(()=>effectIdeas({...forming,assembly:{series}}),/assembly.series/)
 }
 assert.throws(()=>effectIdeas({...forming,assembly:{series:{index:1},mode:'weave'}}),/assembly.series/)
 const last=idea('Alla fine ricomponi il modello dalle gocce')
 assert.equal(last.shot.set.assembly.mode,'coalesce')
 const throat=idea('Alla fine ricomponi il modello dalle gocce con tensione superficiale')
 assert.equal(throat.shot.set.assembly.mode,'capillary')
 const waterShader=library.model.shaderFor([{assembly:{mode:'capillary'}},{assembly:{mode:'shards'}},{assembly:{mode:'coalesce'}}])
 assert(waterShader.includes('rv_capillary')&&!drops.includes('rv_capillary'))
 assert(waterShader.indexOf('if(cfg.x>5.5)')<waterShader.indexOf('if(cfg.x>4.5)'))
 for(const brief of ['scintille al vento','faville trascinate dal vento','hot sparks in the wind','windblown sparks']){
   const hot=idea(brief)
   assert.equal(hot.id,'embers')
   assert.equal(hot.shot.ambient.emberDrag,.28)
   assert(hot.shot.ambient.wind>=170)
 }
 assert.equal(idea('Scintille senza vento').shot.ambient.wind,0)
 assert.equal(idea('Braci senza scintille').shot.ambient.sparks,0)
 assert.equal(idea('Scintille elettriche').id,'discharge')
 assert.equal(idea('Un anello di fuoco con faville').shot.ambient.emberDrag,.23)
 const imprint=idea('Impronta permanente nella polvere che scivola')
 assert.equal(imprint.id,'dust')
 assert.equal(imprint.shot.environment,'dustPress')
 assert.equal(imprint.shot.ambient.pressMemory,1)
 assert.equal(Math.abs(imprint.shot.ambient.pressSlipX),25)
 assert.equal(imprint.worldMotion,undefined)
 assert.equal(idea('impronta sulla sabbia che si riassorbe').shot.ambient.pressMemory,0)
 assert.equal(idea('press the dust').shot.environment,'dustPress')
 assert.notEqual(idea('Una raffica di polvere, nessuna impronta').shot.environment,'dustPress')
 for(const brief of ['carrellata orbitale sulla polvere','orbital tracking shot of dust']){
   const moving=idea(brief)
   assert.equal(moving.id,'dust')
   assert(moving.shot.curves?.length>0)
 }
 assert(!idea('Sabbia senza carrellata orbitale').shot.curves)
 for(const brief of ['Pioggia che sgocciola dalla tettoia','L’ombrello sgocciola','Roof runoff','Water drips off an umbrella','Pioggia che scorre sul tetto e cade dal bordo']){
   const q=effectIdeas({brief,count:1,seed:7,signals:['energy']}).ideas[0]
   assert.equal(q.shot.environment,'shelter')
   assert.equal(q.shot.ambient.runoff,900)
   assert.match(q.shot.ambient.light,/energy/)
   assert.equal(q.shot.ambient.intensity,undefined)
   assert.equal(q.shot.ambient.roofDepth,/ombrello|umbrella/.test(brief)?0:520)
   const {data}=await compileParticleVideo(home,home,{video:{...video,music:{bpm:80,timing}},shots:[q.shot]})
   assert.equal(data.acts.length,1)
 }
 assert.equal(idea('Pioggia con tettoia senza sgocciolare').shot.ambient.runoff,undefined)
 for(const brief of ['Vapore che sale dal modello bagnato','Steam rises from a wet surface']){
   const q=effectIdeas({brief,count:1,seed:8,forModel:true,signals:['scoreDrive']}).ideas[0]
   assert.equal(q.id,'surface')
   assert.equal(q.shot.environment,undefined)
   assert.equal(q.shot.set.wet,1)
   assert.equal(q.shot.set.heat,1)
   assert.equal(q.shot.set.heatSource.vapor,.18)
   assert.match(q.shot.set.bright,/scoreDrive/)
   assert.doesNotMatch(q.why,/resta bagnata/)
   await compileParticleVideo(home,home,{video:{...video,music:{bpm:80,timing}},shots:[{...q.shot,source,count:4096}]})
 }
 assert.equal(idea('Vapore sullo sfondo, modello bagnato').id,'steam')
 assert.equal(effectIdeas({forModel:true,vapor:.14,count:1}).ideas[0].shot.set.heatSource.vapor,.14)
 for(const extra of [{forModel:false},{surface:'preserve'},{surface:'dry'},{assembly:{}},{vapor:.26},
   {states:{wet:'off'}},{brief:'senza vapore'},{brief:'senza calore'},{relief:{}},{flameHeat:{}}])
   assert.throws(()=>effectIdeas({forModel:true,vapor:.18,...extra}),/vapor|flameHeat/)
 for(const brief of ['Pioggia di scintille senza fuoco','Sparks, no fire','Solo scintille','Scintille al vento ma senza fuoco']){
   const q=idea(brief)
   assert(q.shot.ambient.sparksOnly===1&&!q.shot.layers)
   assert(!q.shot.set.heat)
 }
 for(const brief of ['No orbital camera shot of roof runoff','No orbital tracking shot of roof runoff']){
   const q=idea(brief)
   assert(q.shot.ambient.runoff===900&&!q.shot.curves)
 }
 for(const brief of ['Scintille al vento senza reazione al suono','Sparks in wind, no audio reaction']){
   const q=effectIdeas({brief,count:1,signals}).ideas[0]
   assert(!q.worldTracks&&!q.signals.length&&q.shot.ambient.beat===0)
 }
 assert.equal(idea('Pioggia senza sgocciolamento sotto il tetto').shot.environment,'shelter')
 assert.equal(idea('Tettoia che sgocciola, il modello già bagnato si asciuga').shot.ambient.runoff,900)
 assert.equal(idea('Impression in the dust that fades away').shot.ambient.pressMemory,0)
 const pair=idea('Vapore da modello bagnato con scintille al vento')
 assert.equal(pair.shot.ambient.sparksOnly,1)
 assert.equal(pair.shot.set.heatSource.vapor,.18)
 assert.equal(idea('A rain of sparks').id,'embers')
 for(const brief of ['Una corda intrecciata','Una corda','A string','Pluck one string'])assert.equal(idea(brief).shot.environment,'braidString')
 for(const brief of ['Corde','Strings','Le corde della chitarra'])assert.equal(idea(brief).id,'strings')
 for(const brief of ['Pioggia sulle corde vocali','Rain and string theory'])assert.equal(idea(brief).id,'downpour')
 assert.equal(idea('Fan of vibrating strings').shot.environment,'fanStrings')
 assert.equal(idea('Arpa di particelle').shot.environment,'harpStrings')
 assert.equal(idea('Onda di pendoli').shot.environment,'wavePendulums')
 assert.equal(idea('A pendulum wave').shot.ambient.lanes,undefined)
 for(const brief of ['Pendoli senza musica','Pendulums without music']){
   const free=effectIdeas({brief,signals,count:1}).ideas[0]
   assert.equal(free.shot.ambient.pulse,0)
   assert.deepEqual(free.requiredSignals,[])
 }
 assert.equal(idea('Pendoli a specchio').shot.environment,'mirrorPendulums')
 assert.equal(idea('Pendulums in unison').shot.environment,'bellPendulums')
 for(const brief of ['Un pendolo','A single pendulum'])assert.equal(idea(brief).shot.ambient.lanes,1)
 for(const brief of ['Corde','Strings'])assert.notEqual(idea(brief).shot.environment,'braidString')
 assert.equal(idea('Pendoli senza impulsi').shot.ambient.pulse,0)
 assert.equal(idea('Pendoli solo con la musica').shot.ambient.idle,0)
 assert.equal(controlled('bellPendulums').localBounds.lanes.length,5)
 assert.equal(idea('Harp, score only').shot.ambient.idle,0)
 for(const move of ['Dolly in','Dolly out','Orbital tracking shot','Truck right']){
   const q=idea(move+' on an imprint in the dust',false)
   assert.equal(q.shot.environment,'dustPress')
   assert(q.shot.motion.tilt>=26)
   assert(q.shot.curves?.length>0)
 }
 assert.equal(idea('Caustiche a bande').shot.environment,'lightBands')
 assert.equal(idea('Underwater light, broad waves').shot.environment,'broadLight')
 assert.equal(idea('Caustiche incrociate, solo il fondale').shot.ambient.skin,0)
 const powder=idea('Polvere di gesso che si deposita senza vento')
 assert.equal(powder.shot.environment,'chalkDust')
 assert.equal(powder.shot.ambient.wind,0)
 assert.equal(powder.shot.ambient.curl,0)
 assert.equal(powder.shot.ambient.passes,1)
 assert.equal(idea('Due raffiche di polvere').shot.ambient.passes,2)
 assert.equal(idea('Polvere che ritorna alla posizione di partenza').shot.ambient.passes,2)
 const spray=idea('Polvere sotto la pioggia senza che si bagni il modello')
 assert.equal(spray.id,'dust')
 assert.equal(spray.shot.layers[0].environment,'downpour')
 assert.equal(spray.shot.set.wet,undefined)
 assert.equal(idea('Togli la polvere e fai roteare i detriti attorno al soggetto').id,'orbital')
 const round=idea('Terra in orbita circolare')
 assert.equal(round.id,'orbital')
 assert.equal(round.shot.ambient.eccentricity,0)
 const belt=idea('Comete in orbita senza scia')
 assert.equal(belt.shot.environment,'cometPaths')
 assert.equal(belt.shot.ambient.trail,0)
 assert(particleCatalog(null,{controls:'cometPaths'}).localBounds.clearRadius>0)
 assert.equal(idea('Orbita di camera mentre piove').id,'downpour')
 assert.equal(fn(last.shot.set.assemble,['p'])(.5),0)
 for(const bad of [{forModel:false},{assembly:[]},{assembly:{from:.8,to:.5}},{assembly:{from:-1}},
   {assembly:{mode:'unknown'}},{assembly:{seed:-1}},{assembly:{stagger:2}},{surface:'preserve'},
   {states:{assemble:'off'}},{states:{assemble:'hold'}}])
   assert.throws(()=>effectIdeas({...forming,...bad}),/assembly/i)
 assert.equal(idea('Fai piovere senza movimento laterale della camera').shot.curves,undefined)
 assert.equal(idea('Fiamme con movimento circolare della camera').id,'wildfire')
 assert.equal(idea('Pioggia sulla tettoia senza ombrello').shot.ambient.roofDepth,520)
 assert.equal(idea('Rain but keep the original material').shot.material,'original')
 assert.equal(idea('Ferrofluido con due poli senza impulso').shot.environment,'magneticPair')
 assert.equal(idea('Bolle piccole, niente macro').shot.environment,'effervescence')
 assert.equal(idea('Grandi bolle senza bollicine').shot.environment,'bubbleClose')
 assert.equal(idea('Fiamme senza fumo e scintille').shot.ambient.smoke,0)
 assert.equal(idea('Fiamme senza fumo e scintille').shot.ambient.sparks,0)
 const linked=effectIdeas({brief:'Onde concentriche nella pioggia',signals,seed:27,count:1}).ideas[0]
 assert.equal(linked.id,'rainBasin')
 const a=linked.shot.ambient,b=linked.shot.layers[0].set
 for(const k of ['seed','speed','height','floorY','gravity','width','depth','intensity'])assert.equal(a[k],b[k])
 assert.equal(typeof a.light,'string')
 assert.equal(typeof b.light,'string')
 assert.equal(idea('Onde concentriche senza pioggia').id,'ripples')
 assert.equal(idea('Pioggia sullo stagno sotto la tettoia').id,'shelter')
 for(const brief of ['Piove sullo stagno, il modello è al riparo','Rain on a pond, keep the model under cover']){
   const list=effectIdeas({brief,count:6,forModel:true,seed:0}).ideas
   assert.equal(list[0].id,'shelter')
   assert(list.every(q=>q.id!=='rainBasin'&&!q.shot.set.wet))
 }
 for(const brief of ['Fai piovere ma senza bagnare il modello','Rain in a puddle, keep the model dry']){
   for(const forModel of [true,false]){
     const q=idea(brief,forModel)
     assert.equal(q.id,brief.startsWith('Rain')?'rainBasin':'downpour')
     assert(!q.shot.set?.wet&&!q.why.includes('si bagna'))
     if(!forModel)assert.doesNotMatch(q.why,/superficie resta|modello/)
   }
 }
 for(const seed of [0,1,2]){
   const first=brief=>effectIdeas({brief,count:1,seed}).ideas[0].shot
   const still=first('Foglie che cadono senza vento')
   assert.equal(still.environment,'leafBreeze')
   for(const k of ['wind','gust','vortex','pulse'])assert.equal(still.ambient[k],0)
   assert.equal(first('Autumn leaves, no vortex').ambient.vortex,0)
   const sand=first('Sabbia nella clessidra, niente spirali né frane')
   assert.equal(sand.environment,'fineSand')
   assert.equal(sand.ambient.twist,0)
   assert.equal(sand.ambient.avalanche,0)
   const bare=first('Pioggia senza increspature né schizzi')
   assert.equal(bare.ambient.rings,0)
   assert.equal(bare.ambient.splash,0)
   const drop=first('Una goccia sullo stagno ogni due secondi, senza schizzi')
   assert.equal(drop.environment,'singleDrop')
   assert.equal(drop.ambient.interval,2)
   assert.equal(drop.ambient.splash,0)
   assert(drop.ambient.dropLight>0)
   assert.notEqual(first('Pond ripples, no double impacts').environment,'wavePair')
   assert.equal(first('Two drops on the pond every three seconds').ambient.interval,3)
 }
 const pool=library.ripples
 assert(!pool.shaderFor([{}]).includes('$interval'))
 assert(pool.shaderFor([{interval:2}]).includes('$interval'))
 assert(pool.shaderFor([{dropLight:0}]).includes('$dropLight'))
 assert(pool.shaderFor([{}],{slow:true}).includes('rv_score_time'))
 await build(idea('Una goccia sullo stagno ogni due secondi senza spruzzi',false).shot)
 for(const change of [{roofRadius:1},{sphereRadius:1},{seed:92},{floorY:-480},{scale:2},{speed:'550+p'}]){
   const bad=structuredClone(linked.shot)
   Object.assign(bad.layers[0].set,change)
   await assert.rejects(build(bad,true),/rainLink/)
 }
 await assert.rejects(build({environment:'ripples',ambient:{rainLink:1}}),/rainLink/)
 const calm=idea('Pioggia senza vento').shot.ambient
 assert.equal(calm.wind,0)
 assert.equal(calm.windZ,0)
 for(const model of [true,false]){
   const both=idea('Il fuoco non si spegne con la pioggia',model)
   assert.equal(both.shot.layers[0].environment,'downpour')
   assert(fn(both.shot.ambient.intensity,['p'])(1)>.5)
   assert(fn(both.shot.layers[0].set.intensity,['p'])(1)>.5)
   assert.match(both.why,/rimane acceso/)
   await build(model?{...both.shot,source,count:4096}:both.shot)
 }
 for(const [brief,id,absent] of [
   ['Non bagnare il modello mentre piove','downpour','wet'],
   ['Do not get the model wet while it rains','downpour','wet'],
   ['Rain without droplets on the subject','downpour','wet'],
   ['Snow outside but no snow on the model','blizzard','frost'],
   ['La neve diventa pioggia senza ghiaccio sul modello','snowToRain','frost'],
   ['Pioggia e fulmini, niente pioggia sul modello','thunderstorm','wet']]){
   const q=idea(brief)
   assert.equal(q.id,id)
   assert(!Object.hasOwn(q.shot.set,absent))
   assert.equal(q.shot.mark,'pixel')
 }
 for(const brief of ['Piove senza spegnere la fiamma',"Don't let the fire go out in the rain",'Il fuoco resta acceso sotto la pioggia']){
   const q=idea(brief)
   assert.equal(q.id,'wildfire')
   assert.equal(q.shot.layers[0].environment,'downpour')
 }
 const many=effectIdeas({brief:'Piove ma il fuoco non si spegne, niente neve né fulmini',seed:0,count:6}).ideas
 assert.equal(many[0].id,'wildfire')
 assert(!many.some(({id})=>['quench','discharge','ignition','snowToRain','blizzard','thaw','thunderstorm'].includes(id)))
 const shelteredStorm=idea('Temporale con fulmini, oggetto al riparo sotto una tettoia')
 assert(shelteredStorm.shot.ambient.roofRadius>0)
 assert.equal(shelteredStorm.shot.set.wet,undefined)
 assert.match(shelteredStorm.why,/riparo/)
 const drying=idea('Let the model dry as it rains')
 assert.match(drying.why,/si asciuga/)
 assert.equal(fn(drying.shot.set.wet,['p'])(1),0)
 const cold=idea('Rain and melting frost on the object')
 assert.match(cold.why,/brina si ritira/)
 assert.equal(fn(cold.shot.set.frost,['p'])(0),1)
 const directed=effectIdeas({brief:'pioggia',forModel:true,states:{wet:'off',heat:'rise',assemble:'fall',frost:'hold'},seed:0}).ideas[0]
 assert.equal(directed.shot.set.wet,undefined)
 assert.match(directed.why,/resta|rimane/)
 assert.match(directed.why,/si separano/)
 assert.equal(fn(directed.shot.set.assemble,['p'])(1),0)
 await build({...directed.shot,source,count:4096})
 for(const bad of [{states:{wet:'fall'}},{forModel:true,states:{hot:'off'}},{forModel:true,states:{heat:'bad'}},
   {forModel:true,surface:'dry',states:{wet:'rise'}},{forModel:true,surface:'preserve',states:{heat:'hold'}}])
   assert.throws(()=>effectIdeas(bad),/states/)
 const flow={count:1,forModel:true,seed:3,wetFlow:'gravity'}
 for(const request of [flow,{...flow,states:{wet:'fall'}},{...flow,brief:'Pioggia sul modello',relief:{resolution:64}},
   {brief:'Gocce che scendono sulla superficie',forModel:true},
   {brief:'Water running down the model',forModel:true}]){
   const p=effectIdeas(request).ideas[0]
   assert.equal(p.shot.set.wetFlow,'gravity')
   assert.ok(p.shot.set.wet)
   assert.match(p.why,/pendenza/)
   await build({...p.shot,source,count:4096})
 }
 for(const change of [{wetFlow:null},{wetFlow:false},{wetFlow:'local'},{surface:'preserve'},{surface:'dry'},
   {forModel:false},{brief:'Modello in movimento'},{assembly:{mode:'rise'}},{states:{wet:'off'}}])
   assert.throws(()=>effectIdeas({...flow,...change}),/wetFlow/)
 assert.equal(idea('Pioggia senza colature di acqua sul modello').shot.set.wetFlow,undefined)
 for(const brief of ['Le gocce scendono sulla superficie','Fai scendere le gocce sul corpo','Water running down the model']){
   assert.equal(idea(brief).shot.set.wetFlow,'gravity')
   assert.equal(idea(brief,false),undefined)
 }
 assert.equal(idea('Colature di acqua sulla superficie asciutta'),undefined)
 const freeMist=effectIdeas({count:10,forModel:true,seed:1,recent:Object.keys(map).filter(k=>k!=='steam')}).ideas[0]
 assert.equal(freeMist.id,'steam')
 assert(fn(freeMist.shot.ambient.intensity,['p'])(0)>0)
 assert.equal(fn(idea('Vapore dal buio').shot.ambient.intensity,['p'])(0),0)
 const protectedBrief='Fai piovere ma senza bagnare il modello'
 for(const brief of [protectedBrief,'Pioggia con superficie asciutta','Make it rain but keep the model dry']){
  const idea=effectIdeas({brief,count:1,forModel:true,seed:0}).ideas[0]
  assert.equal(idea.id,'downpour')
  assert.equal(idea.shot.set.wet,undefined)
  assert.match(idea.why,/asciutta/)
  assert.doesNotMatch(idea.why,/si bagna|bagna la/)
 }
 const sheltered=effectIdeas({...setup,surface:'preserve'}).ideas[0]
 assert.deepEqual(sheltered.shot.set,{spin:0,dust:0})
 assert.equal(sheltered.shot.layers[0].environment,'downpour')
 const air=effectIdeas({brief:protectedBrief,seed:0,count:1}).ideas[0]
 assert(!air.shot.set)
 assert.doesNotMatch(air.why,/superficie|bagna|modello/)
 assert(effectIdeas({brief:'pioggia',forModel:true,count:1}).ideas[0].shot.set.wet)
 assert.throws(()=>effectIdeas({surface:'unknown'}),/surface/)
 const q=effectIdeas(setup).ideas[0]
 assert.deepEqual(q.signals,['scoreDrums','attackFlux'])
 assert.deepEqual(q.framePeaks,['attackFlux'])
 assert.deepEqual(q.worldTracks,{kick:'scoreDrums'})
 const worldTracks={kick:'scoreDrums',bass:'scoreBass',effects:'scoreEffects',harmony:'scoreMusic',snare:'scorePulse'}
 assert.deepEqual(worldRoutes(worldTracks,timing.signals,new Set()),['scoreDrums','scoreBass','scoreMusic','scoreEffects','scorePulse'])
 assert.deepEqual(worldRoutes(q.worldTracks,timing.signals,new Set()),['scoreDrums',null,null,null,null])
 const route=spec=>compileParticleVideo(home,home,{direction:'manual',video:{...video,
  music:{bpm:80,timing,start:.137,worldTracks:spec,framePeaks:['attackFlux','scoreVoice']}},shots:[{...q.shot,source,count:4096}]})
 await route(worldTracks)
 for(const bad of [{kick:'missing'},{test:'scorePulse'},{snare:'attackFlux'},{bass:'scoreVoice'},[],null])
  await assert.rejects(route(bad),/worldTracks/)

 assert.equal(worldMotion(),null)
 assert.equal(worldMotion([]),null)
 const glide=worldMotion(['kick'])[0]
 const impulse=Array.from({length:121},(_,i)=>glide(i,+(i===0)))
 assert.equal(impulse[0],0)
 assert(Math.abs(impulse.reduce((a,b)=>a+b)-1)<1e-10)
 assert.equal(glide(0,1),0)
 assert.equal(glide(1,0),impulse[1])
 assert.equal(glide(1,0),impulse[1])
 assert.equal(glide(3,0),impulse[3])
 assert.equal(glide(400,0),0)
 const filtered=worldMotion=>compileParticleVideo(home,home,{video:{...video,
   music:{bpm:80,timing,worldTracks,worldMotion}},shots:[{environment:'leafGust'}]})
 await filtered(['kick','snare'])
 for(const bad of ['kick',['bass','bass'],['none'],null])await assert.rejects(filtered(bad),/worldMotion/)
 const windowed=framePeaks=>compileParticleVideo(home,home,{direction:'manual',video:{...video,
  music:{bpm:80,timing,start:.137,framePeaks}},shots:[{...q.shot,source,count:4096}]})
 await windowed(q.framePeaks)
 for(const bad of [false,null,{},['missing'],['attackFlux','attackFlux']])
   await assert.rejects(windowed(bad),/framePeaks/)
 for(const rate of [24000/1001,24,30,60]){
  const values=Array.from({length:240},(_,k)=>+(k===67)),table={fps:60,values}
  const stamps=Array.from({length:Math.floor(rate*3)},(_,i)=>peakForFrame(table,.137,i,rate,3))
  assert.equal(stamps.reduce((a,b)=>a+b),1)
  assert.equal(stamps.indexOf(1),Math.floor((67/60-.137)*rate))
  assert.equal(peakForFrame(table,67/60,0,rate,3),1)
  assert.equal(peakForFrame(table,.137,0,rate,.001),0)
 }

 const eventMap={from:0,to:2,fps:30,start:.137,cue:{at:.5,prefer:'attackFlux'}}
 for(const hit of [.4,.8,1,1.3,1.6]){
  const curve=planCue({...eventMap,hits:{kick:[hit+.137]},cue:{prefer:'kick',at:.5,easing:'c2'}})
  const p=curve.progress
  assert.equal(curve.easing,'c2')
  assert(Math.abs(p(curve.snap)-.5)<1e-12)
  for(let i=1;i<=2000;i++){
   const rate=(p(i*.001)-p((i-1)*.001))*2000
   assert(rate>=.29687&&rate<=3.81251)
  }
  const h=.00001,t=curve.snap
  for(const d of [-h,h])assert(Math.abs(p(t+2*d)-2*p(t+d)+p(t))<1e-11)
 }
 assert.throws(()=>planCue({...eventMap,cue:{easing:'bad'}}),/easing/)
 const boundary=hit=>planCue({from:0,to:6,fps:30,hits:{kick:[hit]},cue:{at:.5,window:2,easing:'c2'}})
 assert.equal(boundary(1.2).snap,1.2)
 assert.equal(boundary(4.8).snap,4.8)
 assert.equal(boundary(1.2-1e-8).source,'none')
 assert.equal(boundary(4.8+1e-8).source,'none')
 const spike={fps:60,values:Array.from({length:160},(_,i)=>+(i===68))}
 const specify={camera:'guided',cue:{at:.5,prefer:'kick',window:2},count:1,seed:1}
 const ahead={...video,music:{bpm:80,timing:{hits:{kick:[1.337]}},start:.137}}
 for(const brief of ['pioggia','ventO','sabbia','fulmine che accende il fuoco','bolle e vapore']){
   const shot=effectIdeas({...specify,brief}).ideas[0].shot
   const copy=structuredClone(shot)
   assert.deepEqual(shot.cameraTiming,{radius:450})
   assert.equal(shot.cue.easing,'c2')
   for(const direction of ['manual','cinema']){
     const {data,report}=await compileParticleVideo(home,home,{direction,video:ahead,shots:[shot]})
     const {cameraTiming,...plain}=shot
     const old=await compileParticleVideo(home,home,{direction,video:ahead,shots:[plain]})
     const info=report.timeline[0]
     assert.equal(info.frame,36)
     assert.equal(info.cameraTiming.changed,true)
     assert.equal(info.cameraTiming.referenceInside,true)
     assert.deepEqual(info.cameraTiming.rate,[.296875,3.8125])
     assert(!data.acts[0].cameraTiming)
     assert.deepEqual(old.data.acts[0].world,data.acts[0].world)
     assert.notDeepEqual(old.data.acts[0].camera,data.acts[0].camera)
     assert.deepEqual(shot,copy)
   }
 }
 const action=motionClock({from:2,seconds:6,cue:5})
 assert.equal(action.absolute(5),5)
 assert.equal(action.absolute(2),2)
 assert.equal(action.absolute(8),8)
 assert(Math.abs(action.speed(3)-.32)<1e-8)
 for(let tick=0;tick<=720;tick++){
   const t=tick/120,T=t+2
   assert(action.speed(t)>=.32-1e-8&&action.speed(t)<=1.349)
   assert(Math.abs(action.inverse(action.absolute(T))-T)<1e-8)
   const delay=action.absolute(T)-action.absolute(T-.32)
   assert(Math.abs(action.songTime(T,delay)-(T-.32))<1e-8)
 }
 const slow=effectIdeas({...specify,slowMotion:{rate:.32},brief:'pioggia sullo stagno'}).ideas[0].shot
 const slowdown=await compileParticleVideo(home,home,{direction:'cinema',video:ahead,shots:[slow]})
 const passage=slowdown.report.timeline[0].slowMotion
 assert.equal(passage.at,1.2)
 assert.equal(passage.enabled,true)
 assert.deepEqual(passage.worlds,['ripples','rain'])
 assert.equal((await build(slow)).report.timeline[0].slowMotion.enabled,false)
 const noCue=await build({environment:'downpour',slowMotion:{at:.4,before:1,after:2}})
 assert(Math.abs(noCue.report.timeline[0].slowMotion.at-2.4)<1e-9)
 for(const bad of [{at:.1},{before:NaN},{after:0},{rate:-1},{rate:0},{rate:1.01},{typo:1},true]){
  await assert.rejects(build({...slow,slowMotion:bad}),/slowMotion|before|cue.at/)
  assert.throws(()=>effectIdeas({...specify,slowMotion:bad}))
 }
 await assert.rejects(build({source,count:4096,slowMotion:{}}),/environment/)
 const inherited=structuredClone(slow)
 inherited.layers[0].set.clock=2
 await build(inherited)
 const steady=effectIdeas({...specify,brief:'rain',camera:'locked'}).ideas[0].shot
 assert(!steady.cameraTiming)
 await assert.rejects(build({...steady,cameraTiming:{radius:100}}),/cameraTiming/)
 assert.throws(()=>effectIdeas({cue:{prefer:'bad'}}),/cue/)
 const pulseShot=effectIdeas({...specify,brief:'pioggia'}).ideas[0].shot
 await assert.rejects(build({...pulseShot,bindings:[{target:'camera.turn',signal:'kick',amp:5}]}),/cameraTiming/)
 const peakCues={...eventMap,hits:{attackFlux:[]},signals:{attackFlux:spike}}
 assert.equal(planCue(peakCues).frame,30)
 assert.equal(planCue({...peakCues,framePeaks:['attackFlux']}).frame,29)
 for(const name of signals){
  const cue={at:.5,prefer:name}
  assert.equal(planCue({...eventMap,cue,signals:{[name]:spike}}).source,name)
 }
 for(const name of ['scoreHit','riseEnd','hat','bassNote','vox','perc']){
   assert.equal(planCue({...eventMap,cue:{prefer:name,at:.5},hits:{[name]:[1.13]}}).source,name)
 }
 for(const start of [0,.137,32/60,1253.914,31860.458])for(const fps of [24,30,50,60,120]){
   for(let i=0;i<180;i++){
    const tick=Math.ceil(start*60)+i
    const n=peakFrameForTick(tick,start,fps)
    assert(n>=0)
    const shifted={fps:60,values:Array.from({length:181},(_,k)=>+(k===i))}
    if(start===0)assert.equal(peakForFrame(shifted,0,n,fps,4),1)
    assert(Math.abs(n/fps-(tick/60-start))<1/fps+1e-10)
   }
 }
 const fire=fn(q.shot.ambient.intensity,['p','scoreDrums'])
 const rain=fn(q.shot.layers[0].set.intensity,['p','attackFlux'])
 assert.equal(fire(0,1),0);assert.equal(fire(1,1),0);assert.equal(rain(0,1),0)
 assert(fire(.25,1)>fire(.25,0)&&rain(.95,1)>rain(.95,0))
 const recent=[]
 for(let i=0;i<Object.keys(map).length;i++){
  const r=effectIdeas({count:1,seed:9,recent}).ideas[0]
  assert(!recent.includes(r.id));recent.unshift(r.id)
 }
 const one=sessionCatalog(home),two=sessionCatalog(home)
 const drawn=[]
 for(let i=0;i<24;i++){
   const suggestion=one({ideas:{count:3}})
   assert.deepEqual(suggestion.recent,drawn.slice(-64).reverse())
   assert.deepEqual(suggestion.ideas,effectIdeas({seed:suggestion.seed,recent:suggestion.recent,count:3}).ideas)
   if(i===2){
     const predicted=one({ideas:{count:1,seed:9}})
     assert.deepEqual(predicted,effectIdeas({count:1,seed:9}))
     assert.throws(()=>one({ideas:{count:11}}))
     assert.deepEqual(one({ideas:{forModel:true,count:1}}).recent,[])
     assert.deepEqual(one({ideas:{recent:[]}}).recent,undefined)
   }
   for(const {id} of suggestion.ideas)drawn.push(id)
   suggestion.recent.length=0
 }
 assert.equal(new Set(drawn.slice(0,Object.keys(map).length)).size,Object.keys(map).length)
 assert.deepEqual(two({ideas:{}}).recent,[])
 // The last 64 IDs may have the same counts, although the preceding
 // choices differ. Retain deterministic replay without freezing geometry.
 const oldMemory=[...Object.keys(map),...Object.keys(map)].slice(-64)
 const reversed=[...oldMemory.slice(0,6),...oldMemory.slice(6).reverse()]
 const field=recent=>effectIdeas({brief:'Fuoco',recent,seed:87,count:1}).ideas[0].shot.ambient
 assert.notEqual(field(oldMemory).seed,field(reversed).seed)
 assert.deepEqual(field(oldMemory),field([...oldMemory]))
 const alternatives=new Set()
 for(let seed=0;seed<128;seed++){
  const {ideas}=effectIdeas({seed,recent,count:3})
  assert(ideas.every(q=>!recent.slice(0,6).includes(q.id)))
  alternatives.add(ideas.map(q=>q.id).join('-'))
 }
 assert(alternatives.size>=40)
 for(const count of [1,3,6,10]){
   const log=[],n=Object.keys(map).length
   for(let i=0;i<Math.ceil(122/count);i++){
     const options={seed:9,count,recent:log.slice(-64).reverse()}
     const {ideas}=effectIdeas(options)
     assert.deepEqual(effectIdeas(options).ideas,ideas)
     for(const {id} of ideas){
       assert(!log.slice(-6).includes(id))
       log.push(id)
       if(log.length>=n+4)assert.equal(new Set(log.slice(-n-4)).size,n)
     }
   }
   assert.equal(new Set(log.slice(0,n)).size,n)
 }
 // A fresh run should not repeat the primary world across the first
 // three batches of three, even when motifs share the plume program.
 for(const count of [1,2,3,4,5,6])for(const initial of [0,4,17,100,1024]){
   const seen=[],worlds=new Set()
   for(let round=0;seen.length<9;round++){
     const pick=effectIdeas({brief:'fai una cosa che non ho visto',seed:initial+round,count,recent:seen})
     for(const q of pick.ideas){
       if(seen.length<9)worlds.add(atmospherePresets[q.shot.environment].name)
       seen.unshift(q.id)
     }
   }
   assert.equal(worlds.size,9)
 }
 for(const seed of [0,1,7,23,3843]){
  const request={seed,count:10,forModel:true,assembly:{series:{index:0,every:3,advance:true}}}
  const batch=effectIdeas(request).ideas
  assert.equal(new Set(batch.map(q=>atmospherePresets[q.shot.environment].name)).size,10)
  assert.equal(batch.filter(q=>q.shot.curves).length,3)
  assert.deepEqual(batch.map(q=>q.shot.set.assembly.mode),
    ['weave','weave','weave','capillary','capillary','capillary','shell','shell','shell','shards'])
  const same=effectIdeas({...request,assembly:{series:{index:0}}}).ideas
  assert(same.every(q=>q.shot.set.assembly.mode==='weave'))
 }
 // Free ten-shot batches spread the variants of heavily represented worlds.
 for(const init of [0,1,7,10,12,17]){
   const ids=[],opening=new Set()
   let last
   for(let day=0;day<16;day++){
     const seed=init%2?init:init+day
     const {ideas}=effectIdeas({count:10,forModel:init%4>1,seed,recent:ids.slice(-64).reverse()})
     const tally=new Map()
     opening.add(ideas[0].id)
     for(const q of ideas){
       const w=atmospherePresets[q.shot.environment].name
       assert.notEqual(w,last)
       last=w
       tally.set(w,(tally.get(w)??0)+1)
       assert(tally.get(w)<=2)
       ids.push(q.id)
     }
     assert(tally.size>=(day?9:10))
   }
   assert(opening.size>=6)
   const cycle=Object.keys(map).length+4
   const repeats=ids.slice(cycle).filter((id,i)=>id===ids[i]).length
   assert(repeats<(ids.length-cycle)/3)
 }
 for(const series of [{index:0,advance:1},{index:Number.MAX_SAFE_INTEGER,advance:true}]){
   assert.throws(()=>effectIdeas({count:10,forModel:true,assembly:{series}}),/assembly.series/)
 }
 const forbidden=effectIdeas({brief:'senza fuoco, niente pioggia',count:6,seed:7}).ideas
 assert(forbidden.every(q=>!['wildfire','quench','downpour','drizzle','squall','embers','shelter','fireRing','ignition','snowToRain','thunderstorm'].includes(q.id)))
 for(const bad of [{seed:1.5},{count:0},{forModel:1},{recent:['nope']},{signals:[1]},{bad:1},null])assert.throws(()=>effectIdeas(bad))
 const guide='## Uno\r\n### Dettagli\r\n~~~~js\r\n## Falso\r\n~~~\r\n## In codice\r\n~~~~\r\n## Più luce\r\nSolo qui'
 assert.equal(guideSection(guide),guide)
 assert.equal(guideSection(guide,'index'),'- Uno\n- Più luce')
 assert.equal(guideSection(guide,'piu-luce'),'## Più luce\nSolo qui')
 assert.match(guideSection(guide,'Uno'),/### Dettagli/)
 for(const bad of [false,null,{},'','???','mancante','x'.repeat(241)])assert.throws(()=>guideSection(guide,bad),/section/i)
 const page=fs.readFileSync(path.join(root,'guides/particle-states.md'),'utf8')
 for(const heading of guideSection(page,'index').split('\n'))
   assert(guideSection(page,heading.slice(2)).startsWith('## '+heading.slice(2)))
 assert.throws(()=>guideSection(page,'pioggia'),/More than one/)
 for(const m of ['server','director','visual']){
  const input=[['tools/list',{}],['tools/call',{name:'particle_catalog',arguments:{ideas:setup}}],['tools/call',{name:'guide',arguments:{topic:'particle-states'}}],['tools/call',{name:'particle_catalog',arguments:{controls:'shelter'}}],['tools/call',{name:'particle_catalog',arguments:{rainMetres:metric}}],['tools/call',{name:'particle_catalog',arguments:{ideas:{...specify,brief:'pioggia'}}}],['tools/call',{name:'particle_catalog',arguments:{arcAnchors}}],['tools/call',{name:'particle_catalog',arguments:{ideas:{forModel:true,count:10,seed:9,assembly:{series:{index:0,advance:true}}}}}],...Array.from({length:3},()=>['tools/call',{name:'particle_catalog',arguments:{ideas:{count:3}}}]),
   ...['index','pendoli','Musica e continuità','pioggia'].map(section=>['tools/call',{name:'guide',arguments:{topic:'particle-states',section}}])].map(([method,params],id)=>JSON.stringify({jsonrpc:'2.0',id,method,params})).join('\n')+'\n'
  const replies=execFileSync(process.execPath,['mcp/'+m+'.js'],{input,encoding:'utf8',cwd:root,maxBuffer:6e6,timeout:30000,env:{...process.env,VISIONS_HOME:home,ROCCIA_VISION_TOOLS:''}}).trim().split('\n').map(l=>JSON.parse(l)).sort((a,b)=>a.id-b.id)
  assert(replies[0].result.tools.find(t=>t.name==='particle_catalog').inputSchema.properties.ideas)
  assert.deepEqual(JSON.parse(replies[1].result.content[0].text),effectIdeas(setup))
  assert.equal(JSON.parse(replies[3].result.content[0].text).parameters.roofRadius.default,540)
  assert.deepEqual(JSON.parse(replies[4].result.content[0].text),metres)
  assert.deepEqual(JSON.parse(replies[5].result.content[0].text).ideas[0].shot,pulseShot)
  assert(replies[0].result.tools.find(t=>t.name==='particle_catalog').inputSchema.properties.arcAnchors)
  assert.deepEqual(JSON.parse(replies[6].result.content[0].text),anchored)
  const catalogTool=replies[0].result.tools.find(t=>t.name==='particle_catalog')
  assert.equal(catalogTool.inputSchema.properties.ideas.properties.count.maximum,10)
  const ten=JSON.parse(replies[7].result.content[0].text)
  assert.equal(ten.ideas.length,10)
  assert.equal(ten.ideas.filter(q=>q.shot.curves).length,3)
  assert.equal(ten.ideas[3].shot.set.assembly.mode,'capillary')
  assert(replies[0].result.tools.find(t=>t.name==='guide').inputSchema.properties.section)
  for(const [j,key] of ['index','pendoli','Musica e continuità'].entries())
    assert.equal(replies[11+j].result.content[0].text,guideSection(page,key))
  assert.equal(replies[14].result.isError,true)
  const rotation=replies.slice(8,11).map(r=>JSON.parse(r.result.content[0].text))
  assert.equal(new Set(rotation.flatMap(r=>r.ideas.map(q=>q.id))).size,9)
  assert.deepEqual(rotation.map(r=>r.recent.length),[0,3,6])
  assert.match(replies[2].result.content[0].text,/quench/)
 }
 console.log('particle states OK',calls.length,'combinations,',Object.keys(atmospherePresets).length,'environment presets,',Object.keys(surfaceEffects).length,'surface effects and three servers')
}finally{fs.rmSync(home,{force:true,recursive:true})}
