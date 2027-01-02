import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {createPreview} from '../../engine/solids/preview.js'
import {checkpoint} from '../../engine/studio-preview.js'

const base=fs.mkdtempSync(path.join(os.tmpdir(),'roccia-solids-preview-'))
const dir=path.join(base,'studio')
const receipt=path.join(dir,'vision-live.json')
const jpeg=path.join(dir,'vision-live.jpg')
const read=()=>JSON.parse(fs.readFileSync(receipt,'utf8'))
const config={kind:'film',name:'test',frames:6,fps:24}
const start=opts=>createPreview(base,{...config,...opts})
const rgba=(width=64,height=32,channel=255)=>({
 width,height,data:new Uint8ClampedArray(width*height*4).fill(channel)
})
const saved=process.env.ROCCIA_AUTO_PREVIEW
const movie='out/test-v000001.mp4'
try{
 delete process.env.ROCCIA_AUTO_PREVIEW
 assert.throws(()=>createPreview('relative',config),TypeError)
 assert.throws(()=>start({name:'a/b'}),TypeError)
 assert.throws(()=>start({kind:'video'}),TypeError)
 for(const opts of [{fps:NaN},{fps:0},{frames:0},{frames:1.5}])assert.throws(()=>start(opts),RangeError)
 const model=start({kind:'model'})
 await model.frame(0,rgba())
 await model.finish('assets/test.rvp')
 await model.stop()
 assert.equal(fs.existsSync(dir),false)
 process.env.ROCCIA_AUTO_PREVIEW='0'
 const disabled=start()
 await disabled.frame(0,rgba())
 await disabled.finish(movie)
 assert.equal(fs.existsSync(dir),false)
 delete process.env.ROCCIA_AUTO_PREVIEW

 const first=start()
 const header=read()
 assert.deepEqual(header,{schema:'roccia.preview/1',run:header.run,work:'test',frames:6,
  fps:24,frame:0,kind:'video',phase:'preparing'})
 assert.ok(header.run)
 await assert.rejects(first.frame(-1,rgba()),RangeError)
 await assert.rejects(first.frame(6,rgba()),RangeError)
 await assert.rejects(first.frame(0,{...rgba(),data:new Uint8Array(32)}),TypeError)
 await assert.rejects(first.frame(0,{...rgba(),data:new Float32Array(2048)}),TypeError)
 await assert.rejects(first.frame(0,{...rgba(),width:4097}),RangeError)
 assert.deepEqual(read(),header)
 const pixels=rgba(960,480)
 const showing=first.frame(0,pixels)
 pixels.data.fill(0)
 await showing
 assert.equal(read().frame,1)
 assert.equal(read().phase,'render')
 assert.equal(read().size,fs.statSync(jpeg).size)
 const still=await loadImage(jpeg)
 assert.deepEqual([still.width,still.height],[768,384])
 await assert.rejects(first.frame(1,rgba(480,960)),RangeError)
 await first.frame(5,pixels)
 await first.frame(4,pixels)
 assert.equal(read().frame,6)
 assert.equal(read().final,undefined)
 fs.mkdirSync(path.join(base,'out'))
 // Fixture for the publication boundary. Actual encoding is a separate test.
 fs.writeFileSync(path.join(base,movie),'published')
 await first.finish(movie)
 const ready=read()
 assert.equal(ready.phase,'ready')
 assert.equal(ready.final,movie)
 assert.equal(ready.run,header.run)
 await first.stop()
 await first.finish('out/other.mp4')
 assert.deepEqual(read(),ready)

 const stopped=start()
 assert.equal(read().size,undefined) // Never attach an old JPEG to a new run.
 await stopped.stop()
 await stopped.frame(5,rgba())
 await stopped.finish(movie)
 assert.equal(read().phase,'stopped')
 assert.equal(read().frame,0)
 assert.equal(read().size,undefined)
 assert.equal(read().final,undefined)

 const older=start({name:'older'})
 await older.frame(0,rgba())
 const newer=start({name:'newer'})
 await newer.frame(0,rgba(16,16))
 const current=read(),image=fs.readFileSync(jpeg)
 await Promise.all([older.frame(5,rgba()),older.finish(movie),older.stop()])
 assert.deepEqual(read(),current)
 assert.deepEqual(fs.readFileSync(jpeg),image)
 // Model publication must not preempt another active film.
 await start({kind:'model'}).finish('assets/shape.rvp')
 assert.deepEqual(read(),current)
 await newer.stop()
 assert.equal(read().phase,'stopped')
 assert.equal(read().frame,1)
 assert.equal(read().size,image.byteLength)
 assert.equal(read().final,undefined)

 fs.writeFileSync(path.join(base,'out/empty.mp4'),'')
 fs.writeFileSync(path.join(base,'out/pre.part.mp4'),'draft')
 fs.writeFileSync(path.join(base,'out/.hidden.mp4'),'hidden')
 const invalid=['out/pre.part.mp4','out/empty.mp4','out/.hidden.mp4','out/missing.mp4',
  'out/../'+movie,path.join(base,movie),'assets/test.rvp',undefined]
 if(process.platform!=='win32'){
  fs.symlinkSync(path.join(base,movie),path.join(base,'out/link.mp4'))
  invalid.push('out/link.mp4')
 }
 for(const target of invalid){
  const stream=start()
  await stream.finish(target)
  assert.equal(read().phase,'stopped')
  assert.equal(read().final,undefined)
 }
 assert.deepEqual(fs.readdirSync(dir).sort(),['vision-live.jpg','vision-live.json'])

 // One-pixel patterns must average, not select one phase. Check both axes,
 // odd dimensions, an extreme aspect ratio and a nonzero typed-array offset.
 for(const [w,h] of [[1536,32],[32,1536],[4096,1],[9,2304],[2304,9]]){
  const film=start({frames:2})
  const data=Buffer.alloc(w*h*4+10,255).subarray(5,-5)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const k=(y*w+x)*4
   data[k]=data[k+1]=data[k+2]=((w>h?x:y)&1)*255
  }
  await film.frame(0,{width:w,height:h,data})
  const preview=await loadImage(jpeg)
  const scale=768/Math.max(w,h)
  assert.deepEqual([preview.width,preview.height],[Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale))])
  const ctx=createCanvas(preview.width,preview.height).getContext('2d')
  ctx.drawImage(preview,0,0)
  const result=ctx.getImageData(0,0,preview.width,preview.height).data
  const tolerance=Math.max(w,h)===1536?4:48
  for(let i=0;i<result.length;i+=4)assert.ok(Math.abs(result[i]-128)<=tolerance)
  // Reusing the small canvas for another frame must overwrite every pixel.
  data.fill(255)
  for(let k=3;k<data.length;k+=4)data[k]=64
  await film.frame(1,{width:w,height:h,data})
  ctx.drawImage(await loadImage(jpeg),0,0)
  assert.ok(Math.abs(ctx.getImageData(0,0,1,1).data[0]-64)<4)
  await film.stop()
 }

 // Existing Studio callers retain draft mode, previous still and fixed output.
 const oldDraft=checkpoint(base,'draft',{model:true})
 assert.equal(read().size,fs.statSync(jpeg).size)
 oldDraft.show(1,rgba().data,64,32)
 oldDraft.finish(true)
 assert.equal(read().phase,'draft')
 const oldFilm=checkpoint(base,'other',{final:movie})
 oldFilm.show(1,rgba().data,64,32)
 oldFilm.finish(true)
 assert.equal(read().phase,'ready')
 assert.equal(read().final,movie)
 fs.writeFileSync(receipt,'reserved')
 const ignored=start()
 await ignored.frame(0,rgba())
 await ignored.finish(movie)
 assert.equal(fs.readFileSync(receipt,'utf8'),'reserved')
}finally{
 if(saved===undefined)delete process.env.ROCCIA_AUTO_PREVIEW
 else process.env.ROCCIA_AUTO_PREVIEW=saved
 fs.rmSync(base,{recursive:true,force:true})
}
