import assert from 'node:assert/strict'
import {openVideo,closeChip,worlds} from '../../engine/video.js'

const W=256,H=288
const count=(pixels,radius=W)=>{
  let lit=0
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    if(Math.hypot(x-W/2,y-H/2)<radius&&pixels[4*(y*W+x)+1]>5)lit++
  }
  return lit
}
async function check(set,run,camera={}){
  const scene={size:[W,H],duration:6,music:{timing:{hits:{kick:[[1,1]]}}},
    acts:[{world:'mist',set:{phase:0,drift:0,...set},camera:{turn:0,tilt:0,...camera},light:{glow:0,whiteGlow:0}}]}
  const v=await openVideo(scene)
  try{await run(async t=>Buffer.from(await v.pixels(t)))}finally{await v.free()}
}
try{
  assert((await worlds()).mist.set.shafts)
  // One camera, no dither or wind. Compare the same droplets under a slit
  // of light, in shadow, and with an opening reserved for a subject.
  await check({wave:0,density:'1.4*step(.5,t)',shafts:'3*step(2,t)',lamp:0,clearing:'220*step(3,t)'},async frame=>{
    assert.equal(count(await frame(.25)),0)
    const dark=await frame(.9),lit=await frame(2.5),open=await frame(3.5)
    assert(dark.equals(await frame(1.62)),'wave:0 did not disable the pressure wave')
    assert(count(dark)>1000&&count(lit)>count(dark),'shaft lighting missing')
    assert(count(lit,25)>100&&count(open,25)===0,'opening failed to protect the subject')
    assert(count(open)>1000,'fog outside the opening vanished')
  })
  // Sound must propagate through space. With a clear axis and an extremely
  // slow wave, no visible droplet should react at the instant of the hit.
  await check({clearing:195,speed:150,wave:2,depth:800},async frame=>{
    const start=await frame(.5)
    assert(start.equals(await frame(1.2)),'pressure arrived too early')
    assert(!start.equals(await frame(3.9)),'pressure never reached the fog')
    assert(start.equals(await frame(.5)),'rewinding changed the banks')
  })
  await check({phase:{speed:.16},drift:{speed:42},filaments:.9},async frame=>{
    const early=await frame(.3),late=await frame(4)
    assert(count(early)>1000&&count(late)>1000)
    assert(!early.equals(late))
    assert(early.equals(await frame(.3)),'wind or camera not repeatable')
  },{turn:'-14+28*p',distance:'1600-510*p'})
  console.log('OK · mist WebGPU, light shafts, clearing, delayed pressure, wind and camera')
}finally{closeChip()}
