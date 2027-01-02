import assert from 'node:assert/strict'
import {downsample,accumulate,example,run} from '../../engine/studio11/finish.js'

const white=[255,255,255,255],black=[0,0,0,255],red=[255,0,0,255],clear=[0,255,0,0]
const expected={width:1,height:1,spatialSamples:4,temporalSamples:2,rgba:[188,188,188,255]}
const before=structuredClone(example)
assert.deepEqual(run(example),expected)
assert.deepEqual(run(JSON.parse(JSON.stringify(example))),expected)
assert.deepEqual(example,before)
const alpha=downsample(Uint8Array.from([...red,...clear,...clear,...clear]),1,1,2)
assert.deepEqual([...alpha],[255,0,0,64])
assert.deepEqual([...downsample(new Uint8ClampedArray(36),1,1,3)],[0,0,0,0])
const copy=new Uint8ClampedArray([1,2,3,4,5,6,7,8])
const once=downsample(copy,1,2,1)
assert.ok(once instanceof Uint8Array)
copy.fill(0)
assert.deepEqual([...once],[1,2,3,4,5,6,7,8])

// Independent analytic round trip, arbitrary coverage, offset byte views,
// non-square targets and both spatial factors.
const decode=x=>x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4)
const sRGB=x=>Math.round(255*(x<=.0031308?12.92*x:1.055*Math.pow(x,1/2.4)-.055))
function reference(views) {
  const a=views.reduce((s,v)=>s+v[3],0)
  const coverage=Math.round(a/views.length)
  if(!coverage)return [0,0,0,0]
  return [...[0,1,2].map(c=>sRGB(views.reduce((s,v)=>s+decode(v[c]/255)*v[3],0)/a)),coverage]
}
let state=76851
const next=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)>>>24)
const w=13,h=7
for(const factor of [2,3]) {
  const src=Buffer.from(Uint8Array.from({length:4*w*h*factor**2+19},next)).subarray(11,-8)
  const keep=Buffer.from(src)
  const out=downsample(src,w,h,factor)
  assert.equal(out.length,4*w*h)
  assert.deepEqual(src,keep)
  for(let i=0;i<w*h;i++){
    const block=[]
    for(let j=0;j<factor**2;j++){
      const x=(i%w)*factor+j%factor,y=Math.floor(i/w)*factor+Math.floor(j/factor)
      const k=4*(y*w*factor+x)
      block.push(src.subarray(k,k+4))
    }
    assert.deepEqual([...out.subarray(i*4,i*4+4)],reference(block))
  }
}

const one=accumulate(2,1)
assert.throws(()=>one.finish(),/empty/)
const first=Uint8Array.from([...black,...red])
one.add(first)
first.fill(255)
one.add(Uint8ClampedArray.from([...white,...clear]))
assert.deepEqual([...one.finish()],[188,188,188,255,255,0,0,128])
assert.equal(one.finish(),one.finish())
assert.throws(()=>one.add(first),/finished/)

const frames=Array.from({length:8},()=>Uint8Array.from({length:4*w*h},next))
for(let n=1;n<=frames.length;n++) {
  const part=frames.slice(0,n)
  const sum=accumulate(w,h)
  for(const f of part)sum.add(f)
  if(n===8)assert.throws(()=>sum.add(frames[0]),/8/)
  const mixed=sum.finish()
  for(let i=0;i<mixed.length;i+=4)
    assert.deepEqual([...mixed.subarray(i,i+4)],reference(part.map(f=>f.subarray(i,i+4))))
}
const steps=Uint8Array.from({length:256*4},(_,k)=>k%4===3?255:Math.floor(k/4))
const still=accumulate(16,16)
for(let k=0;k<8;k++)still.add(steps)
assert.deepEqual(still.finish(),steps)

for(const dims of [[0,16],[1.5,4],[Infinity,2],[4097,1],[4096,2198],[4000,4000],[1,'2']]){
  assert.throws(()=>accumulate(...dims),/finish/)
  assert.throws(()=>downsample(null,...dims,1),/finish/)
}
assert.throws(()=>downsample(null,4096,2160,2),/input exceeds/)
for(const factor of [0,null,'1',1.25,4,NaN,undefined])
  assert.throws(()=>downsample(null,1,1,factor),/factor/)
for(const bad of [null,white,new Uint8Array(8),new Int8Array(4),new Float32Array(4),new Uint8Array(3)]){
  assert.throws(()=>downsample(bad,1,1,1),/RGBA8/)
  assert.throws(()=>accumulate(1,1).add(bad),/RGBA8/)
}
for(const bad of [null,{},[],{...example,extra:1},{...example,width:17},{...example,frames:[]},
    {...example,frames:Array(9).fill(example.frames[0])},{...example,frames:[[1,2,3]]},
    {...example,frames:[new Array(16)]},{...example,frames:[Array(16).fill(256)]},
    {...example,get frames(){throw Error('getter called')}}])
  assert.throws(()=>run(bad),/finish/)
console.log('finish OK · linear RGBA, spatial 1/2/3, temporal 1..8, limits, diagnostic')
