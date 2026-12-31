import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const angle=Math.atan2(3,4)*180/Math.PI
const design={unit:'mm',params:{air:5},parts:[
 {name:'base',at:[0,0,0],size:[24,2,6],rotate:[0,0,angle]},
 {name:'lid',at:[15,1.8,0],size:[24,2,6],rotate:[0,0,90-angle]}
]}
const explode={gap:'2*air'}
const {path}=design3d({design,explode}).explode
assert.equal(path.status,'interference')
assert.equal(path.tested,1)
assert.equal(path.blocked,1)
assert.equal(path.first.a,'base')
assert.equal(path.first.b,'lid')
assert(Math.abs(path.first.enter-35/99)<1e-9)
assert(Math.abs(path.first.exit-161/264)<1e-9)
const box=(name,x)=>({name,at:[x,0,0],size:[2,2,2]})
const run=(parts,extra={})=>design3d({design:{unit:'cm',parts},explode:{gap:1,axis:'x',...extra}}).explode
const parts=[box('a',-2),box('b',0),box('c',2)]
const open=run(parts,{fixed:'b'})
assert.equal(open.path.status,'clear')
assert.deepEqual(open.groups.map(g=>g.shift[0]),[-1,0,1])
assert.equal(open.movingCount,2)
assert.equal(run([box('a',0),box('b',5)]).path.status,'stationary')
const ball=(name,x)=>({name,at:[x,0,0],radius:1})
const spheres=run([ball('a',0),ball('b',1)])
assert.equal(spheres.path.blocked,1)
assert(Math.abs(spheres.path.first.exit-.5)<1e-8)
const cylinder={...ball('b',1),height:2}
assert.equal(run([box('a',0),cylinder]).path.status,'interference')
const uncertain=run([box('a',0),{...cylinder,rotate:[0,0,10]}])
assert.equal(uncertain.path.status,'unresolved')
assert.deepEqual(uncertain.path.unknown,{a:'a',b:'b'})
for(const extra of [{axis:'xy'},{fixed:'z'},{gap:0},{groups:[['b','c'],['a','b']]},
 {groups:[['a','a']]},{groups:[['a','missing']]}])assert.throws(()=>run(parts,extra),/explode/)
assert.throws(()=>design3d({design,explode,joints:[]}),/explode or joints/)
assert.throws(()=>run(Array.from({length:34},(_,i)=>box('x'+i,i))),/32 moving/)
console.log('Explode path OK · analytic entry and exit, grouped shifts, uncertainty and bounds',path.first)
