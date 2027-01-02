// Timeline of supplied notes only. The brief is context, never a source of observations.
import {types} from 'node:util'

export const example = {
  brief:'Studia il movimento della leva e della molla. Distingui il moto dalla variazione di luce.',
  duration:2, fps:24,
  observations:[
    {time:0,subject:'leva',phase:'Riposo',shape:'braccio con perno',material:'acciaio satinato',
      motion:'ferma',camera:'laterale',lighting:'luce radente',basis:'observed',source:'appunto A'},
    {time:1,subject:'molla',phase:'Pressione',shape:'elica',material:'metallo',
      motion:'si comprime',dependsOn:['leva'],basis:'inferred',confidence:0.6,source:'appunto B'},
    {time:1,subject:'leva',motion:'ruota in senso orario',camera:'laterale',basis:'observed',source:'appunto B'},
    {time:2,subject:'leva',phase:'Ritorno',motion:'ritorna alla posa iniziale',basis:'proposed'}
  ]
}

const reserved=new Set([...Object.getOwnPropertyNames(Object.prototype),'prototype'])
const details=['phase','shape','material','motion','camera','lighting','effect','source']
const fields=['time','subject','basis','confidence','dependsOn',...details]
function requireValue(ok,label){
  if(!ok) throw new TypeError('study · '+label)
}
function data(obj,key,label){
  const d=Object.getOwnPropertyDescriptor(obj,key)
  requireValue(d?.enumerable && Object.hasOwn(d,'value') && d.value!==undefined,label+' requires JSON data')
  return d.value
}
function record(obj,allowed,label){
  requireValue(obj && typeof obj==='object' && !types.isProxy(obj) &&
    [Object.prototype,null].includes(Object.getPrototypeOf(obj)),label+' requires a record')
  const out=Object.create(null)
  for(const key of Reflect.ownKeys(obj)){
    requireValue(allowed.includes(key),label+' unexpected field')
    out[key]=data(obj,key,label)
  }
  return out
}
function array(input,max,label){
  requireValue(!types.isProxy(input) && Array.isArray(input) && input.length<=max &&
    Reflect.ownKeys(input).length===input.length+1,label+' requires an array of at most '+max)
  return Array.from({length:input.length},(_,i)=>data(input,i,label))
}
function id(v,label){
  requireValue(typeof v==='string' && v.length<=64 && /^[A-Za-z][A-Za-z0-9_-]*$/.test(v) && !reserved.has(v),
    label+' requires a valid subject ID')
  return v
}
function finite(v,min,max,label){
  requireValue(Number.isFinite(v) && v>=min && v<=max,label+' outside '+min+'..'+max)
}
function text(value,max,label){
  requireValue(typeof value==='string' && value.length<=max && value.trim().length &&
    !/[\p{Cf}\p{Cs}\x00-\x08\x0b\x0c\x0e-\x1f]/u.test(value),label+' expected text up to '+max)
  return value.trim()
}
function read(input){
  const {brief,observations,duration,fps,maxGap}=record(input,['brief','observations','duration','fps','maxGap'],'input')
  if(duration!==undefined) finite(duration,.001,36000,'duration')
  if(fps!==undefined) finite(fps,1,240,'fps')
  if(maxGap!==undefined) finite(maxGap,.001,36000,'maxGap')
  const out={brief:text(brief,2048,'brief')}
  let budget=64000
  const evidence=array(observations,256,'observations').map((raw,index)=>{
    const at='observations['+index+']'
    const row=record(raw,fields,at)
    finite(row.time,0,duration??36000,at+'.time')
    id(row.subject,at+'.subject')
    if(row.basis===undefined) row.basis='unspecified'
    requireValue(['observed','inferred','proposed','unspecified'].includes(row.basis),at+'.basis')
    if(row.confidence!==undefined) finite(row.confidence,0,1,at+'.confidence')
    for(const key of details) if(row[key]!==undefined){
      row[key]=text(row[key],key==='phase'?80:240,at+'.'+key)
      budget-=row[key].length
      requireValue(budget>=0,'observation text exceeds 64000')
    }
    const deps=row.dependsOn===undefined?[]:array(row.dependsOn,8,at+'.dependsOn')
    for(const driver of deps) id(driver,at+'.dependsOn')
    requireValue(new Set(deps).size===deps.length && !deps.includes(row.subject),at+' duplicate or self dependency')
    return {index,...row,dependsOn:deps}
  })
  return {...out,evidence:evidence.sort((a,b)=>a.time-b.time || a.index-b.index),duration,fps,maxGap}
}

