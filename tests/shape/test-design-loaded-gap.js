import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-10,x+' != '+y)
for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 const design={unit,params:{h:10*k},parts:[
   {name:'rail',at:[0,0,0],size:[500*k,'h',20*k],density:5000},
   {name:'stop',at:[0,7*k,0],radius:k}
 ],checks:[{kind:'clearance',a:'rail',b:'stop'}]}
 const bending={part:'rail',axis:'x',loadAxis:'y',support:'cantilever',youngGPa:100,forceN:2}
 const compare={param:'h',values:[10*k],check:0,minLoadedGap:.495*k}
 const run=(opts={})=>design3d({design,bending,compare,...opts}).compare.rows[0]
 const failed=run()
 near(failed.checkValue/k,1)
 // Centreline motion alone leaves 0.5 mm. The chord of a fibre
 // 5 mm off-axis must also enter the bound. I = 20*10³/12 mm⁴.
 const slope=2*500**2/(2*100000*(20*10**3/12))
 const chord=5*Math.hypot(1-1/Math.hypot(1,slope),slope/Math.hypot(1,slope))
 near(failed.displacementBoundMm,.5+chord)
 near(failed.loadedGapLower/k,.5-chord)
 assert.equal(failed.status,'unresolved')
 assert.deepEqual(failed.failed,['minLoadedGap'])
 const enough={...compare,minLoadedGap:.49*k}
 const fixed=run({compare:enough})
 assert.equal(fixed.status,'withinLimits')
 const gap=run({compare:enough,design:{...design,checks:[{kind:'gap',axis:'y',a:'rail',b:'stop'}]}})
 near(gap.loadedGapLower/k,.5-chord)
 const sweep={...enough,check:'sweep'}
 const steps=[{parts:['stop'],axis:'z',travel:100*k}]
 const moving={design:{...design,parts:[design.parts[0],{...design.parts[1],at:[0,7*k,-50*k]}]},
   compare:sweep,explode:{steps},motionCheck:{sweep:true,pairs:[{a:'stop',b:'rail'}],samples:2}}
 const path=run(moving)
 near(path.loadedGapLower/k,.5-chord)
 assert.equal(path.status,'withinLimits')
 assert.throws(()=>run({...moving,explode:{steps,order:'auto'}}),/fixed order/)
 const simple=run({bending:{...bending,support:'simplySupported',forceN:0,uniformNPerM:4}})
 const expectedSlope=.004*500**3/(24*100000*(20*10**3/12))
 near(simple.displacementBoundMm,simple.maxDeflectionMm+10*Math.sin(Math.atan(expectedSlope)/2))
 const other={name:'extra',at:[500*k,0,0],radius:k}
 const unrelated={...design,parts:[...design.parts,other],checks:[{kind:'clearance',a:'stop',b:'extra'}]}
 assert.throws(()=>run({design:unrelated}),/between the beam/)
 assert.throws(()=>run({design:{...design,checks:[{kind:'distance',a:'rail',b:'stop'}]}}),/gap or clearance/)
 assert.throws(()=>run({compare:{...compare,check:undefined}}),/needs a check/)
 assert.throws(()=>run({...moving,design:unrelated,motionCheck:{sweep:true,pairs:[{a:'stop',b:'extra'}]}}),/every sweep pair/)
}
console.log('loaded gap OK · section rotation chord, static gap and clearance, staged sweep and support variants')
