import assert from 'node:assert/strict'
import {compileString,stringSimulation} from '../../engine/core/string-motion.js'
import {compileParticleMotion,writeParticleMotion,motionRows,motionPoint} from '../../engine/core/particle-motion.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {openStage} from '../../engine/core/stage.js'
import {envOf,closeChip} from '../../engine/video.js'
import {prepareVision} from '../../engine/game/vision.js'
import {createRig} from '../../engine/game/animation.js'

const base={from:[-400,0,0],to:[400,0,0],drive:{signal:'pluck',force:[0,12000,0]},speed:1600,
  width:.1,pluck:.25,segments:24,damping:0}
const build=(options={})=>compileString({...base,...options},'test')
const peak=q=>Math.max(...q.map(Math.abs))
const tables={pluck:{fps:120,values:[0,1,0]}}
const clock={from:0,duration:20,tables}
for(const bad of [{from:base.to},{segments:25},{speed:0},{damping:-1},{width:0},{clock:'bad'},
 {to:[-399,0,0]},{drive:{signal:'bad name',force:[0,5,0]}},{drive:{signal:'v',force:[5,0,0]}},{alpha:0}])
 assert.throws(()=>build(bad),/test.string/)
const four=Array.from({length:4},(_,i)=>({firstPart:i,string:base}))
assert.equal(compileParticleMotion(four).slots,32)
assert.throws(()=>compileParticleMotion(four.concat({firstPart:8})),/slots/)
assert.throws(()=>compileParticleMotion([...four.slice(0,1),{firstPart:1,string:{...base,clock:'sequence'}}]),/same clock/)
assert.throws(()=>createRig(four),/offline video/)
const model={shot:{source:'assets/strings.rvp',set:{motion:four}},metresPerUnit:.001}
assert.throws(()=>prepareVision({models:{test:model}}),/offline video/)

// Independent discrete eigenfrequency for mode one. A pinned wave must
// reverse sign after a single end-to-end pass and reappear after two.
function checkFrequency(speed) {
 const sim=stringSimulation(build({speed}),clock),n=base.segments,r=speed*n/800/120
 const omega=2*Math.asin(r*Math.sin(Math.PI/(2*n)))
 const mode=t=>sim.at(t/120).q.reduce((a,v,i)=>a+v*Math.sin(i*Math.PI/n),0)
 const scale=mode(2)/Math.sin(1.5*omega)
 assert(scale>0)
 for(let tick=2;tick<=360;tick++){
   const q=sim.at(tick/120).q
   assert.equal(q[0],0);assert.equal(q[n],0)
   assert(Math.abs(mode(tick)-scale*Math.sin((tick-.5)*omega))<1e-8)
 }
 const quarter=120*800/(2*speed)
 assert(mode(quarter+1)>0&&mode(3*quarter+1)<0)
 assert(peak(sim.at(.05).q)>0)
 assert.equal(sim.at(.025).q[19],0,'a distant node is initially undisturbed')
}
checkFrequency(1600);checkFrequency(3200)
const damped=stringSimulation(build({damping:4}),clock)
assert(peak(damped.at(2).q)<.002*peak(damped.at(.14).q))
const sub=stringSimulation(build({speed:9000}),clock),keep=sub.at(.204).q.slice()
for(const time of [19.9,.2,9.875,12.5,.4,14,.1]){
 const q=sub.at(time).q
 assert(q.every(Number.isFinite)&&peak(q)<30)
}
assert.deepEqual(sub.at(.204).q,keep)
assert(sub.cacheInfo().recent<=16&&sub.cacheInfo().checkpoints<=64)
// Up-strokes mirror down-strokes, and a hand on the string stops the wave.
const down={signal:'pluck',force:[0,12000,0],signed:true},two=v=>({pluck:{fps:120,values:v},palm:{fps:120,values:[...Array(60).fill(0),...Array(60).fill(1),0]}})
const up=stringSimulation(build({drive:down}),{...clock,tables:two([0,-1,0])}),same=stringSimulation(build({drive:down}),{...clock,tables:two([0,1,0])})
assert.deepEqual(up.at(.3).q.map(v=>0-v),same.at(.3).q.map(v=>v+0))
assert.equal(peak(stringSimulation(build(),{...clock,tables:two([0,-1,0])}).at(.3).q),0,'unsigned drives ignore the negative half')
const palm=stringSimulation(build({mute:{signal:'palm',damping:60}}),{...clock,tables:two([0,1,0])}),free=stringSimulation(build(),{...clock,tables:two([0,1,0])})
assert.deepEqual(palm.at(.4).q,free.at(.4).q)
assert(peak(palm.at(.8).q)<1e-3*peak(free.at(.8).q))
// Slow strings must stop as quickly as fast ones: drag alone would let them creep.
const slack={...base,speed:500,mute:{signal:'palm',damping:60}},slow=stringSimulation(compileString(slack,'test'),{...clock,tables:two([0,1,0])})
assert(peak(slow.at(.75).q)<1e-2*peak(slow.at(.49).q))
for(const bad of [{mute:{signal:'bad name'}},{mute:{signal:'v',damping:-1}},{drive:{...base.drive,signed:1}}])assert.throws(()=>build(bad),/test.string/)
// A held string passes through the tip, bends straight towards both ends when
// the tip is slow, never leaves the pinned ends, and rings once released.
const hold={signal:'tip',offset:[0,14,0]},caught=(values,options={})=>stringSimulation(compileString({...base,speed:6000,drive:undefined,hold,...options},'test'),{...clock,tables:{tip:{fps:120,values}}})
const ramp=[...Array.from({length:121},(_,i)=>i/120),0,0]
for(const pluck of [.25,.27]){
 const sim=caught(ramp,{pluck}),x=pluck*24,i=Math.floor(x),read=t=>{const q=sim.at(t).q;return q[i]+(q[i+1]-q[i])*(x-i)}
 for(const t of [.25,.5,.75,1])assert(Math.abs(read(t)-14*t)<.2,'the string follows the tip at '+t)
 const q=sim.at(1).q;assert.equal(q[0],0);assert.equal(q[24],0)
 for(const node of [2,4,12,18,22])assert(Math.abs(q[node]-14*(node<x?node/x:(24-node)/(24-x)))<1.2,'tent at node '+node)
 const later=Array.from({length:60},(_,j)=>read(1.02+j/120));
 // D'Alembert: a string plucked at x swings back to -x/(1-x) of the pull, then returns to it.
 const back=-14*pluck/(1-pluck);assert(Math.abs(Math.min(...later)-back)<.7&&Math.max(...later)>12&&Math.max(...later)<14.7,'free after the release')
}
assert.deepEqual(caught(ramp.map(v=>-v)).at(1.4).q.map(v=>0-v),caught(ramp).at(1.4).q.map(v=>v+0))
assert.equal(peak(caught([0,0,0]).at(1).q),0)
const both=caught(ramp,{drive:{signal:'pluck',force:[0,-12000,0]}});assert(Math.abs(both.at(1).q[6]+14)<.2,'a drive on the same line may point the other way: q is measured along the drive')
for(const bad of [{hold:{signal:'bad name',offset:[0,1,0]}},{hold:{signal:'v',offset:[5,0,0]}},{hold:{signal:'v',offset:[0,900,0]}},{hold:{signal:'v',offset:[0,0,5]}},{drive:undefined}])assert.throws(()=>build(bad),/test.string/)
const isolated=stringSimulation(build(),{...clock,tables:{pluck:{fps:1000,values:[0,0,0,1,0]}}})
assert(peak(isolated.at(1/120).q)>0,'intra-tick drive survives integration')
const coarse=stringSimulation(build({pluck:.05,width:.02,segments:4}),clock)
assert(peak(coarse.at(1/120).q)>0)
const joints=compileParticleMotion([{firstPart:1,parent:'anchor',string:base},{firstPart:9,name:'anchor',rotate:[90,0,0],shift:[10,0,0]}])
const rows=Array.from({length:motionRows(joints.slots)},()=>[0,0,0,0])
writeParticleMotion(rows,34,joints,x=>x,{...clock,time:.075})
const bent=motionPoint(rows,0,[-200,0,0])
assert(bent[2]>0&&Math.abs(bent[1])<1e-5&&bent[0]===-190)
assert.deepEqual(motionPoint(rows,0,[400,0,0]),[410,0,0])
assert.deepEqual(motionPoint(rows,0,[-400,0,0]),[-390,0,0])

