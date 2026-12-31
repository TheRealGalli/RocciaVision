import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'

const anchor=[90,15,-20]
const dt=1/120
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' vs '+b)
function setup({muzzle={part:7,anchor},speed=0,player={},ai={},move=0,cover=[],ally,allyFirst=false}={}){
  return createWorld({
    boxes:[{min:[-20,-.2,-20],max:[20,0,20]},...cover],bodyContacts:true,
    player:{position:[0,0,-8],radius:.03,health:100,...player},
    actors:[...(ally&&allyFirst?[ally]:[]),{
      position:[0,0,0],scale:.01,parts:[{id:7,anchor:[50,0,0],radius:7}],
      motor:{maxSpeed:move},weapon:{magazine:4,interval:1},
      ai:{style:'pressure',spacing:1,reaction:0,telegraph:0,burst:2,turnRate:900,...ai},
      shot:{speed,damage:9,...(muzzle?{muzzle}:{})}
    },...(ally&&!allyFirst?[ally]:[])]
  })
}

function launch(w,local=anchor){
  const a=w.actors.find(a=>a.muzzle),event=w.events.find(e=>e.type==='fire'&&e.owner===a.id)
  assert.ok(event,'missing muzzle shot')
  assert.equal(event.part,7)
  const c=Math.cos(a.angle),s=Math.sin(a.angle)
  const [x,y,z]=local
  const offset=[c*x-s*z,y,s*x+c*z]
  for(let k=0;k<3;k++)close(event.origin[k],a.center[k]+a.scale*offset[k])
  close(Math.hypot(...event.direction),1)
  return event
}

function hit(w,fire,point){
  const e=w.events.find(e=>e.type==='hit'&&e.shot===fire.shot)
  assert.equal(e?.target,w.player.id)
  assert.equal(w.player.health,91)
  const delta=point.map((v,k)=>v-fire.origin[k])
  const distance=Math.hypot(...delta)
  for(let k=0;k<3;k++)close(fire.direction[k],delta[k]/distance)
  return e
}

test('offset and default RVP anchors converge on a three-centimetre target',()=>{
  for(const muzzle of [{part:7,anchor},{part:7}]){
    const w=setup({muzzle})
    w.advance(dt)
    const shot=launch(w,muzzle.anchor??[50,0,0])
    hit(w,shot,w.player.center)
  }
})

function exposed(ally,allyFirst){
  return setup({ally,allyFirst,ai:{aimParts:true},cover:[{min:[-.15,0,-4.1],max:[.15,2,-3.9]}],
    player:{scale:1,parts:[{id:3,spheres:[
      {anchor:[0,0,0],radius:.12},{anchor:[.7,.2,0],radius:.03}
    ]}]}})
}

test('AI fires from the rotated muzzle at the only exposed sphere while the body stays hidden',()=>{
  const w=exposed()
  const a=w.actors[1],tip=w.player.parts[0].spheres[1]
  assert.deepEqual(w.trace([w.player.center,tip.center].map(to=>({
    from:a.center,to,solidsOnly:true
  }))).map(r=>r.type),['solid','clear'])
  w.advance(dt)
  assert.equal(a.input.aimPart,3)
  assert.equal(a.input.aimSphere,1)
  const result=hit(w,launch(w),tip.center)
  assert.equal(result.part,3)
  assert.equal(result.sphere,1)
})

test('a grounded moving shooter leads a running player with a finite-speed projectile',()=>{
  const w=setup({speed:24,move:2,ai:{reaction:.2},
    player:{position:[-1.2,0,-8],motor:{maxSpeed:3},radius:.14}})
  const a=w.actors[1]
  let fire,snapshot
  for(let i=0;i<100;i++){
    w.advance(dt,()=>({x:1}))
    assert.ok(a.motor.grounded&&w.player.motor.grounded)
    if(a.fired){
      assert.ok(a.center[2]<-.1&&w.player.velocity[0]>2.9)
      fire=launch(w)
      snapshot=[...fire.origin,...fire.direction]
      const t=(w.player.center[2]-fire.origin[2])/fire.direction[2]
      assert.ok(fire.origin[0]+t*fire.direction[0]>w.player.center[0]+.5)
    }
    const contact=w.events.find(e=>e.type==='hit'&&e.shot===fire?.shot)
    if(contact){
      assert.equal(contact.target,w.player.id)
      assert.ok(contact.tick>fire.tick)
      assert.deepEqual([...fire.origin,...fire.direction],snapshot)
      assert.equal(w.player.health,91)
      return
    }
  }
  assert.fail('intercept missed')
})

