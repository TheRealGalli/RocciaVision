import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {revise} from '../../engine/game/map-check.js'

const json=x=>JSON.parse(JSON.stringify(x))
const offline=request=>json(revise(json(request)))
const send=(w,op,args={})=>json(dispatch(w,json({op,expectedVersion:w.map.version,...args})))
const source={
  boxes:[{min:[-6,-.2,-6],max:[10,0,8]}],
  player:{position:[-2,0,0]},
  elements:[{id:'gate',center:[0,1.5,0],dimensions:[.2,3,4],
    opening:{axis:'z',width:1.2,height:2.2}}]
}
function copy(rotated=false){
  return {ids:['gate'],copy:{prefix:'east-'},requireClear:true,
    ...(rotated?{pivot:[0,0,0],quarterTurns:1,translate:[3,0,3]}:{translate:[4,0,0]})}
}
function trips(rotated=false){
  const via=[[-2,0,0],{through:'gate'},{through:'east-gate',reverse:rotated},
    rotated?[3,0,5]:[6,0,0]]
  return [{id:'out',via},{id:'back',via,reverse:true}]
}
function guarded(){
  const requiredRoutes=trips()
  const {scene}=offline({scene:source,transform:copy(),routes:requiredRoutes})
  return {...scene,requiredRoutes}
}

// Independent point itinerary. The second gate turns around Y in the
// corner layout. Its local reverse makes the exit face positive Z.
function comparePoints(w,results,rotated=false,shift=0){
  const d=.1+w.player.motor.radius+.25
  const points=[[-2,0,0],[-d,0,shift],[d,0,shift],...(rotated?
    [[3,0,3-d],[3,0,3+d],[3,0,5]]:[[4-d,0,shift],[4+d,0,shift],[6,0,0]])]
  const explicit=send(w,'walk',{routes:[{id:'forward',points},{id:'return',points,reverse:true}]}).routes.slice(-2)
  assert.equal(results.length,2)
  for(const [i,r] of results.entries()){
    const expected=explicit[i]
    assert.equal(r.pass,true)
    for(const key of ['from','to','ticks','segment','position','reason'])assert.deepEqual(r[key],expected[key])
    assert.equal(r.segment,4)
    assert.equal(r.pointCount,6)
    assert.deepEqual(r.segmentFrom,points[i?1:4])
    assert.deepEqual(r.segmentTo,points[i?0:5])
    assert.deepEqual([r.viaFrom,r.viaTo],i?[1,0]:[2,3])
  }
}

for(const rotated of [false,true])test('JSON and live preview resolve a '+(rotated?'rotated':'translated')+' gate copy in both directions',()=>{
  const scene=json(source),w=createWorld(scene),before=w.map
  const transform=copy(rotated),routes=trips(rotated)
  const request={scene,transform,routes,expectedVersion:0}
  const prior=json(request)
  const dry=offline({...request,preview:true})
  const preview=send(w,'preview',{transform,routes})
  assert.equal(dry.pass,true)
  assert.deepEqual(dry.scene,scene)
  assert.equal(dry.proposedVersion,1)
  assert.equal(w.map,before)
  assert.equal(w.history,null)
  assert.equal(w.clock.tick,0)
  assert.deepEqual(preview.before,dry.before)
  assert.deepEqual(preview.routes,dry.routes)
  for(const result of preview.before){
    assert.equal(result.reason,'missing')
    assert.equal(result.elementId,'east-gate')
    assert.deepEqual([result.viaFrom,result.viaTo],[2,2])
  }
  const offlineEdit=offline(request),commit=send(w,'edit',{transform,routes})
  assert.equal(offlineEdit.version,1)
  assert.equal(commit.version,1)
  assert.deepEqual(offlineEdit.routes,dry.routes)
  assert.deepEqual(commit.routes,dry.routes)
  assert.deepEqual(offline({scene:offlineEdit.scene,routes,version:1}).routes,dry.routes)
  comparePoints(w,commit.routes,rotated)
  assert.deepEqual(request,prior)
  assert.deepEqual(scene,source)
  assert.equal(w.clock.tick,0)
})

