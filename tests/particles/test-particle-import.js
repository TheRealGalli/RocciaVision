import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import {createCanvas} from '@napi-rs/canvas'
import {writeGlb} from '../../engine/glb.js'
import {buildGeometry} from '../../engine/geometry-kit.js'
import {importParticles} from '../../engine/particle-import.js'
import {readParticles} from '../../engine/particle-pack.js'

const root=fs.mkdtempSync(path.join(os.tmpdir(),'rvp-import-')),base=path.join(root,'project')
const src=path.join(root,'src'),asset=name=>path.join(base,name)
const write=(name,body)=>{
 const file=path.join(src,name)
 fs.mkdirSync(path.dirname(file),{recursive:true})
 fs.writeFileSync(file,body)
 return file
}
try{
 fs.mkdirSync(base)
 const opts={count:160,as:'named.obj'}
 const obj=write('Mesh file.obj','mtllib local/a.mtl\nv 0 0 0\nv 1 0 0\nv 0 1 0\nusemtl p\nf 1 2 3\n')
 write('local/a.mtl','newmtl p\nmap_Kd ../tex/a.png\n')
 const pixel=color=>{
   const c=createCanvas(1,1),g=c.getContext('2d')
   g.fillStyle=color;g.fillRect(0,0,1,1)
   return c.toBuffer('image/png')
 }
 const tex=write('tex/a.png',pixel('red'))
 const a=await importParticles(base,obj,opts)
 assert.equal(a.type,'model')
 assert.equal(a.file,'assets/named.rvp')
 assert.equal(a.count,160)
 assert.equal(a.act.world,'model')
 assert.equal(a.act.set.scene,a.file)
 assert.equal(a.reused,false)
 assert.equal(a.parts,1)
 assert.equal(readParticles(asset(a.file))[8],1)
 assert.deepEqual(fs.readFileSync(asset(a.source)),fs.readFileSync(obj))
 assert.deepEqual(fs.readFileSync(asset('assets/named.source/tex/a.png')),fs.readFileSync(tex))
 assert.deepEqual(await importParticles(base,obj,opts),{...a,reused:true})
 assert.deepEqual(await importParticles(base,asset(a.source),opts),{...a,reused:true})
 const b=await importParticles(base,obj,{...opts,count:200})
 assert.notEqual(b.file,a.file)
 assert.equal(b.source,a.source)
 assert.equal(b.count,200)
 const c=await importParticles(base,obj,{...opts,time:1})
 assert.notEqual(c.file,a.file)
 assert.deepEqual(await importParticles(base,obj,{...opts,time:1}),{...c,reused:true})
 write('tex/a.png',pixel('blue'))
 const d=await importParticles(base,obj,opts)
 assert.notEqual(d.file,a.file)
 assert.equal(readParticles(asset(d.file))[10],1)
 assert.equal(readParticles(asset(a.file))[8],1)
 fs.writeFileSync(asset(d.file),'do not replace')
 const e=await importParticles(base,obj,opts)
 assert.notEqual(e.file,d.file)
 assert.equal(fs.readFileSync(asset(d.file),'utf8'),'do not replace')

 const same=await importParticles(base,asset(e.file))
 assert.equal(same.file,e.file)
 const external=write('cloud.rvp',fs.readFileSync(asset(e.file)))
 const copied=await importParticles(base,external)
 assert.equal(copied.source,copied.file)
 assert.deepEqual(fs.readFileSync(asset(copied.file)),fs.readFileSync(external))
 assert.deepEqual(await importParticles(base,external),{...copied,reused:true})
 const smaller=await importParticles(base,asset(e.file),{count:100})
 assert.equal(smaller.count,100)
 assert.deepEqual(readParticles(asset(smaller.file)),readParticles(asset(e.file),100))

 const glb=asset('assets/inside.glb')
 fs.writeFileSync(glb,writeGlb({
   nodes:[{mesh:0,parent:-1}],materials:[{name:'m'}],
   meshes:[{name:'tri',prims:[{pos:new Float32Array([0,0,0,1,0,0,0,1,0]),
     nor:new Float32Array([0,0,1,0,0,1,0,0,1]),tri:[0,1,2],material:0}]}]
 }))
 const g=await importParticles(base,glb,{count:100})
 assert.equal(g.source,'assets/inside.glb')
 assert.equal(g.file,'assets/inside.rvp')
 assert.equal((await importParticles(base,write('renamed.glb',fs.readFileSync(glb)),{count:100})).file,g.file)
 const geo=await buildGeometry(base,'terrain_mesh',{name:'hill',grid:33,seed:4})
 const terrain=await importParticles(base,asset(geo.pictures.hill.geometry),{count:256})
 assert.equal(terrain.file,'assets/hill.rvp')
 assert.equal(terrain.count,256)
 const stl=write('sample.stl','solid a\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid a\n')
 assert.equal((await importParticles(base,stl,{count:128})).count,128)
 const ply=write('sample.ply',['ply','format ascii 1.0','element vertex 120','property float x','property float y',
   'property float z','end_header',...Array.from({length:120},(_,i)=>i+' 0 0')].join('\n'))
 const scanned=await importParticles(base,ply,{count:256})
 assert.equal(scanned.count,120)
 assert.equal(scanned.act.set.count,120)
 assert.deepEqual(await importParticles(base,ply,{count:256}),{...scanned,reused:true})
 console.log('✓ Import GLB, STL, PLY, OBJ with nested MTL and textures, geometry and RVP. Content reuse, changed dependencies and collisions')

 const list=()=>fs.readdirSync(base,{recursive:true}).sort(),before=list()
 await assert.rejects(importParticles(base,'relative.glb'),/absolute/)
 await assert.rejects(importParticles(base,obj,{as:'../taken'}),/without a path/)
 await assert.rejects(importParticles(base,write('missing.obj','mtllib missing.mtl')),/dependency/)
 await assert.rejects(importParticles(base,write('outside.obj','mtllib ../outside.mtl')),/outside/)
 await assert.rejects(importParticles(base,write('broken.glb','not glb')),/glb/)
 await assert.rejects(importParticles(base,write('broken.rvp','not rvp')),/RVP/)
 write('tex/a.png','wrong bytes')
 await assert.rejects(importParticles(base,obj),/PNG/)
 assert.deepEqual(list(),before)
 console.log('✓ Import failures leave no new files or directories')
}finally{fs.rmSync(root,{recursive:true,force:true})}
