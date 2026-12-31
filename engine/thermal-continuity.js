import {isDeepStrictEqual} from 'node:util'
import {sameFlameSequence} from './core/flame-heat.js'
import {layerQuotas} from './core/particle-order.js'

// Match stage row 32. In balanced mode the intervals contain exact ranks.
// In random mode the shader compares one hash with float32 boundaries.
// The final layer owns the remainder, including a hash rounded to 1.
function interval(layers,index,count){
  if(count){
    const limits=[0,...layerQuotas(layers,count),count]
    return [limits[index],limits[index+1]]
  }
  let low=0
  for(let i=0;i<index;i++)low+=layers[i].share
  return [Math.fround(low),index===layers.length-1?2:Math.fround(low+layers[index].share)]
}

// Radial vapor uses absolute time. Only compare two copies of the same
// stationary emitter during a possible flight, including the return.
function possibleVapor(layer,start,end){
  if(!(layer.given.heatSource?.vapor>0&&layer.set.wet>0&&layer.set.heat>0))return false
  const [origin,[from,pace,rise,hold],[cool]]=layer.heatSource
  return layer.set.heat*(.5*rise+hold+.5*cool)>.47&&end>=from+.47/layer.set.heat&&
    start<=from+origin[3]*pace+rise+hold+cool+1.26
}
function sameVapor(a,b){
  return a.given.heatSource?.vapor>0&&(a.given.count??262144)===(b.given.count??262144)&&
    ['size','spin','firstPart','lastPart','heat','wet'].every(k=>a.set[k]===b.set[k])&&
    ['x','y','z','turn','tilt','roll','scale'].every(k=>a.com[k]===b.com[k])&&
    isDeepStrictEqual(a.heatSource,b.heatSource)&&isDeepStrictEqual(a.given.scene,b.given.scene)
}

export function thermalPointWarnings({acts,W,H},pointOrder){
  const warnings=[],count=pointOrder==='balanced'?W*H:0
  for(let i=1;i<acts.length;i++){
    const before=acts[i-1].layers,{layers,a0,a1}=acts[i]
    for(const [j,l] of layers.entries()){
      const linked=l.flameHeat?.clock==='sequence'&&l.flameHeat.first<i
      if(!linked&&!possibleVapor(l,a0,a1))continue
      const [lo,hi]=interval(layers,j,count)
      let found=false,unchanged=false
      for(const [k,prior] of before.entries()){
        if(!(linked?sameFlameSequence(prior.flameHeat,l.flameHeat):sameVapor(prior,l)))continue
        found=true
        const [low,high]=interval(before,k,count)
        if(low===lo&&high===hi)unchanged=true
      }
      if(!found||unchanged)continue
      const risk=linked?'heatSource.clock sequence retains heat, but model point IDs may change':
        'model point IDs may change during vapor flight'
      warnings.push('Shot '+i+' layer '+j+': '+risk+'. Keep layer order and shares fixed across the transition.')
    }
  }
  return warnings
}
