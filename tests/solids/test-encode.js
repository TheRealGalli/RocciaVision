import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {ffmpegPath, ffprobePath} from '../../engine/shared.js'
import {openEncoder} from '../../engine/solids/encode.js'

const dir = mkdtempSync(fileURLToPath(new URL('./encode-', import.meta.url)))
const file = join(dir, 'test ; with spaces.mp4')
const width=128, height=64, fps=24, options={width,height,fps}
const scratch = join(dir, 'partial.mp4')
const original = process.env.ROCCIA_FFMPEG

try {
  await assert.rejects(openEncoder('bad.mp4',options), /absolute/)
  await assert.rejects(openEncoder(file,{...options,width:127}), /even/)
  await assert.rejects(openEncoder(file,{...options,fps:NaN}), /fps/)
  await assert.rejects(openEncoder(file,{...options,signal:AbortSignal.abort()}), {name:'AbortError'})
  assert(!existsSync(file))

  const encoder = await openEncoder(file,options)
  const frame = new Uint8ClampedArray(width*height*4+24).subarray(12,-12)
  const colors = [[0,0,0],[255,255,255],[240,60,30],[20,191,120]]
  for (const [r,g,b] of colors) {
    for(let i=0;i<frame.length;i+=4) frame.set([r,g,b,255],i)
    for (let i=0;i<3;i++) await encoder.write(i===1 ? Buffer.from(frame) : frame)
  }
  const output = await encoder.finish()
  const data = readFileSync(file)
  assert.deepEqual(output, {...options, file, seconds:0.5, frames:12, bytes:data.length,container:{frames:12,width,height,seconds:.5}})
  assert.deepEqual(await encoder.finish(), output)
  await encoder.abort()
  assert(data.indexOf('moov')>0 && data.indexOf('moov')<data.indexOf('mdat'))
  await assert.rejects(encoder.write(frame), /closed/)
  await assert.rejects(openEncoder(file,options), {code:'EEXIST'})
  assert.deepEqual(readFileSync(file),data)
  let probe
  try { probe=ffprobePath() } catch { /* The Audio-only distribution omits ffprobe. */ }
  if (probe) {
    const {streams} = JSON.parse(execFileSync(probe,['-v','error','-show_streams','-of','json',file]))
    assert.equal(streams.length,1)
    const v=streams[0]
    assert.deepEqual([v.codec_name,v.width,v.height,v.nb_frames,v.r_frame_rate,Number(v.duration)],
      ['h264',width,height,'12','24/1',.5])
    assert.deepEqual([v.pix_fmt,v.color_space,v.color_transfer,v.color_primaries,v.color_range],
      ['yuv420p','bt709','bt709','bt709','tv'])
  }
  const rgb=execFileSync(ffmpegPath(),['-v','error','-threads','1','-i',file,'-filter_threads','1',
    '-vf','scale=in_color_matrix=bt709:in_range=tv:out_range=full','-f','rawvideo','-pix_fmt','rgb24','-'])
  assert.equal(rgb.length,12*width*height*3)
  for(let n=0;n<12;n++) colors[Math.floor(n/3)].forEach((value,i)=>{
    const actual=rgb[3*(width*height*n+100)+i]
    assert(Math.abs(actual-value)<=5, 'Unexpected colour '+actual+' for '+value)
  })

  for(const [rate,count] of [[1,1],[24000/1001,1],[30000/1001,17],[60000/1001,30],[59.94,15],[60,2]]){
    const target=join(dir,'rate-'+rate+'.mp4')
    const enc=await openEncoder(target,{...options,fps:rate})
    for(let i=0;i<count;i++)await enc.write(frame)
    assert.equal((await enc.finish()).frames,count)
    const raw=execFileSync(ffmpegPath(),['-v','error','-threads','1','-i',target,'-filter_threads','1',
      '-f','rawvideo','-pix_fmt','rgb24','-'])
    assert.equal(raw.length,count*width*height*3)
  }

  const empty=await openEncoder(scratch,options)
  await assert.rejects(empty.finish(), /empty film/)
  assert(!existsSync(scratch))
  const invalid=await openEncoder(scratch,options)
  await assert.rejects(invalid.write(new Uint8Array(4)), /complete RGBA8/)
  await invalid.abort()
  assert(!existsSync(scratch))

  const controller = new AbortController()
  const running=await openEncoder(scratch,{width:1024,height:512,fps,signal:controller.signal})
  const blocked=running.write(new Uint8Array(1024*512*4))
  controller.abort()
  await assert.rejects(blocked,{name:'AbortError'})
  await assert.rejects(running.finish(),{name:'AbortError'})
  await running.abort()
  assert(!existsSync(scratch))

  // A signal can arrive while ffmpeg flushes its final picture group.
  const finalizing=await openEncoder(scratch,options)
  await finalizing.write(frame)
  const checkCancelled=assert.rejects(finalizing.finish(),{name:'AbortError'})
  await Promise.all([checkCancelled,finalizing.abort(),finalizing.abort()])
  assert(!existsSync(scratch))

  const stopping=new AbortController()
  const opening=openEncoder(scratch,{...options,signal:stopping.signal})
  stopping.abort()
  await assert.rejects(opening,{name:'AbortError'})
  assert(!existsSync(scratch))

  if(process.platform!=='win32') {
    const program=join(dir, 'bad encoder')
    writeFileSync(program,'not executable',{mode:0o600})
    process.env.ROCCIA_FFMPEG=program
    await assert.rejects(openEncoder(scratch,options),{code:'EACCES'})
    assert(!existsSync(scratch))
    // A successful exit and a nonempty file alone must never pass.
    const fake=join(dir,'truncated')
    writeFileSync(fake,'#!/bin/sh\nfor last do :; done\ncat >/dev/null\nprintf "bad output" >"$last"\n',{mode:0o700})
    process.env.ROCCIA_FFMPEG=fake
    const corrupt=await openEncoder(scratch,options)
    await corrupt.write(frame)
    await assert.rejects(corrupt.finish(),/Invalid MP4 output/)
    assert(!existsSync(scratch))
    process.env.ROCCIA_FFMPEG=process.execPath // exits on unknown ffmpeg flags
    const broken=await openEncoder(scratch,options)
    await assert.rejects(async()=>{ await broken.write(frame); await broken.finish() })
    await broken.abort()
    assert(!existsSync(scratch))
  }
  console.log('solids/encode OK', probe?'ffprobe + RGB':'RGB only', output.bytes,'bytes')
} finally {
  if(original===undefined)delete process.env.ROCCIA_FFMPEG
  else process.env.ROCCIA_FFMPEG=original
  rmSync(dir,{recursive:true,force:true})
}
