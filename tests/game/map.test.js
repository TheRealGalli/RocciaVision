import assert from 'node:assert/strict'
import test from 'node:test'
import {createMap,metricRows} from '../../engine/game/map.js'
import {createWorld} from '../../engine/game/world.js'
const wall={id:'partition',dimensions:[.15,3,7],center:[1.5,1.5,-1],opening:{axis:'z',height:2,width:1,offset:.3}}
const floor={id:'floor',dimensions:[10,.2,10],center:[0,-.1,0]}

test('projected extrema match the physical faces of every wall segment on both axes',()=>{
  const rows=metricRows(200), small=metricRows(24)
  assert.deepEqual(rows.slice(0,small.length),small)
  const map=createMap([wall,floor])
  const fixed=map.current.instances.at(-1)
  for(const offset of [1.5,-1.7,.3,0]){
    const {boxes,instances}=map.edit([{id:'partition',set:{opening:{offset}}}])
    assert.equal(instances.at(-1),fixed)
    for(const [index,b] of boxes.entries()){
      const v=instances[index],lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x)
      for(let i=0;i<rows.length;i+=12){
        const p=v.rig.point(rows[i+11],rows.subarray(i,i+3))
        for(let k=0;k<3;k++){
          const value=v.position[k]+v.scale*p[k]
          lo[k]=Math.min(lo[k],value);hi[k]=Math.max(hi[k],value)
        }
      }
      for(let k=0;k<3;k++){
        assert.ok(Math.abs(lo[k]-b.min[k])<1e-6)
        assert.ok(Math.abs(hi[k]-b.max[k])<1e-6)
      }
    }
  }
})

test('no wall insertion on a person, stale write, malformed vector or unrecognised key',()=>{
  const game=createWorld({elements:[wall,floor]})
  const before=game.map
  for(const patch of [{center:[0,1.5,0],opening:null},{dimensions:[1,NaN,2]},{center:[1,,2]},
    {opening:{wrong:1}},{scale:123},{coverage:-1},{coverage:2.1},{coverage:NaN},{solid:1},{tint:[-1,2,1]}]){
    assert.throws(()=>game.editElements([{id:'partition',set:patch}]))
    assert.equal(game.map,before)
  }
  game.editElements([{id:'partition',set:{opening:null}}],0)
  assert.equal(game.boxes.length,2)
  assert.throws(()=>game.editElements([{id:'partition',set:{solid:false}}],0),/stale/)
  assert.equal(game.map.version,1)
  assert.throws(()=>createMap([wall,wall]),/duplicate/)
  assert.equal(game.boxes.length,2)
})

test('legacy inputs survive 1000 replacements without extra colliders, instances or actor resets',()=>{
  const legacy={key:'legacy',scale:.005,position:[0,2,0]}
  const world=createWorld({elements:[wall,floor],instances:[legacy],boxes:[{id:7,min:[-5,-2,-5],max:[5,-1,5]}]})
  const same=world.player,ground=world.map.instances.at(-1)
  for(let i=0;i<1000;i++){
    world.editElements([{id:'partition',set:{opening:{width:1+i%100*.01}}}],i)
    world.frame()
    assert.equal(world.boxes.length,5)
    assert.equal(world.instances.length,5)
    assert.equal(world.instances[0],legacy)
    assert.equal(world.map.instances.at(-1),ground)
    assert.equal(world.player,same)
  }
})

test('chat revision preserves unrelated data and rejects stale or unsafe edits',async()=>{
  const {revise}=await import('../../engine/game/map-check.js')
  const scene={music:{bpm:122},elements:[wall,floor],actors:[{position:[0,0,0]}]}
  const changes=[{id:'partition',set:{opening:{width:1.75}}}]
  const changed=revise({scene,version:4,expectedVersion:4,changes})
  assert.equal(changed.scene.elements[0].opening.width,1.75)
  assert.equal(changed.scene.elements[0].opening.height,2)
  assert.equal(changed.scene.elements[1],floor)
  assert.equal(changed.scene.music,scene.music)
  assert.equal(changed.version,5)
  assert.equal(wall.opening.width,1)
  assert.throws(()=>revise({...changed,expectedVersion:4,changes}),/stale/)
  assert.throws(()=>revise({scene,changes:[{id:'partition',set:{id:'floor'}}]}))
})

