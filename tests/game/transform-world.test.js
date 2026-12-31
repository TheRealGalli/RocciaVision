import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'

const dt=1/120
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' vs '+b)
const turn=(ids,translate=[0,0,0],pivot=[0,0,0])=>({ids,quarterTurns:1,pivot,translate})
const history=(w,op,expectedVersion)=>dispatch(w,{op,expectedVersion})
const recovery=point=>({below:-2,points:[point]})

// Only the public event and final motor position count. A stale copy of the
// recovery table is visible here even when the map and its undo look correct.
function fall(w){
  for(const a of w.actors)a.motor.position[1]=-5
  w.advance(dt)
  return w.actors.map(a=>{
    const e=w.events.find(e=>e.type==='recover'&&e.actor===a.id)
    assert.ok(e)
    assert.deepEqual(e.position,a.motor.position)
    assert.ok(a.motor.grounded)
    return e.position
  })
}

test('rotated attachment and XZ recovery offset survive preview, commit, undo and redo',()=>{
  const config={
    elements:[
      {id:'root',center:[4,-.1,3],dimensions:[4,.2,2]},
      {id:'deck',center:[4,-.1,7],dimensions:[4,.2,2],attach:{to:'root'}}
    ],
    player:{position:[4,0,3],recovery:recovery({on:'deck',offset:[1,.25]})},
    actors:[{position:[3,0,3],recovery:recovery({on:'root',offset:[-1,-.25]})}]
  }
  const original=structuredClone(config),w=createWorld(config)
  // About (1,2), then translate (+13,+1,-1): (x,y,z) -> (16-z,y+1,x).
  const transform=turn(['root'],[13,1,-1],[1,0,2])
  const prior=[[5,0,7.25],[3,0,2.75]],after=[[8.75,1,5],[13.25,1,3]]
  const preview=dispatch(w,{op:'preview',expectedVersion:0,transform})
  assert.equal(preview.proposedVersion,1)
  assert.equal(w.map.version,0)
  assert.equal(w.history,null)
  const deck=preview.changed.find(o=>o.id==='deck')
  assert.deepEqual(deck.center,[9,.9,4])
  assert.deepEqual(deck.dimensions,[2,.2,4])
  assert.deepEqual(fall(w),prior)
  const edit=dispatch(w,{op:'edit',expectedVersion:0,transform})
  assert.deepEqual(edit.changed,preview.changed)
  assert.deepEqual(fall(w),after)
  assert.equal(history(w,'undo',1).version,2)
  assert.deepEqual(fall(w),prior)
  assert.equal(history(w,'redo',2).version,3)
  assert.deepEqual(fall(w),after)
  assert.deepEqual(config,original)
})

test('absolute recovery stays in world metres on a moved and turned floor',()=>{
  const w=createWorld({
    elements:[{id:'floor',center:[0,-.1,0],dimensions:[8,.2,8]}],
    player:{recovery:recovery([1,0,-1])},
    actors:[{position:[-2,0,0],recovery:recovery({on:'floor',offset:[-2,1.25]})}]
  })
  dispatch(w,{op:'edit',expectedVersion:0,transform:turn(['floor'],[1,0,1])})
  assert.deepEqual(fall(w),[[1,0,-1],[-.25,0,-1]])
  history(w,'undo',1)
  assert.deepEqual(fall(w),[[1,0,-1],[-2,0,1.25]])
})

test('blocked route and actor overlap veto the whole transform including recovery',()=>{
  const w=createWorld({
    elements:[
      {id:'floor',center:[0,-.1,0],dimensions:[8,.2,8]},
      {id:'bar',center:[0,1,2],dimensions:[.2,2,2]}
    ],
    requiredRoutes:[{id:'clearway',points:[[2,0,1],[2,0,-1]]}],
    player:{position:[-2,0,0],recovery:recovery({on:'floor',offset:[1,.5]})}
  })
  const before=w.map,ids=['floor','bar'],transform=turn(ids,[4,0,0])
  const preview=dispatch(w,{op:'preview',expectedVersion:0,transform})
  assert.equal(preview.before[0].pass,true)
  assert.equal(preview.routes[0].elementId,'bar')
  assert.equal(preview.pass,false)
  assert.throws(()=>dispatch(w,{op:'edit',expectedVersion:0,transform}),/clearway.*blocked/)
  assert.throws(()=>dispatch(w,{op:'edit',expectedVersion:0,transform:turn(ids)}),/intersects actor/)
  assert.equal(w.map,before)
  assert.equal(w.history,null)
  assert.equal(w.clock.tick,0)
  assert.deepEqual(fall(w),[[1,0,.5]])
})

