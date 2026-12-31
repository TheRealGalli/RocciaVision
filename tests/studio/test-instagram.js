// Default tests use CPU-only arrays and mock pipes. The optional --codec test uses real FFmpeg.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {createHash} from 'node:crypto'
import {referenceQueue,isReel,inspectCompression,instagramCheck,reelWarning,renderInstagram} from '../../engine/instagram.js'
import {reference,visibility} from '../../engine/point-visibility.js'
import {inspectDelivery} from '../../engine/delivery.js'

const reel={W:1080,H:1920,fps:60,frames:180}
assert.ok(isReel(reel))
assert.ok(isReel({W:720,H:1280,fps:24,frames:72}))
for(const options of [{from:0},{to:3},{quality:'draft'},{quality:'max'},{instagram:'off'}])
  assert.equal(isReel(reel,options),false)
assert.ok(isReel(reel,{quality:'max',instagram:'on'}))
for(const change of [{W:1920,H:1080},{W:360,H:640},{frames:179},{frames:54001},{fps:12}]){
  assert.equal(isReel({...reel,...change}),false)
  assert.throws(()=>isReel({...reel,...change},{instagram:'on'}))
}

const w=90,h=160,sample=reference(w,h)
const rgba=gray=>Buffer.from(Array.from(gray,y=>[y,y,y,255]).flat())
function dots(value,dx=0){
  const gray=Buffer.alloc(w*h,120)
  for(let y=5;y<h;y+=10)for(let x=5;x<w;x+=10)
    gray[y*w+x+dx]+=((x+y)%20?1:-1)*value
  return gray
}
const original=dots(100),empty=dots(0),refs=sample(rgba(original))
assert.equal(refs.length,144)
assert.ok(refs.some(p=>p<0)&&refs.some(p=>p>0))
assert.throws(()=>sample(Buffer.alloc(10)),/RGBA/)
function measure(input,marks=refs){
  const a=visibility(w,h)
  for(const frame of input)a.add(marks,frame)
  return a.finish()
}
const ok=measure([original,dots(100,1)])
assert.equal(ok.status,'pass')
assert.equal(ok.lost+ok.faded,0)
assert.equal(reelWarning({instagram:ok}),'')
assert.deepEqual(measure([empty],sample(rgba(empty))).reasons,['insufficient-detail'])
const dim=measure([dots(24)])
assert.equal(dim.faded,144)
assert.equal(dim.lost,0)
assert.equal(dim.status,'review')
const cut=measure([...Array(30).fill(original),empty,empty,original])
assert.equal(cut.status,'review')
assert.equal(cut.lost,288)
assert.equal(cut.weakFrames,2)
assert.deepEqual(cut.ranges,[{first:30,last:31,from:1,to:1.067,peak:1}])
assert.match(reelWarning({instagram:cut}),/1–1.067 s/)
const pair=Buffer.from(empty),merged=Buffer.from(empty)
pair[10*w+9]=pair[10*w+11]=merged[10*w+10]=220
const fusion=measure([merged],sample(rgba(pair)))
assert.equal(fusion.probes,2)
assert.equal(fusion.lost,1)
console.log('Instagram: 288/4608 missing, correctly flagged 1–1.067 s. Shift, fade, fusion, insufficient detail OK.')

