import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import * as P from '../engine/project.js'
import {registerParticles} from './particles.js'
import {registerGeometry} from './geometry.js'
import {registerBanco} from './banco.js'
import {registerImpact} from './impact.js'
import {registerQuality} from './quality.js'
import {registerDelivery} from './delivery.js'
import {registerLettering} from './lettering.js'
import {registerPen,registerWorkflow} from './workflow.js'
import {serve} from './stdio.js'
import {guideSection,sectionSpec} from './guide-sections.js'

console.log=console.info=(...args)=>console.error(...args)
const G=fileURLToPath(new URL('../guides/',import.meta.url))
import {topics as TOPICS,curate} from './visual-guides.js'
const readGuide=topic=>curate(topic,fs.readFileSync(path.join(G,topic+'.md'),'utf8'))
const INFO={name:'roccia-visual',title:'Roccia Vision · Visual',version:JSON.parse(fs.readFileSync(new URL('../package.json',import.meta.url))).version}
const INSTRUCTIONS='For varied effects start with particle_catalog({ideas:{}}). Provide brief and available timing signals. Omit seed and recent to rotate suggestions in this process, or supply actual recent IDs newest first. For physical controls use guide with topic particle-states. Request section index for headings, then read the relevant section. Read guide visual, then strata. Work locally. Import an authorized Roccia Audio project with song or use asset and music for an authorized recording. Import 3D with asset or create particles from geometry. Inspect part IDs with particle_catalog. Use effect strata for separate layers, bindings for sound, curves for travel and camera motion. Compose with particle_video, add Pennino strokes and titles as needed, review with cue_sheet, vision_bozza, quality and sheet before render. Check the MP4 with delivery.'
const PROMPTS=[{name:'videoclip',title:'Videoclip a particelle',description:'Un modello e una geometria sotto la stessa regia musicale.',arguments:[{name:'subject',required:true,description:'Modello o idea geometrica'},{name:'audio',description:'Progetto o registrazione locale'}],text:a=>`Leggi visual e strata. Prepara una scena con ${a.subject}. ${a.audio?'Usa la partitura o il file autorizzato '+a.audio:'Prova la sequenza con una mappa di attacchi muta.'} Separa i punti in interno, superficie e scia e verifica la ricomposizione mentre la camera si muove.`}]
const allowed=new Set(('guide project asset song music geometry particle_catalog particles particle_bond particle_fields particle_video cue_sheet impact '+
 'pennino pennino_prova pennino_edit lettering vision_lod vision_bozza read versions look sheet quality check render job delivery').split(' '))
const published=[]
function tool(name,title,description,properties,required,run,readOnlyHint=false){
  if(!allowed.has(name))return
  if(published.some(t=>t.name===name))throw Error('Duplicate tool '+name)
  published.push({name,title,description,inputSchema:{type:'object',properties,required,additionalProperties:false},annotations:{title,readOnlyHint,destructiveHint:false,openWorldHint:false},run})
}
const s=(description,x={})=>({type:'string',description,...x})
const n=(description,x={})=>({type:'number',description,...x})
const b=description=>({type:'boolean',description})
const proj=s('Project name'),work=s('Saved sequence')
const txt=v=>({type:'text',text:typeof v==='string'?v:JSON.stringify(v)})
const img=(canvas,o)=>({type:'image',mimeType:'image/jpeg',data:P.jpeg(canvas,o).toString('base64')})
const keep=(p,f,c)=>{
  const out=P.inside(p,path.join('out',f))
  fs.writeFileSync(out,P.jpeg(c,{kb:700,long:1600}))
  return out
}
const ctx={P,proj,work,s,n,b,txt,img,keep,dir:P.dir}
tool('guide','Visual guides','Start with visual. Use strata for musical layers.',{topic:s('Page',{enum:TOPICS}),section:sectionSpec},['topic'],
 a=>[txt(guideSection(readGuide(a.topic),a.section))],true)
tool('asset','Import local media','Import a local 3D model, musical recording or graphic. GLB, OBJ, STL, PLY, RVP and .geo.json models become reusable points.',
 {project:proj,path:s('Authorized local file'),as:s('Name inside assets'),count:n('Particle count, 100 to 1000000'),time:n('Pose in seconds'),storage:s('RVP format',{enum:['raw','exact','compact']})},
 ['project','path'],async a=>[txt(await P.importAsset(a.project,a.path,a.as,{anatomy:false,convert:true,count:a.count,time:a.time,storage:a.storage}))])
tool('song','Read a local music project','Import exact hits, sections, stems and mix from a specified Roccia Audio project.',
 {project:proj,path:s('Path to the authorized song project or arrangement'),version:s('Rendered version'),as:s('Name for the imported mix')},
 ['project','path'],async a=>[txt(await P.song(a.project,a.path,a))])
tool('render','Render a frame or video','Start a local job. Use from/to for a short test, then job for the result.',
 {project:proj,name:work,as:s('Output',{enum:['film','frame']}),quality:s('Quality',{enum:['draft','standard','max']}),time:n('Frame time in seconds'),from:n('Start'),to:n('End')},
 ['project','name','as'],({project,name,...o})=>[txt({job:P.start(project,name,P.renderOptions(o)).id,next:'job'})])
for(const register of [registerWorkflow,registerParticles,registerGeometry,registerImpact,registerPen,registerBanco,registerLettering,registerQuality,registerDelivery])register(tool,ctx)
if(published.length!==allowed.size)throw Error('Incomplete Visual tool registry')
serve({G,TOPICS,INFO,INSTRUCTIONS,PROMPTS,published,txt,readGuide})
