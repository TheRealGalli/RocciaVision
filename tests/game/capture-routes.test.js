import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {restoreScene} from '../../engine/game/map-check.js'

const json=value=>JSON.parse(JSON.stringify(value))
const ai={style:'pressure',spacing:.7}
const dt=1/120
function restart(world,original){
  const expectedVersion=world.map.version,pages=[]
  for(let offset=0;offset!==null;){
    const page=json(dispatch(world,{op:'capture',expectedVersion,offset}).capture)
    pages.push(page)
    if(page.next!==null)assert.equal(page.next,offset+64)
    offset=page.next
  }
  const {scene,version}=json(restoreScene(original,pages,expectedVersion))
  assert.equal(version,expectedVersion)
  const copy=createWorld(scene)
  assert.deepEqual(copy.map.lamps,world.map.lamps)
  return copy
}

test('capture keeps both mandatory stair routes and guidance when the lit landing and flight span pages',()=>{
  const original={
    bodyContacts:true,player:{position:[5.6,2.4,0],health:1e6},actors:[{position:[-1,0,0],ai}],
    requiredRoutes:[{id:'climb',stairs:'flight',actor:1},{id:'descend',stairs:'flight',reverse:true}],
    elements:[
      ...Array.from({length:62},(_,i)=>({id:'extra'+i,center:[2*i,0,20],dimensions:[1,1,1],solid:false})),
      {id:'base',center:[-3,-.1,0],dimensions:[6,.2,3],attach:{to:'flight',anchor:'stairsStart'}},
      {id:'top',center:[6.84,2.3,0],dimensions:[6,.2,3],attach:{to:'flight',anchor:'stairsEnd'},
        lamp:{offset:[.4,1.4,.1]}},
      {id:'flight',center:[1.92,1.2,0],dimensions:[3.84,2.4,3],stairs:{count:12}}
    ]
  }
  const w=createWorld(original)
  w.editElements([{id:'flight',set:{center:[2,1.2,0],dimensions:[4,2.4,3],stairs:{count:16}}}],w.map.version)
  const copy=restart(w,original),routes=copy.checkRoutes()
  assert.deepEqual(routes,w.checkRoutes())
  assert.deepEqual(routes.map(r=>[r.id,r.pass]),[['climb',true],['descend',true]])
  assert.ok(Math.abs(copy.map.lamps[0].position[0]-7.4)<1e-8)
  const before=copy.map
  assert.throws(()=>copy.editElements([{id:'flight',set:{stairs:{count:6}}}],before.version),/route climb failed/)
  assert.equal(copy.map,before)

  const a=copy.actors[1]
  let guided=false
  for(let i=0;i<240&&a.center[0]<4.35;i++){
    copy.advance(dt)
    guided||=a.input.stairs==='flight'
    assert.ok(a.motor.grounded&&!a.motor.stuck)
  }
  assert.ok(guided&&a.center[0]>=4.35)
  assert.ok(Math.abs(a.motor.position[1]-2.4)<1e-8)
})

test('restored narrow gap admits sight but stops the motor until reopened at a new offset',()=>{
  const original={
    bodyContacts:true,player:{position:[.25,0,-4],health:1e6},actors:[{position:[.25,0,2],ai}],
    boxes:[{min:[-50,-1,-50],max:[50,0,50]}],
    elements:[
      {id:'old',center:[2,.5,10],dimensions:[1,1,1]},
      {id:'door',center:[0,1.5,0],dimensions:[40,3,.2],opening:{width:1,height:2.2}},
      {id:'lamp',center:[0,2.3,0],dimensions:[.1,.1,.1],solid:false,
        attach:{to:'door',anchor:'openingTop'},lamp:{offset:[0,0,.2]}}
    ]
  }
  const w=createWorld(original),routes=[{id:'cross',through:'door',actor:1}]
  assert.ok(w.checkRoutes(routes)[0].pass)
  // Removing the first element can change the numeric collider IDs on restart.
  w.editElements([{id:'old',remove:true},{id:'door',set:{opening:{width:.59,offset:.25}}}],w.map.version)
  const copy=restart(w,original),a=copy.actors[1]
  const crossing=world=>world.checkRoutes(routes).map(({box,...result})=>result)[0]
  const blocked=crossing(copy)
  assert.deepEqual(blocked,crossing(w))
  assert.equal(blocked.pass,false)
  assert.equal(blocked.reason,'blocked')
  assert.equal(blocked.elementId,'door')
  const [ray,body]=copy.trace([0,a.motor.radius].map(radius=>({
    from:a.center,to:copy.player.center,radius,solidsOnly:true
  })))
  assert.equal(ray.type,'clear')
  assert.equal(body.elementId,'door')
  const clearance=.1+a.motor.radius
  for(let i=0;i<60;i++){
    copy.advance(dt)
    assert.ok(a.center[2]>=clearance-1e-8)
  }

  const opening={width:.68,offset:.45}
  copy.editElements([{id:'door',set:{opening}}],copy.map.version)
  assert.ok(crossing(copy).pass)
  assert.equal(copy.map.lamps[0].position[0],opening.offset)
  let inside=false
  for(let i=0;i<240&&a.center[2]>-clearance;i++){
    copy.advance(dt)
    if(Math.abs(a.center[2])<clearance-1e-8){
      inside=true
      assert.ok(Math.abs(a.center[0]-opening.offset)+a.motor.radius<=opening.width/2+1e-8)
    }
  }
  assert.ok(inside&&a.center[2]<=-clearance)
})
