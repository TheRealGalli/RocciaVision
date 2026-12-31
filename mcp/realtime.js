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
const properties={
 do:{type:'string',enum:['open','check','close','simulate']},
 zones:{type:'array',maxItems:64,items:zone,
  description:'Centres in frame fractions, X right Y down. Circle/sphere use r. Rect/box use full width and height. Sphere and box require z, box also depth.'},
 mask:object({color:{type:'string',pattern:'^#[0-9a-fA-F]{6}$'},count:{type:'integer',minimum:100,maximum:10000}}),
 samples:{type:'array',minItems:1,maxItems:512,description:'simulate only. Seconds in order, stable point IDs. Use gaps up to 0.2 s for continuous trajectories.',
  items:object({t:{type:'number',minimum:0},points:{type:'array',maxItems:128,items:point}},['t','points'])}
}
function simulate(zones,samples){
 if(!zones?.length||!samples?.length)throw Error('realtime: simulate needs zones and samples')
 const contacts=new Contacts(zones),events=[]
 let total=0,hits=0,work=0
 for(const {t,points} of samples){
  work+=zones.length*(1+points.length)
  if(work>100000)throw Error('realtime: reduce zones or samples (100000 contact checks per call)')
  for(const event of contacts.update(t,points)){
   if(event.type==='hit')hits++
   if(total++<256)events.push(event)
  }
 }
 return {events,hits,total,complete:total===events.length}
}
export function registerRealtime(tool,{txt}){
 tool('realtime','Interactive camera and motion',
  'Open a local browser room for a face mask, hand or pointer contacts and user-selected samples. A person starts video in the tab. Check reports session and optional tracking files. Close stops the room. Simulate tests zones and trajectories without camera or audio. See guide realtime.',
  properties,['do'],async({do:action,zones,mask,samples})=>{
   if(action!=='simulate'&&samples!==undefined)throw Error('realtime: samples only apply to simulate')
   if(action!=='open'&&mask!==undefined)throw Error('realtime: mask only applies to open')
   if(action==='simulate')return [txt(simulate(zones,samples))]
   if(action==='open')return [txt(await openRealtime({zones,mask}))]
   if(zones!==undefined)throw Error('realtime: zones only apply to open and simulate')
   if(action==='check')return [txt(checkRealtime())]
   if(action==='close')return [txt(await closeRealtime())]
   throw Error('realtime: unexpected action')
  })
}
