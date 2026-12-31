import assert from 'node:assert/strict'
import {createGranular} from '../../engine/core/granular.js'
import {remapGranularContacts} from '../../engine/core/granular-remap.js'

const cube=(id,x,y,v=0)=>({id,size:[.2,.2,.2],position:[x,y,0],velocity:[v,0,0],planar:true,restitution:0})
const base=cube(7,0,.1),top=cube('7',0,.299,.02),parent=cube('P',2,.099)
const world=bodies=>createGranular({hz:60,iterations:2,maxSubsteps:1,bodies}).prime()
const original=world([parent,base,top])
for(let i=0;i<3;i++)original.step()
const before=original.save(),frozen=structuredClone(before)
// Old stride four: base/top, base/floor, parent/floor.
assert.deepEqual([...before.held.keys()].sort((a,b)=>a-b),[4,8,11])
assert(before.held.get(11).some(c=>c.p>0&&c.f.some(Boolean)))
const fresh=()=>world([cube('P',2,1),cube('piece',3,1),base,top])
const next=fresh(),after=next.save(),mapping=new Map([[1,2],[2,3]])
after.tick=before.tick;after.time=before.time
for(const [i,j] of mapping)after.bodies[j]=before.bodies[i]
const cold=fresh().load(after)
after.held=remapGranularContacts(before,after,mapping,{sameFloor:true})
// New stride five. A replacement occupying the original slot, even
// with the same ID, never inherits the broken object's floor impulses.
assert.deepEqual([...after.held.keys()].sort((a,b)=>a-b),[15,19])
assert.deepEqual(after.held.get(19),before.held.get(11))
assert.deepEqual(after.held.get(15),before.held.get(8))
assert.deepEqual([...remapGranularContacts(before,after,mapping).keys()],[19])
assert.deepEqual([...remapGranularContacts(before,after,mapping,{contacts:false,sameFloor:true}).keys()],[15])
assert.deepEqual([...remapGranularContacts(before,after,[[1,2]],{sameFloor:true}).keys()],[15])
assert.equal(remapGranularContacts(before,after,[[2,3]],{sameFloor:true}).size,0)
assert.equal(remapGranularContacts(before,after,[]).size,0)
assert.deepEqual(before,frozen)

next.load(after)
assert.equal(next.events.length,0)
assert.equal(next.byPair.size,0)
let delta=0
for(let step=0;step<4;step++){
 original.step();next.step();cold.step()
 assert.equal(next.tick,original.tick)
 assert.deepEqual(next.save().bodies.slice(2),original.save().bodies.slice(1))
 assert.deepEqual(next.held.get(19),original.held.get(11))
 assert.deepEqual(next.held.get(15),original.held.get(8))
 assert.deepEqual(next.events.filter(e=>e.a===7||e.a==='7'),original.events.filter(e=>e.a===7||e.a==='7'))
 delta=Math.max(delta,Math.abs(cold.bodies[3].position[1]-original.bodies[2].position[1]))
}
assert(delta>0)
const copy=after.held.get(19)[0]
copy.f[0]=42;copy.arm[1]=99;copy.p=1e6
assert.deepEqual(before,frozen)

// Inserting a body at the end changes the key even with unchanged slots.
const shift=remapGranularContacts(before,after,[[1,1],[2,2]],{sameFloor:true})
assert.deepEqual(shift.get(13),before.held.get(11))
assert.deepEqual(shift.get(10),before.held.get(8))
// A reordered pair can only be transferred with a second recorded arm.
const reverse=[[1,3],[2,2]],oneArm=structuredClone(before)
for(const c of oneArm.held.get(11))delete c.otherArm
assert.deepEqual([...remapGranularContacts(oneArm,after,reverse,{sameFloor:true}).keys()],[20])
const contact={arm:[1,2,3],otherArm:[4,5,6],p:7,f:[.5,-.4,.1]}
const twoArms={...before,held:new Map([[11,[contact]]])}
const reversed=remapGranularContacts(twoArms,after,reverse)
assert.deepEqual(reversed.get(19),[{arm:[4,5,6],otherArm:[1,2,3],p:7,f:[-.5,.4,-.1]}])
assert.deepEqual(remapGranularContacts({...after,held:reversed},before,[[2,2],[3,1]]),twoArms.held)
for(const map of [[[1,2],[1,1]],[[1,1],[2,1]],[[1,4]],[[3,0]],[[-1,0]],[[1,1.5]]])
 assert.throws(()=>remapGranularContacts(before,after,map),/unique intact/)
assert.throws(()=>remapGranularContacts({...before,held:new Map([[9,[]]])},after,mapping),/invalid contact key/)
console.log('✓ Granular contacts, floor, reordered bodies and four replayed steps',{coldMaxY:delta})
