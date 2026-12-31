import assert from 'node:assert/strict'
import {selectGranularPairs} from '../../engine/core/granular-pairs.js'
import {createGranular} from '../../engine/core/granular.js'

// Independent inclusive 3-D overlap test. Choose the last axis on ties.
function reference(bodies,contacts){
 const ordered=bodies.slice(),pairs=[]
 if(contacts){
   let best=-1,axis=0
   for(let k=0;k<3;k++){
     const span=Math.max(...bodies.map(b=>b.hi[k]))-Math.min(...bodies.map(b=>b.lo[k]))
     if(span>=best){axis=k;best=span}
   }
   ordered.sort((a,b)=>a.lo[axis]-b.lo[axis]||a.index-b.index)
   for(let i=0;i<ordered.length;i++)for(let j=i+1;j<ordered.length;j++){
     const a=ordered[i],b=ordered[j]
     if(!(a.active||b.active)||a.fixed&&b.fixed)continue
     if(a.lo.every((v,k)=>v<=b.hi[k]&&b.lo[k]<=a.hi[k])){
       pairs.push(Math.min(a.index,b.index),Math.max(a.index,b.index))
     }
   }
 }
 return {order:ordered.map(b=>b.index),pairs}
}
let checks=0
const pairs=[]
function compare(ordered,contacts=true){
 const expected=reference(ordered,contacts)
 const round=selectGranularPairs(ordered,pairs,contacts)
 assert.equal(round,ordered.some(b=>!b.box&&b.active))
 assert.deepEqual(ordered.map(b=>b.index),expected.order)
 assert.deepEqual(pairs.map(b=>b.index),expected.pairs)
 checks++
}

const box=(index,i)=>({index,active:true,fixed:false,box:[1,1,1],lo:[i,i,i],hi:[i+1,i+1,i+1]})
const equal=[box(2,1),box(0,0),box(1,1)]
compare(equal)
assert.deepEqual(pairs.map(b=>b.index),[0,1,0,2,1,2])
compare(equal,false)
assert.equal(pairs.length,0)
// Reverse a long sorted run, then change the longest axis.
const sweep=Array.from({length:35},(_,i)=>box(i,34-i))
compare(sweep)
for(const b of sweep){b.lo[0]=b.index*3;b.hi[0]=b.lo[0]+1}
compare(sweep)
for(const b of sweep){b.lo[1]=-b.index*5;b.hi[1]=b.lo[1]+1}
compare(sweep)
// Equal X bounds allow an early exit on Y or Z only while that axis
// stays monotone. A gap before a touching plate must not hide a pair.
for(const k of [1,2]){
 const plates=Array.from({length:16},(_,i)=>{
   const b=box(i,0)
   b.lo[0]=-20;b.hi[0]=20
   b.lo[k]=i;b.hi[k]=i+1
   return b
 })
 compare(plates)
 assert.equal(pairs.length,30)
 plates[1].lo[k]=6;plates[1].hi[k]=7
 plates[2].lo[k]=1;plates[2].hi[k]=2
 compare(plates)
 for(const b of plates)b.active=b.index===2
 compare(plates)
 assert.deepEqual(pairs.map(b=>b.index),[0,2])
 for(const b of plates)b.active=false
 compare(plates)
}
let seed=8849
const pick=n=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n
for(const n of [1,2,7,8,16,32,63,64]){
 const ordered=Array.from({length:n},(_,i)=>box(i,0))
 for(let step=0;step<12;step++){
   for(const b of ordered){
     b.active=b.index<[0,1,n>>1,(n>>1)+1,n][step%5]
     b.fixed=pick(5)===0 // includes active spring supports
     b.box=pick(3)?[1,1,1]:undefined
     b.lo=[pick(5),pick(5),pick(5)]
     b.hi=b.lo.map(x=>x+pick(4))
   }
   compare(ordered,step!==8)
 }
}
// Actual bounds from the solver, including a spring, a moving support,
// a delayed release and a capsule. Rebuild the sparse index after load.
const w=createGranular({floor:null,hz:60,bodies:[
 {size:[4,.2,.3],position:[0,0,0],fixed:true,spring:{hz:1}},
 {radius:.1,length:.45,position:[0,.28,0],release:.03},
 {radius:.1,position:[1,.19,0],fixed:true,track:[[0,1,.19,0],[1,.8,.2,0]]},
 ...Array.from({length:6},(_,i)=>({fixed:true,size:[.2,.2,.2],position:[i*.25-1,-.4,0]}))
]}).prime()
const ordered=w.bodies.slice(),saved=w.save()
for(let repeat=0;repeat<2;repeat++){
 w.load(saved)
 for(let tick=0;tick<5;tick++){w.step();compare(ordered)}
}
console.log('✓ Granular pair ordering, inclusive contacts, active flags, axis changes and restores',checks)
