import test from 'node:test'
import assert from 'node:assert/strict'
import {createMap,supportTurns,isMetricInstance} from '../../engine/game/map.js'
import {createWorld} from '../../engine/game/world.js'
import {dispatch,dispatchLive} from '../../engine/game/commands.js'
import {revise} from '../../engine/game/map-check.js'
import {serveGame} from '../../engine/game/host.js'

const elements=[
  {id:'base',center:[0,-.125,0],dimensions:[14,.25,20]},
  {id:'gate',center:[0,1.5,-4],dimensions:[6,3,.2],opening:{width:2,height:2.1}}
]
const scene={elements,historyDepth:4}
const width=value=>[{id:'gate',set:{opening:{width:value}}}]
const routes=[{id:'door',through:'gate'}]
const call=(w,op,args={})=>dispatch(w,{op,expectedVersion:w.map.version,...args})

test('depth is bounded, checked before hosting, retained by offline revisions and defaults to one',async()=>{
  for(const historyDepth of [null,0,1.5,17,'2',false,[],NaN]){
    const invalid={historyDepth,elements}
    assert.throws(()=>createMap(elements,{historyDepth}),/historyDepth/)
    assert.throws(()=>createWorld(invalid),/historyDepth/)
    assert.throws(()=>revise({scene:invalid}),/historyDepth/)
    await assert.rejects(serveGame('.',invalid,{live:true}),/historyDepth/)
  }
  assert.equal(revise({scene,changes:width(1)}).scene.historyDepth,4)
  assert.throws(()=>revise({scene,restore:'undo'}),/live/)
  const m=createMap(elements)
  m.edit(width(1))
  const s=m.edit(width(2))
  assert.deepEqual(m.historyCounts,{undo:1,redo:0})
  assert.equal(m.restore('undo',2).version,3)
  assert.throws(()=>m.restore('undo',3),/unavailable/)
  assert.equal(m.restore('redo',3).instances,s.instances)
  assert.equal(m.history,'undo')
})

test('preview, stale version and rejected branches leave the entire history available',async()=>{
  const w=createWorld(scene)
  for(const value of [1,.4,3,4,5])call(w,'edit',{changes:width(value)})
  const undo=call(w,'undo',{steps:2})
  assert.equal(undo.version,6)
  assert.equal(undo.changed[0].opening.width,3)
  assert.deepEqual(undo.historyCounts,{undo:2,redo:2})
  assert.equal(undo.history,'redo')
  undo.historyCounts.redo=30
  const saved=w.map
  const peek={op:'preview',expectedVersion:6,restore:'undo',routes}
  const bad=await dispatchLive(w,peek)
  assert.equal(bad.pass,false)
  assert.equal(bad.before[0].pass,true)
  assert.equal(bad.proposedVersion,7)
  const peek2=await dispatchLive(w,{...peek,steps:2})
  assert.equal(peek2.pass,true)
  assert.equal(peek2.changed[0].opening.width,1)
  assert.equal(call(w,'preview',{restore:'redo',steps:2}).changed[0].opening.width,5)
  assert.throws(()=>call(w,'undo',{routes}),/blocked/)
  assert.throws(()=>call(w,'redo',{steps:2,expectedVersion:5}),/stale/)
  assert.throws(()=>call(w,'edit',{changes:width(7)}),/opening/)
  assert.throws(()=>call(w,'edit',{changes:width(.1),routes}),/blocked/)
  assert.equal(call(w,'preview',{changes:width(3.5)}).proposedVersion,7)
  assert.equal(w.map,saved)
  assert.deepEqual(w.historyCounts,{undo:2,redo:2})
  const back=call(w,'undo',{steps:2,routes})
  assert.deepEqual(back.changed,peek2.changed)
  assert.deepEqual(back.historyCounts,{undo:0,redo:4})
  assert.equal(back.version,7)
  assert.equal(call(w,'redo',{steps:4,routes}).version,8)
  call(w,'undo',{steps:3})
  call(w,'edit',{changes:width(3.5)})
  assert.throws(()=>call(w,'redo'),/unavailable/)
  assert.deepEqual(w.historyCounts,{undo:2,redo:0})
  assert.equal(call(w,'undo',{steps:2}).changed[0].opening.width,1)
})

