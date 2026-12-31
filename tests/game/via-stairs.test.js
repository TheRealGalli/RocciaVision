import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {revise} from '../../engine/game/map-check.js'

const shelf=(id,x,y)=>({id,center:[x,y-.125,0],dimensions:[2,.25,2]})
const base=shelf('base',-3,0)
const first={id:'first',center:[0,.5,0],dimensions:[4,1,2],stairs:{count:4}}
const landing=[shelf('near',3,1),shelf('middle',5,1),shelf('far',7,1)]
const forwardAndBack=via=>[{id:'out',via},{id:'back',via,reverse:true}]
const link=r=>[r.viaFrom,r.viaTo]
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' vs '+b)
function pair(dimension,down=false){
  const z=dimension===2?.25:0
  const top=down?0:2.25
  const second={id:'second',center:[10,(top+1)/2,0],dimensions:[4,Math.abs(top-1),2],
    stairs:{count:4,reverse:down}}
  const via=[[-3.5,0,z],{stairs:'first'},{stairs:'second',reverse:down},[13.5,top,z]]
  return {dimension,elements:[base,first,...landing,second,shelf('end',13,top)],
    player:{position:[-3,0,z]},actors:[{position:[-8,0,z],motor:{stepHeight:.26}}],
    requiredRoutes:forwardAndBack(via)}
}

test('two ascents and the reverse descent match the complete hand-authored route in XY and XYZ',()=>{
  for(const dimension of [2,3]){
    const config=pair(dimension),w=createWorld(config),z=config.player.position[2]
    const [start,,,end]=config.requiredRoutes[0].via
    const points=[start,[-2.57,0,z],[2.57,1,z],[7.43,1,z],[12.57,2.25,z],end]
    const [up,down,manual,back,short]=w.checkRoutes([
      {id:'manual',points},{id:'manualBack',points,reverse:true},
      {...config.requiredRoutes[0],id:'short',actor:1}
    ])
    for(const [via,explicit] of [[up,manual],[down,back]]){
      assert.ok(via.pass&&explicit.pass)
      assert.equal(via.ticks,explicit.ticks)
      assert.equal(via.segment,4)
      assert.deepEqual(via.from,explicit.from)
      assert.deepEqual(via.to,explicit.to)
      close(via.position[1],via.to[1])
    }
    assert.deepEqual(link(up),[2,3])
    assert.deepEqual(link(down),[1,0])
    // The actor can climb the first 25 cm steps, but not the next 31.25 cm.
    assert.equal(short.reason,'blocked')
    assert.equal(short.elementId,'second')
    assert.deepEqual(link(short),[2,2])
    assert.equal(w.clock.tick,0)
    assert.deepEqual(w.player.motor.position,[-3,0,z])
  }
})

test('reversing a single stair reference descends to the far floor before reversing the whole itinerary',()=>{
  for(const dimension of [2,3]){
    const config=pair(dimension,true),w=createWorld(config)
    const [out,back]=w.checkRoutes()
    assert.ok(out.pass&&back.pass)
    assert.deepEqual(out.from,back.to)
    assert.deepEqual(out.to,back.from)
    assert.equal(out.position[1],0)
    assert.equal(back.position[1],0)
    const via=config.requiredRoutes[0].via.slice(1,3)
    const [, ,forward,reverse]=w.checkRoutes([{id:'across',via},{id:'return',via,reverse:true}])
    assert.ok(forward.pass&&reverse.pass)
    close(forward.to[0],12.57)
    assert.equal(forward.to[1],0)
    assert.deepEqual(reverse.from,forward.to)
    assert.deepEqual(reverse.to,forward.from)
    assert.deepEqual(link(forward),[1,1])
    assert.deepEqual(link(reverse),[0,0])
  }
})

test('a missing middle landing breaks just the link even when both staircases pass independently',()=>{
  for(const dimension of [2,3]){
    const config=pair(dimension),w=createWorld(config),original=w.map
    const routes=[{id:'one',stairs:'first'},{id:'two',stairs:'second'}]
    const changes=[{id:'middle',remove:true}]
    const preview=dispatch(w,{op:'preview',expectedVersion:0,changes,routes})
    assert.ok(preview.before.every(r=>r.pass))
    assert.deepEqual(preview.routes.map(r=>r.reason),['unsupported','unsupported','ok','ok'])
    assert.deepEqual(preview.routes.slice(0,2).map(link),[[1,2],[2,1]])
    assert.deepEqual(preview.routes,revise({scene:config,preview:true,changes,routes}).routes)
    assert.throws(()=>w.editElements(changes,0),/out.*unsupported/)
    assert.equal(w.map,original)
    assert.equal(w.history,null)
    assert.equal(w.clock.tick,0)
    assert.ok(w.checkRoutes().every(r=>r.pass))
  }
})

test('a rotated copy links the staircase to a reversed opening and respects motor radius and crouch',()=>{
  const gate={id:'gate',center:[5,2.5,0],dimensions:[.2,3,2],opening:{axis:'z',width:.8,height:1.9}}
  const elements=[base,first,...landing,gate]
  const config={elements,player:{position:[-3,0,0]},
    actors:[{position:[-7,0,0],motor:{radius:.41}},{position:[-8,0,0],motor:{height:2}}],
    requiredRoutes:[{id:'source',via:[{stairs:'first'},{through:'gate'}]}]}
  const w=createWorld(config)
  const transform={ids:elements.map(e=>e.id),quarterTurns:1,pivot:[0,0,0],translate:[20,0,0],
    copy:{prefix:'east-'},requireClear:true}
  const via=[{stairs:'east-first',reverse:false},{through:'east-gate',reverse:true}]
  const routes=forwardAndBack(via)
  const preview=w.previewElements({transform},0,routes)
  assert.ok(preview.pass)
  assert.deepEqual(preview.before.map(r=>r.reason),['ok','missing','missing'])
  assert.deepEqual(preview.routes,revise({scene:config,transform,preview:true,routes}).routes)
  w.editElements({transform},0,routes)
  const [original,out,back,wide,tall,low]=w.checkRoutes([...routes,
    {id:'wide',actor:1,via},{id:'tall',actor:2,via},{id:'low',actor:2,via,crouch:true}])
  assert.ok(original.pass&&out.pass&&back.pass&&low.pass)
  assert.deepEqual(out.from,back.to)
  assert.deepEqual(out.to,back.from)
  close(out.from[2],-2.57)
  close(out.to[2],5.67)
  close(wide.from[2],-2.66)
  for(const blocked of [wide,tall]){
    assert.equal(blocked.reason,'blocked')
    assert.equal(blocked.elementId,'east-gate')
    assert.deepEqual(link(blocked),[1,1])
  }
  const saved=w.map
  const changes=[{id:'east-gate',set:{opening:{width:.6}}}]
  const narrowed=w.previewElements(changes,1,routes)
  assert.deepEqual(narrowed.routes.map(r=>r.reason),['ok','blocked','blocked'])
  assert.deepEqual(narrowed.routes.slice(1).map(link),[[1,1],[1,1]])
  assert.throws(()=>w.editElements(changes,1,routes),/out.*blocked/)
  assert.equal(w.map,saved)
  assert.equal(w.history,'undo')
  dispatch(w,{op:'undo',expectedVersion:1})
  assert.deepEqual(w.checkRoutes(routes).map(r=>r.reason),['ok','missing','missing'])
  dispatch(w,{op:'redo',expectedVersion:2,routes})
  assert.ok(w.checkRoutes(routes).every(r=>r.pass))
})
