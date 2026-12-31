import assert from 'node:assert/strict'
import {solveDesign} from '../../engine/design-solve.js'

const eq=(a,b,delta,label,axis=0)=>({a,b,axis,delta,label})
const parts=['base','top','leg']
const rows=[
 eq('top','leg',5,'cap'),eq('leg','base',20,'post'),eq('top','base',25,'height'),
 eq('base',null,-2,'floor'),eq('top','leg',4,'width',1),eq('leg','base',2,'gap',1),
 eq('top',null,7,'depth',2)
]
const before=structuredClone(rows)
const result=solveDesign(parts,rows)
assert.deepEqual(rows,before)
assert.deepEqual(result,{
 centers:{base:[-2,0,0],top:[23,6,7],leg:[18,2,0]},
 free:[{axis:1,parts},{axis:2,parts:['base']},{axis:2,parts:['leg']}],
 conflicts:[],redundant:1,rank:6
})
assert.deepEqual(solveDesign(parts,rows.toReversed()),result)

// A conflict marks the closing edge only. The shared path to floor is not
// involved in the inconsistency. It must not appear in the correction list.
const conflict=solveDesign(parts,[...rows,eq('leg','top',-4,'return')])
assert.deepEqual(conflict.conflicts,[
 {a:'leg',b:'top',axis:0,label:'return',expected:-4,actual:-5,residual:-1,path:['cap']}
])
assert.deepEqual(conflict.centers,result.centers)
const fixed=solveDesign(parts,[
 eq('top','base',5,'height'),eq('base',null,2,'floor'),eq('top',null,9,'roof'),
 eq('top',null,10,'other'),eq('leg','leg',0,'self'),eq('leg','leg',1,'impossible')
])
assert.equal(fixed.centers.top[0],9)
assert.equal(fixed.rank,2)
assert.equal(fixed.redundant,1)
assert.deepEqual(fixed.conflicts.map(c=>[c.label,c.residual,c.path]),[
 ['height',2,['floor','roof']],['other',-1,['roof']],['impossible',-1,[]]
])

// Repeated rows may be the very same object. The absolute tolerance includes
// its boundary. Orthogonal constraints affect only their own components.
const pin=eq('a',null,1,'pin')
const close=solveDesign(['a'],[pin,pin,eq('a',null,1.1,'edge'),eq('a',null,1.10001,'outside')],.1)
assert.equal(close.redundant,2)
assert.deepEqual(close.conflicts.map(c=>c.label),['outside'])
assert.equal(close.rank,1)
assert.equal(close.free.length,2)

// Generate a family of grounded graphs with known XYZ positions. Reverse
// edges, vary root and parent, and add independent measurements of chords.
for(let n=2;n<40;n++){
 const names=Array.from({length:n},(_,i)=>'p'+i)
 const expected=Object.fromEntries(names.map((s,i)=>[s,[7*i-12,9-i*i,21-3*i]]))
 const graph=[]
 for(let k=0;k<3;k++){
  const name=i=>names[(i+k)%n]
  graph.push(eq(name(0),null,expected[name(0)][k],'origin',k))
  function connect(i,j){
   const a=name(i),b=name(j)
   graph.push(eq(a,b,expected[a][k]-expected[b][k],'span'+i,k))
  }
  for(let i=1;i<n;i++){
   const j=(i-1)>>1
   if((i+k)%2)connect(i,j)
   else connect(j,i)
  }
  for(let i=0;i<n;i++)connect(i,(i*7+1)%n)
 }
 const s=solveDesign(names,graph,0)
 assert.deepEqual(s,{centers:expected,rank:3*n,free:[],conflicts:[],redundant:3*n})
}

// No recursion down long chains. Conflict output stays bounded.
const chain=Array.from({length:5000},(_,i)=>'link'+i)
const links=chain.slice(1).map((a,i)=>eq(a,chain[i],1,'step'+i))
const long=solveDesign(chain,[...links,eq(chain.at(-1),chain[0],-1,'close')])
assert.equal(long.rank,chain.length-1)
assert.equal(long.conflicts[0].truncated,true)
assert.equal(long.conflicts[0].path.length,8)
assert.equal(long.conflicts[0].residual,chain.length)
assert.deepEqual(long.free[0],{axis:0,parts:chain})

assert.throws(()=>solveDesign(['a','a'],[]),/unique/)
assert.throws(()=>solveDesign(parts,[eq('bad',null,7)]),/unknown part/)
assert.throws(()=>solveDesign(parts,[eq('top','constructor',7)]),/unknown part/)
assert.throws(()=>solveDesign(parts,[eq('top',null,Infinity)]),/delta/)
assert.throws(()=>solveDesign(parts,[eq('top',null,2,'axis',3)]),/axis/)
assert.throws(()=>solveDesign(parts,[],-1),/tolerance/)
assert.throws(()=>solveDesign(parts,[eq('top',null,1e16),eq('leg','top',1)]),/precision/)
assert.throws(()=>solveDesign(parts,[eq('top',null,1e308),eq('leg','top',1e308)]),/overflow/)
console.log('design-solve: anchors, free groups, cycles, tolerances, 38 XYZ graphs and 5000-link assembly OK')
