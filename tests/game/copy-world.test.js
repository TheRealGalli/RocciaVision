import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {createMap,supportTurns} from '../../engine/game/map.js'
import {revise,restoreScene} from '../../engine/game/map-check.js'
import {loadProbe} from '../../engine/game/probe.js'
import {capturePages} from '../../engine/game/capture.js'

const floor={id:'floor',center:[0,-.1,-4],dimensions:[14,.2,16]}
const door={id:'gate',center:[0,1.5,-2],dimensions:[6,3,.2],opening:{width:1.5,height:2.2}}
const strip={id:'strip',center:[.85,1,-1.85],dimensions:[.1,2,.05],solid:false,emission:.6,
  attach:{to:'gate',anchor:'openingMax'},lamp:{offset:[.1,.2,.3],shadow:1}}
const scene={elements:[floor,door,strip]}
const transform={ids:['gate'],translate:[0,0,-4],copy:{prefix:'far-'},requireClear:true}
const cmd=(w,op,extra={})=>dispatch(w,{op,expectedVersion:w.map.version,transform,...extra})
const routes=['gate','far-gate'].map(through=>({id:through,through}))
const changed=(id,width)=>[{id,set:{opening:{width}}}]

test('new metric components have independent boxes and share only read-only extent rigs',()=>{
  const w=createWorld(scene),base=w.map
  const p=cmd(w,'preview',{routes})
  assert.equal(w.map,base)
  assert.equal(w.history,null)
  assert.equal(p.group.clear,true)
  assert.equal(p.group.solidCount,3)
  assert.deepEqual(p.group.copy,{prefix:'far-',lamps:true,omittedLamps:0})
  assert.deepEqual(p.group.previousBounds,w.inspectElements(['gate']).bounds)
  assert.deepEqual(p.group.ids,['far-gate','far-strip'])
  assert.deepEqual(p.before.map(r=>r.pass),[true,false])
  assert.deepEqual(p.routes.map(r=>r.pass),[true,true])
  const edited=cmd(w,'edit',{routes})
  const copied=w.map
  assert.deepEqual(edited.group,p.group)
  assert.deepEqual(edited.added,['far-gate','far-strip'])
  assert.equal(copied.lamps.length,2)
  assert.equal(new Set(copied.boxes.map(b=>b.id)).size,copied.boxes.length)
  for(const [i,record] of base.elements.entries())assert.equal(copied.elements[i],record)
  for(const [i,instance] of base.instances.entries()){
    assert.equal(copied.instances[i],instance)
    if(i===0)continue
    const twin=copied.instances[i+4]
    assert.equal(twin.elementId,'far-'+instance.elementId)
    assert.equal(twin.rig,instance.rig)
    assert.notEqual(twin.position,instance.position)
    assert.equal(twin.position[2],instance.position[2]-4)
  }
  assert.throws(()=>w.editElements(changed('far-gate',.5),1,routes),/far-gate.*blocked/)
  assert.equal(w.map,copied)
  w.editElements(changed('far-gate',.5))
  assert.deepEqual(w.checkRoutes(routes).map(r=>r.pass),[true,false])
  assert.equal(w.map.instances[1].rig,base.instances[1].rig)
  assert.notEqual(w.map.instances[5].rig,w.map.instances[1].rig)
  assert.equal(w.map.lamps[0],base.lamps[0])
  assert.ok(Math.abs(w.map.lamps[1].position[0]-.45)<1e-8)
  const copy=w.map.elements[4]
  w.editElements(changed('gate',2))
  assert.equal(w.map.elements[4],copy)
  assert.equal(w.map.elements[3].opening.width,.5)
})

test('offline copy agrees with live state including clearance, required passages and rendered fields',()=>{
  const original=structuredClone(scene),w=createWorld(scene)
  const before=revise({scene,transform,routes,preview:true})
  const pre=cmd(w,'preview',{routes})
  assert.deepEqual(before.group,pre.group)
  assert.deepEqual(before.routes,pre.routes)
  assert.deepEqual(before.before,pre.before)
  const edited=revise({scene,transform,routes})
  const live=cmd(w,'edit',{routes})
  assert.deepEqual(live.group,edited.group)
  assert.deepEqual(edited.components,w.map.boxes)
  assert.deepEqual(edited.lamps,w.map.lamps)
  const restored=createWorld(JSON.parse(JSON.stringify(edited.scene)))
  assert.deepEqual(restored.map.elements,w.map.elements)
  assert.deepEqual(restored.checkRoutes(routes),live.routes)
  assert.deepEqual(scene,original)
})

test('overlap, occupied spawn, malformed requests and id collisions preserve the previous undo pair',()=>{
  const w=createWorld(scene)
  w.editElements(changed('gate',1.8))
  const prior=w.map
  const blocked={...transform,translate:[.1,0,0]}
  const check=cmd(w,'preview',{transform:blocked})
  assert.equal(check.pass,false)
  assert.ok(check.group.overlaps.some(b=>b.otherElementId==='gate'))
  assert.throws(()=>cmd(w,'edit',{transform:blocked}),/overlaps gate/)
  assert.throws(()=>cmd(w,'edit',{transform:{...transform,translate:[1.2,0,2]}}),/intersects actor/)
  const misplaced={copy:transform.copy,transform:{ids:['gate'],translate:[0,0,-4]}}
  assert.throws(()=>cmd(w,'edit',misplaced),/inside transform/)
  assert.throws(()=>revise({scene,...misplaced}),/inside transform/)
  assert.equal(w.map,prior)
  assert.equal(w.history,'undo')
  w.restoreElements('undo',1)
  assert.equal(w.map.elements[1].opening.width,1.5)
  cmd(w,'edit')
  const valid=w.map
  assert.throws(()=>cmd(w,'edit'),/duplicate id/)
  assert.equal(w.map,valid)
  w.restoreElements('undo',valid.version)
  assert.equal(w.map.elements.length,3)
  w.restoreElements('redo',w.map.version)
  assert.equal(w.map.elements[4],valid.elements[4])
})

