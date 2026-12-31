import assert from 'node:assert/strict'
import test from 'node:test'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {revise} from '../../engine/game/map-check.js'
import {loadProbe} from '../../engine/game/probe.js'

const floor={id:'floor',center:[0,-.1,-3],dimensions:[14,.2,16]}
const door={id:'door',center:[0,1.5,-4],dimensions:[8,3,.2],opening:{width:1,height:2}}
const strip={id:'strip',center:[.5,1.5,-4],dimensions:[.1,3,.2],solid:false,attach:{to:'door',anchor:'openingMax'}}
const scene={elements:[floor,door,strip]}
const gate={id:'gate',through:'door'}
const line={id:'line',points:[[0,0,0],[0,0,-6]]}
const set=opening=>[{id:'door',set:{opening}}]
const both=[gate,line]

test('a preview compares the current walk to a moving gate, keeps live state and shows linked changes',()=>{
  const w=createWorld(scene)
  w.advance(1/120,()=>({x:.5,fire:true})).frame(1)
  const map=w.map,boxes=w.boxes.slice(),frame=w.instances.slice(),events=w.events.slice()
  const actor=w.player,p=actor.motor.position.slice(),v=actor.velocity.slice()
  const cast=w.trace([{from:[0,1.5,0],to:[0,1.5,-6],ignore:0}])
  const request={op:'preview',expectedVersion:0,changes:set({offset:1.5}),routes:both}
  const out=dispatch(w,request)
  assert.equal(out.version,0)
  assert.equal(out.proposedVersion,1)
  assert.equal(out.pass,false)
  assert.deepEqual(out.before.map(r=>r.pass),[true,true])
  assert.deepEqual(out.routes.map(r=>r.pass),[true,false])
  assert.equal(out.routes[0].from[0],1.5)
  assert.equal(out.routes[1].elementId,'door')
  assert.deepEqual(out.changed.map(x=>x.id),['door','strip'])
  assert.equal(out.changed[1].center[0],2)
  assert.equal(w.map,map)
  assert.deepEqual(w.boxes,boxes)
  assert.deepEqual(w.instances,frame)
  assert.deepEqual(w.events,events)
  assert.equal(w.clock.tick,1)
  assert.equal(w.player,actor)
  assert.deepEqual(actor.motor.position,p)
  assert.deepEqual(actor.velocity,v)
  assert.deepEqual(w.trace([{from:[0,1.5,0],to:[0,1.5,-6],ignore:0}]),cast)
  assert.throws(()=>dispatch(w,{...request,op:'edit'}),/line.*blocked.*door/)
  assert.equal(w.map,map)
  const accepted=dispatch(w,{...request,op:'edit',routes:[gate]})
  assert.equal(accepted.version,1)
  assert.deepEqual(accepted.routes[0],out.routes[0])
  assert.deepEqual(accepted.changed,out.changed)
  assert.throws(()=>dispatch(w,request),/stale/)
  assert.throws(()=>w.checkRoutes([gate],0),/stale/)
})

test('height and width from each motor, reverse direction, exact tangency and a sealed doorway',()=>{
  const w=createWorld({...scene,actors:[{position:[3,0,-2],motor:{radius:.45,height:2.1,crouchHeight:1.2}}]})
  const routes=[gate,{...gate,id:'back',reverse:true},{...gate,id:'large',actor:1},
    {...gate,id:'low',actor:1,crouch:true}]
  assert.deepEqual(w.checkRoutes(routes).map(r=>r.pass),[true,true,false,true])
  const narrow=w.previewElements(set({width:.64}),0,routes)
  assert.deepEqual(narrow.routes.map(r=>r.pass),[true,true,false,false])
  assert.equal(narrow.routes[1].to[2],narrow.routes[0].from[2])
  assert.equal(narrow.routes[2].radius,.45)
  assert.equal(narrow.routes[3].height,1.2)
  assert.throws(()=>w.previewElements(set(null),0,routes),/anchor requires/ )
  const seal=[...set(null),{id:'strip',set:{attach:null}}]
  assert.ok(w.previewElements(seal,0,routes).routes.every(r=>r.reason==='no-opening'))
  assert.ok(w.previewElements(set({width:.6399}),0,routes).routes.every(r=>r.reason==='blocked'))
  assert.equal(w.map.version,0)
  w.editElements(seal,0)
  assert.equal(w.checkRoutes([gate])[0].reason,'no-opening')
  assert.equal(w.previewElements(set({width:1,height:2}),1,[gate]).pass,true)
})

