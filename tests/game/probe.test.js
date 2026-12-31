import assert from 'node:assert/strict'
import test from 'node:test'
import {loadProbe} from '../../engine/game/probe.js'
import {createWorld} from '../../engine/game/world.js'
import {serveGame} from '../../engine/game/host.js'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'

test('zero argument host, no project, loopback and no persistent files',async t=>{
  const child=spawn(process.execPath,[fileURLToPath(new URL('../../engine/game/probe.js',import.meta.url))],{stdio:['pipe','pipe','inherit']})
  t.after(()=>{if(child.exitCode===null&&!child.killed)child.kill()})
  const [line]=await once(child.stdout,'data',{signal:AbortSignal.timeout(6000)})
  const address=line.toString().trim()
  assert.match(address,/^http:\/\/127\.0\.0\.1:[0-9]+\/[a-f0-9]{48}\/$/)
  const config=await (await fetch(address+'config')).json()
  assert.deepEqual(config.models,['instrument'])
  assert.equal(config.liveControl,true)
  const done=once(child,'exit')
  child.kill('SIGTERM')
  const [exit]=await done
  assert.equal(exit,0)
})
test('native point rows, rig, damage and contact move together, four shots remove the target',async()=>{
  const {config,models}=await loadProbe()
  const rows=models.get('instrument')
  assert.equal(rows.length,16384*12)
  const ids=new Set()
  for(let i=11;i<rows.length;i+=12)ids.add(rows[i])
  assert.equal(ids.size,7)
  const w=createWorld(config)
  const a=w.actors[1],rest=a.parts[1].center.slice()
  w.advance(1/120,()=>({fire:true})).frame(1)
  assert.equal(a.health,75)
  assert.equal(w.events.at(-1).part,0)
  assert.equal(a.visual.impact,null)
  assert.equal(a.visual.partImpacts.length,1)
  assert.ok(a.visual.partImpacts[0].age>0)
  assert.equal(a.visual.partImpacts[0].id,0)
  assert.equal(a.parts.reduce((n,p)=>n+p.spheres.length,0),96)
  assert.deepEqual(a.visual.partImpacts[0].center,a.parts[0].spheres[w.events.at(-1).sphere].anchor)
  w.advance(1/120).frame(1)
  const p=a.parts[1],local=a.rig.point(p.id,p.anchor)
  for(let k=0;k<3;k++)assert.ok(Math.abs(p.center[k]-a.center[k]-a.scale*local[k])<1e-6)
  assert.ok(Math.hypot(...rest.map((v,k)=>p.center[k]-v))>.16)
  for(let i=0;i<60;i++)w.advance(1/60,()=>({fire:true}))
  assert.equal(a.health,0)
  for(let i=0;i<42;i++)w.advance(1/60)
  assert.equal(w.frame().instances.some(v=>v.key==='instrument'),false)
})
test('shadow, emission and procedural signals fail before launching an invalid page',async()=>{
  for(const config of [{sky:{sunDirection:[0,0,0]}},{shadows:{}},
    {budget:{minScale:1.5}},{maxPixels:0},
    {contactShadows:{span:0}},{actors:[{castContact:1}]},
    {actors:[{emission:6}]},{elementGrain:1.5},{elementGrain:null},
    {lighting:{points:[{position:[0,1,1],shadow:1.5}]}},
    {elements:[{id:'a',center:[0,3,-4],dimensions:[2,2,2],lamp:{shadow:null}}]},
    {actors:[{poses:[{driver:'cycle',period:0}]}]},
    {actors:[{poses:[{driver:'cycle',signal:'impact',period:1}]}]},
    {elements:[{id:'a',center:[0,3,-4],dimensions:[2,2,2],emission:5}]}]){
    await assert.rejects(serveGame('.',config))
  }
})
