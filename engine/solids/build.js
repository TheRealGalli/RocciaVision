import {filmFrames} from './frame-count.js'
import {normalizeScene} from './schema.js'
import {toolkit} from '../toolkit/index.js'

function timedBase(base,sync){
  if(Object.hasOwn(base,'duration'))return base
  const {duration}=sync.clock
  if(duration<.01||duration>300)
    throw new RangeError('build: cannot inherit AV duration '+duration+' s. Solids requires 0.01..300 s. '+
      'Adjust the AV section or set base.duration and select sync samples inside that interval.')
  // Apply the verified clock before checking the camera or any existing keys.
  // Copy descriptors so inherited timing cannot trigger base getters.
  const copy=Object.create(Object.getPrototypeOf(base),Object.getOwnPropertyDescriptors(base))
  return Object.defineProperty(copy,'duration',{value:duration,enumerable:true})
}

function timingWarnings(scene,{duration,fps,frames:sourceFrames},grid){
  const warnings=[]
  const frames=filmFrames(scene)
  const seconds=frames/scene.fps
  if(Math.abs(scene.duration-duration)>1e-10)
    warnings.push('Explicit base.duration '+scene.duration+' s differs from AV duration '+duration+
      ' s. Sync keys keep their original times and hold their endpoint values outside the sampled interval.')
  if(Math.abs(seconds-scene.duration)>1e-10)
    warnings.push('At '+scene.fps+' fps, '+frames+(frames===1?' frame covers ':' frames cover ')+Number(seconds.toFixed(9))+
      ' s for a scene of '+scene.duration+' s. Choose a matching frame rate for an exact end time.')
  if(scene.fps===fps && scene.duration===duration && sourceFrames!==frames)
    warnings.push('The verified AV clock has '+sourceFrames+' frames. The film rounds the half-frame boundary to '+frames+
      ' frames. Use an integral frame duration for identical clocks.')
  if(grid){
    const from=grid.fromFrame??0
    const end=from+(grid.frames??sourceFrames-from)
    if(from>0||end<Math.min(sourceFrames,Math.ceil(scene.duration*fps-1e-10)))
      warnings.push('Partial AV grid. Using source frames '+from+' through '+(end-1)+' of '+sourceFrames+
        '. Outside this interval the sync controls hold their endpoint values.')
  }
  return warnings
}

export async function build(spec){
  if(!spec||typeof spec!=='object'||Array.isArray(spec))throw Error('build expects a JSON object')
  for(const key of Object.keys(spec)){
    if(!['base','assembly','recipes','lighting','camera','sync'].includes(key))throw Error('build: unknown field '+key)
  }
  let {base={}}=spec
  if(!base||typeof base!=='object'||Array.isArray(base))throw Error('build.base expects scene properties')
  const call=area=>toolkit({area,input:spec[area]})
  const timing={}
  if(spec.sync!==undefined){
    try{
      timing.sync=await call('sync')
    }catch(error){
      if(error.message?.includes('4096 samples per page'))
        throw new RangeError('build: select up to 4096 samples per page with sync.grid or sync.times. '+
          'Automatic AV duration must be in 0.01..300 s. For other lengths set base.duration explicitly.')
      throw error
    }
    base=timedBase(base,timing.sync)
  }
  if(spec.lighting!==undefined)base={...base,lights:(await call('lighting')).lights}
  let scene,idMap
  if(spec.assembly!==undefined){
    if(spec.recipes!==undefined)throw Error('build: choose assembly or recipes')
    const {fromAssembly}=await import('./assembly.js')
    const assembly=await call('assembly')
    if(!assembly.pass)throw Error('assembly checks failed. Run vision_toolkit with area assembly to inspect')
    ;({scene,idMap}=fromAssembly(assembly,base))
  }else if(spec.recipes!==undefined){
    if(spec.recipes?.op!=='expand'||base.objects!==undefined)throw Error('use recipes.expand with no base.objects')
    const output=await call('recipes')
    scene=normalizeScene({...output.scene,...base})
  }else scene=normalizeScene(base)
  if(spec.camera!==undefined||timing.sync){
    const {applyTiming,exceedsCut}=await import('./timing.js')
    if(spec.camera!==undefined)timing.camera=await call('camera')
    if(timing.sync?.samples.some(row=>exceedsCut(row.time,scene.duration)))
      throw new RangeError('build: sync samples exceed base.duration. Reduce sync.grid or sync.times, or extend the scene.')
    if(timing.camera&&exceedsCut(timing.camera.duration,scene.duration))
      throw new RangeError('build: camera.duration exceeds scene duration '+scene.duration+' s. Shorten the camera move or set a longer base.duration.')
    scene=applyTiming(scene,timing)
  }
  const warnings=timing.sync?timingWarnings(scene,timing.sync.clock,spec.sync.grid):[]
  return {scene,...(idMap?{idMap}:{}),...(warnings.length?{warnings}:{})}
}
