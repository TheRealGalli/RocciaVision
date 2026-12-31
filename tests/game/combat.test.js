import test from 'node:test'
import assert from 'node:assert/strict'
import {createCombat, createWeapon} from '../../engine/game/combat.js'

const shot={owner:1,origin:[0,0,0],direction:[0,0,-1],damage:5,range:20}
const actor=(id,distance,health=20)=>({id,center:[0,0,-distance],health,radius:1})
const wall=(id,z)=>({id,min:[-1,-1,-z-.01],max:[1,1,-z]})
function near(actual,expected,eps=1e-8) {
  assert.ok(Math.abs(actual-expected)<eps,actual+' != '+expected)
}

test('hitscan respects walls and ties, ignores owner, snapshots normalized vectors',()=>{
  const c=createCombat(),self=actor(1,0), a=actor(2,5), b=actor(3,5)
  const origin=[0,0,0], direction=[0,0,-18]
  c.fire({...shot,origin,direction})
  origin[2]=6; direction[2]=1
  const [block]=c.step(.02,[a,self,b],[wall(4,4),wall(3,4)])
  assert.equal(block.type,'block')
  assert.equal(block.box,3)
  assert.deepEqual(block.normal,[0,0,1])
  assert.deepEqual(block.point,[0,0,-4])
  c.fire(shot)
  const [hit]=c.step(.1,[self,b,a])
  assert.equal(hit.target,2)
  assert.equal(hit.time,0)
  assert.equal(a.health,15)
  assert.equal(self.health,20)
  assert.equal(b.health,20)
})

test('crossing projectiles test both moving bodies only during active interval',()=>{
  const c=createCombat(), dt=.01
  const t={...actor(2,5),center:[5,0,-5],previousCenter:[-5,0,-5],radius:.05}
  c.fire({...shot,speed:1000})
  c.fire({...shot,speed:1000,range:3})
  c.fire({...shot,speed:1000,delay:.005})
  c.fire(shot)
  const events=c.step(dt,[t])
  assert.deepEqual(events.map(e=>e.type),['expire','expire','hit'])
  near(events[2].time,dt*(.5-.05/Math.sqrt(200)))
  near(events[2].normal[0],Math.SQRT1_2)
  assert.equal(c.count,1)
  const live=[]
  c.forEachShot((id,p)=>live.push([id,p[2]]))
  assert.deepEqual(live,[[3,-5]])
})

test('earlier lethal shots unblock later trajectories, including other parts',()=>{
  const c=createCombat(), front=actor(2,4,5), rear=actor(3,8)
  const slow=c.fire({...shot,speed:10})
  const fast=c.fire({...shot,speed:100})
  const events=c.step(1,[front,rear])
  assert.deepEqual(events.map(e=>[e.type,e.shot,e.target]),[
    ['hit',fast,2],['kill',fast,2],['hit',slow,3]
  ])
  near(events[2].time,.7)
  assert.equal(rear.health,15)
  front.health=12
  front.parts=[{id:7,center:[0,0,-4],radius:.5,health:2,multiplier:.5},
               {id:8,center:[0,0,-6],radius:.5,multiplier:3}]
  c.fire(shot); c.fire(shot)
  const parts=c.step(.1,[front])
  assert.deepEqual(parts.map(e=>[e.type,e.part]),[['hit',7],['break',7],['hit',8],['kill',8]])
  assert.equal(front.parts[0].health,0)
  assert.equal(parts[0].damage,2.5)
  assert.equal(parts[2].damage,9.5)
  assert.equal(front.health,0)
})

test('range, starting inside, tangents, rounded box edges and axis-parallel misses',()=>{
  const c=createCombat(), b=wall(2,4)
  const cast=(params,targets=[],boxes=[b])=>{
    c.fire({...shot,...params})
    return c.step(.1,targets,boxes)[0]
  }
  assert.equal(cast({origin:[1.4,1.4,0],radius:.5}).type,'expire')
  const h=cast({origin:[1.3,0,0],radius:.5})
  assert.equal(h.type,'block')
  near(h.normal[0],.6)
  near(h.normal[2],.8)
  near(h.point[2],-4)
  near(h.point[0],1)
  assert.equal(cast({origin:[1.01,0,0]}).type,'expire')
  assert.equal(cast({origin:[0,0,-4.005]}).type,'block')
  assert.equal(cast({origin:[1,0,0]},[actor(2,3)],[]).type,'hit')
  assert.equal(cast({range:4},[actor(2,5)],[]).type,'hit')
  assert.equal(cast({range:3.999},[actor(2,5)],[]).type,'expire')
  assert.equal(cast({},[actor(2,0)],[]).type,'hit')
})

