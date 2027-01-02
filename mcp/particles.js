import {bondTools} from './particle-bond.js'
import {fieldTools} from './particle-fields.js'
import {impactSchema} from './impact.js'
import {particles,particleCatalog,savePreset,inspectPack} from '../engine/particles.js'
import {compileParticleVideo} from '../engine/particle-video.js'
import {cueSources} from '../engine/core/cue.js'

// Suggestions and authored shots use the same timing controls. Leave cue
// defaults to the caller: a guided proposal derives at from its camera keys.
const macro={type:'object',additionalProperties:false,required:['metresPerUnit','widthMetres','distanceMetres'],
  description:'Native RVP measured framing. Set metres per local unit, horizontal width at the target plane and camera distance. Pair zero-based index with part to follow an articulated point, or omit both to frame the model origin. Use cuts, locked camera, still effect and fixed model placement.',
  properties:{metresPerUnit:{type:'number',exclusiveMinimum:0},widthMetres:{type:'number',exclusiveMinimum:0},
    distanceMetres:{type:'number',exclusiveMinimum:0},index:{type:'integer',minimum:0,maximum:999999},
    part:{type:'integer',minimum:0,maximum:16777215}},
  dependentRequired:{index:['part'],part:['index']}}
const at={type:'number',exclusiveMinimum:0,exclusiveMaximum:1}
const seconds={type:'number',exclusiveMinimum:0}
const timing={
 cue:{type:'object',additionalProperties:false,
   description:'Align progress to an accent near fraction at. Window in seconds. Use c2 for continuous acceleration.',
   properties:{at,window:{type:'number',minimum:0,maximum:30},
     prefer:{type:'string',enum:['auto',...cueSources]},easing:{type:'string',enum:['smooth','c2']}}},
 slowMotion:{type:'object',additionalProperties:false,
   description:'Slow physical worlds around the cue. Without a cue, at defaults to 0.5. Rate defaults to 0.32 and before/after to 1.5 seconds.',
   properties:{at,rate:{type:'number',minimum:.1,maximum:1},before:seconds,after:seconds}}
}
// A cue owns the centre even when its own at is inferred.
const conflictingTime={required:['cue','slowMotion'],properties:{slowMotion:{required:['at']}}}

// The stdio process owns its own suggestions. Persist neither prompts nor
// projects. Explicit history and seeded calls stay pure and reproducible.
export function sessionCatalog(home){
 const memory=[[],[]]
 return a=>{
   const query=a.ideas
   if(!query||typeof query!=='object'||Array.isArray(query)||query.recent!==undefined||query.seed!==undefined)
     return particleCatalog(home,a)
   const slot=query.forModel===true?1:0
   const recent=memory[slot]
   const result=particleCatalog(home,{...a,ideas:{...query,recent}})
   const ids=result.ideas.map(q=>q.id).reverse()
   memory[slot]=ids.concat(recent).slice(0,64)
   return {...result,recent:[...recent],history:'Suggestions in this MCP process. Replay with seed and recent. Supply your own recent list to track selected work.'}
 }
}

