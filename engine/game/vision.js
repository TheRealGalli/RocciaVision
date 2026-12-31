// Node-side adapter for a native particle_video model shot. Only numeric
// joint data crosses the host boundary. Never evaluate text in the browser.
import {compileParticleMotion} from '../core/particle-motion.js'
import {macroShot} from '../particle-macro.js'
import {fn,parse,vars} from '../formula.js'
import {createPrecision,updatePrecision} from './precision.js'
import {createClock} from './clock.js'
import {createRhythm} from './rhythm.js'
import {createRig,createMotionLayer} from './animation.js'

const record=o=>o&&typeof o==='object'&&!Array.isArray(o)
const channels=['rotate','shift','scale']
const signals=['kick','kickMotion','snare','hat','bass','harmony','effects','voice','energy','rise','impact']
function check(ok,message){
  if(!ok)throw RangeError('vision shot: '+message)
}

function compileModel(spec,hz,getRhythm,budget,parts){
  const {shot,duration,at}=spec
  check(Object.keys(spec).every(k=>['shot','metresPerUnit','duration','at'].includes(k)),'unexpected model field')
  check(record(shot)&&typeof shot.source==='string'&&/\.rvp$/i.test(shot.source),'expected shot.source RVP')
  if(shot.macro!==undefined){
    macroShot(shot,0,[shot])
    check(spec.metresPerUnit===undefined||spec.metresPerUnit===shot.macro.metresPerUnit,
      'metresPerUnit conflicts with shot.macro')
  }
  const metresPerUnit=shot.macro?.metresPerUnit??spec.metresPerUnit
  check(Number.isFinite(metresPerUnit)&&metresPerUnit>0,'explicit positive metresPerUnit required')
  const {from=0,set={}}=shot
  check(record(set)&&Number.isFinite(from)&&from>=0&&from<=86400,'invalid set or shot.from in seconds')
  check(!['target','cue','layers','bindings','curves','slowMotion'].some(k=>shot[k]!==undefined),
    'use a single model without morph, cue, layers, bindings, curves or slowMotion')
  check(Object.keys(set).every(k=>['motion','size','spin','dust'].includes(k))&&
    (set.size===undefined||set.size===900)&&(set.spin===undefined||set.spin===0)&&(set.dust===undefined||set.dust===0),
    'only set.motion with neutral size 900, spin 0 and dust 0 is supported')
  check(duration===undefined||Number.isFinite(duration)&&duration>0&&duration<=900&&from+duration<=86400,'duration in seconds')
  check(at===undefined||Number.isFinite(at)&&at>=0&&at<=duration,'at outside local shot duration')
  const model={source:shot.source,count:shot.count===undefined?262144:shot.count}
  check(Number.isSafeInteger(model.count)&&model.count>=100&&model.count<=1000000,'shot.count must be 100..1000000')
  const joints=set.motion===undefined?[]:set.motion
  check(Array.isArray(joints),'expected rigid set.motion array')
  check(!joints.some(j=>j?.rigid!==undefined),'rigid poses require offline particle_video')
  const compiled=compileParticleMotion(joints)
  check(!compiled.physical,'strings need an offline video, use rigid parts for interactive contacts')
  const motion=new Array(joints.length),expressions=new Map(),outputs=[]
  const frames=at===undefined&&duration!==undefined?Math.ceil(duration*hz)+1:1
  const names=['t','T','p','beat','bar',...signals]
  let needsRhythm=false
  for(const j of compiled){
    check(j.pivot.every(Number.isFinite),'pivot must be constant')
    const out=motion[j.id]={...joints[j.id]}
    for(const field of channels){
      const base=out[field]=j[field].slice()
      for(let axis=0;axis<3;axis++){
        const src=base[axis]
        if(Number.isFinite(src))continue
        check(typeof src==='string','speed integration needs an offline bake')
        check(duration!==undefined,'formulas need duration')
        let index=expressions.get(src)?.index
        if(index===undefined){
          budget.left-=frames
          check(budget.left>=0,'too many samples, shorten duration or use at')
          const used=vars(parse(src))
          for(const name of used){
            check(names.includes(name),'unsupported formula variable '+name)
            if(!['t','T','p'].includes(name))needsRhythm=true
          }
          index=expressions.size
          expressions.set(src,{index,read:fn(src,names),values:[]})
        }
        outputs.push({id:j.id,field,axis,index})
      }
    }
  }
  if(!outputs.length)return {model,motion,scale:metresPerUnit}
  const rhythm=needsRhythm?getRhythm():null,score={},args=new Array(names.length).fill(0)
  for(let i=0;i<frames;i++){
    const t=at??Math.min(duration,i/hz)
    args[0]=t;args[1]=from+t;args[2]=t/duration
    if(rhythm){
      rhythm.sample(args[1],score)
      args[3]=score.beat;args[4]=score.bar
      for(let k=0;k<signals.length;k++)args[5+k]=score.signals[signals[k]]??0
    }
    for(const {read,values} of expressions.values()){
      const value=read(...args)
      check(Number.isFinite(value)&&Math.abs(value)<=1e8,'invalid formula result at '+t+' s')
      values.push(value)
    }
  }
  const curves=Array.from(expressions.values(),entry=>entry.values)
  for(const {id,field,axis,index} of outputs){
    const values=curves[index]
    check(field!=='scale'||values.every(v=>v>=1e-8),'scale must stay positive')
    motion[id][field][axis]=values[0]
  }
  const track=frames>1?{hz,outputs,curves}:undefined
  // Check composed transforms too, including nested scales that could
  // overflow partway through playback. One scan per model, not per actor.
  const rig=createRig(motion)
  if(track){
    const layer=createMotionLayer(motion,track),layers=[layer]
    // An initially circular part may become elliptical later. Check each
    // distinct local axis on its joint once per sample before page startup.
    const probes=new Map()
    for(const p of parts){
      const slot=rig.index(p.id)
      if(slot<0)continue
      const g=createPrecision(p,metresPerUnit)
      const key=slot+':'+g.kind+':'+(g.local??'')
      if(!probes.has(key))probes.set(key,{g,id:p.id})
    }
    const checks=Array.from(probes.values())
    for(let i=0;i<frames;i++){
      layer.readMotion(i/hz);rig.sample(layers)
      for(const {g,id} of checks)updatePrecision(g,rig,id,1,0,true)
    }
  }
  return {model,motion,scale:metresPerUnit,track}
}

