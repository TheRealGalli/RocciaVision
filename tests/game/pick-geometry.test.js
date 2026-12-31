import test from 'node:test'
import assert from 'node:assert/strict'
import {createMap,METRIC_KEY} from '../../engine/game/map.js'
import {createDrawPlan} from '../../engine/game/draw.js'
import {pickMetric} from '../../engine/game/pick.js'

// CPU draw planning only. No particle rows or WebGPU adapter required.
const assets=new Map([[METRIC_KEY,{id:1,count:24,radius:450*Math.sqrt(3),pairs:true}]])
const plan=createDrawPlan()
const middle=[.5,.5],orthographic={orthoHeight:8}
const door={id:'gate',center:[0,0,-5],dimensions:[6,4,.5],opening:{width:2,height:3},size:64}
const uv=(x,y)=>[.5+x/8,.5-y/8]
function frame(s,camera=orthographic,width=128,height=128){
  return plan(assets,width,height,camera,s.instances).frame.slice()
}
function pick(s,points,options={},camera=orthographic){
  const results=pickMetric(s,frame(s,camera),points,options)
  assert.deepEqual(results.map(r=>r.uv),points)
  return results.map(r=>r.hits)
}
function close(a,b){
  assert.ok(Math.abs(a-b)<1e-6,a+' vs '+b)
}
function contact(hit,id,component,point,normal,depth,solid=true){
  assert.equal(hit.elementId,id)
  assert.equal(hit.component,component)
  assert.equal(hit.solid,solid)
  const k=normal.findIndex(n=>n!==0)
  assert.equal(hit.face,(normal[k]<0?['minX','bottom','minZ']:['maxX','top','maxZ'])[k])
  assert.ok(hit.depth>0)
  close(hit.depth,depth)
  for(let i=0;i<3;i++){
    close(hit.point[i],point[i])
    close(hit.normal[i],normal[i])
  }
}

test('openings keep the gap empty, distinguish both jambs and the lintel and ignore pixel splats',()=>{
  const map=createMap([door])
  const points=[middle,uv(-2,0),uv(2,0),uv(0,1.5),uv(0,-1.5),uv(3.2,0),uv(.99,0)]
  const probes=[[-2,0],[2,0],[0,1.5]]
  for(const rotated of [false,true]){
    const s=rotated?map.edit({transform:{ids:['gate'],quarterTurns:1,pivot:[0,0,0]}}):map.current
    const hits=pick(s,points,{layers:8},{...orthographic,yaw:rotated?Math.PI/2:0})
    for(const i of [0,4,5,6])assert.deepEqual(hits[i],[])
    for(const [i,[x,y]] of probes.entries()){
      assert.equal(hits[i+1].length,1)
      contact(hits[i+1][0],'gate',i,rotated?[4.75,y,x]:[x,y,-4.75],
        rotated?[-1,0,0]:[0,0,1],4.75)
    }
  }
})

test('a missing first jamb never renumbers the other authored components',()=>{
  const s=createMap([{...door,opening:{width:2,height:3,offset:-2}}]).current
  const [empty,jamb,lintel]=pick(s,[uv(-2,0),middle,uv(-2,1.5)])
  assert.deepEqual(empty,[])
  contact(jamb[0],'gate',1,[0,0,-4.75],[0,0,1],4.75)
  contact(lintel[0],'gate',2,[-2,1.5,-4.75],[0,0,1],4.75)
})

test('top-down picks return the actual tread and the floor beneath it on both axes and ascents',()=>{
  const camera={...orthographic,position:[0,8,0],pitch:-Math.PI/2}
  const floor={id:'floor',center:[0,-.25,0],dimensions:[8,.5,8]}
  for(const axis of ['x','z'])for(const reverse of [false,true]){
    const steps={id:'stairs',center:[0,2,0],dimensions:axis==='x'?[4,4,2]:[2,4,4],
      stairs:{axis,reverse,count:4}}
    const s=createMap([floor,steps]).current
    const centres=[-1.5,-.5,.5,1.5].map(t=>axis==='x'?[t,0]:[0,t])
    const hits=pick(s,centres.map(([x,z])=>uv(x,-z)),{layers:8},camera)
    for(const [i,[x,z]] of centres.entries()){
      const component=reverse?3-i:i,top=component+1
      assert.equal(hits[i].length,2)
      contact(hits[i][0],'stairs',component,[x,top,z],[0,1,0],8-top)
      contact(hits[i][1],'floor',0,[x,0,z],[0,1,0],8)
    }
  }
})

