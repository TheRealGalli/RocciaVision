import assert from 'node:assert/strict'
import {reduceDepth} from '../../engine/depth-points.js'
import {stereoDepthMm,unpackPoints} from '../../engine/point-pack.js'
import {assembleVolume} from '../../engine/volume.js'
const w=63,h=67,d=Float32Array.from({length:w*h},(_,i)=>i%w>24?1:.1+(i%w)/w/3)
const inside=Uint8Array.from(d,(_,i)=>i%w!==20&&i%7!==4)
const p=reduceDepth({w,h,d},inside,inside)
p.aspect=w/h
assert.equal(p.stats.source,inside.reduce((x,y)=>x+y))
assert.ok(p.stats.maxError<.04+.5/255)
assert.equal(unpackPoints(p).length,p.stats.points*9)
const packed=Buffer.from(p.points,'base64'),mask=new Uint8Array(d.length)
for(let i=0;i<packed.length;i+=7){
 const x=packed.readUInt16LE(i),y=packed.readUInt16LE(i+2),r=packed[i+4]
 for(let j=0;j<r;j++)for(let k=0;k<r;k++)mask[(y+j)*w+x+k]++
}
assert.deepEqual(mask,inside)
assert.equal(assembleVolume({parts:[p]}).format,'roccia-points-2')
assert.throws(()=>reduceDepth({w,h,d},inside,inside,NaN))
assert.throws(()=>unpackPoints({...p,points:'AQ=='}))
assert.throws(()=>stereoDepthMm({units:'relative-near'},5))
assert.equal(stereoDepthMm({units:'disparity-px',calibration:{baselineMm:10,focalPx:800},parts:[{stats:{low:20,high:40}}]},255),200)
console.log('depth_points OK')
