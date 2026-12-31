import assert from 'node:assert/strict'
import {modelWindow} from '../../engine/core/model-window.js'

// A small CPU array stands in for device storage. Check the actual contents
// at each advertised offset, including after a failed transfer and a seek.
const shot=(...specs)=>({layers:specs.map(([scene,count])=>({B:{name:'model'},given:{scene,count}})),tr:{cut:true}})
function run(acts){
 const plan=modelWindow(acts,undefined,0),base=5,place=new Map()
 assert(plan.stream)
 const memory=new Uint32Array(base*4+plan.bytes/4+4).fill(99)
 const loads=[]
 const code=l=>l.given.scene.charCodeAt(0)
 const length=l=>1+3*l.given.count
 async function show(first,second,fail){
   loads.length=0
   await plan.ensure(first,second,base,place,l=>{
     loads.push(l.given.scene)
     if(fail===l.given.scene)throw Error('interrupted')
     return new Uint32Array(length(l)*4).fill(code(l))
   },(offset,data)=>memory.set(data,offset*4))
   for(const act of [first,second])if(act)for(const l of act.layers){
     const [at,n]=place.get(l)
     assert.equal(n,length(l))
     assert(at>=base&&at+n<=base+plan.bytes/16)
     assert(memory.subarray(at*4,(at+n)*4).every(v=>v===code(l)))
   }
   assert(memory.subarray(0,base*4).every(v=>v===99)&&memory.subarray(-4).every(v=>v===99))
   return [...loads]
 }
 return {show,plan}
}
// The smaller arriving model would consume the only gap large enough for D.
const first=shot(['A',700],['K',200],['B',400])
const second=shot(['C',400],['K',200],['D',700])
const one=run([first,second])
assert.deepEqual(await one.show(first),['A','K','B'])
assert.deepEqual((await one.show(second)).sort(),['C','D'])
assert.deepEqual(await one.show(second),[])
assert.deepEqual((await one.show(first)).sort(),['A','B'])
assert.equal(one.plan.bytes,(3+3*1300)*16)
// A seven-unit model can fit if the two-unit layer moves. Keep the eight.
const a=shot(['K',800],['A',400],['J',200])
const b=shot(['K',800],['J',200],['C',700])
const two=run([a,b])
await two.show(a)
await assert.rejects(two.show(b,undefined,'J'),/interrupted/)
assert.deepEqual(await two.show(b),['J'])
assert.deepEqual(await two.show(a),['A'])
const three=run([a,b])
await three.show(a)
assert.deepEqual((await three.show(b)).sort(),['C','J'])
// Exercise shared layers on both sides of a transition.
const c=shot(['P',300],['J',200]),d=shot(['Q',180],['P',300],['R',200])
d.tr={seconds:1}
const four=run([a,b,c,d])
for(const pair of [[a],[b],[c,d],[d],[c],[b],[a],[c,d]])await four.show(...pair)
console.log('✓ Model window preserves resident bytes on fragmentation, failed reads and reverse seeks')
