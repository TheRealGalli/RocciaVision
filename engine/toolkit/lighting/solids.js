// A single surface patch in an otherwise empty, black environment. Delegate
// falloff and the finite-source specular lobe to the actual Solids CPU shader.
// No image buffer, geometry, occlusion or second hit.
import {makeShader} from '../../solids/shade.js'
import {checkCamera, value} from '../../solids/schema-values.js'
import {basis, sub, unit, dot} from './framing.js'
import {swatch} from './color.js'

export function checkRig(camera,lights) {
  checkCamera(camera)
  for (const k of ['eye','target','up','fov']) value(k,camera[k])
  for (const l of lights) for (const k of ['position','power','radius','color']) value(k,l[k])
}

export function patchMeter(lights,point,{color,roughness,metal}) {
  const scene = {background:'#000000',ambient:0,lights,objects:[{material:'sample'}],
    materials:{sample:{color,roughness,metalness:metal,emission:0}}}
  const hit = {index:0,point,normal:null}
  const world = {hit:origin=>origin === point ? hit : null,occluded:()=>false}
  const shade = makeShader(scene,world)
  return (normal,view) => {
    hit.normal = normal
    return shade(point,view.map(v=>-v),()=>.5)
  }
}

function rotateY([x,y,z],degrees) {
  const a = degrees*Math.PI/180, c = Math.cos(a), s = Math.sin(a)
  return [x*c+z*s,y,z*c-x*s]
}

// Project the eight corners of the original box after rotating it in world Y.
// This conservative crop check does not require the product mesh.
function fitsPose({center,bounds,camera,aspect},angle) {
  const {back,right,up} = basis(unit(sub(camera.eye,camera.target)),camera.up)
  const t = Math.tan(camera.fov*Math.PI/360)
  const offset = sub(center,camera.eye)
  for (let k=0;k<8;k++) {
    const local = center.map((v,i)=>(k&(1<<i) ? bounds.max[i] : bounds.min[i])-v)
    const p = rotateY(local,angle).map((v,i)=>v+offset[i])
    const h = -dot(back,p)*t*(1+8*Number.EPSILON)
    if (h<=0 || Math.abs(dot(right,p))>h*aspect || Math.abs(dot(up,p))>h) return false
  }
  return true
}

function poseMeter(setup,lights) {
  const {center,camera,material,solids} = setup
  const view = unit(sub(camera.eye,center))
  const sample = patchMeter(lights,center,material)
  const poses = solids.angles.map(angle=>{
    const normal = rotateY(view,angle)
    const linear = sample(normal,view)
    const y = .2126*linear[0]+.7152*linear[1]+.0722*linear[2]
    return {angle,normal,linear,color:swatch(linear),luminance:y,peak:Math.max(...linear)}
  })
  const reference = poses[1].luminance
  const levels = poses.map(p=>p.luminance)
  const floor = Math.min(...levels)
  const drift = floor>0 ? Math.log2(Math.max(...levels)/floor) : null
  for (const pose of poses) {
    pose.deltaStops = reference>0 && pose.luminance>0 ? Math.log2(pose.luminance/reference) : null
  }
  // Check between the three stills. Narrow specular highlights can be
  // invisible at all three anchors, yet cause a flash during a camera pass.
  let peak=Math.max(...poses.map(p=>p.peak)),low=floor,high=Math.max(...levels)
  let peakAngle=poses.find(p=>p.peak===peak).angle
  for(let i=0;i<2;i++)for(let j=1;j<16;j++){
    const angle=poses[i].angle+(poses[i+1].angle-poses[i].angle)*j/16
    const [r,g,b]=sample(rotateY(view,angle),view)
    const y=.2126*r+.7152*g+.0722*b
    low=Math.min(low,y)
    high=Math.max(high,y)
    if(Math.max(r,g,b)>peak){peak=Math.max(r,g,b);peakAngle=angle}
  }
  const span=low>0 ? Math.log2(high/low) : null
  const sweep={samples:33,drift:span,peakAngle,minLuminance:low,maxLuminance:high,
    withinLimit:span!==null && span<=solids.maxDrift}
  return {poses,drift,floor,peak,sweep}
}

