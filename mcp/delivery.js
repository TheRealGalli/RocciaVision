import fs from 'node:fs'
import path from 'node:path'
import {inspectDelivery} from '../engine/delivery.js'

export function registerDelivery(tool,{proj,s,n,b,txt,P}){
 tool('delivery','Inspect a final MP4',
   'Decode every frame locally. Check output size, duration, fps, audio track presence, border lines, freezes, cadence and jumps. See guide delivery.',
   {project:proj,file:s('Project-relative MP4 under out/'),size:{type:'array',minItems:2,maxItems:2,items:n('Pixels'),description:'Expected [width,height]'},
    fps:n('Expected frame rate'),duration:n('Expected video duration in seconds'),audio:b('Expect an audio stream'),loop:b('Check first and last frame similarity')},
   ['project','file'],async({project,file,...o})=>{
     if(!file.startsWith('out/')||file.split(/[\\/]/).includes('..'))throw Error('Choose an MP4 under out/')
     const root=fs.realpathSync(P.dir(project)),out=path.join(root,'out')
     const target=fs.realpathSync(P.inside(project,file))
     if(!target.startsWith(out+path.sep))throw Error('Choose an MP4 under out/')
     return [txt(await inspectDelivery(target,o))]
   },true)
}
