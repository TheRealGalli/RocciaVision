import test from 'node:test'
import assert from 'node:assert/strict'
import {createBrain} from '../../engine/game/brain.js'
import {createMap} from '../../engine/game/map.js'
import {createMetricIndex} from '../../engine/game/spatial.js'

const actor=(id,x,y,z)=>({id,center:[x,y,z],height:1.8,radius:.32,health:100,velocity:[0,0,0]})
const remote=Array.from({length:80},(_,i)=>({
  id:500+i,elementId:'remote-'+i,min:[20+i,0,-1],max:[20.5+i,2,1]
}))

// Keep both brains alive between revisions. This compares retained locks,
// path and combat timers too, including the first tick after each rebuild.
function pair(boxes,first,options={}){
  const settings={style:'pressure',spacing:.7,reaction:0,telegraph:0,...options}
  const linear=createBrain(settings),indexed=createBrain(settings)
  const tree=createMetricIndex(boxes,first).rebuild()
  let tick=0
  function step(self,target,neighbors=[]){
    const args=[1/120,self,target,boxes,neighbors,undefined,undefined]
    const reference=linear.step(...args)
    assert.deepEqual(indexed.step(...args,tree),reference,'tick '+(++tick)+' prefix '+first)
    return reference
  }
  return {step,rebuild:()=>tree.rebuild()}
}

test('seeded body and compound queries agree for mixed solid sizes and moving actors',()=>{
  let seed=25491
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const signed=()=>random()*2-1
  for(const first of [0,5])for(const aimParts of [false,true]){
    const boxes=Array.from({length:112},(_,id)=>{
      const x=signed()*3,y=random()*2.5,z=signed()*5
      return {id,elementId:'solid-'+id,min:[x,y,z],max:[x+random()+.01,y+random()*1.5+.01,z+random()+.01]}
    })
    const {step}=pair(boxes,first,{aimParts,seed:42,turnRate:24,memory:.1})
    let seen=0
    for(let n=0;n<128;n++){
      const high=n%7===0
      const self=actor(1,-5,high?5:.9,signed()*4)
      const target=actor(2,5,high?5:1+signed()*.7,signed()*4)
      if(aimParts)target.parts=[{id:7,spheres:[-.2,0,.2].map(z=>({
        center:[5,target.center[1],target.center[2]+z],radius:.12
      }))}]
      const friend=actor(3,-4.5,self.center[1],self.center[2]+.35)
      if(step(self,target,n%2?[friend]:[]).visible)seen++
    }
    assert.ok(seen>0&&seen<128)
  }
})

test('parallel rays touching a face or edge block sight, rays just outside remain clear',()=>{
  const slab={id:1,elementId:'slab',min:[0,.9,-1],max:[2,2,1]}
  const {step}=pair([...remote,slab],0)
  for(const [x,y,visible] of [[0,.9,false],[0,1,false],[2,2,false],[-1e-10,.9,true],
    [1,.9-1e-10,true],[2+1e-10,2,true],[1,2+1e-10,true]]){
    assert.equal(step(actor(1,x,y,4),actor(2,x,y,-4)).visible,visible)
  }
})

test('a pair of jambs can lie in the prefix, in the index or across their boundary',()=>{
  for(const axis of ['x','z'])for(const first of [0,1,3]){
    const xyz=(x,y,z)=>axis==='x'?[x,y,z]:[z,y,x]
    const gate=createMap([{id:'gate',center:[0,1.5,0],dimensions:xyz(12,3,.2),
      opening:{axis,width:.64,height:2.2,offset:.12}}])
    const boxes=[...gate.current.boxes,...remote]
    const {step}=pair(boxes,first,{cooperate:true})
    for(const sign of [-1,1]){
      const self=actor(1,...xyz(0,.9,2*sign))
      self.bodyContact=true
      const result=step(self,actor(2,...xyz(0,.9,-4*sign)))
      assert.equal(result.passage.axis,axis==='x'?0:2)
      assert.ok(Math.abs(result.passage.mid-.12)<1e-8)
    }
  }
})

test('XY steering detects the first riser only above the step limit',()=>{
  for(const rise of [.34,.36]){
    const flight=createMap([{id:'flight',center:[3,rise*3,0],dimensions:[6,rise*6,2],
      stairs:{count:6}}],{dimension:2})
    const {step}=pair([...flight.current.boxes,...remote],0,{dimension:2})
    const result=step(actor(1,-.5,.9,0),actor(2,8,3.8,0))
    assert.equal(result.visible,true)
    assert.equal(result.jump,rise>.35)
  }
})

test('shrinking to a single or empty suffix then restoring it drops stale walls and doors',()=>{
  const wall={id:1,elementId:'wall',min:[-2,0,-.1],max:[2,3,.1]}
  const gate=createMap([{id:'door',center:[0,1.5,0],dimensions:[6,3,.2],
    opening:{width:.72,height:2.2}}]).current.boxes
  for(const first of [0,1]){
    const boxes=remote.slice(0,first)
    const {step,rebuild}=pair(boxes,first,{aimParts:true})
    const self=actor(1,0,.9,4),target=actor(2,0,.9,-4)
    target.parts=[{id:7,spheres:[{center:target.center,radius:.2}]}]
    for(const suffix of [[],[...remote.slice(first),...gate,wall],[wall],[],gate,[...remote.slice(first),wall],gate]){
      boxes.length=first
      boxes.push(...suffix)
      rebuild()
      for(let n=0;n<4;n++)assert.equal(step(self,target).visible,!suffix.includes(wall))
    }
  }
})