// Keep intensity, color, apparent width and key/fill ratio. Only the key and
// fill angles vary. Reject solutions that merely darken the weakest pose.
export function planMetal(setup,rig) {
  const {camera,solids,material} = setup
  const lights = rig(setup)
  checkRig(camera,lights)
  const initial = poseMeter(setup,lights)
  let best = {lights,...initial,layout:'standard'}
  if (solids.balance && material.metal>=.5) {
    let directions=[.9,1,.32,1.35]
    function consider(layout,key,fill){
      const candidate = rig(setup,key,fill)
      const trial = poseMeter(setup,candidate)
      if (trial.drift===null || trial.sweep.drift===null ||
          trial.floor<initial.floor || trial.sweep.minLuminance<initial.sweep.minLuminance ||
          trial.drift >= (initial.drift ?? Infinity)-1e-10 ||
          trial.sweep.drift >= (best.sweep.drift ?? Infinity)-1e-10) return
      directions=[key[1],key[2],fill[1],fill[2]]
      best = {lights:candidate,...trial,layout}
    }
    for (const [layout,key,fill] of [
      ['frontal',[1,.9,1.25],[1,.4,1.5]],
      ['split',[1,1.1,1.5],[1,.6,1]],
      ['low-fill',[1,.9,1.5],[1,.2,1.25]],
      ['steep',[1,1.3,1.5],[1,.4,.75]],
      ['high',[1,1.35,.85],[1,.85,1.1]],
      ['wrap',[1,.54,.75],[1,.54,.75]],
      ['broadside',[1,.68,.4],[1,.4,.65]],
      ['cross',[1,.4,.7],[1,.23,.45]],
      ['raised-key',[1,1.25,1],[1,.36,.6]]
    ]) consider(layout,key,fill)
    // Bounded angle refinement around the winning preset. Keep the two
    // sources on opposite sides and above the table, at a constant radius.
    for(const step of [.32,.16,.08,.04,.02,.01]){
      if(best.sweep.drift!==null&&best.sweep.drift<1e-8)break
      for(let i=0;i<4;i++){
        const origin=directions
        for(const sign of [-1,1]){
          const next=origin.slice()
          next[i]+=sign*step
          if(next[i]<.08 || next[i]>2.5)continue
          consider('balanced',[1,next[0],next[1]],[1,next[2],next[3]])
        }
      }
    }
  }
  checkRig(camera,best.lights)
  const {layout,drift,peak,poses} = best
  for (const pose of poses) pose.fits = fitsPose(setup,pose.angle)
  const report = {unit:'m',layout,poses,peak,sweep:{...best.sweep,initialDrift:initial.sweep.drift},initialDrift:initial.drift,drift,maxDrift:solids.maxDrift,
    withinLimit:drift!==null && drift<=solids.maxDrift}
  return {lights:best.lights,report}
}

export function solidSamples(sample,camera) {
  const axes = basis(unit(sub(camera.eye,camera.target)),camera.up)
  return [-70,0,70].map(angle=>{
    const normal = unit(axes.back.map((v,k)=>v+axes.right[k]*Math.tan(angle*Math.PI/180)))
    const linear = sample(normal,axes.back)
    return {angle,linear,color:swatch(linear),clipped:linear.some(c=>c>1)}
  })
}

// A polished edge can reflect a source directly between sampled poses. Probe
// each mirror direction at the product centre without changing the pose set.
// The whole rig contributes to every reading, including tinted fill light.
export function reflectionPeak(sample, lights, center, eye) {
  const view = unit(sub(eye,center))
  let peak = 0
  for (const {position,power} of lights) {
    if (power === 0) continue
    const l = unit(sub(position,center))
    const sum = view.map((v,k)=>v+l[k])
    // No unique half-vector for opposite directions.
    if (Math.hypot(...sum) <= 1e-10) continue
    peak = Math.max(peak,...sample(unit(sum),view))
  }
  return peak
}
