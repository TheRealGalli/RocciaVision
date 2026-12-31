import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const design={unit:'mm',params:{count:2,w:1},parts:[
 {name:'rail',repeat:'count',at:['3*i',0,0],size:['i?w:1',1,1]},
 {name:'cap',at:[10,0,0],radius:1},
 {name:'tip',at:[12,0,0],radius:1}]}
const read=(d,options={},detail='summary')=>design3d({design:d,bom:{limit:1,contacts:true,...options},detail})
const contact=r=>r.bom.contacts.pairs.touching[0]
const stale=(d,revision)=>assert.throws(()=>read(d,{revision,offset:1}),/bom.revision.*restart at offset 0/)

// An old offset still exists after the split, but now refers to a rail
// instead of the spheres. The numeric part IDs have not changed yet.
const first=read(design)
const saved=structuredClone(first)
const {revision,nextOffset:offset}=first.bom
assert.equal(typeof revision,'string')
assert.deepEqual(contact(first).parts,[2,3])
assert.deepEqual(contact(first).groups,[2,2])
assert.equal(offset,1)
const second=read(design,{revision,offset},'full')
assert.equal(second.bom.groups[0].shape,'sphere')
assert.equal(second.bom.revision,revision)
assert.deepEqual(second.parts.map(p=>p.bomGroup),[1,1,2,2])
design.params.w=2
const split=read(design,{offset})
assert.equal(split.bom.groups[0].shape,'box')
assert.deepEqual(contact(split).parts,[2,3])
assert.deepEqual(contact(split).groups,[3,3])
assert.notEqual(split.bom.revision,revision)
stale(design,revision)
assert.deepEqual(read(design,{revision:split.bom.revision,offset}),split)

// Increasing a repeat now transfers implicit part 2 from cap to rail[2].
// Neither a fresh compile nor the bill should retain the old mapping.
design.params.count=3
stale(design,split.bom.revision)
const longer=read(design,{limit:16},'model')
assert.deepEqual(contact(longer).parts,[3,4])
assert.equal(longer.parts.find(p=>p.part===2).name,'rail[2]')
assert.equal(longer.bom.groups[2].example.part,3)
assert.deepEqual(first,saved)
const fromWire=JSON.parse(JSON.stringify(longer.source.design))
assert.deepEqual(read(fromWire,{limit:16},'model'),longer)
design.params={w:1,count:2}
assert.deepEqual(read(design,{revision}),saved)

// Equal counts, group totals, bounds and even the same example can hide
// changes to IDs on later copies. Include every part, not just page one.
const pair={unit:'mm',parts:[
 {name:'block',at:[0,0,0],size:[2,2,2],part:50},
 {name:'bead',at:[2,0,0],radius:1,part:72},
 {name:'other',at:[5,0,0],radius:1,part:81}]}
const previous=read(pair,{limit:16}).bom
pair.parts[2].part=82
const replaced=read(pair,{limit:16}).bom
assert.deepEqual(previous.groups,replaced.groups)
assert.deepEqual(previous.totals,replaced.totals)
stale(pair,previous.revision)
pair.parts[1].at[0]=3
stale(pair,replaced.revision)
const moved=read(pair)
assert.equal(moved.bom.contacts.counts.touching,1)
assert.equal(contact(moved).b,'other')
assert.deepEqual(contact(moved).parts,[72,82])
pair.parts[2].at[0]=null
const floating=read(pair,{revision:moved.bom.revision})
assert.equal(floating.bom.status,'unresolved')
assert.equal(floating.bom.revision,undefined)
assert.equal(floating.bom.groups,undefined)
assert.equal(floating.bom.contacts.reason,'unresolvedPlacement')

// An endpoint drives the member length. A tuned candidate uses the same
// revision as a direct solve of its final recipe. No trial leaks out.
const linked={unit:'m',params:{span:2},parts:[
 {name:'left',part:11,at:[0,0,0],radius:.25},
 {name:'right',part:12,at:['span',0,0],radius:.25}],
 members:[{name:'bar',part:13,a:'left.right',b:'right.left',section:[.2,.3],density:10}],
 checks:[{kind:'distance',a:'left',b:'right'}]}
const before=read(linked)
const tuned=design3d({design:linked,tune:{param:'span',check:0,target:3,range:[2,4]},bom:true})
assert(tuned.pass&&tuned.tune.reached)
assert.equal(tuned.bom.totals.memberLength,2.5)
assert.equal(before.bom.totals.memberLength,1.5)
stale(tuned.source.design,before.bom.revision)
const current=read(tuned.source.design,{revision:tuned.bom.revision,offset:1},'full')
assert.equal(current.bom.groups[0].example.part,13)
assert.equal(current.bom.groups[0].cuts[0].length,2.5)
assert.equal(current.bom.revision,tuned.bom.revision)
assert.deepEqual(read(linked),before)
for(const revision of [null,false,1,'',{},[]])stale(linked,revision)
console.log('design_3d bill revisions OK · stale page, shifted part IDs, moved contacts and tuned members')
