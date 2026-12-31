import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {startRegia} from '../../engine/regia.js'
import {visionDir} from '../../engine/shared.js'
const home=process.env.VISIONS_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'regia-http-'))
const P=await import('../../engine/project.js')
const {server,url}=await startRegia(P),origin=new URL(url).origin
const get=route=>fetch(url+route).then(r=>r.json())
const submit=(data,o=origin)=>fetch(url+'jobs',{method:'POST',headers:{origin:o,...(data instanceof FormData?{}:{'content-type':'application/json'})},body:data instanceof FormData?data:JSON.stringify(data)})
async function wait(){
 for(let i=0;i<1400;i++){
  const s=await get('status')
  if(!s.busy){assert.ok(!s.error,s.error);return s}
  await delay(500)
 }
 assert.fail('timeout')
}
try{
 assert.equal((await fetch(origin+'/library')).status,403)
 assert.equal((await submit({},'http://example.org')).status,403)
 assert.equal((await fetch(url+'app.js')).status,200)
 assert.match(await (await fetch(url)).text(),/Regia/)
 assert.equal((await fetch(url+'media/file')).status,404)
 const available=await get('library')
 assert.deepEqual(available.takes,[])
 assert.ok(available.imports.every(s=>!s.folder))
 assert.ok(['asset','scene-set','studio-take','motion-rig'].every(id=>available.templates.some(t=>t.id===id)))
 const args={action:'take',template:'studio-take',mode:'render',size:[256,320],fps:24,duration:1,count:16384,cue:'auto'}
 assert.equal((await submit(args)).status,202)
 assert.equal((await submit(args)).status,409)
 const a=await wait(),t=(await get('library')).takes[0]
 assert.equal(t.name,a.name)
 assert.equal(t.frames,24)
 assert.ok(t.poster&&t.sheet&&t.video)
 const response=await fetch(url+t.video,{headers:{Range:'bytes=0-15'}})
 assert.equal(response.status,206)
 const bytes=Buffer.from(await response.arrayBuffer())
 assert.equal(bytes.length,16)
 assert.equal(bytes.toString('ascii',4,8),'ftyp')
 const form=new FormData()
 form.set('request',JSON.stringify({...args,template:'asset',mode:'proof'}))
 form.set('model',new Blob([fs.readFileSync(path.join(visionDir(),'examples/models/corona.glb'))]),'corona.glb')
 assert.equal((await submit(form)).status,202)
 const b=await wait()
 const items=(await get('library')).takes
 assert.equal(a.project,b.project)
 assert.equal(items[0].kind,'model')
 assert.ok(items[0].source.endsWith('.rvp'))
 assert.equal((await submit({action:'edit',cuts:[a,b].map(({name,project},i)=>({project,work:name,end:6+i*6}))})).status,202)
 const edit=await wait()
 const item=(await get('library')).takes.find(t=>t.name===edit.name)
 assert.equal(item.frames,12)
 assert.equal(item.kind,'edit')
 assert.ok(item.master&&item.review&&item.poster)
 const report=await get(item.review)
 assert.equal(report.delivery.frames,12)
 assert.deepEqual(report.cuts,[6])
 assert.equal((await fetch(url+t.video,{headers:{Range:'bytes=0-15'}})).status,206)
 console.log('Regia HTTP OK · sessione locale, origine, MP4, Range, GLB, riuso, montaggio a 12 frame')
}finally{
 server.closeAllConnections();server.close()
 await P.closeAll()
 fs.rmSync(home,{recursive:true,force:true})
}
