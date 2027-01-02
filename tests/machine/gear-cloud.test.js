import {test} from 'node:test'
import assert from 'node:assert/strict'
import {gearCloud} from '../../engine/machine/gear-cloud.js'
import {gearMesh} from '../../engine/machine/mesh.js'
import {compileRotors} from '../../engine/machine/player.js'

const spec={module:.002,driver:20,driven:40,pressureDeg:20,torque:1,phase:.25}
const mesh=gearMesh(spec)
const options={count:30000,thickness:.008,boreA:.007,boreB:.014,scale:6000}
const close=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b)
test('RVP prefix stability, cap and wall orientation, true shaft bores, SI scale',()=>{
  const {count,scale,thickness,boreA,boreB}=options
  const p=gearCloud(mesh,options)
  assert.ok(p instanceof Float32Array)
  assert.equal(p.length,12*count)
  assert.deepEqual(p.slice(0,12000),gearCloud(mesh,{...options,count:1000}))
  const seen=new Set()
  for(let i=0;i<p.length;i+=12){
    const id=p[i+11]
    assert.ok(id===1 || id===2)
    const r0=id===1?boreA:boreB
    const x=p[i]/scale-(id===1?-1:1)*mesh.centerDistance/2
    const y=p[i+1]/scale,z=p[i+2]/scale,r=Math.hypot(x,y)
    assert.ok(r>=r0-1e-8 && r<=spec.module+(id===1?mesh.pitchRadiusA:mesh.pitchRadiusB)+1e-8)
    assert.ok(Math.abs(z)<=thickness/2+1e-8)
    for(const k of [3,7,8,9,10])assert.ok(p[i+k]>=0 && p[i+k]<=1)
    const nx=p[i+4],ny=p[i+5],nz=p[i+6]
    close(Math.hypot(nx,ny,nz),1)
    if(nz){
      close(z,nz*thickness/2)
      seen.add(id+'cap'+nz)
    }else if(Math.abs(r-r0)<1e-8){
      close(nx,-x/r);close(ny,-y/r)
      seen.add(id+'bore')
    }else{
      assert.ok(nx*x+ny*y>=-1e-8)
      seen.add(id+'wall')
    }
  }
  assert.equal(seen.size,8)
})

test('involute mesh phase moves every sampled point and normal as a single native rotor',()=>{
  const options2={...options,count:4000,boreA:0}
  const rest=gearCloud(mesh,options2)
  const target=gearMesh({...spec,phase:-1.64})
  const expected=gearCloud(target,options2)
  const d=mesh.centerDistance*options.scale/2
  const player=compileRotors(rest,[{part:1,axis:'z',shaft:'a',pivot:[-d,0,0]},{part:2,axis:'z',shaft:'b',pivot:[d,0,0]}])
  const actual=player([{id:'a',angle:target.angleA-mesh.angleA},{id:'b',angle:target.angleB-mesh.angleB}])
  for(let i=0;i<actual.length;i++)close(actual[i],expected[i],.00007)
})

test('exact extruded square with circular bore gives analytic cap area, side normals and radial moment',()=>{
  const profile=[[-1,-1],[1,-1],[1,1],[-1,1],[-1,-1]]
  const input={centerDistance:4,angleA:0,angleB:0,profileA:profile,profileB:profile}
  const n=32768, bore=.8
  const p=gearCloud(input,{count:n,scale:1,thickness:1,boreA:bore,boreB:bore})
  let caps=0,r2=0
  for(let i=0;i<p.length;i+=12){
    const x=p[i]-(p[i+11]===1?-2:2), y=p[i+1], r=Math.hypot(x,y)
    assert.ok(r>bore-1e-6 && Math.max(Math.abs(x),Math.abs(y))<=1)
    if(p[i+6]){
      caps++;r2+=r*r
    }else if(Math.abs(r-bore)>1e-6){
      close(p[i+4]*x+p[i+5]*y,1)
    }
  }
  const cap=4-Math.PI*bore*bore
  close(caps/n,2*cap/(2*cap+8+2*Math.PI*bore),.0002)
  close(r2/caps,(8/3-Math.PI*bore**4/2)/cap,.002)
})

test('rejects invalid input, non-polar geometry, clipping, and malformed bores',()=>{
  for(const patch of [{count:99},{count:1e6+1},{count:101.5},{thickness:0},{scale:1e6},{boreA:-1},{boreB:.04},{other:0}]){
    assert.throws(()=>gearCloud(mesh,{...options,...patch}),/gearCloud/)
  }
  for(const patch of [{angleA:NaN},{centerDistance:'1'},{profileA:mesh.profileA.slice(1)},{profileB:mesh.profileB.slice().reverse()}]){
    assert.throws(()=>gearCloud({...mesh,...patch},options),/gearCloud/)
  }
  const profile=[[-1,-1],[1,-1],[1,1],[-1,1],[-1,-1]]
  assert.throws(()=>gearCloud({...mesh,profileA:profile},{...options,scale:1,boreA:1.05}),/bore intersects/)
  assert.throws(()=>gearCloud(mesh,{...options,get count(){assert.fail()}}),/data property/)
})