test('rotated copies get fresh reference frames, while original recovery orientation survives capture',async()=>{
  const source={elements:[{...floor,center:[0,-.1,0],dimensions:[6,.2,6]}],
    player:{recovery:{below:-3,points:[{on:'floor',offset:[1,.25]}]}}}
  const w=createWorld(source)
  w.editElements({transform:{ids:['floor'],quarterTurns:1,pivot:[0,0,0]}})
  const original=w.map.elements[0]
  cmd(w,'edit',{transform:{...transform,ids:['floor'],quarterTurns:1,pivot:[0,0,0],translate:[8,0,0]}})
  assert.equal(w.map.elements[0],original)
  assert.equal(supportTurns(original),1)
  assert.equal(supportTurns(w.map.elements[1]),0)
  const pages=await capturePages(r=>dispatch(w,r),2)
  assert.deepEqual(pages[0].turns,[1,0])
  const copy=restoreScene(source,pages,2)
  assert.deepEqual(copy.scene.player.recovery.points,[{on:'floor',offset:[-.25,1]}])
  assert.deepEqual(source.player.recovery.points,[{on:'floor',offset:[1,.25]}])
})

test('component and lamp budgets reject whole groups before replacing the previous revision',()=>{
  const stairs=Array.from({length:16},(_,i)=>({id:'s'+i,center:[i*2,3,0],dimensions:[1,6,16],
    stairs:{count:64,axis:'z'}}))
  const map=createMap(stairs)
  const base=map.current
  assert.equal(base.instances.length,1024)
  for(const run of [map.preview,map.edit])
    assert.throws(()=>run({transform:{...transform,ids:['s0']}}),/too many components/)
  assert.equal(map.history,null)
  assert.equal(map.current,base)
  const room=createMap(scene.elements,{reservedLights:1})
  assert.throws(()=>room.edit({transform}),/too many lamps/)
  assert.equal(room.current.version,0)
  const after=room.edit({transform:{...transform,copy:{prefix:'far-',lamps:false}}})
  assert.equal(after.lamps.length,1)
  assert.equal(after.elements[4].emission,.6)
  assert.equal(after.elements[4].lamp,undefined)
})

test('the 31-member probe group copies without new emitters or changes to the first doorway',async()=>{
  const {config}=await loadProbe(),w=createWorld(config)
  const prior=w.map,first=w.inspectElements(['threshold'])
  const spec={ids:['threshold'],translate:[0,0,-2.4],copy:{prefix:'far-'},requireClear:true}
  assert.throws(()=>cmd(w,'edit',{transform:spec}),/too many lamps/)
  assert.equal(w.map,prior)
  const request={transform:{...spec,copy:{...spec.copy,lamps:false}},
    routes:['threshold','far-threshold'].map(through=>({id:through,through}))}
  const p=cmd(w,'preview',request)
  assert.equal(p.pass,true)
  assert.equal(p.group.copy.omittedLamps,2)
  assert.equal(p.added.length,31)
  assert.equal(p.group.solidCount,5)
  assert.deepEqual(p.group.previousBounds,first.bounds)
  const s=cmd(w,'edit',request)
  assert.deepEqual(s.group,p.group)
  assert.deepEqual(w.map.lamps,prior.lamps)
  for(const [i,item] of prior.instances.entries())assert.equal(w.map.instances[i],item)
  for(const clone of w.map.instances.slice(prior.instances.length)){
    const original=prior.instances.find(v=>v.elementId===clone.elementId.slice(4)&&v.component===clone.component)
    assert.equal(clone.rig,original.rig)
  }
  assert.deepEqual(w.inspectElements(['threshold']),first)
})

test('lazy extents follow copied attachments, history and independent changes of width',()=>{
  const w=createWorld(scene,{deferRigs:true})
  const checkLazy=()=>{
    for(const instance of w.map.instances){
      assert.equal(typeof Object.getOwnPropertyDescriptor(instance,'rig').get,'function')
      assert.ok(Object.isFrozen(instance.dimensions))
    }
  }
  cmd(w,'edit')
  checkLazy()
  const base=w.map
  for(let i=1;i<=4;i++){
    const source=base.instances[i],copy=base.instances[i+4]
    assert.equal(source.dimensions,copy.dimensions)
    assert.equal(source.rig,copy.rig)
  }
  w.editElements(changed('far-gate',.82))
  checkLazy()
  assert.notEqual(w.map.instances[5].rig,base.instances[1].rig)
  assert.equal(w.map.instances[8].rig,base.instances[4].rig)
  assert.notDeepEqual(w.map.instances[8].position,base.instances[8].position)
  w.restoreElements('undo',2)
  checkLazy()
  assert.equal(w.map.instances[5].rig,base.instances[1].rig)
})
