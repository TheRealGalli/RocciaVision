import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {readParticles,writeParticleRows} from '../../engine/particle-pack.js'
import {sampleCloud} from '../../engine/monitor/points.js'
import {drawCloud} from '../../live/monitor/cloud.js'

const root=fs.mkdtempSync(join(tmpdir(),'monitor-points-'))
try{
  const count=19003,rows=new Float32Array(count*12)
  for(let i=0;i<count;i++){
    rows.set([i%900-450,i%700-350,i%400-200,.8,0,0,1,.6,1,0,.2,i===1?371:i%2],12*i)
  }
  for(const storage of ['raw','exact','compact']){
    const file='assets/'+storage+'.rvp'
    writeParticleRows(root,file,rows,{storage})
    const cloud=sampleCloud(root,file)
    assert.equal(cloud.file,file)
    assert.equal(cloud.storage,storage)
    assert.equal(cloud.count,count)
    assert.equal(cloud.totalParts,3)
    assert.deepEqual(cloud.parts,[{id:0,count:9502},{id:1,count:9500},{id:371,count:1}])
    const selected=cloud.points
    assert.equal(selected.length,9000)
    assert.equal(selected[0].index,0)
    assert.equal(selected.at(-1).index,count-1)
    assert.ok(selected.some(p=>p.index===1 && p.part===371))
    const decoded=readParticles(join(root,file))
    let previous=-1
    for(const {index,part,position,color} of selected){
      assert.ok(index>previous)
      assert.equal(part,decoded[12*index+11])
      assert.deepEqual(position,[...decoded.subarray(12*index,12*index+3)])
      assert.equal(color,'#ff0033')
      previous=index
    }
    assert.ok(!JSON.stringify(cloud).includes(root))
  }

  const file='assets/compact.rvp'
  for(const path of [null,'','../'+file,'assets/../'+file,join(root,file),
      'assets//compact.rvp','compact.rvp','assets/./compact.rvp','assets/data.json','assets/..\\a.rvp']){
    assert.throws(()=>sampleCloud(root,path),/assets/)
  }
  if(process.platform!=='win32'){
    fs.symlinkSync(join(root,file),join(root,'assets/link.rvp'))
    fs.symlinkSync(join(root,'assets'),join(root,'assets/sub'))
    assert.throws(()=>sampleCloud(root,'assets/link.rvp'),/assets/)
    assert.throws(()=>sampleCloud(root,'assets/sub/compact.rvp'),/assets/)
  }
  // An altered colour in a discarded row must still fail the full digest.
  const path=join(root,'assets/raw.rvp'),data=fs.readFileSync(path)
  data[48+48*3+40]^=1
  fs.writeFileSync(path,data)
  assert.throws(()=>sampleCloud(root,'assets/raw.rvp'),/damaged/)

  const small='assets/mini.rvp'
  writeParticleRows(root,small,rows.slice(0,1200))
  assert.equal(sampleCloud(root,small).points.length,100)
}finally{fs.rmSync(root,{recursive:true,force:true})}

// Geometry and selection only. No raster or GPU.
const cloud={bounds:{min:[-2,-2,-2],max:[2,2,2]},points:[
  {index:21,part:0,position:[0,0,2],color:'#00ff00'},
  {index:13,part:2,position:[0,0,-2],color:'#ff0000'},
  {index:9,part:0,position:[1,1,1],color:'#ffcc00'}
]}
function project(options){
  const marks=[],dots=[]
  let saved
  const ctx={globalAlpha:.9,fillStyle:'before',
    save(){saved={globalAlpha:this.globalAlpha,fillStyle:this.fillStyle}},
    restore(){Object.assign(this,saved)},
    fillRect(x,y,w,h){dots.push({x,y,w,h,alpha:this.globalAlpha,color:this.fillStyle})},
    beginPath(){},arc(x,y){marks.push([x,y])},stroke(){},fill(){}}
  const hits=drawCloud(ctx,800,600,cloud,options)
  assert.equal(ctx.globalAlpha,.9)
  assert.equal(ctx.fillStyle,'before')
  return {marks,dots,hits}
}
const {dots,hits,marks}=project({pin:21})
assert.deepEqual(hits.map(p=>p.index),[13,9,21])
assert.deepEqual(hits.at(-1),{index:21,x:400,y:300,part:0,position:[0,0,2]})
assert.ok(dots[0].alpha<dots[2].alpha && dots[0].w<dots[2].w)
assert.equal(dots[0].color,'#ff0000')
assert.deepEqual(marks,[[400,300],[400,300]])
const isolated=project({part:0,pin:13})
assert.deepEqual(isolated.hits,hits.slice(1))
assert.deepEqual(isolated.marks,[])
assert.ok(project({turn:90}).hits.find(p=>p.index===21).x>400)
assert.ok(project({tilt:55}).hits.find(p=>p.index===21).y>300)
assert.ok(project({size:0}).hits[1].x<hits[1].x)
assert.deepEqual(drawCloud(null,1,1,null),[])
console.log('Monitor points OK · raw/exact/compact, bounded sampling, parts, depth and original IDs')