test('permanent guards survive caller mutation and never replace recovery on veto or preview',()=>{
  const requiredRoutes=[{id:'entry',points:[[0,0,-2],[0,0,-6]]}]
  const cfg={...scene,requiredRoutes,player:{recovery:{below:-1,points:[{on:'floor'}]}}}
  const w=createWorld(cfg)
  requiredRoutes[0].points[1][2]=-2
  const changes=[{id:'floor',set:{center:[1,-.1,-3]}},...set({width:.5})]
  assert.equal(w.previewElements(changes,0).pass,false)
  assert.throws(()=>w.editElements(changes,0),/entry.*blocked/)
  const fall=()=>{
    w.player.motor.position[1]=-2
    w.advance(1/120)
    assert.equal(w.events.at(-1).type,'recover')
    return w.player.motor.position.slice()
  }
  assert.deepEqual(fall(),[0,0,-3])
  assert.equal(w.map.version,0)
  w.editElements(changes.slice(0,1),0)
  assert.deepEqual(fall(),[1,0,-3])
  assert.throws(()=>createWorld({...scene,requiredRoutes:[{id:'bad',points:[[9,0,0],[10,0,0]]}]}),/unsupported/)
})

test('offline and active previews agree on a step, missing support, guard and linked elements',()=>{
  const step={id:'step',center:[0,.1,-6],dimensions:[4,.2,2]}
  const config={...scene,elements:[...scene.elements,step]}
  const w=createWorld(config)
  const routes=[{...line,points:[[0,0,0],[0,.2,-6]]}]
  const changes=[{id:'step',set:{center:[0,.25,-6],dimensions:[4,.5,2]}}]
  const data={scene:config,routes,changes,version:5,expectedVersion:5}
  const offline=revise({...data,preview:true})
  const live=w.previewElements(changes,0,routes)
  assert.equal(offline.version,5)
  assert.equal(offline.proposedVersion,6)
  assert.equal(offline.scene,config)
  assert.equal(offline.before[0].pass,true)
  assert.equal(offline.pass,false)
  assert.deepEqual(offline.routes,live.routes)
  assert.equal(live.routes[0].elementId,'step')
  assert.throws(()=>revise(data),/line.*blocked/)
  assert.throws(()=>revise({...data,expectedVersion:4,preview:true}),/stale/)
  assert.ok(revise({scene:config,routes}).pass)
  const shifted=revise({scene,changes:set({offset:.1}),routes:both})
  assert.equal(shifted.version,1)
  assert.ok(shifted.pass)
  const noFloor=w.previewElements([{id:'floor',set:{solid:false}}],0,routes)
  assert.equal(noFloor.routes[0].reason,'unsupported')
})

test('2D uses the actor plane, invalid requests rejected and no stale edits',()=>{
  const w=createWorld({dimension:2,player:{position:[0,0,2]},elements:[floor]})
  const route={id:'xy',points:[[0,0,2],[4,0,2]]}
  assert.ok(dispatch(w,{op:'walk',routes:[route]}).pass)
  const change=[{id:'floor',set:{center:[1,-.1,-3]}}]
  for(const routes of [[],[gate],[line],[route,route],Array(9).fill(route),[null],
      [{...route,actor:1}],[{...route,crouch:'yes'}],[{...route,jump:true}],[{...route,points:[[0,0,2],[0,0,NaN]]}]]){
    assert.throws(()=>dispatch(w,{op:'edit',expectedVersion:0,changes:change,routes}))
    assert.equal(w.map.version,0)
  }
  assert.throws(()=>dispatch(w,{op:'walk'}))
  assert.throws(()=>dispatch(w,{op:'preview',changes:change}))
  assert.throws(()=>w.previewElements(change,1,[route]),/stale/)
})