// A file reference selects one unmodified source shot, not a rendered act.
// Audio and paths stay on the host. A film's timing must never restart or
// replace an independent gameplay beat clock.
function reference(spec,read){
  const {file,index}=spec.shot
  check(typeof file==='string'&&Number.isInteger(index)&&index>=0&&
    Object.keys(spec.shot).every(k=>k==='file'||k==='index'),'expected shot.file and zero-based index')
  const {video={},shots,rigid}=read(file)
  check(rigid===undefined,'a rigid simulation requires offline particle_video')
  check(Array.isArray(shots)&&shots.length<=128&&index<shots.length&&record(shots[index]),'shot index outside recipe')
  const shot=shots[index],from=shot.from??0,end=index+1<shots.length?shots[index+1]?.from:video.duration
  check((index===0?from===0:shot.from!==undefined)&&Number.isFinite(from)&&
    (end===undefined?index+1===shots.length:Number.isFinite(end)&&end>from),'shot boundaries must be seconds')
  const duration=end===undefined?spec.duration:end-from
  check(spec.duration===undefined||Number.isFinite(spec.duration)&&Math.abs(duration-spec.duration)<1e-9,
    'duration conflicts with recipe')
  return {resolved:{...spec,shot,duration},music:video.music}
}

export function prepareVision(config,{read,readTiming}={}){
  const entries=Object.entries(config.models??{}).filter(([,v])=>record(v)&&Object.hasOwn(v,'shot'))
  if(!entries.length)return config
  check(entries.length<=1024,'too many shot models')
  check(config.motionTracks===undefined&&config.modelMarkers===undefined,'motionTracks and modelMarkers reserved')
  const {dt}=createClock(config.clock),hz=Math.round(1/dt)
  const models={...config.models},shared=new Map(),tracks=Object.create(null)
  const markers=Object.create(null)
  const budget={left:262144}
  const clocks=new Map()
  function rhythm(music){
    if(!clocks.has(music)){
      check(!music?.framePeaks?.length,'framePeaks needs the film exposure clock')
      clocks.set(music,createRhythm(readTiming&&music!==undefined?readTiming(music):music))
    }
    return clocks.get(music)
  }
  const solids=new Map()
  for(const a of [config.player,...(config.actors??[])]){
    if(!a?.key)continue
    for(const p of a.parts??a.fitParts??[]){
      if(p?.box===undefined&&p?.cylinder===undefined)continue
      if(!solids.has(a.key))solids.set(a.key,[])
      solids.get(a.key).push(p)
    }
  }
  for(const [key,spec] of entries){
    const ref=spec.shot?.file!==undefined
    if(ref)check(typeof read==='function','use prepareGame for file references')
    const {resolved,music}=ref?reference(spec,read):{resolved:spec,music:config.music}
    const item=compileModel(resolved,hz,()=>rhythm(music),budget,solids.get(key)??[])
    const macro=resolved.shot.macro
    if(macro?.index!==undefined)markers[key]={index:macro.index,part:macro.part}
    models[key]=item.model
    shared.set(key,item)
    if(item.track)tracks[key]=item.track
  }
  function bind(actor){
    const item=shared.get(actor.key)
    if(!item)return actor
    check(actor.motion===undefined&&(actor.scale===undefined||actor.scale===item.scale),
      'actor motion or scale conflicts with '+actor.key)
    return {...actor,scale:item.scale,...(item.motion.length?{motion:item.motion}:{})}
  }
  for(const v of config.instances??[])check(!shared.has(v.key),'use an actor for a shot model')
  check(!shared.has(config.projectile?.key),'use an actor for a shot model')
  const result={...config,models}
  if(config.player)result.player=bind(config.player)
  if(config.actors)result.actors=config.actors.map(bind)
  if(Object.keys(tracks).length)result.motionTracks=tracks
  if(Object.keys(markers).length)result.modelMarkers=markers
  return result
}

