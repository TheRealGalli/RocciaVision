import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {designContact} from '../../engine/design-contact.js'

const design={unit:'mm',params:{dev:.05},parts:[
 {name:'pin',at:[.1,0,0],height:20,radius:4.7,innerRadius:2},
 {name:'bush',at:[0,0,0],height:20,radius:8,innerRadius:5}]}
const check={kind:'bore',a:'pin',b:'bush'}
const inspect=(fit,extra={})=>design3d({design:{...design,checks:[{...check,fit,...extra}]}}).checks[0]
const near=(x,y)=>assert(Math.abs(x-y)<1e-10,x+' != '+y)
const low=inspect({shaft:['-dev','dev'],hole:[0,'2*dev'],radial:'dev',axial:'dev'})
near(low.value,.125)
near(low.fit.radial[1],.325)
near(low.fit.overlap[0],19.95)
const press=inspect({shaft:[.6,.7]})
assert.equal(press.pass,false)
assert.match(press.reason,/below minimum radial/)
const loose=inspect({hole:[0,.2]},{max:.28})
assert.equal(loose.pass,false)
assert.match(loose.reason,/above maximum radial/)
const short=inspect({axial:.6,minOverlap:19.5})
assert.equal(short.pass,false)
assert.match(short.reason,/minimum overlap/)
for(const invalid of [false,null,[],{unknown:2},{shaft:null},{shaft:[0]},{hole:[2,1]},
 {shaft:[-5.4,0]},{hole:[-10,0]},{hole:[0,6]},{axial:-.01},{radial:-.01},
 {minOverlap:-1},{shaft:[0,NaN]},{hole:[0,'missing']},{radial:null}])
 assert.throws(()=>inspect(invalid),/design_3d/)
assert.throws(()=>inspect({},{kind:'gap',axis:'x'}),/unknown field fit/)

// Translation along X through a tilted sleeve. Both ends are clear. A
// cross-section visits one wall, crosses the empty bore, then the other.
const angle=-Math.atan2(3,4)*180/Math.PI
const tilted={unit:'mm',parts:[
 {name:'bush',at:[0,0,0],height:80,radius:10,innerRadius:7,rotate:[0,0,angle]},
 {name:'pin',at:[.8,24.4,0],height:80,radius:3,rotate:[0,0,angle]}]}
const {parts,explode}=design3d({design:tilted,explode:{axis:'x',fixed:'bush',gap:2},detail:'full'})
const {first,blocked}=explode.path
assert.equal(blocked,1)
assert.equal(first.intervals.length,2)
const travel=explode.groups[1].shift[0]
near(travel,59.6)
first.intervals.flat().forEach((p,i)=>near(p,[1,10,18,27][i]/47.68))
near(first.enter,first.intervals[0][0])
near(first.exit,first.intervals[0][1])
// Independent check against static geometry on both sides of each wall.
for(let i=0;i<=60;i++){
 const p=i/60
 const moved={...parts[1],center:parts[1].center.map((x,k)=>k?x:x+travel*p)}
 const contact=designContact(parts[0],moved)
 assert.equal(first.intervals.some(([u,v])=>p>u&&p<v),contact.gap<0)
}
console.log('Fit and sweep OK · deviations, formulas, invalid walls and two disjoint collision windows')