test('same blockage as live motor in the technical probe even when the centre ray is clear',async()=>{
  const {config}=await loadProbe(),w=createWorld(config)
  const changes=[{id:'threshold',set:{opening:{width:.5}}}]
  const routes=[{id:'runway',points:[[0,0,0],[0,0,-7]]}]
  const audit=w.previewElements(changes,0,routes)
  assert.equal(audit.before[0].pass,true)
  assert.equal(audit.pass,false)
  w.editElements(changes,0)
  assert.equal(w.trace([{from:[0,1.584,0],to:[0,1.584,-10],ignore:0}])[0].type,'actor')
  for(let i=0;i<180;i++)w.advance(1/120,()=>({z:1}))
  assert.ok(Math.abs(w.player.motor.position[2]-audit.routes[0].position[2])<1e-8)
  assert.equal(audit.routes[0].elementId,'threshold')
})

const add=({id,...spec})=>({id,add:spec})
const remove=id=>({id,remove:true})
test('building from empty, adding and removing solids affects only the named elements',()=>{
  let reserved=0,uploaded=0,reject=false
  const w=createWorld({}, {ensureMetric(preview){
    if(reject)throw Error('buffer full')
    if(preview)reserved++
    else uploaded++
  }})
  const request={op:'preview',expectedVersion:0,routes:both,changes:scene.elements.map(add)}
  const out=dispatch(w,request)
  assert.equal(out.pass,true)
  assert.deepEqual(out.before.map(r=>r.reason),['missing','unsupported'])
  assert.deepEqual(out.added,['floor','door','strip'])
  assert.equal(out.count,0)
  assert.equal(out.proposedCount,3)
  assert.equal(out.proposedBoxes,4)
  assert.equal(reserved,1)
  assert.equal(uploaded,0)
  assert.equal(w.map.version,0)
  reject=true
  assert.throws(()=>dispatch(w,{...request,op:'edit'}),/buffer full/)
  assert.equal(w.map.version,0)
  assert.equal(w.boxes.length,0)
  reject=false
  const made=dispatch(w,{...request,op:'edit'})
  assert.equal(uploaded,1)
  assert.deepEqual(made.routes,out.routes)
  const jamb=w.boxes[1]
  assert.throws(()=>w.editElements([remove('floor')],1,[line]),/unsupported/)
  assert.throws(()=>w.editElements([remove('door')],1),/parent/)
  const replace=[remove('floor'),add({...floor,id:'support'})]
  const moved=dispatch(w,{op:'edit',expectedVersion:1,changes:replace,routes:both})
  assert.deepEqual(moved.removed,['floor'])
  assert.deepEqual(moved.added,['support'])
  assert.deepEqual(moved.changed.map(q=>q.id),['support'])
  assert.equal(w.boxes[0],jamb)
  const solid={id:'temporary',add:{center:[0,1,-2],dimensions:[2,2,.1]}}
  assert.throws(()=>w.editElements([solid],2,[line]),/temporary/)
  w.editElements([solid],2)
  assert.equal(w.checkRoutes([line])[0].elementId,'temporary')
  w.editElements([remove('temporary')],3,[line])
  assert.equal(w.checkRoutes([line])[0].pass,true)
  assert.equal(uploaded,1)
  assert.equal(w.clock.tick,0)
})

