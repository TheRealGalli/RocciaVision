import test from 'node:test'
import assert from 'node:assert/strict'
import {createBrain,createSightBounds} from '../../engine/game/brain.js'
import {createMap} from '../../engine/game/map.js'
import {createMetricIndex} from '../../engine/game/spatial.js'

const actor=(id,z)=>({id,center:[0,.9,z],health:100,radius:.32,height:1.8,velocity:[0,0,0]})
const sphere=(x,radius=.05)=>({center:[x,.9,-12],radius})
function compound(count){
  const target=actor(2,-12)
  // Two banks leave the centre empty. The small parent serves only as
  // metadata and cannot stand in for the actual centres during occlusion.
  target.parts=Array.from({length:count/64},(_,i)=>({
    id:100+i,health:1,center:[0,.9,-12],radius:.01,
    spheres:Array.from({length:64},(_,j)=>({
      center:[(i%2?1:-1)*(.5+j/64),.5+(j%8)*.1,-12+(i%4)*.1],radius:.04
    }))
  }))
  return target
}

// Only the final argument differs. Preserve tracking, burst timing and
// remembered positions independently across every change of pose.
function observer(options={}){
  const settings={aimParts:true,style:'pressure',reaction:0,telegraph:0,turnRate:900,...options}
  const plain=createBrain(settings),bounded=createBrain(settings)
  let tick=0
  return (self,target,boxes,tree,bounds)=>{
    const args=[1/120,self,target,boxes,[],undefined,undefined,tree]
    const reference=plain.step(...args)
    assert.deepEqual(bounded.step(...args,bounds),reference,'pose '+(++tick))
    if(!reference.visible)assert.equal(reference.fire,false)
    return reference
  }
}

test('two jambs hiding opposite extremes of 4096 centres still leave one sphere visible through a slit',()=>{
  const self=actor(1,0),target=compound(4096),measure=createSightBounds(),see=observer()
  const map=createMap([{id:'wall',center:[0,2,-6],dimensions:[12,4,.1]}])
  const boxes=[...map.current.boxes],tree=createMetricIndex(boxes,0).rebuild()
  function opening(offset){
    map.edit([{id:'wall',set:{opening:offset===null?null:{width:.08,height:2,offset}}}],map.current.version)
    boxes.splice(0,boxes.length,...map.current.boxes)
    tree.rebuild()
  }
  function step(){
    const bounds=measure(target.parts)
    assert.ok(bounds)
    return see(self,target,boxes,tree,bounds)
  }
  const last=target.parts.at(-1)
  last.spheres[63]=sphere(0)
  for(let n=0;n<6;n++)assert.equal(step().visible,false)
  opening(0)
  const hit=step()
  assert.equal(hit.aimPart,last.id)
  assert.equal(hit.aimSphere,63)
  assert.ok(hit.fire)
  opening(.12)
  assert.equal(step().visible,false)
  last.spheres[63].center[0]=.24
  assert.equal(step().aimSphere,63)
  opening(null)
  assert.equal(step().visible,false)
  opening(.12)
  assert.equal(step().aimPart,last.id)
})

test('centre, radius, membership and damage changes take effect on the next pose of a 2048-sphere target',()=>{
  const self=actor(1,0),target=compound(2048),measure=createSightBounds(),see=observer()
  const screen={id:1,min:[-4,0,-6.1],max:[4,3,-5.9]}
  const boxes=[screen]
  const step=()=>see(self,target,boxes,undefined,measure(target.parts))
  const [a,b]=target.parts
  function aim(part,index){
    const out=step()
    assert.equal(out.visible,!!part)
    assert.equal(out.aimPart,part?.id)
    assert.equal(out.aimSphere,index)
  }
  aim()
  a.spheres[7].center[0]=9
  aim(a,7)
  b.spheres[8]=sphere(-9,.2)
  aim(a,7) // keep the existing lock while it remains exposed
  a.health=0
  aim(b,8)
  b.spheres.reverse()
  aim(b,55)
  b.health=0
  aim()
  a.health=b.health=1
  a.spheres[7].radius=.3
  target.parts.reverse()
  aim(a,7)
  a.spheres[7].center=[0,.9,-12]
  aim(b,55)
  b.spheres=b.spheres.slice(0,8)
  aim()
  const fresh={id:10,center:[9,.9,-12],radius:.1}
  target.parts=[fresh,...target.parts.slice(0,-1)]
  aim(fresh)
  for(const part of target.parts)part.health=0
  aim()
  fresh.health=1
  aim(fresh)
  target.parts=compound(2048).parts
  aim()
})

test('observers with different fields of view share one measurement per moving pose',()=>{
  const target=compound(1024),self=actor(1,0),measure=createSightBounds()
  const wide=observer({projectileSpeed:30}),narrow=observer({projectileSpeed:30,fov:.35})
  const boxes=[{id:1,min:[-1,0,-6.1],max:[1,3,-5.9]}]
  const tree=createMetricIndex(boxes,0).rebuild()
  let both=0,one=0,hidden=0
  for(let n=0;n<64;n++){
    const dx=6*Math.sin(n*.2)-target.center[0]
    target.center[0]+=dx
    self.center[0]=.2*Math.sin(n*.13)
    for(const part of target.parts)for(const s of part.spheres)s.center[0]+=dx
    const bounds=measure(target.parts)
    assert.ok(bounds)
    const a=wide(self,target,boxes,tree,bounds)
    const b=narrow(self,target,boxes,tree,bounds)
    if(a.visible&&b.visible)both++
    else if(a.visible)one++
    else hidden++
  }
  assert.ok(both&&one&&hidden)
})