// Dependencies apply to a single instant. Never combine unrelated phases into a cycle.
function phasePlan(rows,byId,dependencies,missing,uncertainty,fps){
  const time=rows[0].time
  const names=[...new Set(rows.map(r=>r.phase).filter(Boolean))]
  if(names.length>1) uncertainty.push({time,reason:'phase-labels-disagree',indexes:rows.filter(r=>r.phase).map(r=>r.index)})
  const subjects=[...new Set(rows.map(r=>r.subject))]
  const edges=new Map(subjects.map(id=>[id,new Set()]))
  const claims=new Map(), unresolved=new Set()
  for(const row of rows){
    for(const key of ['shape','material','motion','camera','lighting','effect']){
      if(row[key]===undefined || row.basis!=='observed') continue
      const k=row.subject+'.'+key
      if(!claims.has(k)) claims.set(k,new Map())
      const distinct=claims.get(k)
      if(!distinct.has(row[key])) distinct.set(row[key],[])
      distinct.get(row[key]).push(row.index)
    }
    for(const driver of row.dependsOn){
      const edge={index:row.index,time,driver,subject:row.subject}
      const known=byId.get(driver)
      if(!known) missing.push({...edge,reason:'unknown-driver'})
      else if(!edges.has(driver)) missing.push({...edge,reason:'driver-not-sampled'})
      else edges.get(row.subject).add(driver)
      if(!edges.has(driver)) unresolved.add(row.subject)
      dependencies.push({...edge,atSameTime:edges.has(driver)})
    }
  }
  for(const [k,distinct] of claims) if(distinct.size>1){
    const [subject,field]=k.split('.')
    uncertainty.push({reason:'different-descriptions',time,subject,field,indexes:[...distinct.values()].flat()})
  }

  // Kahn's algorithm. A downstream subject may be blocked without being in the cycle.
  // Propagate external blockers before sorting. Missing drivers alone are not cycles.
  for(const id of unresolved) edges.delete(id)
  for(const id of unresolved) for(const [child,parents] of edges){
    if(parents.has(id)){ unresolved.add(child); edges.delete(child) }
  }
  const order=[]
  while(edges.size){
    const ready=[...edges].filter(([,parents])=>!parents.size).map(([id])=>id)
    if(!ready.length) break
    for(const id of ready){
      order.push(id)
      edges.delete(id)
      for(const parents of edges.values()) parents.delete(id)
    }
  }
  if(edges.size) uncertainty.push({time,reason:'cyclic-dependencies',blocked:[...edges.keys()]})
  const blocked=[...unresolved,...edges.keys()]
  return {time,...(fps===undefined?{}:{framePosition:time*fps}),names,
    indexes:rows.map(r=>r.index),subjects,order,blocked}
}

// Consecutive observed instants only. Missing fields are never carried forward.
// If reports disagree at a single instant, leave that field out of the comparison.
function compare(rows){
  const samples=new Map()
  for(const row of rows){
    if(!samples.has(row.time)) samples.set(row.time,new Map())
    const notes=samples.get(row.time)
    for(const key of ['shape','material','motion','camera','lighting','effect']){
      const value=row[key]
      if(value===undefined) continue
      notes.set(key,notes.has(key) && notes.get(key)!==value?null:value)
    }
  }
  const changes=[]
  let from,before
  for(const [to,after] of samples){
    if(before){
      const fields=[]
      for(const [key,value] of after) if(value && before.get(key) && before.get(key)!==value) fields.push(key)
      if(fields.length) changes.push({from,to,fields})
    }
    from=to
    before=after
  }
  return changes
}

