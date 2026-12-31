import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import {createCanvas} from '@napi-rs/canvas'
import {readObj,objDependencies} from '../../engine/obj.js'
import {pose} from '../../engine/glb.js'
import {cloud} from '../../engine/cloud.js'
import {bakeParticles} from '../../engine/particle-pack.js'

const base=fs.mkdtempSync(path.join(os.tmpdir(),'vision-obj-'))
const write=(name,body)=>{const file=path.join(base,name);fs.writeFileSync(file,body);return file}
try{
 const file=write('stair.obj',`# Concave stair with an inner corner and a detached side
mtllib two materials.mtl
o step
v 0 0 0
v 2 0 0
v 2 1 0
v 1 1 0
v 1 2 0
v 0 2 0
vt .25 .75
vn 0 0 4
usemtl silver
f 1/1/1 2/1/1 3/1/1 4/1/1 5/1/1 6/1/1
o side
v 3 0 0 1 0 0
v 4 0 0 1 0 0
v 4 1 0 1 0 0
usemtl red
f -3 -2 -1
`)
 const mtl=write('two materials.mtl','newmtl silver\nKd 1 1 1\nPm .8\nmap_Kd ink.png\nnewmtl red\nKe .1 0 0\n')
 const ink=path.join(base,'ink.png')
 assert.deepEqual(objDependencies(file,base),[mtl,ink])
 assert.equal((await readObj(file)).materials[0].map,undefined)
 const c=createCanvas(2,2),ctx=c.getContext('2d')
 ctx.fillStyle='#ff0000';ctx.fillRect(0,0,2,2);ctx.fillStyle='#00ff00';ctx.fillRect(0,0,1,1)
 write('ink.png',c.toBuffer('image/png'))
 const model=await readObj('stair.obj',base)
 assert.deepEqual(model.nodes.map(v=>v.name),['step','side'])
 assert.equal(pose(model).length,2)
 const p=model.meshes[0].prims[0],q=model.meshes[1].prims[0]
 assert.deepEqual([...q.col.slice(0,3)],[1,0,0])
 assert.deepEqual([...q.nor.slice(0,3)],[0,0,1])
 assert.deepEqual([...p.nor.slice(0,3)],[0,0,1])
 assert.deepEqual([...p.uv.slice(0,2)],[.25,.25])
 assert.equal(p.tri.length,12)
 assert.equal(model.materials[0].metal,.8)
 assert.equal(model.materials[0].map.data[1],255)
 let area=0
 for(let i=0;i<p.pos.length;i+=9){
  const [x,y,,u,v,,a,b]=p.pos.subarray(i,i+9)
  area+=((u-x)*(b-y)-(a-x)*(v-y))/2
 }
 assert.equal(area,3)
 const tri='v 0 0 0\nv 1 0 0\nv 0 1 0\n'
 for(const [f,re] of [['f 0 2 3',/index/],['f 1 2 4',/index/],['f 1 2',/corners/],['f 1 1 1',/no surface/],['v 1 nan 0',/number/],['mtllib ../out.mtl',/outside/],['mtllib https://example.org/a.mtl',/external/]])
  await assert.rejects(readObj(write('bad.obj',tri+f)),re)
 const groups=await readObj(write('groups.obj',tri+'vn 0 0 2\ng a\nf 1//1 2//1 3//1\ng b\nf 3 2 1\ng a\nf 3 2 1'))
 assert.deepEqual(groups.nodes.map(v=>v.name),['a','b'])
 assert.equal(groups.meshes[0].prims[0].tri.length,6)
 assert.equal(groups.meshes[1].prims[0].nor[2],-1)
 const smooth=await readObj(write('smooth.obj',tri+'v 0 0 1\ns 1\nf 1 2 3\nusemtl fold\nf 1 4 2\ns off\nf 1 3 4'))
 const [left,right]=smooth.meshes[0].prims
 assert.deepEqual([...left.nor.slice(0,3)],[...right.nor.slice(0,3)])
 assert.ok(Math.abs(left.nor[1]-Math.SQRT1_2)<1e-6&&Math.abs(left.nor[2]-Math.SQRT1_2)<1e-6)
 assert.equal(right.nor[9],1)
 console.log('✓ OBJ geometry, normals, groups, MTL, UVs and invalid input')
 const a=await cloud('stair.obj',1024,{base})
 assert.equal(a.length,12*1024)
 assert.ok(a.every(Number.isFinite))
 assert.deepEqual(a,await cloud('stair.obj',1024,{base}))
 const parts=new Set()
 for(let i=0;i<a.length;i+=12){
  parts.add(a[i+11])
  if(a[i+7]>.7)assert.ok(a[i+9]>.99&&a[i+8]<.01,'texture green at lower-left UV origin')
  else assert.ok(a[i+8]>.99&&a[i+9]<.01,'red vertex color')
 }
 assert.equal(parts.size,2)
 const packed=await bakeParticles('stair.obj',{base,file:'assets/stair.rvp',count:1024})
 assert.equal(packed.parts,2)
 assert.deepEqual(await cloud(packed.file,1024,{base}),a)
 fs.appendFileSync(mtl,'newmtl silver\nKd 0 0 1\n')
 assert.notDeepEqual(await cloud('stair.obj',1024,{base}),a)
 assert.deepEqual(await cloud(packed.file,1024,{base}),a,'packed model independent of source MTL')
 console.log('✓ OBJ → particle cloud → RVP, texture color, part IDs, cache invalidation')
}finally{fs.rmSync(base,{recursive:true,force:true})}
