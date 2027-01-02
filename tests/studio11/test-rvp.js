import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const root=fs.mkdtempSync(fileURLToPath(new URL('./.rvp-',import.meta.url)))
const previous=process.env.VISIONS_HOME
process.env.VISIONS_HOME=path.join(root,'projects')
try {
  const {readPoints}=await import('../../engine/studio11/rvp.js')
  const {writeParticleRows,readParticles}=await import('../../engine/particle-pack.js')
  const {HOME}=await import('../../engine/project.js')
  assert.equal(HOME,process.env.VISIONS_HOME)
  const project='test01', base=path.join(HOME,project), assets=path.join(base,'assets')
  fs.mkdirSync(assets,{recursive:true})
  const read=(file,settings={})=>readPoints(project,{file,...settings})
  const rows=new Float32Array(40001*12)
  for(let i=0;i<rows.length/12;i++)rows.set([i%101,.25,-.5,.4,0,1,0,.1,1,.5,0,i],i*12)
  const file='assets/raw.rvp', raw=path.join(base,file)
  for(const storage of ['raw','compact','exact']){
    const name='assets/'+storage+'.rvp'
    writeParticleRows(base,name,rows,{storage})
    const spec={count:4097,scale:2,position:[1,2,-1],radius:.05,intensity:2}
    const points=read(name,spec)
    assert.equal(points.length,spec.count)
    const source=readParticles(path.join(base,name),spec.count)
    for(const i of [0,5,4095,4096]){
      assert.deepEqual(points[i],{position:spec.position.map((v,k)=>v+2*source[12*i+k]),
        color:'#ff8000',radius:.05,intensity:2})
    }
    assert.deepEqual(read(name,{...spec,count:9}),points.slice(0,9))
    const all=read(name)
    assert.equal(all.length,40000)
    assert.equal(all[0].radius,.004)
    assert.equal(all[0].intensity,1)
  }
  const {compose}=await import('../../engine/studio11/compose.js')
  const frame={width:24,height:24,camera:{eye:[0,0,3],target:[0,0,0],up:[0,1,0],fov:48},
    rgb:new Float32Array(24*24*3),depth:new Float32Array(24*24).fill(Infinity),
    points:read(file,{count:1,radius:.2})}
  const lit=compose(frame)
  assert.equal(lit.stats.visible,1)
  assert(lit.rgba.some((v,i)=>i%4===0 && v>0))
  frame.depth.fill(3)
  assert.equal(compose(frame).stats.occluded,1)
  writeParticleRows(base,'assets/group/tiny.rvp',rows.slice(0,1200),{storage:'exact'})
  assert.equal(read('assets/group/tiny.rvp').length,100)
  for(const bad of [{count:0},{count:40001},{count:null},{count:1.5},{position:[1,2]},
    {position:[1,NaN,2]},{position:[0,,0]},{scale:0},{scale:1e6},{radius:Infinity},
    {intensity:-1},{foreign:'bad'}])assert.throws(()=>read(file,bad))
  assert.throws(()=>readPoints(project,{get file(){assert.fail('unexpected getter')}}),/JSON/)
  for(const bad of [base,'..','x/../test01','constructor'])assert.throws(()=>readPoints(bad,{file}))
  for(const bad of ['raw.rvp',raw,'assets/x/../raw.rvp','assets/./raw.rvp','assets//raw.rvp',
    'assets/../assets/raw.rvp','assets/raw.rvp\0','assets/raw.png','assets/a\\b.rvp'])
    assert.throws(()=>read(bad))

  const original=fs.openSync
  fs.symlinkSync(base,path.join(HOME,'alias'),'dir')
  fs.symlinkSync(assets,path.join(assets,'via'),'dir')
  fs.symlinkSync(raw,path.join(assets,'link.rvp'))
  fs.linkSync(raw,path.join(root,'external.rvp'))
  const oversized=path.join(assets,'huge.rvp')
  fs.writeFileSync(oversized,'')
  fs.truncateSync(oversized,100_000_000)
  let opens=0
  fs.openSync=function(...args){ opens++; return original.apply(this,args) }
  try {
    assert.throws(()=>read(file),/links/)
    fs.unlinkSync(path.join(root,'external.rvp'))
    assert.throws(()=>read('assets/huge.rvp'),/size/)
    assert.throws(()=>read('assets/link.rvp'),/links/)
    assert.throws(()=>read('assets/via/raw.rvp'),/links/)
    assert.throws(()=>readPoints('alias',{file}),/links/)
    assert.equal(opens,0)
  } finally { fs.openSync=original }

  // A file replaced at open must not be read even if the bytes match.
  const originalRead=fs.readSync
  let reads=0
  fs.openSync=function(name,...args){
    if(name===raw){
      fs.renameSync(raw,path.join(root,'first.rvp'))
      fs.copyFileSync(path.join(root,'first.rvp'),raw)
    }
    return original.call(this,name,...args)
  }
  fs.readSync=function(...args){ reads++; return originalRead.apply(this,args) }
  try {
    assert.throws(()=>read(file),/changed/)
    assert.equal(reads,0)
  } finally { fs.openSync=original; fs.readSync=originalRead }

  // Check that an unused suffix is covered even for a one-point preview.
  const damaged=fs.readFileSync(raw)
  damaged.writeFloatLE(.5,damaged.length-16)
  fs.writeFileSync(raw,damaged)
  assert.throws(()=>read(file,{count:1}),/payload/)
  damaged.writeFloatLE(NaN,damaged.length-16)
  createHash('sha256').update(damaged.subarray(48)).digest().copy(damaged,16)
  fs.writeFileSync(raw,damaged)
  assert.throws(()=>read(file,{count:1}),/particle/)
  const forged=Buffer.alloc(48)
  forged.write('RVP2')
  forged.writeUInt32LE(0xffffffff,4)
  fs.writeFileSync(raw,forged)
  assert.throws(()=>read(file),/count/)
  console.log('Studio11 RVP: raw/exact/compact, deterministic LOD, verified suffix, bounded reads and no links')
} finally {
  if(previous===undefined)delete process.env.VISIONS_HOME
  else process.env.VISIONS_HOME=previous
  fs.rmSync(root,{recursive:true,force:true})
}
