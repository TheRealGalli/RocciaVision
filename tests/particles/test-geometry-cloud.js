import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createCanvas} from '@napi-rs/canvas'
import {buildGeometry} from '../../engine/geometry-kit.js'
import {bakeParticles,readParticles} from '../../engine/particle-pack.js'
import {geometryCloud} from '../../engine/geometry-cloud.js'

const base=fs.mkdtempSync(path.join(os.tmpdir(),'vision-geometry-cloud-'))
try{
 const assets=path.join(base,'assets')
 fs.mkdirSync(assets)
 const mask=createCanvas(100,100),g=mask.getContext('2d')
 g.fillRect(10,10,80,80);g.clearRect(34,34,32,32)
 fs.writeFileSync(path.join(assets,'square.png'),mask.toBuffer('image/png'))
 const items=[
  ['terrain_mesh',{name:'hillStudy',grid:33,seed:42}],
  ['trace_outline',{name:'ringStudy',file:'assets/square.png',channel:'alpha',tolerance:.1}],
  ['branch_growth',{name:'oak',rounds:3}],
  ['solve_chain',{name:'arm',targets:[[0,170,20],[1,120,-100]]}]
 ]
 for(const [kind,args] of items){
  const built=await buildGeometry(base,kind,args)
  const file=path.join(base,built.pictures[args.name].geometry)
  const n=6000,d=geometryCloud(file,n)
  assert(d instanceof Float32Array&&d.length===n*12&&d.every(Number.isFinite))
  assert.deepEqual(geometryCloud(file,n),d)
  const time=kind==='solve_chain'?.75:0
  const pack=await bakeParticles(built.pictures[args.name].geometry,{base,file:'assets/'+args.name+'.rvp',count:n,time})
  const restored=readParticles(path.join(base,pack.file))
  assert.deepEqual(restored,time?geometryCloud(file,n,time):d)
  const pieces=new Set(),a=[Infinity,Infinity,Infinity],b=[-Infinity,-Infinity,-Infinity]
  let front=0,back=0
  for(let i=0;i<d.length;i+=12){
   for(let j=0;j<3;j++){
    a[j]=Math.min(a[j],d[i+j]);b[j]=Math.max(b[j],d[i+j])
    assert(Math.abs(d[i+j])<=450.001)
   }
   for(const j of [3,7,8,9,10])assert(d[i+j]>=0&&d[i+j]<=1)
   const [x,y,z,,nx,ny,nz]=d.subarray(i,i+7)
   assert(Math.abs(Math.hypot(nx,ny,nz)-1)<1e-6)
   pieces.add(d[i+11])
   if(kind==='terrain_mesh')assert(ny>0)
   if(kind==='trace_outline'){
    assert(Math.max(Math.abs(x),Math.abs(y))>170,'hole is empty')
    if(nz>0){assert(z>0);front++}
    else if(nz<0){assert(z<0);back++}
    else assert((nx*x+ny*y)*(d[i+11]===1?-1:1)>0,'outward wall normals')
   }
  }
  assert(Math.max(...b.map((x,j)=>x-a[j]))>800)
  assert(b[2]-a[2]>1,'nonzero depth')
  if(kind==='trace_outline')assert(front>2000&&back>2000&&pieces.size===2)
  if(kind==='branch_growth')assert.equal(pieces.size,built.stats.segments)
  if(kind==='solve_chain'){
   assert.equal(pieces.size,2)
   assert.notDeepEqual(geometryCloud(file,n,.75),d)
  }
 }
 const bad=path.join(assets,'bad.geo.json')
 fs.writeFileSync(bad,JSON.stringify({format:'vision-geometry-1',kind:'terrain_mesh',data:{n:33,t:[0,0,0],v:[[1,1,1]]}}))
 assert.throws(()=>geometryCloud(bad,12),/degenerate/)
 assert.throws(()=>geometryCloud(bad,0),/samples/)
 assert.throws(()=>geometryCloud(bad,100,NaN),/time/)
 console.log('Geometry clouds OK · terrain, pierced extrusion, branches, sampled chain, stable IDs and normals')
}finally{fs.rmSync(base,{recursive:true,force:true})}
