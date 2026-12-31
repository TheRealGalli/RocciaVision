// Sweep one component of the initial velocity. The selected run is
// a normal scene. Other runs need neither pose curves nor a point source.
import {designKey} from './design-key.js'
import {projectWork,workSummary} from './rigid-work-info.js'

const check=(ok,message)=>{if(!ok)throw Error('rigid.compare: '+message)}
const numeric=n=>Number.isFinite(n)&&Math.abs(n)<=1e12
let previous

function launch(spec,body,k,value){
 check(Array.isArray(spec.bodies)&&spec.bodies.length<=32,'expected bodies or a design')
 const bodies=spec.bodies.slice()
 const i=bodies.findIndex((b,j)=>(b?.id??j)===body)
 const target=bodies[i]
 check(target&&typeof target==='object'&&!Array.isArray(target)&&!target.fixed,'body must identify a movable solid')
 check(!target.planar||k!==2,'a planar body cannot vary z velocity')
 check(!bodies.some(b=>typeof b?.track==='function'),'use track data instead of a function')
 const {velocity=[0,0,0]}=target
 check(Array.isArray(velocity)&&velocity.length===3&&Array.from(velocity).every(numeric),'invalid velocity')
 const next=velocity.slice()
 next[k]=value
 bodies[i]={...target,velocity:next}
 return {...spec,bodies}
}

function row(value,{events,diagnostics,damage,breaks}){
 const e=events[0]
 const first=e?{a:e.a,b:e.b,time:e.time,impulse:e.impulse,speed:e.speed}:null
 const {impacts,limitedTicks,linearCCD}=diagnostics
 return {value,impacts,first,breaks:breaks.length,detachedAt:breaks[0]?.detachedAt??null,
   peak:damage?.peak??null,remaining:damage?.remaining??null,limitedTicks,
   skipped:linearCCD?.skipped??0,exhausted:linearCCD?.exhausted??0}
}

// The selected run validates exchange, including the derived scales.
// In a design all dynamics already use metres, kilograms and seconds.
function metricRow({value,first,peak,remaining},exchange){
 const length=exchange?.metresPerUnit??1
 const impulse=length*(exchange?.kilogramsPerUnit??1)
 const energy=impulse*length
 function convert(x,factor){
   if(x===null)return null
   const y=x*factor
   check(Number.isFinite(y)&&(x===0||y!==0),'si conversion outside numeric range')
   return y
 }
 return {valueMps:convert(value,length),
   firstSpeedMps:first?convert(first.speed,length):null,
   firstImpulseNs:first?convert(first.impulse,impulse):null,
   peakJ:convert(peak,energy),remainingJ:convert(remaining,energy)}
}

export async function compareRigid({compare,...base},context,run){
 check(compare&&typeof compare==='object'&&!Array.isArray(compare),'expected an object')
 for(const field of Object.keys(compare))check(['body','axis','values','apply','workInfo','si'].includes(field),'unknown field '+field)
 const {body,axis,values,apply=0,workInfo:showWork=false,si=false}=compare
 check(typeof si==='boolean','si must be boolean')
 check(!si||base.design||base.exchange?.metresPerUnit!==undefined&&base.exchange?.kilogramsPerUnit!==undefined,
   'si requires design or exchange with metresPerUnit and kilogramsPerUnit')
 check(typeof showWork==='boolean','workInfo must be boolean')
 check(!showWork||base.fracture,'workInfo requires fracture')
 check(typeof body==='string'&&body.length>0&&body.length<=128||Number.isSafeInteger(body),'expected a body ID')
 const k=['x','y','z'].indexOf(axis)
 check(k>=0,'axis must be x, y or z')
 check(Array.isArray(values)&&values.length>=2&&values.length<=12&&Array.from(values).every(numeric),
   'expected 2..12 finite velocity values within ±1e12')
 check(Number.isInteger(apply)&&apply>=0&&apply<values.length,'apply must index values from zero')
 check(base.beat===undefined,'cannot vary launch during a beat search')
 // Playback projections and the event preview do not alter collision
 // dynamics. Only the chosen scene must satisfy those extra requests.
 const {reduce,groupInfo,workInfo,motionInfo,contactWet,eventLimit,exchange,...physical}=base
 const key=designKey([physical,body,axis,physical.seconds===undefined?context.duration??null:null])
 const saved=key!==undefined&&key===previous?.key?previous.rows:null
 const rows=new Map(),budget={count:new Set(values).size,work:30000000}
 async function evaluate(value,light){
   const trial={budget,light,launch:spec=>launch(spec,body,k,value),
     observe:(report,log)=>rows.set(value,{
       summary:row(value,report),work:workSummary(report.damage,report.breaks,log)})}
   return run(light?physical:base,context,trial)
 }
 // Retain at most the last table's unique values. A new selection
 // needs its own native motion, even on a hit in the scalar table.
 const scene=await evaluate(values[apply],false)
 for(const value of values){
   if(rows.has(value))continue
   if(saved?.has(value))rows.set(value,saved.get(value))
   else await evaluate(value,true)
 }
 // Convert units only for the requested projection. In particular a
 // saved scalar row may have been produced before either scale was known.
 const output=values.map(value=>{
   const {summary,work}=rows.get(value)
   const result=structuredClone(summary)
   if(si)result.si=metricRow(summary,scene.report.exchange)
   if(showWork)result.workInfo=projectWork(work,base.fracture,base.design,exchange)
   return result
 })
 if(key!==undefined)previous={key,rows}
 scene.report.compare={body,axis,apply,rows:output}
 return scene
}
