import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'

const dt=1/120
const screen=x=>({center:[x,1,-4],dimensions:[x===0?1.6:1,2,.15]})
function scene(dense){
  // The shared prefix keeps the same collider IDs even in block events.
  const elements=[
    {id:'floor',center:[0,-.1,-4],dimensions:[100,.2,100]},
    {id:'screen',...screen(-.35)}
  ]
  if(dense){
    // Scatter solids on every side of the sight lines, including above
    // them. The ones overhead overlap in XZ only.
    for(let i=0;i<160;i++){
      const side=i%4, t=(i*17%43)-21, r=13+(i*29%31)
      const center=i%11===0?[i%3-1,4+i%5,-(i%8)]:
        side===0?[r,1,t]:side===1?[-r,1,t]:side===2?[t,1,-r]:[t,1,r]
      elements.push({id:'extra'+i,center,dimensions:[.4,1.8,.4]})
    }
  }
  const bothSides=(y,radius)=>[-100,100].map(x=>({anchor:[x,y,0],radius}))
  return createWorld({elements,
    player:{scale:.01,health:100,parts:[
      {id:7,health:8,spheres:bothSides(0,20)},
      {id:8,spheres:bothSides(45,12)}
    ]},
    actors:[{position:[0,0,-8],yaw:Math.PI,motor:{maxSpeed:0},
      ai:{aimParts:true,reaction:.025,telegraph:.05,burst:.15,recovery:.1,turnRate:24},
      weapon:{interval:.05},shot:{speed:50,damage:2}}]
  },{deferRigs:true})
}

function next(w,tick){
  // Move cover during flight, reuse two earlier map revisions, then
  // interrupt observation completely before restoring one exposed side.
  if(tick===66||tick===102)w.restoreElements(tick===66?'undo':'redo',w.map.version)
  else if(tick===30||tick===138||tick===162){
    const x=tick===30?.35:tick===138?0:-.35
    w.editElements([{id:'screen',set:screen(x)}],w.map.version)
  }
  w.advance(dt)
  const ai=w.actors[1],shots=[]
  w.combat.forEachShot((id,p,d)=>shots.push([id,...p,...d]))
  return {input:ai.input,center:ai.center,velocity:ai.velocity,fired:ai.fired,
    cooldown:ai.weapon.cooldown,events:w.events,lastHit:w.lastHit,shots,
    health:w.player.health,armor:w.player.parts[0].health,broken:w.player.visual.broken}
}

test('compound perception and in-flight combat replay identically under sparse and dense metric cover',()=>{
  const small=scene(false), dense=scene(true)
  assert.equal(dense.map.boxes.length,small.map.boxes.length+160)
  const events=[]
  for(let tick=1;tick<=220;tick++){
    const expected=next(small,tick),actual=next(dense,tick)
    assert.deepEqual(dense.map.boxes.slice(0,2),small.map.boxes)
    assert.deepEqual(actual,expected,'perception or combat diverged at tick '+tick)
    const u=expected.input
    const hidden=tick>=138&&tick<162
    assert.equal(u.visible,!hidden)
    if(hidden){
      assert.equal(u.fire,false)
      assert.equal(u.aimPart,undefined)
    }else{
      const left=tick>=30&&tick<66||tick>=102&&tick<138
      assert.equal(u.aimSphere,left?0:1)
      assert.ok(u.aimPart===7||u.aimPart===8)
    }
    events.push(...expected.events)
  }
  assert.ok(events.some(e=>e.type==='block'&&e.box===small.map.boxes[1].id))
  assert.equal(events.filter(e=>e.type==='break'&&e.part===7).length,1)
  for(const sphere of [0,1])assert.ok(events.some(e=>e.type==='hit'&&e.sphere===sphere&&e.part===7))
  assert.ok(events.some(e=>e.type==='hit'&&e.part===8&&e.tick>162))
})
