import assert from 'node:assert/strict'
import test from 'node:test'
import {dispatch} from '../../engine/game/commands.js'
import {createWorld} from '../../engine/game/world.js'
import {revise} from '../../engine/game/map-check.js'

const floor={id:'floor',center:[0,-.125,-4],dimensions:[14,.25,14]}
const door={id:'door',center:[0,1.5,-4],dimensions:[6,3,.25],
  opening:{axis:'x',width:2,height:2.5}}
const lamp={id:'lamp',center:[1.25,1,-3.75],dimensions:[.1,2,.05],solid:false,
  lamp:{offset:[0,.25,.5],shadow:1},attach:{to:'door',anchor:'openingMax'}}
const block={id:'block',center:[4,.5,-4],dimensions:[1,1,1]}
const config={elements:[floor,door,lamp,block],boxes:[{id:80,min:[-5,0,-5],max:[-4,2,-3]}]}
const shift=x=>({ids:['door'],translate:[x,0,0],requireClear:true})
const cmd=(transform,op='preview',expectedVersion=0)=>({op,expectedVersion,transform})
const inspect={op:'inspect',expectedVersion:0,ids:['door']}
test('group envelope includes children, contacts are per component, preview reports blockers without committing',()=>{
  const w=createWorld(config),before=w.map
  const group=dispatch(w,inspect).group
  assert.deepEqual(group.ids,['door','lamp'])
  assert.deepEqual(group.bounds.min,[-3,0,-4.125])
  assert.deepEqual(group.bounds.max,[3,3,-3.725])
  assert.equal(group.solidCount,3)
  assert.equal(group.clear,true)
  assert.deepEqual(group,revise({scene:config,inspect:['door']}).group)
  assert.equal(dispatch(w,cmd(shift(.5))).pass,true) // face contact
  const right=dispatch(w,cmd(shift(1)))
  assert.equal(right.pass,false)
  assert.deepEqual(right.group.previousBounds,group.bounds)
  assert.equal(right.group.overlapCount,1)
  assert.equal(right.group.overlaps[0].otherElementId,'block')
  assert.deepEqual(right.group.overlaps[0].min,[3.5,0,-4.125])
  assert.deepEqual(right.group.overlaps[0].max,[4,1,-3.875])
  assert.deepEqual(right.group,revise({scene:config,transform:shift(1),preview:true}).group)
  const left=dispatch(w,cmd(shift(-2)))
  assert.equal(left.group.overlaps[0].otherBox,80)
  assert.equal(left.group.overlaps[0].otherElementId,null)
  assert.equal(left.pass,false)
  assert.deepEqual(left.group,revise({scene:config,transform:shift(-2),preview:true}).group)
  assert.throws(()=>dispatch(w,cmd(shift(1),'edit')),/door overlaps block/)
  assert.throws(()=>revise({scene:config,transform:shift(-2)}),/overlaps box 80/)
  assert.equal(w.map,before)
  assert.equal(w.history,null)
  assert.equal(w.clock.tick,0)
  const allowed=dispatch(w,cmd({...shift(1),requireClear:false},'edit'))
  assert.equal(allowed.group.clear,false)
  assert.equal(allowed.version,1)
  assert.throws(()=>dispatch(w,inspect),/stale/)
  const after=dispatch(w,{...inspect,expectedVersion:1})
  assert.deepEqual(after.group.bounds,right.group.bounds)
  assert.equal(after.group.overlapCount,1)
})

test('aperture has no solid in the centre and internal overlaps do not block a group',()=>{
  const w=createWorld(config)
  const through={ids:['block'],translate:[-4,0,0],requireClear:true}
  assert.equal(dispatch(w,cmd(through,'edit')).group.clear,true)
  const moveTogether={ids:['door','lamp','block'],translate:[.25,0,0],requireClear:true}
  const moved=dispatch(w,cmd(moveTogether,'edit',1))
  assert.equal(moved.group.count,3)
  assert.equal(moved.group.clear,true)
  assert.equal(moved.group.solidCount,4)
  assert.equal(moved.lamps[0].position[0],1.5)
  assert.equal(moved.changedCount,3)
  const blockers=Array.from({length:80},(_,i)=>({...block,id:'b'+i}))
  const many=createWorld({elements:[door,...blockers]})
  const crowded=dispatch(many,cmd(shift(1)))
  assert.equal(crowded.group.overlapCount,80)
  assert.equal(crowded.group.overlaps.length,8)
  const all=dispatch(many,{...inspect,ids:blockers.map(b=>b.id)})
  assert.equal(all.group.ids,undefined)
  assert.equal(all.group.count,80)
  assert.equal(all.group.overlapCount,0)
})

test('offline rotations survive JSON round trips including local recovery offsets',()=>{
  const points=[{on:'floor',offset:[2,.5]},[1,0,-4]]
  const actor={position:[0,0,-3],recovery:{below:-2,points:[{on:'floor',offset:[1,0]}]}}
  const scene={elements:[floor],player:{recovery:{below:-2,points}},actors:[actor],music:{bpm:132}}
  const transform={ids:['floor'],quarterTurns:1,pivot:[0,0,-4]}
  const preview=revise({scene,transform,preview:true})
  assert.equal(preview.scene,scene)
  const result=revise({scene,transform})
  assert.deepEqual(result.group,preview.group)
  assert.deepEqual(result.scene.player.recovery.points,[{on:'floor',offset:[-.5,2]},[1,0,-4]])
  assert.deepEqual(result.scene.actors[0].recovery.points,[{on:'floor',offset:[0,1]}])
  assert.equal(result.scene.music,scene.music)
  assert.equal(result.scene.player.recovery.points[1],points[1])
  assert.deepEqual(scene.player.recovery.points[0].offset,[2,.5])
  const restored=JSON.parse(JSON.stringify(result.scene))
  const w=createWorld(restored)
  w.player.motor.position[1]=-5
  w.advance(1/120)
  assert.deepEqual(w.player.motor.position,[-.5,0,-2])
  let saved=restored
  for(let i=0;i<3;i++)saved=JSON.parse(JSON.stringify(revise({scene:saved,transform}).scene))
  assert.deepEqual(saved.player,scene.player)
  assert.deepEqual(saved.actors,scene.actors)
})

test('bad selectors, invalid plane, stale versions and unavailable recovery points leave the source intact',()=>{
  const w=createWorld(config),initial=w.map
  for(const ids of [[],['missing'],['block','block'],null,42])assert.throws(()=>dispatch(w,{...inspect,ids}))
  assert.throws(()=>dispatch(w,{op:'inspect',ids:['block']}),/expectedVersion/)
  assert.throws(()=>dispatch(w,cmd({...shift(1),requireClear:1})),/requireClear/)
  assert.throws(()=>revise({scene:config,changes:[],transform:shift(1)}),/choose/)
  assert.throws(()=>revise({scene:config,inspect:['door'],transform:shift(1)}),/inspect/)
  assert.throws(()=>revise({scene:config,version:4,expectedVersion:3,transform:shift(1)}),/stale/)
  assert.throws(()=>revise({scene:{dimension:2,elements:[floor]},transform:{ids:['floor'],translate:[0,0,.2]}}),/XY/)
  assert.throws(()=>revise({scene:{elements:[floor],player:{recovery:{below:-2,points:[[0,0,0]]}}},
    transform:{ids:['floor'],translate:[20,0,0]}}),/recovery/)
  assert.equal(w.map,initial)
})
