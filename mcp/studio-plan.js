import {studioPlan,studioProbe,tasks,gaps} from '../engine/studio-plan.js'
export function registerStudioPlan(tool,{s,n,b,txt}){
 const fields={task:s('Task. Use performance for recorded movement, expression for a still reference.',{enum:tasks}),
   available:b('Existing suitable local asset, default false. Search references first.'),
   input:s('Reference name, local asset path or public HTTPS reference. Used for planning only.'),
   prompt:s('Art direction for the missing asset'),
   gap:s('Only after establishing a specific missing local and primary cloud capability.',{enum:gaps}),
   fullBody:b('Confirmed complete biped with visible limbs'),
   minutes:n('GPU wall time in minutes'),creditsPerHour:n('Current GPU rate in credits per hour'),limitCredits:n('Maximum credits')}
 tool('studio_plan','Choose the production path',
   'Local first, Atlas for missing stills and models. Give gap only for an unresolved specialist requirement. Offline, no transfer or billing. See guide studio.',
   fields,['task'],a=>[txt(studioPlan(a))],true)
 tool('studio_probe','Verify a cloud route',
   'Read-only host tool inventory and Atlas model metadata for the chosen task. Codex CLI required. No uploads, generation or rental.',
   fields,['task'],async a=>[txt(await studioProbe(a))],true,true)
}
