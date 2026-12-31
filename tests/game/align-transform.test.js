import test from 'node:test'
import assert from 'node:assert/strict'
import {createMap} from '../../engine/game/map.js'

// Explicit coordinates for asymmetric envelopes. These expectations share
// neither the anchor resolver nor the yaw implementation with the engine.
const root={id:'root',center:[1,2,-4],dimensions:[2,4,2]}
const wall={id:'wall',center:[3,4,-2],dimensions:[8,6,10],
  opening:{axis:'z',offset:1.5,width:2,height:4},attach:{to:'root',anchor:'top'}}
const ramp={id:'flight',center:[20,1,7],dimensions:[10,4,8],stairs:{axis:'x',count:8,reverse:true}}
const marks={
  center:[3,4,-2],top:[3,7,-2],bottom:[3,1,-2],
  minX:[-1,4,-2],maxX:[7,4,-2],minZ:[3,4,-7],maxZ:[3,4,3],
  topMinX:[-1,7,-2],topMaxX:[7,7,-2],topMinZ:[3,7,-7],topMaxZ:[3,7,3],
  openingBase:[3,1,-.5],openingMin:[3,1,-1.5],openingMax:[3,1,.5],openingTop:[3,5,-.5]
}
// The same centre with dimensions [12,8,14], opening width 3, offset 1, height 5.
const enlarged={
  center:[3,4,-2],top:[3,8,-2],bottom:[3,0,-2],
  minX:[-3,4,-2],maxX:[9,4,-2],minZ:[3,4,-9],maxZ:[3,4,5],
  topMinX:[-3,8,-2],topMaxX:[9,8,-2],topMinZ:[3,8,-9],topMaxZ:[3,8,5],
  openingBase:[3,0,-1],openingMin:[3,0,-2.5],openingMax:[3,0,.5],openingTop:[3,5,-1]
}
const landings={stairsStart:[25,-1,7],stairsEnd:[15,3,7]}
const plus=(a,b)=>a.map((v,k)=>v+b[k])
const minus=(a,b)=>a.map((v,k)=>v-b[k])
const offset=[.125,-.25,.375]
const byId=(s,id)=>s.elements.find(e=>e.id===id)
const align=(from,to,extra={})=>({transform:{ids:['root'],align:{from,to},...extra}})
const marker=(to,anchor,point)=>({id:anchor,solid:false,dimensions:[.125,.125,.125],
  center:plus(point,offset),attach:{to,anchor}})
const quarter=n=>(4+n)%4
function project(p,from,to,n){
  const [x,y,z]=minus(p,from)
  return plus(to,[[x,y,z],[-z,y,x],[-x,y,-z],[z,y,-x]][quarter(n)])
}
function side(anchor,n){
  for(const cycle of [['maxX','maxZ','minX','minZ'],['topMaxX','topMaxZ','topMinX','topMinZ']]){
    const i=cycle.indexOf(anchor)
    if(i>=0)return cycle[(i+quarter(n))%4]
  }
  if([1,2].includes(quarter(n))){
    if(anchor==='openingMin')return 'openingMax'
    if(anchor==='openingMax')return 'openingMin'
  }
  return anchor
}

test('align resolves both ends of each face, top edge, centre, base and opening anchor in world metres',()=>{
  const map=createMap([wall,root,ramp]),prior=map.current
  const flight={id:'flight'}
  for(const [anchor,p] of Object.entries(marks)){
    const at={id:'wall',anchor}
    const direct=map.preview(align(at,flight))
    const opposite=map.preview(align(flight,at,{ids:['flight']}))
    assert.deepEqual(byId(direct,'wall').center,plus(wall.center,minus(ramp.center,p)),anchor)
    assert.deepEqual(byId(direct,'root').center,plus(root.center,minus(ramp.center,p)),anchor)
    assert.deepEqual(byId(opposite,'flight').center,p,anchor)
    assert.equal(byId(direct,'flight'),byId(prior,'flight'))
    assert.equal(byId(opposite,'wall'),byId(prior,'wall'))
  }
  for(const [anchor,p] of Object.entries(landings)){
    const at={id:'flight',anchor}
    assert.deepEqual(byId(map.preview(align({id:'root'},at)),'root').center,p)
    const back=map.preview(align(at,{id:'root'},{ids:['flight']}))
    assert.deepEqual(byId(back,'flight').center,plus(ramp.center,minus(root.center,p)))
  }
  assert.equal(map.current,prior)
  assert.equal(map.history,null)
})

