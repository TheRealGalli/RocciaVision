import assert from 'node:assert/strict'
import {openVideo,closeChip,worlds} from '../../engine/video.js'

const W=264,H=330
const camera={turn:0,tilt:0,lens:1350,distance:2000}
const frame=async(v,t)=>Buffer.from(await v.pixels(t))
async function check(act,run,music={}){
  const v=await openVideo({size:[W,H],duration:4,acts:[{world:'fractal',light:{glow:0,whiteGlow:0},camera,...act}],music})
  try{await run(v)}finally{await v.free()}
}
function lit(pixels,half=W){
  let count=0
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    if(Math.max(Math.abs(x-W/2),Math.abs(y-H/2))>=half)continue
    if(pixels[(y*W+x)*4+1]>10)count++
  }
  return count
}
try{
  assert((await worlds()).fractal.set.form)
  const timing={hits:{kick:[[1,1]]}}
  // The Menger tunnels leave an empty centre. The nearest cells are at
  // least sqrt(2)*size/6 units away, so the first impulse must arrive late.
  await check({set:{size:920,speed:1000,levels:4,wave:1.6}},async v=>{
    const still=await frame(v,.5)
    assert(lit(still)>10000&&lit(still)<W*H*.6)
    assert.equal(lit(still,15),0)
    assert(still.equals(await frame(v,1.1)),'kick reached the sponge too early')
    assert(!still.equals(await frame(v,1.48)))
    assert(still.equals(await frame(v,.5)),'seek after kick changed stable samples')
  },{timing})
  await check({set:{wave:0}},async v=>{
    assert((await frame(v,.5)).equals(await frame(v,1.48)),'wave:0 should silence kick displacement')
  },{timing})
  // Scrubbing and reversing the deformation always recovers the first shape.
  await check({set:{form:'clamp(t-1,0,1)-clamp(t-2,0,1)',levels:'4+2*clamp(t-1,0,1)-2*clamp(t-2,0,1)'}},async v=>{
    const start=await frame(v,.5),half=await frame(v,1.5),tetra=await frame(v,2.01)
    assert(lit(tetra)>1000)
    assert(!start.equals(half)&&!half.equals(tetra))
    assert(start.equals(await frame(v,3.5)),'reverse morph lost the first shape')
    assert(half.equals(await frame(v,1.5)),'seek changed the morph')
  })
  // Fly along the passage in a layered shot and exercise the glyph pass.
  await check({
    world:[{name:'fractal',share:.85,set:{size:2200,depth:3,levels:8,loose:'.035*p'}},{name:'stars'}],
    camera:{...camera,z:'-2200*p',lens:850},marks:{shape:'letters',pixels:.8}
  },async v=>{
    const entry=await frame(v,.3),inside=await frame(v,2.5)
    assert(lit(entry)>1000&&lit(inside)>1000)
    assert(!entry.equals(inside))
    assert(entry.equals(await frame(v,.3)),'seek changed the camera shot')
  })
  console.log('OK · fractal WebGPU, central passage, delayed kick, reversible shape, camera and marks')
}finally{closeChip()}
