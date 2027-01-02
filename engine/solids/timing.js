// Adapt already sampled toolkit data. Coordinates use metres and Euler degrees.
// The result carries only renderable values, never an AV map or a file handle.
import {normalizeScene} from './schema.js'
import {checkCamera,list,number,value} from './schema-values.js'

function check(ok,message) {
  if (!ok) throw new RangeError('solids timing: '+message)
}
function record(obj,allowed,label) {
  check(obj && typeof obj==='object' && [null,Object.prototype].includes(Object.getPrototypeOf(obj)),label+' must be JSON data')
  const out=Object.create(null), keys=Reflect.ownKeys(obj)
  check(keys.length <= (allowed?.length ?? 64),label+' has too many fields')
  for (const k of keys) {
    check(typeof k==='string' && k.length<=96 && (!allowed || allowed.includes(k)),label+' has an unknown field')
    const d=Object.getOwnPropertyDescriptor(obj,k)
    check(d.enumerable && Object.hasOwn(d,'value') && d.value!==undefined,label+' expects JSON fields')
    out[k]=d.value
  }
  return out
}
function near(actual,expected,label) {
  check(Number.isFinite(actual) && Math.abs(actual-expected)<=1e-10+16*Number.EPSILON*Math.abs(expected),label+' is inconsistent')
}

function cameraTracks(raw,scene,add) {
  const {duration,fps,samples,exposure,gate}=record(raw,
    ['duration','fps','gate','exposure','samples','motion','join','warnings'],'camera')
  number(duration,0,3600,'camera.duration (s)')
  check(!exceedsCut(duration,scene.duration),'camera.duration exceeds the scene duration')
  number(fps,1,240,'camera.fps')
  const {fStop}=record(exposure,['fStop','cocMm','iso','shutterAngle','exposureSeconds','ev100'],'camera.exposure')
  number(fStop,.1,256,'camera.exposure.fStop')
  const {activeMm}=record(gate,['widthMm','heightMm','aspect','fit','activeMm'],'camera.gate')
  const [width,height]=list(activeMm,2,2,'camera.gate.activeMm')
  number(width,.01,1e5,'active width (mm)')
  number(height,.01,1e5,'active height (mm)')
  const last=Math.ceil(duration*fps-1e-10)
  check(last<=4096,'too many camera samples')
  list(samples,last+1,last+1,'camera.samples')
  const fields=['eye','target','fov','focus','aperture']
  const keys=fields.map(field=>add('camera.'+field))
  let roll,initial,previous=-1
  for (const [i,row] of samples.entries()) {
    const where='camera.samples['+i+']'
    const {frame,time:sourceTime,camera,rollDeg,distanceM,focusM,focalMm,horizontalFov,frameM}=record(row,
      ['frame','time','progress','camera','rollDeg','distanceM','focalMm','focusM',
       'horizontalFov','frameM','hyperfocalM','nearM','farM'],where)
    check(frame===i,where+'.frame out of sequence')
    number(sourceTime,0,duration,where+'.time (s)')
    near(sourceTime,i===last?duration:i/fps,where+'.time (s)')
    const time=Math.min(sourceTime,scene.duration)
    check(time>previous,where+'.time must increase strictly')
    previous=time
    number(rollDeg,-4000,4000,where+'.rollDeg')
    if (i===0) roll=rollDeg
    check(rollDeg===roll,'varying roll needs an animated up vector, which solids/1 does not support')
    const c=record(camera,['eye','target','up','fov'],where+'.camera')
    const pose={}
    for (const k of ['eye','target','up','fov']) pose[k]=value(k,c[k],where+'.camera.'+k)
    checkCamera(pose,where+'.camera')
    near(distanceM,Math.hypot(...pose.eye.map((x,j)=>x-pose.target[j])),where+'.distanceM')
    number(focalMm,.01,1e5,where+'.focalMm')
    near(pose.fov,360/Math.PI*Math.atan(height/(2*focalMm)),where+'.camera.fov (vertical degrees)')
    near(horizontalFov,360/Math.PI*Math.atan(width/(2*focalMm)),where+'.horizontalFov (degrees)')
    list(frameM,2,2,where+'.frameM')
    near(frameM[0],width*distanceM/focalMm,where+'.frameM width (m)')
    near(frameM[1],height*distanceM/focalMm,where+'.frameM height (m)')
    check(Number.isFinite(focusM) && focusM>focalMm/1000,where+'.focusM must exceed focal length in metres')
    pose.focus=focusM
    // The thin-lens sampler takes the entrance pupil radius in world units.
    pose.aperture=focalMm/(2000*fStop)
    if (i===0) initial=pose
    fields.forEach((field,j)=>keys[j].push([time,pose[field]]))
  }
  return initial
}

