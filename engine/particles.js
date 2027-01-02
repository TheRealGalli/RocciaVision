import {gearSource} from './machine/gear-source.js'
import {validateDesignSource} from './design-3d.js'
import {materialContact} from './particle-contact.js'
import {recognitionCollector} from './particle-recognition.js'
import {arcAnchors as anchoredArc} from './arc-anchors.js'
import {rainMetres as metricRain} from './rain-metres.js'
// Named recipes compile to ordinary editable acts. Rendered projects never
// depend on what was installed in the catalogue after the act was written.
import fs from 'node:fs'
import {dustPressBounds} from './core/worlds/dust.js'
import {causticBounds} from './core/worlds/caustics.js'
import {pendulumBounds} from './core/worlds/pendulums.js'
import {stringsBounds} from './core/worlds/strings.js'
import {plateEnvelope} from './core/worlds/chladni.js'
import {jetBounds} from './core/worlds/jet.js'
import {vortexEnvelope} from './core/worlds/vortexRing.js'
import {orbitalEnvelope} from './core/worlds/orbital.js'
import {atmospherePresets,surfaceEffects,effectIdeas} from './effect-ideas.js'
import {streetCamera} from './coil-camera.js'
import {prepareTrace} from './line-trace.js'
import {prepareCreature} from './line-creature.js'
import {prepareStrokeLayers} from './stroke-layers.js'
import {lineStreet,crossingLayer} from './line-street.js'
import {figureParts,lineFigure,figureStrokes,heldStrokes} from './core/line-figure.js'
import {strataPreset} from './core/strata.js'
import {library,layerDefaults} from './core/worlds/index.js'
import {backgrounds} from './core/backgrounds.js'
import {SHAPES} from './core/glyphs.js'
import {geometry} from './geometry.js'
import path from 'node:path'
import {cameraCatalog,particleCamera} from './particle-camera.js'
import {bakeParticles,visitParticlePack} from './particle-pack.js'
import {openVideo} from './video.js'
import {inside} from './scenefile.js'

