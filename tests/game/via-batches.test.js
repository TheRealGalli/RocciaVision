import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch,dispatchLive} from '../../engine/game/commands.js'

function setup(){
  const elements=Array.from({length:10},(_,i)=>({id:'s'+i,center:[0,1.5,-2-i*4],
    dimensions:[6,3,.2],opening:{width:1,height:2.2,offset:i%2?.15:-.15}}))
  const via=elements.map(e=>({through:e.id}))
  const routes=[{id:'a',via},{id:'b',via,reverse:true},{id:'missing',via:[{through:'missing'}]}]
  const boxes=[{min:[-10,-.1,-48],max:[10,0,10]}]
  const w=createWorld({elements,boxes})
  return {w,routes}
}

test('sliced checks use the same path and motor with live movement between slices',()=>{
  const {w,routes}=setup(),base=w.map
  const expected=w.checkRoutes(routes)
  const job=w.checkRouteBatches(routes,0)
  let count=0,t
  while(!(t=job.next()).done){
    count++
    if(count===1){
      routes[0].via[2].through='missing'
      routes[1].reverse=false
    }
    w.advance(1/120,()=>({x:1})).frame(1)
    assert.ok(count<300)
  }
  assert.ok(count>4)
  assert.equal(w.map,base)
  assert.equal(w.clock.tick,count)
  assert.ok(w.player.motor.position[0]>0)
  assert.deepEqual(t.value,expected)
  assert.equal(w.checkRoutes(routes)[0].reason,'missing')
})

test('batches reject stale geometry, even with no change to the revision number',()=>{
  for(const kind of ['map','legacy','id','array']){
    const {w,routes}=setup()
    const job=w.checkRouteBatches(routes,0)
    assert.equal(job.next().done,false)
    if(kind==='map')w.editElements([{id:'s1',set:{size:4}}])
    if(kind==='legacy')w.boxes[0].min[2]=-1
    if(kind==='id')w.boxes[0].id=123
    if(kind==='array')w.boxes.pop()
    assert.throws(()=>{while(!job.next().done){}},/stale/)
  }
})

test('live walk matches direct dispatch and reads state after the last batch',async()=>{
  const {w,routes}=setup()
  const request={op:'walk',expectedVersion:0,routes}
  const expected=dispatch(w,request)
  const {walkSlices,walkPauses,...seen}=await dispatchLive(w,request)
  assert.ok(walkSlices>4&&walkPauses>=0&&walkPauses<walkSlices)
  assert.deepEqual(seen,expected)
  await assert.rejects(dispatchLive(w,{...request,expectedVersion:2}),/stale/)
  await assert.rejects(dispatchLive(w,{...request,transform:{}}),/transform/)
  await assert.rejects(dispatchLive(w,{op:'walk'}),/expected routes/)
  await assert.rejects(dispatchLive(w,{op:'walk',routes:[{id:'broken',via:[]}]}),/via/)
  assert.equal(w.clock.tick,0)
  assert.equal(w.history,null)
})

test('preview reuses only identical motor inputs across edits and changed route names',()=>{
  const {w,routes}=setup()
  const changes=[{id:'s0',set:{size:1}}]
  const specs=[{...routes[0],id:'first'}]
  const first=w.previewElements(changes,0,specs)
  first.routes[0].position.fill(100)
  first.before[0].segmentFrom.fill(100)
  specs[0].id='second'
  const next=w.previewElements(changes,0,specs)
  assert.deepEqual(next.routes,w.checkRoutes(specs))
  assert.equal(next.routes[0].id,'second')
  assert.deepEqual(next.before,next.routes)
  const narrow=[{id:'s8',set:{opening:{height:1.2}}}]
  const shortened=w.previewElements(narrow,0,specs)
  assert.equal(shortened.pass,false)
  assert.equal(shortened.routes[0].elementId,'s8')
  specs[0].crouch=true
  assert.ok(w.previewElements(narrow,0,specs).pass)
  specs[0].crouch=false
  assert.throws(()=>w.editElements(narrow,0,specs),/blocked/)
  const slot=w.boxes[0]
  slot.id=567
  w.boxes.push({id:900,min:[-.4,0,-13],max:[.4,2,-12.9]})
  const blocked=w.previewElements(changes,0,specs)
  assert.equal(blocked.before[0].box,900)
  w.boxes.at(-1).id=901
  assert.equal(w.previewElements(changes,0,specs).before[0].box,901)
  assert.equal(w.map.version,0)
})

