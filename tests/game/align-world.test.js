import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch,dispatchLive} from '../../engine/game/commands.js'
import {createMap} from '../../engine/game/map.js'
import {restoreScene,revise} from '../../engine/game/map-check.js'
import {capturePages} from '../../engine/game/capture.js'
import {loadProbe} from '../../engine/game/probe.js'

const json=v=>JSON.parse(JSON.stringify(v))
const floor={id:'deck',center:[0,-.1,-3],dimensions:[14,.2,16]}
const wall={id:'gate',center:[0,1.5,-4],dimensions:[8,3,.2],
  opening:{width:1.6,height:2.1,offset:.5}}
const beam={id:'beam',center:[.5,2.2,-4],dimensions:[1.6,.2,.3],solid:false,
  attach:{to:'gate',anchor:'openingTop',from:'bottom'}}
const stairs={id:'flight',center:[4,1,-1],dimensions:[3,2,6],stairs:{axis:'z',count:8,reverse:true}}
const scene={elements:[floor,beam,stairs,wall]}

test('inspection returns the available points of explicit IDs in input order without exposing internal arrays',()=>{
  const w=createWorld(scene),base=w.map
  const ids=['flight','gate','deck']
  const live=dispatch(w,{op:'inspect',ids,expectedVersion:0,anchors:true})
  const offline=revise({scene,inspect:ids,anchors:true})
  assert.deepEqual(live.group,offline.group)
  const {anchors}=live.group
  assert.deepEqual(anchors.map(e=>e.id),ids)
  assert.equal(live.group.count,4)
  assert.equal(live.group.ids.includes('beam'),true)
  const [s,g,d]=anchors.map(a=>a.points)
  assert.deepEqual(s.stairsStart,[4,0,2])
  assert.deepEqual(s.stairsEnd,[4,2,-4])
  assert.deepEqual(g.openingBase,[.5,0,-4])
  assert.deepEqual(g.openingTop,[.5,2.1,-4])
  assert.deepEqual(d.topMaxZ,[0,0,5])
  assert.deepEqual(d.minX,[-7,-.1,-3])
  assert.deepEqual(d.bottom,[0,-.2,-3])
  assert.equal(s.openingMin,undefined)
  assert.equal(d.stairsStart,undefined)
  assert.deepEqual(anchors.map(a=>Object.keys(a.points).length),[13,15,11])
  for(const a of anchors)for(const p of Object.values(a.points))p.fill(100)
  assert.deepEqual(w.inspectElements(ids,0,true),offline.group)
  assert.equal(w.inspectElements(ids).anchors,undefined)
  assert.equal(w.map,base)
  assert.equal(w.clock.tick,0)
  assert.equal(w.history,null)
})

test('anchor queries are bounded and reject a stale revision or malformed options',()=>{
  const ids=Array.from({length:33},(_,i)=>'a'+i+'x'.repeat(60))
  const map=createMap(ids.map((id,i)=>({...wall,id,center:[i,1.23456789012345,-3.14159265358979]})))
  const report=map.inspect(ids.slice(0,32),0,true)
  assert.equal(report.anchors.length,32)
  assert.ok(Buffer.byteLength(JSON.stringify(report))<64*1024)
  assert.equal(map.inspect(ids).count,33)
  assert.throws(()=>map.inspect(ids,0,true),/32/)
  assert.throws(()=>map.inspect([ids[0]],2,true),/stale/)
  for(const invalid of ['true',0,1,null,{},[]])
    assert.throws(()=>map.inspect([ids[0]],0,invalid),/boolean/)
  assert.throws(()=>revise({scene,anchors:true}),/inspect/)
})

test('misplaced align never turns a requested fit into an ordinary translation',async()=>{
  const w=createWorld(scene),base=w.map
  const bad={align:{from:{id:'beam'},to:{id:'gate'}},transform:{ids:['beam'],translate:[2,0,0]}}
  for(const op of ['edit','preview']){
    await assert.rejects(dispatchLive(w,{op,expectedVersion:0,...bad}),/align must be inside transform/)
    assert.throws(()=>revise({scene,preview:op==='preview',...bad}),/align must be inside transform/)
    assert.equal(w.map,base)
  }
})

