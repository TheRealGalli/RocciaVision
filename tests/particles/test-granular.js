import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {execFileSync} from 'node:child_process'
import {createGranular,granularRecipe} from '../../engine/core/granular.js'

const empty={floor:null,gravity:[0,0,0]},near=(a,b,e=1e-10)=>assert(Math.abs(a-b)<=e,a+' != '+b)
const energy=w=>w.bodies.reduce((sum,b)=>sum+.5*(b.mass*Math.hypot(...b.velocity)**2+b.inertia*Math.hypot(...b.angularVelocity)**2),0)
const left={id:1,position:[-.5,0,0],radius:.5,velocity:[1,1,0],restitution:.5,friction:.05}
const right={id:2,position:[.5,0,0],radius:.5,velocity:[-1,0,0],restitution:.5,friction:.05}
const pair={...empty,bodies:[left,right]}
const w=createGranular(pair),before=energy(w)
w.step()
assert.equal(w.events.length,1)
near(w.events[0].time,0);near(w.events[0].impulse,1.5)
assert.deepEqual(w.events[0].normal,[-1,0,0])
near(w.bodies[0].velocity[1],.925)
near(w.bodies[1].velocity[1],.075)
for(const b of w.bodies)near(b.angularVelocity[2],-.375)
assert(energy(w)<before)
assert.deepEqual(left.position,[-.5,0,0])
w.step()
assert.equal(w.events.length,0)
const elastic=createGranular({...empty,bodies:pair.bodies.map((b,i)=>({...b,mass:i+1,friction:0,restitution:1}))})
const start=energy(elastic)
elastic.step();near(energy(elastic),start)
near(elastic.bodies[0].velocity[0]+2*elastic.bodies[1].velocity[0],-1)
const falling=createGranular({floor:null,bodies:[{...left,release:.202,velocity:[0,0,0]}]})
for(let i=0;i<240;i++)falling.step()
near(falling.bodies[0].position[1],-9.81*.798**2/2)
const hold=createGranular({...empty,bodies:[{...left,velocity:[0,0,0]},
 {...right,velocity:[-5,0,0],angularVelocity:[0,0,5],release:.25}]})
for(let i=0;i<59;i++){
 hold.step();assert.equal(hold.events.length,0)
 assert.deepEqual(hold.bodies[0].velocity,[0,0,0])
}
hold.step()
assert.equal(hold.events.length,1);near(hold.events[0].time,.25)
const support=createGranular({...empty,bodies:[{...left,velocity:[0,0,0]},
 {...right,release:1,heldVelocity:[-2,0,0]}]})
support.step()
near(support.bodies[0].velocity[0],-3)
assert.deepEqual(support.bodies[1].position,right.position)
const flat=createGranular({bodies:[{...left,axis:[1,0,0],length:3,velocity:[0,-1,0],position:[0,1,0]}]})
let floorEvents=0
for(let i=0;i<720;i++){
 flat.step()
 for(const e of flat.events){assert.equal(e.b,null);floorEvents++}
 near(flat.bodies[0].angularVelocity[2],0)
}
assert(floorEvents>0);near(flat.bodies[0].position[1],.5);near(flat.bodies[0].velocity[1],0)
const rod=createGranular({...empty,bodies:[
 {...left,radius:.2,length:1.6,position:[-.2,.4,0],velocity:[1,0,0]},
 {...right,radius:.2,position:[.2,0,0]}]})
