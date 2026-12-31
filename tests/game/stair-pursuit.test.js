import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'

// Same metric flight as bench-stairs. Author each orientation independently so
// a bad map rotation cannot be hidden by repeating it in the expectations.
const dt=1/120
const ai={style:'pressure',spacing:.7}
function point(x,y,z,turns){
  return [[x,y,z],[-z,y,x],[-x,y,-z],[z,y,-x]][turns]
}
function scene({turns=0,up=true,offset=0,dimension=3,motor={},playerMotor={}}={}){
  const center=(x,y)=>point(x,y,0,turns)
  const size=(x,y)=>turns%2?[3,y,x]:[x,y,3]
  const end=(high,z)=>point(high?5:-1,high?2.4:0,z,turns)
  const plane=dimension===2?.25:0
  return {
    dimension,
    elements:[
      {id:'flight',center:center(1.92,1.2),dimensions:size(3.84,2.4),
        stairs:{count:12,axis:turns%2?'z':'x',reverse:turns>=2}},
      {id:'floor',center:center(-3,-.1),dimensions:size(6,.2),
        attach:{to:'flight',anchor:'stairsStart'}},
      {id:'top',center:center(6.84,2.3),dimensions:size(6,.2),
        attach:{to:'flight',anchor:'stairsEnd'}}
    ],
    player:{position:end(up,plane),health:1e6,motor:playerMotor},
    actors:[{position:end(!up,plane+offset),motor,ai}]
  }
}

function pursue(world,{turns,up},translation=[0,0,0]){
  const a=world.actors[1],m=a.motor,plane=m.position[2]
  const destination=up?'top':'floor'
  const k=turns%2?2:0
  const levels=new Set([up?0:12])
  const describe=()=>JSON.stringify({turns,up,tick:world.clock.tick,position:m.position,input:a.input})
  let guided=0
  for(let i=0;i<480;i++){
    world.advance(dt)
    if(a.input.stairs!==undefined){
      assert.equal(a.input.stairs,'flight')
      guided++
    }
    if(a.input.jump||m.jumped||!m.grounded||m.stuck)assert.fail(describe())
    if(m.dimension===2)assert.equal(m.position[2],plane)
    const level=Math.round(m.position[1]/.2)
    if(Math.abs(level*.2-m.position[1])>=1e-7)assert.fail(describe())
    levels.add(level)
    const along=(m.position[k]-translation[k])*(turns>=2?-1:1)
    if(up?along<3.84:along>0)continue
    if(world.boxes.find(b=>b.id===m.groundId)?.elementId!==destination)continue
    assert.ok(guided>0,describe())
    assert.equal(level,up?12:0)
    assert.equal(levels.size,13)
    assert.equal(a.recoveries,0)
    return
  }
  assert.fail('pursuer never reached '+destination+' '+describe())
}

test('pressure pursuit walks all twelve steps in four headings from centre and side',()=>{
  for(const turns of [0,1,2,3])for(const up of [true,false])for(const offset of [0,1.1]){
    const options={turns,up,offset}
    pursue(createWorld(scene(options)),options)
  }
})

test('in XY pursuit stays on its own plane, walks up and clears the last descending tread',()=>{
  for(const turns of [0,2])for(const up of [true,false]){
    const options={turns,up,dimension:2}
    pursue(createWorld(scene(options)),options)
  }
})

test('stairs require the pursuer’s actual motor profile independently of the target',()=>{
  for(const up of [true,false]){
    const options={turns:1,up,offset:1.1,motor:{stepHeight:.2,maxSpeed:4,radius:.4},
      playerMotor:{stepHeight:.1}}
    pursue(createWorld(scene(options)),options)
    const w=createWorld(scene({up,motor:{stepHeight:.199}}))
    const result=w.checkRoutes([{id:'player',stairs:'flight',reverse:!up},
      {id:'pursuer',stairs:'flight',actor:1,reverse:!up}])
    assert.deepEqual(result.map(r=>r.pass),[true,false])
    for(let i=0;i<120;i++){
      w.advance(dt)
      assert.notEqual(w.actors[1].input.stairs,'flight')
    }
  }
})

test('pursuit uses the published rotation and its attached landings before the first tick',()=>{
  const translate=[12,0,-6]
  for(const up of [true,false]){
    const options={turns:1,up,offset:1.1},config=scene(options)
    config.elements=scene().elements
    for(const a of [config.player,...config.actors])
      a.position=a.position.map((x,k)=>x+translate[k])
    const w=createWorld(config)
    dispatch(w,{op:'edit',expectedVersion:0,transform:{
      ids:['flight'],quarterTurns:1,pivot:[0,0,0],translate
    }})
    assert.equal(w.clock.tick,0)
    assert.equal(w.map.version,1)
    pursue(w,options,translate)
  }
})

test('entry from the opposite side does not pin light or fast pursuers mid-flight',()=>{
  for(const up of [false,true])for(const motor of [{radius:.2,maxSpeed:4},{radius:.4,maxSpeed:24}]){
    const options={turns:0,up,offset:-1.1,motor}
    pursue(createWorld(scene(options)),options)
  }
})