const linked=[
  {id:'indicator',center:[1.6,1.9,-.15],dimensions:[.1,.1,.1],solid:false,attach:{to:'jamb',anchor:'top'}},
  {id:'jamb',center:[1.6,1,-.15],dimensions:[.1,2,.1],attach:{to:'partition',anchor:'openingMax'}},
  wall,floor
]
const widen=[{id:'partition',set:{opening:{width:2,offset:.55}}},{id:'jamb',set:{size:4}}]

// Freshly compiled rigs have distinct methods. Compare their actual GPU rows.
function geometry(snapshot){
  return {...snapshot,instances:snapshot.instances.map(({rig,...rest})=>({
    ...rest,matrices:rig.matrices.slice(),ranges:rig.ranges.slice()
  }))}
}

test('preview resolves linked edits before examination, then edit publishes equivalent geometry',()=>{
  const calls=[]
  const map=createMap(linked,{validate(s,{preview}){calls.push(['validate',s.version,preview])}})
  const before=map.current,prior=geometry(before)
  const examine=(s,{preview})=>{
    assert.equal(map.current,before)
    assert.equal(s.elements[0].center[2],.6)
    assert.equal(s.elements[1].size,4)
    calls.push(['examine',s.version,preview])
  }
  const candidate=map.preview(widen,0,examine)
  assert.equal(candidate.version,1)
  assert.equal(map.current,before)
  assert.deepEqual(geometry(before),prior)
  assert.equal(candidate.instances.at(-1),before.instances.at(-1))
  assert.equal(candidate.instances[0].rig,before.instances[0].rig)
  assert.deepEqual(geometry(map.preview(widen)),geometry(candidate))
  const committed=map.edit(widen,0,examine)
  assert.equal(map.current,committed)
  assert.deepEqual(geometry(committed),geometry(candidate))
  assert.deepEqual(calls,[
    ['validate',0,false],['validate',1,true],['examine',1,true],
    ['validate',1,true],['validate',1,false],['examine',1,false]
  ])
})

test('stale, invalid and rejected previews and edits never publish or invoke later callbacks',()=>{
  let validations=0,examinations=0
  const map=createMap(linked,{validate(s){
    validations++
    if(s.version&&s.elements[1].size===9)throw Error('not accepted')
  }})
  const before=map.current,prior=geometry(before)
  const examine=()=>{examinations++}
  for(const method of [map.preview,map.edit]){
    assert.throws(()=>method(widen,7,examine),/stale/)
    assert.throws(()=>method([{id:'partition',set:{opening:null}}],0,examine),/requires an opening/)
    assert.throws(()=>method([{id:'jamb',set:{size:9}}],0,examine),/not accepted/)
    assert.equal(map.current,before)
  }
  assert.equal(validations,3)
  assert.equal(examinations,0)
  assert.deepEqual(geometry(map.current),prior)
})

test('an examination veto preserves attachment origins, shared rigs and version',()=>{
  const map=createMap(linked)
  const before=map.current, prior=geometry(before)
  const rebind=[...widen,{id:'jamb',set:{center:[4,3,2],attach:{to:'floor'}}}]
  const veto=s=>{
    assert.equal(s.version,1)
    assert.equal(s.elements[1].attach.to,'floor')
    throw Error('rejected by examiner')
  }
  for(const method of [map.edit,map.preview]){
    assert.throws(()=>method(rebind,0,veto),/rejected by examiner/)
    assert.equal(map.current,before)
    assert.deepEqual(geometry(before),prior)
  }
  // An accepted probe is equally ephemeral, including any new binding.
  map.preview(rebind,0)
  assert.deepEqual(geometry(map.edit(widen,0)),geometry(createMap(linked).edit(widen)))
})

test('callbacks cannot nest publications or defer a veto past publication',()=>{
  const m=createMap(linked),before=m.current
  assert.throws(()=>m.preview(widen,0,()=>m.edit(widen)),/reentrant/)
  assert.throws(()=>m.edit(widen,0,async()=>{}),/synchronous callback/)
  assert.throws(()=>m.preview(widen,0,{}),/examine/)
  assert.equal(m.current,before)
  assert.equal(m.edit(widen).version,1)
})

const add=(id,spec={})=>({id,add:{center:[3,2,1],dimensions:[.2,.3,.4],...spec}})
const remove=id=>({id,remove:true})
const ids=s=>s.elements.map(e=>e.id)
const boxIds=(s,id)=>s.boxes.filter(b=>b.elementId===id).map(b=>b.id)

