import {geometry,groups,turnOutline} from '../engine/geometry.js'
import {openVideo} from '../engine/video.js'
export function registerGeometry(tool,{proj,work,s,n,txt,P}){
 registerBuilders(tool,{proj,s,n,txt,P})
 tool('geometry','Find reusable geometric shapes',
  'Search the local procedural library in English or Italian. Use an id for one editable act. See guide geometry. No network or model downloads.',
  {outline:{type:'array',description:'Outer ring [x,y] pairs of one upright symmetric rigid solid. Image y points down. No holes.',items:{type:'array',items:{type:'number'},minItems:2,maxItems:2},minItems:4,maxItems:4096},height:n('Output height for outline',{minimum:10,maximum:4000}),id:s('Recipe id'),query:s('Short search terms',{maxLength:100}),group:s('Category',{enum:groups}),limit:n('1 to 32 results',{minimum:1,maximum:32})},
  [],a=>{
   if(a.outline!==undefined){
    if(['id','query','limit','group'].some(k=>a[k]!==undefined))throw Error('Use outline and height alone')
    return [txt(turnOutline(a.outline,a.height))]
   }
   if(a.height!==undefined)throw Error('height needs outline')
   return [txt(geometry(a))]
  },true)
 tool('cue_sheet','Inspect a music-directed video',
  'Resolve act cues against the current local score without rendering. Times are seconds relative to the film. A cue only changes visual progress p.',
  {project:proj,name:work},['project','name'],async({project,name})=>{
    const d=P.load(project,name)
    if(!Array.isArray(d.acts))throw Error('cue_sheet requires a videoclip')
    const stage=await openVideo({...d,photo:typeof d.photo==='object'?undefined:d.photo},P.dir(project),{plan:true})
    return [txt({fps:stage.fps,duration:stage.end,acts:stage.acts.map(({i,from,to,cue})=>({
      index:i,name:d.acts[i].name,from,to,...(cue?{source:cue.source,at:cue.at,target:cue.target,event:cue.time,snap:cue.snap,frame:cue.frame}: {})
    }))})]
  },true)
}

function registerBuilders(tool,{proj,s,n,txt,P}){
 const array=(items,minItems,maxItems,description)=>({type:'array',items,minItems,maxItems,description})
 const pair=array({type:'number'},2,2,'[x,y]')
 const seed=n('Integer 0–4294967295, default 42')
 const png={file:s('Local assets/name.png'),crop:array({type:'number'},4,4,'[x,y,width,height] source pixels'),channel:s('Channel',{enum:['light','dark','alpha']}),blur:n('Box radius, integer 0–32')}
 function add(kind,title,about,params,required=[]){
  tool(kind,title,about+' Writes reusable assets/name.geo.json. Merge pictures and act into a videoclip. See guide geometry.',
   {project:proj,name:s('New picture id, letters, digits and underscore'),...params},['project','name',...required],async({project,...args})=>{
    const {buildGeometry}=await import('../engine/geometry-kit.js')
    return [txt(await buildGeometry(P.dir(project),kind,args))]
   })
 }
 add('trace_outline','Trace the largest contour','Trace a PNG mask, retaining significant holes. Error measures simplification only.',
  {...png,threshold:n('1–254, default 128'),minHole:n('Minimum hole area in sampled pixels, default 12'),tolerance:n('Deviation at 1080 wide, 0–12'),turnHeight:n('Optional 10–4000. Only upright symmetric solids without holes')},['file'])
 add('terrain_mesh','Simplify terrain','Adaptive rotating surface from a height map or procedural mountain. Brightness means elevation.',
  {...png,seed,grid:n('Samples per side',{enum:[33,65,129,257]}),height:n('Peak scale relative to width, .01–1'),error:n('Maximum sampled height error in tile widths, default .005')})
 add('branch_growth','Grow a branching structure','Generate connected branches with repeatable growth and wind.',
  {seed,rounds:n('Integer 1–9, default 5'),angle:n('Fork degrees 1–100'),axiom:s('F X + - [ ], default X'),ruleF:s('Default FF'),ruleX:s('Default F[+X][-X]FX')})
 add('solve_chain','Solve a 2D joint chain','Bake planar motion with fixed lengths. Check tip errors and abrupt turns. This is a joint guide.',
  {root:pair,lengths:array({type:'number'},2,12,'Bone lengths, default [120,96]'),limits:array(pair,1,11,'One [negative,positive] magnitude pair in degrees per joint. Image y points down.'),
   targets:array(array({type:'number'},3,3,'[t,x,y]'),1,512,'Increasing [seconds,x,y] from time 0'),fps:n('1–60 integer, at most 8192 samples')},['targets'])
}
