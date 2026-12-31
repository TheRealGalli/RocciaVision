// Compare identical moving streams. Only the pool's response to the
// injected pulse changes. Neither the jet nor any independent drops may
// leak the accent to the plane before the centreline arrival.
import assert from 'node:assert/strict'
import {chip,envOf,closeChip} from '../../engine/video.js'
import {openStage} from '../../engine/core/stage.js'
import {jetBounds} from '../../engine/core/worlds/jet.js'

const env=envOf('.')
const values=Array.from({length:361},(_,i)=>+(i>=60&&i<=75))
const music={bpm:80,timing:{signals:{scoreDrums:{fps:60,values}}},worldTracks:{kick:'scoreDrums'}}
const delta=(a,b)=>a.reduce((s,n,i)=>s+Math.abs(n-b[i]),0)
async function run(accent,slow){
  const world=[
    {name:'jet',share:.51,set:{pulse:1.75,track:0}},
    {name:'ripples',share:.49,set:{jetLink:1,sources:1,floorY:-268,accent,wavelength:125,waveSpeed:520}}
  ]
  const doc={size:[288,320],fps:30,hold:0,duration:5,staticGrain:true,pointOrder:'balanced',music,
    acts:[{world,camera:{tilt:31,turn:25,lens:1350,distance:2080},
      ...(slow?{slowMotion:{rate:.32,at:.48,before:1.15,after:1.15}}:{})}]}
  const v=await openStage(doc,env)
  try{
    const times=[.9,1.18,1+jetBounds().contactTime-.19,2.4,2.63,2.88,4.7,2.4]
    const frames=[]
    for(const t of times)frames.push(Buffer.from(await v.pixels(t)))
    assert(frames.pop().equals(frames[3]),'a seek changed the pressure field')
    return frames
  }finally{await v.free()}
}
try{
  const {errors}=await chip()
  for(const slow of [false,true]){
    const plain=await run(0,slow),live=await run(1.6,slow)
    const changes=plain.map((f,i)=>delta(f,live[i]))
    assert.deepEqual(changes.slice(0,3),[0,0,0],'premature wave')
    assert(changes[3]>500&&changes[4]>500,'missing wave')
    assert.equal(changes.at(-1),0,'forcing exceeded its radius')
    console.log('GPU jet, slow motion',slow,changes)
  }
  assert.deepEqual(errors,[])
}finally{closeChip()}