test('removing a middle element preserves live component slots, order and unchanged objects',()=>{
  const map=createMap([floor,{...floor,id:'spare'},wall,linked[1]])
  const initial=map.current
  const next=map.edit([remove('spare')])
  assert.deepEqual(ids(next),['floor','partition','jamb'])
  for(const field of ['elements','instances','boxes']){
    assert.equal(next[field][0],initial[field][0])
    for(let k=1;k<next[field].length;k++)assert.equal(next[field][k],initial[field][k+1])
  }
  // Both set and the recursive attachment resolver must use the retained
  // slots, not the new dense array indices.
  const final=map.edit([add('extra'),...widen])
  assert.deepEqual(ids(final),['floor','partition','jamb','extra'])
  assert.deepEqual(boxIds(final,'extra'),boxIds(initial,'spare'))
  assert.deepEqual(boxIds(final,'partition'),boxIds(initial,'partition'))
  assert.deepEqual(boxIds(final,'jamb'),boxIds(initial,'jamb'))
  assert.equal(final.elements[2].center[2],.6)
  assert.equal(final.instances[0],initial.instances[0])
  assert.equal(new Set(final.boxes.map(b=>b.id)).size,final.boxes.length)
})

test('structural preview, stale revisions and vetoes cannot publish a new index or consume slots',()=>{
  const map=createMap([wall,floor])
  const changes=[add('child',{attach:{to:'parent'}}),remove('partition'),add('parent'),
    {id:'child',set:{size:6}}]
  const before=map.current, preview=map.preview(changes,0)
  assert.deepEqual(ids(preview),['floor','child','parent'])
  assert.equal(preview.elements[1].size,6)
  assert.deepEqual(boxIds(preview,'child'),[-1])
  assert.deepEqual(boxIds(preview,'parent'),[-7])
  assert.equal(map.current,before)
  assert.throws(()=>map.edit(changes,0,()=>{throw Error('veto')}),/veto/)
  assert.throws(()=>map.preview([remove('child')]),/no such element/)
  assert.throws(()=>map.edit(changes,1),/stale/)
  assert.equal(map.current,before)
  const next=map.edit(changes)
  assert.deepEqual(geometry(next),geometry(preview))
  assert.deepEqual(map.edit([{id:'parent',set:{center:[5,5,5]}}]).elements[1].center,[5,5,5])
  assert.throws(()=>map.preview([remove('parent')],0),/stale/)
})

test('structural changes resolve final dependencies together, rejecting dangling references and cycles',()=>{
  const m=createMap(linked),initial=m.current
  for(const changes of [
    [remove('partition')],
    [remove('partition'),remove('jamb')],
    [add('loop',{attach:{to:'another'}}),add('another',{attach:{to:'loop'}})],
    [remove('partition'),add('new',{attach:{to:'partition'}})]
  ]){
    assert.throws(()=>m.edit(changes),/unknown parent|cycle/)
    assert.equal(m.current,initial)
  }
  const detached=[remove('partition'),{id:'jamb',set:{attach:null}}]
  const candidate=m.preview(detached)
  assert.equal(candidate.elements[1].attach,undefined)
  assert.deepEqual(geometry(m.edit(detached.slice().reverse())),geometry(candidate))
  const cleared=m.edit([remove('jamb'),remove('indicator'),remove('floor')])
  assert.deepEqual(ids(cleared),[])
  assert.equal(cleared.boxes.length,0)
  assert.deepEqual(m.edit([add('floor')]).boxes.map(b=>b.id),[-1])
})

test('mixed operations enforce exactly one valid action per change and keep the original version',()=>{
  const m=createMap([floor]),prior=m.current
  for(const change of [add('floor'),add('bad',{id:'foreign'}),add('bad',{dimensions:[0,1,1]}),
    remove('missing'),{id:'floor',remove:false},{id:'floor',remove:1},{id:'floor'},
    {id:'other',add:null},{...add('new'),remove:true},{...add('new'),set:{size:4}},
    {...remove('floor'),set:{solid:false}},{...remove('floor'),typo:true}]){
    assert.throws(()=>m.edit([change]))
    assert.equal(m.current,prior)
  }
  assert.throws(()=>m.edit([remove('floor'),remove('floor')]),/no such element/)
  assert.throws(()=>m.edit([remove('floor'),add('floor')]),/duplicate/)
  assert.throws(()=>m.edit([add('x'),add('x')]),/duplicate/)
  assert.equal(m.current,prior)
})

