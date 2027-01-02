import {strategy} from '../engine/studio11/strategy.js'
import {compare} from '../engine/studio11/adaptive.js'
import {createCanvas,ImageData} from '@napi-rs/canvas'
import {applyRecipes,readRecipe,saveRecipe} from '../engine/studio11/portable.js'
import {save,load,list,recipes} from '../engine/studio11/archive.js'
import {output} from '../engine/studio11/export.js'
import {prepare} from '../engine/studio11/pipeline.js'
import {build as arc} from '../engine/studio11/arc.js'
import {build as press} from '../engine/studio11/press.js'
import * as m_rig from '../engine/studio11/rig.js'
import * as m_audit from '../engine/studio11/audit.js'
import * as m_budget from '../engine/studio11/budget.js'
import * as m_cinema from '../engine/studio11/cinema.js'
import * as m_compose from '../engine/studio11/compose.js'
import * as m_direct from '../engine/studio11/direct.js'
import * as m_fasteners from '../engine/studio11/fasteners.js'
import * as m_fingering from '../engine/studio11/fingering.js'
import * as m_finish from '../engine/studio11/finish.js'
import * as m_function from '../engine/studio11/function.js'
import * as m_geometry from '../engine/studio11/geometry.js'
import * as m_grasp from '../engine/studio11/grasp.js'
import * as m_inspect from '../engine/studio11/inspect.js'
import * as m_instances from '../engine/studio11/instances.js'
import * as m_lod from '../engine/studio11/lod.js'
import * as m_path from '../engine/studio11/path.js'
import * as m_pattern from '../engine/studio11/pattern.js'
import * as m_performance from '../engine/studio11/performance.js'
import * as m_raster from '../engine/studio11/raster.js'
import * as m_recipe from '../engine/studio11/recipe.js'
import * as m_reuse from '../engine/studio11/reuse.js'
import * as m_shade from '../engine/studio11/shade.js'
import * as m_strands from '../engine/studio11/strands.js'
import * as m_study from '../engine/studio11/study.js'
import * as m_transforms from '../engine/studio11/transforms.js'
const modules={rig:m_rig,audit:m_audit,budget:m_budget,cinema:m_cinema,compose:m_compose,direct:m_direct,fasteners:m_fasteners,fingering:m_fingering,finish:m_finish,function:m_function,geometry:m_geometry,grasp:m_grasp,inspect:m_inspect,instances:m_instances,lod:m_lod,path:m_path,pattern:m_pattern,performance:m_performance,raster:m_raster,recipe:m_recipe,reuse:m_reuse,shade:m_shade,strands:m_strands,study:m_study,transforms:m_transforms}
const need=(v,msg)=>{if(!v)throw Error('vision_studio: '+msg)}
const str={type:'string'},int={type:'integer'},obj={type:'object'}
const operations={
 recipes:'project',readRecipe:'recipe',saveRecipe:'project name input recipe',
 audit:'project name revision input',
 plan:'brief input observations',module:'area input',catalog:'',list:'project',
 read:'project name revision input',photo:'project name revision settings',film:'project name revision settings'
}
const source='project name revision example input scene solid changes imports settings research bindings'
operations.compare=source+' options'
for(const k of ['preview','preflight','save','describe'])operations[k]=source

