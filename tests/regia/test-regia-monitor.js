// Regia to Monitor, using metadata only. Never invoke a job or a renderer.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {once} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'

const home=process.env.VISIONS_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'regia-monitor-'))
const project='regia-123456abcdef',work='arc',edit='cut'
const root=path.join(home,project),size=[576,720],fps=24,frames=48
const snapshot=()=>fs.readdirSync(home,{recursive:true}).sort().map(f=>{
 const stat=fs.statSync(path.join(home,f))
 return [f,stat.size,stat.mtimeMs]
})
const write=(name,data)=>{
 const file=path.join(root,name)
 fs.mkdirSync(path.dirname(file),{recursive:true})
 fs.writeFileSync(file,JSON.stringify(data))
}
let server
try{
 write('arc.json',{fps,size,duration:2,acts:[{from:0,world:'photo'}]})
 write('out/arc-studio/ricetta.json',{name:work,kind:'vault',mode:'render',fps,size,duration:2})
 write('out/arc-studio/risultato.json',{name:work,kind:'vault',clock:{frame:24},video:'out/arc.mp4',
  fps,size,duration:2,frames,delivery:{status:'pass'}})
 write('out/old-studio/ricetta.json',{name:'old',kind:'vault'})
 write('out/gone-studio/ricetta.json',{name:'gone',kind:'vault'})
 write('out/gone-studio/archiviata',true)
 write('out/av-edit/cut/timeline.json',{name:edit,schema:'roccia.av-edit/1',mode:'render',size,fps,frames,totalFrames:frames,
  seconds:2,recipe:{name:edit,mode:'render',size,fps,shots:[{work,frames}]},timeline:[{work,start:0,from:0,to:48,frames}]})
 const before=snapshot()
 const {startRegia}=await import('../../engine/regia.js')
 const P=await import('../../engine/project.js')
 const regia=await startRegia({...P,songs:()=>[]})
 server=regia.server
 const {url}=regia,origin=new URL(url).origin
 const post=(body,from=origin)=>fetch(url+'monitor',{method:'POST',
  headers:{origin:from,'content-type':'application/json'},body:JSON.stringify(body)})
 assert.match(await (await fetch(url)).text(),/Apri Monitor/)
 assert.equal((await fetch(url+'monitor')).status,404)
 assert.equal((await post({},'https://example.org')).status,403)
 for(const bad of [{path:'../'},null,[],{project},{project,work,edit},{project,work:'gone'},
  {project,work:'../arc'},{project,work:edit},{project:'other',work}]){
  assert.equal((await post(bad)).status,400)
 }
 const {takes}=await (await fetch(url+'library')).json()
 assert.equal(takes.length,3)
 const arc=takes.find(t=>t.name===work)
 assert.ok(arc.recipe&&arc.report&&!arc.video&&!arc.sheet)
 assert.match(arc.missing,/provino.*video/)
 assert.match(takes.find(t=>t.name===edit).missing,/master/)
 assert.equal(takes.find(t=>t.name==='old').kind,'recipe')
 assert.equal((await (await fetch(url+arc.recipe)).json()).name,work)

 const links=[]
 for(const target of [{},{project,work},{project,edit}]){
  const res=await post(target)
  const reply=await res.json()
  assert.equal(res.status,200,reply.error)
  assert.equal(new URL(reply.url).hostname,'127.0.0.1')
  const init=await (await fetch(reply.url+'init')).json()
  assert.deepEqual(init.focus,target)
  assert.deepEqual(init.projects,[project])
  links.push(reply.url)
 }
 assert.equal(new Set(links).size,3)
 assert.equal((await (await fetch(url+'status')).json()).busy,false)
 const closed=once(server,'close')
 server.close();server.closeAllConnections()
 await closed
 const {checkMonitor}=await import('../../engine/monitor/server.js')
 for(let i=0;i<50&&(await checkMonitor()).active;i++)await wait(10)
 assert.equal((await checkMonitor()).active,false)
 assert.deepEqual(snapshot(),before)
 console.log('Regia and Monitor OK · missing media, local links, no jobs, shutdown')
}finally{
 if(server?.listening){server.close();server.closeAllConnections()}
 fs.rmSync(home,{recursive:true,force:true})
}
