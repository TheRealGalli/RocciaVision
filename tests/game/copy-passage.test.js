import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {restoreScene} from '../../engine/game/map-check.js'

// Three rooms along +X. The solid jamb projects 10 cm into the approach.
// Its lamp is a grandchild, so both links must follow each copy's aperture.
const source={
  bodyContacts:true,player:{position:[6,0,0],health:1e6},
  actors:[{position:[-2,0,.2],ai:{style:'pressure',spacing:.7,memory:4}}],
  boxes:[
    {min:[-4,-.2,-2],max:[8,0,2]},
    {min:[-4,0,-2.2],max:[8,3,-2]},
    {min:[-4,0,2],max:[8,3,2.2]},
    {min:[-4.2,0,-2],max:[-4,3,2]},
    {min:[8,0,-2],max:[8.2,3,2]}
  ],
  elements:[
    {id:'gate',center:[0,1.5,0],dimensions:[.2,3,4],opening:{axis:'z',width:.8,height:2.2}},
    {id:'jamb',center:[-.15,1.1,-.45],dimensions:[.1,2.2,.1],attach:{to:'gate',anchor:'openingMin'}},
    {id:'light',center:[-.2,2.3,-.45],dimensions:[.1,.1,.1],solid:false,attach:{to:'jamb',anchor:'top'},
      lamp:{offset:[-.1,0,0]}}
  ]
}
const json=x=>JSON.parse(JSON.stringify(x))
const routes=['gate','east-gate'].map(through=>({id:through,through,actor:1}))
const edit=(w,width,offset=0)=>dispatch(w,{op:'edit',expectedVersion:w.map.version,
  changes:[{id:'east-gate',set:{opening:{width,offset}}}]})

function rooms(axis=0){
  const scene=json(source)
  if(axis===2){
    // Reflect the entire room across X=Z, including the protruding jamb.
    scene.player.position.reverse()
    scene.actors[0].position.reverse()
    for(const box of scene.boxes){
      box.min.reverse()
      box.max.reverse()
    }
    for(const e of scene.elements){
      e.center.reverse()
      e.dimensions.reverse()
      if(e.opening)e.opening.axis='x'
      if(e.lamp)e.lamp.offset.reverse()
    }
  }
  const w=createWorld(scene),translate=axis===2?[0,0,4]:[4,0,0]
  dispatch(w,{op:'edit',expectedVersion:0,
    transform:{ids:['gate'],copy:{prefix:'east-'},translate}})
  return w
}
function attachments(w){
  const element=id=>w.map.elements.find(e=>e.id===id)
  const lamp=id=>w.map.lamps.find(l=>l.elementId===id)
  for(const prefix of ['','east-']){
    const gate=element(prefix+'gate'),jamb=element(prefix+'jamb'),light=element(prefix+'light')
    assert.equal(jamb.attach.to,gate.id)
    assert.equal(light.attach.to,jamb.id)
    const {width,offset}=gate.opening
    const z=offset-width/2-.05,x=prefix?4:0
    assert.equal(gate.center[0],x)
    assert.ok(Math.abs(jamb.center[2]-z)<1e-8)
    const pos=lamp(light.id).position
    assert.ok(Math.abs(pos[2]-z)<1e-8&&Math.abs(pos[0]-(x-.3))<1e-8)
  }
  assert.equal(element('gate').opening.width,.8)
  assert.equal(element('gate').opening.offset,0)
}

function step(w){
  w.advance(1/120)
  const a=w.actors[1]
  assert.ok(a.motor.grounded&&!a.motor.stuck)
  return a.center
}
function cross(w,gate,width,offset,axis=0){
  const radius=w.actors[1].motor.radius
  let inside=false
  for(let i=0;i<240;i++){
    const p=step(w)
    if(Math.abs(p[axis]-gate)<.1+radius-1e-8){
      inside=true
      assert.ok(Math.abs(p[2-axis]-offset)+radius<=width/2+1e-8)
    }
    if(p[axis]>gate+.1+radius&&inside)return
  }
  assert.fail('agent did not clear the gate at '+gate+' on axis '+axis)
}

test('a copied gate keeps its own jamb and light and permits pursuit through both walls after JSON restore',()=>{
  const w=rooms()
  const page=json(dispatch(w,{op:'capture',expectedVersion:w.map.version,offset:0}).capture)
  const copy=createWorld(json(restoreScene(source,[page],w.map.version).scene))
  attachments(copy)
  assert.deepEqual(copy.checkRoutes(routes).map(r=>r.pass),[true,true])
  cross(copy,0,.8,0)
  edit(copy,.7,-.65)
  attachments(copy)
  cross(copy,4,.7,-.65)
})

test('only the copied passage closes and an agent already between rooms follows its shifted reopening',()=>{
  const w=rooms()
  attachments(w)
  cross(w,0,.8,0)
  for(let i=0;i<120&&w.actors[1].center[0]<2.75;i++)step(w)
  assert.ok(w.actors[1].center[0]>=2.75)
  edit(w,.56)
  attachments(w)
  const [west,east]=w.checkRoutes(routes)
  assert.ok(west.pass)
  assert.equal(east.reason,'blocked')
  assert.equal(east.elementId,'east-jamb')
  const a=w.actors[1]
  for(let i=0;i<100;i++){
    const [x]=step(w)
    assert.ok(x>.42&&x<=4-.1-a.motor.radius+1e-8)
    assert.ok(a.input.visible)
  }
  edit(w,.7,.25)
  attachments(w)
  assert.deepEqual(w.checkRoutes(routes).map(r=>r.pass),[true,true])
  cross(w,4,.7,.25)
})

test('the other axis respects a solid shutter across the whole aperture, including during lateral steering',()=>{
  const w=rooms(2),a=w.actors[1]
  cross(w,0,.8,0,2)
  for(let i=0;i<120&&a.center[2]<2.75;i++)step(w)
  assert.ok(a.center[2]>=2.75)
  const shutter={center:[.25,1.1,4],dimensions:[.7,2.2,.2]}
  w.editElements([
    {id:'east-gate',set:{opening:{width:.7,offset:.25}}},
    {id:'shutter',add:shutter}
  ],w.map.version)
  const [west,east]=w.checkRoutes(routes)
  assert.ok(west.pass)
  assert.equal(east.reason,'blocked')
  assert.equal(east.elementId,'shutter')
  for(let i=0;i<180;i++){
    const [,,z]=step(w)
    assert.ok(z>.42&&z<=4-.1-a.motor.radius+1e-8)
    assert.equal(a.input.visible,false)
    assert.equal(a.input.fire,false)
  }
  w.editElements([{id:'shutter',remove:true}],w.map.version)
  assert.ok(w.checkRoutes(routes)[1].pass)
  cross(w,4,.7,.25,2)
})
