// Map one solver observation back onto the rest material. An impact normal
// points from B to A. The outward normal of A therefore has the opposite sign.
import {compileContactWet} from './core/contact-wet.js'
import {compileRigidPose,rigidPoseMatrix} from './core/rigid-pose.js'

const check=(ok,message)=>{if(!ok)throw Error('rigid.contactWet: '+message)}
const allowed=['body','event','radius','depth','attack','halfLife','strength']
const positive=x=>Number.isFinite(x)&&x>0

export function contactTarget(spec,limit){
 check(spec&&typeof spec==='object'&&!Array.isArray(spec)&&Object.keys(spec).every(k=>allowed.includes(k)),'invalid settings')
 const {body,event=0}=spec
 check(Number.isInteger(event)&&event>=0&&event<limit,'missing event, check impacts and eventLimit')
 check(positive(spec.radius)&&positive(spec.depth),'positive radius and depth required in solver units')
 check(body!=null,'choose a visible body involved in this event')
 return [body,event]
}

// Save both sides while the solver still has the actual contact arms.
// No whole bodies or mutable solver vectors enter the cache. Build only
// the requested inverse transform later, even after changing sides.
export function contactObserver(limit,parts,visible,fracture,material){
 const rest=new Map(parts.map(({id},index)=>[id,visible[index]]))
 if(fracture)rest.set(fracture.body,material)
 const frames=[]
 function side(id,body,arm,normal,offset){
   const initial=rest.get(id)
   if(!initial)return null
   const surface=arm.map((v,k)=>v+normal[k]*offset)
   const part=initial===material?material.partAt(surface,body.axes):initial.firstPart
   return {part,surface,position:initial.position,rest:initial.rotation,rotation:body.rotation.slice()}
 }
 function observe(hit,a,b,ra,rb,depth){
   if(frames.length>=limit)return
   // The floor reports the plane. Other contacts are overlap midpoints.
   const offset=hit.b===null?depth:depth/2
   frames.push([side(hit.a,a,ra,hit.normal,-offset),side(hit.b,b,rb,hit.normal,offset)])
 }
 observe.frames=frames
 return observe
}

export function rigidContact({report},spec,frames){
 const {body,event=0,radius,depth,attack,halfLife,strength}=spec
 check(report.fracture?.body===body||report.parts.some(p=>p.id===body),'unknown or hidden body has no rest surface')
 const hit=report.events[event]
 check(hit&&frames[event],'missing event, check impacts and eventLimit')
 check(body===hit.a||body===hit.b,'choose a visible body involved in this event')
 const left=body===hit.a
 const {part,surface,position,rest,rotation}=frames[event][left?0:1]
 const normal=hit.normal.map(x=>left?-x:x)
 const poses=[rest,rotation].map(q=>[0,0,0,...q])
 const m=rigidPoseMatrix(compileRigidPose({poses,fps:1},'contact'),1)
 const inverse=v=>[0,1,2].map(k=>m[0][k]*v[0]+m[1][k]*v[1]+m[2][k]*v[2])
 const {origin,units}=report
 const center=inverse(surface).map((x,k)=>origin[k]+(x+position[k])*units)
 const contactWet=compileContactWet({part,center,normal:inverse(normal),radius:units*radius,depth:units*depth,
   from:hit.time,attack,halfLife,strength})
 return {body,event,sampleTime:hit.time,contactWet}
}
