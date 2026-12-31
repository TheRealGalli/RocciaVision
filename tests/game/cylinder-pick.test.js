import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {createDrawPlan} from '../../engine/game/draw.js'
import {createPickFrames} from '../../engine/game/pick.js'

// CPU only. Exercise the same camera and completed-frame metadata as live pick.
const assets=new Map([['piece',{id:1,count:512,radius:600}]])
const dt=1/120,centre=[.5,.5]
const close=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b)
const same=(v,w)=>v.forEach((x,k)=>close(x,w[k]))
const ring=(halfHeight=10)=>({id:3,anchor:[0,0,0],
  cylinder:{axis:[0,0,1],radius:100,innerRadius:80,halfHeight}})
function setup(actor,camera={},dimension=3){
  const w=createWorld({dimension,poseInterpolation:true,comfort:{intensity:0},
    boxes:[{min:[-32,-1,-32],max:[32,0,32]}],
    player:{motor:{height:dimension===2?2:1/.88}},
    camera:{fov:Math.PI/2,far:16,...camera},
    actors:[{key:'piece',position:[0,0,dimension===2?0:-4],motor:{height:2},scale:.01,...actor}]})
  const frames=createPickFrames(w.actors),plan=createDrawPlan()
  function begin(alpha=1){
    w.frame(alpha)
    const v=frames.begin(w.map,w.clock.tick,alpha,512,512)
    const {frame,items}=plan(assets,512,512,w.camera,w.instances)
    v.capture(frame,items)
    return v
  }
  const read=request=>frames.read(w.map,{expectedVersion:0,actors:true,...request})
  return {w,begin,finish:frames.complete,submit:alpha=>frames.complete(begin(alpha)),
    pick:(points=[centre])=>read({op:'pick',points,layers:8}).picks.map(p=>p.hits),
    locate:part=>read({op:'locate',targets:[{actor:1,part}]}).locations[0]}
}

test('perspective pick agrees with physical depth and normal through a bore, a rim and a box',()=>{
  const back={id:5,anchor:[0,0,-200],box:{halfSize:[120,30,10]}}
  const {w,submit,pick,locate}=setup({parts:[ring(),back]})
  submit()
  const slopes=[0,.19,.2,.21,.26],hits=pick(slopes.map(x=>[.5+.5*x,.5]))
  assert.deepEqual(hits.map(list=>list.map(h=>h.part)),[[5],[5],[3,5],[3],[]])
  const refs=w.trace(slopes.map(x=>({from:[0,1,0],to:[16*x,1,-16],ignore:0})))
  for(const [i,[h]] of hits.entries()){
    if(!h){assert.equal(refs[i].type,'clear');continue}
    assert.deepEqual([h.actor,h.part,h.sphere],[refs[i].target,refs[i].part,0])
    close(h.depth,-refs[i].point[2])
    same(h.point,refs[i].point)
    same(h.normal,refs[i].normal)
  }
  same(hits[2][0].normal,[-1,0,0])
  same(hits[3][0].normal,[0,0,1])
  same(locate(3).point,[0,1,-4])
  assert.equal(locate(3).front.part,5)
  assert.equal(locate(5).status,'clear')
})

test('orthographic selection preserves a 9.4 mm opening and a 0.6 mm wall',()=>{
  const part=ring(25)
  Object.assign(part.cylinder,{radius:500,innerRadius:470})
  const {submit,pick,locate}=setup({parts:[part],scale:.00002},{orthoHeight:.025,distance:1},2)
  submit()
  const hits=pick([0,9.39,9.41,9.99,10.01].map(x=>[.5-x/25,.5]))
  assert.deepEqual(hits.map(h=>h.length),[0,0,1,1,0])
  close(hits[2][0].depth,.9995)
  same(hits[2][0].point,[-.00941,1,.0005])
  assert.equal(locate(3).front,null)
})

test('a clipped entrance does not hide the opposite wall or create a near-plane contact',()=>{
  for(const [near,far,expected] of [[.03,8,3],[3.1,8,4.8],[3.5,8,4.8],[3.1,4.5,null],[4.9,8,null]]){
    const {submit,pick}=setup({parts:[ring()],yaw:Math.PI/2},{near,far})
    submit()
    const [[hit]]=pick()
    if(expected===null)assert.equal(hit,undefined)
    else{
      close(hit.depth,expected)
      same(hit.normal,[0,0,1])
    }
  }
})

test('a rotated thin box ignores its broad phase sphere and clipped front face',()=>{
  const bar={id:7,anchor:[0,0,0],box:{halfSize:[100,5,4]}}
  for(const near of [.03,4]){
    const {submit,pick,locate}=setup({parts:[bar],yaw:Math.PI/4},{near})
    submit()
    const [middle,above]=pick([centre,[.5,.48]])
    assert.deepEqual(above,[])
    same(locate(7).point,[0,1,-4])
    if(near===4)assert.deepEqual(middle,[])
    else{
      close(middle[0].depth,4-.04*Math.SQRT2)
      same(middle[0].normal,[-Math.SQRT1_2,0,Math.SQRT1_2])
    }
  }
})

test('a tilted bore and a turning bar keep the last submitted pose across pending frames',()=>{
  const angle=3*Math.PI/8,x=Math.cos(angle),y=Math.sin(angle)
  const {w,submit,begin,finish,pick,locate}=setup({
    parts:[ring(75),{id:7,anchor:[40,0,0],box:{halfSize:[30,5,4]}}],
    motion:[{name:'wheel',firstPart:3},{name:'arm',firstPart:7}],
    poses:[{driver:'cycle',period:2*dt,pose:{wheel:{rotate:[90,0,0]},arm:{rotate:[0,0,90]}}}]
  },{orthoHeight:4,distance:4},2)
  w.advance(dt)
  submit(.75)
  const pending=begin(.25),recent=begin(1)
  w.advance(dt).frame(1)
  const point=[.5+.6*x/4,.5-.6*y/4]
  const [[wall],tip]=pick([centre,point])
  assert.equal(wall.part,3)
  close(wall.depth,4-1/y)
  same(wall.normal,[0,x,y])
  const bar=tip.find(h=>h.part===7)
  close(bar.depth,3.96)
  same(bar.point,[.6*x,1+.6*y,.04])
  same(locate(7).point,[.4*x,1+.4*y,0])
  finish(pending)
  assert.deepEqual(pick(),[[]])
  assert.ok(pick([point])[0].every(h=>h.part!==7))
  finish(recent)
  close(pick()[0][0].depth,3)
  same(locate(7).point,[0,1.4,0])
})
