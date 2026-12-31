#!/usr/bin/env node
// The same read-only geometry tools, for a host with Node alone. Keep this
// entry point free of project, media, native Canvas and GPU imports.
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
import {serve} from './stdio.js'
import {registerShapeTools} from './shape-tools.js'

const published=[]
const txt=value=>({type:'text',text:typeof value==='string'?value:JSON.stringify(value)})
function register(name,title,description,properties,required,run,readOnlyHint){
 if(!readOnlyHint)throw Error('Only read-only tools are allowed here')
 published.push({name,title,description,run,
  inputSchema:{type:'object',properties,required,additionalProperties:false},
  annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}})
}
registerShapeTools(register,{txt})
const TOPICS=published.map(({name})=>name.replaceAll('_','-'))
const G=fileURLToPath(new URL('../guides/',import.meta.url))
const readGuide=name=>{
 if(!TOPICS.includes(name))throw Error('Unknown geometry guide')
 return fs.readFileSync(G+name+'.md','utf8')
}
register('guide','Geometry guide','Read the guide for one of the geometry or timing operations.',
 {topic:{type:'string',enum:TOPICS}},['topic'],a=>[txt(readGuide(a.topic))],true)
const {version}=JSON.parse(fs.readFileSync(new URL('../package.json',import.meta.url),'utf8'))
serve({G,TOPICS,readGuide,INFO:{name:'roccia-vision-shapes',version},
 INSTRUCTIONS:'Geometry and timing only. Use guide for parameter units. No filesystem projects or rendering. Use the full Vision server for media.',
 PROMPTS:[],published,txt})
