import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import {plyCloud,writePointPly} from '../../engine/ply.js'

const base=fs.mkdtempSync(path.join(os.tmpdir(),'ply-block-'))
const file=path.join(base,'scan.ply')
const head=n=>'ply\nformat ascii 1.0\nelement vertex '+n+'\nproperty double x\nproperty double y\nproperty double z\nend_header\n'
function read(text,n){
 fs.writeFileSync(file,text)
 return plyCloud(file,n)
}
try{
 const count=973,header=head(count)
 const lines=Array.from({length:count},(_,i)=>[i*.25,i%11,i%7].join(' '))
 const plain=read(header+lines.join('\n'))
 const padded=lines.map(s=>s.padEnd(75)).join('\r\n')
 assert.deepEqual(read(header+padded),plain)
 for(const n of [1,100,255,256,512,973])assert.deepEqual(plyCloud(file,n),plain.subarray(0,n*12))
 // Split a line, then a CRLF, right at the end of the header buffer.
 for(const offset of [2,6]){
   const h=head(2)
   const gap=65536-h.length-offset
   const prefix=h.replace('end_header','comment '+' '.repeat(gap-9)+'\nend_header')
   assert.equal(prefix.length,65536-offset)
   assert.deepEqual(read(prefix+'1 2 3\r\n4 5 6'),read(h+'1 2 3\n4 5 6'))
 }
 const body=head(1)+'1 2 3\n'+' '.repeat(66000)
 assert.equal(read(body).length,12)
 assert.throws(()=>read(body+'x'),/extra data/)
 assert.throws(()=>read(header+padded+' 0',100),/property count/)
 assert.throws(()=>read(header+padded+' '.repeat(8192)),/oversized/)
 assert.throws(()=>read(head(count+1)+padded),/truncated/)
 // Native presence bits must reject duplicates beyond the retained prefix.
 fs.mkdirSync(path.join(base,'assets'))
 const packed=path.join(base,writePointPly(base,'native',plain))
 assert.deepEqual(plyCloud(packed),plain)
 const bytes=fs.readFileSync(packed)
 bytes.writeUInt32LE(7,bytes.length-55+31)
 fs.writeFileSync(packed,bytes)
 assert.throws(()=>plyCloud(packed,1),/duplicate rvp_index/)
 console.log('✓ PLY split lines, CRLF, trailing data, exact prefixes and duplicate indices')
}finally{fs.rmSync(base,{recursive:true,force:true})}
