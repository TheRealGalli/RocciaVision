import assert from 'node:assert/strict'
import {makeMesh,example,run} from '../../engine/studio11/geometry.js'

const sub=(a,b)=>a.map((v,i)=>v-b[i])
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const unit=a=>a.map(x=>x/Math.hypot(...a))
const near=(x,y,tol=1e-10)=>assert(Math.abs(x-y)<tol,x+' != '+y)
const at=(list,i)=>list.slice(3*i,3*i+3)

// Weld only by position. Caps and sharp faces own their normals, but their
// edges must be closed, each incident triangle traversing in opposite order.
function audit(desc,chi=2) {
  const {positions:p,indices:f,normals:n}=makeMesh(desc)
  assert(p.length===n.length && p.length%3===0 && f.length%3===0)
  assert(p.every(Number.isFinite) && n.every(Number.isFinite))
  const ids=new Map(),edges=new Map(),weld=[]
  for(let i=0;i<p.length/3;i++){
    const xyz=at(p,i).join(',')
    if(!ids.has(xyz))ids.set(xyz,ids.size)
    weld.push(ids.get(xyz))
    near(Math.hypot(...at(n,i)),1)
  }
  let volume=0
  for(let i=0;i<f.length;i+=3){
    const tri=f.slice(i,i+3)
    const [a,b,c]=tri.map(k=>at(p,k))
    const face=cross(sub(b,a),sub(c,a))
    volume+=dot(a,face)/6
    for(let j=0;j<3;j++){
      const u=weld[tri[j]],v=weld[tri[(j+1)%3]]
      assert(Number.isInteger(u) && u!==v)
      assert(dot(face,at(n,tri[j]))>0,'flipped vertex normal on '+desc.type)
      const key=Math.min(u,v)+'/'+Math.max(u,v)
      const edge=edges.get(key)??{count:0,balance:0}
      edge.count++
      edge.balance+=Math.sign(u-v)
      edges.set(key,edge)
    }
  }
  assert(volume>0)
  for(const edge of edges.values())assert(edge.count===2 && edge.balance===0)
  assert.equal(ids.size-edges.size+f.length/3,chi)
  return volume
}
const box={type:'box',size:[2,3,4]}
near(audit(box),24)
near(run(box).area,52)
assert.deepEqual(run(box).bounds,{min:[-1,-1.5,-2],max:[1,1.5,2]})
const cylinder={type:'cylinder',height:2,radius:1,segments:24}
const pipe={...cylinder,type:'ring',innerRadius:.65}
const disk=12*Math.sin(Math.PI/12)
near(audit(cylinder),2*disk)
near(audit(pipe,0),2*disk*(1-.65**2))
for (const bevelSegments of [1,3,7]) {
  const bevel={round:.12,bevelSegments}
  assert(audit({...box,...bevel})<24)
  assert(audit({...cylinder,...bevel})<2*disk)
  assert(audit({...pipe,...bevel},0)<2*disk*(1-.65**2))
}
for(const segments of [3,5,16,48]) {
  const ball={type:'sphere',radius:1,segments}
  audit(ball)
  const {positions,normals}=makeMesh(ball)
  assert.deepEqual(positions,normals)
  if(segments===48)near(run(ball).area,4*Math.PI,.05)
}
const open={type:'sweep',points:[[0,0,0],[0,2,0]],segments:24,radius:.4}
near(audit(open),2*disk*.16)
audit({...open,radius:.01,points:[[0,0,0],[0,1,0],[0,2,0],[.01,2.1,0],[.5,2.1,.03],[.56,2,1]]})
audit(example,0)
const loop=makeMesh(example)
assert.deepEqual(makeMesh({...example,points:[...example.points,example.points[0]]}),loop)
assert.equal(loop.positions.length/3,example.points.length*example.segments)
assert.equal(loop.indices.length/3,2*example.points.length*example.segments)

// Independent check of the seam. Transport by consecutive reflections,
// then measure the residual roll per metre on every edge, including the last.
const {points,segments}=example
const directions=points.map((a,i)=>unit(sub(points[(i+1)%points.length],a)))
const tangents=directions.map((a,i)=>unit(a.map((x,j)=>x+directions.at(i-1)[j])))
const reflect=(u,v)=>u.map((x,j)=>x-2*v[j]*dot(u,v))
const roll=points.map((a,i)=>{
  const j=(i+1)%points.length
  const u=at(loop.normals,i*segments),v=at(loop.normals,j*segments)
  const d=directions[i]
  const u1=reflect(u,unit(d.map((x,k)=>x+tangents[i][k])))
  const u2=reflect(u1,unit(d.map((x,k)=>x+tangents[j][k])))
  near(dot(u,tangents[i]),0)
  return Math.atan2(dot(tangents[j],cross(u2,v)),dot(u2,v))/Math.hypot(...sub(points[j],a))
})
assert(Math.abs(roll[0])>1e-5)
for(const v of roll)near(v,roll[0])

const triangle={type:'mesh',positions:[0,0,0,1,0,0,0,1,0],indices:[0,1,2]}
const explicit=makeMesh(triangle)
near(run(triangle).area,.5)
assert.deepEqual(explicit.normals,[0,0,1,0,0,1,0,0,1])
explicit.positions[0]=42
explicit.indices[2]=0
assert.equal(triangle.positions[0],0)
assert.equal(triangle.indices[2],2)
assert.deepEqual(makeMesh({...triangle,normals:explicit.normals.map(x=>2*x)}).normals,explicit.normals)
const broken=[
  null,[],{type:'constructor'},{...box,extra:1},{...box,size:[1,2]},{...box,size:[1,-1,1]},
  {...box,round:1},{...pipe,round:.18},{...pipe,innerRadius:1},{...pipe,innerRadius:0},
  {...cylinder,segments:1.5},{...cylinder,segments:257},{...cylinder,height:null},
  {...cylinder,bevelSegments:17},{...open,closed:true},{...open,closed:1},{...open,radius:NaN},
  {...example,points:[[1,0,0],[2,0,0],[1,0,0]]},
  {...open,points:[[0,0,0],[0,1,0],[0,1,0]]},{...open,points:[[0,0,0],[1,0,0],[0,0,0]]},
  {...open,points:Array(4097).fill([0,1,0])},
  {...open,segments:256,points:Array.from({length:260},(_,i)=>[i,0,0])},
  {...triangle,indices:[0,1,3]},{...triangle,indices:[0,0,2]},{...triangle,indices:[0,1,.5]},
  {...triangle,indices:[0,1,2,0]},{...triangle,normals:Array(9).fill(0)},
  {...triangle,positions:[0,0,0,1,0,0,2,0,0]},{...triangle,positions:Array(3*65536+1)},
  {...triangle,indices:Array(3*131072+1)},{...triangle,positions:Array(9)},
  {...triangle,positions:[0,0,0,1,0,0,0,Infinity,0]}
]
let traps=0
function trap(){traps++; throw Error('unexpected accessor')}
broken.push(new Proxy(box,{get:trap,getPrototypeOf:trap}),{get type(){trap()}},
  {...open,points:[new Proxy([0,0,0],{get:trap}),[0,1,0]]},
  {...triangle,indices:Object.defineProperty([0,1,2],0,{get:trap})})
for(const d of broken)assert.throws(()=>makeMesh(d),/geometry:/)
assert.equal(traps,0)
assert.deepEqual(JSON.parse(JSON.stringify(run(example))),run(example))
console.log('geometry OK · watertight topology, winding, normals, caps, closure, input bounds')
