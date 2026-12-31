// Test the precedence solver against exhaustive small orders, never
// enumerate permutations inside the engine.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const ball=(name,x,y,z=0)=>({name,at:[x,y,z],radius:1})
const step=(name,axis,travel)=>({parts:[name],axis,travel})
function solve(parts,steps,order='auto'){
 return design3d({design:{unit:'mm',parts},explode:{steps,order}})
}
const parts=[ball('A',0,0),ball('B',4,0),ball('C',4,4),ball('D',0,4)]
const steps=[step('A','x',4),step('B','y',4),step('C','x',-4),step('D','y',-4)]
const removed=steps.slice()
removed[3]=step('D','z',6)
const clear=solve(parts,removed)
assert.deepEqual(clear.explode.ordering,{status:'clear',order:[3,2,1,0],comparisons:24})
assert.equal(clear.explode.path.tested,12)
assert.deepEqual(clear.set,solve(parts,removed,[3,2,1,0]).set)
const stuck=solve(parts,steps)
assert(stuck.pass)
assert.equal(stuck.explode.ordering.status,'interference')
assert.deepEqual(stuck.explode.ordering.cycle,[0,3,2,1,0])
assert.deepEqual(stuck.explode.ordering.order,[0,1,2,3])
assert(stuck.warnings.length)
const fixed=solve(parts,steps.slice(0,3))
assert.equal(fixed.explode.ordering.status,'interference')
assert.equal(fixed.explode.ordering.cycle,undefined)
assert.equal(fixed.explode.path.first.b,'D')

// The projected intervals overlap while the actual corner is clear.
// A sphere at this offset misses the box by sqrt(.8² + .8²) - 1.
const ballBox=[ball('pin',-4,1.8,1.8),{name:'base',at:[0,0,0],size:[2,2,2]}]
const slide=[step('pin','x',8),step('base','y',-5)]
assert.equal(solve(ballBox,slide,[0,1]).explode.path.status,'clear')
assert.deepEqual(solve(ballBox,slide).explode.ordering.order,[0,1])
// A cylinder normal to the box face has an exact crossing. A tilted
// cylinder still has only projection bounds in this solver.
// Prefer a proven order. Never upgrade uncertainty to an interference.
const axial=[{...ballBox[0],height:2},ballBox[1]]
assert.equal(solve(axial,slide,[0,1]).explode.path.status,'interference')
assert.deepEqual(solve(axial,slide).explode.ordering.order,[1,0])
const mixed=[{...axial[0],rotate:[0,0,5]},ballBox[1]]
assert.equal(solve(mixed,slide,[0,1]).explode.path.status,'unresolved')
const alternate=solve(mixed,slide).explode
assert.equal(alternate.ordering.status,'clear')
assert.deepEqual(alternate.ordering.order,[1,0])
const uncertain=solve(mixed,[slide[0],step('base','y',-.05)]).explode
assert.equal(uncertain.ordering.status,'unresolved')
assert.equal(uncertain.ordering.cycle,undefined)
assert.equal(uncertain.path.unknown.step,0)

// All six permutations on small discrete variants with independent travel
// signs. Endpoints remain identical, including a cut-down group of two.
const orders=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]
const rank=['clear','unresolved','interference']
for(let mask=0;mask<8;mask++){
 const plan=steps.slice(0,3).map((s,i)=>({...s,parts:s.parts.slice(),travel:s.travel*(mask&(1<<i)?-1:1)}))
 plan[2].parts.push('D')
 const initial=structuredClone({parts,plan})
 const all=orders.map(order=>solve(parts,plan,order).explode)
 const {ordering,path}=solve(parts,plan).explode
 assert.equal(rank.indexOf(ordering.status),Math.min(...all.map(x=>rank.indexOf(x.path.status))))
 assert.deepEqual(path,solve(parts,plan,ordering.order).explode.path)
 assert.equal(ordering.comparisons,20)
 assert.deepEqual({parts,plan},initial)
}
console.log('Explode order OK · precedence, cycles, unknown pairs, fixed stops and 48 explicit plans')