test('a live probe copy binds its threshold to the original and keeps both chains after capture and offline revision',async()=>{
  const {config}=await loadProbe()
  const w=createWorld(config,{deferRigs:true})
  const point={id:'threshold',anchor:'openingBase'}
  const transform={ids:[point.id],copy:{prefix:'far-',lamps:false},align:{from:point,to:point,bind:true},
    translate:[0,0,-2.4],requireClear:true}
  const routes=[{id:'chain',via:[{through:'threshold'},{through:'far-threshold'}]}]
  const p=await dispatchLive(w,{op:'preview',expectedVersion:0,transform,routes})
  assert.ok(p.pass)
  const e=dispatch(w,{op:'edit',expectedVersion:0,transform,routes})
  const saved=revise(json({scene:config,transform,routes}))
  assert.deepEqual(e.group,p.group)
  assert.deepEqual(saved.group,p.group)
  assert.deepEqual(e.routes,p.routes)
  assert.equal(p.group.align.result.id,'far-threshold')
  assert.equal(p.group.align.bind,true)
  assert.equal(p.group.align.result.anchor,'openingBase')
  assert.equal(p.group.copy.omittedLamps,2)
  assert.equal(w.map.lamps.length,2)
  const pages=await capturePages(r=>json(dispatch(w,r)),1)
  const restored=restoreScene(config,pages,1)
  const copy=createWorld(restored.scene)
  const changes=[{id:'threshold',set:{opening:{offset:.4}}},{id:'far-threshold',set:{opening:{offset:-.3,width:2}}}]
  const a=w.editElements(changes,1,routes),b=copy.editElements(changes,0,routes)
  assert.deepEqual(a.elements,b.elements)
  assert.deepEqual(a.boxes,b.boxes)
  assert.deepEqual(copy.checkRoutes(routes),w.checkRoutes(routes))
  const [first,second]=copy.inspectElements(['threshold','far-threshold'],1,true).anchors
  assert.equal(first.points.openingBase[0],.4)
  assert.ok(Math.abs(second.points.openingBase[0]-.4)<1e-10)
  assert.ok(Math.abs(second.points.openingBase[2]+6.8)<1e-10)
  const far=copy.map.elements.find(v=>v.id==='far-threshold')
  assert.deepEqual(far.attach,{to:'threshold',anchor:'openingBase',from:'openingBase'})
  assert.equal(copy.inspectElements(['threshold']).count,62)
})

test('link propagation crosses slot compaction, stays atomic beyond the world bounds and never alters a vetoed sibling',()=>{
  const links=Array.from({length:100},(_,i)=>({id:'s'+i,center:[9900+i,.5,0],dimensions:[1,1,1],
    ...(i?{attach:{to:'s'+(i-1),anchor:'maxX',from:'minX'}}:{})}))
  const map=createMap([floor,...links.reverse(),beam,wall],{deferRigs:true})
  const before=map.current
  const compact=map.edit([{id:'deck',remove:true}])
  for(const [i,v] of compact.instances.entries())assert.equal(v,before.instances[i+1])
  const shift=x=>[{id:'s0',set:{center:[x,.5,0]}}]
  assert.throws(()=>map.preview(shift(9901.0001)),/s99.*center/)
  assert.throws(()=>map.edit(shift(9902)),/s99.*center/)
  assert.equal(map.current,compact)
  assert.equal(map.history,'undo')
  const last=map.edit(shift(9901))
  assert.equal(last.elements[0].center[0],10000)
  assert.equal(last.instances[0].position[0],10000)
  assert.equal(last.boxes[0].max[0],10000.5)
  assert.equal(last.elements[100],compact.elements[100])
  assert.equal(last.instances[100],compact.instances[100])
  assert.deepEqual(map.restore('undo',2).elements,compact.elements)
})

