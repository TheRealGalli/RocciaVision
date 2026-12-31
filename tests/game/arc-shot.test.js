import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'

// One turn of 120 degrees per step about a displaced hinge. The projectile
// moves along -Z within the height of the tab. Its XY position is fixed,
// so both the first impact time and its local point have a closed form.
// Native units are millimetres. No sampled pose is used as a reference.
const {sin,cos,asin,sqrt,PI}=Math
const turn=2*PI/3,mid=turn/2
const plate={box:{halfSize:[70,8,90]}}
const ring={cylinder:{radius:40,innerRadius:20,halfHeight:90}}
const floor={id:100,min:[-5,-1,-10],max:[5,0,10]}
const along=(angle=mid,r=.4,z=-3.95)=>[.1+r*cos(angle),.87+r*sin(angle),z]
function scene({shape=plate,hz=120,continuous=true,poseInterpolation=false,extra=[],walls=[]}={}){
  const dt=1/hz
  const w=createWorld({clock:{hz},poseInterpolation,boxes:[floor,...walls],actors:[{
    position:[0,0,-4],motor:{radius:.1},scale:.001,continuous,partFractures:true,
    motion:[{name:'hinge',firstPart:7,pivot:[100,-30,10]}],
    poses:[{driver:'cycle',period:2*dt,pose:{hinge:{rotate:[0,0,120]}}}],
    parts:[{id:7,anchor:[500,-30,10],multiplier:2,...shape},...extra]
  }]})
  const fire=(options={})=>w.combat.fire({owner:0,origin:along(),direction:[0,0,-1],
    speed:.08/dt,range:.08,damage:5,...options})
  return {w,dt,fire}
}
function near(a,b,tol=1e-6){
  assert.ok(Math.abs(a-b)<=tol,a+' vs '+b)
}
function vector(a,b,tol){
  assert.equal(a.length,3)
  for(let k=0;k<3;k++)near(a[k],b[k],tol)
}
const first=(r=0,angle=mid)=>(angle-asin((8+r)/400))/turn

test('real delayed flight strikes an eccentric tab between clear poses and fractures at the rest point',()=>{
  for(const hz of [30,120,240])for(const r of [0,3])for(const poseInterpolation of [false,true]){
    const {w,dt,fire}=scene({hz,poseInterpolation})
    const t=first(r),delay=.2
    const id=fire({delay:delay*dt,radius:r*.001,range:.024})
    w.advance(dt)
    assert.deepEqual(w.events.map(e=>e.type),['hit'])
    const h=w.lastHit
    assert.deepEqual([h.shot,h.target,h.part,h.damage,h.health],[id,1,7,10,90])
    near(h.time/dt,t)
    const n=[-sin(turn*t),cos(turn*t),0]
    vector(h.normal,n,3e-6)
    const centre=along(mid,.4,-3.95-.08*(t-delay))
    vector(h.point,centre.map((v,k)=>v-r*.001*n[k]))
    const rest=[100+sqrt(400**2-(8+r)**2),-22,50-80*(t-delay)]
    vector(h.local,rest,.001)
    vector(w.actors[1].impact.center,rest,.001)
  }
})

test('launch delay and range clip the available arc, and the empty chord stays clear',()=>{
  const {w,dt,fire}=scene()
  fire({delay:.2*dt,range:.023}) // expires at 0.4875, before first contact
  fire({delay:.6*dt,range:.02})  // fired after the tab passed
  fire({origin:along(mid,.2)})    // lies on centre chord, far inside actual orbit
  w.advance(dt)
  assert.deepEqual(w.events.map(e=>[e.type,e.shot]),[['expire',1],['expire',2],['expire',3]])
  vector(w.events.map(e=>e.time/dt),[.4875,.85,1])
  assert.equal(w.actors[1].health,100)
})

test('projectile launched inside an orbiting bore reaches its inner cylindrical wall first',()=>{
  const {w,dt,fire}=scene({shape:ring})
  const r=2,half=asin((20-r)/800),t=.5+2*half/turn
  fire({radius:r*.001,delay:.5*dt,range:.03})
  w.advance(dt)
  assert.deepEqual(w.events.map(e=>e.type),['hit'])
  const h=w.lastHit
  near(h.time/dt,t)
  vector(h.local,[500-20*sin(half),-30-20*cos(half),50-80*(t-.5)],.001)
  vector(h.normal,[-sin(mid+half),cos(mid+half),0],2e-5)
})

test('static cover ahead of the crossing wins, cover farther along the path does not',()=>{
  for(const f of [.25,.75]){
    const z=-3.95-.08*f
    const {w,dt,fire}=scene({walls:[{id:101,min:[.2,1.1,z-.001],max:[.4,1.3,z]}]})
    fire()
    w.advance(dt)
    const [e]=w.events
    if(f<first()){
      assert.deepEqual([e.type,e.box],['block',101])
      near(e.time/dt,f)
      assert.equal(w.actors[1].health,100)
    }else{
      assert.deepEqual([e.type,e.part],['hit',7])
      near(e.time/dt,first())
    }
  }
})

test('earlier rotating impact destroys the tab and a pending shot is retested against the core',()=>{
  const angle=70*PI/180
  const core={id:8,anchor:[100+400*cos(angle),-30+400*sin(angle),-10],radius:4}
  const {w,dt,fire}=scene({shape:{...plate,health:10},extra:[core]})
  fire({origin:along(angle)})
  fire()
  w.advance(dt)
  assert.deepEqual(w.events.map(e=>[e.type,e.shot,e.part]),[['hit',2,7],['break',2,7],['hit',1,8]])
  vector(w.events.map(e=>e.time/dt),[first(),first(),.7])
  assert.equal(w.actors[1].health,85)
})

test('hitscan and trace still see only the end pose, opt-out flights keep the chord approximation',()=>{
  const {w,dt,fire}=scene()
  const ray={from:along(),to:along(mid,.4,-4.03),ignore:0}
  assert.equal(w.trace([ray])[0].type,'clear')
  fire({speed:0,delay:.5*dt})
  fire({speed:0,origin:along(turn,.4,-3.8),range:.4})
  w.advance(dt)
  assert.deepEqual(w.events.map(e=>[e.type,e.shot]),[['hit',2],['expire',1]])
  assert.equal(w.trace([ray])[0].type,'clear')
  const old=scene({continuous:false})
  old.fire()
  old.fire({origin:along(mid,.2)})
  old.w.advance(old.dt)
  assert.deepEqual(old.w.events.map(e=>[e.type,e.shot]),[['hit',2],['expire',1]])
})