// Two polarities and uniform changes without clipping. Matched contrast is
// informational: it must never rescue a physically weak or missing point.
for(const shift of [-15,25]){
  const offset=original.map(y=>y+shift)
  assert.deepEqual(sample(rgba(offset)),refs)
  const q=measure([offset])
  assert.deepEqual([q.status,q.lost,q.faded,q.matchedContrastRatio],['pass',0,0,1])
}
const mild=dots(90).map(v=>v+12)
const less=measure([mild])
assert.deepEqual([less.status,less.lost,less.faded,less.matchedContrastRatio],['pass',0,0,.9])
const clipped=measure([original.map(y=>Math.min(y+130,255))])
assert.deepEqual([clipped.status,clipped.lost,clipped.faded],['review',72,0])
assert.equal(measure([empty]).matchedContrastRatio,null)
const patch=(base,contrast)=>base.map((y,i)=>i%w<30&&i<30*w?120+Math.sign(original[i]-120)*contrast:y)
const erased=measure([patch(original,0)])
assert.deepEqual([erased.lost,erased.faded,erased.localizedFrames,erased.status],[9,0,1,'review'])
assert.equal(erased.matchedContrastRatio,1) // the remaining 135 points are unchanged
const weak=measure([patch(original,25)])
assert.deepEqual([weak.lost,weak.faded,weak.localizedFrames,weak.status],[0,9,1,'review'])
assert.deepEqual(weak.worst.example,[5,5])
assert.equal(weak.matchedContrastRatio,.9531)
const mixed=measure([patch(dots(90),0).map(y=>y-10)])
assert.deepEqual([mixed.lost,mixed.faded,mixed.status,mixed.matchedContrastRatio],[9,0,'review',.9])
const corner=original.map((y,i)=>i%w>=60&&i>=140*w?120:y)
const episode=measure([original,corner,original])
assert.equal(episode.lost,6)
assert.equal(episode.weakFrames,1)
assert.equal(episode.localizedFrames,1)
assert.equal(episode.status,'review')
assert.deepEqual(episode.ranges,[{first:1,last:1,from:.033,to:.067,peak:.0417}])
const scattered=original.map((y,i)=>i%w===5&&Math.floor(i/w)%30===5?120:y)
const isolated=measure([original,scattered,original])
assert.deepEqual([isolated.lost,isolated.localizedFrames,isolated.status],[6,0,'pass'])
// Keep both the absolute visibility floors and the relative cutoffs.
const low=sample(rgba(dots(20)))
for(const [marks,value,lost,faded] of [[refs,14,144,0],[refs,15,0,144],[refs,34,0,144],[refs,35,0,0],
   [low,18,0,0],[low,12,0,0],[low,11,0,144],[low,8,0,144],[low,7,144,0]]){
  const q=measure([dots(value)],marks)
  assert.deepEqual([q.lost,q.faded,q.status],[lost,faded,(lost+faded)?'review':'pass'])
}
console.log('Instagram: uniform offsets, mild contrast changes, clipping, local loss, local attenuation and thresholds OK.')

// 3:2 mapping. Check the packed coordinates with a smaller decoded grid.
const down=Buffer.alloc(w*h),full=Buffer.alloc(135*240)
for(let y=6;y<156;y+=10)for(let x=6;x<86;x+=10){
  full[(y*3/2)*135+x*3/2]=200
  down[y*w+x]=130
}
const projected=reference(135,240)(rgba(full))
assert.equal(measure([down],projected).status,'pass')
assert.equal(measure([down],projected).lost,0)
// A single damaged frame is actionable even when the average loss is below 2%.
const flash=measure([...Array(99).fill(original),empty])
assert.equal(flash.lostFraction,.01)
assert.equal(flash.status,'review')
assert.equal(flash.worst.frame,99)

// Baseline from the full-frame sampler on the same small, deterministic inputs.
// The wider inputs use only a few rows to exercise different neighbourhood radii.
const baseline=createHash('sha256')
let seed=314
for(const [width,height] of [[45,80],[90,160],[720,28],[1080,35],[2160,42]]){
  const sample=reference(width,height),data=new Uint8Array(width*height*4)
  for(let t=0;t<3;t++){
    for(let i=0;i<data.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      data[i]=seed>>>24
    }
    baseline.update(JSON.stringify([...sample(data)]))
  }
}
assert.equal(baseline.digest('hex'),'a1964f8b1908b27d52878f0406a14e4148a8fc6f5cb1ec3188f25f153ccfb534')