for(const copying of [false,true])test('aligned '+(copying?'copy':'move')+' rotates attachment names and offsets through a later resize',()=>{
  const children=Object.entries(marks).map(([anchor,p])=>marker('wall',anchor,p))
  const prefix=copying?'east-':''
  for(let n=-3;n<=3;n++){
    const reports=[]
    const map=createMap([...children,wall,root,ramp],{
      validate(_,context){if(context.group)reports.push(context.group.align)}
    }),before=map.current
    const translate=[2.5,-.5,-1.25]
    const payload=align({id:'wall',anchor:'openingMin'},{id:'flight',anchor:'stairsEnd'},
      {quarterTurns:n,translate,...(copying?{copy:{prefix}}:{})})
    const saved=structuredClone(payload)
    const preview=map.preview(payload),after=map.edit(payload)
    assert.deepEqual(after.elements,preview.elements)
    assert.deepEqual(payload,saved)
    const target=plus(landings.stairsEnd,translate)
    const expectedReport={
      from:{id:'wall',anchor:'openingMin',point:marks.openingMin},
      to:{id:'flight',anchor:'stairsEnd',point:landings.stairsEnd},
      result:{id:prefix+'wall',anchor:side('openingMin',n),point:target},
      translate:minus(target,marks.openingMin)
    }
    assert.deepEqual(reports,[expectedReport,expectedReport])
    const at=p=>project(p,marks.openingMin,target,n)
    assert.deepEqual(byId(after,prefix+'root').center,at(root.center))
    assert.deepEqual(byId(after,prefix+'wall').center,at(wall.center))
    assert.deepEqual(byId(after,prefix+'wall').attach,{to:prefix+'root',anchor:'top'})
    for(const child of children){
      const moved=byId(after,prefix+child.id)
      assert.deepEqual(moved.center,at(child.center))
      assert.deepEqual(moved.attach,{to:prefix+'wall',anchor:side(child.id,n)})
    }
    const resize={dimensions:n%2?[14,8,12]:[12,8,14],opening:{
      width:3,offset:[1,2].includes(quarter(n))?-1:1,height:5}}
    const larger=map.edit([{id:prefix+'wall',set:resize}])
    for(const child of children){
      const expected=at(plus(enlarged[child.id],offset))
      assert.deepEqual(byId(larger,prefix+child.id).center,expected,child.id+' turn '+n)
    }
    if(copying)for(const e of before.elements)assert.equal(byId(larger,e.id),e)
    assert.equal(byId(larger,'flight'),byId(before,'flight'))
    assert.deepEqual(map.restore('undo',2).elements,after.elements)
    assert.deepEqual(map.restore('redo',3).elements,larger.elements)
  }
})

test('stairs retain their low and high semantic ends when copied, rotated and resized',()=>{
  const children=Object.entries(landings).map(([anchor,p])=>marker('flight',anchor,p))
  for(let n=0;n<4;n++){
    const map=createMap([root,wall,...children,ramp])
    const action=align({id:'flight',anchor:'stairsStart'},{id:'wall',anchor:'topMaxZ'},
      {ids:['flight'],copy:{prefix:'new-'},quarterTurns:n})
    const after=map.edit(action)
    const at=p=>project(p,landings.stairsStart,marks.topMaxZ,n)
    for(const child of children){
      const moved=byId(after,'new-'+child.id)
      assert.deepEqual(moved.attach,{to:'new-flight',anchor:child.id})
      assert.deepEqual(moved.center,at(child.center))
    }
    const resized=map.edit([{id:'new-flight',set:{dimensions:n%2?[8,6,14]:[14,6,8]}}])
    assert.deepEqual(byId(resized,'new-stairsStart').center,at(plus([27,-2,7],offset)))
    assert.deepEqual(byId(resized,'new-stairsEnd').center,at(plus([13,4,7],offset)))
    assert.deepEqual(byId(resized,'flight').center,ramp.center)
  }
})

