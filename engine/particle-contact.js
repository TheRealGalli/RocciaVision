import {compileContactWet} from './core/contact-wet.js'

const check=(ok,message)=>{if(!ok)throw Error('contact: '+message)}
const fields=['hit','target','metresPerUnit','radiusMetres','depthMetres','from','tick','hz','attack','halfLife','strength']
const object=x=>x&&typeof x==='object'&&!Array.isArray(x)
const positive=x=>Number.isFinite(x)&&x>0

// Convert one actual runtime observation into an editable shot setting.
// No import from Game: the standalone visual package can read the same JSON.
// Never replace a missing rest point with a world-space point.
export function materialContact(options){
  check(object(options)&&Object.keys(options).every(k=>fields.includes(k)),'invalid request or unknown field')
  const {hit,target,metresPerUnit:scale,radiusMetres,depthMetres,tick,hz,attack,halfLife,strength}=options
  check(object(hit)&&['actor','hit','clear','solid','block','expire'].includes(hit.type),'expected a trace, sweep or hit event')
  check(Number.isSafeInteger(target)&&target>=0,'specify a target actor ID')
  check(positive(scale)&&positive(radiusMetres)&&positive(depthMetres),'positive metresPerUnit, radiusMetres and depthMetres required')
  if(hit.type!=='actor'&&hit.type!=='hit')return {applied:false,reason:hit.type,set:{}}
  check(Number.isSafeInteger(hit.target)&&hit.target>=0,'missing actor ID')
  if(hit.target!==target)return {applied:false,reason:'other actor',set:{}}
  check(Array.isArray(hit.local)&&Array.isArray(hit.localNormal),'nominal part with local and localNormal required')
  let from=options.from
  const clock=Number.isInteger(hz)&&hz>=30&&hz<=240
  if(hit.type==='hit'&&hz!==undefined){
    check(clock&&tick===undefined&&from===undefined&&Number.isSafeInteger(hit.tick)&&hit.tick>0&&
      Number.isFinite(hit.time)&&hit.time>=0&&hit.time<=1/hz+1e-12,'event requires hit.tick, hit.time and hz')
    from=(hit.tick-1)/hz+hit.time
  }else if(hit.fraction!==undefined){
    check(from===undefined&&Number.isSafeInteger(tick)&&tick>0&&clock,'sweep requires completed tick and hz, omit from')
    check(Number.isFinite(hit.fraction)&&hit.fraction>=0&&hit.fraction<=1,'fraction outside 0..1')
    if(hit.time!==undefined)check(Number.isFinite(hit.time)&&Math.abs(hit.time*hz-hit.fraction)<1e-8,'sweep time inconsistent with hz')
    from=(tick-1+hit.fraction)/hz
  }else{
    check(Number.isFinite(from)&&tick===undefined&&hz===undefined,'supply from in video seconds for an instantaneous hit')
  }
  const contactWet=compileContactWet({part:hit.part,center:hit.local,normal:hit.localNormal,
    radius:radiusMetres/scale,depth:depthMetres/scale,from,attack,halfLife,strength})
  return {applied:true,target,metresPerUnit:scale,set:{contactWet}}
}
