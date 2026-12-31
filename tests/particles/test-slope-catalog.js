import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {slopeCatalog} from '../../engine/slope-catalog.js'
import {posePath} from '../../engine/core/wave-path.js'

const near=(x,y,tol=1e-8)=>assert(Math.abs(x-y)<tol,x+' vs '+y)
const flat={profile:[[2,1],[20,1]],speed:4,duration:2,friction:0}
const pose={metresPerUnit:.05,origin:[3,0,-200],span:.2,count:5,radius:12}
const req={...flat,line:[[0,-1],[20,-1]],times:[0,1,2],posePath:pose}
const original=structuredClone(req),result=slopeCatalog(req)
assert.deepEqual(req,original)
assert.equal(result.clipDuration,2.5)
assert.equal(result.eventCount,0)
near(result.samples[1].velocity[2],4)
assert.equal(result.posePath.radius,12)
assert.equal(result.posePath.points.length,5)
assert.deepEqual(result.extrapolated,[])
for(const [i,p] of result.posePath.points.entries()){
 near(p[0],-17);near(p[1],20);near(p[2],-160+i*40)
 near(result.posePath.at[i],i*.2)
}
posePath(result.posePath)
const short=slopeCatalog({...flat,profile:[[3,5],[5,4]],line:[[2,0],[4,2]],from:1,times:[]})
assert.deepEqual(short.extrapolated.map(r=>r.field+'/'+r.side),['profile/before','profile/after','line/before','line/after'])
assert(short.warnings.length)
assert.deepEqual(short.samples,[])
assert(!('posePath' in short))
assert.equal(slopeCatalog({...flat,fps:1,substeps:1}).substeps,240)

const stopped=slopeCatalog({...flat,stop:{t:.25,forward:5},duration:4,posePath:pose})
assert.equal(stopped.events[0].type,'stop')
near(stopped.events[0].position[2],5)
near(stopped.posePath.at.at(-1),stopped.events[0].t/stopped.clipDuration)
near(stopped.posePath.points.at(-1)[2],-100)
assert.equal(stopped.samples.at(-1).speed,0)
posePath(stopped.posePath)
assert(slopeCatalog({...flat,stop:{t:1,forward:3}}).warnings.some(m=>m.includes('passed')))
assert(slopeCatalog({...flat,stop:{t:0,forward:20}}).warnings.some(m=>m.includes('No stop')))
assert.equal(slopeCatalog({...flat,posePath:{...pose,count:128}}).posePath.at.length,128)

const flight={profile:[[0,0],[5,1],[10,-4],[20,-4]],speed:9,duration:2,jumps:[[0,6]],friction:0}
const jump=slopeCatalog({...flight,posePath:pose})
assert.deepEqual(jump.events.map(e=>e.type),['leave','land'])
for(const e of jump.events){
 const i=jump.posePath.at.findIndex(a=>Math.abs(a*jump.clipDuration-e.t)<1e-8)
 assert(i>=0)
 for(let k=0;k<3;k++)near(jump.posePath.points[i][k],pose.origin[k]+e.position[k]/pose.metresPerUnit)
}
assert(jump.posePath.points[2][1]>jump.posePath.points[1][1])
assert(slopeCatalog({...flight,posePath:{...pose,count:2}}).warnings.length)
for(const bad of [{speed:0,posePath:pose},{project:'x'},{height:'x'},{profile:'x'},
 {stop:{t:0,y:2}},{times:[-1]},{times:[2.1]},{times:Array(33).fill(0)},{times:null},
 ...[{span:1},{span:0},{metresPerUnit:0},{origin:[0,0]},{count:1},{count:129},{radius:-1},{radius:100001},{extra:1}]
   .map(o=>({posePath:{...pose,...o}}))])
 assert.throws(()=>slopeCatalog({...flat,...bad}),/slopeRide/)

// Exercise the actual full and compact stdio tools in an empty workspace.
const home=mkdtempSync(join(tmpdir(),'vision-slope-'))
try{
 function call(mode,requests){
   const input=requests.map((params,id)=>JSON.stringify({jsonrpc:'2.0',id,method:'tools/call',params})).join('\n')+'\n'
   const r=spawnSync(process.execPath,['mcp/server.js'],{input,encoding:'utf8',timeout:15000,
     env:{...process.env,VISIONS_HOME:home,ROCCIA_VISION_TOOLS:mode}})
   assert.equal(r.status,0,r.stderr)
   return r.stdout.trim().split('\n').map(s=>JSON.parse(s)).sort((a,b)=>a.id-b.id).map(r=>r.result)
 }
 const args={slopeRide:req},name='particle_catalog'
 const [ok,mixed]=call('full',[{name,arguments:args},{name,arguments:{...args,project:'unused'}}])
 assert.deepEqual(JSON.parse(ok.content[0].text),JSON.parse(JSON.stringify(result)))
 assert(mixed.isError)
 const [compact]=call('ai',[{name:'vision_run',arguments:{tool:name,args,pick:['/clipDuration','/posePath/at']}}])
 assert.deepEqual(JSON.parse(compact.content[0].text).values,{'/clipDuration':2.5,'/posePath/at':result.posePath.at})
}finally{rmSync(home,{recursive:true,force:true})}
console.log('Slope catalogue OK · SI, stop, events, projection, validation, compact and full MCP')