test('required via guards distinguish a blocked opening, a blocked connecting segment and a removed gate',()=>{
  const scene=guarded(),w=createWorld(scene),prior=w.map
  const initial=send(w,'walk').routes
  comparePoints(w,initial)
  const cases=[
    {change:{id:'east-gate',set:{opening:{width:.2}}},reason:'blocked',segments:[3,1],indices:[[2,2],[2,2]]},
    {change:{id:'barrier',add:{center:[2,1,0],dimensions:[.2,2,2]}},reason:'blocked',segments:[2,2],indices:[[1,2],[2,1]]},
    {change:{id:'east-gate',remove:true},reason:'missing',indices:[[2,2],[2,2]]}
  ]
  for(const {change,reason,segments,indices} of cases){
    const changes=[change]
    const preview=send(w,'preview',{changes}),dry=offline({scene,changes,preview:true})
    assert.equal(preview.pass,false)
    assert.equal(dry.pass,false)
    assert.deepEqual(preview.before,initial)
    assert.deepEqual(preview.routes,dry.routes)
    for(const [i,r] of preview.routes.entries()){
      assert.equal(r.reason,reason)
      assert.equal(r.elementId,change.id)
      assert.deepEqual([r.viaFrom,r.viaTo],indices[i])
      if(segments)assert.equal(r.segment,segments[i])
    }
    assert.throws(()=>send(w,'edit',{changes}),/route out failed/)
    assert.throws(()=>offline({scene,changes}),/route out failed/)
    assert.equal(w.map,prior)
    assert.equal(w.history,null)
    assert.deepEqual(send(w,'walk').routes,initial)
  }
  const closed=json(scene)
  closed.elements[1].opening.width=.2
  assert.throws(()=>createWorld(closed),/route out failed/)
})

test('undo can be vetoed by a missing via reference and redo resolves the restored copy',()=>{
  const w=createWorld(source),routes=trips()
  const commit=send(w,'edit',{transform:copy(),routes})
  const live=w.map
  assert.throws(()=>send(w,'undo',{routes}),/missing.*east-gate/)
  assert.equal(w.map,live)
  assert.equal(w.history,'undo')
  assert.equal(send(w,'undo').version,2)
  for(const r of send(w,'walk',{routes}).routes){
    assert.equal(r.reason,'missing')
    assert.deepEqual([r.viaFrom,r.viaTo],[2,2])
  }
  const restored=send(w,'redo',{routes})
  assert.equal(restored.version,3)
  assert.deepEqual(restored.routes,commit.routes)
  assert.throws(()=>send(w,'walk',{routes,expectedVersion:1}),/stale/)
})

test('capture and history recompute required via points after moving both gates',()=>{
  const scene=guarded(),w=createWorld(scene),saved=json(scene)
  const initial=send(w,'walk').routes
  const transform={ids:['gate','east-gate'],translate:[0,0,.5]}
  const dry=offline({scene,transform,preview:true})
  const commit=send(w,'edit',{transform})
  assert.deepEqual(commit.routes,dry.routes)
  assert.deepEqual(dry.before,initial)
  comparePoints(w,commit.routes,false,.5)
  assert.deepEqual(send(w,'undo').routes,initial)
  assert.deepEqual(send(w,'redo').routes,commit.routes)
  const capture=[send(w,'capture',{offset:0}).capture],expectedVersion=w.map.version
  const restored=offline({scene,capture,expectedVersion})
  assert.equal(restored.version,3)
  assert.deepEqual(restored.scene.requiredRoutes,saved.requiredRoutes)
  const fresh=createWorld(restored.scene)
  assert.deepEqual(send(fresh,'walk').routes,commit.routes)
  comparePoints(fresh,commit.routes,false,.5)
  const damaged=json(capture)
  damaged[0].elements[1].opening.width=.2
  assert.throws(()=>offline({scene,capture:damaged,expectedVersion}),/route out failed/)
  assert.deepEqual(scene,saved)
})