test('the 1024 element and component limits apply to the whole final batch',()=>{
  const m=createMap(Array.from({length:1024},(_,i)=>({...floor,id:'e'+i})))
  const before=m.current
  assert.throws(()=>m.edit([add('full')]),/1024/)
  assert.throws(()=>m.edit([remove('e10'),add('door',{dimensions:[2,2,.1],opening:{width:1,height:1}})]),/components/)
  assert.equal(m.current,before)
  const next=m.edit([add('last'),remove('e10')])
  assert.equal(next.elements.length,1024)
  assert.equal(next.elements.at(-1).id,'last')
  assert.equal(next.boxes.at(-1).id,before.boxes[10].id)
  assert.equal(next.boxes[10],before.boxes[11])
})

test('1000 successive replacements reuse the lowest free slot and preserve the surviving wall',()=>{
  const m=createMap([floor,wall]),before=m.current
  let old='floor'
  for(let i=0;i<1000;i++){
    const name='swap'+i
    const next=m.edit([add(name),remove(old)],i)
    assert.equal(next.boxes.length,4)
    assert.equal(next.boxes[3].id,-1)
    assert.equal(next.boxes[0],before.boxes[1])
    assert.equal(next.instances[0],before.instances[1])
    assert.deepEqual(ids(next),['partition',name])
    old=name
  }
})

test('grain changes only metric colour, preserving RVP layout and default rows',()=>{
  const base=metricRows(200),flat=metricRows(200,0),half=metricRows(200,.5)
  assert.deepEqual(base,metricRows(200,1))
  assert.deepEqual(half.slice(0,288),metricRows(24,.5))
  for(let i=0;i<base.length;i++){
    if(i%12>=8&&i%12<=10){
      assert.equal(flat[i],Math.fround(.82))
      assert.ok(Math.abs(half[i]-(flat[i]+base[i])*.5)<1e-7)
    }else{
      assert.equal(half[i],base[i])
      assert.equal(flat[i],base[i])
    }
  }
  for(const grain of [null,NaN,-.1,1.01,'1'])assert.throws(()=>metricRows(24,grain),/grain/)
})

const setLamp=(id,lamp)=>({id,set:{lamp}})
test('a metric lamp belongs to the whole element, with immutable defaults and local coordinates',()=>{
  const plain=createMap([wall,{...floor,lamp:null}]).current
  assert.deepEqual(plain.lamps,[])
  assert.ok(Object.isFrozen(plain.lamps))
  assert.ok(plain.elements.every(e=>!Object.hasOwn(e,'lamp')))
  const offset=[-.5,.25,1], color=[1,.25,.5]
  const map=createMap([{...wall,lamp:{}},floor])
  assert.equal(map.current.instances.length,4)
  assert.deepEqual(map.current.lamps,[{
    elementId:'partition',position:wall.center,radius:4,color:[1,1,1],intensity:1,shadow:0
  }])
  const state=map.edit([setLamp('partition',{offset,color,intensity:0,shadow:.35,radius:5})])
  offset[0]=22;color[1]=0
  const spec=state.elements[0].lamp, world=state.lamps[0]
  assert.deepEqual(spec,{offset:[-.5,.25,1],color:[1,.25,.5],intensity:0,shadow:.35,radius:5})
  assert.deepEqual(world,{elementId:'partition',position:[1,1.75,0],color:[1,.25,.5],intensity:0,shadow:.35,radius:5})
  for(const entry of [state.lamps,spec,spec.offset,spec.color,world,world.position,world.color])
    assert.ok(Object.isFrozen(entry))
  assert.throws(()=>{world.position[0]=10},TypeError)
  assert.deepEqual(map.edit([setLamp('partition',{intensity:3})]).lamps,[{...world,intensity:3}])
  const off=map.edit([setLamp('partition',null)])
  assert.equal(off.lamps.length,0)
  assert.ok(!Object.hasOwn(off.elements[0],'lamp'))
  const reset=map.edit([setLamp('partition',{intensity:2})])
  assert.deepEqual(reset.elements[0].lamp,{offset:[0,0,0],color:[1,1,1],intensity:2,shadow:0,radius:4})
})

