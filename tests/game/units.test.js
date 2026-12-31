import test from 'node:test'
import assert from 'node:assert/strict'
import {createDrawPlan} from '../../engine/game/draw.js'
import {createUnits} from '../../engine/game/units.js'

const close=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<=tol,`${a} vs ${b}`)
function vector(a,b,tol){
  assert.equal(a.length,3)
  for(let i=0;i<3;i++)close(a[i],b[i],tol)
}

test('metres per native unit, translation only for points, positive yaw turns right',()=>{
  const units=createUnits({scale:.01,position:[3,-7,5],yaw:Math.PI/2})
  const {toWorld:w,toLocal:l}=units
  vector(w.point([0,0,-200]),[5,-7,5])
  vector(l.point([5,-7,5]),[0,0,-200])
  vector(w.direction([0,0,-1]),[1,0,0])
  vector(w.velocity([120,35,0]),[0,.35,1.2])
  vector(w.gravity(980),[0,-9.8,0])
  vector(l.gravity(9.8),[0,-980,0])
  close(w.length(320),3.2)
  close(l.length(3.2),320)
  units.set({pitch:Math.PI/2,scale:.01})
  vector(w.direction([0,0,-1]),[0,1,0])
  vector(l.gravity(9.8),[0,0,980])
  vector(w.acceleration(l.gravity(9.8)),[0,-9.8,0])
})

test('camera basis from draw.js agrees at 512 orientations including roll',()=>{
  const plan=createDrawPlan(), assets=new Map()
  const u=createUnits(), position=[2,3,-4]
  const axes=[[1,0,0],[0,1,0],[0,0,1]]
  const input=[12.3,-50,20]
  for(let i=0;i<512;i++){
    const pose={position,yaw:i*.52,pitch:Math.PI*(i-256)/512,roll:-i*.4,scale:.01+i*.0002}
    const {frame}=plan(assets,1280,720,pose,[])
    u.set(pose)
    vector(u.toWorld.point([0,0,0]),[frame[3],frame[7],frame[11]])
    for(let k=0;k<3;k++){
      vector(u.toWorld.direction(axes[k]),frame.subarray(4*k,4*k+3),5e-8)
    }
    for(const key of ['point','velocity','acceleration','direction']){
      vector(u.toLocal[key](u.toWorld[key](input)),input)
      vector(u.toWorld[key](u.toLocal[key](input)),input)
    }
  }
})

test('spheres and vectors support reusable outputs, aliasing and atomic pose changes',()=>{
  const position=[0,1,0]
  const u=createUnits({scale:.002,position,roll:Math.PI/2})
  const {toLocal,toWorld}=u
  position[1]=42
  const sphere={center:[50,0,0],radius:200}
  const out={id:4,center:new Float32Array(3)}
  const center=out.center
  assert.equal(toWorld.sphere(sphere,out),out)
  assert.equal(out.center,center)
  assert.equal(out.id,4)
  vector(center,[0,1.1,0],1e-6)
  close(out.radius,.4)
  toLocal.sphere(out,out)
  vector(center,sphere.center,2e-5)
  close(out.radius,200)
  const v=new Float64Array([1,2,-3])
  assert.equal(toLocal.velocity(toWorld.velocity(v,v),v),v)
  vector(v,[1,2,-3])
  assert.throws(()=>u.set({position:[0,0,0],pitch:Infinity}),/pitch/)
  vector(toWorld.point([0,0,0]),[0,1,0])
  assert.equal(u.scale,.002)
  assert.equal(u.set({}),u)
  assert.equal(u.toLocal,toLocal)
  assert.equal(u.scale,1)
  assert.deepEqual(toWorld.sphere(sphere),sphere)
})

test('projectile paths agree after simultaneous unit and gravity conversion',()=>{
  const u=createUnits({scale:.003,position:[45,0,-25],yaw:1,pitch:-.45,roll:1.55})
  const p=[15,5,21], v=[3,9,-2]
  const localP=u.toLocal.point(p), localV=u.toLocal.velocity(v), localG=u.toLocal.gravity(9.81)
  for(let i=0;i<=120;i++){
    const t=i/120
    const a=localP.map((x,k)=>x+localV[k]*t+.5*localG[k]*t*t)
    const b=p.map((x,k)=>x+v[k]*t-(k===1?.5*9.81*t*t:0))
    vector(u.toWorld.point(a),b)
  }
})

test('invalid metric transforms and outputs fail before modifying destination',()=>{
  for(const scale of [NaN,Infinity,-.1,0,[1,1,1],1e-40])assert.throws(()=>createUnits({scale}),/scale/)
  assert.throws(()=>createUnits({position:[0,1]}),/XYZ/)
  assert.throws(()=>createUnits({roll:NaN}),/roll/)
  const {toWorld:w}=createUnits({scale:10})
  const dest=[3,4,5]
  assert.throws(()=>w.point([1,2,NaN],dest),/point/)
  assert.throws(()=>w.velocity([0,0,1e30],dest),/output/)
  assert.throws(()=>w.gravity(-3,dest),/gravity/)
  assert.throws(()=>w.sphere({radius:-1,center:[0,0,0]},{center:dest}),/magnitude/)
  assert.throws(()=>w.point([0,0,0],new Uint8Array(3)),/floating/)
  assert.deepEqual(dest,[3,4,5])
})
