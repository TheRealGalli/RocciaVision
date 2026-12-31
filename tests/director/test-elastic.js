import {driveCurve,driveLandmarks} from '../../engine/core/elastic-drive.js'
import {motionRig} from '../../engine/motion-rig.js'
import {volumeMetrics} from '../../engine/core/volume.js'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {elasticField,elasticSpec} from '../../engine/core/elastic.js'
import {openVideo,closeChip} from '../../engine/video.js'
import {importParticles} from '../../engine/particle-import.js'
import {particleCatalog} from '../../engine/particles.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {visionDir} from '../../engine/shared.js'
import {withHeavyJob} from '../../engine/heavy.js'

const options={span:800,grid:9,speed:1300,radius:40,push:[700,0,0],pressure:0,pin:'rim',damping:2.5}
const make=(o={},hits=[[.25,1]],from=0)=>elasticField(elasticSpec({...options,...o}),hits,from)
const snapshot=(s,t)=>{const a=new Float32Array(9**3*4);s.at(t,a);return a}
const center=4*(4+9*(4+9*4))
const sim=make()
assert.throws(()=>elasticSpec({span:100,speed:5000}),/unstable/)
assert.throws(()=>elasticSpec({pin:'seam'}),/pin/)
assert.throws(()=>elasticSpec({grid:8.5}),/integer/)
assert.throws(()=>elasticSpec({impulses:[[0,Infinity]]}),/amplitude/)
assert.throws(()=>elasticSpec({unknown:0}),/unknown/)
assert.ok(snapshot(sim,.25).every(x=>x===0))
const start=snapshot(sim,.25+1/120),peak=sim.energy()
assert.ok(start[center]>5&&Math.abs(start[center+12])<1e-8)
assert.equal(snapshot(make({mass:2}),.25+1/120)[center],start[center]/2)
assert.equal(snapshot(make({},[[4.25,1]],4),.25+1/120)[center],start[center])
assert.equal(snapshot(make({clock:'film'},[[4.25,1]],4),.25+1/120)[center],0)
const late=snapshot(sim,.45)
assert.ok(late[center+12]>.01)
assert.equal(late[center+16],0)
snapshot(sim,15.3)
assert.ok(sim.cached<=12&&sim.energy()<peak*.00001)
for(const t of [5,4.997,4.99,4,3.98,.271,.45,1.18,.353,15.019])
 assert.deepEqual(snapshot(sim,t),snapshot(make(),t))
