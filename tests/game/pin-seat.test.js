import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {pinSeat} from '../../engine/game/pin-seat.js'

const near=(x,y,tol=1e-12)=>assert.ok(Math.abs(x-y)<tol,x+' vs '+y)
const shaft=(anchor=[0,0,0])=>({id:3,anchor,cylinder:{radius:4,halfHeight:8}})
const sleeve=()=>({id:5,anchor:[0,0,0],cylinder:{radius:6,innerRadius:4.1,halfHeight:5}})
function pair(x=0,z=0,scale=.001){
  return createWorld({actors:[{position:[0,0,-1],scale,parts:[shaft([x,0,z]),sleeve()]}]}).actors[1].parts
}

test('seat clearance follows actual dimensions, signed eccentricity and both axial ends',()=>{
  for(const scale of [.00002,.001,.1]){
    for(const dir of [-1,1]){
      const [pin,seat]=pair(dir*.04,dir*11,scale)
      const before=structuredClone([pin,seat])
      const r=pinSeat(pin,seat)
      assert.deepEqual([r.pin,r.seat,r.fits],[3,5,true])
      near(r.radialClearance,.1*scale)
      near(r.diametralClearance,.2*scale)
      near(r.offset,.04*scale)
      near(r.clearance,.06*scale)
      near(r.overlap,2*scale)
      assert.deepEqual([pin,seat],before)
      near(pinSeat(...pair(0,0,scale)).overlap,10*scale)
      for(const depth of [13,13.01]){
        const face=pinSeat(...pair(0,dir*depth,scale))
        assert.equal(face.overlap,0)
        assert.equal(face.fits,false)
        near(face.clearance,.1*scale)
      }
    }
  }
})

test('wall tangency is admissible, interference and oversized pins fail',()=>{
  for(const x of [.09999,.1,.10001]){
    const r=pinSeat(...pair(x))
    near(r.clearance,(.1-x)*.001)
    assert.equal(r.fits,x<=.1)
    if(x===.1)assert.equal(r.clearance,0)
  }
  const [pin,seat]=pair()
  pin.geometry.radius=seat.geometry.innerRadius+.0001
  const r=pinSeat(pin,seat)
  near(r.radialClearance,-.0001)
  near(r.clearance,-.0001)
  assert.equal(r.fits,false)
})

test('independent scaled actors, arbitrary antiparallel axes and world translation preserve a fit',()=>{
  const base=[10000,20,-7]
  const pin=shaft(),seat=sleeve()
  pin.cylinder.axis=[0,-3,-4]
  seat.cylinder.axis=[0,3,4]
  seat.cylinder.radius*=2
  seat.cylinder.innerRadius*=2
  seat.cylinder.halfHeight*=2
  // Offset of 0.05 mm made from transverse components 0.03 and 0.04.
  const move=[.03,.6*10+.8*.04,.8*10-.6*.04]
  const w=createWorld({actors:[
    {position:base.map((v,k)=>v+move[k]*.001),scale:.001,parts:[pin]},
    {position:base,scale:.0005,parts:[seat]}]})
  const r=pinSeat(w.actors[1].parts[0],w.actors[2].parts[0])
  near(r.offset,.00005,2e-12)
  near(r.clearance,.00005,2e-12)
  near(r.overlap,.003)
  assert.ok(r.fits)
})

test('joint shift, changed radii, yaw and interpolated frames respect the committed pose',()=>{
  const dt=1/120
  const w=createWorld({poseInterpolation:true,actors:[{position:[2,0,-3],yaw:.63,scale:.001,
    parts:[shaft(),sleeve()],motion:[{firstPart:3,name:'slide',scale:[.5,.5,2]}],
    poses:[{driver:'cycle',period:2*dt,pose:{slide:{shift:[2.11,0,0]}}}]}]})
  const parts=w.actors[1].parts
  const begin=pinSeat(...parts)
  near(begin.radialClearance,.0021)
  near(begin.overlap,.010)
  assert.ok(begin.fits)
  w.advance(dt)
  const end=pinSeat(...parts)
  near(end.clearance,-.00001,2e-10)
  assert.equal(end.fits,false)
  w.frame(.3)
  assert.deepEqual(pinSeat(...parts),end)
})

test('incompatible axes, inactive parts, invalid dimensions, IDs and coordinates fail explicitly',()=>{
  const [pin,seat]=pair()
  assert.throws(()=>pinSeat(seat,pin),/solid cylinder/)
  assert.throws(()=>pinSeat(pin,pin),/hollow cylinder/)
  for(const value of [null,{...pin,id:NaN},{...pin,center:[0,0,Infinity]},{...pin,health:0},
    {...pin,geometry:null},{...pin,geometry:{...pin.geometry,axis:[0,0,0]}},
    {...pin,geometry:{...pin.geometry,kind:'box'}},{...pin,geometry:{...pin.geometry,radius:-1}}])
    assert.throws(()=>pinSeat(value,seat),RangeError)
  for(const innerRadius of [0,-1,Infinity,seat.geometry.radius])
    assert.throws(()=>pinSeat(pin,{...seat,geometry:{...seat.geometry,innerRadius}}),RangeError)
  const w=createWorld({actors:[{parts:[shaft(),sleeve()],motion:[{firstPart:3,rotate:[0,.01,0]}]}]})
  assert.throws(()=>pinSeat(...w.actors[1].parts),/parallel/)
})
