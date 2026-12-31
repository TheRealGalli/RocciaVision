import {GestureSignals} from '../engine/realtime/signals.js'
import {Contacts} from '../engine/realtime/contacts.js'
import {openRealtime,closeRealtime,checkRealtime} from '../live/realtime-server.js'

const number=(minimum,maximum)=>({type:'number',minimum,maximum})
const object=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false})
const position={id:{type:'string',minLength:1,maxLength:96},x:number(0,1),y:number(0,1),z:number(-2,2)}
const point=object(position,['id','x','y'])
const size=number(1e-6,2)
const zone=object({...position,shape:{type:'string',enum:['circle','rect','sphere','box']},r:size,
 width:size,height:size,depth:size,cooldown:number(0,10),minSpeed:number(0,1000),hysteresis:number(0,1)},
 ['id','shape','x','y'])
const binding=object({
 name:{type:'string',pattern:'^[a-zA-Z][a-zA-Z0-9_]{0,31}$'},
 point:position.id,property:{type:'string',enum:['x','y','z','speed','distance']},other:position.id,
 range:{type:'array',items:number(-1000,1000),minItems:2,maxItems:2,
  description:'Input values at zero and one. Reverse to invert.'},
 rest:number(0,1),smoothing:{...number(0,2),description:'Seconds'}
},['name','point','property'])
binding.if={properties:{property:{const:'distance'}}}
binding.then={required:['other']}
binding.else={not:{required:['other']}}
const properties={
 do:{type:'string',enum:['open','check','close','simulate']},
 field:{type:'boolean',description:'Use a live particle field. With simulate, report the final signals using default or custom bindings.'},
 bindings:{type:'array',items:binding,minItems:1,maxItems:32,
  description:'Map point motion to named controls in 0..1. Set other only for distance between two points.'},
 zones:{type:'array',maxItems:64,items:zone,
  description:'Centres in frame fractions, X right Y down. Circle/sphere use r. Rect/box use full width and height. Sphere and box require z, box also depth.'},
 mask:object({color:{type:'string',pattern:'^#[0-9a-fA-F]{6}$'},count:{type:'integer',minimum:100,maximum:10000}}),
 samples:{type:'array',minItems:1,maxItems:512,description:'simulate only. Seconds in order, stable point IDs. Use gaps up to 0.2 s for continuous trajectories.',
  items:object({t:{type:'number',minimum:0},points:{type:'array',maxItems:128,items:point}},['t','points'])}
}
function simulate(zones=[],samples,field,bindings){
 const controls=field||bindings!==undefined?new GestureSignals(bindings):null
 if((!zones.length&&!controls)||!samples?.length)throw Error('realtime: simulate needs samples and zones, bindings or field:true')
 const contacts=new Contacts(zones),events=[]
 let signals
 let total=0,hits=0,work=0
 for(const {t,points} of samples){
  work+=zones.length*(1+points.length)
  if(work>100000)throw Error('realtime: reduce zones or samples (100000 contact checks per call)')
  const frame=contacts.update(t,points)
  if(controls)signals=controls.update(t,points)
  for(const event of frame){
   if(event.type==='hit')hits++
   if(total++<256)events.push(event)
  }
 }
 return {events,hits,total,complete:total===events.length,...(controls?{signals}:{})}
}
export function registerRealtime(tool,{txt}){
 tool('realtime','Interactive camera and motion',
  'Open a local browser room for a face mask, hand or pointer contacts and user-selected samples. A person starts video in the tab. Check reports session and optional tracking files. Close stops the room. Simulate tests zones and motion bindings without camera or audio. See guide realtime.',
  properties,['do'],async({do:action,zones,mask,samples,field,bindings})=>{
   if(action!=='simulate'&&samples!==undefined)throw Error('realtime: samples only apply to simulate')
   if(action!=='open'&&mask!==undefined)throw Error('realtime: mask only applies to open')
   if(action==='simulate')return [txt(simulate(zones,samples,field,bindings))]
   if(action==='open')return [txt(await openRealtime({zones,mask,field,bindings}))]
   if(zones!==undefined||field!==undefined||bindings!==undefined)throw Error('realtime: zones, field and bindings only apply to open and simulate')
   if(action==='check')return [txt(checkRealtime())]
   if(action==='close')return [txt(await closeRealtime())]
   throw Error('realtime: unexpected action')
  })
}
