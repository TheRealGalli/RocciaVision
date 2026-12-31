import assert from 'node:assert/strict'
import {pairTarget,targetBuffer} from '../../engine/core/spatial-pair.js'

// Independent bit interleaving and a stable comparison sort. Deliberately
// include tied keys, repeated rows, clipped endpoints and uneven counts.
function order(a){
  const code=[]
  for(let i=0;i<a.length;i+=12){
    let key=0
    for(let k=0;k<3;k++){
      const coord=Math.max(0,Math.min(1023,Math.floor(a[i+k]+512)))
      for(let j=0;j<10;j++)key|=((coord>>j)&1)<<(3*j+2-k)
    }
    code.push(key)
  }
  return Array.from(code.keys()).sort((i,j)=>code[i]-code[j]||i-j)
}
let seed=73
function cloud(n,flat){
  const a=new Float32Array(12*n)
  const next=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)%1801)-900
  for(let i=0;i<n;i++){
    const p=flat?[0,0,0]:i%3?[next(),next(),next()]:[-900,511.25,900]
    a.set([...p,1,0,0,1,.25,.5,-0,.75,i],12*i)
  }
  return a
}
for(const [n,m] of [[1,1],[101,73],[100,800],[307,307],[308,308],[4097,4096],[4096,4097]]){
  for(const flat of [false,true]){
    const a=cloud(n,flat),b=cloud(m,flat),A=a.slice(),B=b.slice()
    const src=order(A),dst=order(B)
    const guard=new Float32Array(n*12+16).fill(-7),out=guard.subarray(8,-8)
    pairTarget(out,a,b)
    const expected=new Float32Array(n*12)
    for(let i=0;i<n;i++){
      const j=12*dst[Math.floor((i+.5)*m/n)]
      expected.set(B.subarray(j,j+12),12*src[i])
    }
    assert(Buffer.from(out.buffer,out.byteOffset,out.byteLength).equals(Buffer.from(expected.buffer)))
    assert.deepEqual(a,A);assert.deepEqual(b,B)
    assert(guard.subarray(0,8).every(v=>v===-7)&&guard.subarray(-8).every(v=>v===-7))
  }
}
console.log('✓ Stable spatial pairing, clipped positions, ties, different sizes and buffer guards')

const slot=new Float32Array(4096*12)
assert.equal(targetBuffer(slot,4096).buffer,slot.buffer)
assert.notEqual(targetBuffer(slot,100).buffer,slot.buffer)
// No stage, graphics adapter or file access. Compare model preparation with
// a synthetic native reader and the generic cloud reader on the same poses.
const {default:model}=await import('../../engine/core/worlds/model.js')
for(const [n,m] of [[100,100],[103,100],[509,157],[509,481],[2051,100],[100,231],[211,211]]){
  const clouds={'a.rvp':cloud(n,false),'b.rvp':cloud(m,false)}
  const reads=[]
  const native={
    cloud:()=>assert.fail('unexpected second cloud'),
    countOf:file=>clouds[file].length/12,
    readPack(file,count,buffer){
      reads.push(file)
      assert.equal(buffer.length,count*12)
      buffer.set(clouds[file].subarray(0,count*12))
    }
  }
  const generic={cloud:({scene},count)=>clouds[scene].slice(0,12*count)}
  for(const target of ['a.rvp','b.rvp']){
    reads.length=0
    const set={scene:'a.rvp',target,count:n}
    const expected=await model.data({set,build:generic})
    const got=await model.data({set,build:native})
    assert(Buffer.from(got.buffer).equals(Buffer.from(expected.buffer)))
    assert.deepEqual(reads,target==='a.rvp'?['a.rvp']:['a.rvp','b.rvp'])
  }
}
console.log('✓ Native destinations use the final buffer and preserve short and repeated targets')
