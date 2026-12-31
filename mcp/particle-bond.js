import {particleBond} from '../engine/particle-bond.js'
export function bondTools(tool,{proj,s,n,txt,P}){
 const vector=(description,minimum=-1800,maximum=1800)=>({type:'array',description,minItems:3,maxItems:3,items:{type:'number',minimum,maximum}})
 const integer=(description,minimum,maximum)=>n(description,{minimum,maximum,multipleOf:1})
 const subject={type:'object',additionalProperties:false,required:['file'],properties:{
   file:s('Project-relative .rvp source'),part:integer('Restrict attachment to this original part ID',0,0xffffff),
   anchor:vector('Local XYZ before posing. Snaps to the selected part. Omit for the nearest face.'),
   scale:n('Uniform scale around pivot',{minimum:.0001,maximum:1000}),
   rotate:vector('Right-handed XYZ angles in degrees',-3600,3600),pivot:vector('Local pivot, default origin'),
   translate:vector('World translation after scale and rotation'),count:integer('Optional RVP prefix size',100,2000000)}}
 const bridge={type:'object',additionalProperties:false,properties:{
   fibers:integer('Separate strand parts, default 12',1,256),samples:integer('Points per strand including welded endpoints, default 384',8,8192),
   radius:n('Attachment patch and bundle radius, default 18',{minimum:0,maximum:900}),
   bend:vector('World offset at the midpoint'),twist:n('Full turns, default 0.5',{minimum:-16,maximum:16}),color:vector('Optional centre RGB from 0 to 1',0,1)}}
 tool('particle_bond','Connect two posed RVP models with particle fibres',
  'Save a new 3D RVP with dense, disjoint part IDs for both subjects and one ID per fibre. Strand ends coincide with actual surface points. Returns part maps, anchors and a ready particle_video shot. See guide particle-bond.',
  {project:proj,name:s('New pack name without extension'),a:subject,b:subject,bridge},['project','name','a','b'],
  args=>[txt(particleBond(P.inside(args.project,'.'),args))])
}