const materials={
 line:{about:'Tratti di particelle / particle line drawing, strokes and articulated silhouettes',set:{twoSided:1,own:1,shade:0,shine:0,rim:0,bright:.045}},
 original:{about:'Colori e luce del modello / original surface',set:{own:1,shade:.78,shine:.45,rim:.24}},
 brushed:{about:'Brushed metal, parallel grain along local X',set:{own:1,softbox:{strength:1,roughness:.36,anisotropy:.69,grain:'parallel'},worldLight:1,shade:.71,shine:.82,rim:.11}},
 vinyl:{about:'Circular highlights about local Z, disc in XY',set:{own:1,softbox:{strength:1,roughness:.23,anisotropy:.84,grain:'circular'},worldLight:1,shade:.71,shine:.72,rim:.08}},
 studio:{about:'Softbox reflections on polished facets and metal, original colours',set:{own:1,softbox:{strength:1,roughness:.22},worldLight:1,shade:.71,shine:.82,rim:.11}},
 silver:{about:'Argento, bordo freddo / silver rim',set:{own:0,shine:1.12,rim:.65,shade:.9,texture:.15},colors:{main:'#c0d8e9',second:'#6995af'}},
 basalt:{about:'Basalto inciso / dark stone',set:{own:.12,texture:.94,textureScale:9,shade:.96,shine:.13,rim:.44},colors:{main:'#91a3ae',second:'#5d768f'}},
 amber:{about:'Ambra venata / amber',set:{own:0,texture:.65,textureScale:4,shade:.72,shine:.62,rim:.28},colors:{main:'#ffa451',second:'#ed6329'}},
 porcelain:{about:'Porcellana opaca / matte porcelain',set:{own:0,shade:.55,shine:.09,rim:.15},colors:{main:'#f6ead7',second:'#b1ac9c'}}
}
const pulse='smooth(.08,.42,p)*(1-smooth(.58,.92,p))'
// Map the authored phase to exactly half curvature without a stop or
// a discontinuity in speed. The stage maps that phase to the music cue.
export function coilEnvelope(effect,phase=.5){
 const u=phase===.5?'p':'(p*('+String(1-phase)+'))/(p*('+String(1-phase)+')+(1-p)*('+String(phase)+'))'
 return (effect==='unroll'?'1-':'')+'smooth(.06,.94,'+u+')'
}
const effects={
 ...surfaceEffects,
 impactDust:{about:'Impatto con frammenti di particelle e gravità / particle fracture',set:{fracture:'t-.35'}},
 collapse:{about:'Caduta di blocchi / coherent falling blocks',set:{fracture:'t-.35',breakCell:42,breakImpulse:0}},
 ignite:{about:'Fronte di combustione e braci / ignition and embers',set:{fracture:'t-.15',burn:1}},
 strata:strataPreset,
 unroll:{about:'Dal solco alla scena / unroll a particle drawing along Z',set:{coil:coilEnvelope('unroll')}},
 rewind:{about:'Dalla scena al solco / roll a particle drawing into a disc',set:{coil:coilEnvelope('rewind')}},
 grooves:{about:'Solchi vinile, onda radiale e spettro / vinyl grooves',set:{firstPart:1,lastPart:24,radial:1,groove:.8,wave:.55,waveSpeed:880}},
 still:{about:'Nessuna deformazione / rest',set:{}},
 breath:{about:'Respiro della voce / sustained vocal pressure from timing.signals.voice',set:{elastic:{drive:{signal:'voice',gain:4},pressure:800,frequency:1.15,damping:6}}},
 vortex:{about:'Torsione con proiezione della velocità / near-volume-preserving twist',set:{elastic:{volume:.96,twist:1350,pressure:0,push:[0,260,0],frequency:1.05,damping:3.2}}},
 elastic:{about:'Reticolo 3D con massa, inerzia e smorzamento / elastic body driven by kick',set:{elastic:{}}},
 resonance:{about:'Onde di cassa e rilievo della voce / kick and voice',set:{wave:.78,voice:.28}},
 bass:{about:'Onde di basso / bass wave',set:{wave:.84,waveTrack:1,waveSpeed:960}},
 scatter:{about:'Polvere, dispersione e ritorno / scatter and return',set:{scatter:pulse}},
 ring:{about:'Diventa un anello tridimensionale e ritorna / ring',set:{ring:pulse}},
 split:{about:'Separazione delle parti / open pieces',set:{open:'.72*'+pulse}},
 morph:{about:'Trasformazione verso target, anche testo / morph to text or model',set:{morph:'smooth(.12,.82,p)'}},
 return:{about:'Diventa il target e ritorna / round trip',set:{morph:pulse}}
}
// All registered procedural worlds, the geometry archive and named combinations.
const environments={
 ...atmospherePresets,
 dust:{name:'dustBed',about:library.dustBed.about,set:{}},
 ...Object.fromEntries(Object.values(library).filter(w=>!w.takes||w.name==='rain').map(w=>[w.name,{about:w.about,name:w.name,set:{}}])),
 ...Object.fromEntries(geometry({limit:32}).items.map(({id,tags})=>{
    const {world:name,set}=geometry({id}).items[0].act
    return ['geo-'+id,{name,about:tags,set}]
 })),
 nave:{about:'Navata gotica con rosoni / nave',name:'room',set:{form:0}},
 chamber:{about:'Stanza frattale a cassettoni / chamber',name:'room',set:{form:1,recess:1.55,levels:5}},
 labyrinth:{about:'Labirinto di soglie / labyrinth',name:'room',set:{form:2,opening:.58}},
 floor:{about:'Scacchiera musicale, pavimento sincronizzato / floor',name:'lattice',set:{cols:8,rows:8,spacing:198,y:-390,wave:1.15,unison:.6,bright:1.5}},
 net:{about:'Rete elastica di fondo / mesh backdrop',name:'lattice',set:{net:1,diagonal:1,cols:24,rows:20,spacing:130,tilt:90,z:-830,drift:.38,sag:.2,bright:1.55}},
 wires:{about:'Tunnel di fili / twisted wires',name:'lattice',set:{net:1,bend:1,cols:32,rows:36,spacing:115,twist:1.5,y:-586,drift:.22}},
 shafts:{about:'Lame di luce nella nebbia / shafts',name:'mist',set:{shafts:3.1,slit:66,angle:-35,lamp:80,filaments:.3,height:1630,density:1.55}},
 fog:{about:'Bruma bassa, nebbia particellare / low fog',name:'mist',set:{height:470,banks:4,density:1.9,warp:1.9,shafts:.45,y:-245,filaments:.95}},
 veil:{about:'Varco nel pulviscolo / mist clearing',name:'mist',set:{height:1150,depth:2100,filaments:.82,shafts:2.2,clearing:215,density:1.45,foreground:.5}},
 menger:{about:'Spugna di Menger / fractal corridor',name:'fractal',set:{size:2800,depth:1.4,form:0,bright:.42,wave:.7}},
 sierpinski:{about:'Tetraedro di Sierpinski / fractal pyramid',name:'fractal',set:{size:2450,form:1,bright:.45,wave:.52}},
 sea:{about:'Oceano / wave field',name:'swell',set:{y:-490,light:.48}},
 valley:{about:'Valle / terrain',name:'terrain',set:{y:-370,light:.46}}
}
const marks=SHAPES.filter(name=>name!=='text')
const grounds=Object.fromEntries(Object.entries(backgrounds).map(([name,b])=>[name,{about:b.about,colors:b.colors}]))
const groups={material:materials,effect:effects,environment:environments,camera:cameraCatalog,background:grounds,
 mark:Object.fromEntries(marks.map(shape=>[shape,{shape}]))}