function plan({brief,input={},observations}){
 const study=observations?m_study.run({brief,observations,...Object.fromEntries(['duration','fps'].filter(k=>k in input).map(k=>[k,input[k]]))}):undefined
 const d=m_direct.run({...input,brief})
 const {route,host,path,phases:steps,existing}=strategy(brief,d,input)
 const context={route,study,host,path}
 if(route.tool==='clarify')return {...context,decision:d}
 if(existing)return {...context,decision:{status:d.status,objective:d.objective,constraints:d.constraints},phases:steps}
 if(route.tool!=='vision_studio')return {...context,decision:d,phases:steps}
 const {mode,status,objective,constraints,reuse,scientific}=d
 const phases=[
   'Study references by timestamp. Keep observed, inferred and proposed details distinct. Resolve missing views and scale before claiming accuracy.',
   'Check project revisions with list. Build one part at true scale. Use imports for existing groups, patterns for repeats, joints for constrained movement.',
   ...steps,
   mode==='hybrid'?'Use opaque meshes for silhouette and occlusion. Add strands, points or one local RVP. Check depth with the same camera.':'Check silhouette, shading and joint clearance before adding more detail.',
   'Inspect start, contact and final poses with preview. Save a named revision. Preflight that revision at output size and check warnings.',
   'Use the returned pinned call. Verify the file. Studio 1.1 makes silent films. Handle authorized sound separately.'
 ]
 return {...context,decision:{mode,status,objective,constraints,reuse,scientific},phases,
   limits:['Opaque depth. Additive particles. No glass, ray-traced interreflection or physical validation.','Numeric cues only. No sound synthesis.'],
   next:!study?{op:'module',area:'study'}:{op:'catalog'}}
}
function group({meshes={},materials={},instances=[],patterns=[]},source=false){
 return {meshes,materials,instances:source&&patterns.length?[...instances,...m_pattern.expand(patterns)]:instances}
}
function resolve(a){
 const kinds=['example','scene','revision','solid'].filter(k=>a[k]!==undefined)
 need(kinds.length===1,'choose exactly one of scene, example, solid or revision')
 need(!a.input||a.op==='audit'||a.example==='arc','input is for arc parameters')
 let scene=a.scene??(a.solid?m_instances.fromSolids(a.solid.scene,a.solid.time??0):
   a.example==='arc'?arc(a.input):a.example==='press'?press():load(a.project,a.name,a.revision))
 for(const part of a.imports??[]){
   const {name,revision,ids,includeChildren=true,prefix}=part
   need(name&&Number.isInteger(revision)&&prefix,'import requires same-project name, revision and prefix')
   const added=m_reuse.run({scene:group(load(a.project,name,revision),true),target:group(scene),prefix,includeChildren,...(ids?{ids}:{})}).scene
   scene={...scene,...added}
 }
 if(a.bindings)scene=applyRecipes(scene,a.bindings)
 if(a.changes)scene=m_recipe.edit(scene,a.changes)
 if(a.research)scene={...scene,research:m_study.run(a.research)}

 return prepare(scene,a.project)
}
function describe(scene){
 const {meshes={},materials={},instances=[],patterns=[],points=[],strands=[],cameraTrack,...rest}=scene
 return {camera:rest.camera,duration:rest.duration,fps:rest.fps,keys:cameraTrack?.length,meshes:Object.keys(meshes),materials:Object.keys(materials),
   instances:instances.slice(0,20),omitted:Math.max(0,instances.length-20),patterns:patterns.map(p=>p.id),points:points.length,strands:strands.length,beam:!!scene.beam}
}
function capped(value){
 need(Buffer.byteLength(JSON.stringify(value))<=900000,'response too large. Request describe or a smaller module sample.')
 return value
}
export function registerStudio11(tool,{proj,txt}){
 tool('vision_studio','Vision 1.1 · Study, assemble and composite',
   'Plan new scenes or edits with plan. Use compare for CPU estimates across RAM profiles. Guide studio11. Reuse 3D groups, combine opaque surfaces and emissive particles with shared depth, preview, save a new project revision and preflight before photo or silent film. Reads local projects. Save reusable numeric parts with saveRecipe. Only save, saveRecipe, photo and film write.',
   {op:{type:'string',enum:Object.keys(operations)},project:proj,name:str,revision:int,
    brief:str,research:{...obj,description:'Persist a study with brief and observations in this scene.'},observations:{type:'array',items:obj,maxItems:256},area:{type:'string',enum:Object.keys(modules)},
    input:{...obj,description:'plan {source:new|photo|video,mode:solid|particles|hybrid,output:film|image|model}, module parameters, saveRecipe {kind,params} or arc {sectors:12}.'},
    recipe:{...obj,description:'Pinned portable recipe {project,name,revision,overrides?}. See studio11-recipes.'},
    bindings:{type:'array',maxItems:16,items:obj,description:'Pinned recipes with target for geometry, material or motion.'},
    scene:{...obj,description:'Studio 1.1 JSON. See guide studio11.'},solid:{...obj,description:'{scene,time} samples opaque Solids.'},
    example:{type:'string',enum:['arc','press']},changes:{type:'array',items:obj},
    imports:{type:'array',maxItems:16,items:obj,description:'Same-project groups with name, revision, prefix and optional ids.'},
    options:{type:'object',additionalProperties:false,properties:{profiles:{type:'array',items:int,maxItems:12},range:{type:'array',items:int,minItems:2,maxItems:2}}},
    settings:{type:'object',additionalProperties:false,properties:{visibility:{type:'string',enum:['auto','direct','prepass']},quality:{type:'string',enum:['draft','auto','final','manual']},width:int,height:int,ss:int,temporal:int,ramMiB:int,
      shutter:{type:'number'},time:{type:'number'},film:{type:'boolean'}}}
   },['op'],async a=>{
     const {op,project,name,revision,settings={}}=a
     const allowed=operations[op].split(' ')
     for(const k of Object.keys(a))need(k==='op'||allowed.includes(k),'unexpected '+k+' for '+op)
     if(op==='plan')return [txt(capped(plan(a)))]
     if(op==='catalog')return [txt({guide:'studio11',areas:Object.keys(modules),examples:['arc','press'],recipes:'studio11-recipes',estimates:'studio11-comparisons',usage:'module with area returns its example input. Supply input to execute.'})]
     if(op==='module'){
       need(Object.hasOwn(modules,a.area),'select an area')
       const m=modules[a.area]
       return [txt(a.input?capped(m.run(a.input)):{guide:'studio11-'+a.area,input:m.example})]
     }
     if(op==='recipes')return [txt(capped(recipes.list(project)))]
     if(op==='saveRecipe')return [txt(saveRecipe(a))]
     if(op==='readRecipe')return [txt(capped(readRecipe(a.recipe)))]
     if(op==='list')return [txt(list(project))]
     if(op==='read'){
       const scene=load(project,name,revision)
       if(!a.input)return [txt(capped(scene))]
       const {field,offset=0,limit=20}=a.input
       need(typeof field==='string'&&Object.hasOwn(scene,field),'unknown scene field')
       need(Number.isInteger(offset)&&offset>=0&&Number.isInteger(limit)&&limit>0&&limit<=100,'page range')
       const value=scene[field]
       return [txt(capped(Array.isArray(value)?{total:value.length,items:value.slice(offset,offset+limit)}:value))]
     }
     const exporting=op==='photo'||op==='film'
     if(exporting)need(project&&name&&Number.isInteger(revision),'exports require project, name and pinned revision')
     const p=resolve(a)
     if(op==='audit')return [txt(capped(p.auditMotion(a.input)))]
     if(op==='describe')return [txt(capped({totals:p.totals,...describe(p.scene)}))]
     const film=op==='preflight'||op==='compare'?settings.film??true:op==='film'
     if(op==='compare'){
       const {width=480,height=360}=settings
       const {instances,vertices,triangles,points}=p.totals
       const {frames,fps}=p.job({quality:op==='preview'?'draft':'auto',...settings,film}).meta
       return [txt(compare({width,height,frames,fps,instances,vertices,triangles,points,lights:(p.scene.lights?.length??0)+(p.scene.beam?2:0)},settings,a.options))]
     }
     if(op!=='preflight')need(settings.film===undefined||settings.film===film,'film setting conflicts with op')
     if(op==='save'){
       need(project&&name&&!a.settings,'save requires project and name without render settings')
       // Small samples catch bad material, camera, cue and point data before persistence.
       for(const time of [0,(p.scene.duration??1)/2,p.scene.duration??1])p.job({width:64,height:48,time}).frame()
       const info=save(project,name,p.scene)
       return [txt({...info,totals:p.totals,next:{op:'preflight',project,name,revision:info.revision}})]
     }
     const {frame,meta}=p.job({quality:op==='preview'?'draft':'auto',...settings,film})
     if(op==='preflight'){
       const next=meta.cost.pass&&revision&&project&&name&&!a.changes&&!a.imports&&!a.research&&!a.bindings?
         {op:film?'film':'photo',project,name,revision,settings:{...settings,width:meta.width,height:meta.height,ss:meta.ss,temporal:meta.temporal}}:undefined
       return [txt({...meta,pass:meta.cost.pass,next})]
     }
     need(meta.cost.pass,'preflight failed '+meta.cost.reasons.join(', '))
     const {width,height,frames,fps}=meta
     if(op==='preview'){
       need(width*height<=1048576,'preview limit 1 Mpx')
       const c=createCanvas(width,height)
       c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(frame()),width,height),0,0)
       return [txt(meta),{type:'image',mimeType:'image/png',data:c.toBuffer('image/png').toString('base64')}]
     }
     need(exporting,'unknown operation')
     const file=await output({project,name,width,height,frames,fps,frame})
     return [txt({project,name,revision,...file,settings:{...settings,width,height,ss:meta.ss,temporal:meta.temporal},profile:meta.profile,totals:p.totals})]
   })
}
