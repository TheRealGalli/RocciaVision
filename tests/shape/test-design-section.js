import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
const near=(x,y)=>assert(Math.abs(x-y)<1e-8,x+' != '+y)
const cut=(part,axis,at=0)=>design3d({design:{unit:'cm',params:{level:2},
 parts:[{name:'a',at:[0,0,0],...part}]},section:{axis,at}}).section
const box={size:[2,4,6]}
assert.equal(cut(box,'x').sumArea,24)
assert.equal(cut(box,'y','level').sumArea,12)
assert.equal(cut(box,'z',3.01).parts.length,0)
const tilted={size:[2,2,2],rotate:[0,0,45]}
near(cut(tilted,'x').sumArea,4*Math.SQRT2)
assert.equal(cut(tilted,'x',Math.SQRT2).parts.length,0)
const oblique={size:[2,2,2],rotate:[30,30,30]}
assert.equal(cut(oblique,'z').parts[0].vertices.length,6)
const tube={radius:2,innerRadius:1,height:10}
near(cut(tube,'y',-5).sumArea,3*Math.PI)
near(cut(tube,'z').sumArea,20)
near(cut(tube,'x',1.5).sumArea,20*Math.sqrt(1.75))
assert.deepEqual(cut(tube,'x').axes,['y','z'])
near(cut({radius:5},'x',3).sumArea,16*Math.PI)
near(cut({...tube,rotate:[0,0,45]},'y').sumArea,3*Math.PI*Math.SQRT2)
near(cut({...tube,rotate:[0,0,-45]},'y',5/Math.SQRT2).sumArea,1.5*Math.PI*Math.SQRT2)
near(cut({...tube,rotate:[0,0,89.999999]},'y').sumArea,20)
near(cut({...tube,rotate:[0,0,89.999999]},'y',.5).sumArea,20*(Math.sqrt(3.75)-Math.sqrt(.75)))
assert.equal(cut(tube,'x',2).sumArea,0)
assert.throws(()=>cut(box,'a'),/axis/)
assert.throws(()=>cut(box,'z','bad'),/unknown parameter/)
console.log('design_3d sections OK · corners, cap, annulus, oblique and longitudinal cuts')
