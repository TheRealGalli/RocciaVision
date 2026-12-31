import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {ffmpegPath} from '../../engine/shared.js'
import {inspectDelivery} from '../../engine/delivery.js'
import {registerDelivery} from '../../mcp/delivery.js'

const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-delivery-'))
const out=path.join(home,'out')
fs.mkdirSync(out)
const W=128,H=160,F=20
function make(name,paint,audio=false){
 const file=path.join(out,name+'.mp4')
 const frames=Buffer.alloc(W*H*F)
 for(let i=0;i<F;i++)paint(frames.subarray(W*H*i,W*H*(i+1)),i)
 execFileSync(ffmpegPath(),['-v','error','-nostdin','-f','rawvideo','-pix_fmt','gray','-s',W+'x'+H,'-r','10','-i','pipe:0',
  ...(audio?['-f','lavfi','-i','anullsrc=d=2','-c:a','aac']:['-an']),
  '-c:v','libx264','-threads','1','-pix_fmt','yuv420p','-crf','0',file],{input:frames})
 return file
}
try{
 const good=make('gentle',(buf,i)=>buf.fill(25+i*2),true)
 const opts={size:[W,H],fps:10,duration:2,audio:true}
 const report=await inspectDelivery(good,opts)
 assert.equal(report.status,'pass',JSON.stringify(report))
 assert.equal(report.frames,F)
 assert.equal(report.duration,2)
 const bad=await inspectDelivery(good,{size:[H,W],fps:30,duration:1.9,audio:false,loop:true})
 assert.equal(bad.status,'fail')
 assert.deepEqual(bad.issues.map(x=>x.code),['size','fps','duration','audio','loop'])
 const marked=make('cut',(buf,i)=>{
   if(i===2)return
   buf.fill(i<6?50:210)
   buf.fill(0,W*(H-1))
   for(let j=0;j<H;j++)buf.fill(0,W*j,W*j+10)
 })
 const cut=await inspectDelivery(marked)
 assert.equal(cut.status,'review',JSON.stringify(cut))
 assert.equal(cut.black.frames,1)
 assert.equal(cut.black.ranges[0].first,2)
 assert.equal(cut.nearFreeze.ranges[0].first,6)
 assert.equal(cut.borders.bottom.ranges[0].minPixels,1)
 assert.equal(cut.borders.left.ranges[0].minPixels,8)
 assert.equal(cut.borders.top,undefined)
 assert.equal(cut.borders.right,undefined)
 assert.ok(cut.jumps.examples.some(x=>x.frame===6))
 const sides=await inspectDelivery(make('sides',(buf,i)=>{
   buf.fill(i<5?75:75+i)
   buf.fill(0,0,W*2)
   for(let j=1;j<=H;j++)buf.fill(0,W*j-3,W*j)
 }))
 assert.equal(sides.borders.top.ranges[0].minPixels,2)
 assert.equal(sides.borders.right.ranges[0].minPixels,3)
 assert.equal(sides.nearFreeze.ranges[0].last,4)
 assert.equal(sides.nearFreeze.longest,.5)
 const variable=path.join(out,'vfr.mp4')
 execFileSync(ffmpegPath(),['-v','error','-nostdin','-i',good,'-an',
  '-vf',"select='not(eq(n,5))',scale=384:480,drawbox=x=0:y=479:w=384:h=1:color=black:t=fill",
  '-fps_mode','passthrough','-c:v','libx264','-threads','1','-pix_fmt','yuv420p','-crf','0',variable])
 const vfr=await inspectDelivery(variable)
 assert.equal(vfr.frames,F-1)
 assert.equal(vfr.gaps.count,1)
 assert.equal(vfr.gaps.examples[0].frame,5)
 assert.equal(vfr.borders.bottom.ranges[0].minPixels,1)
 const sky=await inspectDelivery(make('sky',buf=>{
   for(let y=36;y<120;y++)buf.fill(220,y*W+45,y*W+82)
 }))
 assert.deepEqual(sky.borders,{})
 const black=await inspectDelivery(make('black',()=>{}))
 assert.equal(black.status,'fail')
 assert.equal(black.black.frames,F)
 assert.equal(black.nearFreeze.count,0)
 const broken=path.join(out,'broken.mp4')
 fs.writeFileSync(broken,'broken')
 await assert.rejects(inspectDelivery(broken),/decode/)
 await assert.rejects(inspectDelivery(good,{size:[W]}),/size/)
 await assert.rejects(inspectDelivery(good,{fps:0}),/fps/)
 let run
 registerDelivery((name,title,description,props,required,fn,ro)=>{assert.equal(name,'delivery');assert.equal(ro,true);run=fn},
  {proj:{},s:()=>({}),n:()=>({}),b:()=>({}),txt:x=>x,P:{dir:()=>home,inside:(p,f)=>path.join(home,f)}})
 const call=file=>run({project:'test',file,...opts})
 assert.deepEqual(await call('out/gentle.mp4'),[report])
 await assert.rejects(call('out/../out/gentle.mp4'),/under out/)
 await assert.rejects(call('assets/movie.mp4'),/under out/)
 if(process.platform!=='win32'){
   fs.symlinkSync(path.join(home,'other.mp4'),path.join(out,'link.mp4'))
   fs.writeFileSync(path.join(home,'other.mp4'),'')
   await assert.rejects(call('out/link.mp4'),/under out/)
 }
 console.log('Delivery MP4 · cadence, format, audio presence, dark frames, borders, motion and scope OK')
}finally{fs.rmSync(home,{recursive:true,force:true})}
