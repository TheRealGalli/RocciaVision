import {shadeSurface} from '../machine/optics.js'
import {linearRGB, luminance, swatch} from './lighting/color.js'
import {basis, sub, unit, testShots} from './lighting/framing.js'
import {planMetal,patchMeter,solidSamples,reflectionPeak} from './lighting/solids.js'
import {read} from './lighting/input.js'

export const info = {
  description:'Calcola luci key, fill e rim per fotografia di prodotto, con prove di inquadratura e contrasto.',
  example:{bounds:{min:[-1,-1,-.5],max:[1,1,.5]},camera:{eye:[0,0,5],target:[0,0,0],up:[0,1,0],fov:40},
    material:'metal',color:'#d6aa67',contrast:4}
}
const distance = (a,b) => Math.hypot(...sub(a,b))
const direction = (axes,x,y,z) => unit(axes.back.map((v,i) => x*axes.right[i]+y*axes.up[i]+z*v))
const roles = ['key','fill','rim']

// The three lights travel with the reference camera basis, about the product.
// The key defines the exposure. Equal Y values receive equal incident weights.
function rig({center,radius,camera,side,palette,contrast,exposure,rim,softness:soft,solids},
  key=[1,.9,1],fill=[1,.32,1.35]) {
  const axes = basis(unit(sub(camera.eye,camera.target)),camera.up)
  const sign = side === 'left' ? -1 : 1
  const settings = [
    [sign*key[0],key[1],key[2],3.2,.19+.23*soft,1],
    [-sign*fill[0],fill[1],fill[2],3.8,.34+.1*soft,1/contrast],
    [-sign*.8,.58,-1,2.9,.09+.07*soft,rim]
  ]
  return settings.map(([x,y,z,offset,width,weight],i) => {
    const color = palette[i]
    const position = direction(axes,x,y,z).map((v,k) => center[k]+radius*offset*v)
    const d = distance(position,center)
    return {position,color,power:weight*2**exposure*(d*d+(solids ? .01 : 0))/luminance(color),radius:d*width}
  })
}

// Nine samples of a circular emitter facing the product. Weights sum to one.
// A central disk (1/9 area) plus eight equal sectors of the remaining annulus.
function emitter(light,center,up) {
  const d = distance(light.position,center)
  const axes = basis(unit(sub(light.position,center)),up)
  const rgb = linearRGB(light.color).map(c => c*light.power/(d*d*9))
  const rays = Array.from({length:9},(_,j) => {
    const angle = j*Math.PI/4
    const r = j ? Math.sqrt(5/9)*light.radius/d : 0
    return direction(axes,r*Math.cos(angle),r*Math.sin(angle),1)
  })
  return {rgb,rays}
}

function probes(sources,camera,material) {
  const axes = basis(unit(sub(camera.eye,camera.target)),camera.up)
  const surface = {view:axes.back,color:linearRGB(material.color),metal:material.metal,roughness:material.roughness}
  return [-70,0,70].map(angle => {
    const normal = direction(axes,Math.tan(angle*Math.PI/180),0,1)
    const linear = [0,0,0]
    for (const {rgb,rays} of sources) for (const light of rays) {
      const sample = shadeSurface({...surface,normal,light})
      for (let k=0;k<3;k++) linear[k] += sample[k]*rgb[k]
    }
    return {angle,linear,color:swatch(linear),clipped:linear.some(c=>c>1)}
  })
}

// Compare the same fixed emitters from different views. Retain the unclipped
// peak so the operator can choose a single exposure for the entire sequence.
function meter(samples) {
  const peak = Math.max(...samples.flatMap(s=>s.linear))
  const levels = samples.map(({linear:[r,g,b]})=>.2126*r+.7152*g+.0722*b)
  const low = Math.min(...levels)
  return {
    front:samples[1].color,
    peak,
    rangeStops:low>0 ? Math.log2(Math.max(...levels)/low) : null,
    clipped:peak>1
  }
}

export function run(input) {
  const setup = read(input)
  const {bounds,center,camera,aspect,material,softness} = setup
  const {lights,report} = setup.solids ? planMetal(setup,rig) : {lights:rig(setup)}
  const shots = testShots(bounds,camera,aspect)
  const axes = basis(unit(sub(camera.eye,camera.target)),camera.up)
  const sources = report ? patchMeter(lights,center,material) : lights.map(l=>emitter(l,center,axes.up))
  const measure = c=>report ? solidSamples(sources,c) : probes(sources,c,material)
  const samples = measure(camera)
  for (const shot of shots) {
    const patch = shot.name === 'reference' ? samples : measure(shot.camera)
    shot.meter = meter(patch)
  }
  let peak = Math.max(report?.peak ?? 0,...shots.map(shot=>shot.meter.peak))
  if (report) for (const shot of shots) {
    peak = Math.max(peak,reflectionPeak(sources,lights,center,shot.camera.eye))
  }
  const exposure = {current:setup.exposure,peak,
    suggested:peak>1 ? Math.max(-8,setup.exposure-Math.log2(peak/.98)) : setup.exposure}
  const levels = lights.map(l => l.power*luminance(l.color)/(distance(l.position,center)**2+(report ? .01 : 0)))
  const ratio = levels[0]/levels[1]
  const contrast = {key:levels[0],fill:levels[1],rim:levels[2],ratio,stops:Math.log2(ratio)}
  const warnings = []
  if (report && !report.withinLimit) warnings.push(report.drift===null?'pose-dark':'pose-drift')
  if (report && !report.sweep.withinLimit) warnings.push(report.sweep.drift===null?'sweep-dark':'sweep-drift')
  if (report?.poses.some(p=>!p.fits)) warnings.push('pose-cropped')
  if (!shots[0].fits) warnings.push('reference-cropped')
  if (peak>1) warnings.push('sample-clipped')
  if (peak*2**(-8-setup.exposure)>1) warnings.push('exposure-floor')
  if (material.name === 'glass') warnings.push('reflection-only')
  return {bounds,center,camera,aspect,material,softness,roles:[...roles],lights,contrast,exposure,shots,samples,warnings,...(report ? {turntable:report} : {})}
}
