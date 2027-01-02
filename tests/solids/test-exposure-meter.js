import assert from 'node:assert/strict'
import {exposureMeter} from '../../engine/solids/exposure-meter.js'
import {processPhoto} from '../../engine/solids/photo.js'

const fps=30000/1001
const meter=exposureMeter(4,1,fps)
const peak=(frame,count,total=4)=>({frame,seconds:frame/fps,count,fraction:count/total})
const buffer=Buffer.alloc(18,33)
const rgba=buffer.subarray(1,17)
const mid=[1,254,32,255], black=[0,0,0,255], white=[255,255,255,255]
function push(f,pixels) {
  rgba.set(pixels.flat())
  const before=Buffer.from(buffer)
  meter.add(f,rgba)
  assert.deepEqual(buffer,before)
}
push(0,[mid,mid,mid,mid])
push(1,[black,black,mid,mid])
push(2,[white,white,mid,mid])
push(3,Array(4).fill([0,255,33,255]))
push(4,Array(4).fill([255,0,255,255]))
push(5,Array(4).fill([255,0,255,255]))
rgba.fill(0)
const actual=meter.finish()
assert.deepEqual(actual,{
  frames:6,pixelsPerFrame:4,
  blackPixels:peak(1,2),whitePixels:peak(2,2),clippedPixels:peak(3,4),clippedChannels:peak(4,12,12),
  low:{r:peak(3,4),g:peak(4,4),b:peak(1,2)},
  high:{r:peak(4,4),g:peak(3,4),b:peak(4,4)}
})
assert.equal(meter.finish(),actual)
assert.throws(()=>meter.add(6,rgba),/sequential/)

// A single bright channel at the last pixel is observable even when sparse
// probes miss it. Means and maxima from a reduced grid cannot replace this.
const w=257,h=153
const sparse=exposureMeter(w,h,fps)
const data=new Uint8ClampedArray(w*h*4).fill(127)
for(let i=3;i<data.length;i+=4)data[i]=255
for(let f=0;f<18;f++) {
  data[data.length-2]=f===15?255:127
  sparse.add(f,data)
}
const dot=sparse.finish()
assert.equal(dot.blackPixels,null)
assert.equal(dot.whitePixels,null)
assert.equal(dot.high.r,null)
assert.deepEqual(dot.high.b,peak(15,1,w*h))
assert.deepEqual(dot.clippedChannels,peak(15,1,3*w*h))
assert.deepEqual(dot.clippedPixels,peak(15,1,w*h))

// Confirm full-frame endpoint counts independently against the still meter.
let seed=82
const image=new Uint8Array(31*17*4)
for(let j=0;j<20;j++){
  for(let i=0;i<image.length;i++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    image[i]=(i&3)===3?255:seed>>>24
  }
  const {data:graded,metrics}=processPhoto(image,31,17,{exposure:j/2-5,tint:.2})
  const check=exposureMeter(31,17,60)
  check.add(0,graded)
  const out=check.finish()
  for(const key of ['whitePixels','blackPixels','clippedPixels','clippedChannels'])
    assert.equal(out[key]?.count??0,metrics[key])
}
for(const args of [[0,2,24],[4097,1,1],[1,.5,30],[1,1,0],[1,1,61],[1,1,NaN]])
  assert.throws(()=>exposureMeter(...args),RangeError)
const check=exposureMeter(1,1,60)
assert.throws(()=>check.finish(),/no frames/)
assert.throws(()=>check.add(1,rgba),/sequential/)
for(const input of [null,mid,new Uint8Array(3),new Uint16Array(4)])
  assert.throws(()=>check.add(0,input),TypeError)
assert.throws(()=>check.add(0,Uint8Array.of(0,0,0,254)),/opaque/)
const sample=Uint8Array.from(mid)
for(let f=0;f<18000;f++){
  if(f===17999)sample[1]=0
  check.add(f,sample)
}
assert.throws(()=>check.add(18000,sample),RangeError)
assert.equal(check.finish().blackPixels,null)
assert.equal(check.finish().low.g.frame,17999)
assert.ok(Buffer.byteLength(JSON.stringify(check.finish()))<1024)
console.log('Exposure peaks · RGB8 endpoints, fractional timing, sparse pixel and 20 photo checks passed')
