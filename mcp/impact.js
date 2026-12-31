import {impactShot,impactSignals} from '../engine/impact.js'
export function impactSchema(n,s){
 return {type:'object',additionalProperties:false,description:'Local radial fracture and return with a score-synced pressure front. See guide impact.',properties:{
   shards:n('Even number of fragments, default 20',{minimum:8,maximum:30,multipleOf:2}),
   seed:n('Repeatable fracture pattern',{minimum:0,maximum:65535,multipleOf:1}),
   strength:n('Throw intensity, default 1',{minimum:.35,maximum:1.4}),
   at:n('Launch as a fraction of this shot, default 0.26',{minimum:.12,maximum:.55}),
   signal:s('Accent used to align launch',{enum:impactSignals}),
   count:n('Sample count. Omit to use the director budget.',{minimum:2048,maximum:1000000,multipleOf:1})}}
}
export function registerImpact(tool,{s,n,b,txt}){
 tool('impact','Direct a local 3D impact','Create an editable impact shot for particle_video. No files or network. Set expand for the full parametric geometry and motion channels.',
   {...impactSchema(n,s).properties,expand:b('Return the complete shot instead of the compact recipe')},[],({expand=false,...options})=>{
     const shot=impactShot(options)
     return [txt({shot:expand?shot:{impact:options},parts:shot.set.motion.length,cue:shot.cue,
       next:'Insert shot into particle_video.shots. Give from after the first shot. Check timeline.at and inspect the release and return with sheet.'})]
   },true)
}
