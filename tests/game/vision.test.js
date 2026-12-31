import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {prepareVision,resolveMarkers} from '../../engine/game/vision.js'
import {prepareGame,serveGame} from '../../engine/game/host.js'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {writeParticleRows} from '../../engine/particle-pack.js'
import {compileParticleVideo} from '../../engine/particle-video.js'

const metresPerUnit=.00002,source='assets/ring.rvp'
const joint={name:'hand',firstPart:2,pivot:[480,0,25],rotate:[0,0,'60*p']}
const shot={source,set:{motion:[joint]}}
const spec={shot,metresPerUnit,duration:1}
const scene=(item=spec)=>({models:{ring:item},actors:[{key:'ring',position:[0,0,-1]}]})
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' != '+y)
const tick=(w,n)=>{for(let i=0;i<n;i++)w.advance(w.clock.dt)}
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vision-gauge-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const rows=new Float32Array(12*256)
  for(let i=0;i<256;i++){
    const a=2*Math.PI*i/256
    rows.set([500*Math.cos(a),500*Math.sin(a),25,.9,0,0,1,.4,.7,.5,.9,1],i*12)
  }
  for(const [i,x] of [[0,480],[3,480],[7,260]])rows.set([x,0,25,.9,0,0,1,.4,.7,.5,.9,i===0?1:2],i*12)
  writeParticleRows(dir,source,rows,{storage:'exact'})
  return dir
}

test('the same native shot list drives a game actor with its own clock and no formula or path in the page',async t=>{
  const dir=fixture(t),file='film.json'
  const move={...joint,shift:['p*100','10*kick','10*T']}
  const recipe={video:{duration:3,music:{bpm:80,timing:'assets/signals.json'}},
    shots:[{source},{from:1,source,travel:{seconds:.1},set:{motion:[move]}},{from:2.5,source,travel:{seconds:.1}}]}
  fs.writeFileSync(path.join(dir,'assets/signals.json'),JSON.stringify({hits:{kick:[1.5]}}))
  fs.writeFileSync(path.join(dir,file),JSON.stringify(recipe))
  const {data}=await compileParticleVideo(dir,dir,recipe)
  assert.equal(data.acts[1].set.scene,source)
  assert.deepEqual(data.acts[1].set.motion,[move])
  const input={...scene({metresPerUnit,shot:{file,index:1}}),music:{bpm:120},clock:{hz:60}}
  const host=await serveGame(dir,input,{live:true})
  t.after(host.close)
  const text=await (await fetch(host.url+'config')).text()
  for(const privateField of [file,source,'signals.json','10*kick','60*p'])assert.ok(!text.includes(privateField))
  for(const name of [file,source,'engine/game/vision.js'])assert.equal((await fetch(host.url+name)).status,404)
  const cfg=JSON.parse(text)
  assert.equal(cfg.motionTracks.ring.curves[0].length,91)
  const w=createWorld(cfg)
  tick(w,30)
  const p=w.actors[1].rig.point(2,joint.pivot)
  near(p[0]*metresPerUnit,(480+100/3)*metresPerUnit)
  near(p[1]*metresPerUnit,10*metresPerUnit)
  near(p[2]*metresPerUnit,40*metresPerUnit)
  assert.equal(w.score.beat,1)
  assert.equal(w.score.signals.kick,0)
  tick(w,61)
  near(w.actors[1].rig.point(2,joint.pivot)[0]*metresPerUnit,580*metresPerUnit)
})

test('row identity survives a wire round trip, yaw, motion, and repeated state reads',async t=>{
  const input=scene()
  input.actors[0].yaw=Math.PI/2
  const {config,clouds}=await prepareGame(fixture(t),input)
  const w=createWorld(config)
  const refs=[{index:0,actor:1,part:1},{index:3,actor:1,part:2},{index:7,actor:1,part:2}]
  const request=JSON.parse(JSON.stringify({op:'state',markers:resolveMarkers(config,clouds,refs)}))
  tick(w,120)
  const s=dispatch(w,request),[fixed,hinge,tip]=s.markers
  assert.ok(tip.active)
  near(hinge.point[2],fixed.point[2])
  near(tip.point[2],-1+.0074)
  near(tip.point[1]-w.actors[1].center[1],-.0044*Math.sin(Math.PI/3))
  near(tip.point[0],-.0005)
  tip.point.fill(99)
  near(dispatch(w,request).markers[2].point[0],-.0005)
  assert.equal(w.clock.tick,120)
  for(const bad of [[],Array(33).fill(refs[0]),[{...refs[2],part:1}],[{...refs[1],index:256}],
    [{...refs[0],actor:2}],[{...refs[0],index:-1}],[{...refs[0],anchor:[0,0,0]}]])
    assert.throws(()=>resolveMarkers(config,clouds,bad),/marker/)
})

