import {assemblyModes,compileAssembly} from './core/assembly.js'

// Keep the raw model control small. The bounds below are only used by
// the catalogue to write a shot-local progress curve.
const hints={
  rise:/\b(?:dal basso|da terra|from below|rising from|bottom up)\b/,
  weave:/\b(?:intrecci\w*|trama|fil[io]|fili intrecciati|weav\w*|threads?)\b/,
  shell:/\b(?:guscio|involucro|hollow shell|shell)\b/,
  shards:/\b(?:scagli[ae]|schegg[ei]a?|framment[io]|shards?|fragments?)\b/,
  capillary:/\b(?:capillar[ei]?|capillarity|tensione superficiale|surface tension|liquid neck|collo liquido)\b/,
  coalesce:/\b(?:gocce|goccioline|coalescen\w*|droplets?|merging drops)\b/
}
export function planAssembly(spec,forModel,policy,rules,cue){
  const explicit=spec!==undefined
  const state=rules.explicit.assemble??rules.states.assemble
  if(!explicit&&(!forModel||rules.noJoin||policy==='preserve'||!['rise','fall'].includes(state)))return
  if(explicit&&(!forModel||!spec||typeof spec!=='object'||Array.isArray(spec)))
    throw Error('ideas.assembly requires forModel and an object')
  if(policy==='preserve'||rules.noJoin||state==='off'||state==='hold')
    throw Error('ideas.assembly conflicts with a disabled or fixed shape')
  const late=/\b(?:alla fine|nel finale|in chiusura|at the end|outro)\b/.test(rules.yes)
  const {mode='auto',series,onCue=false,from=late?.62:.06,to=onCue&&cue?.at!==undefined?cue.at:late?.95:.91,...controls}=spec??{}
  if(typeof onCue!=='boolean'||onCue&&(!cue||to===1||cue.at!==undefined&&cue.at!==to))
    throw Error('ideas.assembly.onCue needs a cue and matching assembly.to and cue.at below 1')
  if(!Number.isFinite(from)||!Number.isFinite(to)||from<0||to>1||to<=from)
    throw Error('ideas.assembly expects 0 <= from < to <= 1')
  // Use exactly the validation and bounds of the underlying material.
  compileAssembly({mode:mode==='auto'?'rise':mode,...controls})
  const choices=mode==='auto'?assemblyModes.filter(k=>!hints[k].test(rules.no)):[mode]
  if(!choices.length)throw Error('All assembly modes were excluded')
  // By default a call returns alternatives for one position. Opt in to
  // consecutive positions when choosing a group of shots together.
  let group
  if(series!==undefined){
    if(mode!=='auto'||!series||typeof series!=='object'||Array.isArray(series)||
       Object.keys(series).some(k=>!['index','every','advance'].includes(k))||
       series.advance!==undefined&&typeof series.advance!=='boolean'||
       !Number.isSafeInteger(series.index)||series.index<0||
       series.every!==undefined&&(!Number.isSafeInteger(series.every)||series.every<1||series.every>64))
      throw Error('ideas.assembly.series needs auto mode, a nonnegative index, optional every from 1 to 64 and boolean advance')
    group=Math.floor(series.index/(series.every??3))
  }
  const fixed=choices.find(k=>hints[k].test(rules.yes)&&(k!=='coalesce'||!choices.includes('capillary')||!hints.capillary.test(rules.yes)))
  const progress='clamp((p-'+from+')/('+to+'-'+from+'),0,1)'
  return (shot,choice,offset=0)=>{
    let slot=group
    if(series?.advance){
      const index=series.index+offset
      if(!Number.isSafeInteger(index))throw Error('ideas.assembly.series.index would overflow')
      slot=Math.floor(index/(series.every??3))
    }
    const ring=group===undefined?choices:['weave','capillary','shell','shards','rise','coalesce'].filter(m=>choices.includes(m))
    const selected=fixed??ring[slot===undefined?choice%ring.length:(slot%ring.length+(controls.seed??0))%ring.length]
    const defaults=selected==='capillary'?{span:.82,stagger:.26}:selected==='coalesce'?{span:.87,stagger:.3}:selected==='shards'?{span:.86}:{}
    shot.set.assembly={mode:selected,seed:shot.ambient?.seed??choice%65536,...defaults,...controls}
    if(onCue)shot.cue.at=to
    shot.set.assemble=state==='fall'?'1-'+progress:progress
    shot.set.spin=0
    shot.set.dust=0
  }
}