// More than eight intervals, ties in chronological order, best interval last.
const many=measure([...Array(12).fill([empty,original]).flat(),empty,empty])
assert.equal(many.intervals,13)
assert.deepEqual(many.ranges.map(r=>r.first),[24,0,2,4,6,8,10,12])
assert.equal(many.weakFrames,14)
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'rv-ig-pages-'))
try{
  const pathQ=path.join(scratch,'refs.tmp')
  // Deliberately tiny pages to exercise page boundaries and disk overflow.
  const ram=referenceQueue(pathQ,{words:577,pages:2})
  sample(rgba(original),ram)
  sample(rgba(empty),ram)
  sample(rgba(dots(100,1)),ram)
  assert.deepEqual([...ram],[refs,new Int32Array(0),sample(rgba(dots(100,1)))])
  assert.equal(fs.existsSync(pathQ),false)
  const q=referenceQueue(pathQ,{words:577,pages:2})
  const full=Int32Array.from({length:576},(_,i)=>(i+1)*(i%2?1:-1))
  const seq=[full,refs,new Int32Array(0),full,Int32Array.of(17,-123),full]
  for(const marks of seq)q.push(marks)
  assert.equal(q.length,seq.length)
  assert.equal(fs.existsSync(pathQ),true)
  let i=0
  for(const marks of q)assert.deepEqual(marks,seq[i++])
  assert.equal(i,seq.length)
  assert.equal(fs.statSync(pathQ).size,seq.slice(1).reduce((s,v)=>s+4+v.byteLength,0))
  assert.throws(()=>q.push(refs),/Invalid/)
  q.close()
  const truncated=referenceQueue(path.join(scratch,'short.tmp'),{words:577,pages:1})
  truncated.push(full);truncated.push(full)
  const it=truncated[Symbol.iterator]()
  assert.deepEqual(it.next().value,full)
  fs.truncateSync(path.join(scratch,'short.tmp'),full.byteLength+8)
  assert.throws(()=>it.next(),/Incomplete reference read/)
  assert.throws(()=>[...truncated],/already consumed/)
}finally{fs.rmSync(scratch,{recursive:true,force:true})}
console.log('Instagram: compact rows, paged references, signed marks, empty frames and top eight intervals OK.')

