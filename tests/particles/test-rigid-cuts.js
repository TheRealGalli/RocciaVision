import assert from 'node:assert/strict'
import {createBreakWorld} from '../../engine/core/rigid-break.js'
import {createGranular} from '../../engine/core/granular.js'
import {momentum} from '../../engine/core/rigid-box.js'
import {rigidScene} from '../../engine/rigid-scene.js'
import {rigidDesign} from '../../engine/rigid-design.js'

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,x+' != '+y)
const close=(a,b)=>{assert.equal(a.length,b.length);a.forEach((v,i)=>near(v,b[i]))}
const box={position:[0,1,0],size:[1,1,1],id:'block',mass:4}
const cuts=[[.2,.65],[],[.5]]
const fracture={body:'block',cuts,firstPart:10,energyPerArea:.1}
const spec={seconds:.34,bodies:[box],fracture,units:100,exchange:{metresPerUnit:1,kilogramsPerUnit:1}}
const input=structuredClone(spec)
const {report,source}=await rigidScene(spec)
const group=[10,11,12,13,14,15]
assert.deepEqual(spec,input)
assert.deepEqual(report.fracture.cuts,cuts)
close(report.fracture.masses,[.4,.9,.7,.4,.9,.7])
near(report.damage.area,3)
near(report.breaks[0].threshold,.3)
assert.deepEqual(report.exchange.breaks[0].parts,group)
assert.deepEqual(source.rigidBodies.map(b=>b.firstPart),group)
close(source.rigidBodies[0].size,[20,100,50])
close(source.rigidBodies[1].position,[-7.5,100,-25])
close(source.rigidBodies[5].position,[32.5,100,25])
const design={unit:'mm',parts:[{name:'block',part:3,size:[1000,1000,1000],at:[0,1000,0],density:4}]}
const adapted=rigidDesign({design,fracture:{body:'block',cuts,energyPerArea:.1}})
assert.equal(adapted.fracture.firstPart,4)
close((await rigidScene({...adapted,seconds:.34})).report.fracture.masses,report.fracture.masses)
for(const bad of [{grid:[2,1,1]},...[
 null,{},[[]],[[],[],[]],[[0],[],[]],[[1],[],[]],[[.8,.7],[],[]],[[.2,.2],[],[]],
 [[Infinity],[],[]],[[null],[],[]],[['.3'],[],[]],[[.1,.2,.3],[.2,.6],[.1,.3]]].map(cuts=>({cuts}))])
 assert.throws(()=>createBreakWorld({bodies:[box]},{...fracture,...bad}),/rigid break:/)
assert.throws(()=>createBreakWorld({bodies:[{...box,planar:true}]},fracture),/planar/)

// Off-centre collision on the wide cell near the cut. The narrow cell's
// centre is closer, so choosing the nearest centre would give the wrong ID.
const impact={seconds:.06,units:100,hz:100,gravity:[0,0,0],floor:null,origin:[3,2,1],
 bodies:[{...box,position:[0,0,0],rotation:[0,1,0,1]},
 {position:[0,.64,.25],radius:.1,velocity:[0,-1,0]}],
 contactWet:{body:'block',radius:.1,depth:.01},fracture:{...fracture,cuts:[[.2],[],[]]}}
const stamp=(await rigidScene(impact)).report.contact.contactWet
assert.equal(stamp.part,11)
close(stamp.center,[3,52,26])
close(stamp.normal,[0,1,0])

// Verify the parallel-axis theorem and the separation impulse on all
// three axes, before and exactly at detachment.
const recipe={hz:120,gravity:[0,0,0],floor:null,bodies:[
 {radius:.24,mass:1.9,position:[-1.25,.35,.2],velocity:[8,0,0],restitution:.15},
 {...box,size:[1.2,1.3,1.4],rotation:[.1,.2,.3,.85],position:[0,0,0],angularVelocity:[.3,-.6,.2],restitution:.1}]}
const options={...fracture,cuts:[[.12,.65],[.28],[.77]],energyPerArea:.01,separation:1}
const full=createGranular(recipe).prime(),split=createBreakWorld(recipe,options)
function totals(bodies){
 const sums=Array(11).fill(0)
 for(const b of bodies){
   const {position:x,mass:m,velocity:v,angularVelocity:w}=b
   const angular=b.box?momentum(b):w.map(q=>q*b.inertia)
   sums[0]+=m
   for(let i=0;i<3;i++){
     const j=(i+1)%3,k=(i+2)%3
     sums[1+i]+=m*x[i]
     sums[4+i]+=m*v[i]
     sums[7+i]+=angular[i]+m*(x[j]*v[k]-x[k]*v[j])
     sums[10]+=.5*(m*v[i]**2+w[i]*angular[i])
   }
 }
 return sums
}
for(let tick=0;tick<30&&!split.breaks.length;tick++){
 full.step();split.step()
 const expected=totals(full.bodies)
 expected[10]+=split.breaks[0]?.separationEnergy??0
 close(totals(split.bodies),expected)
}
assert.ok(split.breaks[0]?.separationEnergy>0)
console.log('Unequal cuts OK · rotated surface, SI design, mass centre, linear and angular momentum, separation energy')