export function registerParticles(tool,{proj,s,n,txt,P}){
 const catalogue=sessionCatalog(P.HOME)
 bondTools(tool,{proj,s,n,txt,P})
 fieldTools(tool,{proj,s,n,txt,P})
 const source={description:'Use {gears:...} from machine_sim study pair, {design:...} from design_3d or {rigidBodies:[...]} for physical solids. For inline parametric models add sampling stratified at the source root to avoid regular bands. Use the same sampling mode in paired poses. Project path (.rvp, .glb, .obj, .stl, .ply, .geo.json, scene), native scene, {street:{blocks,width,ground,crossing,seed}} for procedural street lines and facade IDs, {figure:{height,at:[x,groundY,z],facing:1}} for an articulated profile, add source.held.near or far as wrist-local stroke arrays, {strokes:[{points:[[x,y,z],...],part,width,color,cubic,closed,repeat:{count,step}}]} for native particle lines in Vision units or ellipse:{center,radii,plane}. Any stroke supports extrude:{by:[0,200,0],sections:8,scale:0.6,twist:60,ribs:8}. Use {strokeLayers:[{name,strokes,color,width,density,visible,motion:{pivot,rotate,shift,scale,parent}}],solo:["name"]} for named passes or {creature:{kind:"jellyfish",height:500,phase:"beat",pulse:"kick",period:2,tentacles:6}} for independent articulation. Draw {trace:{formula:"sin(tau*5*u)"}} over u=0..1, or {trace:{signal:"voice",from:0,duration:2}} using particle_video timing.signals. Add radius:220 for a circular trace. Also {parametric:[{position:[x,y,z]}],params,referenceParams} (optional rest parameters keep UV anchors for paired poses), {disc:true} or {text:"ROCCIA"}',oneOf:[{type:'string'},{type:'object'}]}
 const target={...source,description:'Morph target. Same formats as source. Match sampling and UV anchors across the two poses.'}
 const kind=s('Category',{enum:['material','effect','mark','camera','environment','background']})
 const object=description=>({type:'object',description})
 const list=(description,maxItems=64,items={type:'object'})=>({type:'array',items,maxItems,description})
 const recipe={source,target,count:n('100 to 1000000 samples, default 262144'),
    material:s('Catalogue material, line for stroke RVPs, automatic for inline strokes, otherwise original'),effect:s('Catalogue effect, impactDust, collapse or ignite for falling particles, blocks or embers. Set fracture to elapsed seconds since impact, e.g. T-2, with breakX/Y/Z, breakRadius, breakCell, breakImpulse, breakGravity, breakFloor and burn. Or unroll from a groove or rewind to one, breath for continuous vocal pressure, strata for three resonant layers, resonance by default, still for strokes or morph for a target'),
    mark:s('Mark shape, e.g. rings, dots, letters'),camera:s('Camera preset, unfold follows coil during a street transformation. locked holds framing.'),
    motion:object('Camera options, e.g. {turn:[-25,10],target:[0,80,0]}'),
    set:object('Model controls and formulas. For paired poses, posePath:{points,span} starts each point along a 3D path. Optional at sets station arrivals in morph units, radius limits reach in local units. See guide rig. Animate wet, frost, heat or assemble between 0 and 1. Optional wetSource, contactWet, heatSource and assembly shape the response. Sources use rest coordinates and video seconds. elastic.drive accepts {signal:"voice",gain:4} from timing.signals. For strata see guide strata: inner, surface, trail, innerTrack, waveTrack, trailTrack, innerShare, trailShare, lag, curl, release, firstPart and lastPart. Use motion for articulated parts. On existing 3D strings add set.motion[].string with from, to and drive:{signal,force} for a local pluck per part. See guide fili. On source.figure use motion:{kind:"walk",phase:"beat",step:0.24,reach:{near:{offset:[0.24,0.06],amount:"kick"}}}. Across adjacent shots with the same figure and motion, clock:"sequence" shares p and t for steps, reach and roll. Default with phase:"beat" (absolute) or finite phase:{steps:6,delayBeats:0,beatsPerStep:1,align:"beat"}. Finite steps start on the next beat from entry, then stop. Use align:"entry" for no snapping, clock:"shot" to restart.'),
    environment:s('Surrounding or standalone point world, e.g. flame, rain, snow, plume, arc, bubbles, ferrofluid, fog, net'),
    background:s('Optional animated background, e.g. rays, grid or aurora'),
    layers:list('Extra models or environments. Up to three worlds total. On a street set.motion:{kind:"walk",crossing:8} walks curb to curb in eight beats then stops. Add phase:{beatsPerStep:0.5} for double speed.',2,{type:'object',properties:{environment:s('Environment id'),source,target,set:object('Layer controls'),share:n('Particle fraction')},additionalProperties:false}),
    share:n('Fraction allocated to environment alongside model, default 0.28'),ambient:object('Environment controls'),
    bindings:list('Audio links {target:"set.spin",signal:"bass",amp:18,base:4,mode:"speed"}'),
    curves:list('Use pchip to pass through intermediate keys without stopping, smooth to settle, c2 for continuous acceleration with limited slopes, or linear. Keyframes {target:"set.ring",time:"p",keys:[[0,0],[0.5,1],[1,0]],easing:"smooth"}')}
 tool('particle_catalog','Find particle recipes or measure a model',
   'Use arcAnchors alone to connect two fixed XYZ points by an electric channel. Use rainMetres alone for a fixed roof, disk or sphere in metres. Use controls with one environment ID or model for parameter names and defaults. Use ideas with a brief, recent IDs and optional seed to vary complete particle shots. Read guide particle-states. Find editable recipes shared by local projects. Give project and file to inspect RVP part IDs, counts and rest bounds. Part centers are bounding box midpoints. Pivots are not inferred.',
   {kind,slopeRide:object('Use alone. Sliding point in metres and seconds. Supply profile:[[forward,height],...], speed, duration. Optional line:[[forward,lateral],...], from, gravity, friction, carve, jumps:[[from,to]], minFlight, settle, gradientStep, stop:{t,forward}, fps, substeps, times (up to 32) and posePath:{metresPerUnit,origin:[x,y,z],span,count?,radius?}. Returns Y-up samples, events and optional posePath for set.morph=p over clipDuration.'),
    rigid:object('Use alone. Simulate {seconds,bodies,units?,beat?,fracture?} without writing. Returns parts, impacts and breaks. Optionally compare:{body:"hammer",axis:"x",values:[12,20],apply:1} tests 2..12 launch velocities, keeping motion for one index. Set compare.si:true with design or both exchange scales for m/s, N·s and J per row. Choose fracture.energy, energyPerArea or planeEnergyPerArea (three local axis lists, one value per cut, with bonds). Set fracture.bonds.distributed:true to share work across contact points. With fracture add workInfo:true for the selected launch or compare.workInfo:true for each row. With fracture.mode groups add groupInfo:true or {after:1,geometry:true} for mass and damage. See guide granular.'),granular:object('Use alone for a short read-only rigid grain collision preview. Supply steps, bodies with position and radius or box size, optional hz, gravity, floor, every. See guide granular for limits and examples.'),contact:{type:'object',additionalProperties:false,required:['hit','target','metresPerUnit','radiusMetres','depthMetres'],
     description:'Use alone. Convert one measured hit with rest local and localNormal into set.contactWet. Pass from in video seconds for trace, completed tick and hz for sweep, hz for hit events with tick and time. Clear passage gives an empty set.',
     properties:{hit:object('Full trace or sweep result for a single ray, or a hit event'),target:{type:'integer',minimum:0},
       metresPerUnit:seconds,radiusMetres:seconds,depthMetres:seconds,from:{type:'number'},tick:{type:'integer',minimum:1},hz:{type:'integer',minimum:30,maximum:240},
       attack:seconds,halfLife:seconds,strength:{type:'number',minimum:0,maximum:1}}},
    arcAnchors:object('Required from and to [x,y,z] in scene units. Optional speed (units/s), seed, branches, electrodes, pulse, forModel and model radius. With frame {scale,position?,yaw?}, lengths and speeds are in metres and m/s. strike accepts at in video seconds or cue with align launch or arrival. Optional decay and heat. heat.vapor needs forModel. See particle-states.'),
    rainMetres:object('Use metres, seconds and an upright frame with explicit scale (metres per local unit). Optional frame.position, frame.yaw in radians, roof {center,width,depth} or {center,radius}, runoff in m/s along the roof, sphere {center,radius}, wind [vx,vz], wetSource and model. See guide particle-states.'),controls:s('Environment ID, preset ID or model, supplied alone. Example: rain'),ideas:{type:'object',additionalProperties:false,not:conflictingTime,description:'Suggest varied particle_video shots. No project needed. Keep timing hits and requiredSignals, including cue and physical controls. Each suggestion has independent video.music options. Combine framePeaks by union and reconcile worldTracks and worldMotion across shots.',properties:{
    brief:s('Scene in Italian or English, e.g. fire quenched by rain'),recent:list('Previously used IDs, newest first. Omit both seed and recent to rotate suggestions in memory for this MCP process.',64,{type:'string'}),
    drive:{type:'string',minLength:1,maxLength:31,pattern:'^[A-Za-z][A-Za-z0-9_]*$',description:'Choose an available continuous signal for physical propagation in the proposed worlds. Copy the returned worldTracks into video.music. For attackFlux use cue or framePeaks.'},
    signals:list('Available control names from timing.signals. Omit for a standalone gesture.',128,{type:'string'}),
    seed:{type:'integer',minimum:0,maximum:2147483647},count:{type:'integer',minimum:1,maximum:10},
    ...timing,
    wetFlow:{type:'string',enum:['gravity'],description:'Orient optical water streaks down the local slope of a stationary wet model. Requires forModel. No transfer of water between points.'},
    vapor:{type:'number',exclusiveMinimum:0,maximum:.25,description:'Fraction of a stationary wet model released temporarily as mist by radial heat. Use alone with forModel:true.'},
    flameHeat:{type:'object',additionalProperties:false,description:'With forModel, link a fixed flame and model. Optional phaseChange starts with frost and integrates melting and evaporation.',
     properties:{side:{type:'string',enum:['left','right','center']},power:{type:'number',exclusiveMinimum:0,maximum:1},
       clock:{type:'string',enum:['shot','sequence'],description:'Carry heat and dose through adjacent shots with unchanged geometry using sequence.'},
       inertia:{type:'number',minimum:.04,maximum:30},phaseChange:{type:'boolean'}}},
    relief:{type:'object',additionalProperties:false,description:'With forModel and vertical rain. First hit on a gridded static model. coat masks existing wet controls, it does not add water.',
      properties:{resolution:{type:'integer',minimum:32,maximum:256},radius:{type:'number',exclusiveMinimum:0},
        tolerance:{type:'number',exclusiveMinimum:0},coat:{type:'boolean'}}},
    assembly:{type:'object',additionalProperties:false,description:'With forModel, gather the same particles into the original shape. Use states.assemble fall to reverse. Fractions 0 <= from < to <= 1.',
     properties:{mode:{type:'string',enum:['auto','rise','weave','shell','shards','coalesce','capillary']},
       onCue:{type:'boolean',description:'Align the end of assembly to the musical cue. Provide ideas.cue. If supplied, to and cue.at must agree and be less than 1.'},
       series:{type:'object',additionalProperties:false,required:['index'],
         description:'With mode auto, cycle shapes in groups. Zero-based index counts uses. Default every 3. Set advance true to number consecutive outputs.',
         properties:{index:{type:'integer',minimum:0,maximum:9007199254740991},every:{type:'integer',minimum:1,maximum:64},advance:{type:'boolean'}}},
       from:{type:'number',minimum:0,exclusiveMaximum:1},to:{type:'number',exclusiveMinimum:0,maximum:1},
       span:{type:'number',minimum:.25,maximum:1.6},stagger:{type:'number',minimum:0,maximum:.66},seed:{type:'integer',minimum:0,maximum:65535}}},
    camera:{type:'string',enum:['auto','guided','locked'],description:'Use guided for a smooth 3D move with a slower passage, auto to follow camera words or vary one in three, locked to hold.'},
    seconds:{type:'number',exclusiveMinimum:0,maximum:900,description:'Intended shot length for guided motion and flame speed. Default 6.'},
    radius:{type:'number',minimum:0,description:'Bound of a centered subject for camera fitting, local units. Default 450.'},
    states:{type:'object',additionalProperties:false,description:'With forModel, independently direct one or more states. Respect surface dry and preserve.',properties:Object.fromEntries(['wet','heat','frost','assemble'].map(k=>[k,{type:'string',enum:['rise','fall','hold','off']}]))},
    surface:{type:'string',enum:['auto','dry','preserve'],description:'dry keeps the object dry, preserve disables all model state envelopes. Weather can still pass in front.'},
    forModel:{type:'boolean',description:'Return surface effects too. Add source to the selected shot.'}}},
    query:s('Short search, e.g. bass, argento, scatter'),project:proj,file:s('Project RVP path'),offset:n('Part offset'),limit:n('Parts per page 1..128'),
    recognize:{description:'With project and file, estimate cylinders, bores and oriented boxes in RVP rest coordinates. true for all parts (up to 8), or select ids. manual supplies known part dimensions, maxError in native units. Review recognition.parts before using recognition.fitParts.',
      anyOf:[{type:'boolean'},{type:'object',additionalProperties:false,properties:{
        ids:{type:'array',minItems:1,maxItems:8,uniqueItems:true,items:{type:'integer',minimum:0,maximum:16777215}},
        maxError:{type:'number',exclusiveMinimum:0},
        parallel:{type:'array',minItems:2,maxItems:2,uniqueItems:true,items:{type:'integer',minimum:0,maximum:16777215},description:'Two inferred cylinder IDs with known parallel axes. Keeps the offset, rejects incompatible data. Omit orthogonalGrid.'},
        orthogonalGrid:{type:'number',minimum:1e-9,maximum:1800,description:'Only when known. XYZ aligned geometry with centers, radii and half sizes on this native design grid.'},
        manual:list('Override by ID with anchor and cylinder or box in native units.',8)}}]},
    index:{type:'integer',minimum:0,description:'With project and file, zero-based RVP row across the entire file. Returns point.index, point.part and local rest point.position [x,y,z].'},
    metresPerUnit:{type:'number',exclusiveMinimum:0,description:'Explicit metres per local RVP unit. Adds boundsMetres {min,max,size} for the file and each listed part, plus point.positionMetres when index is given. Before shot transforms.'}},[],a=>{
     if(a.slopeRide!==undefined){
       if(Object.keys(a).length!==1)throw Error('Supply slopeRide alone')
       return import('../engine/slope-catalog.js').then(({slopeCatalog})=>[txt(slopeCatalog(a.slopeRide))])
     }
     if(a.rigid!==undefined){
       if(Object.keys(a).length!==1)throw Error('Supply rigid alone')
       return import('../engine/rigid-scene.js').then(async({rigidScene})=>[txt((await rigidScene(a.rigid)).report)])
     }
     if(a.granular!==undefined){
       if(Object.keys(a).length!==1)throw Error('Supply granular alone')
       return import('../engine/core/granular.js').then(({granularRecipe})=>{
         const result=granularRecipe(a.granular,{preview:true})
         if(Buffer.byteLength(JSON.stringify(result))>32768)throw Error('granular: preview exceeds 32 KiB, increase every or reduce steps')
         return [txt(result)]
       })
     }
     if(a.contact!==undefined&&Object.keys(a).some(k=>k!=='contact'))throw Error('Supply contact alone')
     if(a.arcAnchors!==undefined&&Object.keys(a).some(k=>k!=='arcAnchors'))throw Error('Supply arcAnchors alone')
     if(a.rainMetres!==undefined&&Object.keys(a).some(k=>k!=='rainMetres'))throw Error('Supply rainMetres alone')
     if(a.controls!==undefined&&Object.keys(a).some(k=>k!=='controls'))throw Error('Supply controls alone')
     if(a.ideas!==undefined&&Object.keys(a).some(k=>k!=='ideas'))throw Error('Supply ideas alone')
     if(a.recognize!==undefined&&(!a.project||!a.file))throw Error('Supply project and file for recognize')
     if((a.index!==undefined||a.metresPerUnit!==undefined)&&(!a.project||!a.file))
       throw Error('Supply project and file for index or metresPerUnit')
     if(a.file!==undefined)return [txt(inspectPack(P.inside(a.project,'.'),a.file,a))]
     return [txt(catalogue(a))]
   },true)
 tool('particles','Create a Roccia particle model or shot',
   'Create a particle model from scratch, convert an existing source, or compose one editable shot. Supply name to save a new RVP. Omit name to reuse one. Save shared presets with just save, name and preset. See guide particles.',
   {project:proj,partition:object('With project and name only. Split one existing RVP part into exact break cells. Use file, part and rigid from particle_catalog. Or give file, part, position, size, grid or cuts, optional rotation, units, origin and firstPart. Guide granular.'),name:s('New pack or preset name, without extension'),storage:s('RVP storage for a new pack. raw is RVP1, exact is lossless compressed, compact is quantized.',{enum:['raw','exact','compact']}),...recipe,time:n('Pose to bake, seconds'),
    save:s('Add a new shared catalogue entry',{enum:['material','effect']}),preset:object('{about,set,colors?}')},[],async a=>{
     if(a.partition!==undefined){
       if(!a.project||!a.name||Object.keys(a).some(k=>!['partition','project','name'].includes(k))||Object.hasOwn(a.partition,'name'))
         throw Error('Use only project, name and partition')
       const {partitionRigid}=await import('../engine/rigid-partition.js')
       return [txt(await partitionRigid(P.inside(a.project,'.'),{...a.partition,name:a.name}))]
     }
     if(a.save){
       if(Object.keys(a).some(k=>!['save','name','preset'].includes(k)))throw Error('Use only save, name and preset')
       return [txt(await savePreset(P.HOME,{...a,kind:a.save}))]
     }
     if(a.preset)throw Error('Choose save: material or effect')
     if(!a.project)throw Error('Provide an existing project')
     return [txt(await particles(P.HOME,P.inside(a.project,'.'),a))]
   })
 tool('particle_video','Direct a music-driven particle video',
   'Compile shots to a checked native video, preserving prior versions. Video contains size, fps, duration, music, marks, colors and vars. Each shot is a particle recipe. Choose from for each shot after the first. Returns timing and audio diagnostics. No render. See guide particles.',
   {project:proj,name:s('Video name'),rigid:object('One shared motion for all shots. With compare, apply selects the launch index. Supply bodies, units, optional seconds, at, hz, fps, beat, fracture. Omit shot source for automatic 3D geometry. See guide granular.'),target:s('Optional quality profile',{enum:['generic','post','reel']}),direction:s('cinema by default. sigillo uses letter particles with continuous travel, a fixed model count and a 50% geometry timing check. Choose manual for the exact authored recipe.',{enum:['cinema','manual','sigillo']}),video:object('Video settings including music.file and music.timing. Optional pointFilter "quadratic" reduces flicker in slow particle motion. shutter 0..1 (fraction of a frame, default 0.6). staticGrain true locks the grain pattern. Optional pointOrder "balanced" allocates fixed layer counts and cycles through all model rows, before visibility masks. Optional occlusion {strength,depth,threshold} for solid particle surfaces, see guide studio-light.'),
    shots:list('Particle shots in chronological order',128,{type:'object',not:conflictingTime,properties:{...recipe,...timing,macro,rigid:{type:'boolean',description:'Set false to skip the shared rigid simulation for this shot.'},autoVeil:{type:'boolean',description:'Set false to suppress the automatic veil added around a lone model in cinema.'},impact:impactSchema(n,s),name:s('Shot title'),from:{description:'Seconds or {bar,beat} or {section}'},travel:object('Particle travel between acts'),sourceTiming:{type:'string',enum:['shot','cue'],description:'Optional origin for radial heatSource.from and wetSource.from on all model layers. Default absolute video seconds. shot uses the shot start, cue uses the actual musical event before rounding. Offsets in seconds are added to that origin. Use from:0 for exact launch.'},strikeTiming:{type:'string',enum:['launch','arrival'],description:'Align one arcAnchors front with cue.time.'},cameraTiming:object('Optional {radius} for four-key guided camera curves with a cue. Remove this when overriding the suggested camera.'),light:object('Lighting controls'),colors:object('Palette'),marks:object('Mark overrides'),mode:s('Light, ink or solid'),note:s('Direction notes')},additionalProperties:false})},
   ['project','name','shots'],async a=>[txt(await writeParticleVideo(P,a))])
}
export async function writeParticleVideo(P,a){
 const {data,report}=await compileParticleVideo(P.HOME,P.inside(a.project,'.'),{direction:'cinema',...a})
 await P.write(a.project,a.name,data,{allowFlat3D:false,backgroundPreview:true})
 return {saved:a.name,...report,next:'Review quality. Use sheet at quality.reviewTimes, look, check, render, then delivery.'}
}
