// CPU stress only. Repeatable XY and XYZ movement, no AI, graphics or assets.
// Timed samples include movement, contacts and post-contact pose updates.
// Correctness checks and velocity generation run outside the timed interval.
import {createWorld} from '../../engine/game/world.js'
import {distribution} from '../../engine/game/clock.js'
import assert from 'node:assert/strict'

const count=128,dt=1/120
for(const dimension of [2,3]){
  const xy=dimension===2
  const actors=Array.from({length:count},(_,i)=>({
    position:[(xy?i-63.5:i%16-7.5)*.8,0,xy?0:((i>>4)-3.5)*.8],
    motor:{braking:0,acceleration:0}
  }))
  const edge=xy?52:7
  const boxes=[{min:[-60,-1,-10],max:[60,0,10]}]
  for(const s of [-1,1]){
    boxes.push({min:[s*edge-.005,0,-6],max:[s*edge+.005,5,6]})
    if(!xy)boxes.push({min:[-8,0,s*4-.005],max:[8,5,s*4+.005]})
  }
  const w=createWorld({dimension,bodyContacts:true,boxes,player:actors[0],actors:actors.slice(1)})
  const time=[],clips=[],pairs=[],passes=[]
  let totalClips=0
  for(let i=0;i<360;i++){
    for(const a of w.actors){
      const k=a.id
      a.velocity[0]=(i%40===0?180:12)*Math.sin(7*k+i*.11)
      if(!xy)a.velocity[2]=(i%30===0?160:10)*Math.cos(3*k-i*.16)
    }
    const start=performance.now()
    w.advance(dt)
    const elapsed=performance.now()-start
    if(i>=60){
      time.push(elapsed)
      clips.push(w.contacts.clips);pairs.push(w.contacts.pairs);passes.push(w.contacts.passes)
      totalClips+=w.contacts.clips
    }
    for(const a of w.actors){
      const p=a.center,u=a.previousCenter
      assert.ok(Math.abs(p[0])<=edge-.325+1e-7&&Math.abs(p[2])<=3.675+1e-7)
      for(let j=0;j<a.id;j++){
        const b=w.actors[j],q=b.center,v=b.previousCenter
        // Check the open interval of times where both projected distances
        // are below the combined half-width, independently of the solver.
        let lo=0,hi=1
        for(let k=0;k<dimension;k+=2){
          const x=u[k]-v[k],dx=p[k]-q[k]-x
          const gap=.64-1e-7
          if(Math.abs(dx)<1e-12){
            if(Math.abs(x)>=gap){hi=-1;break}
          }else{
            const mid=-x/dx,half=gap/Math.abs(dx)
            lo=Math.max(lo,mid-half);hi=Math.min(hi,mid+half)
          }
        }
        if(lo<hi)throw Error('actors cross: '+JSON.stringify({dimension,i,a:a.id,b:b.id,u,v,p,q,lo,hi}))
      }
    }
  }
  console.log(JSON.stringify({dimension,count,totalClips,limited:w.contacts.limited,tickMs:distribution(time),
    clips:distribution(clips),pairs:distribution(pairs),passes:distribution(passes)}))
}

// Crowds on a stairway, mixed radii, acceleration reversals on both axes.
// Validate the actual endpoints independently of motor support flags.
if(process.argv.includes('--stairs')){
  let seed=11223344
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const elements=[{id:'floor',center:[0,-.1,0],dimensions:[100,.2,100]},
    {id:'flight',center:[1.92,1.2,0],dimensions:[3.84,2.4,6],stairs:{count:12}},
    {id:'top',center:[7.84,2.3,0],dimensions:[8,.2,6]}]
  for(const hz of [30,60,120,240]){
   const actors=Array.from({length:48},(_,i)=>{const x=(i%8)*1.12-2,r=.17+rand()*.16
     return {position:[x,Math.min(12,Math.max(0,Math.ceil((x+r)/.32)))*.2,(Math.floor(i/8)-2.5)*.8],motor:{braking:0,acceleration:0,radius:r}}})
   const w=createWorld({clock:{hz},bodyContacts:true,elements,player:actors[0],actors:actors.slice(1)})
   let clips=0,steps=0,stuck=0
   for(let i=0;i<420;i++){
    for(const a of w.actors){
      const p=a.motor.position
      a.velocity[0]=p[0]<-2?6:p[0]>7?-6:(3+rand()*12)*Math.sign(Math.cos(i*.05+a.id*2.9))
      a.velocity[2]=p[2]<-2?3:p[2]>2?-3:(rand()-.5)*8
    }
    w.advance(1/hz)
    clips+=w.contacts.clips
    for(const a of w.actors){
      const p=a.motor.position,r=a.motor.radius,h=a.height
      if(a.motor.stepped)steps++
      if(a.motor.stuck)stuck++
      for(const box of w.boxes)if(p[0]+r>box.min[0]+1e-7&&p[0]-r<box.max[0]-1e-7&&p[1]+h>box.min[1]+1e-7&&p[1]<box.max[1]-1e-7&&p[2]+r>box.min[2]+1e-7&&p[2]-r<box.max[2]-1e-7)throw Error(JSON.stringify({hz,i,actor:a.id,p,r,box}))
      for(let j=0;j<a.id;j++){
        const b=w.actors[j],q=b.motor.position,s=r+b.motor.radius-1e-7
        if(Math.abs(p[0]-q[0])<s&&Math.abs(p[2]-q[2])<s&&p[1]+h>q[1]+1e-7&&p[1]<q[1]+b.height-1e-7)throw Error(JSON.stringify({i,hz,a:a.id,b:b.id,p,q}))
      }
    }
   }
   assert.equal(stuck,0)
   assert.equal(w.contacts.limited,0)
   console.log(JSON.stringify({hz,clips,steps,stuck,limited:w.contacts.limited}))
  }
}