test('attached lamps follow the final linked pose in previews, undo and redo',()=>{
  const map=createMap(linked)
  const before=map.current
  const changes=[setLamp('indicator',{offset:[.4,.1,.25]}),...widen,add('follower',{
    solid:false,attach:{to:'indicator'},lamp:{shadow:.5}
  })]
  const peek=map.preview(changes,0,s=>assert.deepEqual(s.lamps[0].position,[2,2,.85]))
  assert.equal(map.current,before)
  assert.equal(map.history,null)
  const first=map.edit(changes)
  assert.deepEqual(peek.lamps,first.lamps)
  assert.deepEqual(first.lamps.map(q=>q.elementId),['indicator','follower'])
  assert.deepEqual(first.lamps[1].position,[3,2,1])
  const moved=map.edit([{id:'partition',set:{center:[3.5,1.5,-1]}}])
  assert.deepEqual(moved.lamps[0].position,[4,2,.85])
  assert.deepEqual(moved.lamps[1].position,[5,2,1])
  assert.throws(()=>map.restore('undo',2,()=>{throw Error('veto')}),/veto/)
  assert.equal(map.current,moved)
  assert.equal(map.restore('undo',2).lamps,first.lamps)
  assert.equal(map.restore('redo',3).lamps,moved.lamps)
  const removed=map.edit([remove('follower'),setLamp('indicator',null)])
  assert.deepEqual(removed.lamps,[])
  assert.equal(map.restore('undo',5).lamps,moved.lamps)
})

test('light capacity counts fixed sources and checks only the final batch before publication',()=>{
  const one={...wall,lamp:{}},two={...floor,lamp:{intensity:0}}
  for(const reservedLights of [-1,.5,3,null,'1',NaN])
    assert.throws(()=>createMap([],{reservedLights}),/reservedLights/)
  assert.throws(()=>createMap([one],{reservedLights:2}),/too many lamps/)
  assert.throws(()=>createMap([one,two],{reservedLights:1}),/too many lamps/)
  assert.equal(createMap([floor],{reservedLights:2}).current.lamps.length,0)
  const m=createMap([one,two]),initial=m.current,third=add('third',{lamp:{}})
  for(const apply of [m.preview,m.edit]){
    assert.throws(()=>apply([third]),/too many lamps/)
    assert.equal(m.current,initial)
  }
  const swap=[third,remove('partition')]
  assert.throws(()=>m.edit(swap,0,()=>{throw Error('blocked')}),/blocked/)
  assert.equal(m.current,initial)
  const final=m.edit(swap)
  assert.deepEqual(final.lamps.map(q=>q.elementId),['floor','third'])
  assert.equal(final.lamps[0],initial.lamps[1])
  const fixed=createMap([one,floor],{reservedLights:1})
  assert.throws(()=>fixed.edit([setLamp('floor',{})]),/too many lamps/)
  assert.equal(fixed.edit([setLamp('floor',{}),setLamp('partition',null)]).lamps[0].elementId,'floor')
})

test('invalid lamp options never publish geometry, light data or history',()=>{
  const map=createMap([floor,wall])
  const before=map.edit([setLamp('floor',{offset:[10000,0,-10000],radius:1e6,intensity:16,shadow:1})])
  for(const bad of [false,[],42,{radius:0},{radius:.0009},{radius:1000001},{radius:Infinity},
    {intensity:null},{intensity:-.1},{intensity:16.01},{shadow:-1},{shadow:1.01},{shadow:NaN},
    {offset:[1,2]},{offset:[0,10001,0]},{offset:[0,0,-10001]},{offset:null},
    {color:[NaN,0,0]},{color:[-1,0,0]},{color:[0,,0]},{color:[0,0,1.1]},{position:[1,2,3]}]){
    assert.throws(()=>map.edit([...widen.slice(0,1),setLamp('floor',bad)]),/lamp/)
    assert.throws(()=>map.preview([add('trial',{lamp:bad})]),/lamp/)
    assert.equal(map.current,before)
    assert.equal(map.history,'undo')
  }
  assert.equal(map.restore('undo',1).lamps.length,0)
  assert.equal(map.edit([setLamp('partition',{radius:.001})]).lamps[0].radius,.001)
})