const undamped=make({damping:0,pin:'none'})
snapshot(undamped,.26)
const first=undamped.energy()
for(let i=1;i<=30;i++){
 snapshot(undamped,.26+i*.17)
 assert.ok(Math.abs(undamped.energy()/first-1)<.00001)
}
// Four distant cuts and both shutter samples per cut. A second pass
// must reuse all four seconds, including the ones ahead of the playhead.
{
 const spec=elasticSpec({volume:.96,twist:1000,pressure:360,clock:'film'})
 const hits=Array.from({length:300},(_,i)=>[i*.4,.65])
 const field=elasticField(spec,hits)
 const times=[3.25,28.125,64.5,91.375].flatMap(t=>[t-.6/24,t])
 const sample=t=>[snapshot(field,t),field.energy()]
 const frames=times.map(sample),cold=field.integrated
 assert.equal(cold,10965)
 for(let i=0;i<3;i++){
  const before=field.integrated
  for(const [j,t] of times.entries())assert.deepEqual(sample(t),frames[j])
  assert.ok(field.integrated-before<=150)
  assert.ok(field.cached<=12)
 }
 // Evict the hot entries, then check forward and backward restores on
 // integer seconds, fractional simulation ticks and just before a boundary.
 const order=[91,90.999,91.001,91+1/120,0,3.25,2.994,12,11.999,64.5,
  ...Array.from({length:20},(_,i)=>((i*37)%77)+.151),28.125,91.375,3.25]
 const reference=elasticField(spec,hits),check=new Map()
 for(const t of [...new Set(order)].sort((a,b)=>a-b))
  check.set(t,[snapshot(reference,t),reference.energy()])
 for(const t of order){
  assert.deepEqual(sample(t),check.get(t))
  assert.ok(field.cached<=12)
 }
 console.log('Elastic replay OK · 10965 cold steps, at most 150 warm, 12 checkpoints')
}
// Continuous envelopes are integrated in song seconds, independently of
// the picture rate and including transients shorter than a physics step.
{
 const voice={signal:'voice',gain:4}
 const shape=elasticSpec({...options,drive:voice})
 const tables={voice:{fps:4,values:[0,0,0,0,0,0,0,0,0,1,1,1,0,0]}}
 const hits=[[1.125,1]]
 const landmarks=driveLandmarks(voice,tables,.5,1,3)
 assert.equal(landmarks.peak,1.75)
 assert.equal(landmarks.level,1)
 assert.ok(Math.abs(landmarks.onset-1.5125)<1e-8&&Math.abs(landmarks.release-2.4875)<1e-8)
 assert.equal(driveLandmarks(voice,tables,.5,1.81,2.1).onset,1.81)
 assert.equal(driveLandmarks(voice,tables,0,4,8),undefined)
 const field=elasticField(shape,hits,1,tables,.5)
 assert.equal(shape.hit,null)
 assert.equal(field.first,.5)
 assert.ok(snapshot(field,.5).every(n=>n===0))
 const peak=snapshot(field,.97)
 assert.ok(peak[center]>1)
 assert.deepEqual(peak,snapshot(elasticField(shape,[],1,tables,.5),.97))
 assert.notDeepEqual(peak,snapshot(elasticField({...shape,hit:'kick'},hits,1,tables,.5),.97))
 assert.deepEqual(peak,snapshot(elasticField({...shape,clock:'film'},[],1,tables,.5),1.97))
 assert.ok(Math.abs(snapshot(field,8)[center])<.01)
 assert.deepEqual(snapshot(field,.97),peak)
 const tri={signal:'bass',gain:3}
 for(const fps of [30,60,120,240,1000]){
  const curve=driveCurve(tri,{bass:{fps,values:Array.from({length:fps+1},(_,i)=>1-Math.abs(2*i/fps-1))}},0,1,120)
  let sum=0
  for(let i=0;i<120;i++)sum+=curve.impulse(i)
  assert.ok(Math.abs(sum-1.5)<1e-10)
 }
 const spike=driveCurve(tri,{bass:{fps:1000,values:[0,0,1,0,0,0]}},0,1,120)
 assert.ok(Math.abs(spike.impulse(0)-.003)<1e-10)
 assert.equal(spike.impulse(1),0)
 assert.throws(()=>elasticSpec({drive:{signal:'voice',gain:99}}),/gain/)
 assert.throws(()=>elasticSpec({drive:{signal:'bass',typo:3}}),/expected/)
 assert.throws(()=>elasticField(shape,[],0,{voice:{fps:0,values:[1]}}),/fps/)
 assert.throws(()=>elasticField(shape,[],0,{voice:{fps:2,values:[0,NaN]}}),/sample/)
 console.log('Sustained drive OK · 30–1000 Hz, short transient, cut offset, kick isolation and release')
}
const projected=[]
for(const volume of [0,.96]){
 const spec=elasticSpec({volume,pressure:700,twist:420,push:[20,360,0],impulses:[[.25,1]]})
 const sim=elasticField(spec),at=snapshot(sim,.38)
 projected.push(volumeMetrics(at,0,spec))
 snapshot(sim,2.411)
 assert.deepEqual(at,snapshot(sim,.38))
 assert.equal(snapshot(make({volume}),.45)[center+16],0)
}
assert.ok(projected[1].meanVolumeError<projected[0].meanVolumeError*.3)
assert.ok(projected[1].peak>20&&projected[1].minJacobian>.9)
assert.throws(()=>elasticSpec({volume:1.1}),/volume/)
console.log('Mean absolute cell volume change at .38 s',projected.map(x=>x.meanVolumeError))
console.log('Elastic physics OK · local propagation, edge, mass, stability, damping and deterministic seeks')
if(!process.argv.includes('--cpu')){
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-elastic-')),root=path.join(home,'project')
 fs.mkdirSync(path.join(root,'assets'),{recursive:true})
 try{
  const {file}=await importParticles(root,path.join(visionDir(),'examples/models/corona.glb'),{storage:'exact',count:32768})
  assert.ok(particleCatalog(home,{kind:'effect'}).effect.elastic)
  const video={size:[320,400],duration:3,fps:24,hold:0,music:{timing:{hits:{kick:[[.6,1],[1.45,.8]]}}}}
  const pose={source:file,count:32768,effect:'still'}
  const active={...pose,effect:'elastic',set:{elastic:{twist:680,pressure:1250,push:[450,30,0],clock:'film'}}}
  const shot=async(shots,times)=>{
   const {data}=await compileParticleVideo(home,root,{video,shots})
   const s=await openVideo(data,root,{volatile:true}),frames=[]
   try{for(const t of times)frames.push(Buffer.from((await s.frame(t)).data()))}finally{await s.free()}
   return frames
  }
  await withHeavyJob('test-elastic',async()=>{
   const base=await shot([pose],[.4,.74])
   const [before,after,later,replay]=await shot([active],[.4,.74,2.1,.74])
   assert.ok(before.equals(base[0])&&replay.equals(after))
   const delta=base[1].reduce((sum,x,i)=>sum+Math.abs(x-after[i]),0)/after.length
   assert.ok(delta>.12&&later.length===after.length)
   const {data,report}=await compileParticleVideo(home,root,{video,shots:[{...pose,effect:'vortex'}]})
   assert.equal(report.fieldBytes,(9**3*2+2)*16)
   const stage=await openVideo(data,root,{volatile:true})
   try{
    const stats={}
    await stage.frame(.72,{stats})
    assert.ok(stats.elastic[0].peak>0&&stats.elastic[0].minJacobian>0)
    await stage.frame(.3,{stats})
    assert.equal(stats.elastic,undefined)
   }finally{await stage.free()}
   const [a,b,c]=await shot([active,{...active,from:1.5,travel:{seconds:.55}}],[1.47,2.52,1.47])
   assert.ok(a.equals(c)&&!a.equals(b))
   const breath={...pose,effect:'breath',camera:'locked'}
   const score={signals:{voice:{fps:4,values:[0,0,0,0,0,1,1,1,0,0,0,0,0,0,0,0]}}}
   const vocal=await compileParticleVideo(home,root,{video:{...video,music:{start:.5,timing:score}},shots:[breath]})
   assert.equal(vocal.report.timeline[0].elasticAt,.5)
   assert.ok(!vocal.report.warnings.some(w=>w.includes('kick')||w.includes('at rest')))
   assert.equal(vocal.report.quality.metrics.intro.subject,true)
   const absent=await compileParticleVideo(home,root,{video,shots:[breath]})
   assert.ok(absent.report.warnings.some(w=>w.includes('missing music.timing.signals.voice')))
   assert.ok(absent.report.quality.issues.some(w=>w.code==='elastic-rest'))
   const vocalStage=await openVideo(vocal.data,root,{volatile:true})
   try{
    const stats={}
    await vocalStage.frame(.3,{stats})
    assert.equal(stats.elastic,undefined)
    const voice=Buffer.from((await vocalStage.frame(1.05,{stats})).data())
    assert.ok(stats.elastic[0].peak>15)
    await vocalStage.frame(2.94,{stats})
    assert.ok(stats.elastic[0].peak<3)
    assert.ok(voice.equals(Buffer.from((await vocalStage.frame(1.05)).data())))
   }finally{await vocalStage.free()}
   // Cycle through more unique fields than retained simulation states.
   // Return to blended rig shots both before and after checkpoint eviction.
   const cfg=JSON.parse(fs.readFileSync(path.join(visionDir(),'examples/motion-rig.json')))
   cfg.count=8192
   cfg.fibers[0].physics={segments:14,slack:1.45,impulse:[0,240,95],guide:5}
   const rig=await motionRig(root,cfg)
   const signals={hits:{kick:Array.from({length:90},(_,i)=>[i*.4,.65])}}
   const track={...video,duration:36,music:{timing:signals}}
   const shots=Array.from({length:9},(_,i)=>({
     ...rig.shot,from:i*4,camera:'locked',motion:rig.diagnostics.framing,
     ...(i?{travel:i===4?{cut:true}:{seconds:.65}}:{}),
     set:{...rig.shot.set,elastic:{clock:'film',pressure:0,volume:.95,twist:360+i*65}}
   }))
   const timeline=await compileParticleVideo(home,root,{video:track,shots})
   assert.equal(timeline.report.fieldBytes,46720)
   const show=await openVideo(timeline.data,root,{volatile:true})
   try{
    const times=[.51,4.09,8.24,12.12,15.99,16.001,20.05,24.07,28.17,32.13,35.87]
    const seen=new Map(),cost=[]
    for(const t of [...times,...times.slice().reverse()]){
     const stats={},start=performance.now()
     const pixels=Buffer.from((await show.frame(t,{stats})).data())
     cost.push(performance.now()-start)
     if(seen.has(t))assert.ok(seen.get(t).equals(pixels),'nonrepeatable frame '+t)
     else seen.set(t,pixels)
     assert.ok(stats.elastic?.length&&stats.fibers?.length)
     if(t===4.09)assert.equal(stats.elastic.length,2)
     if(t===16.001)assert.equal(stats.elastic.length,1)
    }
    console.log('Combined rig and elastic GPU · 36s, 9 fields, 90 kicks, 11/11 seeks bit-identical, max seek ms',Math.round(Math.max(...cost)))
   }finally{await show.free()}
   console.log('GPU elastic OK · kick MAE',delta,'pre-roll and repeated seeks bit-identical')
  })
 }finally{closeChip();fs.rmSync(home,{recursive:true,force:true})}
}