export function rowAnchor(rows,index,part){
  check(Number.isSafeInteger(index)&&index>=0&&Number.isSafeInteger(part)&&part>=0&&part<=0xffffff,
    'expected marker index and part')
  check(rows&&index<rows.length/12,'marker actor or index outside loaded prefix')
  const start=index*12
  check(rows[start+11]===part,'marker part mismatch at index '+index)
  return [rows[start],rows[start+1],rows[start+2]]
}

// Resolve a short list on the Node side, against the same decoded prefix
// uploaded for this actor. A browser never gets the project path or needs
// to read back the model. The part is a guard against a changed source.
export function resolveMarkers(config,clouds,markers){
  check(Array.isArray(markers)&&markers.length>0&&markers.length<=32,'expected 1..32 markers')
  return markers.map(m=>{
    check(record(m)&&Object.keys(m).every(k=>['actor','part','index'].includes(k)),'invalid marker fields')
    const {actor}=m
    check(Number.isSafeInteger(actor)&&actor>=0,'expected marker actor')
    const spec=actor===0?config.player:config.actors?.[actor-1]
    const {index,part}=m.index===undefined&&m.part===undefined?(config.modelMarkers?.[spec?.key]??{}):m
    const rows=clouds.get(spec?.key)
    return {actor,index,part,anchor:rowAnchor(rows,index,part)}
  })
}