test('pool saturation, reuse, reset, invalid data and delays',()=>{
  const c=createCombat({capacity:1})
  assert.throws(()=>c.fire({...shot,direction:[0,0,0]}))
  assert.throws(()=>c.fire({...shot,speed:NaN}))
  assert.throws(()=>c.step(0))
  assert.equal(c.fire({...shot,delay:.02,speed:1}),1)
  assert.equal(c.fire(shot),0)
  assert.deepEqual(c.step(.01),[])
  c.forEachShot(()=>assert.fail())
  assert.equal(c.step(.01).length,0)
  const [expire]=c.step(20)
  assert.equal(expire.type,'expire')
  assert.equal(expire.time,20)
  assert.equal(c.fire(shot),2)
  c.reset()
  assert.equal(c.count,0)
  assert.equal(c.fire(shot),1)
  assert.equal(c.step(1,[actor(3,2)])[0].type,'hit')
})

test('shot cadence remains stable with reloads across tick rates',()=>{
  function run(hz) {
    const w=createWeapon({interval:.075,magazine:5,reload:.45})
    const times=[]
    for (let i=0;i<hz*3;i++) {
      w.step(1/hz,{trigger:true},delay=>times.push(Math.round(1e6*(i/hz+delay))))
    }
    return times
  }
  const times=run(120)
  assert.equal(times.length,20)
  assert.deepEqual(times.slice(0,6),[0,75000,150000,225000,300000,750000])
  for (const hz of [1,30,60,144,240]) assert.deepEqual(run(hz),times)
})

test('manual reload, reject on overflow, single press and sub-tick travel',()=>{
  const w=createWeapon({automatic:false,magazine:3,interval:.1,reload:.5})
  assert.equal(w.step(.2,{trigger:true},()=>0),0)
  assert.equal(w.ammo,3)
  w.reset()
  assert.equal(w.step(.3,{trigger:true},()=>true),1)
  assert.equal(w.step(.2,{trigger:true},()=>true),0)
  w.step(.25,{reload:true},()=>true)
  near(w.reloading,.25)
  w.step(.25,{},()=>true)
  assert.equal(w.ammo,3)
  const auto=createWeapon({interval:.05})
  const c=createCombat()
  auto.step(.1,{trigger:true},delay=>c.fire({...shot,speed:100,delay}))
  const hits=c.step(.1,[actor(3,5)])
  near(hits[0].time,.04)
  near(hits[1].time,.09)
})

test('moving sphere hierarchy agrees with independent quadratic search for 512 shots',()=>{
  let seed=812
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const randomPoint=()=>[rand()*16-8,rand()*16-8,rand()*16-8]
  const targets=Array.from({length:96},(_,i)=>({
    id:i+2,center:randomPoint(),previousCenter:randomPoint(),radius:rand()+.1,health:1e6
  }))
  const c=createCombat(), expected=new Map()
  for (let i=0;i<512;i++) {
    const origin=randomPoint(), d=randomPoint(), speed=Math.hypot(...d), radius=rand()*.1
    const id=c.fire({...shot,origin,direction:d,speed,radius,range:100})
    let best=1, winner=null
    for (const target of targets) {
      let a=0,b=0,c=-((radius+target.radius)**2)
      for (let k=0;k<3;k++) {
        const dp=origin[k]-target.previousCenter[k]
        const dv=d[k]-target.center[k]+target.previousCenter[k]
        a+=dv*dv; b+=dp*dv; c+=dp*dp
      }
      const t=c<=0?0:(-b-Math.sqrt(b*b-a*c))/a
      if (t>=0 && t<=best) { best=t; winner=target.id }
    }
    if (winner!==null) expected.set(id,[winner,best])
  }
  const events=c.step(1,targets)
  assert.equal(events.length,expected.size)
  assert.ok(events.length>50)
  for (const event of events) {
    const [target,time]=expected.get(event.shot)
    assert.equal(event.target,target)
    near(event.time,time)
  }
})

