import {visionPreview,previewSchema} from '../engine/vision-preview.js'
import {particleStorage,storageSchema} from '../engine/particle-storage.js'
import {visualScore,visualScoreSchema} from '../engine/visual-score.js'
import fs from 'node:fs'
import {motionRig,motionRigSchema} from '../engine/motion-rig.js'
import {sceneSet,sceneSetSchema} from '../engine/scene-set.js'
import {avEdit,avEditSchema} from '../engine/av-edit.js'
import {avScore,avScoreSchema} from '../engine/av-score.js'
import {studioTake,takeSchema} from '../engine/studio-take.js'
import {withHeavyJob} from '../engine/heavy.js'

export const studioTools={
 vision_preview:[previewSchema,'See unsaved frames','Choose exactly one of recipe, score or take. Returns a GPU contact sheet and composition metrics. Writes no project files. Read guide regia-mcp.',visionPreview],
 visual_score:[visualScoreSchema,'Direct symbolic scenes','Turn motifs and authored cues into a timed particle_video recipe. No files written. Read guide visual-score.',visualScore],
 particle_pack:[storageSchema,'Measure or compress particle assets','Compare RVP sizes without writing, or choose a new name for a lossless exact or quantized compact copy.',particleStorage],
 studio_take:[takeSchema,'Direct a music video take','Plan, proof or render one new 3D take with optional music and revisioned score. Read guide regia.'],
 motion_rig:[motionRigSchema,'Rig particle chains','Create articulated 3D RVP with persistent contacts, moving anchors, variable sections and fibers. Read guide motion-rig.',motionRig],
 scene_set:[sceneSetSchema,'Build a local set','Build a Blender set, matching RVP, moving camera, depth, normals and instance masks. Read guide scene-set.',sceneSet],
 av_score:[avScoreSchema,'Coordinate music and picture','Exchange versioned musical cues, edit requests and replies with Roccia Audio and other agents. Read guide av-score.',avScore],
 av_edit:[avEditSchema,'Cut on the score','Plan or export an edit from works and clips. Cache shots, trim frame ranges or export to Remotion. Read guide av-edit.',avEdit]
}
export async function runStudio(P,cmd,project,args,progress){
 const root=P.inside(project,'.')
 if(!fs.lstatSync(root).isDirectory())throw Error('Use a local project directory')
 const [, , ,run]=studioTools[cmd]
 const work=()=>run?run(root,args):studioTake(P,project,args,progress)
 if(cmd==='visual_score'||cmd==='av_score'||(['av_edit','studio_take'].includes(cmd)&&args.mode==='plan'))return work()
 return withHeavyJob(cmd+' '+project,work,{timeoutMs:600000})
}
export function registerStudioTools(tool,{P,proj,txt,img}){
 for(const [cmd,[schema,title,description]] of Object.entries(studioTools)){
  tool(cmd,title,description,{project:proj,...schema.properties},['project',...schema.required||[]],
   async({project,...args})=>{
    const report=await runStudio(P,cmd,project,args)
    return report.canvas?[txt(report),img(report.canvas,{long:1600,kb:420})]:[txt(report)]
   },cmd==='visual_score'||cmd==='vision_preview')
 }
}