test('invalid shot lists, ambiguous ownership, invalid time and bad transforms are rejected before playback',async t=>{
  const prepare=item=>prepareVision(scene(item))
  assert.equal(prepare(spec).models.ring.count,262144)
  for(const item of [{shot},{...spec,metresPerUnit:0},{...spec,metresPerUnit:Infinity},
    {...spec,at:1.001},{...spec,at:null},{...spec,duration:undefined},
    {...spec,shot:{...shot,count:1000001}},{...spec,shot:{...shot,cue:{at:.5}}},
    {...spec,shot:{...shot,target:source}},{...spec,shot:{source,set:{spin:1}}},
    {...spec,shot:{source,set:{motion:{kind:'walk'}}}}])assert.throws(()=>prepare(item))
  for(const change of [{scale:'1-2*p'},{shift:['1/(p-.5)',0,0]},{pivot:[0,'t',0]},
    {rotate:[0,0,{speed:'10'}]},{shift:['unknown',0,0]}])
    assert.throws(()=>prepare({...spec,shot:{source,set:{motion:[{...joint,...change}]}}}))
  assert.throws(()=>prepare({...spec,duration:900,shot:{source,set:{motion:[{...joint,shift:['t','T','p']}]}}}),/samples/)
  for(const change of [{scale:1},{motion:[]}]){
    const c=scene()
    Object.assign(c.actors[0],change)
    assert.throws(()=>prepareVision(c),/conflicts/)
  }
  const dir=fixture(t)
  fs.writeFileSync(path.join(dir,'a.json'),JSON.stringify({shots:[shot],video:{duration:2}}))
  fs.symlinkSync('a.json',path.join(dir,'link.json'))
  for(const choice of [{file:'link.json',index:0},{file:'../a.json',index:0},
    {file:'a.json',index:0},{file:'a.json',index:1},{file:'a.json',index:-1}]){
    await assert.rejects(prepareGame(dir,scene({...spec,shot:choice})))
  }
})

test('only the source curve is shared, additional game layers stay local, and a freeze costs no timeline',()=>{
  const item={...spec,shot:{source,set:{motion:[{...joint,shift:['p','p','p']}]}}}
  const cfg=scene(item)
  cfg.actors.push({key:'ring',position:[1,0,-1],poses:[{signal:'kick',additive:true,pose:{hand:{shift:[5,0,0]}}}]})
  cfg.music={timing:{hits:{kick:[.5]}}}
  const ready=prepareVision(cfg)
  assert.equal(ready.motionTracks.ring.curves.length,2)
  const w=createWorld(ready)
  tick(w,60)
  const x=a=>a.rig.point(2,joint.pivot)[0]
  near((x(w.actors[2])-x(w.actors[1]))*metresPerUnit,.0001)
  const frozen=prepareVision(scene({...item,at:.5}))
  assert.equal(frozen.motionTracks,undefined)
  near(x(createWorld(frozen).actors[1]),x(w.actors[1]))
})

test('indexed emission follows the same physical point before firing in 3D and on the XY plane',async t=>{
  const dir=fixture(t)
  for(const dimension of [2,3]){
    const player={key:'ring',shot:{muzzle:{index:7,part:2}},fitParts:[{id:2}]}
    const input={dimension,player,models:{ring:spec},poseInterpolation:true}
    const {config,clouds}=await prepareGame(dir,input)
    const w=createWorld(config)
    const markers=resolveMarkers(config,clouds,[{actor:0,index:7,part:2}])
    tick(w,59)
    w.advance(1/120,()=>({fire:true}))
    const fire=w.events.find(e=>e.type==='fire')
    assert.ok(fire)
    const point=dispatch(w,{op:'state',markers}).markers[0].point
    near(fire.origin[0],.0096-.0044*Math.cos(Math.PI/6))
    near(fire.origin[0],point[0])
    near(fire.origin[1],point[1])
    near(fire.origin[2],dimension===2?0:point[2])
    assert.equal(player.shot.muzzle.anchor,undefined)
    player.shot.muzzle.index=0
    await assert.rejects(prepareGame(dir,input),/part mismatch/)
    player.shot.muzzle.anchor=[0,0,0]
    await assert.rejects(prepareGame(dir,input),/choose muzzle/)
  }
})

test('macro carries the single source of scale and point identity from measured framing into simulation',async t=>{
  const dir=fixture(t)
  const macro={metresPerUnit,index:7,part:2,widthMetres:.006,distanceMetres:.01}
  const input=scene({shot:{...shot,macro},duration:1})
  const {data}=await compileParticleVideo(dir,dir,{video:{duration:1},shots:[input.models.ring.shot]})
  const {config,clouds}=await prepareGame(dir,input)
  const [picked]=resolveMarkers(config,clouds,[{actor:1}])
  assert.deepEqual(picked.anchor,data.acts[0].macro.position)
  assert.equal(config.actors[0].scale,data.acts[0].macro.metresPerUnit)
  assert.equal(picked.part,2)
  assert.equal(picked.index,7)
  const w=createWorld(config)
  tick(w,120)
  const current=dispatch(w,{op:'state',markers:[picked]}).markers[0]
  near(current.point[0],.0074)
  near(current.point[1]-w.actors[1].center[1],-.0044*Math.sin(Math.PI/3))
  input.models.ring.metresPerUnit=.001
  await assert.rejects(prepareGame(dir,input),/conflicts/)
  delete input.models.ring.metresPerUnit
  macro.part=1
  await assert.rejects(prepareGame(dir,input),/part mismatch/)
  macro.index=256
  await assert.rejects(prepareGame(dir,input),/prefix/)
  macro.index=7
  delete macro.part
  await assert.rejects(prepareGame(dir,input),/macro/)
})

test('after the final transition a held shot stops composing joints until a new pose is needed',()=>{
  const ready=prepareVision({...scene({...spec,duration:.025}),poseInterpolation:true})
  const w=createWorld(ready),rig=w.actors[1].rig
  const {sample}=rig
  let calls=0
  rig.sample=(...args)=>{calls++;return sample(...args)}
  tick(w,3)
  assert.equal(calls,3)
  const end=rig.matrices.slice()
  assert.notDeepEqual(w.frame(.5).actors[1].visual.rig.matrices,end)
  tick(w,3)
  for(const alpha of [0,.5,1,.75])assert.deepEqual(w.frame(alpha).actors[1].visual.rig.matrices,end)
  assert.equal(calls,3)
})
