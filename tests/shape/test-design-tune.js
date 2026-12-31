import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const design={unit:'mm',params:{r:4},parts:[
 {name:'bearing',at:[0,0,0],height:20,radius:8,innerRadius:5},
 {name:'pin',radius:'r',height:30}],
 constraints:[{a:'pin',b:'bearing',offset:[.1,0,0]}],
 checks:[{kind:'bore',a:'pin',b:'bearing',min:.2}],audit:true}
const tune={param:'r',range:[3,5],check:0,target:.2}
const result=design3d({design,tune})
assert(result.pass&&result.tune.reached&&result.audit.pass)
assert(Math.abs(result.source.design.params.r-4.7)<1e-9)
assert.equal(design.params.r,4)
assert.equal(result.source.tune,undefined)
assert.equal(design3d(result.source).pass,true)
const blocked=design3d({design,tune:{...tune,target:.1}})
assert.equal(blocked.tune.reached,true)
assert.equal(blocked.pass,false)
assert.equal(blocked.source,undefined)
const outside=design3d({design,tune:{...tune,target:2.1}})
assert.equal(outside.tune.reason,'target not bracketed')
assert.equal(outside.pass,false)
assert.equal(outside.source,undefined)
const arch={unit:'m',params:{height:2},parts:[
 {name:'a',at:[0,0,0],radius:.1},{name:'b',at:[3,'height',0],radius:.1}],
 checks:[{kind:'distance',a:'a',b:'b'}]}
const solve={check:0,target:5,range:[1,6],param:'height'}
const length=design3d({design:arch,tune:solve,detail:'summary'})
assert(length.pass&&Math.abs(length.params.height-4)<2e-9)
const discontinuous=structuredClone(arch)
discontinuous.parts[1].at[1]='height<4?2:6'
const jump=design3d({design:discontinuous,tune:solve})
assert.equal(jump.tune.reached,false)
assert.equal(jump.source,undefined)
for(const extra of [{check:2},{param:'other'},{range:[3,3]},{epsilon:0},{target:'r'},{typo:1}])
 assert.throws(()=>design3d({design,tune:{...tune,...extra}}),/design_3d/)
// Each probe, the committed variant and the rest frame own their formula
// values. The last leg and the cap use both indexed and fixed dimensions.
const row={unit:'mm',params:{depth:'pitch/2',pitch:'2*w',w:1.5},referenceParams:{w:4},
 parts:[{name:'leg',repeat:3,at:['i*pitch',0,0],size:['depth','depth','pitch/2']},
  {name:'cap',size:['depth','depth','pitch/2']}],
 constraints:[{a:'cap',b:'leg[2]',offset:['pitch',0,0]}],
 checks:[{kind:'distance',a:'leg[0]',b:'cap'}]}
const saved=structuredClone(row)
for(const target of [18,12,24]){
 const probe=design3d({design:row,tune:{param:'w',range:[1,5],check:0,target},detail:'full'})
 assert(probe.pass&&probe.tune.reached)
 assert.deepEqual(probe.tune.endpoints,[6,30])
 assert.equal(probe.params.w,target/6)
 assert.deepEqual(probe.parts.map(p=>p.center[0]),[0,target/3,2*target/3,target])
 assert.deepEqual(probe.parts[3].size,Array(3).fill(target/6))
 assert.deepEqual(probe.frame.center,[12,0,0])
 assert.equal(probe.frame.span,28)
 assert.deepEqual(row,saved)
}
assert.equal(design3d({design:row}).checks[0].value,9)
row.params.w=3
row.constraints[0].offset[0]='depth'
assert.equal(design3d({design:row}).checks[0].value,15)
row.constraints.push({...row.constraints[0],offset:['pitch',0,0]})
assert.equal(design3d({design:row}).solver.conflictCount,1)
row.constraints.pop()
assert.equal(design3d({design:row}).checks[0].value,15)
console.log('design_3d tune OK · radial play, diagonal length, independent checks and unreachable targets')
