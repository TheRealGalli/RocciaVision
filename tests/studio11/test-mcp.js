import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {example as study} from '../../engine/studio11/study.js'
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'rv-11-rpc-'))
const env={...process.env,VISIONS_HOME:path.join(tmp,'projects'),ROCCIA_VISION_TOOLS:'',ROCCIA_MUSIC_LOCK:path.join(tmp,'heavy.lock')}
async function session(entry,fn){
 const child=spawn(process.execPath,[entry],{env,stdio:['pipe','pipe','inherit']})
 const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]()
 let n=0
 async function rpc(method,params={}){
   const id=++n
   child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')
   const response=JSON.parse((await lines.next()).value)
   assert.equal(response.id,id)
   if(response.error)throw Error(response.error.message)
   return response.result
 }
 const ended=once(child,'exit')
 try{
   const info=await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'studio-check',version:'1'}})
   assert.match(info.instructions,/vision_studio/)
   await fn(rpc)
 }finally{child.stdin.end();await ended}
}
try{
 await session('mcp/server.js',async rpc=>{
   const invoke=(name,args)=>rpc('tools/call',{name,arguments:args})
   async function call(args,fail=false){
     const result=await invoke('vision_studio',args)
     const text=result.content[0].text
     assert.equal(result.isError,fail,text.slice(0,250))
     if(fail)return text
     if(args.op==='preview')assert.equal(result.content[1].data.slice(0,8),'iVBORw0K')
     return JSON.parse(text)
   }
   assert((await rpc('tools/list')).tools.some(t=>t.name==='vision_studio'))
   const plan=await call({op:'plan',brief:'Film di un reattore con bobine in rame e filamenti luminosi',observations:study.observations})
   assert.equal(plan.route.tool,'vision_studio')
   assert.equal(plan.decision.mode,'hybrid')
   assert(plan.study.evidence.length)
   assert.equal((await call({op:'plan',brief:'Foto di vetro'})).route.tool,'solid_studio')
   assert.equal((await call({op:'plan',brief:'Solo particelle'})).route.tool,'particle_video')
   const project='studio',name='Rig',pin={project,name,revision:1}
   assert.equal((await invoke('project',{name:project})).isError,false)
   const cat=await call({op:'catalog'})
   for(const area of cat.areas){
     const {input}=await call({op:'module',area})
     assert(input,area)
     await call({op:'module',area,input})
   }
   const snap=await call({op:'preview',example:'arc',settings:{width:120,height:90,time:3.88}})
   assert(snap.sample.particles.visible>0&&snap.sample.raster.covered>0)
   assert(snap.totals.meshes*20<snap.totals.instances)
   const scene={duration:.25,fps:12,camera:{eye:[0,0,4],target:[0,0,0],up:[0,1,0],fov:48},
     meshes:{bar:{type:'box',size:[1,1,1]}},materials:{iron:{color:'#bb8844',roughness:.4,metalness:.6,emission:0}},
     instances:[{id:'one',mesh:'bar',material:'iron'}]}
   const receipt=await call({op:'save',project,name,scene})
   assert.equal(receipt.revision,1)
   const settings={width:64,height:48}
   const duplicate=await call({op:'save',...pin,imports:[{name,revision:1,prefix:'copy-',ids:['one']}],
     changes:[{id:'copy-one',set:{position:[1.2,0,0]}}]})
   assert.equal(duplicate.totals.instances,2)
   const motion=await call({op:'audit',...pin,revision:2,input:{radii:{one:.3,'copy-one':.3},steps:8,pairs:[['one','copy-one']]}})
   assert.equal(motion.penetrations.count,0)
   assert.equal((await call({op:'list',project})).length,2)
   assert.deepEqual(await call({op:'read',...pin}),scene)
   for(const film of [true,false]){
     const preflight=await call({...receipt.next,settings:{...settings,film}})
     assert(preflight.pass)
     const exported=await call(preflight.next)
     const file=path.join(env.VISIONS_HOME,project,exported.path)
     assert.equal(fs.statSync(file).size,exported.bytes)
     assert.equal(exported.frames,film?3:1)
   }
   await call({op:'film',project,name},true)
   await call({op:'photo',...pin,changes:[]},true)
   await call({op:'save',project,name,scene,example:'arc'},true)
   await call({op:'read',...pin,name:'../Rig'},true)
   assert.equal((await call({...receipt.next,settings:{width:4096,height:4096}})).pass,false)
 })
 await session('mcp/ai.js',async rpc=>{
   const r=await rpc('tools/call',{name:'vision_run',arguments:{tool:'vision_studio',args:{op:'catalog'}}})
   assert.equal(r.isError,false,r.content[0].text.slice(0,200))
   assert.match(r.content[0].text,/studio11/)
 })
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
