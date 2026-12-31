import {studioPlan,studioProbe,tasks} from '../../engine/studio-plan.js'
import {studioFlags,specialistTools} from '../../engine/studio-profile.js'
import {skinKey} from '../../engine/core/model-window.js'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
assert(!studioFlags().join('').includes('higgsfield'))
assert(!specialistTools.some(t=>/video|audio|music|publish/.test(t)))
for(const task of tasks){
 const p=studioPlan({task,prompt:'pose'})
 assert.equal(p.provider,['model','character','photo','expression'].includes(task)?'atlas':'local')
 assert.equal(studioPlan({task,available:true}).provider,'local')
 assert.equal(p.uploaded,false)
 assert.equal(p.submitted,false)
 assert(!JSON.stringify(p).includes('higgsfield'))
}
for(const task of ['music','video','__proto__'])assert.throws(()=>studioPlan({task}))
assert.throws(()=>studioPlan({task:'render',gap:'identity'}))
assert.equal(studioPlan({task:'rig',gap:'full-body-rig'}).provider,'local')
const a=studioPlan({task:'character',gap:'full-body-rig',fullBody:true,input:'assets/a.glb'})
assert.equal(a.model,'3d_rigging')
assert.equal(studioPlan({task:'expression',gap:'identity',prompt:'a'}).provider,'higgsfield')
const gpu={task:'simulation',gap:'gpu-capacity',minutes:15,creditsPerHour:80,limitCredits:19}
assert.equal(studioPlan(gpu).blocked,'over-credit-limit')
assert.equal(studioPlan({...gpu,limitCredits:20}).estimate.gpuCredits,20)
for(const route of [gpu,{task:'photo',gap:'identity'},{task:'scene',gap:'editable-scene'},{task:'rig',gap:'full-body-rig',fullBody:true}]){
 assert(studioPlan(route).tools.every(t=>specialistTools.includes(t)))
}
assert(!studioPlan(gpu).tools.some(t=>/video|audio/.test(t)))
assert.notEqual(skinKey({}),skinKey({paired:true}))
const plan=studioPlan({task:'photo',prompt:'portrait'})
const mock=Object.fromEntries(plan.steps.map(s=>[s.tool,{}]))
const fake=async()=>({tools:mock,state:'discovered',modelInfo:{model:{model_id:plan.model},schema_available:true}})
assert.equal((await studioProbe({task:'photo',prompt:'portrait'},fake)).inventoryMatches,true)
delete mock.atlas_generate_image
assert.equal((await studioProbe({task:'photo',prompt:'portrait'},fake)).inventoryMatches,false)
assert.equal((await studioProbe({task:'impact'},()=>assert.fail())).provider,'local')
const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv04-mcp-'))
try{
 const requests=[{method:'tools/list'},...[
 ['studio_plan',{task:'render'}],['project',{name:'demo'}],
 ['particle_video',{project:'demo',name:'ring',target:'post',video:{duration:6,size:[1080,1350],fps:30},shots:[{impact:{count:4096}}]}],
 ['quality',{project:'demo',name:'ring',target:'post'}],['studio_plan',{task:'video'}]
 ].map(([name,args])=>({method:'tools/call',params:{name,arguments:args}}))]
 const lines=execFileSync(process.execPath,[fileURLToPath(new URL('../../mcp/server.js',import.meta.url))],{
   env:{...process.env,VISIONS_HOME:home},encoding:'utf8',input:requests.map((r,id)=>JSON.stringify({jsonrpc:'2.0',id,...r})).join('\n')+'\n'})
 const results=lines.trim().split('\n').map(l=>JSON.parse(l)).sort((a,b)=>a.id-b.id).map(x=>x.result)
 for(const name of ['studio_plan','studio_probe','impact','blender_shot','face_curves','rig_pair','quality','delivery','performance','expression'])
   assert(results[0].tools.some(t=>t.name===name),name)
 const get=i=>{assert.equal(results[i].isError,false,results[i].content[0].text);return JSON.parse(results[i].content[0].text)}
 assert.equal(get(1).provider,'local')
 assert.equal(get(3).quality.target,'post')
 assert.deepEqual(get(3).quality,get(4))
 assert(results[5].isError)
}finally{fs.rmSync(home,{force:true,recursive:true})}
console.log('Studio routing, inventory, paired IDs and MCP OK')
