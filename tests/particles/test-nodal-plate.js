// Real rasterization of a vibrating plate, with one controlled pulse.
// Measure a change in support and delayed response, not a golden image.
import assert from 'node:assert/strict'
import {chip,envOf,closeChip} from '../../engine/video.js'
import {openStage} from '../../engine/core/stage.js'

const env=envOf('.')
const values=Array.from({length:361},(_,i)=>+(i>=72&&i<=90))
const music={bpm:80,timing:{signals:{scoreDrums:{fps:60,values}}},worldTracks:{kick:'scoreDrums'}}
const delta=(a,b)=>a.reduce((s,n,i)=>s+Math.abs(n-b[i]),0)
function coverage(f){
 let n=0
 for(let i=0;i<f.length;i+=4)n+=+(Math.max(f[i],f[i+1],f[i+2])>30)
 return n
}
async function scan(pulse){
  const doc={size:[320,384],fps:30,hold:0,duration:6,pointOrder:'balanced',staticGrain:true,shutter:0,
    background:'#000000',music,acts:[{world:'nodalPlate',set:{tiles:3,band:5,pulse,duration:4},
      camera:{turn:0,tilt:78,lens:1350,distance:1900},light:{glow:0,whiteGlow:0}}]}
  const v=await openStage(doc,env)
  try{
    const frames=[]
    for(const t of [0,.9,1.52,1.85,4.7,5.75,1.52])frames.push(Buffer.from(await v.pixels(t)))
    assert(frames.pop().equals(frames[2]),'rewind changed the figure')
    assert(frames[4].equals(frames[5]),'the grains never came to rest')
    return frames
  }finally{await v.free()}
}
try{
  const {errors}=await chip()
  const quiet=await scan(0),pulsed=await scan(1.7)
  const diff=quiet.map((f,i)=>delta(f,pulsed[i]))
  const area=quiet.map(coverage)
  console.log('GPU nodal plate areas',area,'pulse delta',diff)
  assert.deepEqual(diff.slice(0,2),[0,0])
  assert(diff[2]>500&&diff[3]>500)
  assert.deepEqual(diff.slice(4),[0,0])
  assert(area[4]>500&&area[4]<area[0]*.85)
  assert.deepEqual(errors,[])
}finally{closeChip()}