const source={strokes:[{points:[[-400,0,0],[400,0,0]],part:1}]}
const signals={pluck:{fps:10,values:[0,0,0,0,0,0,0,0,1,0]}}
const video={size:[256,256],fps:30,duration:2,music:{timing:{signals}},shutter:0,hold:0}
const shot=string=>({source,set:{spin:0,dust:0,motion:[{firstPart:1,string}]},count:4096})
const plan=(string,split=false)=>compileParticleVideo('.','.',{video,shots:split?
 [shot(string),{...shot(string),from:1,travel:{cut:true}}]:[shot(string)]})
const continuous={...base,clock:'sequence'}
const {report,data}=await plan(continuous,true)
assert(report.timeline[1].strings[0].peakExcursion>0)
assert.equal(report.timeline[1].strings[0].samples,30)
const reset=await plan(base,true)
assert.equal(reset.report.timeline[1].strings[0].peakExcursion,0)
const weak=await plan({...base,drive:{signal:'pluck',force:[0,.01,0]}})
assert(weak.report.warnings.some(w=>w.includes('below 0.1%')))
const loud=await plan({...base,speed:300,drive:{signal:'pluck',force:[0,30000,0]}})
assert(loud.report.warnings.some(w=>w.includes('exceeds 30%')))
console.log('Strings CPU OK · eigenfrequencies, damping, substeps, pinned ends, up-strokes, palm mute, held tip and release, inertial tail, armature, reversibility, weak and excessive drives')
if(process.argv.includes('--gpu')){
 const stages=[]
 try{
   const open=async d=>{const s=await openStage(d,envOf('.'));stages.push(s);return s}
   const seq=await open(data),whole=await open((await plan(continuous)).data)
   const frame=async(v,t)=>Buffer.from(await v.pixels(t))
   const rest=await frame(seq,.1),wave=await frame(seq,.93)
   assert(!rest.equals(wave))
   for(const t of [1.73,1.01,1,.95,.1,.93])assert.deepEqual(await frame(seq,t),await frame(whole,t),'camera cut at '+t)
   const stats={}
   seq.sheet(1.33,undefined,stats)
   assert(stats.fibers[0].excursion>0)
   assert(wave.equals(await frame(seq,.93)))
   console.log('Strings GPU OK · seek, cut, active pixels, measured release')
 }finally{
   for(const s of stages)await s.free()
   closeChip()
 }
}
