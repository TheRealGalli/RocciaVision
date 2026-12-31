import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {strokeCloud} from '../../engine/stroke-cloud.js'
import {geometryCloud} from '../../engine/geometry-cloud.js'

// Little-endian reference rows from 0a55af6. Include a point after a
// power-of-two boundary and repeated lines with different sampling weights.
function verify(rows,reference){
 const bytes=Buffer.from(rows.buffer,rows.byteOffset,rows.byteLength)
 if(os.endianness()==='BE')bytes.swap32()
 assert.equal(createHash('sha256').update(bytes).digest('hex'),reference)
}
const line={points:[[-450,-40,-12],[450,100,35]],width:3}
const copies=[{points:[[-10,0],[10,0],[10,10]],repeat:{count:80,step:[0,0,10]},width:3},{points:[[0,0],[0,20]],part:8}]
verify(strokeCloud({strokes:[line],coverParts:true},4097),'05a8eb35c2c4ed6ddb798a3aa515642da93f1a04aff6da12f82aaed542034b15')
verify(strokeCloud({strokes:copies,coverParts:true},4097),'52dec2f695eb7d4eb9edf691983aa1146efaa353c63a40c5b9979e6b526b9e71')
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sample-order-'))
try{
 const file=path.join(dir,'sample.geo.json')
 function sample(kind,data){
   fs.writeFileSync(file,JSON.stringify({format:'vision-geometry-1',kind,data}))
   return geometryCloud(file,4097,.75)
 }
 verify(sample('terrain_mesh',{n:33,v:[[0,0,0],[0,32,.5],[32,0,.25]],t:[0,1,2]}),
   'e674bc51a24a6e806411b73e10a50fee9f7949ac6c35b9cec5b922084762f045')
 // Avoid relying on identical trigonometric rounding across platforms.
 const chain=sample('solve_chain',{root:[0,0],lengths:[10,5],frames:[[0,0,.5],[1,1,-1]]})
 const parts=[0,0]
 for(let i=0;i<chain.length;i+=12){
   const part=chain[i+11],angle=part?.125:.75
   parts[part]++
   assert(Math.abs(Math.hypot(chain[i+4],chain[i+5],chain[i+6])-1)<1e-6)
   assert(Math.abs(chain[i+4]*Math.cos(angle)-chain[i+5]*Math.sin(angle))<1e-6)
 }
 assert.deepEqual(parts,[2731,1366])
}finally{fs.rmSync(dir,{recursive:true,force:true})}
console.log('✓ Stroke sequence, repeated copies, shuffled terrain and chain normals')