test('flush cover wins across distances, exact range expires on the same tick at every rate',()=>{
  const c=createCombat()
  for (let z=1;z<100;z++) {
    c.fire({...shot,range:100})
    const [e]=c.step(.01,[actor(2,z+1)],[wall(3,z)])
    assert.equal(e.type,'block')
  }
  for (const hz of [30,60,120,240]) {
    c.fire({...shot,speed:1,range:1})
    c.fire({...shot,speed:1,range:1,origin:[3,0,0]})
    for (let i=1;i<hz;i++) assert.deepEqual(c.step(1/hz),[])
    const events=c.step(1/hz,[actor(2,2)])
    assert.deepEqual(events.map(e=>e.type),['hit','expire'])
    near(events[0].time,1/hz)
    assert.equal(c.count,0)
  }
})

test('oblique sweeps against rounded cover agree with a convex distance oracle',()=>{
  let seed=1
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const point=()=>[rand()*4-2,rand()*4-2,rand()*4-2]
  const c=createCombat(), b={id:2,min:[-.3,-.25,-.2],max:[.3,.25,.2]}
  for (let i=0;i<384;i++) {
    const p=point(), q=point(), r=rand()*.5
    const d=q.map((v,k)=>v-p[k]), speed=Math.hypot(...d)
    const gap=t=>p.reduce((sum,v,k)=>sum+
      Math.max(0,b.min[k]-v-t*d[k],v+t*d[k]-b.max[k])**2,-r*r)
    // Ternary search for minimum. On the nonincreasing side seek first
    // contact independently of the face transition code in the solver.
    let low=0,high=1
    for (let j=0;j<70;j++) {
      const left=low+(high-low)/3,right=high-(high-low)/3
      if (gap(left)<gap(right)) high=right
      else low=left
    }
    const hit=gap(high)<0
    if (hit) {
      low=0
      for (let j=0;j<50;j++) {
        const mid=(low+high)/2
        if (gap(mid)>0) low=mid
        else high=mid
      }
    }
    c.fire({...shot,origin:p,direction:d,radius:r,range:speed,speed})
    const [e]=c.step(1,[],[b])
    assert.equal(e.type,hit?'block':'expire')
    if (hit) near(e.time,high)
  }
})

test('compound parts leave openings and never expose sphere on ordinary impacts',()=>{
  const c=createCombat()
  const rim={id:6,center:[0,0,-3],radius:2,spheres:[
    {center:[-1,0,-3],radius:.5},{center:[1,0,-3],radius:.5}
  ]}
  const core={id:7,center:[0,0,-6],radius:.5}
  const a={...actor(2,3),parts:[rim,core]}
  c.fire(shot)
  c.fire({...shot,origin:[1,0,0]})
  const [through,edge]=c.step(.02,[a])
  assert.equal(through.part,7)
  assert.ok(!Object.hasOwn(through,'sphere'))
  assert.equal(edge.part,6)
  assert.equal(edge.sphere,1)
  near(edge.point[2],-2.5)
  c.fire(shot)
  const [body]=c.step(.02,[actor(3,3)])
  assert.ok(!Object.hasOwn(body,'sphere'))
})

test('compound BVH breaks ties by sphere index and applies shared damage once',()=>{
  const c=createCombat()
  // The first two spheres are equidistant on opposite sides of the ray.
  const spheres=Array.from({length:64},(_,i)=>({
    center:[(i%2?-1:1)*(i<2?.6:i),0,-5],radius:1
  }))
  const part={id:12,spheres,health:10,multiplier:2}
  const a={id:2,health:10,parts:[part]}
  c.fire(shot)
  const events=c.step(.01,[a],Array.from({length:16},(_,i)=>wall(100+i,12+i)))
  assert.deepEqual(events.map(e=>[e.type,e.sphere,e.part]),[
    ['hit',0,12],['break',0,12],['kill',0,12]
  ])
  assert.equal(events[0].damage,10)
  near(events[0].normal[0],-.6)
  near(events[0].normal[2],.8)
  near(events[0].point[2],-4.2)
  assert.equal(part.health,0)
  assert.equal(a.health,0)
})