if(process.argv.includes('--codec')){
  // Explicit opt-in only. Synthetic luma targets, no Vision scene or project.
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rv-ig-codec-'))
  try{
    const file=path.join(dir,'sample.mp4'),data=Buffer.alloc(720*1280*4,255)
    for(let y=0;y<1280;y++)for(let x=0;x<720;x++){
      const i=4*(y*720+x),c=Math.max(30,230-16*((x%80-40)**2+(y%80-40)**2))
      data[i]=data[i+1]=data[i+2]=c
    }
    const result=await renderInstagram(file,{W:720,H:1280,fps:60,frames:180,pixels:()=>data,
      audio:['-f','lavfi','-i','anullsrc=r=48000:cl=stereo:d=3','-map','0:v','-map','1:a:0']})
    assert.equal(result.frames,90)
    assert.equal(result.instagram.status,'pass',JSON.stringify(result.instagram))
    const delivery=await inspectDelivery(file,{size:[1080,1920],fps:30,duration:3,audio:true})
    // The test plate is deliberately static, so delivery can flag a near-freeze.
    assert.notEqual(delivery.status,'fail',JSON.stringify(delivery.issues))
    assert.equal(delivery.instagram.status,'pass')
    console.log('Instagram: FFmpeg encode, second compression and delivery OK.')
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
}else if(process.platform!=='win32'){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rv-ig-test-'))
  const mock=path.join(dir,'mock.cjs'),file=path.join(dir,'sample.mp4'),report=file+'.instagram.json'
  const previous=process.env.ROCCIA_FFMPEG
  try{
    // Simulate each pipe including a short decode. Check the actual argument lists.
    fs.writeFileSync(mock,'#!'+process.execPath+'\n'+`
      const a=process.argv.slice(2),assert=require('node:assert/strict')
      const fs=require('node:fs'),stop=__dirname+'/stop'
      if(fs.existsSync(stop)){
        const source=a.includes('mov')
        process.on('SIGTERM',()=>{
          fs.writeFileSync(stop+(source?'.source':'.decoder'),'closed')
          process.exit(0)
        })
        setTimeout(()=>process.exit(2),3000)
        if(source)process.stdout.write('sample')
        else process.stdin.once('data',()=>process.stdout.write(Buffer.alloc(720*1280)))
      }else if(a.includes('mov')&&a.includes('libx264')){
        assert(a.includes('2500k')&&a.some(v=>v.includes('720:1280')))
        process.stdout.write('sample')
      }else if(a.includes('mov')){
        console.error('Parsed_showinfo config in time_base: 1/30 frame_rate: 30/1')
        for(let i=0;i<2;i++){
          console.error('Parsed_showinfo n: '+i+' pts: '+i+' s:1080x1920')
          process.stdout.write(Buffer.alloc(128*160+4*8*128,100+i))
        }
      }else if(a.includes('libx264')){
        assert(a.includes('11500k')&&a.includes('high')&&a.includes('+faststart')&&a.includes('bt709'))
        process.stdin.resume()
      }else{
        assert(a.includes('h264')&&a.includes('rawvideo'))
        process.stdin.resume()
        process.stdin.on('end',()=>process.stdout.write(Buffer.alloc(720*1280*2)))
      }
    `,{mode:0o700})
    process.env.ROCCIA_FFMPEG=mock
    fs.writeFileSync(file,'placeholder')
    const valid=await inspectCompression(file,[refs,refs])
    assert.equal(valid.lost,288)
    assert.equal(valid.status,'review')
    await assert.rejects(inspectCompression(file,[refs,refs,refs]),/Incomplete/)
    await assert.rejects(inspectCompression(file,[refs]),/Extra frame/)
    assert.equal(await instagramCheck(file,2),undefined)
    const sha256=createHash('sha256').update('placeholder').digest('hex')
    const save=q=>fs.writeFileSync(report,JSON.stringify({schema:'roccia.instagram/1',sha256,...q}))
    save({...ok,advice:'never return this string'})
    const passed=await inspectDelivery(file)
    assert.equal(passed.status,'pass')
    assert.equal(passed.instagram.status,'pass')
    assert.equal(passed.instagram.advice,undefined)
    assert.equal(passed.instagram.matchedContrastRatio,1)
    assert.equal(passed.instagram.localizedFrames,0)
    save({...ok,localizedFrames:undefined,matchedContrastRatio:undefined})
    assert.equal((await instagramCheck(file,2)).status,'pass')
    save({...ok,localizedFrames:100,matchedContrastRatio:'bad'})
    assert.equal((await instagramCheck(file,2)).matchedContrastRatio,undefined)
    assert.equal((await instagramCheck(file,2)).localizedFrames,undefined)
    save(valid)
    assert.equal((await inspectDelivery(file)).status,'review')
    assert.equal((await inspectDelivery(file,{audio:true})).status,'fail')
    save({...valid,status:'pass'})
    assert.deepEqual((await instagramCheck(file,2)).reasons,['instagram-report-mismatch'])
    save(ok)
    fs.writeFileSync(file,'replaced')
    assert.deepEqual((await instagramCheck(file,2)).reasons,['instagram-report-mismatch'])
    fs.writeFileSync(report,'broken')
    assert.equal((await instagramCheck(file,2)).status,'review')
    await assert.rejects(renderInstagram(file,{...reel,pixels:()=>Buffer.alloc(1)}),/RGBA/)
    assert.equal(fs.readFileSync(file,'utf8'),'replaced')
    assert.equal(fs.readFileSync(report,'utf8'),'broken')
    assert.equal(fs.readdirSync(dir).length,3)
    const stop=path.join(dir,'stop'),controller=new AbortController(),progress=[]
    const q=referenceQueue(path.join(dir,'abort.tmp'),{words:577,pages:1})
    for(let i=0;i<5;i++)q.push(refs)
    fs.writeFileSync(stop,'')
    await assert.rejects(inspectCompression(file,q,{signal:controller.signal,onProgress:f=>{
      progress.push(f);controller.abort()
    }}),{name:'AbortError'})
    assert.deepEqual(progress,[.2])
    for(const child of ['source','decoder'])assert.equal(fs.readFileSync(stop+'.'+child,'utf8'),'closed')
    assert.throws(()=>[...q],/already consumed/)
    await assert.rejects(inspectCompression(file,[refs],{signal:controller.signal}),{name:'AbortError'})
    console.log('Instagram: mock pipes, frame count, delivery, stale reports and abort after 1/5 frames OK.')
  }finally{
    if(previous===undefined)delete process.env.ROCCIA_FFMPEG
    else process.env.ROCCIA_FFMPEG=previous
    fs.rmSync(dir,{recursive:true,force:true})
  }
}
