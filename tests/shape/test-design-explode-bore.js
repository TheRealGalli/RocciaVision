import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const bush={name:'bush',at:[0,0,0],height:8,radius:10,innerRadius:7}
const pin={name:'pin',at:[0,0,0],height:14,radius:3}
function path(parts,axis){
 const design={unit:'mm',parts,tolerance:0}
 const {explode}=design3d({design,explode:{axis,gap:2,fixed:'bush'}})
 assert.equal(explode.path.tested,1)
 assert.equal(explode.path.unresolved,0)
 return explode.path
}
function blocked(parts,enter,exit){
 const p=path(parts,'x')
 assert.equal(p.status,'interference')
 assert.equal(p.blocked,1)
 assert(Math.abs(p.first.enter-enter)<1e-9,p.first.enter+' != '+enter)
 assert(Math.abs(p.first.exit-exit)<1e-9,p.first.exit+' != '+exit)
}

// The pin can slide axially through the bore. Sideways it travels 15 mm,
// first hitting the inner wall at 7 - 3 and leaving the outer at 10 + 3.
for(const rotate of [[0,0,0],[180,0,0]]){
 const shaft={...pin,rotate}
 for(const parts of [[bush,shaft],[shaft,bush]]){
   assert.equal(path(parts,'y').status,'clear')
   blocked(parts,4/15,13/15)
 }
}

// Off-centre travel is a chord, not the full radial interval.
const offset={...pin,at:[0,0,2]}
assert.equal(path([bush,offset],'y').status,'clear')
blocked([bush,offset],Math.sqrt(4**2-2**2)/15,Math.sqrt(13**2-2**2)/15)

// Two concentric tubes. The bore of the smaller one cannot change the
// outer radius it presents to the wall of the larger one.
const ring={name:'ring',at:[0,0,0],height:4,radius:4,innerRadius:2}
assert.equal(path([bush,ring],'y').status,'clear')
blocked([bush,ring],3/16,14/16)
console.log('Exploded bores OK · axial extraction, lateral travel, reversed axes and nested tubes')
