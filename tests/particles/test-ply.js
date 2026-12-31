import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {plyCloud} from '../../engine/ply.js'
import {cloud} from '../../engine/cloud.js'
import {importParticles} from '../../engine/particle-import.js'
import {bakeParticles,readParticles,writeParticleRows} from '../../engine/particle-pack.js'
import {reduceCloud} from '../../engine/bozza.js'

const base=fs.mkdtempSync(path.join(os.tmpdir(),'vision-test-ply-')),file=path.join(base,'points.ply')
const write=(head,data='')=>{
  fs.writeFileSync(file,head)
  fs.appendFileSync(file,data)
  return file
}
function header(count,props=['float x','float y','float z'],format='ascii',extra=''){
  return ['ply','format '+format+' 1.0','comment test','element vertex '+count,
    ...props.map(p=>'property '+p),extra,'end_header',''].join('\n')
}
try{
  const columns=['double x','float32 z','uint8 blue','double y','uchar red','uchar green','float nx','float ny','float nz','uint part_id']
  const rows=['1000000000.25 0 128 2 0 255 3 4 0 7','1000000001.25 0 255 1 255 0 0 0 0 2']
  const h=header(2,columns,'ascii','element face 0\nproperty list uchar int vertex_indices')
  const a=plyCloud(write(h.replaceAll('\n','\r\n'),rows.join('\r\n')),500)
  assert.deepEqual(a,Float32Array.from([
    -450,450,0,1,.6,.8,0,0,0,1,128/255,7,
    450,-450,0,1,0,0,1,0,1,0,1,2
  ]))
  const raw=Buffer.alloc(39*2)
  for(const [i,row] of rows.entries()){
    const data=row.split(' ').map(Number)
    let offset=i*39
    for(const [j,method] of ['writeDoubleLE','writeFloatLE','writeUInt8','writeDoubleLE','writeUInt8','writeUInt8',
                             'writeFloatLE','writeFloatLE','writeFloatLE','writeUInt32LE'].entries()){
      offset=raw[method](data[j],offset)
    }
  }
  const b=h.replace('ascii','binary_little_endian')
  assert.deepEqual(plyCloud(write(b,raw),10),a)
  assert.deepEqual(await cloud('points.ply',100,{base}),a)
  assert.throws(()=>plyCloud(write(b,raw.subarray(1))),/size/)
  raw.writeFloatLE(NaN,8)
  assert.throws(()=>plyCloud(write(b,raw)),/invalid z/)

  // Unknown scalar attributes may be present. Thin scans face +Z, volumetric
  // ones get radial normals. The origin has a finite fallback in both cases.
  const rgb=header(3,['float x','float y','float z','float r','float g','float b','short confidence'])
  const q=plyCloud(write(rgb,'0 0 -3 1 0 .25 10\n0 0 0 1 0 .5 11\n0 0 3 0 1 1 12\n'))
  assert.deepEqual([...q.subarray(0,12)],[0,0,-450,1,0,0,-1,0,1,0,.25,0])
  assert.equal(q[18],1);assert.equal(q[30],1)
  assert.deepEqual([...plyCloud(write(header(1),'2 2 2'))],[0,0,0,1,0,0,1,0,1,1,1,0])
  const h16=header(1,['double z','float x','float y','ushort diffuse_red','ushort diffuse_green','ushort diffuse_blue'])
  assert.deepEqual([...plyCloud(write(h16,'1e-3 +2.5 5 0 32768 65535')).slice(8,11)],[0,Math.fround(32768/65535),1])

  const scan=header(500)+Array.from({length:500},(_,i)=>i+' 0 0').join('\n')
  const reduced=plyCloud(write(scan),100)
  assert.equal(reduced.length,1200)
  assert.deepEqual(plyCloud(file,100),reduced)
  const x=reduced.filter((_,k)=>k%12===0)
  assert.equal(new Set(x).size,100)
  assert(Math.min(...x)<-400&&Math.max(...x)>400)
  const full=plyCloud(file)
  assert.deepEqual(reduced,full.subarray(0,1200))
  const meta=await bakeParticles('points.ply',{base,file:'assets/scan.rvp',count:100})
  assert.equal(meta.count,100)
  assert.deepEqual(readParticles(path.join(base,meta.file)),reduced)

  const asset=await importParticles(base,file)
  assert.equal(asset.count,500)
  assert.equal(asset.act.world,'model')
  assert.deepEqual(await cloud(asset.file,100,{base}),reduced)
  assert.equal((await importParticles(base,file)).reused,true)
  assert.equal(fs.readFileSync(file,'utf8'),scan)

  for(const [data,re] of [
    ['ply\nformat ascii 1.0',/end_header/],
    [header(1,undefined,'binary_big_endian'),/format/],
    [header(0),/vertex element/],
    [header(10000001),/vertex element/],
    [header(1,['float x','float y']),/x, y, z/],
    [header(1,['float x','float x','float z']),/distinct/],
    [header(1,['list uchar float coords']),/lists/],
    [header(1,undefined,'ascii','element face 2'),/point clouds/],
    [header(1,['float x','float y','float z','float f_dc_0']),/splats/],
    [header(1,['float x','float y','float z','uchar red']),/incomplete/],
    [header(1,['float x','float y','float z','double nx']),/incomplete/],
    [header(1,['float x','float y','float z','uint part_id'])+'0 0 0 16777216',/part_id/],
    [header(1,['float x','float y','float z','float r','float g','float b'])+'0 0 0 1.2 0 1',/RGB/],
    [header(2)+'0 0 0',/truncated/],
    [header(1)+'0 0 0\n1 1 1',/extra data/],
    [header(2)+'NaN 2 3\n1 1 1',/invalid x/],
    [header(1)+'1E99 1 1',/invalid x/]
  ])assert.throws(()=>plyCloud(write(data),1),re)
  for(const n of [0,1.5,NaN,2000001])assert.throws(()=>plyCloud(file,n),/budget/)
  await assert.rejects(cloud('../bad.ply',100,{base}),/outside/)
  // Two poses with a translation, a tiny part, nonbyte colours and nonzero
  // metal. Reordering the external records must not alter any source index.
  const N=8307,points=new Float32Array(N*12)
  for(let i=0;i<N;i++)points.set([101+i/100,i%9,-16,.627,.6,.8,0,.13,.117,.459,.883,i===13?0xffffff:1],i*12)
  const opts={file:'assets/first.rvp',format:'ply'}
  writeParticleRows(base,opts.file,points)
  const plan=reduceCloud(base,opts)
  assert.equal(plan.indices,'preserved')
  assert.equal(plan.saved,undefined)
  const request={...opts,saveAs:'exchange'}
  const output=reduceCloud(base,request),ply=path.join(base,output.saved)
  const bytes=fs.readFileSync(ply)
  assert.equal(plan.bytes,bytes.length)
  assert.throws(()=>reduceCloud(base,request),/already exists/)
  assert.throws(()=>reduceCloud(base,{...opts,saveAs:'../elsewhere'}),/name/)
  assert.throws(()=>reduceCloud(base,{...opts,format:'mesh'}),/format/)
  assert.deepEqual(plyCloud(ply),points)
  const native=await importParticles(base,ply)
  assert.deepEqual(fs.readFileSync(path.join(base,native.file)),fs.readFileSync(path.join(base,opts.file)))
  assert.equal((await importParticles(base,ply)).reused,true)
  const first=bytes.indexOf('end_header\n')+11,last=bytes.length-55
  const reordered=Buffer.from(bytes)
  bytes.copy(reordered,first,last,last+55)
  bytes.copy(reordered,last,first,first+55)
  fs.writeFileSync(file,reordered)
  assert.deepEqual(plyCloud(file,100),points.subarray(0,1200))
  assert.deepEqual(plyCloud(file),points)
  reordered[last+24]=51
  fs.writeFileSync(file,reordered)
  const edited=plyCloud(file)
  assert.equal(edited[8],Math.fround(.2))
  assert.equal(edited[9],points[9])
  // Duplicate indices outside the requested prefix still invalidate a pose.
  const duplicate=Buffer.from(bytes)
  duplicate.writeUInt32LE(N-2,last+31)
  fs.writeFileSync(file,duplicate)
  assert.throws(()=>plyCloud(file,100),/rvp_index/)
  const missing=Buffer.from(bytes)
  missing.write('something',missing.indexOf('rvp_metal'))
  fs.writeFileSync(file,missing)
  assert.throws(()=>plyCloud(file),/incomplete Roccia/)
  const shifted=points.slice()
  for(let k=0;k<shifted.length;k+=12)shifted[k]+=70
  writeParticleRows(base,'assets/second.rvp',shifted)
  const second=reduceCloud(base,{...opts,file:'assets/second.rvp',saveAs:'pose'})
  assert.deepEqual(plyCloud(path.join(base,second.saved)),shifted)
  const small=reduceCloud(base,{...opts,count:100,saveAs:'small'})
  assert.equal(small.indices,'reassigned')
  const lod=reduceCloud(base,{file:opts.file,count:100,saveAs:'small-rvp'})
  const subset=plyCloud(path.join(base,small.saved))
  assert.deepEqual(subset,readParticles(path.join(base,lod.saved)))
  assert(subset.includes(0xffffff))
  assert.deepEqual(bytes,fs.readFileSync(ply))
  // The reduction table has a part limit. A full export never builds it.
  const many=new Float32Array(65537*12)
  for(let i=0;i<many.length;i+=12){many[i+6]=1;many[i+11]=i/12}
  const multi=writeParticleRows(base,'assets/many.rvp',many)
  assert.equal(reduceCloud(base,{file:multi.file,format:'ply'}).parts,65537)
  assert.throws(()=>reduceCloud(base,{file:multi.file,count:100}),/too many parts/)
  console.log('✓ PLY: ASCII, binary chunks, scans, anchored poses, ID recovery, RGB edits, part-aware LOD and invalid inputs')
}finally{fs.rmSync(base,{recursive:true,force:true})}
