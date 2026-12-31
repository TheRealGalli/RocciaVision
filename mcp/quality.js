import fs from 'node:fs'
import {qualityReport} from '../engine/quality.js'
import {openVideo} from '../engine/video.js'

export function registerQuality(tool,{proj,s,b,txt,P}){
  tool('quality','Review a particle video',
    'Check a saved native video, its resolved timing, opening motion, cue alignment, continuity and target size. Returns frame times for sheet. Local only. Use measure for the existing sampled GPU check.',
    {project:proj,name:s('Video name'),
     direction:s('Studio profile, default cinema. Use sigillo explicitly for a saved triptych.',{enum:['manual','cinema','sigillo']}),
     target:s('Studio delivery target, default generic',{enum:['generic','post','reel']}),
     forms:{type:'object',description:'Original geometry study. Required for Sigillo sign-off. See guide forme.'},
     measure:b('Also run check on sampled frames with the local GPU, default false')},
    ['project','name'],async a=>[txt(await inspectQuality(P,a))],true)
}
export async function inspectQuality(P,{project,name,direction,target,measure,forms}){
      const clip=P.load(project,name)
      if(!Array.isArray(clip.acts))throw Error('quality expects a native video with acts. Use check for scenes or films.')
      const source=clip.music?.timing
      const timing=typeof source==='string'?JSON.parse(fs.readFileSync(P.inside(project,source),'utf8')):source
      const stage=await openVideo(clip,P.inside(project,'.'),{plan:true})
      const measurements=measure?await P.check(project,name):undefined
      return qualityReport(clip,{stage,timing,direction,target,measurements,forms,requireForms:true})
}
