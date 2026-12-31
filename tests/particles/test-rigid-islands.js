// Four material cells, two independent interfaces after a central impact.
// The only solver API exercised here is createBreakWorld.
import assert from 'node:assert/strict'
import {createBreakWorld} from '../../engine/core/rigid-break.js'

const near=(a,b)=>assert(Math.abs(a-b)<1e-12,a+' != '+b)
const sphere=(x,y,v)=>({radius:.06,position:[x,y,0],velocity:[v,0,0]})
function make(first,second,options={}){
 const parent={size:[1,1,1],position:[0,0,0],mass:4}
 const bodies=[first,parent]
 if(second)bodies.push(second)
 bodies.push(sphere(.58,0,-1))
 const recipe={hz:100,gravity:[0,0,0],floor:null,bodies,...options}
 return createBreakWorld(recipe,{body:1,mode:'groups',accumulate:true,progressive:true,firstPart:20,
   cuts:[[],[.2,.5,.8],[]],energyPerArea:.3,bonds:{radius:.025,detail:true}})
}
const central=[[20,21],[22,23]],complete=[[20],[21],[22],[23]]
const fragment=i=>'fragment-'+i
const ids=[0,fragment(20),2,3,fragment(21),fragment(22),fragment(23)]
const sum=values=>values.reduce((a,b)=>a+b,0)
function sequential(sign){
 const w=make(sphere(-.85,.38*sign,2),sphere(-.73,-.16*sign,2.5))
 const hit=sign>0?0:2,other=2-hit
 const middle=sign>0?[[20],[21],[22,23]]:[[20,21],[22],[23]]
 const trigger=[1,fragment(sign>0?21:22),fragment(sign>0?23:20)]
 let prior,internal=0
 for(let tick=1;tick<=18;tick++){
   w.step()
   const {bonds,absorbed,remaining,hits}=w.damage
   const used=bonds.faces.map(f=>f.absorbed)
   for(const [i,f] of bonds.faces.entries()){
     assert.deepEqual([f.a,f.b,f.axis],[20+i,21+i,'Y'])
     near(f.capacity,.3)
     assert(f.absorbed>=0&&f.absorbed<=f.capacity)
   }
   near(sum(used),absorbed)
   near(absorbed+remaining,.9)
   assert.deepEqual(w.bodies.map(b=>b.id),ids)
   assert.deepEqual(w.fragments.map(c=>[c.id,c.firstPart]),complete.map(([p])=>[fragment(p),p]))
   for(const e of w.events){
     if(tick>2)assert(ids.includes(e.a)&&ids.includes(e.b))
     if(typeof e.a==='string'&&typeof e.b==='string')internal++
   }
   const index=[2,7,14].indexOf(tick)
   if(index<0){
     if(prior)assert.deepEqual(used,prior)
   }else{
     const b=w.breaks[index]
     assert.equal(b.tick,tick)
     assert.equal(b.body,trigger[index]);assert.equal(b.on,[3,2,0][index])
     assert.equal(b.separationEnergy,0)
     assert.deepEqual(b.groups,[central,middle,complete][index])
     assert.deepEqual(bonds.groups,b.groups)
     const e=w.events.find(e=>e.a===b.body&&e.b===b.on||e.b===b.body&&e.a===b.on)
     assert(e)
     near(e.time,b.time);near(e.impulse,b.impulse)
     if(index===0){
       near(used[1],.3);near(used[0],.0375);near(used[2],.0375)
     }else{
       const local=index===1?hit:other
       assert(b.energy>b.remainingBefore) // even enough to exhaust both islands
       near(b.absorbed,.3-prior[local])
       near(used[local],.3)
       assert.equal(used[2-local],prior[2-local])
       near(b.remainingBefore-b.absorbed,remaining)
     }
   }
   assert.equal(hits,w.breaks.length)
   prior=used
 }
 assert(internal>0)
 assert.equal(w.breaks.length,3)
 assert.equal(w.damage.remaining,0)
 assert.deepEqual(w.breaks[0].groups,central)
 assert.deepEqual(w.breaks[1].groups,middle)
 return w.breaks.map(b=>({tick:b.tick,body:b.body,on:b.on,energy:b.energy}))
}

