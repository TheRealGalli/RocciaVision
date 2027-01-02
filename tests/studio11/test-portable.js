import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import {example as camera} from '../../engine/studio11/cinema.js'
const home=process.env.VISIONS_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'rv11-recipes-'))
try{
 const project='origin',second='target'
 for(const p of [project,second])fs.mkdirSync(path.join(home,p))
 const {registerStudio11}=await import('../../mcp/studio11.js')
 let handle
 registerStudio11((...args)=>handle=args.at(-1),{txt:v=>v})
 const call=async a=>(await handle(a))[0]
 const input={kind:'strands',params:{points:[[0,0,0],[.5,1,0],[1,.5,0]],start:.1,duration:.8,color:'#1155aa',pulse:.15,bundles:1,strands:2,samples:12}}
 const original=structuredClone(input)
 const name='Glow'
 const ref={project,name,revision:1}
 const info=await call({op:'saveRecipe',project,name,input})
 assert.equal(info.revision,1)
 assert.equal(info.file,'Studio11Recipes/Glow/v000001.json')
 assert.deepEqual(await call({op:'list',project}),[])
 assert.equal((await call({op:'recipes',project}))[0].sha256,info.sha256)
 const read=recipe=>call({op:'readRecipe',recipe})
 assert.deepEqual((await read(ref)).params,input.params)
 const variant={...ref,overrides:{pulse:.9}}
 const copied=await call({op:'saveRecipe',project:second,name,recipe:variant})
 assert.notEqual(copied.sha256,info.sha256)
 assert.equal((await read({...ref,project:second})).params.pulse,.9)
 assert.equal((await read(ref)).params.pulse,.15)
 assert.deepEqual(input,original)
 const next=await call({op:'saveRecipe',project,name,recipe:variant})
 assert.equal(next.revision,2)
 assert.equal((await read(ref)).params.pulse,.15)
 const scene={duration:3,camera:{eye:[0,0,3],target:[0,0,0],up:[0,1,0],fov:42},
   meshes:{a:{type:'sphere',radius:.1}},materials:{b:{color:'#cccccc'}},instances:[{id:'p',mesh:'a',material:'b'}]}
 const bindings=[{...ref,project:second}]
 for(const [kind,target,params] of [
   ['geometry','a',{type:'ring',radius:.4,height:.06,innerRadius:.3}],
   ['material','b',{color:'#22bb99',roughness:.5}],
   ['light',null,{position:[1,1,2],color:'#eeeeee',power:4}],
   ['motion','p',{start:.1,end:.6,offset:[0,.1,0],spin:[0,15,0]}],
   ['camera',null,{track:camera.track}],
   ['environment',null,{environment:'fog',ambient:{density:1.6}}]
 ]){
  await call({op:'saveRecipe',project,name:kind,input:{kind,params}})
  const recipe={project,name:kind,revision:1}
  assert.deepEqual((await read(recipe)).params,params)
  if(kind!=='environment')bindings.push({...recipe,...(target?{target}:{})})
  else await assert.rejects(call({op:'describe',scene,bindings:[recipe]}),/particle_video/)
 }
 const before=structuredClone(scene)
 const info2=await call({op:'preflight',scene,bindings,settings:{width:64,height:48}})
 assert.equal(info2.totals.points,24)
 assert.equal(info2.pass,true)
 assert.deepEqual(scene,before)
 const saved=await call({op:'save',project:second,name:'Mix',bindings,scene})
 const snapshot=await call({op:'read',project:second,name:'Mix',revision:saved.revision})
 assert.equal(snapshot.strands[0].pulse,.9)
 assert.equal(snapshot.meshes.a.type,'ring')
 assert.equal(snapshot.materials.b.color,'#22bb99')
 assert.equal(snapshot.instances[0].motion.end,.6)
 assert.equal(snapshot.lights[0].power,4)
 assert.deepEqual(snapshot.cameraTrack,camera.track)
 assert.equal(JSON.stringify(snapshot).includes('origin'),false)
 for(const params of [{file:'secret.png'},{rvp:'private.rvp'},{research:{}},{points:[[0,0,0],['path',1,2]]},{parent:'unknown'},{color:'file://secret'}]){
   await assert.rejects(call({op:'saveRecipe',project,name,input:{...input,params:{...input.params,...params}}}))
 }
 await assert.rejects(call({op:'saveRecipe',project,name,input:{kind:['geometry'],params:{radius:-5}}}))
 await assert.rejects(read({project,name}))
 await assert.rejects(read({...ref,project:'../origin'}))
 await assert.rejects(read({...ref,overrides:{clip:'private'}}))
 await assert.rejects(call({op:'read',...ref}))
 assert.equal((await call({op:'recipes',project})).length,8)
 const file=path.join(home,project,info.file)
 fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('0.15','0.06'))
 await assert.rejects(read(ref),/mismatch/)
 assert.equal((await read({...ref,project:second})).params.pulse,.9)
 console.log('Portable Studio recipes OK · all seven kinds, isolated projects, edits and pinned snapshots')
}finally{fs.rmSync(home,{recursive:true,force:true})}
