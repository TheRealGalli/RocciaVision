import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {revise} from '../../engine/game/map-check.js'

const up={id:'up',stairs:'flight'}
const down={id:'down',stairs:'flight',reverse:true}
const both=[up,down]
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' vs '+b)
function flight({axis='x',reverse=false,count=6,rise=1.2,dimension=3}={}){
  const axial=(x,y)=>axis==='x'?[reverse?-x:x,y,0]:[0,y,reverse?-x:x]
  const elements=[
    {id:'base',center:axial(-3,-.1),dimensions:[2,.2,2]},
    {id:'flight',center:[0,rise/2,0],dimensions:axis==='x'?[4,rise,2]:[2,rise,4],
      stairs:{axis,reverse,count}},
    {id:'landing',center:axial(3,rise/2),dimensions:[2,rise,2]}
  ]
  return {elements,dimension,player:{position:[-8,0,dimension===2?.25:0]}}
}

test('the audited flight and a live walking actor climb and descend on both axes',()=>{
  for(const axis of ['x','z'])for(const reverse of [false,true]){
    const scene=flight({axis,reverse}),w=createWorld(scene)
    const result=dispatch(w,{op:'walk',routes:both})
    assert.equal(result.pass,true)
    assert.equal(w.clock.tick,0)
    const k=axis==='x'?0:2,sign=reverse?-1:1
    const [rise,fall]=result.routes
    close(rise.from[k],-sign*2.57)
    close(rise.to[k],sign*2.57)
    close(rise.from[1],0)
    close(rise.to[1],1.2)
    assert.deepEqual(fall.from,rise.to)
    assert.deepEqual(fall.to,rise.from)
    for(const audit of result.routes){
      const live=createWorld({...scene,player:{position:audit.from}})
      const direction=Math.sign(audit.to[k]-audit.from[k])
      const input=k===0?{x:direction}:{z:-direction}
      const m=live.player.motor
      let climbs=0
      while((audit.to[k]-m.position[k])*direction>1e-8&&live.clock.tick<200){
        live.advance(1/120,()=>input)
        if(m.stepped)climbs++
        assert.ok(m.grounded&&!m.stuck)
      }
      assert.ok(live.clock.tick<200)
      assert.equal(climbs,audit===rise?6:0)
      close(m.position[1],audit.to[1])
      assert.equal(live.boxes.find(b=>b.id===m.groundId).elementId,audit===rise?'landing':'base')
    }
  }
})

test('one and 64 treads, default direction, XY depth and motor-specific radius and rise limit',()=>{
  for(const reverse of [false,true])for(const count of [1,64]){
    const scene=flight({dimension:2,reverse,count,rise:count===1?.3:1.2})
    if(!reverse)scene.elements[1].stairs={count}
    const w=createWorld({...scene,actors:[{position:[8,0,.25],motor:{radius:.4,stepHeight:.01}}]})
    const routes=[up,down,{...up,id:'small',actor:1}]
    const result=w.checkRoutes(routes)
    assert.ok(result[0].pass&&result[1].pass)
    close(result[0].from[0],reverse?2.57:-2.57)
    assert.equal(result[0].from[2],.25)
    assert.equal(result[1].to[2],.25)
    close(result[2].from[0],reverse?2.65:-2.65)
    assert.equal(result[2].reason,'blocked')
    assert.equal(result[2].elementId,'flight')
  }
})

test('overhead clearance, missing external landings and static preview match the live motor',()=>{
  const scene=flight(),w=createWorld(scene)
  const routes=[...both,{...up,id:'low',crouch:true},{...down,id:'lowBack',crouch:true}]
  const changes=[{id:'roof',add:{center:[0,2.5,0],dimensions:[1,.2,2]}}]
  const preview=dispatch(w,{op:'preview',expectedVersion:0,changes,routes})
  assert.deepEqual(preview.routes.map(r=>r.pass),[false,false,true,true])
  assert.deepEqual(preview.routes,revise({scene,changes,routes,preview:true}).routes)
  for(const id of ['landing','base']){
    const noSupport=w.previewElements([{id,remove:true}],0,both)
    assert.deepEqual(noSupport.routes.map(r=>r.reason),['unsupported','unsupported'])
  }
  assert.equal(w.clock.tick,0)
  assert.equal(w.map.version,0)
})

test('permanent guards veto steep or displaced flights atomically, including removal and sealing',()=>{
  const scene=flight(),w=createWorld({...scene,requiredRoutes:both})
  const map=w.map,position=w.player.motor.position.slice()
  for(const [change,reason] of [
    [{set:{stairs:{count:3}}},'blocked'],
    [{set:{center:[0,.6,5]}},'unsupported'],
    [{set:{stairs:null}},'no-stairs'],
    [{set:{solid:false}},'not-solid'],
    [{remove:true},'missing']
  ]){
    const changes=[{id:'flight',...change}]
    const preview=dispatch(w,{op:'preview',expectedVersion:0,changes})
    assert.equal(preview.before[0].pass,true)
    assert.equal(preview.routes[0].reason,reason)
    assert.throws(()=>dispatch(w,{op:'edit',expectedVersion:0,changes}),new RegExp('up.*'+reason))
    assert.equal(w.map,map)
    assert.equal(w.history,null)
    assert.deepEqual(w.player.motor.position,position)
  }
  assert.throws(()=>createWorld({...flight({count:3}),requiredRoutes:[up]}),/up.*blocked/)
  const accepted=dispatch(w,{op:'edit',expectedVersion:0,changes:[{id:'flight',set:{stairs:{count:4}}}]})
  assert.ok(accepted.routes.every(r=>r.pass))
  assert.equal(accepted.version,1)
})

test('the guarded ascent follows four plan rotations and XY rejects mixed route selectors',()=>{
  const scene=flight(),w=createWorld({...scene,requiredRoutes:both})
  const transform={ids:scene.elements.map(o=>o.id),pivot:[0,0,0],quarterTurns:1}
  let from=w.checkRoutes()[0].from
  for(let i=0;i<4;i++){
    const result=dispatch(w,{op:'edit',expectedVersion:i,transform})
    assert.ok(result.routes.every(r=>r.pass))
    close(result.routes[0].from[0],-from[2])
    close(result.routes[0].from[2],from[0])
    from=result.routes[0].from
  }
  const xy=createWorld(flight({dimension:2}))
  for(const spec of [{through:'wall'},{points:[[0,0,.25],[2,0,.25]]},{stairs:null},{stairs:''},
    {actor:1},{crouch:'yes'},{reverse:1}]){
    assert.throws(()=>xy.checkRoutes([{...up,...spec}]),/routes/)
  }
})

test('the motor accepts its exact rise limit and rejects an extra millimetre in both directions',()=>{
  for(const axis of ['x','z'])for(const reverse of [false,true]){
    const atLimit=createWorld(flight({axis,reverse,rise:.35*6}))
    const aboveLimit=createWorld(flight({axis,reverse,rise:.351*6}))
    assert.deepEqual(atLimit.checkRoutes(both).map(r=>r.reason),['ok','ok'])
    assert.deepEqual(aboveLimit.checkRoutes(both).map(r=>r.reason),['blocked','unsupported'])
  }
})