rod.step()
assert(Math.abs(rod.bodies[0].angularVelocity[2])>.25)
for(let i=0;i<80;i++)rod.step()
near(Math.hypot(...rod.bodies[0].rotation),1)
const fast={...empty,hz:60,bodies:[-1,1].map(x=>({position:[x,0,0],radius:.1,velocity:[-110*x,0,0],restitution:1}))}
const split=createGranular(fast)
split.step()
assert.equal(split.events.length,1);assert(!split.stats.limited)
assert(split.stats.substeps>1&&split.bodies[0].velocity[0]<0)
const noContact=createGranular({...fast,contacts:false})
noContact.step()
assert.equal(noContact.events.length,0);assert(noContact.bodies[0].velocity[0]>0)
const clipped=granularRecipe({...fast,maxSubsteps:1,steps:1})
assert.equal(clipped.diagnostics.limitedTicks,1);assert(clipped.warnings.length)
const parallel=createGranular({...empty,bodies:[0,.2].map(y=>({position:[0,y,0],radius:.1,length:3}))})
parallel.step()
near(Math.abs(parallel.bodies[0].position[2]-parallel.bodies[1].position[2]),.2)
near(energy(parallel),0)
const separated=createGranular({...empty,bodies:Array.from({length:700},(_,i)=>({position:[i*2,0,0],radius:.25}))})
separated.step();assert.equal(separated.stats.candidates,0)
for(const bad of [{hz:0},{floor:'no'},{contacts:0},{bodies:[left,left]},{bodies:[{...left,radius:0}]},
 {bodies:[{...left,axis:[0,0,0]}]},{bodies:[{...left,rotation:[0,0,0,0]}]},{bodies:[{...left,restitution:2}]}])
 assert.throws(()=>createGranular({...pair,...bad}),/granular:/)
// Deterministic stress check on free capsules, with no external work.
let seed=352183,count=0,energyGain=0,momentumDrift=0
const uniform=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
const v=s=>Array.from({length:3},()=>s*(uniform()-.5))
const sum=(w,k)=>w.bodies.reduce((s,b)=>s+b.velocity[k]*b.mass,0)
for(let n=0;n<200;n++){
 const bodies=Array.from({length:10},(_,i)=>({id:i,position:v(1),axis:v(1),length:.3,velocity:v(10),
   angularVelocity:v(12),radius:.1,mass:.3+uniform(),restitution:uniform(),friction:uniform()}))
 const sim=createGranular({...empty,bodies})
 const p=[0,1,2].map(k=>sum(sim,k))
 let e=energy(sim)
 for(let tick=0;tick<80;tick++){
   sim.step()
   count+=sim.events.length
   assert(!sim.stats.limited)
   const next=energy(sim)
   energyGain=Math.max(energyGain,next-e);e=next
   for(let k=0;k<3;k++)momentumDrift=Math.max(momentumDrift,Math.abs(sum(sim,k)-p[k]))
 }
}
assert(count>500&&energyGain<1e-10&&momentumDrift<1e-10)
console.log({count,energyGain,momentumDrift})
const source=fs.readFileSync(new URL('../../guides/granular.md',import.meta.url),'utf8')
const {granular}=JSON.parse(source.split('```json')[1].split('```')[0])
const result=granularRecipe(granular)
assert.deepEqual(granularRecipe(granular),result)
assert.equal(result.events.length,1);near(result.events[0].time,.2,1/240)
assert.equal(result.frames.length,5)
assert.throws(()=>granularRecipe({...granular,steps:2400,iterations:32,maxSubsteps:512,every:2400},{preview:true}),/reduce preview/)
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'vision-grains-'))
try{
 const file=path.join(tmp,'grains.json')
 fs.writeFileSync(file,JSON.stringify(granular))
 const run=(args,input)=>execFileSync(process.execPath,args,{env:{...process.env,VISIONS_HOME:tmp},input,encoding:'utf8',timeout:60000})
 assert.deepEqual(JSON.parse(run(['visions.js','granular',file])),result)
 const ask=(id,name,args)=>JSON.stringify({jsonrpc:'2.0',id,method:'tools/call',params:{name,arguments:args}})
 const input=[ask(1,'particle_catalog',{granular}),ask(2,'guide',{topic:'granular'}),
   ask(3,'particle_catalog',{granular,kind:'material'}),ask(4,'particle_catalog',{granular:{...granular,every:1}})]
 const answers=run(['mcp/director.js'],input.join('\n')+'\n').trim().split('\n').map(s=>JSON.parse(s)).sort((a,b)=>a.id-b.id)
 assert.equal(answers.length,4)
 assert.deepEqual(JSON.parse(answers[0].result.content[0].text),result)
 assert.match(answers[1].result.content[0].text,/Grani rigidi/)
 for(const a of answers.slice(2))assert(a.result?.isError||a.error)
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
console.log('Granular OK · rigid grains, pinned launch, friction, energy, resting plane, broad phase, substeps, CLI and MCP')