test('a low side ray sees one entry face per step in spatial order, even within a single element',()=>{
  const camera={...orthographic,position:[-5,.5,0],yaw:Math.PI/2}
  const s=createMap([{id:'steps',center:[0,2,0],dimensions:[4,4,2],stairs:{count:4,reverse:true}}]).current
  const [hits]=pick(s,[middle],{layers:8},camera)
  assert.equal(hits.length,4)
  for(const [i,h] of hits.entries())contact(h,'steps',3-i,[i-2,.5,0],[-1,0,0],3+i)
  const [above]=pick(s,[uv(0,3)],{layers:8},camera)
  assert.equal(above.length,1)
  contact(above[0],'steps',3,[-2,3.5,0],[-1,0,0],3)
})

test('perspective uses positive camera-axis depth, clips remote geometry and filters before truncating',()=>{
  const layer=(id,z,solid=true)=>({id,center:[0,0,z],dimensions:[20,20,.5],solid})
  const s=createMap([layer('far',-10),layer('back',-7.25),layer('behind',3),layer('glass',-4.25,false),
    layer('front',-5.25),layer('near',-.5),layer('decal',-4.5,false)]).current
  const f=frame(s,{fov:Math.PI/2,near:1,far:8},512,256),saved=f.slice()
  // At this aspect the ray advances [.5,.25,-1] per metre of axial depth.
  const points=[[.625,.375]]
  const all=pickMetric(s,f,points,{layers:8,solidsOnly:false})[0].hits
  assert.deepEqual(all.map(h=>h.elementId),['glass','decal','front','back'])
  for(const [i,d] of [4,4.25,5,7].entries()){
    contact(all[i],['glass','decal','front','back'][i],0,[d/2,d/4,-d],[0,0,1],d,i>=2)
  }
  assert.deepEqual(pickMetric(s,f,points,{layers:1,solidsOnly:false})[0].hits,all.slice(0,1))
  assert.deepEqual(pickMetric(s,f,points,{layers:1,solidsOnly:true})[0].hits,all.slice(2,3))
  assert.deepEqual(pickMetric(s,f,points,{layers:8,solidsOnly:true})[0].hits,all.slice(2))
  assert.deepEqual(f,saved)
})

test('coincident elements remain separate and the nearest eight win independently of author order',()=>{
  const front=[11,2,7,10,8,3,6,9,1,5,4,3]
  const s=createMap(front.map((d,i)=>({id:'layer-'+i,center:[0,0,-d-.25],dimensions:[1,1,.5]}))).current
  const [hits]=pick(s,[middle],{layers:8})
  assert.deepEqual(hits.map(h=>h.depth),[1,2,3,3,4,5,6,7])
  assert.deepEqual(hits.slice(2,4).map(h=>h.elementId),['layer-5','layer-11'])
  assert.deepEqual(pick(s,[middle],{layers:8})[0],hits)
})

