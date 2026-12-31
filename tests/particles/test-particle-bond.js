import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {readParticles,writeParticleRows} from '../../engine/particle-pack.js'
import {particleBond} from '../../engine/particle-bond.js'
const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-bond-')),project='demo',base=path.join(home,project)
const name='arco',source='assets/raw.rvp',file='assets/arco.rvp'
const input={project,name,a:{file:source,part:7,anchor:[100,0,0],translate:[-300,0,0]},
 b:{file:source,part:7,anchor:[100,0,0],scale:.5,rotate:[0,0,90],translate:[300,0,0]},
 bridge:{fibers:8,samples:129,radius:14,bend:[0,80,40],twist:.75,color:[.1,.7,1]}}
function rpc(entry,requests){
 const env={...process.env,VISIONS_HOME:home,ROCCIA_VISION_TOOLS:''}
 const input=requests.map(([name,args],id)=>JSON.stringify({jsonrpc:'2.0',id,method:name?'tools/call':'tools/list',params:name?{name,arguments:args}:{}})).join('\n')+'\n'
 return execFileSync(process.execPath,[fileURLToPath(new URL('../../mcp/'+entry+'.js',import.meta.url))],{env,input,encoding:'utf8',maxBuffer:8e6,timeout:60000}).trim().split('\n').map(l=>JSON.parse(l)).sort((a,b)=>a.id-b.id).map(({result,error})=>{
   assert(!error,JSON.stringify(error))
   if(result.tools)return result.tools.map(t=>t.name)
   assert(!result.isError,result.content[0].text)
   return JSON.parse(result.content[0].text)
 })
}
try{
 fs.mkdirSync(path.join(base,'assets'),{recursive:true})
 const points=new Float32Array(4096*12)
 for(let i=0;i<4096;i++){
   const a=i/4096*2*Math.PI
   points.set([100*Math.cos(a),100*Math.sin(a),0,.8,Math.cos(a),Math.sin(a),0,.5,1,.6,.4,i%2?804:7],i*12)
 }
 writeParticleRows(base,source,points)
 const before=fs.readFileSync(path.join(base,source))
 const [names,result,catalog]=rpc('server',[[null],['particle_bond',input],['particle_catalog',{project,file}]])
 for(const name of ['particle_bond','particle_fields'])assert(names.includes(name))
 assert.equal(result.file,file)
 assert.deepEqual(result.a.mapping,{7:0,804:1});assert.deepEqual(result.b.mapping,{7:2,804:3})
 assert.equal(catalog.totalParts,12);assert.equal(catalog.count,2*4096+8*129)
 assert.deepEqual(result.a.anchor,[-200,0,0]);assert.deepEqual(result.b.anchor,[300,50,0])
 const rows=readParticles(path.join(base,file))
 const records=Array.from({length:12},()=>new Set())
 for(let i=0;i<rows.length;i+=12)records[rows[i+11]].add(rows.slice(i,i+11).join(','))
 for(let i=4;i<12;i++){
   assert([...records[i]].some(p=>records[0].has(p)))
   assert([...records[i]].some(p=>records[2].has(p)))
 }
 const [other,clip]=rpc('visual',[[null],['particle_video',{project,name:'clip',direction:'manual',video:{size:[256,320],duration:6},shots:[result.shot]}]])
 assert(other.includes('particle_bond')&&other.includes('particle_fields'))
 assert.equal(clip.packs[file],catalog.count)
 const copy=particleBond(base,{...input,name:'repeat'})
 assert(fs.readFileSync(path.join(base,copy.file)).equals(fs.readFileSync(path.join(base,file))))
 assert.throws(()=>particleBond(base,input),/already exists/)
 for(const patch of [{a:{file:'../outside.rvp'}},{a:{file:source,part:90}},{b:{file:source,translate:[1001,0,0]}},{bridge:{fibers:1.5}},{bridge:{samples:2}},{bridge:{bend:[4]}},{bridge:{color:[1,2,3]}},{bridge:{fibers:256,samples:8192}},{a:input.b}]){
   assert.throws(()=>particleBond(base,{...input,name:'bad',...patch}))
   assert(!fs.existsSync(path.join(base,'assets/bad.rvp')))
 }
 assert(fs.readFileSync(path.join(base,source)).equals(before))
 console.log('particle_bond OK · two MCP profiles, exact surface contacts, part IDs, particle_video, deterministic output, invalid inputs, originals intact')
}finally{fs.rmSync(home,{recursive:true,force:true})}
