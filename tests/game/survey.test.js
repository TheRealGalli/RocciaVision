import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'

function scene(){
  return createWorld({
    boxes:[{min:[-10,-1,-15],max:[10,0,15]}],
    elements:[
      {id:'gate',center:[0,2,-10],dimensions:[6,4,1],opening:{width:2,height:3}},
      {id:'steps',center:[8,2,-10],dimensions:[2,4,4],stairs:{axis:'z',reverse:true,count:4},lamp:{}},
      {id:'sign',center:[0,4.5,-10],dimensions:[1,1,1],solid:false,lamp:{},
        attach:{to:'gate',anchor:'openingTop'}},
      {id:'post',center:[-5,1,-10],dimensions:[1,2,1]}
    ]
  })
}
const survey=(w,query,expectedVersion=w.map.version)=>dispatch(w,{op:'survey',expectedVersion,query}).survey
const ids=(w,query)=>survey(w,query).elements.map(e=>e.id)
const bounds=(min,max)=>({min,max})

test('survey distinguishes empty doorway, lintel and jambs, returning the authored element once',()=>{
  const w=scene()
  const gap=bounds([-1,0,-10.5],[1,3,-9.5])
  assert.deepEqual(ids(w,{bounds:gap}),['gate'])
  for(const geometry of ['solid','parts']){
    assert.deepEqual(ids(w,{geometry,bounds:gap}),[])
    for(const box of [
      bounds([-1.01,0,-10.5],[1,3,-9.5]),
      bounds([-1,0,-10.5],[1.01,3,-9.5]),
      bounds([-1,0,-10.5],[1,3.01,-9.5]),
      bounds([-4,0,-11],[4,4,-9])
    ]){
      const page=survey(w,{bounds:box,geometry})
      assert.deepEqual(page,{offset:0,total:1,next:null,elements:[w.map.elements[0]]})
    }
  }
  // The fixed floor belongs to the world, not to the authored map.
  assert.deepEqual(ids(w,{geometry:'solid',bounds:bounds([-1,-1,-11],[1,0,-9])}),[])
})

test('survey follows actual reverse Z steps and requires positive overlap on all axes',()=>{
  const w=scene()
  const above=bounds([7,1,-9],[9,4,-8])
  assert.deepEqual(ids(w,{bounds:above,geometry:'extent'}),['steps'])
  for(const geometry of ['solid','parts']){
    const find=box=>ids(w,{geometry,bounds:box,kind:'stairs'})
    assert.deepEqual(find(above),[])
    assert.deepEqual(find(bounds([7,.99,-9],[9,4,-8])),['steps'])
    assert.deepEqual(find(bounds([7,3.9,-12],[9,4,-11])),['steps'])
    assert.deepEqual(find(bounds([9,0,-12],[10,4,-8])),[])
    assert.deepEqual(find(bounds([7,0,-8],[9,4,-7])),[])
    assert.deepEqual(find(bounds([7,0,-12],[9,4,-8])),['steps'])
  }
})

test('survey combines independent kind and geometry filters before pagination',()=>{
  const w=scene()
  assert.deepEqual(ids(w,{kind:'opening'}),['gate'])
  assert.deepEqual(ids(w,{kind:'stairs'}),['steps'])
  assert.deepEqual(ids(w,{kind:'box'}),['sign','post'])
  assert.deepEqual(ids(w,{kind:'lamp'}),['steps','sign'])
  assert.deepEqual(ids(w,{geometry:'solid',kind:'lamp'}),['steps'])
  assert.deepEqual(ids(w,{geometry:'parts',kind:'lamp'}),['steps','sign'])
  const query={kind:'lamp',geometry:'parts',limit:1,bounds:bounds([-2,0,-13],[10,6,-7])}
  assert.deepEqual(survey(w,query),{offset:0,total:2,next:1,elements:[w.map.elements[1]]})
  assert.deepEqual(survey(w,{...query,offset:1}),{offset:1,total:2,next:null,elements:[w.map.elements[2]]})
  assert.deepEqual(survey(w,{...query,offset:2}),{offset:2,total:2,next:null,elements:[]})
})