test('an unchanged camera picks the requested revision by stable ID after edits, slot reuse and restores',()=>{
  const back={id:'back',center:[0,0,-8],dimensions:[6,4,1]}
  const map=createMap([back,door],{historyDepth:4})
  const initial=map.current,f=frame(initial)
  const read=s=>pickMetric(s,f,[middle],{layers:8})[0].hits
  const before=read(initial)
  assert.equal(before.length,1)
  contact(before[0],'back',0,[0,0,-7.5],[0,0,1],7.5)
  const changes=[{id:'gate',set:{opening:{offset:1.5}}}]
  const proposed=read(map.preview(changes))
  assert.deepEqual(read(map.current),before)
  assert.equal(proposed.length,2)
  contact(proposed[0],'gate',0,[0,0,-4.75],[0,0,1],4.75)
  const shifted=map.edit(changes)
  assert.deepEqual(read(shifted),proposed)
  const replaced=map.edit([{id:'gate',remove:true},
    {id:'replacement',add:{center:[0,0,-2],dimensions:[1,1,1]}}])
  assert.equal(replaced.boxes[1].id,shifted.boxes[1].id)
  const latest=read(replaced)
  contact(latest[0],'replacement',0,[0,0,-1.5],[0,0,1],1.5)
  assert.deepEqual(latest.slice(1),before)
  assert.deepEqual(read(map.restore('undo',2)),proposed)
  assert.deepEqual(read(map.restore('undo',3)),before)
  assert.deepEqual(read(map.restore('redo',4)),proposed)
  assert.deepEqual(read(map.restore('redo',5)),latest)
  assert.deepEqual(read(initial),before)
  assert.deepEqual(read(shifted),proposed)
})

test('all six outward face normals survive a translated and rolled camera',()=>{
  const center=[7,-2,3],dimensions=[4,2,6]
  const s=createMap([{id:'box',center,dimensions}]).current
  for(const [normal,yaw,pitch] of [
    [[1,0,0],-Math.PI/2,0],[[-1,0,0],Math.PI/2,0],
    [[0,1,0],0,-Math.PI/2],[[0,-1,0],0,Math.PI/2],
    [[0,0,1],0,0],[[0,0,-1],Math.PI,0]
  ]){
    const position=center.map((v,k)=>v+normal[k]*9)
    const point=center.map((v,k)=>v+normal[k]*dimensions[k]/2)
    const depth=9-dimensions[normal.findIndex(n=>n!==0)]/2
    const [hits]=pick(s,[middle],{layers:8},{position,yaw,pitch,roll:.37})
    assert.equal(hits.length,1)
    contact(hits[0],'box',0,point,normal,depth)
  }
})

test('a clipped entrance never creates a selectable near-plane cap or exit face',()=>{
  const slab=(id,minDepth,maxDepth)=>({id,center:[0,0,-(minDepth+maxDepth)/2],dimensions:[2,2,maxDepth-minDepth]})
  const s=createMap([slab('contains-eye',-1,4),slab('clipped',1.25,2.25),
    slab('at-near',2,3),slab('at-far',6,7),slab('too-far',6.25,7)]).current
  for(const lens of [orthographic,{fov:Math.PI/2}]){
    const [hits]=pick(s,[middle],{layers:8},{...lens,near:2,far:6})
    assert.deepEqual(hits.map(h=>h.elementId),['at-near','at-far'])
    contact(hits[0],'at-near',0,[0,0,-2],[0,0,1],2)
    contact(hits[1],'at-far',0,[0,0,-6],[0,0,1],6)
  }
})

test('non-solid child follows the opening, reports its parent and never fills the gap for solids-only picks',()=>{
  const panel={id:'glass',solid:false,center:[0,0,-5],dimensions:[1,1,.125],
    attach:{to:'gate',anchor:'openingBase'}}
  const map=createMap([panel,door])
  const [glass]=pick(map.current,[middle])
  assert.equal(glass[0].parent,'gate')
  contact(glass[0],'glass',0,[0,0,-4.9375],[0,0,1],4.9375,false)
  assert.deepEqual(pick(map.current,[middle],{solidsOnly:true}),[[]])
  const shifted=map.edit([{id:'gate',set:{opening:{offset:1.5}}}])
  const [jamb,moved]=pick(shifted,[middle,uv(1.5,0)])
  assert.equal(jamb[0].parent,null)
  contact(jamb[0],'gate',0,[0,0,-4.75],[0,0,1],4.75)
  assert.equal(moved[0].parent,'gate')
  contact(moved[0],'glass',0,[1.5,0,-4.9375],[0,0,1],4.9375,false)
  assert.deepEqual(pick(map.restore('undo',1),[middle]),[glass])
})
