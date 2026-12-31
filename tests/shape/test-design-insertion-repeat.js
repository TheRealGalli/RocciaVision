import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' != '+y)
const fit={shaft:['-.02*(i+1)','.04*(i+1)'],hole:['-.04*(i+1)','.02*(i+1)'],
 radial:.03,axial:.6,minOverlap:5.4}
const design={unit:'mm',parts:[
 {name:'bush',repeat:2,radius:7,innerRadius:5,height:12,rotate:[90,0,0],at:['30*i',0,0]},
 {name:'pin',repeat:2,radius:4.5,height:8,rotate:[-90,0,0],at:['30*i+.1',0,4]}
],checks:[
 {kind:'distance',a:'bush[0]',b:'bush[1]',min:30},
 {kind:'bore',a:'pin[*]',b:'bush[*]',min:.2,max:.48,fit}
]}
const joints=[{part:'pin[*]',drive:'1-p',shift:[.2,0,12]}]
function interval(list,enter){
 assert.equal(list.length,1)
 near(list[0][0],enter)
 near(list[0][1],1)
}
function extremum(row,gap,p){
 near(row.gap,gap)
 near(row.p,p)
 assert.equal(row.step,0)
}

// At rest both pins pass. The second pin's tighter worst-case radial
// clearance fails only during insertion, at the first possible engagement.
for(const i of [0,1]){
 const check=1+i
 const {pass,motionCheck}=design3d({design,joints,motionCheck:{insertion:check,samples:2}})
 const q=motionCheck.insertion
 assert.equal(pass,true)
 assert.equal(q.check,check)
 assert.equal(q.a,'pin['+i+']')
 assert.equal(q.b,'bush['+i+']')
 assert.equal(q.status,i?'belowMinimum':'clear')

 // The axes are opposite. Centre separation along Z is 16 - 12p mm.
 // The ends meet at separation 10, or 10 ± .6 with axial tolerances.
 interval(q.possible,.45)
 interval(q.nominal,.5)
 interval(q.guaranteed,.55)
 near(q.peakOverlap.value,5.4)
 near(q.peakOverlap.p,1)

 // Eccentricity .3 - .2p is .21 at p=.45 and .10 at p=1.
 // Diameter deviations consume .04 and .08 mm of radial margin.
 extremum(q.minimum,i?.18:.22,.45)
 extremum(q.maximum,i?.47:.45,1)
 extremum(q.nominalMinimum,.30,.5)
}
console.log('Repeated insertion OK · expanded index, opposite axes, reverse travel and individual tolerances')
