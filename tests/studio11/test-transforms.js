import assert from 'node:assert/strict'
import {poses,example,run} from '../../engine/studio11/transforms.js'

const part={id:'a',mesh:'bar',material:'iron'}
const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
const near=(a,b)=>{
  assert.equal(a.length,b.length)
  for (let i=0;i<b.length;i++) assert.ok(Math.abs(a[i]-b[i])<1e-10,a+' != '+b)
}
const origin=m=>m.slice(12,15)
const at=(o,t=0)=>poses([{...part,...o}],t)[0].matrix
assert.deepEqual(poses([],1),[])
assert.deepEqual(poses([part]),[{...part,matrix:identity}])
near(at({rotation:[90,90,90],position:[3,-1,4],scale:[2,3,4]}),
  [0,0,-2,0,0,3,0,0,4,0,0,0,3,-1,4,1])

// Keep nonuniform scale ahead of the child's rotation in world space.
const leaf={...part,id:'b',parent:'a',position:[1,1,1],rotation:[0,0,45]}
const root={...part,position:[2,1,-1],rotation:[0,0,90],scale:[2,3,4]}
const sibling={...part,id:'c',parent:'a',position:[-1,2,0]}
const tree=[leaf,sibling,root]
const mirrored=poses([leaf,{...part,scale:[-1,2,-3]}])
near(origin(mirrored[0].matrix),[-1,2,-3])
assert.deepEqual(at({scale:[-1,1,1]}),[-1,...identity.slice(1)])
const snapshot=JSON.stringify(tree)
const found=poses(tree,0)
assert.deepEqual(found.map(p=>p.id),['b','c','a'])
near(origin(found[0].matrix),[-1,3,3])
near(origin(found[1].matrix),[-4,-1,-1])
const r=Math.SQRT1_2
near(found[0].matrix.slice(0,8),[-3*r,2*r,0,0,-3*r,-2*r,0,0])
assert.deepEqual(poses([root,leaf,sibling]),[found[2],found[0],found[1]])
assert.equal(JSON.stringify(tree),snapshot)
found[0].matrix[12]=99
assert.equal(JSON.stringify(tree),snapshot)
near(origin(poses(tree)[0].matrix),[-1,3,3])

const motion={start:1,end:3,offset:[0,8,0],spin:[180,0,0]}
const moving={rotation:[0,0,90],position:[1,0,0],motion}
near(at(moving,.2),[0,1,0,0,1,0,0,0,0,0,-1,0,1,8,0,1])
near(origin(at(moving,1.5)),[1,6.75,0])
near(at(moving,2),[0,1,0,0,0,0,1,0,1,0,0,0,1,4,0,1])
assert.deepEqual(at(moving,3),at({position:moving.position,rotation:moving.rotation}))
assert.deepEqual(at(moving,4),at(moving,3))
const data=run(example)
assert.deepEqual(data,JSON.parse(JSON.stringify(data)))
assert.deepEqual(data,run(example))
near(origin(data.poses[2].matrix),[.25*r,.25*r,0])
near(origin(poses(example.instances,2)[2].matrix),[0,.3,0])
near(origin(poses(example.instances,1)[2].matrix),[.2,0,0])
const hinge={type:'hinge',axis:[1,1,1],start:0,end:1,from:0,to:120,pivot:[2,1,3]}
near(at({joint:hinge},1),[0,1,0,0,0,0,1,0,1,0,0,0,-1,-1,2,1])
const slide={type:'slide',axis:[0,-2,0],start:1,end:2,from:-1,to:2}
near(origin(at({rotation:[0,0,90],scale:[3,4,5],joint:slide},1.5)),[.5,0,0])
const combined={joint:slide,motion:{start:0,end:2,offset:[1,0,0],spin:[0,0,180]}}
near(origin(at(combined,1)),[-.5,0,0])
near(origin(at(combined,2)),[0,-2,0])

assert.throws(()=>poses([part,part]),/duplicate/)
assert.throws(()=>poses([leaf]),/missing parent/)
assert.throws(()=>at({parent:'a'}),/cycle/)
assert.throws(()=>poses([leaf,{...part,parent:'b'}]),/cycle/)
assert.throws(()=>poses(new Array(16385)),/16384/)
assert.throws(()=>poses(new Array(2)),/dense/)
assert.throws(()=>poses([root,leaf],Infinity),/time/)
assert.throws(()=>run({instances:[part],time:null}),/time/)
for (const id of ['','1bad','__proto__','prototype','constructor','toString','a.b','a/b','a'.repeat(65)])
  for (const key of ['id','mesh','material','parent']) assert.throws(()=>at({[key]:id}),/invalid ID/)
for (const invalid of [
  {unknown:1},{position:[1,2,3,4]},{rotation:[0,0,NaN]},{position:[1,'2',3]},
  {scale:0},{scale:[0,1,1]},{scale:[1,1,-1e-8]},{motion:null},{motion:{...motion,end:1}},
  {motion:{...motion,spin:null}},{motion:{start:0,end:1}},{motion:{...motion,offset:[1,,0]}},
  {joint:{...slide,type:'bad'}},{joint:{...slide,pivot:[1,2,3]}},{joint:{...hinge,axis:[0,0,0]}},
  {joint:{...hinge,to:Infinity}},{joint:{...hinge,end:0}},{joint:{...hinge,pivot:null}}
]) assert.throws(()=>at(invalid))
let read=false
const accessor={...part,get rotation(){read=true;return [0,0,0]}}
assert.throws(()=>poses([accessor]),/JSON/)
assert.equal(read,false)
for(const [v,error] of [[1e7,/overflow/],[1e-7,/degenerate/]])
  assert.throws(()=>poses([{...part,scale:[v,v,v]},{...leaf,scale:[v,v,v]}]),error)

// A full reverse-ordered dependency chain uses a bounded explicit stack.
const chain=Array.from({length:16384},(_,i)=>({...part,id:'p'+i,position:[1,0,0],
  ...(i<16383 ? {parent:'p'+(i+1)} : {})}))
const full=run({instances:chain,time:0})
assert.equal(full.count,16384)
assert.equal(full.poses.length,16)
assert.equal(full.omitted,16368)
assert.equal(full.poses[0].matrix[12],16384)
assert.equal(full.poses[15].matrix[12],16369)
chain.at(-1).parent='p0'
assert.throws(()=>poses(chain),/cycle/)