test('no rounded resize delta creates a floating gap between the stairs and the supported landing',()=>{
  const map=createMap([{...stairs,center:[0,.9,-2],dimensions:[3,1.8,4]},
    {...floor,center:[0,1.7,-7.5],dimensions:[4,.2,7],attach:{to:'flight',anchor:'stairsEnd',from:'topMaxZ'}}])
  const initial=map.current
  for(let i=0;i<200;i++){
    const current=map.edit([{id:'deck',set:{dimensions:i%2?[4,.2,7]:[4.5,.4,8]}}])
    assert.equal(current.boxes.at(-1).max[1],current.boxes.at(-2).max[1])
    assert.equal(current.boxes.at(-1).max[2],current.boxes.at(-2).min[2])
  }
  assert.deepEqual(map.current.elements,initial.elements)
})

test('aligning only the aperture X preserves separate depths and follows both later edits',()=>{
  const far={...wall,id:'far',center:[1.5,1.5,-7],opening:{...wall.opening,offset:-.25}}
  const w=createWorld({elements:[floor,wall,far]})
  const routes=[{id:'via',via:[{through:'gate'},{through:'far'}]}]
  const transform={ids:['far'],requireClear:true,align:{from:{id:'far',anchor:'openingBase'},
    to:{id:'gate',anchor:'openingBase'},axes:'x',bind:true}}
  const p=dispatch(w,{op:'preview',transform,expectedVersion:0,routes})
  assert.equal(p.pass,true)
  assert.deepEqual(p.group.align.translate,[-.75,0,0])
  assert.deepEqual(p.group.align.result.point,[.5,0,-7])
  w.editElements({transform},0,routes)
  const verify=(x,z)=>{
    const [a,b]=w.inspectElements(['gate','far'],w.map.version,true).anchors
    assert.deepEqual(a.points.openingBase,[x,0,z])
    assert.deepEqual(b.points.openingBase,[x,0,-7])
  }
  verify(.5,-4)
  w.editElements([{id:'gate',set:{center:[.5,1.5,-3],opening:{offset:.25}}},
    {id:'far',set:{opening:{offset:.5}}}],1,routes)
  verify(.75,-3)
  assert.equal(w.map.elements[2].attach.axes,'x')
  assert.equal(w.map.elements[2].center[0],.25)
  w.restoreElements('undo',2,routes)
  verify(.5,-4)
})

test('internal axis selection rotates with the assembly and only follows the chosen coordinates',()=>{
  const source={id:'a',center:[-10,1,1],dimensions:[3,2,1]}
  const target={id:'b',center:[2,4,5],dimensions:[2,2,2]}
  for(const [axes,rotated] of Object.entries({x:'z',y:'y',z:'x',xy:'yz',xz:'xz',yz:'xy',xyz:'xyz'})){
    const map=createMap([source,target])
    const shift=[.25,.5,-.75]
    const joined=map.edit({transform:{ids:['a'],translate:shift,
      align:{from:{id:'a'},to:{id:'b'},axes,bind:true}}})
    const first=joined.elements[0]
    assert.deepEqual(first.center,shift.map((v,k)=>v+(axes.includes('xyz'[k])?target:source).center[k]))
    const turn=map.edit({transform:{ids:['b'],quarterTurns:-1,pivot:[0,0,0],copy:{prefix:'clone-'}}})
    const child=turn.elements[2],parent=turn.elements[3]
    assert.deepEqual(child.attach,{to:'clone-b',anchor:'center',from:'center',axes:rotated})
    const move=map.edit([{id:'clone-b',set:{center:parent.center.map(v=>v+3)}}])
    assert.deepEqual(move.elements[2].center,child.center.map((v,k)=>v+(rotated.includes('xyz'[k])?3:0)))
    assert.equal(move.elements[0],first)
  }
})

test('unsupported axis filters are rejected before publishing either a link or a fit',()=>{
  for(const dimension of [2,3]){
    const map=createMap([wall,floor],{dimension})
    const initial=map.current
    for(const axes of [0,null,['x'],true,'','zx','xx','XY','xyz ',...(dimension===2?['z','xz','yz','xyz']:[])]){
      const align={from:{id:'gate'},to:{id:'deck'},axes}
      assert.throws(()=>map.edit({transform:{ids:['gate'],align}}),/axes/)
      assert.throws(()=>map.edit([{id:'gate',set:{attach:{to:'deck',axes}}}]),/axes/)
      assert.equal(map.current,initial)
      assert.equal(map.history,null)
    }
  }
})
