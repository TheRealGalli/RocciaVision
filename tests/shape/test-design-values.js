import assert from 'node:assert/strict'
import {designValues} from '../../engine/design-values.js'

const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-10,x+' != '+y)
const input={clearSpan:'pitch-post',run:'2*margin+count*pitch',post:80,margin:'post/2',pitch:'post+panel',count:3,panel:620}
const snapshot=structuredClone(input)
const {params,value}=designValues(input)
assert.deepEqual(input,snapshot)
assert.deepEqual(params,{...input,clearSpan:620,run:2180,margin:40,pitch:700})
assert.deepEqual(params,designValues(Object.fromEntries(Object.entries(snapshot).reverse())).params)
input.post=100
input.extra=10
assert.equal(value('run'),2180)
assert.throws(()=>value('extra'),/unknown parameter extra/)
assert.equal(designValues(snapshot).value('run'),2180)
assert.equal(designValues(input).value('run'),2260)
assert.deepEqual([0,1,2].map(i=>value('margin+i*pitch','x',{i})),[40,740,1440])
assert.throws(()=>value('margin+i*pitch','y'),/y: i requires/)
assert.equal(value('margin+i*pitch','z',{i:0}),40)
assert.equal(value('1<2 ? 3 : 1/0'),3)
assert.equal(value('i>0 ? pitch/i : 0','x',{i:0}),0)
assert.equal(value('i>0 ? pitch/i : 0','x',{i:2}),350)
assert.equal(value('0.5 ? 2 : 3'),3)
assert.equal(value(0),0)
assert.equal(value(-1e9),-1e9)
assert.equal(value('1e9'),1e9)
assert.equal(value('1e6*1e6/1e6'),1e6)
assert.equal(value('-2^2 + pow(3,2) + 2^-1'),5.5)
assert.equal(value('-7%3+mod(7,3)'),3)
assert.equal(value('floor(2.4)+ceil(-2.5)+round(-1.5)'),-1)
assert.equal(value('fract(-2.25)+sign(-2)+abs(-1)'),.75)
assert.equal(value('max(-1,5,0)+min(1,-2,-1)'),3)
assert.equal(value('clamp(-1,0,1)+mix(1,3,.5)+smooth(0,1,.5)+step(2,2)'),3.5)
assert.equal(value('1<2 + 0'),1)
assert.equal(value('(1<=1) + (0>=0) + (2>3)'),2)
near(value('sqrt(9)+length(3,4,12)+log(e)+exp(0)'),18)
near(value('sin(tau/4)+cos(pi/3)+tan(pi/4)'),2.5)
near(value('asin(1)+acos(0)+atan(1)+atan2(1,1)'),1.5*Math.PI)
near(value('length('.repeat(24)+'1'+',0)'.repeat(24)),1)

for(const name of ['pi','tau','e','sin','length','if','i','__proto__','constructor','prototype.x','toString','1x','x'.repeat(32)]){
 assert.throws(()=>designValues({[name]:1}),/params/)
}
for(const bad of [null,[],true,0,'x',Object.create({foo:1})])assert.throws(()=>designValues(bad),/params/)
for(const bad of [NaN,Infinity,-Infinity,1e9+1,-1e9-1,null,[],{},true,undefined,'','1e400','max(0,-1/0)','(1/0)^0','sqrt(-1)','pow(10,10)','1+','7mm','globalThis','x.y','sin()','x=1','noise(1,2)','1?2:bad','__proto__']){
 assert.throws(()=>value(bad,'parts[3].size[2]'),/parts\[3\]\.size\[2\]/)
}
for(const i of [undefined,null,-1,1.1,'0',Infinity])assert.throws(()=>value('i','x',{i}),/x: i requires/)
assert.throws(()=>designValues({a:'i'}),/params.a: i requires/)
assert.throws(()=>designValues({a:'b',b:'c',c:'a'}),/cycle a -> b -> c -> a/)
assert.throws(()=>designValues({a:'a'}),/cycle a -> a/)
assert.throws(()=>designValues({a:'1 ? 1 : a'}),/cycle a -> a/)
assert.throws(()=>designValues({a:'b',b:'c'}),/params.b: unknown parameter c/)
assert.throws(()=>value('1'.padEnd(257)),/256/)
assert.throws(()=>value('1+'.repeat(48)+'1'),/96/)
const chain=Object.fromEntries(Array.from({length:64},(_,i)=>['a'+i,i===63?1:'a'+(i+1)+'+1']))
assert.equal(designValues(chain).params.a0,64)
assert.throws(()=>designValues({...chain,last:1}),/64/)
// Cache only successful, index-independent values in one parameter set.
const raw={twice:'side+side',side:'base/2',copy:'base/2',base:12}
const first=designValues(raw)
assert(Object.isFrozen(first.params))
assert.equal(first.value('base/2'),6)
assert.equal(first.value('twice+copy'),18)
raw.base=8
const second=designValues(raw)
assert.equal(second.value('twice+copy'),12)
assert.equal(first.value('twice+copy'),18)
for(const where of ['left','right']){
 assert(Object.is(first.value('-0',where),-0))
 assert.equal(first.value('side-side',where),0)
 assert.equal(first.value('side>0?copy:1/0',where),6)
 for(const [expr,error] of [['sqrt(-1)','non-finite result at sqrt()'],
   ['side>0?1:missing','unknown parameter missing'],['1e9+1','expected a finite value within ±1e9']])
  assert.throws(()=>first.value(expr,where),{message:'design_3d: '+where+': '+error})
}
assert.equal(first.value('1?side:i','with',{i:0}),6)
assert.throws(()=>first.value('1?side:i','without'),/without: i requires/)
for(const i of [3,0,1,3])assert.equal(first.value('i?side*i:copy','leg',{i}),i?6*i:6)
assert.throws(()=>first.value('i?side*i:copy','bad',{i:-1}),/bad: i requires/)
const fresh=designValues()
for(let i=0;i<257;i++)assert.equal(fresh.value('1+'+i),1+i)
assert.equal(fresh.value('1+256'),257)
assert.equal(fresh.value('1+0'),1)
assert.throws(()=>fresh.value('i','afterLimit'),/afterLimit: i requires/)
console.log('design values: dimensions, dependencies, repetition, grammar and limits')
