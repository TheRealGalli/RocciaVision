import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import {writeStl} from '../../engine/glb.js'
import {readStl} from '../../engine/stl.js'
import {cloud} from '../../engine/cloud.js'
import {bakeParticles,readParticles} from '../../engine/particle-pack.js'

const base=fs.mkdtempSync(path.join(os.tmpdir(),'vision-stl-'))
function save(name,bytes){
 const file=path.join(base,name)
 fs.writeFileSync(file,bytes)
 return file
}
try{
 const solid=x=>`solid triangle ${x}
   facet normal 0 0 0
   outer loop
    vertex ${x} 0 0
    vertex ${x+1000} 0.0 0
    vertex ${x} 0 1.0E+03
   endloop
   endfacet
 endsolid triangle ${x}
`
 const source=save('parts.STL','\uFEFF'+(solid(0)+solid(2000)).replaceAll('\n','\r\n'))
 const a=readStl(source)
 assert.deepEqual(a.nodes.map(n=>n.name),['triangle 0','triangle 2000'])
 const p=a.meshes[0].prims[0]
 assert.equal(p.pos[3],1)
 assert.equal(p.pos[7],1)
 assert.equal(p.nor[2],1)
 assert.equal(p.col,null)
 const raw=writeStl(a)
 const b=readStl(save('plain.stl',raw))
 assert.equal(b.nodes.length,1)
 assert.equal(b.meshes[0].prims[0].tri.length,6)
 assert.deepEqual(b.meshes[0].prims[0].pos,Float32Array.from(a.meshes.flatMap(m=>[...m.prims[0].pos])))
 const vis=Buffer.from(raw)
 vis.write('solid binary',0)
 vis.writeUInt16LE(0x8000|(31<<10),84+48)
 vis.writeUInt16LE(0x8000|31,84+98)
 const paint=readStl(save('viscam.stl',vis)).meshes[0].prims[0].col
 assert.deepEqual([...paint.slice(0,3)],[1,0,0])
 assert.deepEqual([...paint.slice(9,12)],[0,0,1])
 const magics=Buffer.from(raw)
 magics.write('COLOR=',0)
 magics.set([0,255,0,255],6)
 magics.writeUInt16LE(0x8000,84+48)
 magics.writeUInt16LE(31,84+98)
 const colors=readStl(save('magics.stl',magics)).meshes[0].prims[0].col
 assert.deepEqual([...colors.slice(0,3)],[0,1,0])
 assert.deepEqual([...colors.slice(9,12)],[1,0,0])
 const bad=Buffer.from(raw)
 bad.writeFloatLE(NaN,96)
 for(const [bytes,pattern] of [[bad,/invalid normal or vertex/],[vis.subarray(0,-1),/length/],
  [solid(0).replace('endfacet',''),/endfacet/],[solid(0).replace('1.0E+03','0'),/no surface/],
  ['solid x\nendsolid x\n',/no surface/],[solid(0).replace('1.0E+03','NaN'),/invalid normal or vertex/]]){
  assert.throws(()=>readStl(save('bad.stl',bytes)),pattern)
 }
 assert.throws(()=>readStl('../outside.stl',base),/outside/)
 console.log('✓ STL ASCII solids, Z-up round trip, VisCAM and Magics colours, malformed input')
 const options={base,cache:false}
 const points=await cloud('parts.STL',256,options)
 const packed=await bakeParticles('parts.STL',{base,file:'out.rvp',count:256})
 assert.equal(packed.parts,2)
 assert.deepEqual(points,readParticles(path.join(base,'out.rvp')))
 const rgb=await cloud('viscam.stl',256,options)
 for(let i=0;i<points.length;i+=12){
  assert.equal(points[i+11],points[i]<0?0:1)
  assert.equal(rgb[i+11],0)
  assert.equal(rgb[i+8],rgb[i]<0?1:0)
  assert.equal(rgb[i+10],rgb[i]<0?0:1)
  assert.equal(rgb[i+6],1)
  assert.ok(rgb[i+3]>0&&rgb[i+3]<=1)
 }
 console.log('✓ STL → cloud → RVP, stable part IDs, colour, light and normals')
}finally{fs.rmSync(base,{recursive:true,force:true})}
