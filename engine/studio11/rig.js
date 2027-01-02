// Bind computed contacts and constrained action signals to named local transforms.
// A missing contact (rest or open string) restores the authored resting pose.
import {run as schedule,example as sequence} from './function.js'
import {run as grasp} from './grasp.js'
import {run as fingering} from './fingering.js'

export const example={instances:[{id:'rotor',mesh:'body',material:'iron'}],time:5,
  rig:{sequence,bindings:[{id:'rotor',signal:'drum.speed',axis:'rotation.y',gain:90}]}}
function need(ok,msg){if(!ok)throw Error('rig: '+msg)}
export function compileRig(rig,instances){
  need(Array.isArray(rig.bindings)&&rig.bindings.length>0&&rig.bindings.length<=256,'1..256 bindings')
  const ids=new Map(instances.map((part,i)=>[part.id,i]))
  const hand=rig.grasp?grasp(rig.grasp):null
  need(!hand||hand.reachable,'grasp outside limits')
  const plan=rig.sequence?schedule({...rig.sequence,time:0}):null
  const used=new Set()
  const links=rig.bindings.map(b=>{
    const i=ids.get(b.id)
    need(i!==undefined,'unknown id '+b.id)
    const claim=k=>{const key=b.id+'.'+k;need(!used.has(key),'duplicate '+key);used.add(key)}
    if(b.signal){
      const [part,key]=b.signal.split('.')
      need(plan&&b.signal===part+'.'+key&&Number.isFinite(plan.signals[part]?.[key]),'missing signal')
      need(/^(rotation|position)\.[xyz]$/.test(b.axis)&&Number.isFinite(b.gain),'axis and gain')
      const [field,axis]=b.axis.split('.')
      claim(b.axis)
      return {i,apply(row,signals){
        const vector=[...(row[field]??[0,0,0])]
        vector['xyz'.indexOf(axis)]+=signals[part][key]*b.gain
        return {...row,[field]:vector}
      }}
    }
    need(!instances[i].parent&&!instances[i].motion&&!instances[i].joint,'contacts require unanimated roots')
    const fixed=['shoulder','elbow','wrist'].includes(b.contact)
    need(fixed?hand:rig.fingering&&['fingerContact','handPosition','bowContact','tip','frog'].includes(b.contact),'missing contact source')
    for(const axis of 'xyz')claim('position.'+axis)
    return {i,apply(row,signals,pose){
      const position=(fixed?hand:pose)?.[b.contact]
      return position?{...row,position}:{...row,position:instances[i].position??[0,0,0]}
    }}
  })
  return time=>{
    const signals=plan?schedule({...rig.sequence,time}).signals:null
    const pose=rig.fingering?fingering({...rig.fingering,time}).pose:null
    const result=instances.slice()
    for(const {i,apply} of links)result[i]=apply(result[i],signals,pose)
    return result
  }
}
export function run({rig,instances,time=0}){
  need(Array.isArray(instances)&&instances.length<=16384&&Number.isFinite(time)&&time>=0,'instances or time')
  return {instances:compileRig(rig,instances)(time)}
}