// Swap only array order, keeping the IDs and the physical scene fixed.
// Both islands receive the same external impulse on tick seven.
function simultaneous(reverse){
 const north={...sphere(-.73,.16,2.5),id:'north'}
 const south={...sphere(-.73,-.16,2.5),id:'south'}
 const w=reverse?make(south,north):make(north,south)
 for(let i=0;i<7;i++)w.step()
 assert.deepEqual(w.breaks[0].groups,central)
 const contacts=['north','south'].map(id=>w.events.find(e=>e.a===id||e.b===id))
 const [n,s]=contacts
 assert(n&&s)
 assert([n.a,n.b].includes(fragment(22)))
 assert([s.a,s.b].includes(fragment(21)))
 near(n.speed,s.speed);near(n.impulse,s.impulse)
 assert.equal(w.damage.hits,3)
 assert.equal(w.damage.remaining,0)
 assert.deepEqual(w.damage.bonds.groups,complete)
 assert.deepEqual(w.breaks.map(b=>[b.tick,b.body,b.on]),[
   [2,1,3],[7,fragment(21),'south'],[7,fragment(22),'north']
 ])
 assert.deepEqual(w.breaks[1].groups,[[20],[21],[22,23]])
 assert.deepEqual(w.breaks[2].groups,complete)
 near(s.time,n.time)
 for(const [i,e] of [s,n].entries()){
   const b=w.breaks[i+1]
   near(b.time,e.time);near(b.impulse,e.impulse)
   near(b.remainingBefore,(2-i)*.2625);near(b.absorbed,.2625)
   assert.equal(b.separationEnergy,0)
 }
 const used=w.damage.bonds.faces.map(f=>f.absorbed)
 used.forEach(v=>near(v,.3))
 return {impulse:n.impulse,used}
}

// The same support receives reactions on both islands. Only a gap before
// the split makes them new blows. One iteration keeps reactions observable.
function support(gap){
 const foot={id:'foot',size:[.2,1.2,1.2],fixed:true,position:[-.6-gap,0,0],restitution:0}
 const w=make(foot,null,{iterations:1,minImpactSpeed:1e-9})
 w.step();w.step()
 assert.deepEqual(w.breaks[0].groups,central)
 assert.equal(w.damage.hits,1)
 near(w.damage.absorbed,.375)
 const used=()=>w.damage.bonds.faces.map(f=>f.absorbed)
 const initial=used()
 let after
 for(let tick=3;tick<=5;tick++){
   w.step()
   assert.equal(w.events.length,2)
   const reactions=w.events.map(e=>{
     assert.equal(e.a,'foot')
     assert(e.speed>0&&e.impulse>0)
     return e.b
   })
   for(const island of central)assert(island.some(id=>reactions.includes(fragment(id))))
   assert.equal(w.breaks.length,1)
   assert.equal(w.damage.hits,gap?3:1)
   const now=used()
   if(!gap)assert.deepEqual(now,initial)
   else{
     assert(now[0]>initial[0]&&now[2]>initial[2])
     assert.equal(now[1],initial[1])
   }
   if(after)assert.deepEqual(now,after)
   after=now
   near(sum(now),w.damage.absorbed)
 }
 return w.damage.absorbed
}

const a=simultaneous(false),b=simultaneous(true)
near(a.impulse,b.impulse)
assert.deepEqual(a.used,b.used,'damage depends on external body ordering')
console.log('✓ Simultaneous blows in both body orders',a)
if(!process.argv.includes('--simultaneous')){
 console.log('✓ Independent islands after central Y cut',sequential(1),sequential(-1))
 console.log('✓ Support after split',{touching:support(0),gap:support(.001)})
}
