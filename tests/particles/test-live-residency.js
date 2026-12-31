import assert from 'node:assert/strict'
import {liveCache,liveBlockRows,planLiveRows} from '../../engine/core/live-residency.js'

const block=rows=>rows?new Float32Array(rows*4):null
const cap=1<<21
const A={},B={},C={},D={}
const acts=[{a1:0,layers:[A]},{a1:6,layers:[B]},{a1:10,layers:[C,D]}]
const place=new Map([[A,[0,3]],[B,[3,3]],[C,[6,3]],[D,[6,3]]])
const plan=(time,sizes)=>planLiveRows(acts,place,time,9,sizes.map(block))
const backup=structuredClone([...place.values()])
// Keep both sides through the transition. Future slots and an aliased
// startup skin stay reserved. At the exact end the old slot is free.
for(const t of [0,4,5.999999]){
  assert.throws(()=>plan(t,[1]),/insufficient world storage/)
  assert.deepEqual(plan(t,[0,0]),[null,null])
}
assert.deepEqual(plan(6,[3,0]),[[0,3],null])
assert.throws(()=>plan(9.9999,[2,2]),/insufficient world storage/)
assert.deepEqual(plan(10,[3,3]),[[0,3],[3,3]])
assert.deepEqual([...place.values()],backup)
assert.throws(()=>plan(10,[1,4,0]),/too many points/)
assert.throws(()=>plan(10,[0,0,1,1]),/three world blocks/)
assert.throws(()=>plan(NaN,[1]),/invalid clock/)
assert.throws(()=>planLiveRows(acts,new Map([[A,[6,4]]]),0,9,[block(1)]),/resident/)
for(const invalid of [new Float32Array(2),new Float32Array(),new Float64Array(4),{}])
  assert.throws(()=>liveBlockRows(invalid,42),/vec4/)
assert.equal(liveBlockRows(null,42),0)

// The initial static world can be bigger than the per-push limit. The
// cloud pair alone fits in 32 MiB. Its two 256x256 maps do not.
const rain=256*256+5
const live=(extra)=>planLiveRows([acts[0]],new Map([[A,[0,1+480000*3+extra]]]),0,cap,
  [block(1+200000*3+extra),null])
assert.deepEqual(live(0),[[1440001,600001],null])
assert.throws(()=>live(rain),/insufficient world storage/)

const cache=liveCache(cap)
const complete=1+3*262144+rain+Math.ceil(262144/4)
assert(complete<cache.maxRows)
const normal=[{a1:0,layers:[A]}],at=new Map([[A,[0,complete]]])
assert.deepEqual(planLiveRows(normal,at,0,cap,[block(complete)],cache.maxRows),[[complete,complete]])
const small=liveCache(30)
const first=await small.read('a',()=>block(15))
assert.equal(await small.read('a',()=>null),first)
await assert.rejects(small.read('tooBig',()=>block(16)),/too many points/)
assert.equal(small.rows,15)
for(let i=0;i<32;i++)await small.read(i,()=>block(15))
assert.equal(small.rows,120)
assert.equal(small.size,8)
for(let i=0;i<32;i++)await small.read('b'+i,()=>block(2))
assert.equal(small.rows,24)
assert.equal(small.size,12)
const concurrent=await Promise.all([1,2].map(n=>small.read('c',async()=>block(3*n))))
assert.equal(concurrent[0],concurrent[1])
assert.equal(small.rows,25)

// Independent oracle: every occupied bit pattern and every legal triple
// in a small arena. Try all start addresses, including unused holes.
const size=9
const bits=(at,n)=>((1<<n)-1)<<at
function possible(mask,sizes,i=0){
  if(i===sizes.length)return true
  const n=sizes[i]
  for(let at=0;at+n<=size;at++){
    const span=bits(at,n)
    if(!(mask&span)&&possible(mask|span,sizes,i+1))return true
  }
  return false
}
let cases=0
const pool=[null,block(1),block(2),block(3)]
for(let mask=0;mask<1<<size;mask++){
  const occupied=new Map()
  for(let i=size-1;i>=0;i--)if(mask&(1<<i))occupied.set({},[i,1])
  const queued=[...occupied.keys()].map((l,i)=>({a1:1+i,layers:[l]}))
  for(let n=0;n<64;n++){
    const sizes=[n&3,(n>>2)&3,n>>4]
    const test=()=>planLiveRows(queued,occupied,0,size,sizes.map(i=>pool[i]))
    if(!possible(mask,sizes))assert.throws(test,/insufficient world storage/)
    else{
      const answer=test()
      assert.deepEqual(answer,test())
      let used=mask
      for(const [j,slot] of answer.entries()){
        if(!sizes[j]){assert.equal(slot,null);continue}
        const [at,len]=slot
        assert.equal(len,sizes[j])
        assert(Number.isInteger(at)&&at>=0&&at+len<=size)
        assert.equal(used&bits(at,len),0)
        used|=bits(at,len)
      }
    }
    cases++
  }
}
console.log('Live world storage OK:',cases,'layouts, full transitions, queued and shared models, relief overflow')
