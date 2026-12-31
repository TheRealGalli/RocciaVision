import {compileHeatSource} from './core/heat-source.js'
import {planCue} from './core/cue.js'
import {strikeTransit,strikeTimes,thermalTail} from './strike-timing.js'
import arc from './core/worlds/arc.js'
import {atmospherePresets} from './effect-ideas.js'
import {localFrame} from './rain-metres.js'

// Coordinates and speed are in scene units unless an upright metric
// frame is supplied. Every output coordinate is in the rendered scene.
const allowed=['from','to','frame','speed','forModel','radius','seed','branches','electrodes','pulse','strike']
const preset=atmospherePresets.discharge.set
const native=key=>preset[key]??arc.set[key][0]
const degrees=180/Math.PI
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x))
function number(v,label,lo,hi){
  if(!Number.isFinite(v)||v<lo||v>hi)throw RangeError('arcAnchors.'+label+' must be in '+lo+'..'+hi)
  return v
}

// Conservative all-phase sphere for the visible particles of w_arc.
// Each noise component is d*(1.12+.78*cos(phi))+e*1.28*sin(phi),
// with |d|,|e| <= .5. The waist is 1-4*y²/span², so squared distance
// to the midpoint is bounded by a convex function of y².
function envelope({span,branches,electrodes,pulse}){
  const noise=.5*(1.12+Math.hypot(.78,1.28))
  const rough=native('roughness'),width=native('width'),depth=native('depth')
  const bow=noise*span*(.24*native('bend')+.05*rough)
  const lane=native('filaments')>1?noise*Math.min(11*width,.044*span):0
  const spray=width*10.72*(1+.19*pulse)
  const centre=r=>Math.max(.5*span,r*Math.hypot(1,depth))
  const main=centre(bow+lane)+spray
  const unit=Math.min(.053*span,58)
  const metal=electrodes>0?Math.hypot(.5*span+unit,.82*unit):0
  // A fork splits by t<=.67 and adds at most .39 of the branch run.
  const jog=rough*noise*.265*Math.hypot(1,1,.93)
  const fork=branches>0?centre(bow)+native('reach')*Math.max(1,depth)*(1.06+1.39*jog)+.72*spray:0
  return Math.max(main,metal,fork)*1.00001
}

// A broadside view keeps even a Z-aligned channel visible. Enclose the
// stationary subject at the origin and the complete arc in one sphere.
function framing(midpoint,arcRadius,subject,turn){
  const offset=Math.hypot(...midpoint)
  let target=midpoint.slice(),r=arcRadius
  if(subject>0&&offset+subject>r){
    r=Math.max(subject,(offset+subject+arcRadius)/2)
    target=offset?midpoint.map(v=>v*((r-subject)/offset)):[0,0,0]
  }
  const lens=1270
  const distance=Math.ceil(Math.max(16,r+16,r*Math.hypot(1,lens/(.44*1080))))
  if(distance>1e6)throw RangeError('arcAnchors exceed the camera range. Rescale the scene.')
  return {turn,tilt:0,lens,target,distance}
}

function object(v,keys,label){
  if(!v||typeof v!=='object'||Array.isArray(v))throw TypeError(label+' requires an object')
  for(const key of Object.keys(v))if(!keys.includes(key))throw TypeError('Unknown '+label+'.'+key)
}
function singleStrike(strike,shot,to,s){
  object(strike,['at','cue','align','decay','heat'],'arcAnchors.strike')
  const timed=strike.cue!==undefined
  if((strike.at!==undefined)===timed)throw Error('arcAnchors.strike needs exactly one of at and cue')
  if(!timed&&strike.align!==undefined)throw Error('arcAnchors.strike.align needs cue')
  const decay=number(strike.decay===undefined ? .27 : strike.decay,'strike.decay',.06,10)
  shot.ambient.strikeDecay=decay
  let result
  if(timed){
    const {align='launch'}=strike
    if(align!=='launch'&&align!=='arrival')throw Error('arcAnchors.strike.align must be launch or arrival')
    // Validate the request now. A real time is resolved only in particle_video.
    planCue({from:0,to:1,fps:30,cue:strike.cue})
    shot.cue={at:.5,easing:'c2',...strike.cue}
    shot.strikeTiming=align
    result={align}
  }else{
    const at=number(strike.at,'strike.at',0,86400)
    result=strikeTimes(at,{...shot.ambient,reach:native('reach')})
    if(result.arrival>86400)throw RangeError('arcAnchors.strike arrival exceeds 86400 s')
    shot.ambient.strikeAt=result.launch
  }
  if(strike.heat!==undefined){
    if(!shot.set)throw Error('arcAnchors.strike.heat needs forModel')
    const h=strike.heat
    object(h,['amount','radius','speed','rise','hold','cooldown','attenuation','phaseChange','vapor'],'arcAnchors.strike.heat')
    const {vapor=0}=h
    number(vapor,'strike.heat.vapor',0,.25)
    const mist=vapor>0
    const {amount=mist ? .93 : .82,radius,speed,rise=.08,hold=mist ? .6 : .18,
      cooldown=mist ? 1.05 : .78,attenuation=.65,phaseChange=mist}=h
    const source={center:to.slice(),radius:radius===undefined?240:number(radius,'strike.heat.radius',0,1e30)/s,
      speed:speed===undefined?960:number(speed,'strike.heat.speed',0,1e30)/s,
      ...(timed?{}:{from:result.arrival}),rise,hold,cooldown,attenuation,phaseChange,pulse:0,...(mist?{vapor}:{})}
    const rows=compileHeatSource(source)
    if(mist)shot.set.wet=1
    Object.assign(shot.set,{heat:number(amount,'strike.heat.amount',0,1),heatSource:source})
    if(!timed)Object.assign(result,thermalTail(result.arrival,rows,vapor))
  }
  return result
}

