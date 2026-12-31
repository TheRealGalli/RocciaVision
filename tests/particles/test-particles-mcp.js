import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {particleCatalog,particles} from '../../engine/particles.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {readParticles} from '../../engine/particle-pack.js'
import {references} from '../../engine/references.js'

const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-particles-')),project='demo',base=path.join(home,project)
const call=(name,args={},fail=false)=>{
 const input=JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})+'\n'
 const {result}=JSON.parse(execFileSync(process.execPath,[fileURLToPath(new URL('../../mcp/server.js',import.meta.url))],{
  env:{...process.env,VISIONS_HOME:home},input,encoding:'utf8',timeout:60000}))
 const raw=result.content[0].text
 assert.equal(result.isError,fail,raw)
 if(fail)return raw
 return JSON.parse(raw)
}
try{
 call('project',{name:project})
 const asset=call('asset',{project,count:4096,path:fileURLToPath(new URL('../../examples/models/corona.glb',import.meta.url))})
 assert.equal(asset.type,'model')
 assert.ok(asset.file.endsWith('.rvp'))
 assert.equal(asset.reused,false)
 const baked=asset
 const direct=call('particles',{...asset.next,tool:undefined})
 assert.deepEqual(direct.act.set.scene,baked.file)
 const parsed=call('particle_catalog',{project,file:baked.file})
 assert.equal(parsed.totalParts,baked.parts)
 assert.equal(parsed.parts.reduce((n,p)=>n+p.count,0),baked.count)
 assert.equal(baked.count,4096)
 assert.equal(baked.act.set.scene,baked.file)
 assert.equal(readParticles(path.join(base,baked.file)).length,4096*12)
 assert.match(call('particles',{project,name:'corona',source:{disc:true}},true),/exists/)
 const found=await references(home,{query:'corona',kind:'model'})
 assert(found.hits.some(h=>h.file===baked.file))
 const preset={set:{scatter:'.45*kick',wave:.8},about:'Prova locale'}
 call('particles',{save:'effect',preset,name:'onda'})
 assert.deepEqual(call('particle_catalog',{kind:'effect',query:'locale'}).effect.onda.set,preset.set)
 assert.match(call('particles',{save:'effect',preset,name:'onda'},true),/exists/)
 assert.match(call('particles',{save:'material',preset:{about:'bad',set:{noiseX:0}},name:'bad'},true),/noiseX/)
 const {act}=call('particles',{project,source:baked.file,target:{text:'ROCCIA'},effect:'onda',environment:'chamber',
   layers:[{environment:'floor',share:.2}],background:'rays',mark:'rings'})
 assert.equal(act.world.length,3)
 assert.equal(act.world[1].set.floor,0)
 assert.equal(act.world[2].set.y,-648)
 assert.equal(act.world[0].set.scatter,preset.set.scatter)
 const data={size:[256,320],duration:6,acts:[act]}
 call('write',{project,name:'shot',data})
 const bad={...data,pictures:{flat:{scene:asset.source}}}
 assert.match(call('write',{project,name:'shot',data:bad},true),/flatten/)
 assert.deepEqual(call('read',{project,name:'shot'}),data)
 assert.match(call('patch',{project,name:'shot',edits:[{path:'pictures',value:bad.pictures}]},true),/flatten/)
 assert(call('write',{project,name:'flat',data:bad,allowFlat3D:true}).shotWarnings.length)
 const disc=await particles(home,base,{name:'disc',source:{disc:true,tracks:13},count:4096,effect:'grooves'})
 assert.equal(disc.act.set.lastPart,13)
 assert.equal(disc.act.marks.shape,'letters')
 const created=call('particles',{project,name:'surface',count:1024,source:{parametric:[{position:['u','v','0'],part:5}]}})
 assert.equal(created.parts,1)
 const input={project,name:'clip',video:{size:[256,256],duration:6,music:{timing:{hits:{kick:[1,3]}}}},
  shots:[{source:created.file,environment:'floor',bindings:[{target:'set.spin',signal:'kick',mode:'speed',amp:15}],
    curves:[{target:'set.scatter',keys:[[0,0],[.5,1],[1,0]]}],set:{motion:[{firstPart:5,rotate:[0,'10*kick',0]}]}},
    {from:3,source:baked.file,layers:[{source:disc.file,share:.3,set:{x:200}}]}]}
 const compiled=call('particle_video',input)
 assert.equal(compiled.frames,180)
 assert.equal(compiled.timeline.length,2)
 assert.deepEqual(compiled.timeline.map(a=>a.kickHits),[1,1])
 assert.ok(!compiled.warnings.some(w=>w.includes('motion range')))
 const silent=call('particle_video',{...input,name:'offset',video:{...input.video,music:{...input.video.music,start:5}},
  shots:[{source:created.file,set:{motion:[{firstPart:100}]}}]})
 assert.equal(silent.timeline[0].kickHits,0)
 assert.ok(silent.warnings.some(w=>w.includes('music interval')))
 assert.ok(silent.warnings.some(w=>w.includes('motion range')))
 assert.equal(compiled.packs[created.file],1024)
 assert.deepEqual(compiled.timeline[1].worlds,['model','model'])
 assert.match(call('particle_video',{...input,shots:[{environment:'net',bogus:true}]},true),/bogus/)
 const cli=(...args)=>JSON.parse(execFileSync(process.execPath,[fileURLToPath(new URL('../../visions.js',import.meta.url)),...args],{env:{...process.env,VISIONS_HOME:home},encoding:'utf8',timeout:60000}))
 const recipe=path.join(home,'recipe.json')
 fs.writeFileSync(recipe,JSON.stringify(input))
 assert.equal(cli('direct',project,'clipcli',recipe).frames,180)
 assert.equal(cli('inspect',project,created.file).parts[0].id,5)
 fs.writeFileSync(recipe,JSON.stringify({source:baked.file}))
 assert.equal(cli('particles',project,'--recipe',recipe).act.set.scene,baked.file)
 fs.writeFileSync(path.join(base,'native.json'),JSON.stringify({objects:[{shape:'sphere',r:1}]}))
 assert.equal(cli('render',project,'native','--as','model','--count','1024').files[0],'assets/native.rvp')
 await assert.rejects(particles(home,base,{source:{parametric:[{position:['u','v','bad_symbol']}]}}))
 // Verify the real asynchronous stdio path and H.264 output across a shot boundary.
 const job=call('render',{project,name:'clip',as:'film',from:2.9,to:3.1})
 const result=call('job',{id:job.job,wait:38})
 assert.equal(result.state,'done',JSON.stringify(result))
 const mp4=fs.readFileSync(path.join(base,result.result.files[0]))
 assert.equal(mp4.toString('ascii',4,8),'ftyp')
 assert.ok(mp4.includes(Buffer.from('avc1')))
 assert.ok(mp4.includes(Buffer.from('mdat')))
 console.log('MCP render OK · 6 frames across shot boundary, H.264 MP4')
 const book=particleCatalog(home)
 for(const environment of Object.keys(book.environment))await particles(home,base,{environment})
 for(const mark of Object.keys(book.mark))await particles(home,base,{mark,source:baked.file})
 const hot={effect:'surfaceSteam',source:baked.file}
 for(const effect of Object.keys(book.effect))await particles(home,base,{effect,source:baked.file,
   ...(effect==='surfaceSteam'?{}:{target:{text:'A'}})})
 await assert.rejects(particles(home,base,{...hot,target:{text:'A'}}),/static model with morph:0/)
 const auto=shot=>compileParticleVideo(home,base,{direction:'cinema',video:{duration:4,size:[320,400]},
   shots:[{source:baked.file,...shot}]})
 const {vapor,snowSettle,wetFlow}=particleCatalog(home,{controls:'model'}).examples
 for(const shot of [hot,{set:vapor},{set:snowSettle},{set:wetFlow}]){
   const {data:{acts:[act]}}=await auto(shot)
   assert.match(act.camera.turn,/smooth/)
   const body=Array.isArray(act.world)?act.world[0].set:act.set
   for(const axis of ['turn','tilt','roll','x','y','z'])assert.ok(Number.isFinite(body[axis]??0),axis)
 }
 await assert.rejects(auto({...hot,curves:[{target:'set.y',keys:[[0,0],[1,30]]}]}),/fixed model transform/)
 for(const material of Object.keys(book.material))await particles(home,base,{material,source:baked.file})
 await assert.rejects(particles(home,base,{source:'../other.rvp'}),/outside/)
 await assert.rejects(particles(home,base,{source:baked.file,effect:'morph'}),/target/)
 await assert.rejects(particles(home,base,{source:baked.file,environment:'fog',layers:[{environment:'wires',share:.95}]}),/share/)
 console.log('Particles MCP OK · conversion, references, local catalogue, layered shots, rollback, legacy opt-in and '+Object.keys(book.environment).length+' environments')
}finally{fs.rmSync(home,{recursive:true,force:true})}
