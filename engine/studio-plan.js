// Fixed capabilities, never arbitrary tool forwarding. Delegated actions belong
// to the host, which owns OAuth, transfer permissions and billing confirmation.
import {endpoint} from './studio-profile.js'
import {atlasPlan} from './atlas.js'
import {providerStatus} from './provider-status.js'
export const tasks=['model','character','photo','expression','performance','rig','scene','impact','simulation','render','particles']
export const gaps=['identity','full-body-rig','editable-scene','gpu-capacity']
const flow={
 model:['asset','blender_shot','particle_catalog','particle_video'],
 character:['asset','blender_shot','rig_pair','particle_video'],
 photo:['asset','letters'], expression:['asset','anatomy','expression'],
 performance:['performance','face_curves','blender_shot'],
 rig:['blender_shot','rig_pair','particle_video'],
 scene:['geometry','particles','particle_video'], impact:['impact','particle_video'],
 simulation:['blender_shot','particles','particle_video'],
 render:['quality','sheet','render','delivery'],particles:['particles','particle_video']
}
const hf={
 identity:{tasks:['photo','expression','character'],model:'text2image_soul_v2',
   output:'Still reference. For character, follow with a separate 3D stage. No facial curves.',
   tools:['soul_list','models_get','estimate_image_cost','generate_image','jobs_wait'],
   check:'Use an approved identity or an existing Soul ID. Check eyes and jaw against the reference.'},
 'full-body-rig':{tasks:['rig','character'],model:'3d_rigging',output:'Rigged body GLB. Inspect bones, weights, fingers and face separately.',
   tools:['models_get','generate_3d','jobs_wait'],
   check:'One complete biped with visible limbs. For an existing GLB check model_url compatibility and price before submission.'},
 'editable-scene':{tasks:['scene','simulation'],output:'Editable .blend plus GLB interchange. Keep lights and camera with the source.',
   tools:['scene_builder_3d_create_project','scene_builder_3d_import_asset','scene_builder_3d_show_scene','scene_builder_3d_get_blend','scene_builder_3d_get_glb'],
   check:'Review scale, camera, textures, rig and export compatibility on one shot.'},
 'gpu-capacity':{tasks:['render','simulation','impact'],output:'Blender Studio project and selected VFX passes. Final particle composition on Mac.',
   tools:['gpu_list_gpus','gpu_rent','gpu_rental','gpu_rental_exec','gpu_rental_stop'],
   check:'Measure one local frame first. Verify exact GPU, CPU, RAM, wall time and maximum credits. Check Stop even after errors.'}
}
const common={mode:'plan',submitted:false,uploaded:false}
function specialist({task,gap,fullBody,input,prompt,minutes,creditsPerHour,limitCredits}){
 const spec=hf[gap]
 if(!spec?.tasks?.includes(task))throw Error('Unsupported capability gap for '+task)
 if(gap==='full-body-rig'&&fullBody!==true)
   return {...common,provider:'local',task,blocked:'Full body required. Inspect a bust, glove or partial rig locally.',next:flow.rig}
 const model=gap==='full-body-rig'&&input&&!/\.glb$/i.test(input)?'image_to_3d':spec.model
 const plan={...common,provider:'higgsfield',task,gap,endpoint,
  expected:spec.output,model,review:spec.check,tools:[...spec.tools],
  before:'Resolve live tools/list schemas. Confirm selected files and current quote in the host. Never retry a charge automatically.',
  next:gap==='identity'?flow.photo:gap==='full-body-rig'?flow.rig:gap==='editable-scene'?flow.model:flow.render}
 if(gap==='identity'){
   plan.brief={prompt,reference:'Approved portrait or Soul ID',output:'one still'}
   if(!prompt?.trim())plan.blocked='expression-brief-required'
 }
 if(gap==='full-body-rig'){
   plan.brief=model==='image_to_3d'?{pose_mode:'a-pose',enable_pbr:true,enable_rigging:true,should_texture:true}:{model_url:'$approved.glb'}
   if(!input)plan.blocked='approved-model-required'
 }
 if(gap==='gpu-capacity'){
   plan.prepare=['blender_shot inspect','blender_shot frame','blender_shot package']
   plan.storage='/project'
   plan.stop='Collect the selected results, stop this rental, confirm stopped with gpu_rental.'
   if([minutes,creditsPerHour,limitCredits].every(x=>Number.isFinite(x)&&x>0)){
     const gpuCredits=Math.ceil(minutes*creditsPerHour/60*100)/100
     plan.estimate={minutes,creditsPerHour,gpuCredits,limitCredits,scope:'GPU only, verify extra costs in current quote'}
     if(!Number.isFinite(gpuCredits)||gpuCredits>limitCredits)plan.blocked='over-credit-limit'
   }else plan.blocked='supply-minutes-rate-and-credit-limit'
 }
 return plan
}
export function studioPlan(options={}){
 const {task,gap,available=false}=options
 if(!tasks.includes(task))throw Error('Use a supported 3D, VFX or still task')
 if(gap!==undefined&&!gaps.includes(gap))throw Error('Unknown capability gap')
 if(gap)return specialist(options)
 if(!available&&['model','character','photo','expression'].includes(task))
   return {...common,...atlasPlan(options),before:'Search local references first. Use this plan only for missing assets.'}
 return {...common,provider:'local',task,next:flow[task],review:'Check the first gesture, the change of form and the return with sheet and quality.'}
}
// Probe only tool definitions and public model details, never prompt or asset.
export async function studioProbe(options,probe=providerStatus){
 const p=studioPlan(options)
 if(p.provider==='local')return {provider:'local',state:'local',next:p.next}
 const atlas=p.provider==='atlas'
 const listed=await probe(p.provider,atlas?{model:p.model}:{})
 const calls=atlas?p.steps:p.tools.map(tool=>({tool}))
 const required=[...new Set(calls.map(c=>c.tool))]
 const missing=required.filter(k=>!Object.hasOwn(listed.tools??{},k))
 const mismatched=[]
 if(atlas)for(const step of calls){
   const spec=listed.tools?.[step.tool]
   if(!spec)continue
   const keys=Object.keys(step.arguments)
   if((spec.required??[]).some(k=>!keys.includes(k))||
      spec.additionalProperties===false&&keys.some(k=>!Object.hasOwn(spec.properties??{},k)))mismatched.push(step.id)
 }
 const info=listed.modelInfo,modelVerified=atlas&&info?.model?.model_id===p.model&&info?.schema_available===true
 return {provider:p.provider,server:listed.server,state:listed.state,auth:listed.auth,required,missing,mismatched,
   ...(atlas?{model:p.model,modelVerified,defaultsUSD:modelVerified?info.estimated_price_at_defaults_usd:undefined,
     note:'Catalogue defaults only. Recheck parameters and exact quote before spending.'}:{}),
   inventoryMatches:listed.state==='discovered'&&!missing.length&&!mismatched.length&&(!atlas||modelVerified),
   submitted:false,uploaded:false}
}
