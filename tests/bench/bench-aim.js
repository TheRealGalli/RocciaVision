// Fixed 120 Hz perception only. Keep the target beyond weapon range so
// every observer has to reacquire every tick. No projects or media IO.
import assert from 'node:assert/strict'
import {createBrain,createSightBounds} from '../../engine/game/brain.js'
import {distribution} from '../../engine/game/clock.js'

const dt=1/120
const actor=(id,x,z)=>({id,center:[x,.9,z],height:1.8,radius:.32,health:100})
const large=process.argv.includes('--limit')
const count=large?16384:1024
const observers=32
const memory=process.argv.includes('--memory')
const exact=process.argv.includes('--exact')
const modes=['turn','slit','outside','equal','shuffle']
const measure=createSightBounds()
const target=actor(0,0,-12)
target.parts=Array.from({length:count/64},(_,i)=>({id:count-i,
  spheres:Array.from({length:64},()=>({center:[0,0,0],radius:.05}))}))
const screen={min:[-10,-2,-6.02],max:[10,.9,-6]}
const slit=[{min:[-10,-2,-6.02],max:[-.012,4,-6]},{min:[.012,-2,-6.02],max:[10,4,-6]}]
function permute(i,tick){
  // A bijection of a power-of-two set. Every pose has the same centres,
  // with an unrelated ordering that destroys the previous spatial groups.
  let k=(i+tick*293)&(count-1)
  k=Math.imul(k^(k>>>7),40503)&(count-1)
  k=Math.imul(k^(k>>>5),29711)&(count-1)
  return k^(k>>>7)
}
function pose(mode,tick){
  const c=Math.cos(tick*.04),s=Math.sin(tick*.04)
  let i=0
  for(const part of target.parts)for(const shape of part.spheres){
    const row=mode==='equal'?0:mode==='shuffle'?permute(i,tick):i
    const x=(row%32-15.5)*.045,y=((row>>5)%32-15.5)*.045,z=(row>>10)*.027
    const p=shape.center
    p[0]=x*c+z*s
    p[1]=.9+y
    p[2]=-12+x*s-z*c
    shape.radius=mode==='equal'?.05:.05+row%5*.0001
    i++
  }
  screen.min[1]=tick%2?.9:-2
  screen.max[1]=tick%2?4:.9
}
function run(mode,n){
  const boxes=mode==='slit'?slit:mode==='turn'||mode==='shuffle'?[screen]:[]
  const settings={aimParts:true,range:4,sight:24,...(mode==='outside'?{yaw:Math.PI,fov:1}:{})}
  const group=Array.from({length:observers},(_,i)=>({
    self:actor(i+1,(i%8-3.5)*.4,Math.floor(i/8)),indexed:createBrain(settings),plain:createBrain(settings)}))
  const output=[],times=[]
  let visible=0
  for(let tick=0;tick<n;tick++){
    pose(mode,tick)
    const start=performance.now()
    const bounds=measure(target.parts)
    for(let i=0;i<observers;i++){
      const a=group[i]
      output[i]=a.indexed.step(dt,a.self,target,boxes,[],undefined,undefined,undefined,bounds)
    }
    const elapsed=performance.now()-start
    if(tick>=8)times.push(elapsed)
    // Keep an independent unaccelerated observer on every pose. Shorter
    // configurations can afford to check all 32 on every step.
    for(let i=0;i<(exact||!large&&!memory?observers:1);i++){
      const a=group[i]
      assert.deepEqual(output[i],a.plain.step(dt,a.self,target,boxes),mode+' '+tick+' '+i)
    }
    for(const result of output)if(result.visible)visible++
  }
  return {mode,count,observers,visible,ms:distribution(times)}
}
for(const mode of modes)console.log(JSON.stringify(run(mode,large?32:48)))
if(memory){
  assert.ok(global.gc,'run with --expose-gc')
  function read(){
    global.gc()
    const {heapUsed,rss,arrayBuffers}=process.memoryUsage()
    return {heapUsed,rss,arrayBuffers}
  }
  run('turn',80)
  const before=read(),result=run('turn',1000),after=read()
  assert.ok(after.arrayBuffers-before.arrayBuffers<1024*1024&&after.heapUsed-before.heapUsed<4*1024*1024)
  console.log(JSON.stringify({...result,before,after}))
}
