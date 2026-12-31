import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const block=(name,x)=>({name,at:[x,0,0],size:[1,1,1]})
const chain={...block('rail',0),repeat:3,at:['i',0,0]}
const ball=(name,x)=>({name,at:[x,0,0],radius:.5})
const design={unit:'mm',audit:true,parts:[chain,ball('wheel',3),ball('loose',7),
 block('rear',10),block('back',11),block('one',20),block('two',20.5)]}
const joints=[{part:'wheel',shift:[2,0,0]}]
const query={design,joints,bom:{contacts:true,limit:1}}
const old=structuredClone(query)
const report=design3d(query),map=report.bom.contacts
assert.deepEqual(query,old)
assert.equal(report.pass,false)
assert.equal(report.audit.violations,1)
assert.deepEqual(report.audit,design3d({design}).audit)
assert.equal(map.reused,5)
assert.equal(map.additional,0)
assert.equal(map.p,null)
assert.equal(map.status,'resolved')
assert.deepEqual(map.counts,{touching:4,overlap:1,unresolved:0})
assert.equal(map.componentCount,2)
assert.deepEqual(map.components.map(g=>g.parts),[['rail[0]','rail[1]','rail[2]','wheel'],['rear','back']])
assert.deepEqual(map.isolated,['loose'])
assert.deepEqual(map.pairs.touching[2].groups,[1,2])
assert.deepEqual(map.pairs.touching[2].parts,[2,3])
assert.deepEqual(map.pairs.overlap[0].parts,[7,8])
assert.equal(map.pairs.overlap[0].gap,-.5)
assert.equal(report.parts.at(-1).contacts.isolated,false)
assert.equal(report.parts.at(-1).contacts.component,undefined)
assert.equal(report.parts[3].contacts.component,1)
assert.equal(report.parts[1].contacts.touching,2)
assert.equal(report.parts[5].contacts.component,2)
assert.equal(report.parts[4].contacts.isolated,true)
assert.deepEqual(map.motionPairs,[{a:'wheel',b:'rail[2]'}])
assert.deepEqual(design3d({...query,detail:'summary'}).bom.contacts,map)
const plain=design3d({design,bom:true})
assert.equal(plain.bom.contacts,undefined)
assert.equal(plain.parts[0].contacts,undefined)
assert.deepEqual(plain,design3d({design,bom:{contacts:false}}))

// The joint pose is separate from the rest audit. A pair can be sent
// straight to motionCheck. No edge is inferred from parentage.
const moving={...query,design:{...design,parts:design.parts.slice(0,3)}}
const at=(p,extra={})=>design3d({...moving,...extra,bom:{contacts:{p}}})
const shifted=at(.5)
assert.equal(shifted.pass,true)
assert.equal(shifted.audit.touching,3)
assert.equal(shifted.bom.contacts.reused,0)
assert.equal(shifted.bom.contacts.counts.touching,2)
assert.deepEqual(shifted.bom.contacts.isolated,['wheel','loose'])
const checked=design3d({...moving,motionCheck:{pairs:map.motionPairs,samples:2}})
assert.deepEqual(checked.motionCheck.endpoints,['touching','sampledClear'])
const posed=at(0,{joints:[{...joints[0],drive:'1-p'}]})
assert.equal(posed.bom.contacts.isolatedCount,2)
const child=at(1,{joints:[...joints,{part:'loose',parent:'wheel',shift:[-3,0,0]}]})
assert.deepEqual(child.bom.contacts.motionPairs,[{a:'wheel',b:'loose'}])
assert.equal(child.bom.contacts.componentCount,2)
const clash=at(1,{joints:[{part:'wheel',shift:[-1,0,0]}]})
assert.equal(clash.bom.contacts.counts.overlap,1)
assert.equal(clash.pass,true)
assert.equal(clash.audit.violations,0)

// The engineering clearance request and its explicit exclusions belong
// to the audit only. An ignored tangency still belongs to the graph.
const audit={min:1,ignore:[{a:'rail[1]',b:'rail[2]'}]}
const ignored=design3d({...moving,design:{...moving.design,audit}})
assert.deepEqual(ignored.audit,design3d({design:{...moving.design,audit}}).audit)
assert.equal(ignored.audit.touching,2)
assert.equal(ignored.bom.contacts.counts.touching,3)
assert.equal(ignored.bom.contacts.reused,2)
assert.equal(ignored.bom.contacts.additional,1)
const mapOf=(parts,contacts=true,extra={})=>design3d({
 design:{unit:'m',parts,...extra},bom:{contacts},detail:'summary'}).bom.contacts
for(const x of [.9999,1.0001]){
 const near=mapOf([block('a',0),block('b',x)],true,{tolerance:.001})
 assert.equal(near.counts.touching,1)
 assert.equal(near.tolerance,.001)
}
assert.equal(mapOf([block('a',0),block('b',.998)],true,{tolerance:.001}).counts.overlap,1)
assert.equal(mapOf([block('a',0),block('b',1.002)],true,{tolerance:.001}).isolatedCount,2)

// Inconclusive cylinder bounds belong to their own graph. Unmeasured
// candidates must never turn into apparent isolated parts.
const skew=x=>({name:'tilt'+x,at:[x,0,0],radius:1,height:2,rotate:[0,0,15]})
const uncertain=mapOf([block('a',0),skew(0),block('b',10),skew(10),block('far',20)])
assert.equal(uncertain.status,'partial')
assert.equal(uncertain.pairs.unresolved[0].method,'separation-bound')
assert.deepEqual(uncertain.pairs.unresolved[0].parts,[1,0])
assert.equal(uncertain.unresolvedGroupCount,2)
assert.equal(uncertain.componentCount,0)
assert.deepEqual(uncertain.isolated,['far'])
const short=mapOf([{...chain,repeat:5}],{budget:1,limit:1})
assert.equal(short.status,'partial')
assert.equal(short.skipped,3)
assert.equal(short.additional,1)
assert.equal(short.counts.unresolved,3)
assert.equal(short.pairs.unresolved[0].method,'budget')
assert.equal(short.truncated,true)
assert.equal(short.components[0].size,2)
assert.equal(short.unresolvedGroups[0].size,4)
assert.equal(short.isolatedCount,0)
const all=mapOf([{...chain,repeat:5}],{budget:1,limit:1},{audit:true})
assert.equal(all.truncated,true)
assert.equal(all.status,'resolved')
assert.equal(all.counts.touching,4)
assert.equal(all.components[0].size,5)
assert.equal(all.reused,4)
assert.equal(all.additional,0)
assert.equal(mapOf([{...block('floating',0),at:undefined}]).reason,'unresolvedPlacement')
assert.throws(()=>mapOf([block('a',0)],{p:0}),/needs joints/)
for(const opts of [null,1,{p:-1},{p:2},{p:'p'},{budget:0},{limit:17},{budget:4097},{extra:1}])
 assert.throws(()=>mapOf([block('a',0)],opts),/bom.contacts/)
console.log('design_3d contact map OK · audit reuse, joint poses, components, overlaps, uncertain groups and limits')
