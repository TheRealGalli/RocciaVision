// Compile camera moves into the ordinary fields of a Vision act. Motion uses
// the act's p, including musical cue retiming, and can be evaluated out of order.
import {coilDistance} from './coil-camera.js'
export const cameraCatalog = {
  unfold: {about:'Pull back during an unroll or rewind. Distance pair is the street view and the widest view.',distance:[960,1850],lens:730},
  orbit: {about:'Orbit the target from left to right.', turn:[-32,32], tilt:10},
  dolly: {about:'Push in along the viewing axis.', distance:[2250,1480]},
  crane: {about:'Rise in an arc while keeping the target framed.', tilt:[-12,32]},
  dive: {about:'Move inside a particle field with a wide lens.', distance:[2050,180], tilt:[32,0], lens:920},
  locked: {about:'Hold the camera and focus at the target.'},
  vertigo: {about:'Dolly zoom. The target plane keeps its size as the perspective changes.', distance:[2350,1230], lens:1950},
  loop: {about:'Make one full revolution and return to the opening view.', turn:[0,360], tilt:9}
}

const limits = {
  // Stage clips geometry less than 14 units in front of the camera.
  distance:[16,1e6], lens:[1,1e6], turn:[-36000,36000], tilt:[-90,90],
  roll:[-36000,36000], blur:[0,100], air:[0,100], depthTint:[-1,1]
}
const defaults = {distance:1750,lens:1500,turn:0,tilt:0,roll:0,blur:0,air:0,depthTint:0}
const keys = [...Object.keys(defaults),'target','targetEnd','easing']
function validate(key,values,size,range) {
  const [lo,hi]=range
  if(!Array.isArray(values)||values.length!==size||!Array.from(values).every(v=>Number.isFinite(v)&&v>=lo&&v<=hi))
    throw Error(`particleCamera: ${key} needs ${size} numbers in [${lo}, ${hi}]`)
  return values
}

// Each numeric control may be fixed or [start,end]. Target coordinates are
// world units, positive Y up. Angles in degrees are intentionally unwrapped.
export function particleCamera(preset='orbit',options={},coil='smooth(0,1,p)') {
  if(typeof preset!=='string'||!Object.hasOwn(cameraCatalog,preset))
    throw Error('particleCamera: choose '+Object.keys(cameraCatalog).join(', '))
  if(!options||typeof options!=='object'||Array.isArray(options))throw Error('particleCamera: expected options object')
  for(const key of Object.keys(options))if(!keys.includes(key))throw Error('particleCamera: unknown option '+key)
  const {target=[0,0,0],targetEnd=target,easing='smooth'}=options
  for(const [key,value] of Object.entries({target,targetEnd}))validate(key,value,3,[-1e6,1e6])
  if(!['smooth','linear'].includes(easing))throw Error('particleCamera: easing must be smooth or linear')
  const progress=easing==='smooth'?'smooth(0,1,p)':'p'
  const move=(a,b)=>a===b?a:`mix(${a},${b},${progress})`
  const settings={...defaults,...cameraCatalog[preset],...options}
  const out={}
  for(const key of Object.keys(defaults)){
    const v=settings[key]
    const pair=validate(key,Array.isArray(v)?v:[v,v],2,limits[key])
    if(key==='lens'&&preset==='vertigo'){
      if(Array.isArray(v))throw Error('particleCamera: vertigo needs just the starting lens')
      const d=settings.distance
      if(Array.isArray(d))pair[1]=v*d[1]/d[0]
      validate('vertigo lens',pair,2,limits.lens)
    }
    out[key]=preset==='unfold'&&key==='distance'?coilDistance(pair,coil):move(...pair)
  }
  out.focus=out.distance
  for(const [i,key] of ['x','y','z'].entries())out[key]=preset==='unfold'&&target[i]!==targetEnd[i]?
    coilDistance([target[i],targetEnd[i]],coil):move(target[i],targetEnd[i])
  return out
}