test('an external attachment retains the original face when only its child aligns and rotates',()=>{
  const pin=marker('wall','topMinZ',marks.topMinZ)
  const map=createMap([pin,wall,root,ramp])
  const action=align({id:pin.id,anchor:'bottom'},{id:'flight',anchor:'stairsEnd'},
    {ids:[pin.id],quarterTurns:1})
  const placed=map.edit(action)
  const pinAfter=byId(placed,pin.id)
  assert.deepEqual(pinAfter.center,plus(landings.stairsEnd,[0,.0625,0]))
  assert.deepEqual(pinAfter.attach,pin.attach)
  const next=map.edit([{id:'wall',set:{dimensions:[12,8,14]}}])
  assert.deepEqual(byId(next,pin.id).center,plus(pinAfter.center,[0,1,-2]))
})

test('invalid align references, conflicting pivots and malformed data reject atomically',()=>{
  const map=createMap([wall,root,ramp]),before=map.current
  const from={id:'wall',anchor:'openingBase'},to={id:'flight',anchor:'top'}
  for(const value of [false,null,[],{}, {from},{to},{from,to,other:true},
    {from:null,to},{from,to:'flight'},{from:{id:'missing'},to},{from,to:{id:'missing'}},
    {from:{id:'flight'},to:{id:'wall'}},{from:{...from,other:1},to},
    {from,to:{...to,anchor:'unknown'}},{from:{id:'root',anchor:'openingTop'},to},
    {from,to:{id:'flight',anchor:'openingBase'}},{from:{id:'wall',anchor:'stairsEnd'},to}]){
    assert.throws(()=>map.edit({transform:{ids:['root'],align:value,translate:[1,0,0]}}))
    assert.equal(map.current,before)
  }
  assert.throws(()=>map.edit(align(from,to,{pivot:[0,0,0],quarterTurns:1})))
  assert.equal(map.current,before)
  assert.equal(map.history,null)
})

test('ordinary pivot turns update edge names identically and four turns restore the exact assembly',()=>{
  const children=Object.entries(marks).map(([anchor,p])=>marker('wall',anchor,p))
  const map=createMap([root,...children,wall])
  const prior=map.current,pivot=[2.5,-1,3.75]
  for(let n=1;n<=4;n++){
    const current=map.edit({transform:{ids:['root'],quarterTurns:1,pivot}})
    for(const child of children){
      const turned=byId(current,child.id)
      assert.deepEqual(turned.center,project(child.center,pivot,pivot,n))
      assert.equal(turned.attach.anchor,side(child.id,n))
    }
  }
  assert.deepEqual(map.current.elements,prior.elements)
  assert.deepEqual(map.current.boxes,prior.boxes)
})

test('a rotated copy snaps to its own source edge while the same target cannot move with the selection',()=>{
  let group
  const map=createMap([root,wall],{validate(_,context){group=context.group}})
  const from={id:'wall',anchor:'topMinX'},to={id:'wall',anchor:'topMaxZ'}
  assert.throws(()=>map.edit(align(from,to,{quarterTurns:1})))
  const after=map.edit(align(from,to,{quarterTurns:1,copy:{prefix:'new-'}}))
  const copied=byId(after,'new-wall')
  const [x,y,z]=copied.center
  assert.deepEqual([x,y+copied.dimensions[1]/2,z-copied.dimensions[2]/2],marks.topMaxZ)
  assert.deepEqual(group.align.result,{id:copied.id,anchor:'topMinZ',point:marks.topMaxZ})
  assert.deepEqual(group.align.to,{...to,point:marks.topMaxZ})
  assert.deepEqual(byId(after,'wall').center,wall.center)
})

test('XY aligns projected points while retaining each source depth and reporting its actual anchor',()=>{
  let group
  const map=createMap([wall,root,{id:'point',center:[20,1,-1],dimensions:[2,2,2]}],
    {dimension:2,validate(_,context){group=context.group}})
  const action=align({id:'wall',anchor:'topMinX'},{id:'point'},{translate:[.25,1,0]})
  const after=map.edit(action)
  assert.deepEqual(group.align.to,{id:'point',anchor:'center',point:[20,1,-1]})
  assert.deepEqual(group.align.result,{id:'wall',anchor:'topMinX',point:[20.25,2,-2]})
  assert.deepEqual(group.align.translate,[21.25,-5,0])
  assert.deepEqual(byId(after,'root').center,[22.25,-3,-4])
  assert.deepEqual(byId(after,'wall').center,[24.25,-1,-2])
  assert.throws(()=>map.edit({transform:{...action.transform,quarterTurns:1}}),/XY/)
  assert.throws(()=>map.edit({transform:{...action.transform,translate:[0,0,1]}}),/XY/)
})
