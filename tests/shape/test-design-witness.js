import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {clearanceWitness} from '../../engine/design-witness.js'
import {basis} from '../../engine/design-geometry.js'

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,x+' != '+y)
const run=(a,b,reverse=false,opts={},joint={})=>{
 const design={unit:'mm',parts:[
  {part:7,name:'first',at:[0,0,0],...a},
  {part:28,name:'second',...b}
 ]}
 const pair=reverse?{a:'second',b:'first'}:{a:'first',b:'second'}
 const motionCheck={pairs:[pair],sweep:true,witness:true,samples:2,...opts}
 return design3d({design,joints:[{part:'second',shift:[8,0,0],...joint}],motionCheck}).motionCheck.sweep
}
const box={size:[2,6,6],rotate:[0,0,90]}
const ball={radius:1}
function check(a,b,gap,progress){
 for(const reverse of [false,true]){
  const {minimum,witness:w}=run(a,b,reverse)
  near(minimum.gap,gap)
  near(minimum.p,progress)
  assert.ok(w)
  near(Math.hypot(...w.normal),1)
  assert.deepEqual([w.partA,w.partB],reverse?[28,7]:[7,28])
  for(let k=0;k<3;k++)near(w.pointB[k]-w.pointA[k],w.normal[k]*gap)
  for(const key of ['A','B']){
   const first=w['part'+key]===7
   const part=first?a:b
   const center=first?[0,0,0]:[b.at[0]+progress*8,...b.at.slice(1)]
   const [x,y,z]=w['point'+key].map((v,i)=>v-center[i])
   const local=w['local'+key]
   const expected=part.rotate?[y,-x,z]:[x,y,z]
   expected.forEach((v,i)=>near(local[i],v))
   if(part.size)near(Math.max(...local.map((v,i)=>Math.abs(v)-part.size[i]/2)),0)
   else near(Math.hypot(...local),part.radius)
  }
 }
}
check(ball,{...ball,at:[-4,0,0]},-2,.5)
check(ball,{...ball,at:[-4,2,0]},0,.5)
check(ball,{...ball,at:[-4,5,0]},3,.5)
check(box,{...ball,at:[-4,2,0]},0,1/8)
check(box,{...ball,at:[-4,.5,0]},-1.5,1.5/8)
check(box,{...ball,at:[-4,4,7]},4,1/8)
check(box,{size:[2,2,2],at:[-4,1,0]},-1,1/8)
const other={...ball,at:[-4,3,0]}
assert.equal(run(ball,other,false,{witness:false}).witness,undefined)
assert.throws(()=>run(ball,other,false,{witness:1}),/motionCheck.witness/)
assert.throws(()=>run(ball,other,false,{sweep:false}),/motionCheck.witness/)
assert.equal(run(ball,other,false,{}, {drive:'p*p'}).witness,null)
assert.equal(run(ball,{...other,height:1}).witness,null)
// A stale distance cannot be paired with the current surface positions.
assert.equal(clearanceWitness(i=>({axes:basis,radius:1,center:[i*4,0,0]}),{a:0,b:1,gap:3}),null)
console.log('Sweep witness OK · part IDs, local surfaces, tangency, overlap, reversal and unresolved pairs')