export function run(input){
  const {brief,evidence,duration,fps,maxGap}=read(input)
  const byId=new Map(), samples=new Map()
  const missing=[],uncertainty=[],dependencies=[],phases=[]
  for(const row of evidence){
    const {index,time,subject,basis,source,confidence}=row
    if(!byId.has(subject)) byId.set(subject,[])
    byId.get(subject).push(row)
    if(!samples.has(time)) samples.set(time,[])
    samples.get(time).push(row)
    if(basis!=='observed') uncertainty.push({index,reason:basis})
    if(confidence!==undefined && confidence<.8) uncertainty.push({index,reason:'low-confidence',confidence})
    if(!source && basis!=='proposed') missing.push({index,reason:'source'})
    if(!row.motion && row.dependsOn.length) missing.push({index,reason:'dependent-motion'})
  }
  if(!evidence.length) missing.push({reason:'observations'})
  if(!evidence.some(r=>r.basis==='observed')) missing.push({reason:'observed-sample'})
  for(const rows of samples.values()) phases.push(phasePlan(rows,byId,dependencies,missing,uncertainty,fps))
  const subjects=[]
  for(const [subject,rows] of byId){
    const times=[...new Set(rows.map(r=>r.time))]
    const observed=rows.filter(r=>r.basis==='observed')
    const observedTimes=[...new Set(observed.map(r=>r.time))]
    const absent=['shape','material','motion'].filter(key=>!observed.some(r=>r[key]))
    if(absent.length) missing.push({subject,reason:'unobserved-fields',fields:absent})
    const motionTimes=new Set(observed.filter(r=>r.motion).map(r=>r.time))
    if(rows.some(r=>r.motion || r.dependsOn.length) && motionTimes.size<2)
      missing.push({subject,reason:'second-motion-sample'})
    subjects.push({subject,indexes:rows.map(r=>r.index),times,repeated:times.length>1,
      observedTimes,reuseCandidate:observedTimes.length>1,changedDescriptions:compare(observed)})
  }
  const seen=[...new Set(evidence.filter(r=>r.basis==='observed').map(r=>r.time))]
  if(seen.length){
    if(seen[0]>0) missing.push({reason:'opening',from:0,to:seen[0]})
    if(duration!==undefined && seen.at(-1)<duration) missing.push({reason:'ending',from:seen.at(-1),to:duration})
    if(maxGap!==undefined) for(let i=1;i<seen.length;i++){
      const gap=seen[i]-seen[i-1]
      if(gap-maxGap>4*Number.EPSILON*seen[i]) missing.push({reason:'gap',from:seen[i-1],to:seen[i]})
    }
  }
  const routes=[]
  function hint(tool,filter,action){
    const indexes=evidence.filter(filter).map(r=>r.index)
    if(indexes.length) routes.push({tool,indexes,action})
  }
  const reusable=new Set(subjects.filter(s=>s.reuseCandidate).map(s=>s.subject))
  hint('reuse',r=>reusable.has(r.subject) && r.basis==='observed','compare-shape-and-scale-before-reuse')
  hint('geometry',r=>r.shape,'check-silhouette')
  hint('shade',r=>r.material || r.lighting,'compare-material-under-fixed-light')
  hint('transforms',r=>r.motion || r.dependsOn.length,'verify-motion-with-fixed-camera')
  hint('cinema',r=>r.camera,'check-camera-separately')
  hint('compose',r=>r.effect,'compare-effect-on-and-off')
  return {schema:'roccia.studio11.study/1',source:'supplied-notes-only',brief,
    ...(duration===undefined?{}:{duration}),...(fps===undefined?{}:{fps}),...(maxGap===undefined?{}:{maxGap}),
    evidence,subjects,phases,dependencies,missing,uncertainty,routes}
}
