import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {projection} from '../../engine/prospettiva.js'
import {writeParticleRows,readParticles} from '../../engine/particle-pack.js'
import {draftSettings,reduceCloud} from '../../engine/bozza.js'
const home=fs.mkdtempSync(path.join(os.tmpdir(),'vision-test-'))
const dir=path.join(home,'prova')
const run=(name,args,fail=false)=>{
 const req=JSON.stringify({id:1,jsonrpc:'2.0',method:name?'tools/call':'tools/list',params:{name,arguments:args}})
 const response=JSON.parse(execFileSync(process.execPath,['mcp/server.js'],{input:req+'\n',encoding:'utf8',timeout:30000,maxBuffer:8e6,env:{...process.env,VISIONS_HOME:home}})).result
 assert.equal(!!response.isError,fail,JSON.stringify(response).slice(0,200))
 if(!name)return response.tools.map(t=>t.name)
 if(!fail)return JSON.parse(response.content.at(-1).text)
}
try{
 fs.mkdirSync(path.join(dir,'assets'),{recursive:true})
 const tools=run()
 for(const n of ['prospettiva','pennino_edit','vision_lod','vision_bozza'])assert(tools.includes(n))
 const guide={size:[512,512],points:[[0,0,0],[100,0,100],[0,20,0]],focus:100,edges:[[0,1]],sections:[[0,2,10]]}
 const p=run('prospettiva',guide)
 assert.deepEqual(p.xy[1],[306,256,200])
 assert.deepEqual(p.measurements[0],[141.42,50])
 assert.deepEqual(projection({...guide,angles:[0,0,90]}).xy[1],[256,306,200])
 assert.throws(()=>projection({...guide,points:[[0,0,-200]]}))
 const project='prova',edit=(options,fail)=>run('pennino_edit',{project,...options},fail)
 const points=[[24,80,.2],[86,180,1],[177,128,.1]],layer='tratto'
 edit({page:{size:[512,512],layers:[]},edits:[{layer,paths:[{brush:'china',points},{hatch:{polygon:[[10,10],[80,40],[100,100]]}}]}],saveAs:'prima',guide})
 const original=fs.readFileSync(path.join(dir,'assets/prima.ink.json'))
 const opts={name:'prima',edits:[{layer,at:0,remove:1,paths:[{brush:'sanguigna',points}]}],inspect:{layer},region:[0,0,64,128],mirror:true,side:256,saveAs:'seconda'}
 const r=edit(opts)
 assert.deepEqual(r.size,[128,256]);assert.equal(r.selection[0].stroke,'#963b24')
 assert.equal(JSON.parse(original).layers.length,1)
 assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'assets/seconda.ink.json'))).layers[0].paths.length,2)
 edit(opts,true);edit({name:'prima',edits:[{layer,at:-1}]},true)
 assert(original.equals(fs.readFileSync(path.join(dir,'assets/prima.ink.json'))))
 const src={size:[1600,900],acts:[{}]};assert.deepEqual(draftSettings(src).size,[512,288]);assert.equal(src.size[0],1600)
 const rows=new Float32Array(400*12)
 for(let j=0;j<400;j++)rows.set([j,0,0,1,1,0,0,0,.2,.3,.4,j===173?99:1],j*12)
 writeParticleRows(dir,'assets/m.rvp',rows)
 const args={project,file:'assets/m.rvp',count:100,saveAs:'reduced'}
 run('vision_lod',args);run('vision_lod',args,true)
 const reduced=readParticles(path.join(dir,'assets/reduced.rvp'))
 assert.equal(reduced.length,1200);assert(reduced.includes(99)&&reduced.includes(173))
 const exchange={project,file:args.file,format:'ply'}
 const preview=run('vision_lod',exchange)
 assert.equal(preview.count,400);assert.equal(preview.indices,'preserved')
 const saved=run('vision_lod',{...exchange,saveAs:'linked'})
 const back=run('asset',{project,path:path.join(dir,saved.saved)})
 assert.deepEqual(readParticles(path.join(dir,back.file)),rows)
 assert.equal(run('particle_catalog',{project,file:back.file}).totalParts,2)
 run('vision_lod',{project,file:args.file,saveAs:'missing-count'},true)
 // Coincident screen locations at two depths plus a rare off-camera ID.
 const panels=new Float32Array(801*12)
 for(let j=0;j<800;j++){
   const z=j<400?100:-100,f=(1500-z)/100
   panels.set([f*((j%20)-9.5),f*((Math.floor(j/20)%20)-9.5),z,1,0,0,1,0,.8,.2,.4,j<400?11:12],j*12)
 }
 panels.set([899,0,0,1,0,0,1,0,.8,.2,.4,900],800*12)
 writeParticleRows(dir,'assets/panels.rvp',panels)
 const opt={project,file:'assets/panels.rvp',count:128,storage:'exact',views:[{distance:1500}],size:[512,640]}
 const dry=run('vision_lod',opt)
 const chosen=run('vision_lod',{...opt,saveAs:'chosen'})
 const {projected,ranked,reserved,fallback}=chosen.viewSelection
 assert.equal(dry.bytes,chosen.bytes)
 assert.deepEqual(dry.viewSelection,chosen.viewSelection)
 assert.equal(ranked+reserved+fallback,128)
 assert.equal(reserved,3)
 assert.deepEqual(projected,[800])
 const samples=readParticles(path.join(dir,chosen.saved))
 assert.equal(samples.length,128*12)
 const tally=new Map()
 let k=0
 for(let j=0;j<samples.length;j+=12){
   const id=samples[j+11]
   tally.set(id,(tally.get(id)||0)+1)
   // Each original row can be consumed only once, in source order.
   const row=samples.subarray(j,j+12)
   while(k<panels.length&&!row.every((v,i)=>panels[k+i]===v))k+=12
   assert(k<panels.length);k+=12
 }
 assert.equal(tally.get(900),1)
 assert.equal(tally.get(12),1)
 assert.equal(tally.get(11),126)
 assert.deepEqual(readParticles(path.join(dir,opt.file)),panels)
 const angles={...opt,views:[{turn:-20},{turn:20,roll:12,tilt:9}]}
 const alt=reduceCloud(dir,{...angles,saveAs:'alt'})
 assert.equal(alt.viewSelection.projected.length,2)
 const reverse=reduceCloud(dir,{...angles,views:[...angles.views].reverse(),saveAs:'reverse'})
 assert.deepEqual(readParticles(path.join(dir,alt.saved)),readParticles(path.join(dir,reverse.saved)))
 const invalid=[{views:null},{views:[]},{views:[null]},{views:Array(9).fill({})},{views:[{turn:Infinity}]},
  {views:[{target:[3,2]}]},{views:[{distance:13}]},{views:[{tilt:91}]},{views:[{lens:0}]},{views:[{turn:[1,2]}]},
  {views:[{shake:1}]},{views:[{target:[0,0,-5000]}]},{size:[0,10]},{size:[2160,2160]},{size:null},
  {views:undefined},{count:801}]
 for(const v of invalid)assert.throws(()=>reduceCloud(dir,{...opt,...v,saveAs:'invalid'}),JSON.stringify(v))
 assert(!fs.existsSync(path.join(dir,'assets/invalid.rvp')))
 run('vision_lod',{...opt,views:[{tilt:104}]},true)
 console.log('View LOD · 126 front rows with both rare parts preserved, deterministic order and dry run')
 if(process.env.VISION_TEST_GPU)assert.equal(run('vision_bozza',{project,name:'prima',times:[0],side:256}).pixelRatio,.25)
 console.log('Banco OK · MCP, perspective, depth, guides, editable ink, immutable revisions, small parts, draft')
}finally{fs.rmSync(home,{recursive:true,force:true})}
