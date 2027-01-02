import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {execFileSync} from 'node:child_process'
import {createCanvas,loadImage} from '@napi-rs/canvas'

const tmp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'rv-11-export-')))
process.env.VISIONS_HOME=path.join(tmp,'projects')
process.env.ROCCIA_AUTO_PREVIEW='1'
process.env.ROCCIA_MUSIC_LOCK=path.join(tmp,'heavy.lock')
try{
  const {create,HOME}=await import('../../engine/project.js')
  const {output}=await import('../../engine/studio11/export.js')
  const {ffmpegPath}=await import('../../engine/shared.js')
  assert.equal(HOME,process.env.VISIONS_HOME)
  const project='studio',name='Tower',root=create(project)
  const file=rel=>path.join(root,rel)
  const settings={project,name,width:3,height:5,frames:1,fps:24}
  let requested=0
  function still(i){
    assert.equal(i,0)
    requested++
    const raw=Buffer.alloc(100).subarray(20,80)
    for(let i=0;i<raw.length;i+=4)raw.set([191,20,45,255],i)
    return raw
  }
  const save=(o={})=>output({...settings,frame:still,...o})
  for(const bad of [{project:'foo/..'},{name:'../oops'},{name:'constructor'},{width:0},{width:4097},
    {height:0.1},{fps:NaN},{fps:61},{frames:Infinity},{frames:18001},{frames:2},
    {frame:null},{signal:{}},{signal:AbortSignal.abort()}]){
    await assert.rejects(save(bad))
  }
  assert.equal(requested,0)
  assert(!fs.existsSync(file('images')))
  if(process.platform!=='win32'){
    fs.symlinkSync(file('out'),file('images'))
    await assert.rejects(save())
    fs.unlinkSync(file('images'))
    assert.deepEqual(fs.readdirSync(file('out')),[])
  }
  const [a,b]=await Promise.all([save(),save()])
  assert.equal(a.kind,'photo')
  assert.notEqual(a.path,b.path)
  assert.match(a.path,/^images\/[^/]+\.png$/)
  const original=fs.readFileSync(file(a.path))
  assert.equal(original.length,a.bytes)
  const image=await loadImage(original)
  const ctx=createCanvas(3,5).getContext('2d')
  ctx.drawImage(image,0,0)
  assert.deepEqual(Array.from(ctx.getImageData(1,1,1,1).data),[191,20,45,255])
  await assert.rejects(save({frame:()=>new Uint8Array(59)}),/RGBA8/)
  await assert.rejects(save({frame:()=>new Float32Array(15)}),/RGBA8/)
  assert.equal(fs.readdirSync(file('images')).length,2)
  assert.deepEqual(fs.readFileSync(file(a.path)),original)

  const preview=()=>JSON.parse(fs.readFileSync(file('studio/vision-live.json')))
  const movie={width:32,height:16,frames:4,fps:30000/1001}
  const rgba=new Uint8ClampedArray(movie.width*movie.height*4)
  const seen=[]
  const result=await save({...movie,async frame(i){
    seen.push(i)
    assert.equal(fs.readdirSync(file('out')).filter(n=>n.endsWith('.mp4')).length,0)
    if(i===1){
      assert.equal(preview().phase,'render')
      assert.equal(preview().frame,1)
      assert(fs.statSync(file('studio/vision-live.jpg')).size>0)
    }
    await Promise.resolve()
    for(let n=0;n<rgba.length;n+=4)rgba.set([i*64,0,0,255],n)
    return rgba
  }})
  assert.deepEqual(seen,[0,1,2,3])
  assert.equal(result.kind,'film')
  assert.match(result.path,/^out\/[^/]+\.mp4$/)
  assert.equal(result.bytes,fs.statSync(file(result.path)).size)
  assert(Math.abs(result.seconds-4/movie.fps)<1e-8)
  assert.equal(preview().phase,'ready')
  assert.equal(preview().final,result.path)
  const decoded=execFileSync(ffmpegPath(),['-nostdin','-v','error','-threads','1','-i',file(result.path),
    '-filter_threads','1','-pix_fmt','rgb24','-f','rawvideo','-'])
  const stride=32*16*3
  assert.equal(decoded.length,4*stride)
  assert(decoded[stride*3]>decoded[0]+130)
  const finals=fs.readdirSync(file('out'))
  await assert.rejects(save({...movie,frame:i=>{
    if(i===1)throw Error('producer failed')
    return rgba
  }}),/producer failed/)
  assert.equal(preview().phase,'stopped')
  assert.deepEqual(fs.readdirSync(file('out')),finals)
  const controller=new AbortController()
  await assert.rejects(save({...movie,signal:controller.signal,frame(){
    setImmediate(()=>controller.abort())
    return new Promise(()=>{})
  }}),{name:'AbortError'})
  assert.equal(preview().phase,'stopped')
  assert.deepEqual(fs.readdirSync(file('out')),finals)
  console.log('Studio11 PNG and streamed MP4 OK · 4 decoded frames · preview → ready · safe abort')
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
