// Isolate the material in space and time. No scene files or music needed.
import assert from 'node:assert/strict'
import {chip,envOf,closeChip} from '../../engine/video.js'
import {openStage} from '../../engine/core/stage.js'

const W=408,H=480,count=32768
const env={...envOf('.'),build:{async cloud(){
  const data=new Float32Array(count*12)
  for(let i=0;i<count;i++){
    const x=(i>=count/2?318:-212)+(i%128-64)*1.48
    const y=(((i>>7)%128)-64)*.68
    data.set([x,y,180,1,0,0,1,0,.24,.42,.71,0],i*12)
  }
  return data
}}}
const camera={turn:0,tilt:0,lens:1350,distance:1770}
const doc={size:[W,H],pointFilter:'quadratic',pointOrder:'balanced',staticGrain:true,fps:30,shutter:0,hold:0,duration:6}
const light={glow:0,whiteGlow:0}
async function scan(world,set,times){
  const v=await openStage({...doc,acts:[{world,set,camera,light}]},env)
  try{
    const frames=[]
    for(const t of times)frames.push(Buffer.from(await v.pixels(t)))
    for(const i of [1,times.length-1,0,2])assert(frames[i].equals(Buffer.from(await v.pixels(times[i]))))
    return frames
  }finally{await v.free()}
}
function change(a,b){
  let total=0,right=0,above=0
  for(let i=0;i<a.length;i+=4){
    const pixel=i>>2
    const n=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])
    if(pixel%W>=W/2)right+=n
    if(pixel<W*(H/2-24))above+=n
    total+=n
  }
  return {total,right,above}
}
function lower(a){
  // The roof is far above the screen centre. Every original stream
  // hits it. Only runoff can illuminate the bottom half.
  let lit=0
  for(let i=W*H*2;i<a.length;i+=4)if(Math.max(a[i],a[i+1],a[i+2])>30)lit++
  return lit
}
async function roof(roofDepth){
  const set={width:240,depth:200,wind:0,windZ:0,floorY:-320,roofY:260,roofRadius:230,
    roofDepth,height:1000,gravity:1200,intensity:1,drops:800,seed:170}
  const times=[.57,.96,1.327,2.1,3.8,5.55]
  const a=await scan('rain',set,times),b=await scan('rain',{...set,runoff:900},times)
  const base=a.map(lower),flow=b.map(lower)
  console.log('GPU runoff',JSON.stringify({roofDepth,base,flow}))
  assert.equal(Math.max(...base),0)
  assert(Math.min(...flow)>8)
}
async function surface(){
  const source={center:[-212,0,180],radius:398,speed:390,from:.25,rise:.36,hold:.55,
    cooldown:1.28,attenuation:.74,phaseChange:true}
  const sample=(wet,vapor,heat=1)=>scan('model',{scene:'patches',count,dust:0,spin:0,
    wet,heat,heatSource:{...source,vapor}},[.3,.71,1.65,2,2.5,5])
  const base=await sample(1,0),wet=await sample(1,.22)
  const diff=wet.map((im,i)=>change(im,base[i]))
  console.log('GPU vapor',JSON.stringify(diff))
  assert(diff.every(q=>q.right===0))
  assert.equal(diff[0].total+diff[1].total+diff.at(-1).total,0)
  assert(diff[2].total>1000&&diff[3].above>100)
  for(const [water,level] of [[0,1],[1,.31]]){
    const a=await sample(water,0,level),b=await sample(water,.22,level)
    assert(a.every((im,i)=>im.equals(b[i])))
  }
}
try{
  const {errors}=await chip()
  await roof(0)
  await roof(190)
  await surface()
  assert.deepEqual(errors,[])
}finally{closeChip()}
