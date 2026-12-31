import {shotPolicy,shotOptions} from '../engine/shot-policy.js'

export function registerShotCheck(tool,{s,b,txt}){
 const enums=Object.fromEntries(Object.entries(shotOptions).map(([k,values])=>[k,s(k,{enum:values})]))
 tool('shot_check','Choose a camera and motion method','Read-only feasibility check before storyboarding. An exact recording covers its own camera path. A single picture only covers visible surfaces. See guide direction.',{
  ...enums,modelReady:b('Complete model checked across planned angles'),rigReady:b('Verified model and controls for this movement'),recording:b('Exact take and framing are available')
 },['subject'],a=>[txt(shotPolicy(a))],true)
}