test('invalid selectors and mixed edits cannot consume history in sync or live commands',async()=>{
  const w=createWorld(scene)
  call(w,'edit',{changes:width(2.5)})
  const saved=w.map
  for(const fields of [
    ...[0,-1,'1',true,1.25,2,17,null].flatMap(steps=>[{op:'undo',steps},{op:'preview',restore:'undo',steps}]),
    {op:'preview',restore:'redo'},{op:'preview',restore:'x'},{op:'preview',restore:'undo',changes:width(2)},
    {op:'edit',restore:'undo',changes:width(1)},{op:'edit',changes:width(1),steps:1},
    {op:'undo',restore:'undo'},{op:'undo',preview:true},{op:'undo',changes:[]},
    {op:'undo',copy:{prefix:'x'}},{op:'undo',transform:{ids:['base'],quarterTurns:1}}
  ]){
    const request={...fields,expectedVersion:1}
    assert.throws(()=>dispatch(w,request))
    await assert.rejects(dispatchLive(w,request))
    assert.equal(w.map,saved)
    assert.deepEqual(w.historyCounts,{undo:1,redo:0})
  }
})

test('a jump across an occupied position only validates and publishes the destination',()=>{
  const w=createWorld(scene)
  const wall=x=>[{id:'gate',set:{opening:null,center:[x,1.5,0]}}]
  call(w,'edit',{changes:wall(6)})
  call(w,'edit',{changes:wall(-6)})
  w.player.motor.position[0]=6
  w.advance(1/120)
  const foot=w.player.motor.position.slice()
  assert.throws(()=>call(w,'undo'),/intersects actor/)
  assert.equal(call(w,'undo',{steps:2}).version,3)
  assert.deepEqual(w.historyCounts,{undo:0,redo:2})
  assert.throws(()=>call(w,'redo'),/intersects actor/)
  assert.equal(call(w,'redo',{steps:2}).version,4)
  assert.deepEqual(w.player.motor.position,foot)
  assert.ok(w.player.motor.grounded)
  assert.equal(w.clock.tick,1)
})

test('reentrant, async and throwing reviewers cannot consume compact entries',()=>{
  const m=createMap(elements,{historyDepth:3})
  m.edit(width(1));m.edit(width(3));m.edit(width(4))
  const saved=m.current
  const check=fn=>m.restore('undo',3,fn,3)
  assert.throws(()=>check(()=>m.edit(width(5))),/reentrant/)
  assert.throws(()=>check(()=>m.restore('undo',3)),/reentrant/)
  assert.throws(()=>check(async()=>{}),/synchronous/)
  assert.throws(()=>check(()=>{throw Error('refused')}),/refused/)
  assert.throws(()=>m.preview({restore:'undo',steps:2},3,()=>m.restore('undo',3)),/reentrant/)
  assert.equal(m.current,saved)
  assert.deepEqual(m.historyCounts,{undo:3,redo:0})
  const seen=[]
  m.preview({restore:'undo',steps:3},3,(_,ctx)=>seen.push(ctx.preview))
  assert.equal(check((_,ctx)=>seen.push(ctx.preview)).elements[1].opening.width,2)
  assert.deepEqual(seen,[true,false])
})

test('compact states preserve recovery headings across changes, reload and name reuse',()=>{
  const source={...scene,player:{position:[0,0,2],recovery:{below:-2,points:[{on:'base',offset:[1,2]}]}}}
  const w=createWorld(source)
  for(let turn=0;turn<4;turn++)call(w,'edit',{transform:{ids:['base'],quarterTurns:1,pivot:[0,0,0]}})
  call(w,'undo',{steps:3})
  assert.equal(supportTurns(w.map.elements[0]),1)
  const {capture}=call(w,'capture')
  assert.deepEqual(capture.turns,[1,0])
  const restored=revise({scene:source,capture:[capture],expectedVersion:5})
  const fresh=createWorld(restored.scene)
  assert.equal(restored.scene.historyDepth,4)
  assert.deepEqual(fresh.historyCounts,{undo:0,redo:0})
  for(const world of [w,fresh]){
    world.player.motor.position[1]=-5
    world.advance(1/120)
    assert.deepEqual(world.player.motor.position,[-2,0,1])
  }
  const m=createMap(elements,{historyDepth:4})
  m.edit({transform:{ids:['base'],quarterTurns:1,pivot:[0,0,0]}})
  m.edit([{id:'base',remove:true}])
  m.edit([{id:'base',add:{center:[0,-.125,0],dimensions:[4,.25,4]}}])
  m.edit(width(3))
  assert.equal(supportTurns(m.restore('undo',4,undefined,3).elements[0]),1)
  assert.equal(supportTurns(m.restore('redo',5,undefined,2).elements[1]),0)
})