test('quarter turn aligns the through route with the ray and the new jamb',()=>{
  const w=createWorld({
    boxes:[{min:[-10,-1,-10],max:[10,0,10]}],
    elements:[{id:'door',center:[0,1.5,-4],dimensions:[6,3,.2],
      opening:{width:1,height:2.2,offset:.75}}]
  })
  const request={op:'preview',expectedVersion:0,transform:turn(['door'],[1,0,2]),
    routes:[{id:'entry',through:'door'}]}
  const preview=dispatch(w,request)
  assert.equal(preview.pass,true)
  const prior=preview.before[0],route=preview.routes[0]
  assert.ok(prior.from[2]>prior.to[2])
  assert.equal(prior.from[0],.75)
  assert.ok(route.from[0]<route.to[0])
  close((route.from[0]+route.to[0])/2,5)
  close(route.from[2],2.75)
  close(route.to[2],2.75)
  const result=dispatch(w,{...request,op:'edit'})
  assert.deepEqual(result.routes,preview.routes)
  const ray=z=>({from:[route.from[0],1.5,z],to:[route.to[0],1.5,z],solidsOnly:true})
  const [opening,jamb]=dispatch(w,{op:'trace',expectedVersion:1,rays:[ray(2.75),ray(1.75)]}).rays
  assert.equal(opening.type,'clear')
  assert.equal(jamb.type,'solid')
  assert.equal(jamb.elementId,'door')
  close(jamb.point[0],4.9)
  assert.equal(w.clock.tick,0)
})

test('XY transform translates an attached recovery point while retaining the actor plane',()=>{
  const w=createWorld({
    dimension:2,elements:[{id:'floor',center:[0,-.1,4],dimensions:[6,.2,6]}],
    player:{position:[-4,0,4],recovery:recovery({on:'floor',offset:[1,0]})}
  })
  const ids=['floor'],transform={ids,translate:[2,1,0]}
  const before=w.map
  for(const op of ['preview','edit']){
    // The displaced floor would still intersect the XY plane: the transform
    // itself must be rejected, independently of support or collider tests.
    for(const invalid of [{ids,translate:[0,0,.25]},turn(ids,[0,0,0],[0,0,4])]){
      assert.throws(()=>dispatch(w,{op,expectedVersion:0,transform:invalid}))
      assert.equal(w.map,before)
    }
  }
  assert.equal(dispatch(w,{op:'edit',expectedVersion:0,transform}).version,1)
  assert.deepEqual(fall(w),[[3,1,4]])
  history(w,'undo',1)
  assert.deepEqual(fall(w),[[1,0,4]])
})

test('offset tracks successive turns of symmetric geometry, then resets on replacement',()=>{
  const slab={center:[0,-.1,0],dimensions:[6,.2,6]}
  const w=createWorld({elements:[{id:'pad',...slab}],
    boxes:[{min:[8,-1,-1],max:[12,0,1]}],
    player:{recovery:{below:-2,points:[{on:'pad',offset:[1,.25]},[10,0,0]]}}})
  const transform=turn(['pad'])
  const positions=[[-.25,0,1],[-1,0,-.25],[.25,0,-1],[1,0,.25]]
  for(const [expectedVersion,position] of positions.entries()){
    dispatch(w,{op:'edit',expectedVersion,transform})
    assert.deepEqual(fall(w),[position])
  }
  history(w,'undo',4)
  assert.deepEqual(fall(w),[positions[2]])
  dispatch(w,{op:'edit',expectedVersion:5,changes:[{id:'pad',set:{size:4}}]})
  assert.deepEqual(fall(w),[positions[2]])
  dispatch(w,{op:'edit',expectedVersion:6,changes:[{id:'pad',remove:true}]})
  assert.deepEqual(fall(w),[[10,0,0]])
  dispatch(w,{op:'edit',expectedVersion:7,changes:[{id:'pad',add:slab}]})
  assert.deepEqual(fall(w),[positions[3]])
})

test('transform cannot bypass revision or mix with explicit edits and history',()=>{
  const w=createWorld({elements:[{id:'pad',center:[0,-.1,0],dimensions:[4,.2,4]}]})
  const transform=turn(['pad'])
  dispatch(w,{op:'edit',expectedVersion:0,transform})
  const saved=w.map
  for(const bad of [
    {op:'edit',expectedVersion:0},{op:'preview'},{op:'undo',expectedVersion:1},
    {op:'edit',expectedVersion:1,changes:[{id:'pad',set:{size:4}}]}
  ]){
    assert.throws(()=>dispatch(w,{...bad,transform}))
    assert.equal(w.map,saved)
    assert.equal(w.history,'undo')
  }
})
