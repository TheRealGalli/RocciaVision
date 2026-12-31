import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-10,x+' != '+y)
function run({size=[6,8,8],radius=6,innerRadius=0,tolerance=0,y=0,z=0,axis='x',moving='box'}={}){
 const box={name:'box',size,at:axis==='x'?[-12,y,z]:[0,-12,z]}
 const shell={name:'shell',radius,innerRadius,height:16,at:[0,0,0]}
 const design={unit:'mm',parts:[box,shell],tolerance}
 const steps=[{parts:[moving],axis,travel:moving==='box'?24:-24}]
 const {path}=design3d({design,explode:{steps}}).explode
 assert.equal(path.tested,1)
 assert.equal(path.unresolved,0)
 return path
}
function clear(args){
 const path=run(args)
 assert.equal(path.status,'clear')
 assert.equal(path.first,undefined)
}
function crossing(args,windows){
 const {status,first,blocked}=run(args)
 assert.equal(status,'interference')
 assert.equal(blocked,1)
 const phase=x=>(x+12)/24
 near(first.enter,phase(windows[0][0]))
 near(first.exit,phase(windows[0][1]))
 if(windows.length===1)return assert.equal(first.intervals,undefined)
 assert.equal(first.intervals.length,2)
 for(const [i,[start,end]] of windows.entries()){
   near(first.intervals[i][0],phase(start))
   near(first.intervals[i][1],phase(end))
 }
}

// Strict inequality. The nearest side runs tangent to the outer wall,
// or stays exactly one tolerance inside it. The axial ends can graze too.
clear({z:10})
clear({z:9.5,tolerance:.5})
clear({y:12})
clear({y:11,tolerance:1})

// A 6 × 8 rectangle fits exactly in a radius-5 bore while sliding axially.
// On a transverse pass the same inner tangency splits the open set in two.
clear({axis:'y',innerRadius:5})
clear({axis:'y',innerRadius:4.5,tolerance:.5})
crossing({innerRadius:5},[[-9,0],[0,9]])
crossing({innerRadius:4.5,tolerance:.5,moving:'shell'},[[-8.5,0],[0,8.5]])

// For a solid cylinder, the signed distance to the rectangle is negative
// inside. Even a tolerance larger than the cylinder radius can be exceeded.
crossing({radius:2,tolerance:3},[[-2,2]])
clear({radius:2,tolerance:5})

// Two very short crossings. The inner boundary uses the far corner and
// the outer one the nearest face. Each window spans less than 1/75000 of the path.
const half=.0001,innerRadius=5.9999
const edge=Math.sqrt((innerRadius-half)*(innerRadius+half))-half
const outer=6+half
assert((outer-edge)/24<.000013)
crossing({size:[2*half,8,2*half],innerRadius},[[-outer,-edge],[edge,outer]])
console.log('Axial path limits OK · exact tangencies, deep penetration, thin tube and narrow windows')