// Independent reference timeline in plain numbers, with random jumps,
// invalid operations, preview and branches. One new version per publication.
test('bounded history agrees with 4,800 operations on a reference timeline',()=>{
  let seed=501
  const random=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)>>>8)%n
  for(const depth of [1,2,5,16]){
    const m=createMap(elements,{historyDepth:depth,deferRigs:depth%2===0})
    const line=[2]
    let cursor=0,v=0
    for(let i=0;i<1200;i++){
      const choice=random(10)
      if(choice<4){
        const value=.5+random(501)*.01
        m.edit(width(value),v++)
        line.length=++cursor
        line.push(value)
        if(cursor>depth){line.shift();cursor--}
      }else{
        const op=choice%2?'undo':'redo'
        const available=op==='undo'?cursor:line.length-1-cursor
        const steps=1+random(Math.max(1,available)+Number(choice===9))
        const next=cursor+(op==='undo'?-steps:steps)
        if(steps>available)assert.throws(()=>m.restore(op,v,undefined,steps))
        else if(choice===4||choice===5){
          assert.equal(m.preview({restore:op,steps},v).elements[1].opening.width,line[next])
        }else{
          m.restore(op,v++,undefined,steps)
          cursor=next
        }
      }
      assert.equal(m.current.elements[1].opening.width,line[cursor])
      assert.equal(m.current.version,v)
      assert.deepEqual(m.historyCounts,{undo:cursor,redo:line.length-1-cursor})
    }
  }
})

test('restoring material changes on a stair preserves the interpolated eye at every phase',()=>{
  const flight={id:'flight',center:[1.92,1.2,0],dimensions:[3.84,2.4,2],stairs:{count:12}}
  const base={id:'base',center:[-2,-.1,0],dimensions:[4,.2,2]}
  const w=createWorld({historyDepth:4,elements:[base,flight],poseInterpolation:true,
    player:{position:[-1,0,0]},comfort:{stepSmooth:.09,intensity:0}})
  for(const emission of [1,2,3])call(w,'edit',{changes:[{id:'flight',set:{emission}}]})
  for(let i=0;i<80&&!w.player.motor.stepped;i++)w.advance(1/120,()=>({x:1}))
  assert.ok(w.player.motor.stepped)
  const sample=()=>[0,.25,.5,.75,1].map(t=>w.frame(t).camera.position.slice())
  const before=sample(),ground=w.player.motor.groundId
  assert.ok(before.at(-1)[1]<w.player.motor.position[1]+w.player.motor.height*.88)
  for(const op of ['undo','redo']){
    call(w,op,{steps:3})
    assert.deepEqual(sample(),before)
    assert.equal(w.player.motor.groundId,ground)
  }
})

test('only actual compiled instances take the native path after compaction and slot reuse',()=>{
  for(const deferRigs of [true,false]){
    const m=createMap(elements,{historyDepth:4,deferRigs})
    const original=m.current.boxes[1].id
    m.edit([{id:'gate',remove:true}])
    const {id,...gate}=elements[1]
    m.edit([{id:'other',add:{...gate,center:[0,1.5,-8]}},{id,add:gate}])
    const replacement=m.current.boxes.at(-3).id
    assert.notEqual(original,replacement)
    for(const [op,slot] of [['undo',original],['redo',replacement]]){
      const s=m.restore(op,m.current.version,undefined,2)
      const native=s.instances.at(-3)
      assert.equal(s.boxes.at(-3).id,slot)
      assert.equal(s.boxes.at(-3).elementId,id)
      assert.ok(Object.isFrozen(native)&&isMetricInstance(native))
      for(const value of [null,undefined,0,{},Object.create(native),{...native},new Proxy(native,{})])
        assert.equal(isMetricInstance(value),false)
      assert.throws(()=>new native.constructor(),/compiled/)
      assert.equal(new Set(s.boxes.map(b=>b.id)).size,s.boxes.length)
    }
  }
})

test('prior vectors can be shared but user edits cannot mutate current or saved geometry',()=>{
  const m=createMap(elements,{historyDepth:3})
  const ref=m.current.elements[0]
  const supplied=[1,-.125,0]
  const first=m.edit([{id:'base',set:{center:supplied}}]).elements[0]
  assert.equal(first.dimensions,ref.dimensions)
  assert.equal(first.tint,ref.tint)
  supplied[0]=NaN
  assert.equal(first.center[0],1)
  assert.notEqual(first.center,supplied)
  assert.ok(Object.isFrozen(first.center))
  const alternate=[2,-.125,0]
  alternate[Symbol.iterator]=function*(){yield NaN;yield 0;yield 0}
  m.edit([{id:'base',set:{center:alternate}}])
  assert.deepEqual(m.current.elements[0].center,[2,-.125,0])
  m.edit(width(4))
  assert.equal(m.restore('undo',3,undefined,2).elements[0],first)
  assert.equal(m.restore('undo',4).elements[0],ref)
})
