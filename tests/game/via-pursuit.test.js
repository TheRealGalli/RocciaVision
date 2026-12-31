import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'

// A clear sight line crosses both openings. Heading straight for the centre
// of the second, however, would clip the far jamb of the wider first wall.
// Neither route below is supplied to the brain.
function setup({axis='z',side=1,hz=120,width=.7,hidden=false}={}){
  const at=(along,across)=>axis==='z'?[along,0,across*side]:[across*side,0,-along]
  const start=at(-2,-4),end=at(3.5,7),offset=hidden?4:3
  const w=createWorld({
    clock:{hz},bodyContacts:true,
    player:{position:end,health:1e6},
    actors:[{position:start,ai:{style:'pressure',spacing:.7,memory:5}}],
    boxes:[
      {min:[-12,-.2,-12],max:[12,0,12]},
      {min:[-12,0,-12.3],max:[12,3,-12]},
      {min:[-12,0,12],max:[12,3,12.3]},
      {min:[-12.2,0,-12],max:[-12,3,12]},
      {min:[12,0,-12],max:[12.2,3,12]}
    ],
    elements:[{id:'gate',center:[0,1.5,0],dimensions:axis==='z'?[.2,3,24]:[24,3,.2],
      opening:{axis,width:3.6,height:2.2}}]
  })
  dispatch(w,{op:'edit',expectedVersion:0,
    transform:{ids:['gate'],copy:{prefix:'far-'},translate:at(1.5,0)}})
  w.editElements([{id:'far-gate',set:{opening:{width,offset:offset*side}}}],w.map.version)

  // Via leaves an extra 25 cm of approach on each side. The explicit route
  // turns immediately upon clearing each expanded wall with a 32 cm motor.
  const via=[{through:'gate'},{through:'far-gate'}]
  const points=[start,at(-.42,0),at(.42,0),at(1.08,offset),at(1.92,offset),end]
  const routes=w.checkRoutes([
    {id:'near',actor:1,...via[0]},{id:'far',actor:1,...via[1]},
    {id:'pair',actor:1,via},{id:'across',actor:1,via:[start,...via,end]},
    {id:'tight',actor:1,points}
  ])
  for(const r of routes)assert.ok(r.pass,r.id+' '+r.reason+' at segment '+r.segment)
  return w
}

function step(w){
  const a=w.actors[1]
  w.advance(w.clock.dt)
  assert.ok(a.motor.grounded&&!a.motor.stuck)
  if(!a.input.visible)assert.equal(a.input.fire,false)
  const {position:[x,y,z],radius:r,height:h}=a.motor
  for(const {min,max,elementId} of w.boxes){
    const overlap=x+r>min[0]+1e-8&&x-r<max[0]-1e-8&&z+r>min[2]+1e-8&&z-r<max[2]-1e-8&&
      y+h>min[1]+1e-8&&y<max[1]-1e-8
    assert.ok(!overlap,'overlap with '+elementId+' at tick '+w.clock.tick)
  }
  return a
}

for(const axis of ['z','x'])for(const side of [1,-1]){
  const hz=side===1?120:60,width=side===1?.7:.64
  test('pursuit clears a wide gate then its offset copy on '+axis+' at '+hz+' Hz',()=>{
    const w=setup({axis,side,hz,width})
    let first=false,second=false
    for(let i=0;i<4*hz;i++){
      const a=step(w)
      if(!i)assert.ok(a.input.visible)
      const along=axis==='z'?a.center[0]:-a.center[2]
      if(Math.abs(along)<.42)first=true
      if(Math.abs(along-1.5)<.42)second=true
      if(along>1.92){
        assert.ok(first&&second)
        return
      }
    }
    assert.fail('agent did not clear the second opening')
  })
}

test('a valid itinerary does not reveal a player never seen through the offset copy',()=>{
  const w=setup({hidden:true})
  const start=w.actors[1].motor.position.slice()
  for(let i=0;i<120;i++){
    const a=step(w)
    assert.equal(a.input.visible,false)
    assert.equal(a.input.state,'idle')
    assert.deepEqual(a.motor.position,start)
  }
})