test('breaking one compound primitive invalidates queued hits on its siblings',()=>{
  const c=createCombat()
  const rim={id:5,health:5,spheres:[
    {center:[-1,0,-4],radius:.25},{center:[1,0,-4],radius:.25}
  ]}
  const core={id:7,center:[1,0,-8],radius:.5}
  const a={id:2,health:20,parts:[rim,core]}
  const slow=c.fire({...shot,speed:10,origin:[1,0,0]})
  const fast=c.fire({...shot,speed:100,origin:[-1,0,0]})
  const events=c.step(1,[a])
  assert.deepEqual(events.map(e=>[e.shot,e.type,e.part,e.sphere]),[
    [fast,'hit',5,0],[fast,'break',5,0],[slow,'hit',7,undefined]
  ])
  near(events[2].time,.75)
  assert.equal(rim.health,0)
  assert.equal(a.health,10)
})

test('compound swept bounds and contact normal follow the moving primitive',()=>{
  const c=createCombat()
  const spheres=Array.from({length:20},(_,i)=>({center:[i+6,0,-5],radius:.25}))
  spheres[15]={center:[5,0,-5],previousCenter:[-5,0,-5],radius:.25}
  const a={id:2,health:20,parts:[{id:7,spheres}]}
  c.fire({...shot,speed:1000,radius:.1})
  c.fire(shot)
  const [miss,hit]=c.step(.01,[a])
  assert.equal(miss.type,'expire')
  assert.equal(hit.sphere,15)
  near(hit.time,.01*(.5-.35/Math.sqrt(200)))
  near(hit.normal[0],Math.SQRT1_2)
  near(hit.normal[2],Math.SQRT1_2)
  near(hit.point[0],-.1*Math.SQRT1_2)
  near(hit.point[2],-5+.25*Math.SQRT1_2)
})

test('compound input accepts 1..64 valid spheres, invalid lists fail before damage',()=>{
  const c=createCombat(), part={id:9}, a={id:2,health:20,parts:[part]}
  c.fire(shot)
  for (const bad of [null,{},[],Array(65),Array(2),[null],[{center:[1,2],radius:1}],
                     [{center:[0,0,0],radius:-1}],[{center:[0,0,0],radius:1,previousCenter:[NaN,0,0]}]]) {
    part.spheres=bad
    assert.throws(()=>c.step(.01,[a]),/sphere/)
    assert.equal(a.health,20)
  }
  part.spheres=[{center:[0,0,-4],radius:1}]
  assert.equal(c.step(.01,[a])[0].sphere,0)
})

test('grouped swept extents agree with independent leaves over moving and delayed shots',()=>{
  let seed=601
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const point=()=>[rand()*14-7,rand()*8-4,-rand()*14-3]
  const targets=Array.from({length:20},(_,i)=>({id:i+2,health:1e6,
    parts:Array.from({length:3},(_,id)=>{
      const base=point()
      return {id,spheres:Array.from({length:1+((i*3+id)*17)%64},()=>{
        const center=base.map(x=>x+rand()*1.5-.75)
        return {center,previousCenter:center.map(x=>x+rand()*1.25-.625),radius:.03+rand()*.28}
      })}
    })
  }))
  const flat=targets.map(a=>({...a,parts:a.parts.flatMap(p=>p.spheres.map((q,j)=>({...q,id:64*p.id+j})))}))
  const grouped=createCombat(),each=createCombat()
  for(let i=0;i<512;i++){
    const origin=point(),direction=point().map((x,k)=>x-origin[k])
    const data={...shot,origin,direction,delay:rand()*.25,radius:rand()*.2,speed:i%3===0?0:rand()*25}
    grouped.fire(data);each.fire(data)
  }
  let hits=0
  for(let step=0;step<4;step++){
    const a=grouped.step(.5,targets),b=each.step(.5,flat)
    for(const e of a)if(e.type==='hit'){
      hits++
      e.part=e.part*64+e.sphere
      delete e.sphere
    }
    assert.deepEqual(a,b)
    targets.reverse()
  }
  assert.ok(hits>150)
})
