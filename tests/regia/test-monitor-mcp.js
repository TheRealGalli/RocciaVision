// Exercise both MCP profiles in a disposable project. No frame or audio rendering.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs'
import {sampleCloud} from '../../engine/monitor/points.js'
import {session} from '../bench/bench-ai-client.js'
import {writeParticleRows} from '../../engine/particle-pack.js'

const project='studio',name='first-cut'
const draft={schema:'roccia.monitor/1',fps:24,size:[256,256],fixed:false,
 shots:[{id:'s1',work:'base',first:0,frames:24,off:false}]}
const save={do:'save',project,name,revision:0,draft}
const read={do:'read',project,name}
const model='assets/point.rvp'
for(const mode of ['full','ai']){
 await session(mode,async({home,call,raw,rpc})=>{
  const ai=mode==='ai'
  const tool=ai?'vision_run':'monitor'
  const payload=args=>ai?{tool:'monitor',args}:args
  async function run(args){
   const value=await call(tool,payload(args))
   if(!ai)return value
   if(value.page)return (await call('vision_get',{ref:value.ref,full:true})).value
   return value.value
  }
  async function invalid(args){
   const r=await raw(tool,payload(args))
   assert.equal(r.isError,true,'expected rejection for '+JSON.stringify(args))
   return r.content[0].text
  }
  const tools=(await rpc('tools/list')).tools
  if(ai){
   assert.ok(tools.some(t=>t.name==='vision_run'))
   assert.ok(!tools.some(t=>t.name==='monitor'))
   for(const args of [save,{do:'open',project,edit:'cut'},{do:'open',project,model},{do:'open',project,draft:name}]){
    const preflight=await call('vision_run',{tool:'monitor',args,validateOnly:true})
    assert.equal(preflight.valid,true)
    assert.equal(preflight.executed,false)
   }
  }else{
   const definition=tools.find(t=>t.name==='monitor')
   assert.equal(definition.annotations.readOnlyHint,false)
   const {model,frame}=definition.inputSchema.properties
   assert.equal(frame.minimum,0)
   assert.ok(new RegExp(model.pattern,'u').test('assets/point.rvp'))
  }
  const root=join(home,project)
  for(const dir of ['assets','out','versions'])mkdirSync(join(root,dir),{recursive:true})
  const base=join(root,'base.json')
  const work=JSON.stringify({duration:2,size:[256,256],fps:24,acts:[{world:'galaxy'}]})
  writeFileSync(base,work)
  const rows=new Float32Array(100*12)
  for(let i=0;i<100;i++)rows.set([i,i%3,0,1,0,0,1,0,.8,.6,.4,1],i*12)
  writeParticleRows(root,model,rows)
  assert.equal((await run({do:'check'})).active,false)
  for(const args of [{do:'open',model},{do:'open',edit:'cut'},{do:'open',project,edit:'cut',draft:name},{do:'open',project,work:'base',model},
    {do:'open',project,frame:-1},{do:'open',project,frame:1.5},
    {do:'open',project,draft},{do:'open',project,model:'assets/../point.rvp'},
    {do:'list'},{do:'read',project},{...read,revision:0},{...read,work:'base'},
    {do:'close',project},{do:'save',project,name,draft},{...save,revision:-1},
    {...save,draft:name},{...save,name:'../draft'},{do:'plan',project,draft:name}]){
   await invalid(args)
  }
  assert.equal((await run({do:'check'})).active,false)
  const {plan,recipe}=await run({do:'plan',project,draft})
  assert.equal(recipe.mode,'plan')
  assert.equal(plan.totalFrames,24)
  assert.deepEqual(await run({do:'list',project}),{project,drafts:[]})
  const first=await run(save)
  assert.deepEqual(first,{project,name,revision:1,draft})
  assert.deepEqual(await run(read),first)
  const updated=structuredClone(draft)
  updated.shots[0].frames=12
  const next=await run({...save,revision:1,draft:updated})
  assert.equal(next.revision,2)
  assert.match(await invalid({...save,revision:1}),/conflict|revision/i)
  assert.deepEqual(await run(read),next)
  assert.deepEqual(await run({...read,revision:1}),first)
  const list=await run({do:'list',project})
  assert.deepEqual(list,{project,drafts:[{name,revision:2}]})
  for(const selection of [{},{project,work:'base',frame:0},{project,edit:'cut',frame:8},{project,model},{project,draft:name}]){
   try{
    const room=await run({do:'open',...selection})
    assert.equal(room.active,true)
    assert.equal(new URL(room.url).hostname,'127.0.0.1')
    const init=await (await fetch(new URL('init',room.url))).json()
    assert.deepEqual(init.focus,selection)
    assert.equal((await run({do:'check'})).active,true)
   }finally{
    await run({do:'close'})
   }
   assert.equal((await run({do:'check'})).active,false)
  }
  const {identity}=sampleCloud(root,model)
  assert.ok(identity)
  const transform={model,part:1,identity,dy:2}
  await invalid({do:'retouch',project,transform:{...transform,identity:'stale'}})
  const copy=await run({do:'retouch',project,transform})
  assert.notEqual(copy.model,model)
  assert.equal(sampleCloud(root,copy.model).points[0].position[1],2)
  assert.equal(sampleCloud(root,model).identity,identity)
  assert.equal(readFileSync(base,'utf8'),work)
  assert.deepEqual(readdirSync(join(root,'out')),[])
 })
}
console.log('Monitor MCP OK · full and compact profiles, planning, revisions, open and close')
