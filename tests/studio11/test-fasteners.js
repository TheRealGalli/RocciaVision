import assert from 'node:assert/strict'
import {run,example} from '../../engine/studio11/fasteners.js'
import {makeMesh} from '../../engine/studio11/geometry.js'
import {poses} from '../../engine/studio11/transforms.js'

const sub=(a,b)=>a.map((x,k)=>x-b[k])
const dot=(a,b)=>a.reduce((s,x,k)=>s+x*b[k],0)
const length=a=>Math.hypot(...a)
const center=m=>m.slice(12,15)
const axis=m=>m.slice(4,7)
const advance=(m,y)=>center(m).map((x,k)=>x+y*m[k+4])
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10, x+' != '+y)
const same=(a,b)=>near(length(sub(a,b)),0)

function verify(input){
  const before=structuredClone(input)
  const out=run(input)
  assert.deepEqual(input,before)
  assert.deepEqual(JSON.parse(JSON.stringify(out)),out)
  const {meshes,materials,instances,connections}=out
  assert.equal(instances.length,connections.reduce((n,c)=>n+3+4*c.boltCount,0))
  const bounds={}
  for(const [name,desc] of Object.entries(meshes)){
    const {positions:p}=makeMesh(desc)
    assert.ok(p.every(Number.isFinite))
    const y=p.filter((_,k)=>k%3===1)
    bounds[name]=[Math.min(...y),Math.max(...y)]
    near(bounds[name][0],-desc.height/2)
    near(bounds[name][1],desc.height/2)
  }
  const world=new Map(poses(instances).map(o=>[o.id,o]))
  assert.equal(world.size,instances.length)
  for(const {mesh,material,matrix} of world.values()){
    assert.ok(Object.hasOwn(meshes,mesh) && Object.hasOwn(materials,material))
    assert.ok(matrix.every(Number.isFinite))
  }
  const face=(o,sign)=>advance(o.matrix,bounds[o.mesh][sign===1?1:0])
  for(const c of connections){
    const {id,start,end,boltCount,pitch,washerRadius}=c
    const direction=sub(end,start).map(x=>x/length(sub(end,start)))
    const tube=world.get(id+'_strut')
    same(axis(tube.matrix),direction)
    for(const sign of [-1,1]){
      const side=id+(sign<0?'_a':'_b')
      const plate=world.get(side+'_flange')
      same(face(plate,sign),sign<0?start:end)
      same(face(plate,-sign),face(tube,sign))
      for(let j=0;j<boltCount;j++){
        const bolt=world.get(side+'_bolt_'+j)
        const washer=world.get(side+'_washer_'+j)
        same(axis(bolt.matrix),direction)
        same(face(bolt,sign),face(washer,-sign))
        const radial=sub(face(washer,sign),face(plate,-sign))
        near(dot(radial,direction),0)
        near(length(radial),pitch)
        assert.ok(pitch-washerRadius>c.radius && pitch+washerRadius<c.flangeRadius)
        const next=world.get(side+'_washer_'+((j+1)%boltCount))
        assert.ok(length(sub(center(washer.matrix),center(next.matrix)))>2*washerRadius)
        const opposite=world.get(id+(sign<0?'_b':'_a')+'_bolt_'+j)
        const gap=sub(face(bolt,-sign),face(opposite,sign))
        assert.ok(sign*dot(gap,direction)>0)
        near(length(gap),sign*dot(gap,direction))
      }
    }
  }
  return out
}

const exampleResult=verify(example)
assert.deepEqual(run(example),exampleResult)
assert.equal(Object.keys(exampleResult.meshes).length,4)
const basic={start:[0,0,0],end:[0,1,0]}
for(const end of [[0,1,0],[0,-1,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1],
  [1e-12,-1e-13,1],[-1e-12,-1e-13,-1],[.3,.5,-.4],[0,.001,0]]){
  verify({start:[0,0,0],end,boltCount:3})
}
const max=verify({...basic,boltCount:24,phase:90})
const b=max.instances.find(o=>o.id==='link_a_bolt_0')
near(b.position[0],0)
near(b.position[2],max.connections[0].pitch)
const batch=verify({boltCount:5,connections:[{...basic,id:'a'},{...basic,id:'b',boltCount:4}]})
assert.deepEqual(batch.connections.map(x=>x.boltCount),[5,4])
const repeated={...basic,id:'same'}
for(const bad of [
  null,{},[],{...basic,end:[0,0,0]},{...basic,start:[0,1-1e-8,0]},
  {...basic,end:[1e7,0,0]},{...basic,end:[0,1,Infinity]},{...basic,start:[0,0]},
  {...basic,start:[0,,0]},{...basic,unknown:true},{...basic,id:'constructor'},
  {...basic,id:'prototype'},{...basic,id:'a'.repeat(49)},{...basic,boltCount:2},
  {...basic,boltCount:25},{...basic,boltCount:6.5},{...basic,phase:NaN},
  {...basic,boltRadius:.2},{...basic,boltRadius:.02,boltCount:24},
  {...basic,flangeRadius:.02},{...basic,flangeThickness:.5},
  {...basic,flangeThickness:.499},{...basic,radius:-1},{...basic,radius:null},
  {start:[0,0,0],end:[0,1e6,0],radius:500000},
  {connections:[{...repeated,boltCount:6}],boltCount:NaN},
  {connections:[repeated,repeated]},{connections:new Array(65)},{connections:[]},
  {connections:[basic]},{...basic,connections:[repeated]}
]) assert.throws(()=>run(bad),/fasteners/)
let touched=false
assert.throws(()=>run({...basic,get phase(){touched=true; return 0}}),/fasteners/)
assert.equal(touched,false)
console.log('fasteners OK · meshes, axes, seats, clearance, limits')
