// Two pairs on parallel Z axes. All expected dimensions below are in mm.
// The second shaft has a 0.1 mm eccentricity and only 5.1 mm of insertion.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

function dimensions(unit,k){
 const mm=x=>x*k
 const fit={shaft:[-.02,.04].map(mm),hole:[-.04,.02].map(mm),
  radial:mm(.03),axial:mm(.1),minOverlap:mm(5)}
 return {unit,tolerance:mm(1e-9),
  params:{shaftD:mm(9.38),holeD:mm(10),pitch:mm(25),dx:mm(.06),dy:mm(.08),dz:mm(5.9)},
  parts:[
   {name:'bush',part:30,repeat:2,rotate:[90,0,0],at:['i*pitch',0,0],
    radius:mm(8),innerRadius:'holeD/2',height:mm(10)},
   {name:'pin',part:4,repeat:2,rotate:[90,0,0],radius:'shaftD/2',height:mm(12)}
  ],
  constraints:[{a:'pin[*]',b:'bush[*]',offset:['i*dx','i*dy','i*dz']}],
  checks:[{kind:'bore',a:'pin[*]',b:'bush[*]',min:mm(.2),max:mm(.39),fit}]}
}
function rejected(result,index){
 assert.equal(result.pass,false)
 assert.equal(result.failedCount,1)
 assert.equal(result.checks[index].pass,false)
 assert.equal(result.checks[1-index].pass,true)
 assert(!Object.hasOwn(result,'source'))
}

for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 const near=(v,mm)=>assert(Math.abs(v/k-mm)<1e-9,unit+': '+v/k+' mm != '+mm+' mm')
 function interval(actual,lo,hi){
  assert.equal(actual.length,2)
  near(actual[0],lo)
  near(actual[1],hi)
 }
 const design=dimensions(unit,k),original=structuredClone(design)
 const tune={param:'shaftD',range:[8.86*k,9.66*k],check:1,target:.2*k,epsilon:1e-10*k}
 const plain=structuredClone(design)
 delete plain.checks[0].fit
 const nominal=design3d({design:plain})
 assert(nominal.pass)
 near(nominal.checks[1].value,.21)
 const standard=design3d({design:plain,tune:{...tune,range:[9.2*k,9.6*k]}})
 assert(standard.tune.reached&&standard.pass)
 near(standard.tune.value,9.4)
 plain.checks[0].fit={}
 const exact=design3d({design:plain})
 assert(exact.pass)
 interval(exact.checks[1].fit.radial,.21,.21)
 const initial=design3d({design})
 rejected(initial,1)
 near(initial.checks[1].nominal,.21)
 near(initial.checks[1].value,.14)

 // At worst the hole loses 0.04 and the shaft gains 0.04 on diameter.
 // Half that loss plus 0.03 relative radial error costs 0.07 of clearance.
 // 10 - 2*(0.2 + 0.1 + 0.07) = 9.26 mm, not the nominal 9.40 mm.
 const solved=design3d({design,tune,detail:'full'})
 assert(solved.pass&&solved.tune.reached)
 assert.equal(solved.tune.check,1)
 near(solved.tune.endpoints[0],.4)
 near(solved.tune.endpoints[1],0)
 near(solved.tune.value,9.26)
 near(solved.tune.measured,.2)
 near(solved.tune.residual,0)
 near(solved.source.design.params.shaftD,9.26)
 assert.deepEqual(solved.parts.map(p=>p.part),[30,31,4,5])
 assert.deepEqual(solved.checks.map(q=>[q.a,q.b]),[['pin[0]','bush[0]'],['pin[1]','bush[1]']])
 const [first,second]=solved.checks
 for(const q of solved.checks){
  interval(q.fit.diametral,.66,.78)
  assert.equal(q.value,q.fit.radial[0])
 }
 near(first.eccentricity,0)
 near(first.overlap,10)
 near(first.nominal,.37)
 near(first.value,.30)
 interval(first.fit.radial,.30,.39)
 interval(first.fit.overlap,10,10)
 near(second.eccentricity,.10)
 near(second.overlap,5.1)
 near(second.nominal,.27)
 near(second.value,.20)
 interval(second.fit.radial,.20,.32)
 interval(second.fit.overlap,5,5.2)

 // Address just the second pair by name and tune the hole instead. This
 // reverses the monotonic direction and keeps the original 9.38 mm shaft.
 const direct={...design,checks:[{...design.checks[0],a:'pin[1]',b:'bush[1]'}]}
 const hole=design3d({design:direct,tune:{...tune,check:0,param:'holeD',range:[9.92*k,10.32*k]}})
 assert(hole.pass&&hole.tune.reached)
 near(hole.tune.value,10.12)
 near(hole.source.design.params.shaftD,9.38)
 interval(hole.checks[0].fit.radial,.20,.32)

 // Target reached on the other expanded reference, but the second pair
 // can no longer meet its required minimum. No usable source may escape.
 const other=design3d({design,tune:{...tune,check:0}})
 assert(other.tune.reached)
 near(other.tune.value,9.46)
 near(other.checks[0].value,.2)
 near(other.checks[1].value,.1)
 rejected(other,1)

 // Isolate failures on the opposite radial endpoint and on insertion.
 const saved=JSON.parse(JSON.stringify(solved.source.design))
 const loose=structuredClone(saved)
 loose.params.shaftD=9.24*k
 const wide=design3d({design:loose})
 rejected(wide,0)
 assert.equal(wide.checks[0].reason,'above maximum radial clearance')
 near(wide.checks[0].nominal,.38)
 interval(wide.checks[0].fit.radial,.31,.40)
 const shallow=structuredClone(saved)
 shallow.params.dz=5.91*k
 const short=design3d({design:shallow})
 rejected(short,1)
 assert.equal(short.checks[1].reason,'below minimum overlap')
 near(short.checks[1].overlap,5.09)
 interval(short.checks[1].fit.overlap,4.99,5.19)

 // Zero guaranteed insertion is invalid even with no positive minimum
 // requested. The sum of the axial offset and its error is exactly 11 mm.
 // In cm the second sum left a spurious 2.22e-16 cm before rounding.
 for(const [dz,axial] of [[10.9,.1],[10.95,.05]]){
  const edge=structuredClone(saved)
  edge.params.dz=dz*k
  Object.assign(edge.checks[0].fit,{minOverlap:0,axial:axial*k})
  const contact=design3d({design:edge})
  const q=contact.checks[1]
  assert.equal(q.pass,false,unit+' axial overlap '+q.fit.overlap[0]+' at '+dz+' mm')
  rejected(contact,1)
  assert.equal(q.value,null)
  assert.equal(q.fit.overlap[0],0)
  near(q.overlap,axial)
  interval(q.fit.overlap,0,2*axial)
  // A real positive insertion one micrometre inside the same limit
  // must still work, independent of the chosen design unit.
  edge.params.dz=(dz-.001)*k
  const inside=design3d({design:edge})
  assert(inside.pass&&inside.source)
  near(inside.checks[1].fit.overlap[0],.001)
 }
 const tilted=structuredClone(saved)
 tilted.parts[1].rotate[0]=89.99
 const invalid=design3d({design:tilted})
 assert(!invalid.pass&&!Object.hasOwn(invalid,'source'))
 assert(invalid.checks.every(q=>q.value===null&&q.reason==='axes not parallel'))
 assert.deepEqual(design3d({design:saved}).checks,solved.checks)
 assert.deepEqual(design,original)
}
console.log('design_3d fit variants OK · 9.26 mm shaft, mm/cm/m, repeated pairs, worst clearance and insertion')