test('a friend on the muzzle line vetoes fire without spending ammo and can move clear',()=>{
  const ally={position:[.69,0,-2],radius:.22}
  // The same friend is well outside the old centre line.
  const baseline=setup({muzzle:null,ally})
  baseline.advance(dt)
  assert.equal(baseline.actors[1].fired,1)
  assert.equal(baseline.player.health,91)
  const w=setup({ally}),a=w.actors[1],friend=w.actors[2]
  for(let i=0;i<24;i++){
    w.advance(dt)
    assert.equal(a.input.visible,true)
    assert.equal(a.fired,0)
    assert.equal(a.weapon.ammo,4)
    assert.equal(w.events.some(e=>e.type==='fire'||e.type==='hit'),false)
  }
  friend.motor.velocity[0]=8
  for(let i=0;i<30&&!a.fired;i++)w.advance(dt)
  assert.ok(friend.center[0]>.9)
  hit(w,launch(w),w.player.center)
  assert.equal(friend.health,100)
  assert.equal(a.weapon.ammo,3)
})

test('a clear muzzle line cannot reveal a player hidden from the observer',()=>{
  const wall={min:[-.15,0,-4.1],max:[.15,2,-3.9]}
  const w=setup({cover:[wall]}),a=w.actors[1]
  assert.deepEqual(w.trace([a.center,[.9,1.05,-.2]].map(from=>({
    from,to:w.player.center,solidsOnly:true
  }))).map(r=>r.type),['solid','clear'])
  for(let i=0;i<30;i++){
    w.advance(dt)
    assert.equal(a.input.visible,false)
    assert.equal(a.fired,0)
  }
  assert.equal(a.weapon.ammo,4)
  wall.max[0]=-.02
  w.advance(dt)
  hit(w,launch(w),w.player.center)
})

// At z=-2 the muzzle ray passes through [.86,1.06,-2]. Both the ally's
// motor and the shooter's original sight ray are clear of this point.
for(const allyFirst of [true,false]){
  const order=allyFirst?'ally first':'shooter first'
  test('an outstretched friendly part vetoes a shot at an exposed tip, '+order,()=>{
    const finger={anchor:[-.74,.16,0],radius:.12}
    for(const shape of [finger,{spheres:[{anchor:[0,0,0],radius:.1},finger]}]){
      const ally={position:[1.6,0,-2],radius:.22,scale:1,parts:[{id:12,...shape}]}
      const w=exposed(ally,allyFirst),a=w.actors.find(a=>a.muzzle)
      w.advance(dt)
      assert.equal(a.input.aimSphere,1)
      assert.equal(a.muzzle.read(a).last.status,'ally')
      assert.equal(a.fired,0)
      assert.equal(a.weapon.ammo,4)
      assert.equal(w.events.some(e=>e.type==='hit'||e.type==='fire'),false)
      assert.ok(w.actors.every(actor=>actor.health===100))
    }
  })

  test('a shot clears the empty middle of a compound friendly part, '+order,()=>{
    const spheres=[-.24,.56].map(y=>({anchor:[-.74,y,0],radius:.12}))
    const ally={position:[1.6,0,-2],radius:.22,scale:1,parts:[{id:12,spheres}]}
    const w=exposed(ally,allyFirst),friend=w.actors[allyFirst?1:2]
    w.advance(dt)
    const result=hit(w,launch(w),w.player.parts[0].spheres[1].center)
    assert.equal(result.sphere,1)
    assert.equal(friend.health,100)
  })
}
