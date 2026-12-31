import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-9,x+' != '+y)
const add=(a,b)=>a.map((v,i)=>v+b[i])
// A fixed rotation with local X=(4,3,0)/5 and Y=(-3,4,0)/5.
const rotate=[0,0,Math.atan2(3,4)*180/Math.PI]
const world=([x,y,z])=>[(4*x-3*y)/5,(3*x+4*y)/5,z]
function verify(shape,radius,offset,delta,status,p,gap,min=0){
 const base=[7,-2,4],drift=[2,-3,1]
 const design={unit:'mm',parts:[
   {name:'body',at:base,...shape},
   {name:'probe',at:add(base,world(offset)),radius}
 ]}
 const joints=[{part:'body',shift:drift,drive:'p'},{part:'probe',shift:add(drift,world(delta)),drive:'p'}]
 for(const [a,b] of [['body','probe'],['probe','body']]){
   const motionCheck={pairs:[{a,b}],samples:2,sweep:true,min}
   const {sweep}=design3d({design,joints,motionCheck}).motionCheck
   assert.equal(sweep.tested,1)
   assert.equal(sweep.unresolved,0)
   assert.equal(sweep.status,status)
   assert.deepEqual([sweep.minimum.a,sweep.minimum.b],[a,b])
   near(sweep.minimum.p,p)
   near(sweep.minimum.gap,gap)
 }
}

// At p=.55 the centre is inside the box at (.5,-1.5,0). Distances to
// +X and -Y are both 1.5. Either side makes one of those distances smaller.
const box={size:[4,6,8],rotate}
verify(box,.5,[-5,-7,0],[10,10,0],'interference',.55,-2)

// The nearest face stays 2 mm away throughout x in [-2,2]. Report
// the first instant of the plateau rather than its midpoint or exit.
verify({size:[8,4,6],rotate},.5,[-6,0,0],[12,0,0],'interference',1/3,-2.5)

// At p=.4 the offset from the upper corner is (3,4,12), perpendicular
// to the relative velocity (-40,30,0). The common drift cancels.
verify(box,.5,[21,-5,16],[-40,30,0],'clear',.4,12.5)
verify(box,13,[21,-5,16],[-40,30,0],'touching',.4,0)

// The sphere centres attain the same perpendicular distance of 13 mm
// at p=.3. Changing only their radii exercises the signed thresholds.
for(const [radius,status,gap] of [[6,'belowMinimum',1],[7,'touching',0],[8,'interference',-1]])
 verify({radius:6},radius,[15,-5,12],[-40,30,0],status,.3,gap,2)
console.log('Diagonal sweep OK · moving pairs, rotated corner, interior minima and plateau onset')
