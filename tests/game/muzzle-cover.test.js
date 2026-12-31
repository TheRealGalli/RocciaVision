import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'

const dt=1/120
const floor={id:101,min:[-30,-1,-30],max:[30,0,30]}
const extras=Array.from({length:48},(_,i)=>({
  id:'extra'+i,center:[8+i%8,1,-(i>>3)],dimensions:[.4,2,.4]
}))
const fire=()=>({fire:true})
const weapon={interval:dt,magazine:8}
const parts=[{id:7,anchor:[0,0,-120],radius:5,health:5},{id:8,anchor:[0,0,0],radius:15}]
const shooter={weapon,parts,scale:.01,shot:{speed:12,muzzle:{part:7}}}
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' vs '+y)
function positions(w){
  const result=[]
  w.combat.forEachShot((id,p)=>result.push(p.slice()))
  return result
}
function rejected(w,a=w.player,ammo=8){
  assert.equal(a.fired,0)
  assert.equal(a.weapon.ammo,ammo)
  assert.equal(a.weapon.cooldown,0)
  assert.equal(w.events.some(e=>e.type==='fire'&&e.owner===a.id),false)
}

test('the eye-to-muzzle segment rejects fire, recoil and ammo use across metric edits and undo',()=>{
  // The barrel and the horizontal sight ray both clear this thin strip.
  // Only the sloping segment from the first-person eye intersects it.
  const strip={id:'strip',center:[0,1.242,-.6],dimensions:[.8,.08,.04]}
  const w=createWorld({boxes:[floor],elements:[...extras,strip],player:shooter},{deferRigs:true})
  const base=structuredClone(w.frame(1).camera)
  for(let i=0;i<5;i++){
    w.advance(dt,fire).frame(1)
    rejected(w)
    assert.deepEqual(w.events,[])
    assert.equal(w.combat.count,0)
    assert.deepEqual(w.camera,base)
  }
  w.editElements([{id:'strip',set:{center:[3,1.242,-.6]}}])
  w.advance(dt,fire).frame(1)
  assert.deepEqual(w.events.map(e=>[e.type,e.shot]),[['fire',1]])
  assert.equal(w.player.weapon.ammo,7)
  const [p]=positions(w)
  near(p[1],.9);near(p[2],-1.3)
  assert.notEqual(w.camera.pitch,base.pitch)
  w.restoreElements('undo',w.map.version)
  w.advance(dt,fire)
  rejected(w,w.player,7)
  assert.equal(w.combat.count,1)
  w.restoreElements('redo',w.map.version)
  w.advance(dt,fire)
  assert.equal(w.player.fired,1)
  assert.equal(w.player.weapon.ammo,6)
})

test('legacy cover contains the articulated tip, then moves clear without a map revision',()=>{
  const muzzle={part:7,anchor:[0,0,-120]}
  const player={...shooter,parts:[{id:7,anchor:[0,0,0],radius:6}],
    motion:[{name:'barrel',firstPart:7,shift:[40,0,0]}],shot:{speed:12,muzzle}}
  const box={id:102,min:[.37,.85,-1.23],max:[.43,.95,-1.17]}
  const w=createWorld({boxes:[floor,box],elements:extras,player},{deferRigs:true})
  w.advance(dt,fire)
  rejected(w)
  assert.deepEqual(w.events,[])
  w.boxes[1].min[0]=1
  w.boxes[1].max[0]=1.06
  w.advance(dt,fire)
  assert.equal(w.player.fired,1)
  const [p]=positions(w)
  near(p[0],.4);near(p[1],.9);near(p[2],-1.3)
})

test('the projectile radius along the barrel path matters even when its centre ray is clear',()=>{
  const edge={id:'edge',center:[.2,1,-.6],dimensions:[.2,2,.1]}
  for(const radius of [.09,.11]){
    const player={...shooter,shot:{...shooter.shot,radius}}
    const w=createWorld({boxes:[floor],elements:[edge,...extras],player},{deferRigs:true})
    w.advance(dt,fire)
    if(radius>.1){
      rejected(w)
      assert.equal(w.combat.count,0)
    }else{
      assert.equal(w.player.fired,1)
      assert.equal(w.combat.count,1)
    }
  }
})

test('AI checks the path from the body centre even with an unobstructed aim ray',()=>{
  const actor={...shooter,position:[0,0,-8],yaw:Math.PI,motor:{maxSpeed:0},
    ai:{aimParts:false,reaction:0,telegraph:0,burst:.5},
    shot:{speed:12,muzzle:{part:7,anchor:[100,0,-120]}}}
  const strip={id:'strip',center:[-.5,.9,-7.4],dimensions:[.1,.1,.1]}
  const w=createWorld({boxes:[floor],elements:[strip],actors:[actor]})
  const a=w.actors[1]
  w.advance(dt)
  assert.ok(a.input.visible&&a.input.fire)
  rejected(w,a)
  w.editElements([{id:'strip',remove:true}])
  w.advance(dt)
  assert.equal(a.fired,1)
  const [p]=positions(w)
  const travel=.1/Math.hypot(1,6.8)
  near(p[0],-1+travel);near(p[1],.9);near(p[2],-6.8+6.8*travel)
})

test('XY checks the centre-to-anchor path and keeps the accepted projectile in its plane',()=>{
  const player={...shooter,parts:[{id:7,anchor:[120,60,0],radius:5}]}
  const strip={id:'strip',center:[.6,1.2,0],dimensions:[.06,.08,.5]}
  const w=createWorld({dimension:2,boxes:[floor],elements:[strip],player})
  w.advance(dt,fire)
  rejected(w)
  w.editElements([{id:'strip',remove:true}])
  w.advance(dt,fire)
  assert.equal(w.player.fired,1)
  const [p]=positions(w)
  near(p[0],1.3);near(p[1],1.5);near(p[2],0)
})

test('a destroyed mount suppresses new shots from the following tick while existing flights continue',()=>{
  const w=createWorld({boxes:[floor],player:shooter})
  w.combat.fire({owner:1,origin:[0,.9,-5],direction:[0,0,1],damage:5})
  w.advance(dt,fire)
  assert.equal(w.player.fired,1)
  assert.ok(w.events.some(e=>e.type==='break'&&e.part===7&&e.target===0))
  assert.equal(w.player.health,95)
  assert.equal(w.player.parts[0].health,0)
  for(let i=1;i<=5;i++){
    w.advance(dt,fire)
    rejected(w,w.player,7)
    assert.equal(w.combat.count,1)
    near(positions(w)[0][2],-1.3-i*.1)
  }
})

test('coincident XY mount is valid, including the radius check at a zero-length segment',()=>{
  const player={...shooter,parts:[{id:7,anchor:[0,0,0],radius:5}],
    shot:{...shooter.shot,radius:.45}}
  const edge={id:'edge',center:[.5,1,0],dimensions:[.2,2,.5]}
  const w=createWorld({dimension:2,boxes:[floor],elements:[edge],player})
  w.advance(dt,fire)
  rejected(w)
  w.editElements([{id:'edge',remove:true}])
  w.advance(dt,fire)
  assert.equal(w.player.fired,1)
  near(positions(w)[0][0],.1)
})
