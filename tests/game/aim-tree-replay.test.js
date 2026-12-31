import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'

const dt=1/120
function scene(){
  // Twenty moving columns. The optional tiny parent sphere deliberately
  // excludes the children. The two outer columns can be shot away.
  const parts=Array.from({length:20},(_,i)=>{
    const edge=i===0||i===19
    return {id:i+1,anchor:[0,0,0],radius:1,health:edge?4:undefined,
      spheres:Array.from({length:64},(_,j)=>({
        anchor:[(i-9.5)*12,(j%16-7.5)*7,Math.floor(j/16)*6-9],
        radius:j===7?(edge?16:7):2
      }))}
  })
  const player={health:500,scale:.01,parts,partFractures:true,
    motion:[{name:'body',firstPart:1,lastPart:20}],
    poses:[{driver:'cycle',period:.7,pose:{body:{shift:[0,12,0],scale:[1.1,1,1]}}}]}
  const actors=[0,.9].map((x,i)=>({position:[x,0,-8],yaw:Math.PI,motor:{maxSpeed:0},
    ai:{aimParts:true,reaction:.025,telegraph:.05,burst:.15,recovery:.1,turnRate:24},
    weapon:{interval:.05},shot:{speed:i?60:0,damage:2}}))
  const elements=[{id:'floor',center:[0,-.1,-4],dimensions:[80,.2,80]},
    {id:'cover',center:[0,1,-4],dimensions:[5,2,.1]},
    ...Array.from({length:64},(_,i)=>({id:'extra'+i,center:[10+i%8,1,-(i>>3)],dimensions:[.5,2,.5]}))]
  return createWorld({elements,actors,player},{deferRigs:true})
}

function next(w,tick){
  // Expose one side, then the opposite one. Restore complete cover before
  // opening a central slit through two separate jambs. All eight corners
  // of the player bounds can be occluded while an interior column is visible.
  if(tick===9||tick===43||tick===77){
    const x=tick===9?-.9:tick===43?.9:0
    w.editElements([{id:'cover',set:{center:[x,1,-4],dimensions:[x?2.3:5,2,.1]}}])
  }else if(tick===90){
    w.editElements([{id:'cover',set:{opening:{width:.22,height:1.75}}}])
  }else if(tick===124||tick===152){
    w.restoreElements(tick===124?'undo':'redo',w.map.version)
  }
  w.advance(dt,()=>({yaw:.07*Math.sin(tick*.032)}))
  const shots=[]
  w.combat.forEachShot((id,p,d)=>shots.push([id,...p,...d]))
  return {events:w.events,lastHit:w.lastHit,shots,health:w.player.health,
    partHealth:w.player.parts.map(p=>p.health),broken:w.player.visual.broken,
    agents:w.actors.slice(1).map(a=>({input:a.input,center:a.center,velocity:a.velocity,
      fired:a.fired,cooldown:a.weapon.cooldown}))}
}

test('shared sight bounds preserve full per-sphere decisions, aim and impacts after cover edits and breaks',()=>{
  const indexed=scene(), reference=scene()
  let measured=0
  for(const a of reference.actors.slice(1)){
    const step=a.brain.step
    // Keep the solids index in argument eight. Omit only the shared view
    // of the target in argument nine, leaving the full scan as the oracle.
    a.brain.step=function(...args){
      if(args[8]!==undefined)measured++
      return step.apply(this,args.slice(0,8))
    }
  }
  const events=[]
  for(let tick=1;tick<=190;tick++){
    const expected=next(reference,tick), actual=next(indexed,tick)
    assert.deepEqual(actual,expected,'perception or combat diverged at tick '+tick)
    events.push(...actual.events)
    const u=actual.agents[0].input
    const hidden=tick<9||tick>=77&&tick<90||tick>=124&&tick<152
    assert.equal(u.visible,!hidden,'unexpected occlusion at tick '+tick)
    if(hidden){
      assert.equal(u.fire,false)
      assert.equal(u.aimPart,undefined)
    }else{
      assert.ok(Number.isInteger(u.aimSphere))
      if(tick<43)assert.ok(u.aimPart>10)
      else if(tick<77)assert.ok(u.aimPart<=10)
      else assert.ok(u.aimPart>=9&&u.aimPart<=12)
    }
  }
  assert.ok(measured>0,'missing accelerated argument')
  assert.deepEqual(events.filter(e=>e.type==='break').map(e=>e.part).sort((a,b)=>a-b),[1,20])
  for(const owner of [1,2])assert.ok(events.some(e=>e.type==='hit'&&e.owner===owner&&e.target===0))
  assert.ok(events.some(e=>e.type==='hit'&&e.tick>152&&e.part>=9&&e.part<=12))
})