export function arcAnchors(spec){
  if(!spec||typeof spec!=='object'||Array.isArray(spec))throw TypeError('arcAnchors requires an object')
  for(const key of Object.keys(spec))if(!allowed.includes(key))throw TypeError('Unknown arcAnchors.'+key)
  const {forModel=false,seed=native('seed'),branches=native('branches'),
    electrodes=native('electrodes'),pulse=native('pulse')}=spec
  if(typeof forModel!=='boolean')throw TypeError('arcAnchors.forModel must be a boolean')
  if(!forModel&&spec.radius!==undefined)throw Error('arcAnchors.radius needs forModel')
  if(!Number.isInteger(seed))throw TypeError('arcAnchors.seed must be an integer')
  number(seed,'seed',0,65535)
  number(branches,'branches',0,24)
  number(electrodes,'electrodes',0,1)
  number(pulse,'pulse',0,2)
  const {point,s}=localFrame(spec.frame===undefined?{scale:1}:spec.frame)
  const from=point(spec.from,'arcAnchors.from'),to=point(spec.to,'arcAnchors.to')
  const delta=to.map((v,i)=>v-from[i]),length=Math.hypot(...delta)
  if(!(length>0)||!Number.isFinite(length))throw RangeError('arcAnchors needs two distinct finite points')
  const midpoint=from.map((v,i)=>v+.5*delta[i])
  const direction=delta.map(v=>v/length)
  const [dx,dy,dz]=direction,horizontal=Math.hypot(dx,dz)
  // giro applies roll Z, tilt X, then turn Y. With roll zero the image
  // of local +Y is (sin(turn)*sin(tilt), cos(tilt), cos(turn)*sin(tilt)).
  const turn=horizontal?Math.atan2(dx,dz)*degrees:0
  const tilt=Math.atan2(horizontal,dy)*degrees
  const eye=horizontal?turn+(turn>0?-90:90):0
  let span=native('span'),speed=native('speed')
  if(spec.speed!==undefined){
    if(!Number.isFinite(spec.speed)||spec.speed<=0)throw RangeError('arcAnchors.speed must be positive')
    const time=length/(spec.speed/s)
    // Keep the requested speed exact in scene units. Both span and
    // propagation speed have independent clamps in the world shader.
    if(!(time>=1/60-1e-14&&time<=20+1e-11))
      throw RangeError('arcAnchors needs a transit time from 1/60 to 20 seconds')
    span=clamp(span,Math.max(100,200*time),Math.min(4000,6000*time))
    span=clamp(span,100,4000)
    speed=clamp(span/time,200,6000)
  }
  const scale=length/span
  if(!(Math.fround(scale)>0)||!to.some((v,i)=>Math.fround(v)!==Math.fround(from[i])))
    throw RangeError('arcAnchors contacts coincide at render precision. Rescale or recenter the scene.')
  const [x,y,z]=midpoint
  const ambient={x,y,z,turn,tilt,roll:0,scale,span,speed,seed,branches,electrodes,pulse}
  const radius=envelope(ambient)*scale
  const subject=forModel?(spec.radius===undefined?450:number(spec.radius,'radius',0,1e30)/s):0
  const motion=framing(midpoint,radius,subject,eye)
  if(motion.target.some(v=>!Number.isFinite(v)||Math.abs(v)>1e6))
    throw RangeError('arcAnchors midpoint exceeds the camera target range')
  const shot={environment:'discharge',ambient,mark:'pixel',camera:'locked',motion}
  const warnings=[]
  if(forModel){
    Object.assign(shot,{effect:'still',material:'original',share:.48,
      set:{spin:0,dust:0,turn:0,tilt:0,roll:0}})
    warnings.push('Add a stationary model as source. Anchors are fixed scene points. No surface collision is inferred.')
  }
  if(!pulse&&spec.strike===undefined)warnings.push('Pulse is zero. The channel has no musical modulation.')
  if(length<.0001*Math.hypot(...midpoint))
    warnings.push('Small gap far from the origin. Recenter the scene for better contact precision.')
  const bounds={center:midpoint.slice(),radius,min:midpoint.map(v=>v-radius),max:midpoint.map(v=>v+radius)}
  const propagation={speed:speed*scale,...strikeTransit({span,speed,branches,reach:native('reach')})}
  if(spec.strike===undefined)propagation.track=0
  else{
    Object.assign(propagation,singleStrike(spec.strike,shot,to,s))
    if(shot.strikeTiming)warnings.push('Compile this shot with particle_video and a matching musical event. See timeline[].strikeTiming for absolute video seconds.')
    if(shot.cue?.prefer==='attackFlux')warnings.push('Include attackFlux in video.music.framePeaks to preserve isolated 60 Hz peaks.')
    const heat=shot.set?.heatSource
    if(heat?.vapor&&shot.set.heat*(heat.hold+.5*(heat.rise+heat.cooldown))<=.47)
      warnings.push('Thermal dose is too low to release vapor. Increase amount or hold.')
    if(spec.strike.heat!==undefined)
      warnings.push('Thermal origin is the destination in the stationary model rest pose. Choose an actual cloud point. No contact test or model transform is applied.')
  }
  return {shot,anchors:{from,to,midpoint,direction,length},bounds,propagation,warnings}
}