test('survey reads attached children at their resolved positions and rejects stale versions after edit and undo',()=>{
  const w=scene()
  const old={geometry:'parts',bounds:bounds([-.5,4,-10.5],[.5,5,-9.5])}
  const moved={geometry:'parts',bounds:bounds([3.5,4,-10.5],[4.5,5,-9.5])}
  assert.deepEqual(ids(w,old),['sign'])
  assert.deepEqual(ids(w,{...old,geometry:'solid'}),[])
  dispatch(w,{op:'edit',expectedVersion:0,changes:[{id:'gate',set:{center:[4,2,-10]}}]})
  assert.throws(()=>survey(w,old,0),/stale/i)
  assert.deepEqual(ids(w,old),[])
  assert.deepEqual(ids(w,moved),['sign'])
  dispatch(w,{op:'undo',expectedVersion:1})
  for(const version of [0,1])assert.throws(()=>survey(w,old,version),/stale/i)
  assert.deepEqual(ids(w,old),['sign'])
  assert.deepEqual(ids(w,moved),[])
  assert.equal(w.history,'redo')
  assert.equal(w.map.version,2)
})

test('survey pages a full map in author order, including a partial final page',()=>{
  const elements=Array.from({length:1024},(_,i)=>({id:'b'+i,center:[i,2,-4],dimensions:[1,1,1]}))
  const w=createWorld({elements})
  const first=dispatch(w,{op:'survey',expectedVersion:0}).survey
  assert.deepEqual(first,{offset:0,total:1024,next:32,elements:w.map.elements.slice(0,32)})
  assert.equal(survey(w,{limit:64}).elements.length,64)
  for(let offset=0;offset<1024;offset+=63){
    const page=survey(w,{offset,limit:63,geometry:'solid'})
    assert.equal(page.total,1024)
    assert.equal(page.offset,offset)
    assert.equal(page.next,offset+63<1024?offset+63:null)
    assert.deepEqual(page.elements,w.map.elements.slice(offset,offset+63))
  }
  assert.deepEqual(survey(createWorld()),{offset:0,total:0,next:null,elements:[]})
})

test('survey rejects malformed requests without changing the map, game clock, player or query',()=>{
  const w=scene()
  w.advance(1/60,()=>({x:1}))
  const initial=w.map,state=dispatch(w,{op:'state'})
  for(const expectedVersion of [undefined,null,'0',.5,NaN]){
    assert.throws(()=>dispatch(w,{op:'survey',expectedVersion}))
  }
  for(const extra of [{changes:[{id:'gate',remove:true}]},{transform:{ids:['gate'],translate:[1,0,0]}}]){
    assert.throws(()=>dispatch(w,{op:'survey',expectedVersion:0,...extra}))
  }
  for(const query of [null,[],true,{unknown:0},{kind:'column'},{geometry:'mesh'},
    {limit:0},{limit:65},{limit:1.5},{limit:'2'},{offset:-1},{offset:.5},{offset:1025},{offset:Infinity},
    {bounds:null},{bounds:{}},{bounds:bounds([0,0],[1,1,1])},
    {bounds:bounds([0,0,0],[1,NaN,1])},{bounds:bounds([0,0,0],[1,1,Infinity])},
    {bounds:bounds([0,0,0],[1,1,0])},{bounds:bounds([0,2,0],[1,1,1])},
    {bounds:{min:[0,0,0],max:[1,1,1],unknown:true}}]){
    assert.throws(()=>survey(w,query),JSON.stringify(query))
  }
  const query={kind:'box',geometry:'parts',bounds:bounds([-9,0,-11],[0,6,-9])}
  const saved=structuredClone(query)
  assert.deepEqual(ids(w,query),['sign','post'])
  assert.deepEqual(query,saved)
  assert.equal(w.map,initial)
  assert.deepEqual(dispatch(w,{op:'state'}),state)
})

test('offline survey matches the live query, omits unrelated data and never applies changes',async()=>{
  const {revise}=await import('../../engine/game/map-check.js')
  const w=scene()
  const request={scene:{elements:w.map.elements,music:{timing:'local'},models:{},actors:[{}]},
    version:8,expectedVersion:8,survey:{kind:'opening',geometry:'solid'}}
  assert.deepEqual(revise(request),{version:8,survey:survey(w,request.survey)})
  assert.throws(()=>revise({...request,expectedVersion:7}),/stale/)
  for(const other of [{changes:[]},{transform:{}},{inspect:['gate']},{routes:[]}]){
    assert.throws(()=>revise({...request,...other}),/survey/)
  }
})