const idPattern=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,60}$/
const validId=n=>{if(typeof n!=='string'||!idPattern.test(n))throw Error('Use 1–61 letters, digits, _ or - for the name');return n}
function localDir(home){
 const dir=path.join(home,'.particles')
 if(fs.existsSync(dir)&&fs.lstatSync(dir).isSymbolicLink())throw Error('Invalid local particle catalogue')
 return dir
}
function catalog(home){
 const all=structuredClone(groups),dir=localDir(home)
 if(fs.existsSync(dir))for(const e of fs.readdirSync(dir,{withFileTypes:true})){
   const match=/^(material|effect)\.([\w-]+)\.json$/.exec(e.name)
   if(!match||!e.isFile()||!idPattern.test(match[2])||Object.hasOwn(all[match[1]],match[2]))continue
   const file=path.join(dir,e.name)
   if(fs.statSync(file).size>16384)throw Error('Preset too large: '+e.name)
   all[match[1]][match[2]]={...JSON.parse(fs.readFileSync(file,'utf8')),local:true}
 }
 return all
}
// Expose the actual parameter table, including overrides from a preset.
// No project path, local catalogue, shader string or executable data is read.
function controlList(id){
 const model=id==='model'
 const preset=model?{name:'model',set:{}}:select(groups,'environment',id)
 const world=library[preset.name]
 const parameters=Object.fromEntries(Object.entries(world.set||{}).map(([key,[value,about]])=>{
   const override=Object.hasOwn(preset.set||{},key)
   return [key,{default:override?preset.set[key]:value,about,...(override?{native:value}:{})}]
 }))
 const controls={...layerDefaults,...world.common}
 const description={light:'layer brightness',scale:'uniform scale',x:'center X',y:'center Y',z:'center Z',
   turn:'yaw, degrees',tilt:'pitch, degrees',roll:'roll, degrees',tint:'tint amount',pure:'pure color amount'}
 for(const [key,value] of Object.entries(controls)){
   if(Object.hasOwn(parameters,key))continue
   const override=Object.hasOwn(preset.set||{},key)
   parameters[key]={default:override?preset.set[key]:value,about:description[key],layer:true,...(override?{native:value}:{})}
 }
 const result={id,world:world.name,about:preset.about??world.about,parameters,
   target:model?'shot.set':'shot.ambient or shot.layers[i].set'}
 if(world.name==='rain'){
   result.examples={relief:{environment:id,effect:'still',material:'original',set:{spin:0,dust:0,wet:'smooth(.1,.77,p)'},
     ambient:{wind:0,windZ:0,relief:{resolution:128,coat:true}}}}
   result.examples.runoff={environment:id,ambient:{roofDepth:520,roofRadius:540,roofY:490,runoff:900}}
   result.runoff='Roof to rim to ground. Use a fixed disk or rectangle with no relief or sphere. No extra wetting from rim drops.'
   result.relief='Add one static source. Vertical rain uses the uppermost visible sample in a horizontal grid. Gaps in sparse clouds can leak. Set wet separately or omit it to keep the surface dry.'
 }
 if(world.name==='flame'&&!(preset.set?.frontSpeed>0)){
   result.examples={flameHeat:{environment:id,effect:'still',material:'original',
     set:{spin:0,dust:0,heat:.68,frost:1,heatSource:{flame:true,inertia:.36,phaseChange:true}},
     ambient:{x:-240,floorY:-320,width:405,height:620,wind:0,intensity:'1-smooth(.4,.73,p)'}}}
   result.flameHeat='Add a stationary source. Heat follows the mean volume and intensity of one fixed flame. Phase changes integrate the local dose. The water supply must be initial, with no wetSource.'
 }
 if(world.name==='flame'){
   result.examples??={}
   result.examples.sparksOnly={environment:id,ambient:{sparks:1,sparksOnly:1,emberDrag:.28,wind:220}}
 }
 if(world.name==='arc')result.anchorRequest={arcAnchors:{from:[-900,0,0],to:[100,0,0],speed:2000,
   forModel:true,strike:{cue:{prefer:'scoreHit',at:.5,window:1},align:'arrival',heat:{vapor:.18}}}}
 if(world.name==='dustBed'){
   result.examples={imprint:{environment:'dustPress',ambient:{pressAt:.375,pressTime:.235,pressMemory:.74}}}
   if(preset.set?.pressRadius>0)result.localBounds={...dustPressBounds(preset.set),
     units:'Local units and simulation seconds before transform. The contact is prescribed at the centre, without model collisions.'}
 }
 if(world.name==='caustics')result.localBounds={...causticBounds(preset.set),
   units:'Local units before transform. Rays originate at the moving interface and reach a flat bed.'}
 if(world.name==='pendulums')result.localBounds={...pendulumBounds(preset.set),
   units:'Local units and physical seconds before transform. Free oscillations return after one common period. A musical drive varies the excursion.'}
 if(world.name==='strings')result.localBounds={...stringsBounds(preset.set),
   units:'Local units and physical seconds before transform. Each fixed string supports two damped round trips.'}
 if(world.name==='nodalPlate')result.localBounds={...plateEnvelope(preset.set),
   units:'Local units and simulation seconds before transform. Grains remain on this plate, without model collisions.'}
 if(world.name==='jet')result.localBounds={...jetBounds(preset.set),
   units:'Local units and seconds before transform. Static geometry. Impacts with floorY only.'}
 if(world.name==='vortexRing')result.localBounds={...vortexEnvelope(preset.set),
   units:'Local units before transform. Height offset is rise times clock. Analytic transport, no model collision.'}
 if(world.name==='orbital')result.localBounds={...orbitalEnvelope(preset.set),
   units:'Local units and seconds, before the layer transform. Bounds apply to unmodified parameters.'}
 if(model){
   result.sourceTiming='On a particle_video shot use sourceTiming "shot" for local wetSource.from and radial heatSource.from offsets, "cue" for offsets from an event. Omit for absolute video seconds. For a musical discharge use arcAnchors.strike.cue instead.'
   result.examples={
     assembly:{assemble:'smooth(0,.82,p)',assembly:{mode:'weave',seed:42},spin:0,dust:0},
     coalesce:surfaceEffects.materializeDrops.set,
     capillary:surfaceEffects.materializeCapillary.set,
     coating:{wet:1,coating:'macro'},
     wetFlow:{spin:0,dust:0,wave:0,voice:0,wet:1,coating:'macro',wetFlow:'gravity',roll:90},
     snowSettle:{spin:0,dust:0,wave:0,voice:0,frost:'smooth(.1,.8,p)',snowSettle:{slope:58,resolution:128}},
     heatSource:surfaceEffects.heatFront.set,
     phaseChange:surfaceEffects.meltAndDry.set,
     vapor:surfaceEffects.surfaceSteam.set,
     contactWet:{contactWet:{part:0,center:[0,0,0],normal:[0,0,1],radius:48,depth:4,from:1,attack:.04,halfLife:1.5}},
     wetSource:{wet:1,wetSource:{center:[0,640,0],radius:500,wind:[0,0],duration:1.5,halfLife:1.75}}
   }
 }else result.shot={environment:id,ambient:{}}
 return structuredClone(result)
}
export function particleCatalog(home,{kind,query='',ideas,controls,rainMetres,arcAnchors,contact}={}){
 if(contact!==undefined){
   if(kind!==undefined||query||ideas!==undefined||controls!==undefined||rainMetres!==undefined||arcAnchors!==undefined)
     throw Error('Supply contact alone')
   return materialContact(contact)
 }
 if(arcAnchors!==undefined){
   if(kind!==undefined||query||ideas!==undefined||controls!==undefined||rainMetres!==undefined)throw Error('Supply arcAnchors alone')
   return anchoredArc(arcAnchors)
 }
 if(rainMetres!==undefined){
   if(kind!==undefined||query||ideas!==undefined||controls!==undefined)throw Error('Supply rainMetres alone')
   const {shot,warnings}=metricRain(rainMetres)
   Object.assign(shot,{mark:'pixel',camera:'locked'})
   if(shot.set){
     Object.assign(shot,{effect:'still',material:'original'})
     Object.assign(shot.set,{dust:0,turn:0,tilt:0,roll:0})
     warnings.push('Add a stationary model as source. Its wet mask uses nominal falling speed in the rest pose. Individual drops can drift past the edge.')
   }
   return {shot,warnings}
 }
 if(controls!==undefined){
   if(kind!==undefined||query||ideas!==undefined)throw Error('Supply controls alone')
   return controlList(controls)
 }
 if(ideas!==undefined){
   if(kind!==undefined||query)throw Error('Supply ideas separately from kind and query')
   return effectIdeas(ideas)
 }
 const all=catalog(home),terms=query.toLowerCase().trim().split(/\s+/)
 if(kind&&!Object.hasOwn(all,kind))throw Error('Unknown particle category')
 return Object.fromEntries(Object.entries(all).filter(([k])=>!kind||k===kind).map(([k,rows])=>[k,
  Object.fromEntries(Object.entries(rows).filter(([id,v])=>terms.every(t=>(id+' '+(v.about||'')).toLowerCase().includes(t))))]))
}
export async function savePreset(home,{kind,name,preset}){
 validId(name)
 if(!['material','effect'].includes(kind))throw Error('Choose material or effect')
 if(Object.hasOwn(catalog(home)[kind],name))throw Error('Preset already exists. Choose another name.')
 const {about,set,colors}=preset||{}
 if(typeof about!=='string'||!about.trim()||!set||typeof set!=='object'||Array.isArray(set)||
   Object.keys(preset).some(k=>!['about','set','colors'].includes(k))||
   ['scene','target','midPose','count','face','picture'].some(k=>k in set))
   throw Error('A preset requires {about,set,colors?} with no model or asset references')
 const data=JSON.stringify(preset,null,2)
 if(Buffer.byteLength(data)>16384)throw Error('Preset exceeds 16 KiB')
 const act={world:'model',set:{...set,scene:{text:'A'},target:{text:'B'}},colors}
 await openVideo({size:[256,256],duration:2,acts:[act]},home,{plan:true})
 const dir=localDir(home)
 fs.mkdirSync(dir,{recursive:true})
 fs.writeFileSync(path.join(dir,kind+'.'+name+'.json'),data,{flag:'wx'})
 return {kind,name,preset}
}
function select(book,k,name){
 if(typeof name!=='string'||!Object.hasOwn(book[k],name))throw Error('Unknown '+k+' "'+name+'". Choose '+Object.keys(book[k]).join(', '))
 return book[k][name]
}
function source(base,v,count){
 if(typeof v==='string'){
   const file=inside(base,/\.[a-z0-9]+$/i.test(v)?v:v+'.json','particles')
   if(!/\.(glb|obj|stl|ply|rvp|json)$/i.test(file)||!fs.existsSync(file)||!fs.statSync(file).isFile())
     throw Error('Use an existing project scene, .glb, .obj, .stl, .ply, .geo.json or .rvp: '+v)
 }else if(v?.gears!==undefined){
   if(count!==undefined&&count>1e6)throw Error('gears: max count 1000000')
   gearSource(v,100)
 }else if(v?.design!==undefined){
   validateDesignSource(v,count)
 }else if(v?.rigidBodies!==undefined){
   if(Object.keys(v).some(k=>k!=='rigidBodies'))throw Error('rigidBodies: use separate layers for other sources')
 }else if(!v||!(typeof v.text==='string'||v.disc===true||v.street!==undefined||Array.isArray(v.strokes)||Array.isArray(v.parametric)||Array.isArray(v.objects)))throw Error('Expected a project model, scene, {strokes:[...]} or {text:"ROCCIA"}')
 return v
}
// The stock morph eases and trims the gesture. Pose paths express their
// own timing in morph units. Keep authored effects and formulas intact.
function attachTarget(base,params,target){
 params.target=source(base,target,params.count)
 params.morph??=params.midAt===undefined&&!params.posePath?'smooth(.12,.82,p)':'p'
}
function prepareFigure(layer){
 if(!layer||typeof layer!=='object')return layer
 const {source,set={}}=layer
 if(source?.held!==undefined&&source?.figure===undefined)throw Error('held requires source.figure')
 if(!source||typeof source!=='object'||source.figure===undefined)return layer
 if(Object.keys(source).some(k=>k!=='figure'&&k!=='held'))throw Error('figure: use layers for separate scenery')
 const figure=lineFigure(source.figure)
 if(set.motion?.kind==='walk'&&set.motion.figure!==undefined&&JSON.stringify(lineFigure(set.motion.figure))!==JSON.stringify(figure))
   throw Error('figure: motion and source dimensions differ')
 const {strokes,grips}=heldStrokes(figure,source.held)
 if(set.motion?.grips!==undefined&&JSON.stringify(set.motion.grips)!==JSON.stringify(grips))
   throw Error('figure: grips differ from held objects')
 const motion=set.motion?.kind==='walk'?{...set.motion,figure,phase:set.motion.phase??'beat',...(grips.length?{grips}:{})}:set.motion
 return {...layer,source:{strokes:[...figureStrokes(figure),...strokes]},set:motion===undefined?set:{...set,motion}}
}
// Validate the recipe first. Even a failed conversion never leaves a half-written work.
export async function particles(home,base,a,{vars,signals=[],overrides={},traceContext,rigidTracks}={}){
 const street=a.source?.street===undefined?null:lineStreet(a.source.street)
 if(street&&Object.keys(a.source).some(k=>k!=='street'))throw Error('street: use layers for separate subjects')
 const figure=a.source?.figure,held=a.source?.held
 const drawingInfo={},creature=a.source?.creature
 const prepare=(item,report)=>prepareFigure(prepareCreature(prepareStrokeLayers(prepareTrace(item,traceContext,report),report)))
 a=prepare(a,drawingInfo)
 const {name,count,time,source:src,target,material=src?.strokes||street?'line':'original',effect=target!==undefined?'morph':material==='line'||src?.design||src?.gears||src?.rigidBodies||a.set?.assembly!==undefined||a.set?.assemble!==undefined?'still':'resonance',
  mark=src?.disc?'letters':'pixel',camera,motion,environment,share=.28,set={},ambient={},layers:extras=[],background}=a
 const book=catalog(home)
 let act={marks:select(book,'mark',mark)}
 if(background){select(book,'background',background);act.background=background}
 if(!Array.isArray(extras)||extras.length>2)throw Error('Use up to two additional environment layers')
 if(street&&motion!==undefined&&(!motion||typeof motion!=='object'||Array.isArray(motion)))
   throw Error('street: motion needs camera options')
 const streetSet=street?{coilSpan:street.layout.near-street.layout.far,...(material==='line'?{bright:.21}:{})}:{}
 const resolved=extras.map(entry=>crossingLayer(entry,street))
 if(material==='line'&&mark==='pixel'){
   Object.assign(act.marks,{pixels:1,gain:.1,size:.45})
   act.light={shoulder:1}
 }
 if(mark!=='pixel')Object.assign(act.marks,{pixels:.32,size:.88})
 if(count!==undefined&&(!Number.isInteger(count)||count<100||count>1000000))throw Error('count must be 100..1000000')
 if((src?1:0)+(environment?1:0)+extras.length>3)throw Error('Use up to three worlds in a shot')
 if(!src&&!environment)throw Error('Choose source or environment')
 if(!src&&(name!==undefined||target!==undefined||a.material||a.effect||count||a.set||a.share!==undefined))throw Error('Model controls need a source')
 if(time!==undefined&&!name)throw Error('time selects a source pose for conversion. Supply a new name.')
 if(!environment&&(a.share!==undefined||a.ambient))throw Error('Use share and ambient with environment')
 if(['scene','face','count','target'].some(k=>k in set))throw Error('Use source, target or count outside set')
 const layers=[]
 let file
 if(src){
   source(base,src,count)
   if(name!==undefined)file='assets/'+validId(name)+'.rvp'
   const mat=select(book,'material',material),fx=select(book,'effect',effect)
   const params={scene:file||src,spin:0,dust:0,...mat.set,...fx.set,...streetSet,...set}
   if(fx.set?.elastic&&set.elastic&&typeof set.elastic==='object'&&!Array.isArray(set.elastic))
     params.elastic={...fx.set.elastic,...set.elastic}
   if(count!==undefined)params.count=count
   if(effect==='grooves'&&src?.disc===true)params.lastPart=set.lastPart??src.tracks??24
   if(target!==undefined){
     if(params.posePath&&a.effect===undefined&&set.morph===undefined)params.morph='p'
     attachTarget(base,params,target)
   }else if(params.morph)throw Error('Morph needs a target model or {text:"ROCCIA"}')
   if(fx.colors||mat.colors)act.colors={...mat.colors,...fx.colors}
   layers.push({name:'model',set:params})
 }
 if(environment){
   const env=select(book,'environment',environment)
   if(src&&!(share>=.005&&share<=.995))throw Error('Environment share must be 0.005..0.995')
   layers.push({name:env.name,set:{...env.set,...ambient},...(src?{share}:{})})
 }
 for(const entry of resolved){
   const extra=prepare(entry)
   if(!extra||typeof extra!=='object'||Object.keys(extra).some(k=>!['environment','source','target','set','share'].includes(k)))throw Error('Invalid layer')
   if(extra.target!==undefined&&extra.source===undefined)throw Error('Layer target requires source')
   if(extra.set&&['scene','face','target'].some(k=>k in extra.set))throw Error('Use layer source and target')

   if(extra.source!==undefined){
     if(extra.environment!==undefined)throw Error('Choose a model or an environment for each extra layer')
     const params={scene:source(base,extra.source,extra.set?.count),spin:0,dust:0,...(extra.source?.strokes||extra.source?.street?materials.line.set:{}),...extra.set}
     if(extra.target!==undefined)attachTarget(base,params,extra.target)
     layers.push({name:'model',set:params,share:extra.share??.17})
     continue
   }
   const env=select(book,'environment',extra.environment)
   layers.push({name:env.name,set:{...env.set,...extra.set},share:extra.share??.17})
 }
 const room=layers.find(l=>l.name==='room'),floor=layers.find(l=>l.name==='lattice'&&l.set.net!==1&&l.set.tilt!==90)
 if(room&&floor){
   room.set.floor=0
   floor.set.y=typeof room.set.height==='string'?'-0.36*('+room.set.height+')':-.36*(room.set.height??1800)
 }
 if(layers.reduce((sum,l)=>sum+(l.share??0),0)>.995)throw Error('Leave at least .005 share for the main subject')
 const hasCameraTrack=[...(a.bindings??[]),...(a.curves??[])].some(c=>c?.target?.startsWith?.('camera.'))
 const coilTracks=[...(a.bindings??[]),...(a.curves??[])].filter(c=>['set.coil','layers.0.set.coil'].includes(c?.target))
 const autoFold=street&&!camera&&!motion&&!hasCameraTrack&&['unroll','rewind'].includes(effect)&&
   typeof set.coil!=='object'&&!coilTracks.length&&String(set.coil??'').length<850
 const unfold=autoFold||camera==='unfold'
 const framing=unfold&&street?{...streetCamera(street,layers[0].set),...motion}:motion
 if(unfold)act.camera=particleCamera('unfold',framing)
 else if(street&&(!camera||camera==='locked'))act.camera=particleCamera('locked',{...street.motion,...motion})
 else if(camera||motion)act.camera=particleCamera(camera||'locked',motion)
 else if(room&&src)act.camera=particleCamera('locked',{lens:1150,tilt:floor?10:0})
 else if(floor)act.camera=particleCamera('locked',{tilt:24})
 else if(layers.some(l=>l.name==='lattice'))act.camera=particleCamera('locked')
 else if(src)act.camera=particleCamera(src.disc||src.strokes||material==='line'||layers[0].set.assemble!==undefined||layers[0].set.assembly!==undefined?'locked':'orbit',src.disc?{tilt:12}:{})
 if(layers.length===1){act.world=layers[0].name;act.set=layers[0].set}
 else act.world=layers
 for(const k of ['light','colors','marks'])if(overrides[k]!==undefined){
   if(!overrides[k]||typeof overrides[k]!=='object'||Array.isArray(overrides[k]))throw Error('Expected '+k+' object')
   act[k]={...act[k],...overrides[k]}
 }
 if(a.bindings||a.curves){
   const {directAct}=await import('./particle-score.js')
   act=directAct(act,{bindings:a.bindings,curves:a.curves})
 }
 if(unfold&&!hasCameraTrack){
   const model=Array.isArray(act.world)?act.world[0].set:act.set
   act.camera=particleCamera('unfold',framing,model?.coil)
   // Fewer projected pixels receive the same number of additive samples.
   // Preserve manual exposure and level curves.
   const authored=[...(a.bindings??[]),...(a.curves??[])].some(c=>['set.bright','layers.0.set.bright'].includes(c?.target))
   if(material==='line'&&model?.coil!==undefined&&!authored&&set.bright===undefined&&model.coilSpan===1670)
     model.bright='.21*(1-.54*smooth(0,.2,('+model.coil+')))'
 }
 // Carry a shared deformation through every model in a drawing after
 // compiling musical bindings. A layer can opt out with its own coil:0.
 if(Array.isArray(act.world)&&act.world[0].name==='model'){
   const main=act.world[0].set
   if(main.coil!==undefined)for(const layer of act.world.slice(1))if(layer.name==='model'){
     for(const key of ['coil','coilSpan','coilTilt','coilSpin','coilShear'])
       if(main[key]!==undefined&&layer.set[key]===undefined)layer.set[key]=main[key]
   }
 }
 // Planning skips GPU uploads. Validate inline generators before committing a recipe.
 for(const layer of layers)if(layer.name==='model'){
   if(layer.set.midPose!==undefined)source(base,layer.set.midPose,layer.set.count)
   for(const spec of [layer.set.scene,layer.set.target]){
     if(!spec||typeof spec!=='object'||spec.objects||spec.gears!==undefined||spec.design!==undefined)continue
     const {cloud}=await import('./cloud.js')
     await cloud(spec,100,{base,cache:false})
   }
 }
 const hits=Object.fromEntries([...signals,...(a.bindings||[]).map(b=>b.signal)].filter(k=>!Object.hasOwn(vars||{},k)).map(k=>[k,[]]))
 await openVideo({size:[256,256],duration:6,vars,rigidTracks,acts:[act],music:{timing:{hits}}},base,{plan:true})
 const pack=file?await bakeParticles(src,{base,file,count,time,storage:a.storage}):undefined
 if(figure!==undefined||street||creature!==undefined||drawingInfo.strokeLayers||drawingInfo.trace){
   if(creature!==undefined)drawingInfo.partsByName=Object.fromEntries(set.motion.map(j=>[j.name,j.firstPart]))
   else drawingInfo.partsByName??=street?.partsByName??Object.fromEntries(figureParts.map((key,i)=>[key,i]))
   if(street)drawingInfo.layout=street.layout
   if(held?.near)drawingInfo.partsByName.nearGrip=12
   if(held?.far)drawingInfo.partsByName.farGrip=11
   if(file){
     const {name,storage,time,project,...recipe}=a
     drawingInfo.shot={...recipe,source:file,material,effect,camera:camera??'locked',set}
     if(street){
       if(unfold){
         drawingInfo.shot.camera='unfold'
         drawingInfo.shot.motion=framing
       }else if(!camera||camera==='locked')drawingInfo.shot.motion={...street.motion,...motion}
       drawingInfo.shot.set={...streetSet,...set}
       if(unfold&&set.bright===undefined)delete drawingInfo.shot.set.bright
       if(resolved.length)drawingInfo.shot.layers=resolved
     }
   }
 }
 return {...pack,...drawingInfo,act,next:'Insert act into write.data.acts. Set music.timing for waves, then sheet, check and render a draft.'}
}