test('offline revisions preserve unrelated fields and original item identity across insertions',()=>{
  const existing={...scene,music:{bpm:99}}
  const changes=[remove('floor'),add({...floor,id:'support'})]
  const preview=revise({scene:existing,changes,routes:both,preview:true})
  assert.deepEqual(preview.removed,['floor'])
  assert.deepEqual(preview.added,['support'])
  assert.equal(preview.changed.length,1)
  const r=revise({scene:existing,changes,routes:both})
  assert.equal(r.scene.elements[0],door)
  assert.equal(r.scene.elements[1],strip)
  assert.equal(r.scene.elements[2].id,'support')
  assert.equal(r.scene.music,existing.music)
  assert.equal(existing.elements[0],floor)
  const guarded=createWorld({...scene,requiredRoutes:[gate]})
  assert.throws(()=>guarded.editElements([remove('door'),remove('strip')],0),/missing/)
  assert.equal(guarded.map.version,0)
})

test('repeated previews isolate returned positions and recheck mutable legacy geometry',()=>{
  const w=createWorld({elements:[door],boxes:[{id:98,min:[-8,-1,-10],max:[8,0,8]}]})
  const consider=()=>w.previewElements(set({width:1.2}),0,[line])
  const first=consider()
  assert.equal(first.before[0].pass,true)
  first.before[0].position[0]=42
  first.before[0].from[1]=100
  assert.deepEqual(consider().before[0].position,[0,0,-6])
  assert.deepEqual(consider().before[0].from,[0,0,0])
  w.boxes[0].min[2]=-2
  const gap=consider()
  assert.equal(gap.before[0].reason,'unsupported')
  assert.equal(gap.routes[0].reason,'unsupported')
})

test('one-step undo/redo restores exact components, preserves clocks and rechecks occupied space',()=>{
  const w=createWorld(scene),initial=w.map
  assert.equal(w.history,null)
  const restore=(op,expectedVersion,routes)=>dispatch(w,{op,expectedVersion,routes})
  assert.throws(()=>restore('undo',0),/unavailable/)
  w.editElements([remove('strip'),remove('door')],0)
  assert.equal(w.history,'undo')
  assert.throws(()=>restore('undo',0),/stale/)
  w.player.motor.position.splice(0,3,1,0,-4)
  w.advance(1/120)
  assert.throws(()=>restore('undo',1),/intersects actor/)
  assert.equal(w.history,'undo')
  assert.equal(w.map.version,1)
  w.player.motor.reset([0,0,0])
  w.advance(1/120)
  const old=restore('undo',1,both)
  assert.equal(old.version,2)
  assert.equal(old.history,'redo')
  assert.equal(w.map.instances[1],initial.instances[1])
  assert.equal(w.map.boxes[1],initial.boxes[1])
  assert.deepEqual(old.added,['door','strip'])
  assert.throws(()=>restore('redo',2,both),/missing/)
  assert.equal(w.history,'redo')
  assert.equal(w.map.version,2)
  w.previewElements(set({offset:.1}),2,both)
  assert.equal(w.history,'redo')
  assert.deepEqual(restore('redo',2).removed,['door','strip'])
  assert.equal(w.map.version,3)
  restore('undo',3)
  w.editElements(set({offset:.3}),4)
  assert.equal(w.map.elements[2].center[0],.8)
  assert.throws(()=>restore('redo',5),/unavailable/)
  assert.equal(w.clock.tick,2)
  assert.equal(w.history,'undo')
})

test('paused insertion, removal and history update support without stepping time',()=>{
  const w=createWorld()
  assert.equal(w.player.motor.grounded,false)
  const addFloor={op:'edit',expectedVersion:0,changes:[add(floor)]}
  assert.equal(dispatch(w,{...addFloor,op:'preview'}).grounded,false)
  assert.equal(dispatch(w,addFloor).grounded,true)
  const id=w.player.motor.groundId
  assert.equal(id,w.boxes[0].id)
  const removed=dispatch(w,{op:'edit',expectedVersion:1,changes:[remove('floor')]})
  assert.equal(removed.grounded,false)
  assert.equal(w.player.motor.groundId,null)
  assert.equal(dispatch(w,{op:'undo',expectedVersion:2}).grounded,true)
  assert.equal(w.player.motor.groundId,id)
  assert.equal(dispatch(w,{op:'redo',expectedVersion:3}).grounded,false)
  assert.equal(w.clock.tick,0)
})