test('same endpoints with different intermediate points are evaluated independently',()=>{
  const {w}=setup()
  const via=[[0,0,0],{through:'s0'},[0,0,-4]]
  const change=[{id:'s1',set:{size:3}}]
  for(let i=0;i<80;i++){
    const points=[[0,0,0],[i*.02,0,-2],[0,0,-4]]
    const specs=[{id:'anchor',via},{id:'line',points}]
    const result=w.previewElements(change,0,specs)
    assert.deepEqual(result.before,w.checkRoutes(specs))
    assert.deepEqual(result.routes,result.before)
    assert.equal(result.routes[0].pass,true)
    if(i>10)assert.equal(result.routes[1].pass,false)
  }
})

test('sliced preview rechecks bodies that enter a candidate volume, without moving them back',()=>{
  const {w,routes}=setup(),base=w.map
  const changes=[{id:'divider',add:{center:[1.2,1,0],dimensions:[.3,2,1]}}]
  const job=w.checkRouteBatches(routes.slice(0,2),0,changes)
  assert.equal(job.next().done,false)
  for(let i=0;i<24;i++)w.advance(1/120,()=>({x:1}))
  const pos=w.player.motor.position.slice()
  assert.ok(Math.abs(pos[0]-1.2)<.3)
  assert.throws(()=>{while(!job.next().done){}},/divider.*intersects actor/)
  assert.equal(w.map,base)
  assert.deepEqual(w.player.motor.position,pos)
  assert.equal(w.clock.tick,24)
  assert.equal(w.history,null)
})

test('paused live preview and commit agree for links, guard failures and group metadata',async()=>{
  for(const payload of [
    {changes:[{id:'divider',add:{center:[0,1,-20],dimensions:[2,2,.1]}}]},
    {transform:{ids:['s9'],copy:{prefix:'far-'},translate:[0,0,-4],requireClear:true}},
    {changes:[{id:'s2',set:{size:4}}]}
  ]){
    const {w,routes}=setup(),base=w.map
    const request={op:'preview',expectedVersion:0,...payload,routes:routes.slice(0,2)}
    const {walkSlices,walkPauses,...seen}=await dispatchLive(w,request)
    assert.ok(walkSlices>2)
    assert.deepEqual(seen,dispatch(w,request))
    assert.equal(w.map,base)
    assert.equal(w.history,null)
    if(seen.pass){
      const committed=await dispatchLive(w,{...request,op:'edit'})
      assert.deepEqual(committed.routes,seen.routes)
      assert.deepEqual(committed.group,seen.group)
      assert.equal(w.map.version,1)
    }else{
      await assert.rejects(dispatchLive(w,{...request,op:'edit'}),/blocked.*divider/)
      assert.equal(w.map,base)
    }
    await assert.rejects(dispatchLive(w,{...request,expectedVersion:undefined}),/expectedVersion/)
    await assert.rejects(dispatchLive(w,{op:'preview',expectedVersion:0}),/changes or transform/)
  }
})

test('preview stages both audits from the same route description and revision',()=>{
  const {w,routes}=setup()
  const changes=[{id:'s8',set:{opening:{width:.3}}}]
  const job=w.checkRouteBatches(routes,0,changes)
  assert.equal(job.next().done,false)
  routes[0].via[0].through='unknown'
  changes[0].set.opening.width=1
  let step
  while(!(step=job.next()).done){}
  const {before,routes:after}=step.value
  assert.ok(before[0].pass)
  assert.equal(after[0].elementId,'s8')
  assert.equal(after[0].reason,'blocked')
  const stale=w.checkRouteBatches(routes,0,changes)
  assert.equal(stale.next().done,false)
  w.editElements(changes)
  assert.throws(()=>stale.next(),/stale/)
})
