import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,x+' != '+y)
// Rotation about X then Z. The shared cylinder axis is (-12,16,15)/25.
const angle=Math.atan2(3,4)*180/Math.PI
const rotate=[angle,0,angle]
const world=(x,y,z)=>[(20*x-12*y+9*z)/25,(15*x+16*y-12*z)/25,(15*y+20*z)/25]
const drift=[1,-3,2]
const parts=[
 {name:'pin',height:6,radius:4.25,rotate,at:world(-.13,-9,-.34)},
 {name:'sleeve',height:6,radius:7,innerRadius:5,rotate,at:[0,0,0]}
]
const fit={shaft:[-.02,.04],hole:[-.04,.02],radial:.03,axial:.5,minOverlap:5.4}
const bore={kind:'bore',a:'pin',b:'sleeve',fit}
const motion=drive=>[
 {part:'sleeve',drive,shift:drift},
 {part:'pin',drive,shift:world(.6,20,.8).map((v,i)=>v+drift[i])}
]

function verify(drive,min,max,status){
 const design={unit:'mm',parts,checks:[{...bore,min,max}]}
 const report=design3d({design,joints:motion(drive),motionCheck:{insertion:0,samples:2},detail:'full'})
 const {insertion:r,pairs}=report.motionCheck
 assert.equal(report.pass,false) // static assembly starts disengaged
 assert.equal(report.motionCheck.status,'sampledClear')
 assert.deepEqual(pairs.map(({a,b})=>[a,b]),[['pin','sleeve']])
 assert.deepEqual([r.check,r.a,r.b,r.status],[0,'pin','sleeve',status])

 const p=q=>drive==='p'?q:1-q
 function interval(rows,lo,hi){
  assert.equal(rows.length,1)
  near(rows[0][0],Math.min(p(lo),p(hi)))
  near(rows[0][1],Math.max(p(lo),p(hi)))
 }
 function extremum(result,q,gap){
  assert.equal(result.step,0)
  near(result.p,p(q))
  near(result.gap,gap)
 }
 // Axial offset -9+20q, centre distance limits 6.5, 6, 5.5 mm.
 interval(r.possible,.125,.775)
 interval(r.nominal,.15,.75)
 interval(r.guaranteed,.175,.725)
 near(r.peakOverlap.value,5.5)
 near(r.peakOverlap.p,p(.45))

 // In the radial plane the offset is (.6,.8)*(q-.35)+(.08,-.06).
 // Its squared length is (q-.35)^2+.01. The bore/shaft diameter
 // extremes give radial clearances .71 and .77 before position error.
 // At q=.775 the favourable axial overlap just vanishes, but the
 // limiting radial gap still counts. The nominal limit is at q=.75.
 extremum(r.minimum,.775,.71-.03-Math.hypot(.425,.1))
 extremum(r.nominalMinimum,.75,.75-Math.hypot(.4,.1))
 extremum(r.maximum,.35,.77-(.1-.03))
}

verify('p',.24,.71,'clear')
verify('p',.25,.71,'belowMinimum')
verify('1-p',.24,.69,'aboveMaximum')
