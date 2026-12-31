import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import world from '../../engine/core/worlds/model.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {rigPair} from '../../engine/rig-pair.js'
import {writeGlb} from '../../engine/glb.js'
import {readParticles} from '../../engine/particle-pack.js'
import {registerRigPair} from '../../mcp/rig-pair.js'

const base=fs.mkdtempSync(path.join(os.tmpdir(),'rv-pair-'))
const file=f=>path.join(base,f)
const make=move=>writeGlb({
  nodes:[{mesh:0,parent:-1,move}],
  meshes:[{name:'plane',prims:[{pos:new Float32Array([0,0,0,1,0,0,0,1,0]),
    nor:new Float32Array([0,0,1,0,0,1,0,0,1]),tri:[0,1,2],material:0}]}],
  materials:[{name:'paper'}]
})
const opts={name:'hand',source:'assets/rig.glb',from:0,to:1,count:512}
try{
  fs.mkdirSync(file('assets'))
  fs.writeFileSync(file(opts.source),make({t:{times:[0,2],values:[[0,0,0],[2,0,0]]}}))
  const pair=await rigPair(base,opts)
  assert.equal(pair.moved,opts.count)
  assert.equal(pair.seconds,2)
  assert.equal(pair.storage,'exact')
  assert.ok(pair.bytes<96*(opts.count+1))
  const raw=await rigPair(base,{...opts,name:'raw',storage:'raw'})
  assert.equal(raw.bytes,96*(opts.count+1))
  assert.equal(pair.shot.set.paired,true)
  const read=f=>readParticles(file(f))
  const a=read(pair.shot.source),b=read(pair.shot.target)
  assert.deepEqual(a,read(raw.shot.source))
  assert.deepEqual(b,read(raw.shot.target))
  const {data}=await compileParticleVideo(base,base,{video:{duration:2,size:[320,400],fps:30},shots:[pair.shot]})
  const act=data.acts[0],set=act.set??act.world[0].set
  assert.equal(set.paired,true)
  const gpu=await world.data({set,build:{cloud:({scene})=>read(scene)}})
  assert.deepEqual(gpu.subarray(4,4+a.length),a)
  assert.deepEqual(gpu.subarray(4+a.length),b)
  await assert.rejects(world.data({set:{...set,paired:'yes'},build:{cloud:()=>a}}),/boolean/)
  await assert.rejects(world.data({set,build:{cloud:({scene})=>scene===set.scene?a:b.subarray(12)}}),/counts/)
  const bad=b.slice()
  bad[11]=99
  await assert.rejects(world.data({set,build:{cloud:({scene})=>scene===set.scene?a:bad}}),/part IDs/)
  // Fit of the union is 900 / (1 + 1), including the translation. A second
  // fit would give zero travel. Independently reseeding would change Y.
  for(let i=0;i<a.length;i+=12){
    assert(Math.abs(b[i]-a[i]-450)<.0001)
    assert.deepEqual(b.subarray(i+1,i+12),a.subarray(i+1,i+12))
  }
  // Negative X scale changes winding, yet each attached point must retain
  // its Y coordinate. Reordering the corners in only one pose breaks this.
  fs.writeFileSync(file('assets/mirror.glb'),make({s:{times:[0,1,2],values:[[1,1,1],[-1,1,1],[1,1,1]]}}))
  const mirror=await rigPair(base,{...opts,name:'reflection',source:'assets/mirror.glb'})
  const c=read(mirror.shot.source),d=read(mirror.shot.target)
  for(let i=0;i<c.length;i+=12){
    assert(Math.abs(c[i]+d[i])<.0001)
    assert.equal(c[i+1],d[i+1])
  }
  const lift='assets/lift.glb'
  const original=make({t:{times:[0,1,2,3],values:[[0,0,0],[0,1,0],[0,0,0],[0,0,0]]}})
  fs.writeFileSync(file(lift),original)
  for(const [name,from,to] of [['lift',0,2],['back',2,0],['later',3,5]]){
    const q=await rigPair(base,{...opts,source:lift,name,from,to})
    assert.equal(q.moved,0)
    assert.equal(q.warning,undefined)
    assert.equal(q.midpoint.time,(from+to)/2)
    assert.ok(Math.abs(q.midpoint.maxDeviation-450)<.001)
    assert.equal(q.files.length,2)
    assert.equal(q.shot.source,q.shot.target)
    assert.equal(q.shot.set.midPose,'assets/'+name+'-mid.rvp')
    assert.ok(!fs.existsSync(file('assets/'+name+'-b.rvp')))
    assert.equal(q.bytes,q.files.reduce((sum,f)=>sum+fs.statSync(file(f.file)).size,0))
    const {data}=await compileParticleVideo(base,base,{video:{duration:2,size:[320,400]},shots:[q.shot]})
    const loads=[]
    const packed=await world.data({set:data.acts[0].set,build:{cloud:({scene})=>{loads.push(scene);return read(scene)}}})
    assert.equal(packed[2],-1)
    assert.deepEqual(loads,[q.shot.source,q.shot.set.midPose])
  }
  // The peak is at 25%, not at the temporal midpoint. Test phase,
  // offset into a later loop, reverse playback and both cue paths.
  const early='assets/early.glb'
  fs.writeFileSync(file(early),make({t:{times:[0,.5,2,3],values:[[0,0,0],[0,1,0],[0,0,0],[0,0,0]]}}))
  for(const [name,from,to,phase] of [['rise',0,2,.25],['fall',2,0,.75],['again',3,5,.25]]){
    const q=await rigPair(base,{...opts,source:early,name,from,to})
    assert.equal(q.shot.set.midAt,phase)
    assert.equal(q.midpoint.time,from+(to-from)*phase)
    assert.ok(Math.abs(q.midpoint.maxDeviation-450)<.001)
    const video={duration:2,size:[320,400],fps:24,music:{start:1,timing:{hits:{kick:[1.625,2.625]}}}}
    const {report,data}=await compileParticleVideo(base,base,{video,shots:[q.shot]})
    assert.equal(data.acts[0].set.morph,'p')
    assert.equal(report.timeline[0].poseKeys[0].frame,phase*48)
    const retime=at=>compileParticleVideo(base,base,{video,shots:[{...q.shot,cue:{at,prefer:'kick'}}]})
    const synced=await retime(phase)
    assert.equal(synced.report.timeline[0].poseKeys[0].frame,phase*48+3)
    const other=await retime(phase+.025)
    const at=other.report.timeline[0].poseKeys[0].at
    assert.ok(at>phase*2&&at<phase*2+.125)
    const custom=await compileParticleVideo(base,base,{video,shots:[{...q.shot,set:{...q.shot.set,morph:'1-p'}}]})
    assert.equal(custom.report.timeline[0].poseKeys,undefined)
    for(const midAt of [1,0,NaN,'p'])await assert.rejects(
      world.data({set:{...data.acts[0].set,midAt},build:{cloud:()=>a}}),/midAt/)
  }
  const half=await rigPair(base,{...opts,source:early,name:'sampleHalf',to:2,path:'midpoint'})
  assert.equal(half.midpoint.time,1)
  assert.equal(half.shot.set.midAt,undefined)
  assert.ok(half.midpoint.maxDeviation<400)
  const straight='assets/straight.glb'
  fs.writeFileSync(file(straight),make({t:{times:[0,.5,2,3],values:[[0,0,0],[0,.5,0],[0,2,0],[0,3,0]]}}))
  assert.equal((await rigPair(base,{...opts,source:straight,name:'steady',to:2})).midpoint,undefined)
  for(const midPose of [pair.shot.source,pair.shot.target]){
    const loads=[]
    const packed=await world.data({set:{...set,midPose},build:{cloud:({scene})=>{loads.push(scene);return read(scene)}}})
    assert.deepEqual(loads,[pair.shot.source,pair.shot.target])
    const mid=read(midPose)
    for(let i=0;i<mid.length;i+=12){
      const offset=4+a.length+i
      assert.deepEqual(packed.slice(offset+8,offset+11),mid.slice(i,i+3))
      assert.deepEqual([packed[offset+3],packed[offset+7],packed[offset+11]],Array.from(mid.slice(i+4,i+7)))
    }
  }
  const linear=await rigPair(base,{...opts,source:lift,name:'noArc',to:2,path:'linear'})
  assert.equal(linear.files.length,1)
  assert.ok(linear.warning)
  const forced=await rigPair(base,{...opts,source:lift,name:'forceRaw',storage:'raw',to:2})
  assert.equal(forced.files.length,3)
  assert.equal(forced.bytes,144*(opts.count+1))
  assert.deepEqual(fs.readFileSync(file(lift)),original)
  await assert.rejects(rigPair(base,{...opts,name:'lossy',storage:'compact'}),/storage/)
  await assert.rejects(rigPair(base,opts),/already exists/)
  fs.writeFileSync(file('assets/other-b.rvp'),'old')
  await assert.rejects(rigPair(base,{...opts,name:'other'}),/already exists/)
  assert.equal(fs.existsSync(file('assets/other-a.rvp')),false)
  assert.equal(fs.readFileSync(file('assets/other-b.rvp'),'utf8'),'old')
  fs.writeFileSync(file('assets/static.glb'),make())
  for(const [changes,why] of [
    [{source:'assets/static.glb'},/no timed animation/],
    [{source:'assets/../rig.glb'},/choose assets/],
    [{source:'assets/model.obj'},/choose assets/],
    [{count:262145},/count/],[{count:100.5},/count/],[{name:'../oops'},/letters/],
    [{from:-1},/times/],[{to:0},/times/]
  ])await assert.rejects(rigPair(base,{...opts,name:'bad',...changes}),why)
  assert(!fs.existsSync(file('assets/bad-a.rvp')))

  let run
  const schema=()=>({})
  registerRigPair((name,title,description,props,required,fn)=>{
    assert.equal(name,'rig_pair');assert(required.includes('to'));run=fn
  },{s:schema,n:schema,proj:{},P:{inside:()=>base},txt:o=>o})
  const [loop]=await run({...opts,name:'loop',to:2})
  assert.equal(loop.moved,0)
  assert(loop.warning)
  assert.deepEqual(read(loop.shot.source),read(loop.shot.target))
}finally{fs.rmSync(base,{recursive:true,force:true})}
console.log('OK GLB matched pair, stable rows and placement, MCP, validation and collision handling')
