import assert from 'node:assert/strict'
import {boxClearance} from '../../engine/design-box-clearance.js'
import {clearanceWitness} from '../../engine/design-witness.js'
import {designContact} from '../../engine/design-contact.js'
import {orientation} from '../../engine/design-geometry.js'

const near=(x,y,e=1e-9)=>assert.ok(Math.abs(x-y)<e,x+' != '+y)
const body=(angles,size)=>({axes:orientation(angles),size,center:[0,0,0]})
const unit=body([0,0,0],[2,2,2])
const turned=body([90,0,90],[2,2,2])
const test=(a,b,x,v,p,gap)=>{
 const minimum=boxClearance(a,b,x,v)
 near(minimum.gap,gap)
 near(minimum.p,p)
 const center=x.map((q,k)=>q+v[k]*minimum.p)
 near(designContact({...a,center},b).gap,gap)
}
// Co-oriented after axis permutation, with 1D plateaus, diagonal
// clearance, touching and intersections on both sides of the centre.
test(unit,turned,[-6,5,6],[12,0,0],1/3,5)
test(unit,turned,[-6,2,0],[12,0,0],1/3,0)
test(unit,turned,[-6,1,0],[12,0,0],5/12,-1)
test(unit,turned,[-6,0,0],[12,0,0],.5,-2)
test(unit,turned,[1,1,1],[0,0,0],0,-1)
// Reach x=2 at a single instant with both transverse coordinates
// outside. The residual (0,3,4) is perpendicular to (0,-4,3).
test(unit,turned,[2,7,4.5],[0,-4,3],.5,5)
test(unit,turned,[-20,0,0],[40,0,0],.5,-2)

// Check agreement between the continuous search and the separate
// static solid routine at its candidate and at a small fixed grid.
// Translate B to tangency to exercise witness normals near zero gap.
let seed=71,negative=0
const rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
const vec=(size,base=0)=>Array.from({length:3},()=>base+rng()*size)
const solid=()=>body(vec(180),vec(2,.05))
for(let i=0;i<48;i++){
 const a=solid(),b=solid(),v=vec(6,-3),d=vec(3,-1.5)
 const hit=boxClearance(a,b,d,v)
 const pos=t=>d.map((x,k)=>x+v[k]*t)
 const at=t=>designContact({...a,center:pos(t)},b).gap
 near(at(hit.p),hit.gap)
 const reverse=boxClearance(a,b,pos(1),v.map(n=>-n))
 near(reverse.gap,hit.gap)
 const swapped=boxClearance(b,a,d.map(n=>-n),v.map(n=>-n))
 near(swapped.gap,hit.gap)
 for(let j=0;j<=8;j++)assert(at(j/8)>=hit.gap-1e-10)
 if(hit.gap<0)negative++
 a.center=pos(hit.p)
 const witness=gap=>clearanceWitness(j=>j?b:a,{a:0,b:1,gap})
 const w=witness(hit.gap)
 assert.ok(w)
 b.center=b.center.map((x,k)=>x-w.normal[k]*hit.gap)
 near(designContact(a,b).gap,0)
 assert.ok(witness(0),'missing normal at tangency '+i)
}
assert(negative>10&&negative<38)
console.log('Box clearance OK · axis permutations, signs, feature ties, 48 static comparisons and tangencies')
