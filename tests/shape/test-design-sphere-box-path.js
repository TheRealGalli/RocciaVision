// Only the continuous explosion path. No pose sampling by the engine.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const angle=Math.atan2(3,4)*180/Math.PI
const rotation=[angle,90-angle,-angle]
// Local unit vectors derived from the exact 3-4-5 rotation triangles.
const axes=[[.48,-.36,-.8],[.864,.352,.36],[.152,-.864,.48]]
const half=[3,2,1],radius=.75
const near=(x,y)=>assert(Math.abs(x-y)<1e-9,x+' != '+y)

// Independently bracket each root using the static distance to a cuboid.
// The four crossings below contain p=.5 and have both endpoints outside.
function reference(start,k,travel,tolerance){
 function inside(p){
   const d=axes.map((a,i)=>{
     const local=a.reduce((sum,c,j)=>sum+c*start[j],0)+a[k]*travel*p
     return Math.abs(local)-half[i]
   })
   const distance=d.every(v=>v<=0)?Math.max(...d):Math.hypot(...d.map(x=>Math.max(0,x)))
   return distance-radius < -tolerance
 }
 function edge(out){
   let inner=.5
   assert(inside(inner)&&!inside(out))
   for(let j=0;j<44;j++){
     const p=(inner+out)/2
     if(inside(p))inner=p
     else out=p
   }
   return inner
 }
 return [edge(0),edge(1)]
}

function path(start,k,travel,tolerance,moving,rotate=rotation){
 const box={name:'box',size:[6,4,2],at:[0,0,0],rotate}
 const ball={name:'ball',radius,at:start}
 const design={unit:'mm',parts:[box,ball],tolerance}
 // Reversing the translating part and the sign preserves relative motion.
 const step={parts:[moving],axis:'xyz'[k],travel:moving==='ball'?travel:-travel}
 const result=design3d({design,explode:{steps:[step]}}).explode.path
 assert.equal(result.tested,1)
 assert.equal(result.unresolved,0)
 return result
}
function crossing(result,enter,exit){
 assert.equal(result.status,'interference')
 assert.equal(result.blocked,1)
 const hit=result.first
 assert.deepEqual([hit.a,hit.b].sort(),['ball','box'])
 near(hit.enter,enter)
 near(hit.exit,exit)
}

for(const args of [
 [[-2.68,-1.24,-1.2],0,12,0], // passes through the (+,+,+) vertex
 [[2.1,6,-.4],1,-12,.2],     // rounded edge to flat face
 [[1.55,-.4,-6],2,12,.05],   // two different rounded edges
 [[0,0,-6],2,12,1]           // tolerance exceeds the sphere radius
]){
 const [enter,exit]=reference(...args)
 for(const moving of ['ball','box'])crossing(path(...args,moving),enter,exit)
}

// Rotate around X only. Local Y,Z = 2.375,1.5 gives an edge distance
// of .625 mm. The exact limiting penetration .125 mm never exceeds itself.
const graze=tol=>path([-6,1,2.625],0,12,tol,'ball',[angle,0,0])
for(const tol of [.125,.12501]){
 const clear=graze(tol)
 assert.equal(clear.status,'clear')
 assert.equal(clear.blocked,0)
 assert.equal(clear.first,undefined)
}
const chord=Math.sqrt((radius-.12499)**2-.625**2)
crossing(graze(.12499),(3-chord)/12,(9+chord)/12)
console.log('✓ Sphere and inclined box paths, reversed motion, vertex, edges and strict tolerance')
