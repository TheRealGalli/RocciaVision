import {filmFrames} from './frame-count.js'
import {sampleTrack} from './motion.js'
import {checkCamera, number} from './schema-values.js'

// Both backends use the same shutter grid. Keep operation order identical,
// including at exact cuts, and clamp to the scene on either side.
export function exposureTime(t,k,samples,shutter,fps,duration) {
  const frame=Math.round(t*fps),steps=2*samples,d=2*k+1-samples
  let time=t
  if(d&&shutter){
    if(t===frame/fps){
      // Divide once at a frame centre. Adding rounded seconds separately
      // can move a sample just before a hold key (6/25 - .25/25 < .23).
      // Decimal shutter fractions up to six places and the common 1001
      // clocks fit exactly as integers up to the 18000-frame limit.
      const unit=Math.round(shutter*1e6)
      const scale=unit/1e6===shutter?1e6:1
      const rate=Math.round(fps*1001)
      const ticks=frame*steps*scale+d*(scale===1?shutter:unit)
      time=rate/1001===fps?ticks*1001/(rate*steps*scale):ticks/(fps*steps*scale)
    }else{
      // Do not snap an arbitrary still time to an adjacent frame.
      time=t+((k+.5)/samples-.5)*shutter/fps
    }
  }
  return Math.max(0,Math.min(duration,time))
}

// Film only, on a normalized scene. An eye/target pair can be valid at every
// key and still collapse mid-shot, even between two frame centres.
export function checkCameraSamples(scene,{fps=scene.fps,temporal=1,shutter=.5,signal}={}) {
  number(fps,1,60,'fps')
  number(temporal,1,8,'temporal',true)
  number(shutter,0,1,'shutter')
  signal?.throwIfAborted()
  const eye=scene.tracks.find(track=>track.path==='camera.eye')
  const target=scene.tracks.find(track=>track.path==='camera.target')
  // validateTracks already checked the composed poses at the union of keys.
  const moves=track=>track && track.ease!=='hold' && track.keys.length>1
  if (!moves(eye) && !moves(target)) return 0
  const camera={...scene.camera}
  const frames=filmFrames(scene,fps)
  const samples=shutter?temporal:1
  for (let frame=0;frame<frames;frame++) {
    signal?.throwIfAborted()
    for (let k=0;k<samples;k++) {
      const time=exposureTime(frame/fps,k,samples,shutter,fps,scene.duration)
      if (eye) camera.eye=sampleTrack(eye,time)
      if (target) camera.target=sampleTrack(target,time)
      try {
        checkCamera(camera)
      } catch (error) {
        throw new RangeError('film frame '+frame+', sample '+(k+1)+'/'+samples+
          ' at '+time+'s: '+error.message,{cause:error})
      }
    }
  }
  return frames*samples
}
