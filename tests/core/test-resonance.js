import assert from 'node:assert/strict'
import {createCanvas} from '@napi-rs/canvas'
import {openVideo,closeChip} from '../../engine/video.js'
import {clipWarnings} from '../../engine/shot-policy.js'
assert.ok(clipWarnings({bust:{}}).shotWarnings)
assert.ok(clipWarnings({acts:[{world:'avatar',camera:{turn:80}}]}).shotWarnings)
assert.deepEqual(clipWarnings({acts:[{world:'model',camera:{turn:80}}]}),{})
const canvas=createCanvas(320,400),ctx=canvas.getContext('2d')
ctx.fillStyle='black';ctx.fillRect(0,0,320,400)
for(let i=0;i<320;i+=3){ctx.fillStyle='rgb('+i%256+',135,100)';ctx.fillRect(i,0,2,400)}
const settings={resA:.5,resB:.5,resC:.54,resD:.56,resCount:2,resBorder:70,resPin:8,resWidth:400,resHeight:500,resSpeed:900}
const base={size:[320,400],duration:6,photo:{canvas}}
const pixels=async (resMode,on=true)=>{
 const act={world:'photo',set:{...settings,resMode,resonance:resMode===2?'18*voice':48}}
 const data={...base,music:{timing:{hits:{kick:on?[[2,1]]:[]},signals:{voice:{fps:1,values:Array(8).fill(+on)}}}},acts:[act]}
 const v=await openVideo(data,'.')
 try{
  const get=async t=>Buffer.from(await v.pixels(t))
  const a=await get(0),b=await get(2.23)
  assert.ok(a.equals(await get(5.96)),'loop '+resMode)
  assert.ok(b.equals(await get(2.23)),'seek '+resMode)
  assert.ok(b.subarray(0,320*4*12).equals(a.subarray(0,320*4*12)),'border '+resMode)
  return b
 }finally{await v.free()}
}
try{
 for(let mode=0;mode<3;mode++){
  const a=await pixels(mode,false),b=await pixels(mode,true)
  assert.ok(!a.equals(b),'No musical response in mode '+mode)
 }
 console.log('Resonance OK · kick, voice, masks, borders, loop, seek, legacy warnings')
}finally{closeChip()}
