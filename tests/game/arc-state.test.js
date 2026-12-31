import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {prepareVision} from '../../engine/game/vision.js'
import {prepareGame} from '../../engine/game/host.js'

const dt=1/120
const boxes=[{min:[-10,-1,-10],max:[10,0,10]}]
const close=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b)
const pillar={id:3,anchor:[0,0,0],cylinder:{radius:500,innerRadius:470,halfHeight:25}}
const cast=(p,q=p)=>({from:p,to:q,ignore:0})
test('concentric spin preserves the bore and the world normal but turns the local material point',()=>{
  const w=createWorld({boxes,actors:[{continuous:true,position:[0,0,-1],scale:.001,parts:[pillar],
    motion:[{firstPart:3,name:'rot'}],poses:[{driver:'cycle',period:2*dt,pose:{rot:{rotate:[0,0,160]}}}]}]})
  w.advance(dt)
  const rays=[cast([.500000001,.9,-1]),cast([0,.9,-1]),cast([0,.9,-1],[.94,.9,-1])]
  const [outside,inside,wall]=dispatch(w,{op:'sweep',rays,expectedVersion:0}).rays
  assert.deepEqual([outside.type,inside.type,wall.part],['clear','clear',3])
  close(wall.fraction,.5)
  close(wall.normal[0],-1)
  close(wall.localNormal[1],Math.sin(80*Math.PI/180))
  close(wall.local[0],470*Math.cos(80*Math.PI/180),1e-5)
  close(wall.local[1],-470*Math.sin(80*Math.PI/180),1e-5)
  assert.throws(()=>w.sweep(rays,1),/stale/)
  assert.throws(()=>w.trace(rays),/zero length/)
})

test('inherited pivot, uniform scale, shift and child rotation agree with an independent orbit',()=>{
  const w=createWorld({boxes,actors:[{continuous:true,scale:.001,position:[0,0,-1],
    parts:[{id:2,anchor:[60,0,0],box:{halfSize:[10,1,2]}}],
    motion:[{firstPart:2,name:'child',parent:'base',pivot:[10,0,0]},
      {firstPart:9,name:'base',scale:2,pivot:[10,0,0]}],
    poses:[{driver:'cycle',period:2*dt,pose:{base:{rotate:[0,0,70],shift:[10,20,5]},child:{rotate:[0,0,60]}}}]}]})
  w.advance(dt)
  const a=1.1,x=.01+.1*Math.cos(a),y=.9+.1*Math.sin(a)
  const [h]=w.sweep([cast([x,y,-1],[x+.01,y+.02,-.995])])
  close(h.fraction,(a-Math.asin(.002/.1))/(130*Math.PI/180))
  close(h.local[1],1,1e-6)
  close(h.localNormal[1],1)
})

test('yaw motion still applies the fixed rig, with no animation driver or interpolation enabled',()=>{
  const w=createWorld({boxes,player:{continuous:true,scale:.001,
    parts:[{id:8,anchor:[0,0,0],box:{halfSize:[10,10,1]}}],
    motion:[{firstPart:8,shift:[150,0,0]}]}})
  w.advance(dt,()=>({yaw:Math.PI*.75}))
  const p=[.15*Math.SQRT1_2,.9,.15*Math.SQRT1_2]
  const [h]=w.sweep([{from:p,to:p}])
  close(h.fraction,(Math.PI*.25-Math.asin(1/150))/(Math.PI*.75))
  close(h.local[2],1,1e-5)
  close(h.localNormal[2],1)
})

test('read index expires on pose, map publication, undo and explicit native mutation',()=>{
  const w=createWorld({boxes,actors:[{position:[0,0,-3],parts:[pillar],scale:.001}]})
  const ray=cast([.48,.9,0],[.48,.9,-6])
  assert.equal(w.sweep([ray])[0].part,3)
  assert.throws(()=>w.trace([{}]),/endpoints/)
  assert.equal(w.trace([ray])[0].part,3)
  w.editElements([{id:'wall',add:{center:[.48,.9,-1],dimensions:[.2,1,.1]}}],0)
  assert.equal(w.trace([ray],1)[0].elementId,'wall')
  w.restoreElements('undo',1)
  assert.equal(w.sweep([ray],2)[0].target,1)
  const p=w.actors[1].parts[0]
  p.center[0]=p.previousCenter[0]=4
  w.invalidateContacts()
  assert.equal(w.trace([ray])[0].type,'clear')
  w.advance(dt)
  assert.equal(w.trace([ray])[0].part,3)
})

test('invalid continuous settings and animated scales fail before a flight',async()=>{
  const parts=[pillar],motion=[{firstPart:3,name:'bar'}]
  assert.throws(()=>createWorld({actors:[{parts,continuous:'yes'}]}),/continuous/)
  assert.throws(()=>createWorld({actors:[{parts,continuous:true,motion,poses:[
    {driver:'cycle',period:2,pose:{bar:{scale:2}}}]}]}),/scale/)
  const scene=prepareVision({models:{model:{shot:{source:'assets/test.rvp',
    set:{motion:[{firstPart:3,scale:'1+p'}]}},metresPerUnit:.001,duration:1}},
    actors:[{key:'model',parts,continuous:true}]})
  assert.throws(()=>createWorld(scene),/animated scales/)
  assert.throws(()=>createWorld({actors:[{recognizeParts:{ids:[1]}}]}),/host/)
  await assert.rejects(prepareGame('.',{actors:[{scale:.001,recognizeParts:{ids:[1]}}]}),/recognizeParts/)
})

test('a fast box spin rejects both skimming sides without discarding a tilted approach',()=>{
  const w=createWorld({boxes,actors:[{continuous:true,position:[0,0,-1],scale:.001,
    parts:[{id:5,anchor:[0,0,0],box:{halfSize:[500,500,25]}}],
    motion:[{firstPart:5,name:'arm'}],poses:[{driver:'cycle',period:2*dt,pose:{arm:{rotate:[0,0,160]}}}]}]})
  w.advance(dt)
  for(const sign of [-1,1]){
    const p=z=>[.3,.9,-1+sign*z]
    const [far,touch,cross]=w.sweep([cast(p(.025000001)),cast(p(.025)),cast(p(.0251),p(.0249))])
    assert.equal(far.type,'clear')
    close(touch.fraction,0)
    close(cross.fraction,.5,1e-7)
    close(cross.normal[2],sign)
  }
})
