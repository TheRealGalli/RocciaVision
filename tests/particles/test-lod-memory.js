import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {reduceCloud} from '../../engine/bozza.js'
import {readParticles,writeParticleRows} from '../../engine/particle-pack.js'
import {focusRows} from '../../engine/view-lod.js'
import {plyCloud,writePointPly,writePackPly} from '../../engine/ply.js'
import {importParticles} from '../../engine/particle-import.js'

const base=fs.mkdtempSync(path.join(os.tmpdir(),'rvp-lod-'))
const abs=file=>path.join(base,file)
try{
 const file='assets/input.rvp',n=487,count=133,rows=new Float32Array(12*n)
 for(let i=0;i<n;i++)rows.set([(i*53)%401-200,i%73-36,-i,1,1,0,0,.7,i/n,.25,1,i===n-1?0xffffff:i%7],i*12)
 const meta=writeParticleRows(base,file,rows,{storage:'exact'})
 const original=fs.readFileSync(abs(file))
 const dry=reduceCloud(base,{file,count})
 assert.equal(dry.bytes,48+count*48)
 assert.equal(dry.parts,8)
 assert.equal(reduceCloud(base,{file,format:'ply'}).count,n)
 const many=new Float32Array(4097*12)
 for(let i=0;i<many.length;i++)many[i]=rows[i%rows.length]
 const large=writeParticleRows(base,'assets/multi.rvp',many,{storage:'exact'})
 const exchange=reduceCloud(base,{file:large.file,format:'ply',saveAs:'exported'})
 const reference=writePointPly(base,'reference',many)
 assert(fs.readFileSync(abs(exchange.saved)).equals(fs.readFileSync(abs(reference))))
 assert.deepEqual(plyCloud(abs(exchange.saved)),many)
 assert.throws(()=>writePackPly(base,'bad',abs(large.file),4096),/count changed/)
 assert(!fs.existsSync(abs('assets/bad.ply')))
 const byPart=reduceCloud(base,{file,count,saveAs:'parts',storage:'exact'})
 assert.equal(byPart.bytes,reduceCloud(base,{file,count,storage:'exact'}).bytes)
 const selected=readParticles(abs(byPart.saved))
 // Independent cumulative allocation using lists of original row indices.
 const groups=new Map(),keep=[]
 for(let i=0;i<n;i++){
   const id=rows[i*12+11]
   if(!groups.has(id))groups.set(id,[])
   groups.get(id).push(i)
 }
 const quota=k=>Math.round(k*(count-groups.size)/(n-groups.size))
 let start=0
 for(const indices of groups.values()){
   const len=indices.length,end=start+len-1,target=1+quota(end)-quota(start)
   for(let j=0;j<len;j++)if(Math.round(j*target/len)!==Math.round((j+1)*target/len))keep.push(indices[j])
   start=end
 }
 keep.sort((a,b)=>a-b)
 const expected=new Float32Array(count*12)
 keep.forEach((i,j)=>expected.set(rows.subarray(i*12,i*12+12),j*12))
 assert.deepEqual(selected,expected)
 const subsetPly=reduceCloud(base,{file,count,format:'ply',saveAs:'subset'})
 assert.deepEqual(plyCloud(abs(subsetPly.saved)),expected)
 const views=[{turn:25},{turn:-20}]
 const ref=focusRows(rows,count,views)
 const copy=rows.slice()
 const compact=focusRows(copy,count,views,undefined,{inPlace:true})
 assert.equal(compact.rows.buffer,copy.buffer)
 assert.notEqual(ref.rows.buffer,rows.buffer)
 assert.deepEqual(compact,ref)
 const byView=reduceCloud(base,{file,count,views,saveAs:'views'})
 assert.deepEqual(readParticles(abs(byView.saved)),ref.rows)
 assert.equal(byView.viewSelection.ranked,ref.ranked)
 const hit=await importParticles(base,abs(file))
 assert.deepEqual(hit.bounds,meta.bounds)
 assert.equal(hit.parts,meta.parts)
 const short=await importParticles(base,abs(file),{count,storage:'raw'})
 assert.deepEqual(readParticles(abs(short.file)),rows.subarray(0,count*12))
 const full=await importParticles(base,abs(file),{storage:'raw'})
 assert.deepEqual(readParticles(abs(full.file)),rows)
 assert(fs.readFileSync(abs(file)).equals(original))
 original[original.length-1]^=1
 fs.writeFileSync(abs(file),original)
 assert.throws(()=>reduceCloud(base,{file,count}),/damaged/)
 assert.throws(()=>reduceCloud(base,{file,format:'ply',saveAs:'incomplete'}),/damaged/)
 assert(!fs.existsSync(abs('assets/incomplete.ply')))
 await assert.rejects(importParticles(base,abs(file),{count}),/damaged/)
 console.log('✓ Private LOD compaction, part quotas, projections and streamed import')
}finally{fs.rmSync(base,{recursive:true,force:true})}
