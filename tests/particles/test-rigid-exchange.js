import assert from 'node:assert/strict'
import {rigidExchange} from '../../engine/rigid-exchange.js'
import {rigidScene} from '../../engine/rigid-scene.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-10,x+' != '+y)
const metric={metresPerUnit:.01,origin:[3,4,5]}
const si={...metric,kilogramsPerUnit:2}
const sample={at:2,seconds:.5,units:20,origin:[20,40,-30],hz:120,fps:30,
 bodies:[{id:0,position:[1,.8,2],radius:.05,velocity:[0,-10,0],mass:2,part:44}]}
const {report,tracks}=await rigidScene(sample)
const copy=structuredClone(report)
const result=rigidExchange(report,metric)
assert.equal(result.format,'vision-rigid-events-1')
assert.equal(result.truncated,false)
assert.equal(result.totalImpacts,1)
const [event]=result.events
assert.deepEqual([event.a,event.b,event.partsA,event.partsB],[0,null,[44],[]])
assert.deepEqual(event.pointMetres,[3.01,4,5.02])
assert.deepEqual(event.normal,[0,1,0])
assert(!('impulseNs' in event))
near(event.speedMps,report.events[0].speed*.01)
near(event.time,report.events[0].time)
near(event.localTime,event.time-sample.at)
near(event.sampleTime,sample.at+event.tick/sample.hz)
near(event.sampleError,event.sampleTime-event.time)
assert(event.sampleError>0&&event.sampleError<1/sample.hz)
assert(tracks[0].times.includes(event.tick/sample.hz))
near(rigidExchange(report,si).events[0].impulseNs,report.events[0].impulse*.02)
event.normal.fill(0);result.origin.fill(0)
assert.deepEqual(report,copy)
assert.deepEqual(metric.origin,[3,4,5])

// Support is A, so the fracture normal must be the opposite of the hit normal.
// The hidden body remains distinct from the floor. The parent owns all cells.
const scene={at:2,seconds:1,units:30,hz:120,fps:30,floor:null,
 bodies:[{id:'support',position:[0,-.5,0],size:[8,1,7],fixed:true,part:null},
   {id:'box',position:[0,1.4,0],size:[1,1,1],mass:2}],
 fracture:{body:'box',grid:[2,2,1],energy:.2,firstPart:7}}
const {report:broken}=await rigidScene(scene)
const transfer=rigidExchange(JSON.parse(JSON.stringify(broken)),si)
const [first,second]=transfer.events,[failure]=transfer.breaks
assert(transfer.truncated&&transfer.totalImpacts>transfer.events.length)
assert.deepEqual([first.a,first.partsA,first.partsB],['support',[],[7,8,9,10]])
assert.equal(second.partsB.length,1)
assert.deepEqual(failure.parts,first.partsB)
assert.deepEqual(failure.supportParts,[])
assert.equal(failure.tick,first.tick)
assert.equal(failure.sampleTime,failure.detachedAt)
failure.normal.forEach((v,i)=>near(v,-first.normal[i]))
near(failure.impulseNs,first.impulseNs)
near(failure.energyJ,broken.breaks[0].energy*.0002)
near(failure.thresholdJ,.2*.0002)
near(failure.separationEnergyJ,broken.breaks[0].separationEnergy*.0002)
assert(!('energyJ' in rigidExchange(broken,metric).breaks[0]))
const {report:intact}=await rigidScene({...scene,fracture:{...scene.fracture,energy:100}})
const whole=rigidExchange(intact,si)
assert.deepEqual(whole.breaks,[])
assert.deepEqual(whole.events[0].partsB,[7,8,9,10])

// A second, smaller impact can exhaust the residual work of a damaged box.
const {report:damaged}=await rigidScene({hz:240,seconds:1.08,iterations:16,gravity:[0,-10,0],
 bodies:[{size:[1,1,1],position:[0,1.5,0],restitution:.65,planar:true,friction:0}],
 fracture:{body:0,grid:[2,1,1],energy:7,accumulate:true,separation:1}})
const [last]=rigidExchange(damaged,si).breaks
assert(last.energyJ<last.thresholdJ&&last.energyJ>last.remainingBeforeJ)
near(last.separationEnergyJ,last.energyJ-last.remainingBeforeJ)

// Early collisions can displace the break trigger from the preview entirely.
const {report:late}=await rigidScene({...scene,bodies:[...scene.bodies,
 ...Array.from({length:8},(_,i)=>({id:i,position:[-3+i*.8,.25,-2],radius:.1,part:null}))]})
const limited=rigidExchange(late,si)
assert(limited.truncated&&limited.events.every(e=>e.time<limited.breaks[0].time))
assert.deepEqual(limited.breaks[0].parts,[7,8,9,10])

for(const bad of [{},{...si,metresPerUnit:0},{...si,kilogramsPerUnit:-1},{...si,origin:[0,1,NaN]},
  {...si,origin:new Array(3)},{...si,metresPerUnit:1e308},{...si,extra:true}])
 assert.throws(()=>rigidExchange(report,bad),/rigid exchange:/)
for(const corrupt of [
 r=>r.events[0].normal=[0,0,0],r=>r.events[0].point=[1,Infinity,3],r=>r.events[0].tick++,
 r=>r.events[0].time=r.at-1,r=>r.events[0].speed=-1,r=>r.events[0].impulse=0,
 r=>r.events[0].a='absent',r=>r.parts[1].part=r.parts[0].part,r=>r.parts[1].id=r.parts[0].id,
 r=>r.events[1].b='box',r=>r.breaks[0].normal=r.events[0].normal,
 r=>r.breaks[0].detachedAt+=.1,r=>r.breaks[0].remainingBefore=1234,
 r=>r.diagnostics.impacts=0,r=>r.fracture.firstPart++,r=>r.hz=0,r=>r.fps=29]){
   const bad=structuredClone(broken);corrupt(bad)
   assert.throws(()=>rigidExchange(bad,si),/rigid exchange:/)
}
console.log('Rigid exchange OK · metric contact, solver timing, hidden supports, split parts, truncated events')