function channel(target,scene,ids) {
  check(/^[A-Za-z][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+){1,5}$/.test(target) &&
    target.split('.').every(k=>k!=='prototype' && !Object.hasOwn(Object.prototype,k)),'invalid sync target')
  if (target.startsWith('reaction.')) return null
  const obj=/^object\.([A-Za-z0-9_-]+)\.(center|rotation|size)\.([xyz])$/.exec(target)
  const light=/^light\.(0|[1-9]\d?)\.(?:(position)\.([xyz])|(power|radius))$/.exec(target)
  check(obj||light,'unsupported sync target '+target)
  const [,id,vector,axis,scalar]=obj||light
  const source=obj?ids.get(id):scene.lights[Number(id)]
  check(source,'missing sync target '+target)
  const path=(obj?'objects.':'lights.')+id+'.'+(scalar||vector)
  return {path,base:vector?source[vector]:null,index:'xyz'.indexOf(axis)}
}

// The scene cut is inclusive, unlike the AV source end. A fractional frame
// converted to seconds may land a few ulps past the same decimal edit point.
export function exceedsCut(time,duration) {
  return time-duration > 4*Number.EPSILON*duration
}

function syncTracks(raw,scene,add) {
  const {schema,clock,samples}=record(raw,
    ['schema','name','revision','version','sha256','timingSha256','synthetic','clock','samples'],'sync')
  check(schema==='roccia.sync/1','expected roccia.sync/1')
  const {fps,start,duration,frames,sampleRate,samples:count}=record(clock,
    ['start','duration','fps','frames','samples','sampleRate','bpm','offset','beatsPerBar'],'sync.clock')
  number(fps,1,240,'sync.clock.fps')
  number(start,0,36000,'sync.clock.start (s)')
  number(duration,.001,36000,'sync.clock.duration (s)')
  number(sampleRate,8000,384000,'sync.clock.sampleRate',true)
  check(frames===Math.round(duration*fps) && frames>0 && count===Math.round(duration*sampleRate),'invalid sync clock')
  list(samples,1,4096,'sync.samples')
  const ids=new Map(scene.objects.map(o=>[o.id,o]))
  const groups=new Map()
  let names,previous=-1
  for (const [i,row] of samples.entries()) {
    const where='sync.samples['+i+']'
    const {frame,time:sourceTime,songTime,values}=record(row,['time','frame','songTime','values','objects','lights'],where)
    number(sourceTime,0,duration,where+'.time (s)')
    check(!exceedsCut(sourceTime,scene.duration),where+'.time exceeds the scene duration')
    const time=Math.min(sourceTime,scene.duration)
    check(time>previous && sourceTime<duration,where+'.time must increase strictly and stay below AV duration')
    previous=time
    near(frame,sourceTime*fps,where+'.frame')
    near(songTime,start+sourceTime,where+'.songTime (s)')
    const channels=record(values,null,where+'.values')
    if (i===0) {
      names=Object.keys(channels)
      check(names.length*samples.length<=65536,'too many sync controls')
      for (const name of names) {
        const c=channel(name,scene,ids)
        if (!c) continue
        if (!groups.has(c.path)) groups.set(c.path,{keys:add(c.path),base:c.base,components:[]})
        groups.get(c.path).components.push([name,c.index])
      }
      check(groups.size,'sync needs an object or light control, reactions alone do not animate solids')
    }
    check(Object.keys(channels).length===names.length,where+' changed sync targets')
    for (const name of names) check(Number.isFinite(channels[name]),where+' missing or non-finite '+name)
    for (const {keys,base,components} of groups.values()) {
      if (!base) keys.push([time,channels[components[0][0]]])
      else {
        const vector=base.slice()
        for (const [name,index] of components) vector[index]=channels[name]
        keys.push([time,vector])
      }
    }
  }
}

/** Build one self-contained normalized scene. Existing tracks are never overwritten. */
export function applyTiming(scene,input) {
  const {camera,sync}=record(input,['camera','sync'],'timing')
  check(camera!==undefined || sync!==undefined,'camera or sync required')
  const base=normalizeScene(scene)
  const tracks=base.tracks.slice(), occupied=new Set(tracks.map(track=>track.path))
  function add(path) {
    check(!occupied.has(path),'track conflict on '+path)
    occupied.add(path)
    const keys=[]
    tracks.push({path,keys,ease:'linear'})
    return keys
  }
  const pose=camera===undefined?base.camera:cameraTracks(camera,base,add)
  if (sync!==undefined) syncTracks(sync,base,add)
  return normalizeScene({...base,camera:pose,tracks})
}
