import test from 'node:test'
import assert from 'node:assert/strict'
import {createContactMap,validateContactMap,CONTACT_SIDE as n,CONTACT_FLOATS} from '../../engine/game/contact-map.js'
import {createWorld} from '../../engine/game/world.js'

const floor={min:[-10,-.1,-10],max:[10,0,10]}
const body=(x=0,y=1,z=0)=>({health:1,height:2,radius:.4,parts:[],center:[x,y,z],
  spec:{},visual:{position:[x,y,z],key:'test'}})
function scene(actors,boxes=[floor]){
  const player=body()
  player.motor={dimension:3}
  return {camera:{position:[0,1.7,0]},map:{boxes},player,actors:[player,...actors]}
}
function sample({data:d},x,z){
  const i=Math.round((x-d[0])/d[2]),j=Math.round((z-d[1])/d[2])
  const p=8+2*(j*n+i)
  return [d[p],d[p+1]]
}
function scan({data,firstRow,lastRow}){
  let count=0,max=0
  for(let k=8;k<data.length;k+=2){
    if(!data[k+1]){
      assert.equal(data[k],0)
      continue
    }
    const row=Math.floor((k-8)/(2*n))
    assert.ok(row>=firstRow&&row<=lastRow)
    assert.ok(Number.isFinite(data[k])&&data[k+1]>0&&data[k+1]<=1)
    count++
    max=Math.max(max,data[k+1])
  }
  return {count,max}
}

test('disabled and malformed settings, no player, disabled actor, 2D or dead actor shadows',()=>{
  assert.equal(createContactMap(),null)
  assert.equal(validateContactMap(undefined),undefined)
  const settings={span:2,strength:1,reach:.05,maxActors:32}
  assert.equal(validateContactMap(settings),settings)
  for(const s of [null,false,[],{unknown:4},{span:129},{span:1},{reach:.01},{reach:17},
    {strength:NaN},{strength:1.1},{maxActors:0},{maxActors:33},{maxActors:1.5}]){
    assert.throws(()=>validateContactMap(s),/contactMap/)
    assert.throws(()=>createContactMap(s),/contactMap/)
  }
  const dead=body(),hidden=body(),off=body(),far=body(0,1,80)
  dead.health=0;hidden.visual.key=null;off.spec.castContact=false
  const w=scene([dead,hidden,off,far])
  const bake=createContactMap({})
  assert.equal(bake(w).casters,0)
  w.actors.push(body());w.player.motor.dimension=2
  assert.equal(bake(w).casters,0)
  w.player.motor.dimension=3
  assert.equal(bake(w).casters,1)
  assert.equal(createContactMap({strength:0})(w).casters,0)
})

test('camera-snapped header, pre-strength channels and exact row window on first rendered frame',()=>{
  const config={player:{position:[0,0,2]},actors:[{key:'test',position:[0,0,-2]}],
    elements:[{id:'floor',center:[0,-.1,0],dimensions:[14,.2,14]}]}
  const w=createWorld(config).frame()
  assert.equal(w.clock.tick,0)
  const bake=createContactMap({})
  const a=bake(w)
  assert.equal(n,256)
  assert.equal(a.data.length,CONTACT_FLOATS)
  assert.equal(a.data.length,8+2*256*256)
  assert.deepEqual([...a.data.slice(0,8)],[-7.96875,-5.96875,.0625,Math.fround(.8),0,0,0,0])
  assert.equal(a.casters,1)
  assert.ok(sample(a,0,-2)[1]>.95)
  assert.ok(scan(a).count>100)
  assert.equal(bake(w),a)
  w.camera.position[0]=.01
  assert.equal(bake(w),a)
  w.camera.position[0]=.04
  const shifted=bake(w)
  assert.notEqual(shifted,a)
  assert.equal(shifted.data,a.data)
  assert.equal(shifted.data[0],-7.90625)
  const original=shifted.data.slice(8)
  const lower=createContactMap({strength:.3})(w)
  assert.deepEqual(lower.data.slice(8),original)
  w.actors[1].health=0
  const empty=bake(w)
  assert.equal(empty.casters,0)
  assert.equal(scan(empty).count,0)
  assert.equal(bake(w),empty)
})

test('floor selection per texel respects openings, higher decks, floating ceilings and walls',()=>{
  const bridge={min:[-.25,.25,-2],max:[.25,.5,2]}
  const roof={min:[-1,2,-1],max:[1,3,1]}
  const wall={min:[-.5,0,-2],max:[-.25,2,2]}
  const w=scene([body(0,1.5)], [floor,bridge,roof,wall])
  const bake=createContactMap({})
  const a=bake(w)
  const [height,strength]=sample(a,0,0)
  assert.equal(height,.5)
  assert.ok(strength>.95)
  const [side,shade]=sample(a,.35,0)
  assert.equal(side,0)
  assert.ok(shade>0&&shade<strength)
  assert.deepEqual(sample(a,-.35,0),[0,0])
  w.map.boxes=[bridge,wall,roof,floor]
  assert.equal(bake(w),a)
  w.map.boxes=[roof,bridge]
  const gap=bake(w)
  assert.notEqual(gap,a)
  assert.deepEqual(sample(gap,.35,0),[0,0])
  assert.equal(sample(gap,0,0)[0],.5)
  w.map.boxes=[roof]
  assert.equal(bake(w).casters,0)
})

