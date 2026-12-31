// A 45-degree square in XY has the section |x| + |y| <= 4 mm.
// The sphere crosses X from -10 to 10. Only moving the box first can
// clear the path. The three stage boundaries are clear in either order.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' != '+y)
const pair={a:'ball',b:'gate'}
for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 function run(order,{lift=6,min=0,tolerance=.02,depth=12,progress,reverse=false}={}){
  const side=4*Math.SQRT2*k
  const design={unit,tolerance:tolerance*k,parts:[
   {name:'ball',part:7,radius:k,at:[-10*k,0,0]},
   {name:'gate',part:2,size:[side,side,depth*k],rotate:[0,0,45],at:[0,0,0]}
  ]}
  const steps=[{parts:['ball'],axis:'x',travel:20*k},{parts:['gate'],axis:'y',travel:lift*k}]
  const pairs=[reverse?{a:'gate',b:'ball'}:pair]
  const grid=progress?{progress}:{samples:3}
  return design3d({design,explode:{steps,order},motionCheck:{pairs,...grid,min:min*k,sweep:true},detail:'full'})
 }
 function verify(result,status,p,gap,sampled='sampledClear'){
  assert(result.pass)
  const {motionCheck:m}=result
  assert.equal(m.status,sampled)
  assert.equal(m.continuous,false)
  assert.equal(m.sweep.status,status)
  assert.equal(m.sweep.tested,1)
  assert.equal(m.sweep.unresolved,0)
  const hit=m.sweep.minimum
  assert.deepEqual(new Set([hit.a,hit.b]),new Set(['ball','gate']))
  near(hit.p,p)
  near(hit.gap/k,gap)
  assert.equal(result.explode.path.unresolved,0)
  assert.equal(result.explode.path.status,status==='interference'?'interference':'clear')
 }
 function crossing(result,step,enter,exit){
  const {path,steps}=result.explode
  assert.equal(path.blocked,1)
  assert.equal(path.first.step,step)
  for(const first of [path.first,steps[step].path.first]){
   near(first.enter,enter)
   near(first.exit,exit)
  }
 }

 // At p=1/4 the centre lies inside the box. The signed distance is
 // minus the distance to the nearest face, less the sphere radius.
 const blocked=run([0,1])
 verify(blocked,'interference',.25,-2*Math.SQRT2-1)
 crossing(blocked,0,(5+.02)/40,(15-.02)/40)
 near(blocked.motionCheck.pairs[0].minimumObserved.gap/k,5)
 const dense=run([0,1],{progress:[0,.25,.5,1]})
 verify(dense,'interference',.25,-2*Math.SQRT2-1,'interference')
 assert.deepEqual(dense.motionCheck.sweep,blocked.motionCheck.sweep)

 // At p=3/4 the nearest point is the lower corner of the raised box.
 // The positive one-millimetre gap is independent of the requested min.
 const auto=run('auto'),manual=run([1,0])
 assert.deepEqual(auto.explode.ordering.order,[1,0])
 assert.deepEqual(auto.explode.path,manual.explode.path)
 assert.deepEqual(auto.motionCheck,manual.motionCheck)
 verify(auto,'clear',.75,1)
 verify(run('auto',{min:1.05,reverse:true}),'belowMinimum',.75,1)
 verify(run([1,0],{min:1.01}),'clear',.75,1)
 verify(run([1,0],{lift:5}),'touching',.75,0)

 // Slight penetration around the corner is tolerated at 0.03 mm but
 // exceeds 0.01 mm. The endpoints are roots on a circle, not an AABB.
 verify(run([1,0],{lift:4.98,tolerance:.03}),'touching',.75,-.02)
 const clip=run([1,0],{lift:4.98,tolerance:.01})
 verify(clip,'interference',.75,-.02)
 const half=Math.sqrt(.99**2-.98**2)/40
 crossing(clip,1,.75-half,.75+half)

 // A thinner box has a whole interval of equal minima. The first point
 // occurs when the two sloping faces are exactly 1 mm from the centre.
 const flat=run([0,1],{depth:2})
 verify(flat,'interference',(6+Math.SQRT2)/40,-2)
}
console.log('design_3d sweep stages OK · oriented box, automatic order, signed minimum, first plateau, tolerances and mm/cm/m')
