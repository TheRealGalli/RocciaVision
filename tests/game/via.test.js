import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {loadProbe} from '../../engine/game/probe.js'
import {dispatch} from '../../engine/game/commands.js'

const floor={id:'floor',center:[0,-.1,-4],dimensions:[14,.2,16]}
const door={id:'door',center:[0,1.5,-4],dimensions:[8,3,.2],opening:{width:1,height:2}}
const scene={elements:[floor,door]}
const ref={through:'door'}
const via=[[0,0,0],ref,[0,0,-6]]
const change=[{id:'door',set:{size:4}}]

test('a via accepts exactly 2..32 expanded points with one shared time budget',()=>{
  const w=createWorld(scene)
  const list=Array.from({length:16},(_,i)=>({...ref,reverse:!!(i%2)}))
  const [many,single,regular]=w.checkRoutes([{id:'many',via:list},{id:'one',via:[ref]},{id:'regular',...ref}])
  assert.equal(many.pass,true)
  assert.equal(many.pointCount,32)
  assert.equal(many.segment,30)
  assert.deepEqual([many.viaFrom,many.viaTo],[15,15])
  assert.deepEqual(many.from,many.to)
  assert.equal(single.ticks,regular.ticks)
  assert.deepEqual(single.position,regular.position)
  assert.equal(regular.viaFrom,undefined)
  const slow=createWorld({...scene,player:{motor:{maxSpeed:.5}}})
  assert.equal(slow.checkRoutes([{id:'single',via:[ref]}])[0].pass,true)
  const [long]=slow.checkRoutes([{id:'long',via:list}])
  assert.equal(long.reason,'timeout')
  assert.equal(long.ticks,2400)
  assert.ok(long.segment>0&&long.segment<30)
})

test('malformed paths never consume a revision or damage history',()=>{
  const w=createWorld(scene)
  w.editElements(change)
  const map=w.map
  const p=[0,0,-1]
  const bad=[null,false,[],[p],new Array(2),[ref,null],[{}],[{through:'door',stairs:'flight'}],
    [{through:'door',reverse:0}],[{through:'door',actor:1}],[{through:2}],[{stairs:'a b'}],
    [ref,[0,0]],[p,[Infinity,0,0]],[p,[0,20001,0]],[p,[0,0,NaN]],
    [{via:[p,p]}],Array(33).fill(p),Array(17).fill(ref),[...Array(16).fill(ref),p]]
  for(const spec of [...bad.map(via=>({via})),...['points','through','stairs'].map(k=>({via,[k]:k==='points'?[p,p]:'door'}))]){
    for(const op of ['edit','preview','undo']){
      assert.throws(()=>dispatch(w,{op,expectedVersion:1,changes:op==='undo'?undefined:change,
        routes:[{id:'bad',...spec}]}),/routes:/)
      assert.equal(w.map,map)
      assert.equal(w.history,'undo')
    }
  }
  w.restoreElements('undo',1)
  assert.equal(w.map.elements[1].size,2)
  const xy=createWorld({dimension:2,elements:[floor]})
  for(const path of [[ref],[[0,0,0],[1,0,1]]])
    assert.throws(()=>xy.checkRoutes([{id:'xy',via:path}]),/routes:/)
})

test('resolved diagnostics are independent across caller mutation and movement of legacy solids',()=>{
  const requiredRoutes=[{id:'walk',via:structuredClone(via)}]
  const obstacle={id:100,min:[2,0,-5.22],max:[3,3,-5.12]}
  const w=createWorld({...scene,requiredRoutes,boxes:[obstacle]})
  const preview=()=>w.previewElements(change,0)
  const expected=preview().before[0]
  assert.equal(expected.pass,true)
  assert.deepEqual([expected.viaFrom,expected.viaTo],[1,2])
  assert.equal(expected.pointCount,4)
  requiredRoutes[0].via[1].through='missing'
  requiredRoutes[0].via.at(-1)[0]=9
  for(const r of [...preview().before,...preview().routes])
    for(const k of ['segmentFrom','segmentTo','from','to','position'])r[k].fill(42)
  assert.deepEqual(preview().before,[expected])
  assert.deepEqual(preview().routes,[expected])
  obstacle.min[0]=-.2
  const result=preview()
  for(const r of [result.before[0],result.routes[0]]){
    assert.equal(r.reason,'blocked')
    assert.equal(r.box,100)
    assert.equal(r.segment,2)
    assert.deepEqual(r.segmentTo,[0,0,-6])
  }
  assert.throws(()=>w.editElements(change),/blocked.*via\[1\].*via\[2\]/)
  obstacle.min[0]=2
  w.editElements(change)
  assert.deepEqual(w.checkRoutes(),[expected])
})

test('a missing or invalid reference reports the original index, without starting the motor',()=>{
  const w=createWorld({...scene,elements:[floor,door,{...door,id:'paint',solid:false}]})
  const list=[{through:'none'},{through:'floor'},{stairs:'door'},{through:'paint'}]
  for(const reverse of [true,false]){
    const results=w.checkRoutes(list.map((entry,i)=>({id:'r'+i,via:[...via,entry,[0,0,-7]],reverse})))
    assert.deepEqual(results.map(r=>r.reason),['missing','no-opening','no-stairs','not-solid'])
    for(const r of results){
      assert.deepEqual([r.viaFrom,r.viaTo],[3,3])
      assert.equal(r.segment,reverse?1:4)
      assert.equal(r.ticks,0)
      assert.equal(r.position,null)
    }
  }
})

test('technical probe rejects a partition between two separately valid openings',async()=>{
  const w=createWorld((await loadProbe()).config)
  const gates=['threshold','far-threshold'].map(through=>({through}))
  const routes=[...gates.map(g=>({id:g.through,...g})),{id:'both',via:gates},{id:'back',via:gates,reverse:true}]
  w.editElements({transform:{ids:['threshold'],translate:[0,0,-2.4],copy:{prefix:'far-',lamps:false}}},0,routes)
  const changes=[{id:'between',add:{center:[0,1.1,-5.6],dimensions:[5,2.2,.1]}}]
  const current=w.map
  const p=w.previewElements(changes,1,routes)
  assert.ok(p.before.every(r=>r.pass))
  assert.deepEqual(p.routes.map(r=>r.pass),[true,true,false,false])
  for(const [i,r] of p.routes.slice(-2).entries()){
    assert.equal(r.elementId,'between')
    assert.equal(r.segment,1)
    assert.deepEqual([r.viaFrom,r.viaTo],[i,1-i])
    assert.deepEqual(r.segmentFrom,i?p.before[1].from:p.before[0].to)
    assert.deepEqual(r.segmentTo,i?p.before[0].to:p.before[1].from)
  }
  assert.throws(()=>w.editElements(changes,1,routes),/both.*blocked.*between/)
  assert.equal(w.map,current)
  w.editElements(changes,1,routes.slice(0,2))
  assert.deepEqual(w.checkRoutes(routes),p.routes)
})