test('height increases softness while fading to zero at reach, bounded nearest actor selection',()=>{
  const p=body(),w=scene([body(2),p])
  const bake=createContactMap({maxActors:1,reach:2})
  const near=bake(w)
  assert.equal(near.casters,1)
  assert.equal(sample(near,2,0)[1],0)
  const a=scan(near)
  p.visual.position[1]=2
  const middle=bake(w)
  const b=scan(middle)
  assert.ok(b.count>a.count&&b.max<a.max&&b.max>.46&&b.max<=.5)
  p.visual.position[1]=3
  assert.equal(bake(w).casters,0)
  p.visual.position[1]=2.999
  assert.ok(scan(bake(w)).max<.00001)
  p.visual.position[1]=1
  assert.equal(createContactMap({maxActors:2})(w).casters,2)
})

test('articulated volumes follow interpolated centres, ignore detached limbs and preserve holes',()=>{
  const p=body()
  p.parts=[{health:1,center:[0,1,0],radius:2,spheres:[
    {center:[-1,.21,0],radius:.2},{center:[1,.21,0],radius:.2}]},
    {center:[0,.21,1],radius:.2}]
  const bake=createContactMap({}),w=scene([p])
  p.visual.position[0]=.5
  const first=bake(w)
  assert.ok(sample(first,-.5,0)[1]>.9&&sample(first,1.5,0)[1]>.9)
  assert.equal(sample(first,.5,0)[1],0)
  assert.ok(sample(first,.5,1)[1]>.9)
  p.parts[0].spheres[1].center[2]=-2
  const moved=bake(w)
  assert.notEqual(first,moved)
  assert.ok(sample(moved,1.5,-2)[1]>.9)
  assert.equal(sample(moved,1.5,0)[1],0)
  p.parts[0].health=0
  const broken=bake(w)
  assert.equal(sample(broken,-.5,0)[1],0)
  assert.ok(sample(broken,.5,1)[1]>.9)
  p.parts[1].health=0
  assert.equal(bake(w).casters,0)
})

test('32 animated actors, deterministic bounded subsampling, reusable map after complete eviction',()=>{
  const actors=Array.from({length:32},(_,i)=>{
    const x=(i%8)*1.5-5,z=Math.floor(i/8)*2-3,p=body(x,1,z)
    p.parts=Array.from({length:4},()=>({spheres:Array.from({length:64},(_,k)=>({
      center:[x+.2*Math.cos(k),.5,z+.2*Math.sin(k)],radius:.04
    }))}))
    return p
  })
  const w=scene(actors),bake=createContactMap({maxActors:32})
  const a=bake(w),pixels=a.data.slice()
  assert.equal(a.casters,32)
  assert.ok(scan(a).count>1000)
  assert.equal(bake(w),a)
  w.camera.position[2]=30
  assert.equal(scan(bake(w)).count,0)
  w.camera.position[2]=0
  const b=bake(w)
  assert.equal(b.data,a.data)
  assert.deepEqual(b.data,pixels)
})

test('cached projection follows first-frame metric edits and matches fresh bakes after motion',()=>{
  const config={actors:[{key:'test',position:[0,0,-2]}],
    elements:[{id:'floor',center:[0,-.1,-2],dimensions:[5,.2,6]}]}
  const w=createWorld(config).frame(),bake=createContactMap({span:8})
  const a=bake(w)
  assert.equal(a.casters,1)
  w.editElements([{id:'floor',set:{tint:[.35,.2,.1]}}])
  assert.equal(bake(w.frame()),a)
  w.editElements([{id:'floor',set:{opening:{width:1.6,height:.2}}}])
  assert.equal(bake(w.frame()).casters,0)
  const p=w.actors[1].visual.position,eye=w.camera.position
  for(let i=0;i<36;i++){
    p[0]=1.2*Math.sin(i*.26);p[2]=Math.cos(i*.32)-2
    eye[0]=Math.cos(i*.6);eye[2]=i%3?0:10
    const cached=bake(w),fresh=createContactMap({span:8})(w)
    assert.equal(cached.casters,fresh.casters)
    assert.equal(cached.firstRow,fresh.firstRow)
    assert.equal(cached.lastRow,fresh.lastRow)
    assert.ok(Buffer.from(cached.data.buffer).equals(Buffer.from(fresh.data.buffer)))
    assert.equal(bake(w),cached)
  }
})