const partStats=id=>({id,count:0,min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]})
function includePoint(part,data,j){
 part.count++
 for(let i=0;i<3;i++){
   part.min[i]=Math.min(part.min[i],data[j+i])
   part.max[i]=Math.max(part.max[i],data[j+i])
 }
}

// Validated IDs are 24-bit. Only exceptionally fragmented packs need the
// 2 MiB membership table. Enumerate set bits in numeric order, stopping
// at the end of the requested page without materialising all IDs.
function partPage(bits,offset,limit){
 const page=new Map()
 for(let i=0;i<bits.length&&page.size<limit;i++){
   for(let word=bits[i];word&&page.size<limit;word&=word-1){
     if(offset>0){offset--;continue}
     const id=i*32+31-Math.clz32(word&-word)
     page.set(id,partStats(id))
   }
 }
 return page
}

// Pagination applies to parts only. A row is an immutable rest sample, while
// a box centre need not lie on the object or coincide with a joint.
export function inspectPack(base,file,{offset=0,limit=32,index,metresPerUnit,recognize}={}){
 if(typeof file!=='string'||!file.toLowerCase().endsWith('.rvp'))throw Error('Choose a project .rvp file')
 if(!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>128)throw Error('Use offset >= 0 and limit 1..128')
 if(index!==undefined&&(!Number.isSafeInteger(index)||index<0))throw Error('index must be a zero-based RVP row number')
 if(metresPerUnit!==undefined&&(!Number.isFinite(metresPerUnit)||metresPerUnit<=0))
   throw Error('metresPerUnit must be a finite positive number')
 const source=inside(base,file,'particles'),partsById=new Map()
 let recognition
 if(recognize!==undefined&&recognize!==false){
   if(recognize!==true&&(!recognize||typeof recognize!=='object'||Array.isArray(recognize)||'metresPerUnit' in recognize))
     throw Error('Use recognize:true or {ids,manual,maxError,orthogonalGrid,parallel} and a top-level metresPerUnit')
   recognition=recognitionCollector({...recognize,metresPerUnit})
 }
 const bounds=metresPerUnit===undefined?null:partStats(0)
 let point,bits,totalParts=0
 // Merge partial bounds once instead of processing every position twice.
 function mergeBounds(){
   if(!bounds)return
   for(const {min,max} of partsById.values())for(let i=0;i<3;i++){
     bounds.min[i]=Math.min(bounds.min[i],min[i])
     bounds.max[i]=Math.max(bounds.max[i],max[i])
   }
 }
 function mark(id){
   const word=id>>>5,mask=1<<(id&31)
   if(!(bits[word]&mask)){bits[word]|=mask;totalParts++}
 }
 const meta=visitParticlePack(source,undefined,(data,first)=>{
   recognition?.collect(data)
   if(index!==undefined&&index>=first&&index<first+data.length/12){
     const j=(index-first)*12
     point={index,part:data[j+11],position:[data[j],data[j+1],data[j+2]]}
   }
   for(let j=0;j<data.length;j+=12){
     const id=data[j+11]
     if(!bits){
       const part=partsById.get(id)
       if(part){includePoint(part,data,j);continue}
       if(partsById.size<4096){
         const next=partStats(id||0)
         partsById.set(id,next)
         includePoint(next,data,j)
         continue
       }
       mergeBounds()
       bits=new Uint32Array(1<<19)
       for(const key of partsById.keys())mark(key)
       partsById.clear()
     }
     mark(id)
     if(bounds)includePoint(bounds,data,j)
   }
 })
 const {count,identity}=meta
 if(index!==undefined&&index>=count)throw Error('index outside RVP rows 0..'+(count-1))
 let parts
 if(bits){
   const page=offset<totalParts?partPage(bits,offset,limit):new Map()
   parts=[...page.values()]
   if(page.size){
     const check=visitParticlePack(source,undefined,data=>{
       for(let j=0;j<data.length;j+=12){
         const part=page.get(data[j+11])
         if(part)includePoint(part,data,j)
       }
     })
     if(check.identity!==identity||check.count!==count||parts.some(p=>!p.count))
       throw Error('RVP changed while inspecting parts')
   }
 }else{
   mergeBounds()
   totalParts=partsById.size
   parts=[...partsById.values()].sort((a,b)=>a.id-b.id).slice(offset,offset+limit)
 }
 for(const part of parts)part.center=part.min.map((x,i)=>(x+part.max[i])/2)
 const result={file,count,totalParts,offset,parts,more:Math.max(0,totalParts-offset-limit)}
 if(recognition)result.recognition=recognition.finish(source,meta)
 if(point)result.point=point
 if(metresPerUnit!==undefined){
   const metres=x=>{
     const v=x*metresPerUnit
     if(!Number.isFinite(v)||(x!==0&&v===0))throw Error('metresPerUnit outside numeric range for this geometry')
     return v
   }
   const metric=({min,max})=>({min:min.map(metres),max:max.map(metres),size:max.map((x,i)=>metres(x-min[i]))})
   result.metresPerUnit=metresPerUnit
   result.boundsMetres=metric(bounds)
   for(const part of parts)part.boundsMetres=metric(part)
   if(result.point)result.point.positionMetres=result.point.position.map(metres)
 }
 return result
}
