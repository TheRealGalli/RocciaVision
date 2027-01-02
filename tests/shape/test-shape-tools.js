import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
const cwd=fileURLToPath(new URL('../../',import.meta.url))
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'rv-tools-'))
const names=['seat_check','site_section','profile_path','motion_phrase','sweep_check','design_3d','machine_sim']
const seat={unit:'mm',stone:[[0,2],[.2,2],[1.2,0]],seat:{z:0,inner:1.5,outer:2.5},prongs:{count:3,open:[[0,2.4],[.5,2.4]],closed:[[0,2.1],[.2,2],[.5,1.4]]},tolerance:.001}
const cases=[seat,{pool:[7,7,5,3]},{points:[[0,0,0],[0,30,0],[22,52,8]],radii:[4,3,1]}, {duration:6,first:2,second:3,fps:30,axes:{'camera.turn':[-24,32,-8]}}]
cases.push({unit:'mm',probe:{center:[0,0,0],radius:.01},motion:{shift:[10,0,0]},stops:[{center:[5.2,0,0],radius:.01}]})
const invalid=[{...seat,unit:'px'},{steps:2.5},{points:[[1,2,3]]},{...cases[3],second:2},{...cases[4],motion:{shift:[0,0,0]}}]
cases.push({design:{unit:'mm',parts:[{name:'base',size:[40,5,20],at:[0,0,0]}]}})
invalid.push({design:{unit:'mm',parts:[{name:'base',size:[1,0,1]}]}})
cases.push({machine:{probes:[[0,0,0]],field:{magnetic:[0,1,0]}}})
invalid.push({machine:{hz:0,probes:[[0,0,0]]}})
const example=id=>JSON.parse(fs.readFileSync(path.join(cwd,'examples','machine-'+id+'.json')))
const {design,study:{stages}}=example('build')
const call=(name,args)=>['tools/call',{name,arguments:args}]
try{
 for(const file of process.argv.includes('--shapes-only')?['mcp/shapes.js']:['mcp/server.js','mcp/director.js','mcp/shapes.js']){
   const list=[['tools/list',{}],...names.map(n=>call('guide',{topic:n.replace('_','-')})),
    ...names.map((n,i)=>call(n,cases[i])),...names.map((n,i)=>call(n,invalid[i])),
    ...['pair','rupture','coupledField'].map(id=>call('machine_sim',example(id))),
    call('machine_sim',example('circuit')),call('machine_sim',{build:{design,stages,count:1024}})]
   const input=list.map(([method,params],id)=>JSON.stringify({jsonrpc:'2.0',id,method,params})).join('\n')+'\n'
   const r=execFileSync(process.execPath,[file],{cwd,input,encoding:'utf8',timeout:20000,maxBuffer:4e6,
     env:{...process.env,VISIONS_HOME:tmp,ROCCIA_VISION_TOOLS:'',ROCCIA_MUSIC_DIR:''}})
   const result=r.trim().split('\n').map(l=>JSON.parse(l)).sort((a,b)=>a.id-b.id)
   assert.equal(result.length,list.length)
   if(file==='mcp/shapes.js')assert.deepEqual(result[0].result.tools.map(t=>t.name).sort(),[...names,'guide'].sort())
   const data=i=>JSON.parse(result[i].result.content[0].text)
   for(const [i,n] of names.entries()){
     const t=result[0].result.tools.find(q=>q.name===n)
     assert.equal(t?.annotations.readOnlyHint,true,n)
     assert.match(result[i+1].result.content[0].text,new RegExp(n))
     assert.ok(result[i+1+2*names.length].result?.isError||result[i+1+2*names.length].error,n)
   }
   assert.equal(data(names.length+1).pass,true)
   assert.ok(data(names.length+2).warnings.some(w=>w.code==='volume-overlap'&&w.volume===22.5))
   assert.equal(data(names.length+3).motion.length,2)
   assert.equal(data(names.length+4).clock.secondFrame,90)
   const sweep=data(names.length+5)
   assert.equal(sweep.clear,false)
   assert.equal(sweep.first.firstSample,null)
   assert.ok(Math.abs(sweep.first.enter-.518)<1e-10)
   assert.deepEqual(data(names.length+7).final.probes[0].B,[0,1,0])
   assert.ok(data(result.length-5).result.geometry.contactRatio>1.6)
   assert.equal(data(result.length-4).result.flight.bodyCount,2)
   assert.ok(data(result.length-3).result.field.magneticResidual<1e-8)
   assert.ok(Math.abs(data(result.length-2).final.actuator.position-.01)<1e-10)
   assert.equal(data(result.length-1).video.set.motion.length,2)
   const model=data(names.length+6)
   assert.equal(model.pass,true)
   assert.deepEqual(model.source,cases[5])
   assert.equal(model.frame.scale,22.5)
   console.log(file, names.length, 'guides and valid/invalid call pairs')
 }
} finally {fs.rmSync(tmp,{recursive:true,force:true})}
