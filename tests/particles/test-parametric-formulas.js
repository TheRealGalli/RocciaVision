import assert from 'node:assert/strict'
import {fn} from '../../engine/formula.js'
import {surfaceFormulas} from '../../engine/parametric-formulas.js'

// The material uses the same fixed formula in two channels. Coordinates
// depend on both UV variables, only one of them, or neither.
const args=['gain','u0','v2','u','v'],values=[.75,.2,.3]
const material='clamp(gain*length(u0,v2)+.1,0,1)'
const fields=['u+.1*sin(tau*v)','gain*v','sqrt(gain)+u0-v2',material,material,'u<.5?gain:v','-0']
let checks=0
const compile=surfaceFormulas(args,values,tree=>{checks++;assert(tree.k)})
const actual=fields.map(compile)
assert.equal(checks,fields.length-1)
assert.equal(actual[3],actual[4])
const expected=fields.map(s=>fn(s,args).bind(null,...values))
const compare=(u,v)=>{
 for(let j=0;j<fields.length;j++)assert.equal(actual[j](u,v),expected[j](u,v))
}
for(const [u,v] of [[0,0],[.5,.9],[.125,.4],[1,1],[.3,.7],[.3,.01],[.125,.4]])compare(u,v)
assert(Object.is(actual.at(-1)(0,0),-0))
const ref=surfaceFormulas(args,[.5,.2,.3],()=>{})
assert.notEqual(ref(material)(.5,.5),actual[3](.5,.5))
assert.equal(compile(material)(1,1),expected[3](1,1))
assert(Number.isNaN(compile('sqrt(-1)')(.1,.2)))
assert.equal(compile('1/0')(0,0),Infinity)
assert.throws(()=>compile('u<1?gain:missing'),/unknown name/)
assert.throws(()=>compile('sin('),/unexpected end/)
const rejected=surfaceFormulas(args,values,()=>{throw Error('formula is too complex')})
assert.throws(()=>rejected(material),/too complex/)
assert.throws(()=>rejected(material),/too complex/)

// Count real evaluations with a local synthetic parameter. Object
// coercion is instrumentation only. Surface parameters are numbers.
let reads=0
const counted=surfaceFormulas(['gain','u','v'],[{valueOf(){reads++;return .25}}],()=>{})
const fixed=counted('sqrt(gain)'),varying=counted('u+gain*v')
assert.equal(reads,0)
for(let i=0;i<100;i++)assert.equal(fixed(i/100,0),.5)
assert.equal(reads,1)
for(let i=0;i<8;i++)assert.equal(varying(i/8,1),i/8+.25)
assert.equal(reads,9)
console.log('✓ Bound surface formulas, per-chart scope, UV dependencies, lazy constants and errors')
