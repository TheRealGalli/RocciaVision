import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {topics} from '../../mcp/visual-guides.js'
const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-visual-'))
const entry=process.argv[2]||fileURLToPath(new URL('../../mcp/visual.js',import.meta.url))
const server=spawn(process.execPath,[entry],{env:{...process.env,VISIONS_HOME:home,ROCCIA_VISION_TOOLS:'full'},stdio:['pipe','pipe','inherit']})
const lines=createInterface({input:server.stdout})[Symbol.asyncIterator]()
let id=0
async function ask(method,params={}){
 server.stdin.write(JSON.stringify({id:++id,jsonrpc:'2.0',method,params})+'\n')
 const msg=JSON.parse((await lines.next()).value)
 assert.equal(msg.id,id)
 return msg
}
const rpc=(name,args)=>ask('tools/call',{name,arguments:args})
async function call(name,args={}){
 const {result,error}=await rpc(name,args)
 assert.ok(result&&!result.isError,JSON.stringify(error||result).slice(0,350))
 return result.content[0].text
}
const timeout=setTimeout(()=>server.kill(),45000)
try{
 const init=(await ask('initialize')).result
 assert.equal(init.serverInfo.name,'roccia-visual')
 const {tools}=(await ask('tools/list')).result
 const names=tools.map(t=>t.name)
 for(const name of ['particles','particle_video','particle_catalog','song','music','geometry','pennino','pennino_edit','lettering','job','delivery'])assert.ok(names.includes(name),name)
 for(const name of ['face','performance','studio_plan','anatomy','live','blender_shot','references','write']){
  assert.ok(!names.includes(name))
  assert.equal((await rpc(name,{})).error.code,-32602)
 }
 assert.deepEqual((await ask('resources/list')).result.resources.map(r=>r.name),topics)
 assert.equal((await ask('resources/read',{uri:'visions://guide/face'})).error.code,-32602)
 for(const topic of topics)assert.ok((await call('guide',{topic})).length>40,topic)
 const page={topic:'particle-states'}
 assert.match(await call('guide',{...page,section:'index'}),/Pendoli accordati/)
 const section=await call('guide',{...page,section:'pendoli'})
 assert.match(section,/wavePendulums/)
 assert(!section.includes('## Corde tese'))
 const batch=JSON.parse(await call('particle_catalog',{ideas:{seed:11,count:10}}))
 assert.equal(batch.ideas.length,10)
 const query={brief:'Pendoli a specchio con pioggia sullo sfondo',signals:['scoreVoice','scoreMusic'],
   drive:'scoreVoice',seed:25,count:1}
 const {ideas:[q]}=JSON.parse(await call('particle_catalog',{ideas:query}))
 assert.equal(q.shot.environment,'mirrorPendulums')
 assert(q.shot.layers[0].set.z< -1000)
 assert.deepEqual(q.requiredSignals,['scoreMusic','scoreVoice'])
 const modelControls=JSON.parse(await call('particle_catalog',{controls:'model'}))
 assert.equal(modelControls.examples.wetFlow.wetFlow,'gravity')
 assert.match(modelControls.sourceTiming,/absolute video seconds/)
 assert.deepEqual(tools.find(t=>t.name==='particle_video').inputSchema.properties.shots.items.properties.sourceTiming.enum,['shot','cue'])
 assert.match(await call('guide',{...page,section:'Calore e acqua locali'}),/sourceTiming/)
 assert.equal((await ask('prompts/list')).result.prompts.length,1)
 assert.deepEqual(JSON.parse(await call('project')).projects,[])
 const project='studio',name='prova'
 await call('project',{name:project})
 const model=JSON.parse(await call('particles',{project,name:'disco',source:{disc:true},count:8192}))
 assert.equal(model.file,'assets/disco.rvp')
 assert.ok(JSON.parse(await call('particle_catalog',{project,file:model.file})).totalParts>3)
 const inspect=JSON.parse(await call('particle_catalog',{project,file:model.file,index:7,metresPerUnit:.00002}))
 assert.equal(inspect.point.index,7)
 assert.equal(inspect.point.positionMetres.length,3)
 const shape=JSON.parse(await call('particle_catalog',{project,file:model.file,recognize:{ids:[inspect.point.part]}}))
 assert.equal(shape.recognition.parts[0].id,inspect.point.part)
 const contact={target:1,metresPerUnit:.00002,radiusMetres:.0006,depthMetres:.0001}
 const gap=JSON.parse(await call('particle_catalog',{contact:{...contact,hit:{type:'clear'}}}))
 assert.deepEqual(gap.set,{})
 const hit={type:'actor',target:1,part:inspect.point.part,local:inspect.point.position,localNormal:[0,0,1],fraction:.5}
 const wet=JSON.parse(await call('particle_catalog',{contact:{...contact,hit,tick:31,hz:120}}))
 assert.equal(wet.set.contactWet.from,30.5/120)
 const macro={index:7,part:inspect.point.part,metresPerUnit:.00002,widthMetres:.006,distanceMetres:.01}
 const measure=JSON.parse(await call('particle_video',{project,name:'measured',video:{size:[360,640],duration:2},
   shots:[{source:model.file,macro,set:wet.set}]}))
 assert.equal(measure.timeline[0].macro.pixelsPerMillimetre,60)
 assert.equal(measure.timeline[0].macro.completeSampling,true)
 const reread=JSON.parse(await call('read',{project,name:'measured'}))
 assert.deepEqual(reread.acts[0].macro.position,inspect.point.position)
 const doc=await call('guide',{topic:'visual'})
 const data=JSON.parse(doc.split('```json')[1].split('```')[0])
 await call('particle_video',data)
 const saved=JSON.parse(await call('read',{project,name}))
 assert.ok(saved.acts[0].world.length)
 assert.match(JSON.stringify(saved.acts),/"strata":1/)
 await call('cue_sheet',{project,name})
 // Resolve relative sources in a later shot, then read the native act back.
 const {ideas:[steam]}=JSON.parse(await call('particle_catalog',{ideas:{count:1,forModel:true,vapor:.18}}))
 assert.equal(steam.shot.sourceTiming,'shot')
 const later={...steam.shot,source:model.file,from:8,travel:{cut:true},count:8192}
 const r=JSON.parse(await call('particle_video',{project,name:'timed',direction:'manual',
   video:{size:[320,400],duration:16,fps:24,hold:0},shots:[{environment:'embers'},later]}))
 assert.equal(r.timeline[1].sourceTiming.emitters[0].from,8.25)
 const compiled=JSON.parse(await call('read',{project,name:'timed'}))
 assert.equal(compiled.acts[1].sourceTiming,undefined)
 assert.equal(compiled.acts[1].set.heatSource.from,8.25)
 console.log(JSON.stringify({profile:init.serverInfo.name,tools:tools.length,requests:id,particle_video:'ok'}))
}finally{
 clearTimeout(timeout)
 server.stdin.end()
 if(server.exitCode===null&&server.signalCode===null)await once(server,'exit')
 fs.rmSync(home,{recursive:true,force:true})
}
