import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {gunzipSync} from 'node:zlib'
import {spawnSync} from 'node:child_process'
import {cutList,review,framePoints,loadPerformance,videoFrames} from '../../engine/performance.js'
import {characters} from '../../engine/sources/performance.js'
import {openVideo,closeChip} from '../../engine/video.js'
import {probe} from '../../engine/clip.js'
const home=fs.mkdtempSync(path.join(os.tmpdir(),'visions-take-'))
const dir=path.join(home,'pilot')
fs.mkdirSync(path.join(dir,'assets'),{recursive:true})
function call(name,args){
  const child=spawnSync(process.execPath,['mcp/server.js'],{env:{...process.env,VISIONS_HOME:home},encoding:'utf8',
    input:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})+'\n',timeout:120000})
  assert.equal(child.status,0,child.stderr)
  return JSON.parse(child.stdout.trim()).result
}
const ok=r=>{assert.equal(r.isError,false,r.content[0].text);return JSON.parse(r.content[0].text)}
try{
  assert.equal(ok(call('performance',{kind:'speech'})).status,'needs_recording')
  assert.match(ok(call('performance',{kind:'song'})).ask,/sung/)
  assert.ok(call('performance',{file:'assets/../foo.mp4',project:'pilot',name:'test'}).isError)
  assert.deepEqual(cutList([[4,5],[1,1.5]],30,6),[{from:4,first:0,n:30},{from:1,first:30,n:15}])
  assert.throws(()=>cutList([[3,2]],30,4))
  assert.throws(()=>cutList([[1,4]],30,3))
  const points=[[.35,.4],[.65,.6]],r={count:1}
  for(const g of ['eye1','eye2','brow1','brow2','inner','outer','contour','nose'])r[g]=points
  const p=framePoints(r,320,640)
  assert.deepEqual(p.inner,[[.2,.4],[.8,.6]])
  assert.equal(framePoints({count:2},320,640).lost,'multiple')
  const lost={lost:'missing'}
  assert.deepEqual(review({fps:20,frames:[p,lost,lost,p],sections:[]}).gaps,[{from:.05,to:.15,reason:'missing'}])
  const draw=characters(64,80,[64,80],8),pixels=Buffer.alloc(64*80*4)
  const blank=draw(pixels,p,true)
  assert.equal(blank.trim(),'')
  pixels.fill(230,4*64*45,4*64*49)
  assert.notEqual(draw(pixels,p,true),blank)
  assert.ok(draw(pixels,lost).some((q,i)=>i%4!==3&&q>0))
  console.log('✓ Ask for the exact take, crop, edit order, gaps, direct sampling and ASCII')
  if(process.env.AVATAR_FIXTURE){
    const fixture=process.env.AVATAR_FIXTURE
    const input=path.join(dir,'assets/test.mp4')
    fs.copyFileSync(path.join(fixture,'out/Superpersona-Canto.mp4'),input,fs.constants.COPYFILE_FICLONE)
    const args={project:'pilot',file:'assets/test.mp4',name:'voice',kind:'speech',fps:24,cuts:[[5.2,6.2],[3,4]],text:true}
    const result=ok(call('performance',args))
    assert.ok(call('performance',args).isError)
    assert.equal(result.report.frames,48)
    assert.ok(result.report.measured>40)
    const pages=gunzipSync(fs.readFileSync(path.join(dir,result.ascii))).toString().split('\f')
    assert.equal(pages.length,48)
    assert.match(pages[0],/^[\x20-\x7e\n]+$/)
    assert.notEqual(pages[0],pages[1])
    const sound=path.join(dir,result.data.music.file)
    assert.ok(fs.statSync(sound).size>5000)
    const saved=call('write',{project:'pilot',name:'take',data:result.data})
    assert.equal(saved.isError,false,saved.content[0].text)
    const {track,file}=loadPerformance(result.data.pictures.take,{base:dir,fps:24})
    assert.ok(track.frames[0].motion.lids.length===2)
    assert.ok(new Set(track.frames.map(f=>f.motion?.opening)).size>5)
    assert.ok(track.frames[0].inner.length>3)
    const frames=videoFrames(file,track,320,400)
    try{
      const a=Buffer.from(await frames.get(3))
      assert.notDeepEqual(a,await frames.get(24))
      assert.deepEqual(a,await frames.get(3))
    }finally{frames.close()}
    const v=await openVideo(result.data,dir)
    try{
      const first=await v.pixels(.01)
      assert.notDeepEqual(first,await v.pixels(1.1))
      assert.deepEqual(first,await v.pixels(.01))
      const video=path.join(dir,'tech.mp4')
      const rendered=await v.render(video,{crf:17,preset:'veryfast'})
      const info=await probe(video)
      assert.equal(info.seconds,2)
      assert.ok(info.audio)
      if(process.env.TAKE_BOARD)fs.writeFileSync(process.env.TAKE_BOARD,(await v.frame(.33)).toBuffer('image/jpeg',96))
      console.log('✓ Native analysis, ASCII pages, MCP write, seeks, synced excerpts, encoded frames',result.report,rendered.seconds)
    }finally{await v.free()}
    fs.utimesSync(input,new Date(1),new Date(1))
    assert.throws(()=>loadPerformance(result.data.pictures.take,{base:dir,fps:24}),/changed/)
  }
}finally{
  closeChip()
  fs.rmSync(home,{recursive:true,force:true})
}
// Timing and scale of lip sections stay independent of the identity template.
{
 const {contourSignals}=await import('../../engine/core/contours.js')
 const names=['cheekL','cheekR','browL','browR','lipShift','lipLower','lipUpper','protrudeU','jawHeight','browInnerUp','eyeLookOutRight','eyeLookInLeft','lidL','lidR']
 for(const side of ['Left','Right']) for(const base of ['mouthSmile','browOuterUp','browDown','mouthPress','mouthRollLower','mouthUpperUp'])names.push(base+side)
 const channels=[...Array.from({length:11},(_,i)=>'upper'+i),...Array.from({length:11},(_,i)=>'lower'+i),...names]
 const row=channels.map(n=>n==='upper5'?-10:n==='lower5'?10:n==='lower4'?8:n==='mouthSmileRight'?.9:0)
 const key=['test',null,null,202,3,30]
 const data={format:'vision-contours-1',signature:[key],channels,first:202,fps:30,rows:[row,null,row]}
 const tracks=contourSignals(data,{key})
 assert.equal(Object.keys(tracks).length,40)
 assert.deepEqual(tracks.fit.values,[1,0,1])
 assert.equal(tracks.v4.values[0],.4)
 assert.ok(tracks.zygoL.values[0]>tracks.zygoR.values[0])
 assert.throws(()=>contourSignals({...data,first:204},{key}),/Different capture/)
 console.log('✓ contour timing, left/right, dropout and aperture')
}

process.exit(0)
