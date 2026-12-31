import test from 'node:test'
import assert from 'node:assert/strict'
import {createBudget, createClock,distribution} from '../../engine/game/clock.js'

test('fixed steps do not depend on monitor rate',()=>{
  for(const fps of [30,60,90,120,144,165,240]){
    const c=createClock()
    let last=0
    for(let i=0;i<fps*10;i++)c.advance(1/fps,(dt,tick)=>{
      assert.equal(dt,1/120);assert.equal(++last,tick)
    })
    assert.equal(last,1200);assert.equal(c.dropped,0)
    assert.ok(c.alpha<1e-8)
  }
})
test('overload capped, suspension clears residual time',()=>{
  const c=createClock()
  c.advance(5.004,()=>{})
  assert.equal(c.tick,8);assert.equal(c.dropped,592)
  c.suspend();assert.equal(c.alpha,0)
  assert.throws(()=>c.advance(-1,()=>{}))
})
test('budget degrades before recovery and obeys floors',()=>{
  const b=createBudget()
  b.sample(200);assert.equal(b.points,250000)
  for(let i=0;i<100;i++)b.sample(24)
  assert.equal(b.points,32000)
  for(let i=0;i<90;i++)b.sample(16.7)
  assert.equal(b.points,34560)
  b.sample(0,true);b.sample(0,true);assert.equal(b.points,32000)
  assert.equal(distribution([4,1,2,3]).p50,2)
})

test('resolution drops after exhausting the point budget and recovers in stable steps',()=>{
  const b=createBudget({min:100,max:128,minScale:.78})
  const frames=(n,ms,pressure)=>{for(let i=0;i<n;i++)b.sample(ms,pressure)}
  frames(6,33)
  assert.equal(b.points,100)
  assert.equal(b.scale,1)
  frames(11,33)
  assert.equal(b.scale,1)
  frames(1,33)
  assert.equal(b.scale,.875)
  frames(44,40,true)
  assert.equal(b.scale,.875)
  frames(1,40)
  assert.equal(b.scale,.78)
  frames(240,40)
  assert.equal(b.scale,.78)
  assert.equal(b.resizes,2)
  frames(179,16.7)
  assert.equal(b.scale,.78)
  frames(1,16.7)
  assert.equal(b.scale,.875)
  frames(180,16.7)
  assert.equal(b.scale,1)
  assert.equal(b.points,100)
  frames(90,16.7)
  assert.equal(b.points,108)
  assert.equal(b.resizes,4)
})

test('fixed resolution by default, bounded texture changes and no response to isolated stalls',()=>{
  const fixed=createBudget(),adaptive=createBudget({min:100,max:100,minScale:.5})
  for(let i=0;i<2000;i++){
    fixed.sample(40,true)
    adaptive.sample(i%16?16.7:48)
  }
  assert.equal(fixed.scale,1)
  assert.equal(adaptive.scale,1)
  for(let i=0;i<2000;i++)adaptive.sample(40,true)
  assert.equal(adaptive.scale,.5)
  assert.equal(adaptive.resizes,4)
  for(const minScale of [NaN,.49,Infinity,null,1.1,'1'])assert.throws(()=>createBudget({minScale}),/minScale/)
})
