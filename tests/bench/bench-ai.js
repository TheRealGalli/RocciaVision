// node tests/bench/bench-ai.js
// Run the same tasks against independent standard and compact servers. No
// assets or project files are shared. Compare the resulting bytes on disk.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {session} from './bench-ai-client.js'

const project='studio'
const profile={points:[[0,0,0],[0,30,0],[22,52,8]],radii:[4,3,1],firstPart:5,unit:'mm',color:'#ebb35c'}
const rigid={seconds:1,units:240,bodies:[{id:'box',position:[0,1,0],size:[1,1,1]}],
 fracture:{body:'box',grid:[2,2,1],energy:0.1}}
const design={unit:'mm',parts:[{name:'base',size:[40,5,20],at:[0,0,0]}]}
function scenario(ai){
 return session(ai?'ai':'',async({home,group,rpc,raw,call})=>{
  const exec=async(tool,args,options={})=>{
   if(!ai)return {value:await call(tool,args)}
   const answer=await call('vision_run',{tool,args,...options})
   assert.ok(answer.ref&&!answer.viewError,answer.viewError)
   return {ref:answer.ref,value:answer.value??answer.page?.value}
  }
  group('start')
  await rpc('initialize',{protocolVersion:'2025-11-25',clientInfo:{name:'bench',version:'1'},capabilities:{}})
  const {tools}=await rpc('tools/list')
  group('schema')
  const field=ai?(await call('vision_help',{tool:'particle_video',field:'shots[].motion',full:true})).inputSchema:
    tools.find(t=>t.name==='particle_video').inputSchema.properties.shots.items.properties.motion
  group('model')
  await exec('project',{name:project})
  const shape=await exec('profile_path',profile)
  assert.deepEqual(shape.value.warnings,[])
  const model=await exec('particles',{project,name:'tubo',count:256,storage:'exact',
    ...(!ai?{source:shape.value.source}:{})},{edits:[{path:'/source',from:shape.ref,at:'/source'}]})
  const {file}=model.value
  const {value:catalog}=await exec('particle_catalog',{project,file})
  assert.deepEqual(catalog.parts.map(p=>p.id),[5,6])

  // An author uses a camera name the engine doesn't recognise. Correct that
  // one setting on the failed input, before anything is saved.
  group('firstAttempt')
  const args={project,name:'tubo-film',direction:'manual',video:{size:[320,400],duration:3,fps:24},
    shots:[{source:file,camera:'unknown',effect:'still',material:'original',set:{motion:shape.value.motion}}]}
  const turn='16*sin(2*t)'
  if(ai)delete args.shots[0].set.motion
  else args.shots[0].set.motion[1].rotate[2]=turn
  const error=ai?await raw('vision_run',{tool:'particle_video',args,edits:[
    {path:'/shots/0/set/motion',from:shape.ref,at:'/motion'},
    {path:'/shots/0/set/motion/1/rotate/2',value:turn}]}):await raw('particle_video',args)
  assert.equal(error.isError,true)
  const message=error.content[0].text
  assert.match(message,/camera/i)
  assert.ok(!fs.existsSync(path.join(home,project,args.name+'.json')))
  group('correction')
  const base=/base="([^"]+)"/.exec(message)?.[1]
  if(ai)assert.ok(base)
  args.shots[0].camera='locked'
  const fixed=await exec('particle_video',ai?undefined:args,{base,edits:[{path:'/shots/0/camera',value:'locked'}]})
  assert.equal(fixed.value.saved,args.name)
  group('rigid')
  const preview=await exec('particle_catalog',{rigid},{path:'/breaks'})
  const breaks=ai?preview.value:preview.value.breaks
  assert.ok(breaks.length)
  const film=await exec('particle_video',{project,name:'urto',shots:[{count:256}],...(ai?{}:{rigid})},
   {edits:[{path:'/rigid',from:preview.ref,at:'/rigid',input:true}]})
  assert.equal(film.value.saved,'urto')
  group('read')
  const work=await exec('read',{project,name:'urto'},{path:'/acts/0/camera'})
  const camera=ai?work.value:work.value.acts[0].camera
  assert.ok(camera.lens)
  group('design')
  const draft=await exec('design_3d',{design})
  assert.ok(draft.value.pass)
  const part=await exec('particles',{project,name:'base',count:128,...(ai?{}:{source:draft.value.source})},
    {edits:[{path:'/source',from:draft.ref,at:'/source'}]})
  assert.equal(part.value.file,'assets/base.rvp')
  const files=[file,'tubo-film.json','urto.json',part.value.file].map(f=>fs.readFileSync(path.join(home,project,f)))
  return {field,files,breaks,camera,parts:catalog.parts}
 })
}
const original=await scenario(false)
const compact=await scenario(true)
for(const [key,value] of Object.entries(original.result))assert.deepEqual(compact.result[key],value,key)
const sum=rows=>rows.reduce((s,v)=>({calls:s.calls+v.calls,in:s.in+v.in,out:s.out+v.out}),{calls:0,in:0,out:0})
const report={}
for(const label of [...new Set([...Object.keys(compact.costs),...Object.keys(original.costs)]),'warm','total']){
 const entries=costs=>Object.entries(costs).filter(([k])=>label==='total'||(label==='warm'?k!=='start':k===label)).map(([,v])=>v)
 const a=sum(entries(original.costs)),b=sum(entries(compact.costs))
 const saved=a.in+a.out?100*(1-(b.in+b.out)/(a.in+a.out)):null
 report[label]={calls:a.calls,aiCalls:b.calls,in:a.in,aiIn:b.in,out:a.out,aiOut:b.out,savedPercent:saved===null?null:+saved.toFixed(2)}
}
console.log(JSON.stringify({unit:'JSON-RPC bytes including LF',identicalFiles:compact.result.files.map(f=>f.length),report},null,2))
assert.ok(report.start.aiOut<report.start.out/10)
assert.ok(report.correction.aiIn<report.correction.in)
assert.ok(report.read.aiOut<report.read.out)
assert.ok(report.warm.aiIn+report.warm.aiOut<report.warm.in+report.warm.out)
