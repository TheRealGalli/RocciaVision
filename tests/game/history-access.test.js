import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'

const dt=1/120
const command=(w,op,args={})=>dispatch(w,{op,expectedVersion:w.map.version,...args})
const shift=(id,center)=>({id,set:{center}})
const other=op=>op==='undo'?'redo':'undo'
const byId=(w,id)=>w.map.elements.find(e=>e.id===id)
function counts(w,undo,redo){
  assert.deepEqual(w.historyCounts,{undo,redo})
  assert.deepEqual(dispatch(w,{op:'state'}).historyCounts,{undo,redo})
}

// Put the obstruction in the middle of the history. Both stacks contain
// at least one entry when the rejected command runs.
function stage(w,op,changes,older=false){
  const paint=value=>command(w,'edit',{changes:[{id:'floor',set:{size:value}}]})
  counts(w,0,0)
  paint(3)
  command(w,'edit',{changes})
  paint(4)
  counts(w,3,0)
  command(w,'undo')
  if(op==='redo')command(w,'undo')
  // Choose which direction holds the immediate inverse. The other
  // direction must reconstruct an older revision before validating it.
  const immediate=older?other(op):op
  if(immediate==='undo'){
    const snapshot=w.map
    command(w,'undo')
    command(w,'redo')
    assert.deepEqual(w.map.elements,snapshot.elements)
  }
  assert.equal(w.history,immediate)
  counts(w,op==='undo'?2:1,op==='undo'?1:2)
  assert.equal(byId(w,'floor').size,3)
}
function state(w){
  return structuredClone({
    status:dispatch(w,{op:'state',stride:true}),
    bodies:w.actors.map(({center,motor:m})=>({
      center,position:m.position,velocity:m.velocity,grounded:m.grounded,
      groundId:m.groundId,landed:m.landed,stepped:m.stepped
    })),
    events:w.events
  })
}
function veto(w,op,args,error){
  const map=w.map,boxes=w.boxes.slice(),before=state(w)
  assert.throws(()=>command(w,op,args),error)
  assert.equal(w.map,map)
  assert.equal(w.boxes.length,boxes.length)
  boxes.forEach((box,i)=>assert.equal(w.boxes[i],box))
  assert.deepEqual(state(w),before)
  counts(w,op==='undo'?2:1,op==='undo'?1:2)
}

for(const op of ['undo','redo']){
  test(op+' waits for the occupied wall to clear without losing either side of the history',()=>{
    for(const dimension of [2,3]){
      const moving={position:[-2,0,0],motor:{braking:0}}
      const w=createWorld({historyDepth:5,dimension,elements:[
        {id:'floor',center:[0,-.125,0],dimensions:[20,.25,4]},
        {id:'wall',center:[op==='undo'?0:4,1,0],dimensions:[.5,2,2]}
      ],player:dimension===2?moving:{position:[-6,0,0]},actors:dimension===2?[]:[moving]})
      stage(w,op,[shift('wall',[op==='undo'?4:0,1,0])],dimension===3)
      const a=w.actors.at(-1),m=a.motor
      m.velocity[0]=6
      for(let i=0;i<40;i++)w.advance(dt)
      assert.ok(Math.abs(m.position[0])<1e-8&&m.grounded)
      assert.equal(byId(w,'wall').center[0],4)
      const floor=m.groundId,version=w.map.version
      veto(w,op,{},new RegExp('wall intersects actor '+a.id))
      for(let i=0;i<30;i++)w.advance(dt)
      assert.ok(m.position[0]>1)
      const position=m.position.slice()
      command(w,op)
      assert.equal(w.map.version,version+1)
      assert.equal(byId(w,'wall').center[0],0)
      counts(w,op==='undo'?1:2,op==='undo'?2:1)
      // Reach the outer revision and traverse the entire stack back.
      command(w,op)
      assert.equal(byId(w,'floor').size,op==='undo'?2:4)
      counts(w,op==='undo'?0:3,op==='undo'?3:0)
      for(let i=0;i<3;i++)command(w,other(op))
      counts(w,op==='undo'?3:0,op==='undo'?0:3)
      assert.equal(byId(w,'floor').size,op==='undo'?4:2)
      assert.equal(byId(w,'wall').center[0],4)
      assert.deepEqual(m.position,position)
      assert.equal(m.groundId,floor)
      assert.equal(m.velocity[0],6)
      assert.equal(w.clock.tick,70)
    }
  })

  test(op+' rejected by a standing route preserves support until a crouching route permits the same revision',()=>{
    const restricted=op==='undo'
    const floor=closed=>[closed?-12:-8,-.125,0]
    const roof=closed=>[3,closed?2.75:4,0]
    const w=createWorld({historyDepth:5,player:{position:[-8,0,0]},elements:[
      {id:'floor',center:floor(restricted),dimensions:[2,.25,2]},
      {id:'base',center:[-3,-.125,0],dimensions:[2,.25,2]},
      {id:'flight',center:[0,.625,0],dimensions:[4,1.25,2],stairs:{count:5}},
      {id:'deck',center:[3,1.125,0],dimensions:[2,.25,2]},
      {id:'roof',center:roof(restricted),dimensions:[2,.25,2]}
    ]})
    stage(w,op,[shift('floor',floor(!restricted)),shift('roof',roof(!restricted))],true)
    w.advance(dt)
    const m=w.player.motor,support=m.groundId,version=w.map.version
    const route={id:'ascent',via:[[-3,0,0],{stairs:'flight'}]}
    assert.ok(m.grounded&&support!==null)
    assert.equal(w.checkRoutes([route])[0].pass,true)
    veto(w,op,{routes:[route]},/ascent.*blocked.*roof/)
    assert.equal(w.checkRoutes([route])[0].pass,true)
    const accepted=command(w,op,{routes:[{...route,crouch:true}]})
    assert.equal(accepted.version,version+1)
    assert.equal(accepted.routes[0].pass,true)
    assert.equal(w.checkRoutes([route])[0].elementId,'roof')
    assert.equal(m.grounded,false)
    assert.equal(m.groundId,null)
    counts(w,restricted?1:2,restricted?2:1)
    command(w,other(op),{routes:[route]})
    assert.equal(m.grounded,true)
    assert.equal(m.groundId,support)
    assert.deepEqual(m.position,[-8,0,0])
    counts(w,restricted?2:1,restricted?1:2)
    assert.equal(w.clock.tick,1)
  })
}
