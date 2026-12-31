import test from 'node:test'
import assert from 'node:assert/strict'
import {createMap,metricRows,isMetricInstance} from '../../engine/game/map.js'

const stair={id:'flight',center:[1.25,1.1,-.5],dimensions:[5,2.2,3],stairs:{count:11}}
const wall={id:'wall',center:[6,0,0],dimensions:[4,3,.1],opening:{width:1,height:2}}
const cut=(set,id='flight')=>({id,set})
const add=({id,...spec})=>({id,add:spec})
const close=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<=tol,a+' vs '+b)
const ids=(s,id='flight')=>s.boxes.filter(b=>b.elementId===id).map(b=>b.id)
const corners=metricRows(24)

test('each tread is a full solid from the common base, with matching metric particle bounds',()=>{
  for(const axis of ['x','z'])for(const reverse of [false,true])for(const count of [1,2,11,64]){
    const {center,dimensions}=stair
    const k=axis==='x'?0:2,cross=2-k
    const {boxes,instances}=createMap([{...stair,stairs:{axis,reverse,count}}]).current
    assert.equal(boxes.length,count)
    assert.equal(instances.length,count)
    for(let i=0;i<count;i++){
      const box=boxes[i],v=instances[i],j=reverse?count-1-i:i
      assert.equal(v.component,i)
      assert.ok(isMetricInstance(v))
      assert.equal(box.elementId,stair.id)
      assert.equal(box.min[1],center[1]-dimensions[1]/2)
      close(box.max[1],center[1]-dimensions[1]/2+(i+1)*dimensions[1]/count)
      close(box.min[k],center[k]-dimensions[k]/2+j*dimensions[k]/count)
      close(box.max[k],center[k]-dimensions[k]/2+(j+1)*dimensions[k]/count)
      close(box.min[cross],center[cross]-dimensions[cross]/2)
      close(box.max[cross],center[cross]+dimensions[cross]/2)
      if(i)assert.equal(reverse?box.max[k]:box.min[k],reverse?boxes[i-1].min[k]:boxes[i-1].max[k])
      const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
      for(let p=0;p<corners.length;p+=12){
        const point=v.rig.point(corners[p+11],corners.subarray(p,p+3))
        for(let d=0;d<3;d++){
          const x=v.position[d]+v.scale*point[d]
          lo[d]=Math.min(lo[d],x)
          hi[d]=Math.max(hi[d],x)
        }
      }
      for(let d=0;d<3;d++){
        close(lo[d],box.min[d],1e-6)
        close(hi[d],box.max[d],1e-6)
      }
    }
  }
})

test('stairs and original wall collider IDs remain distinct and stable across edits and slot reuse',()=>{
  const m=createMap([wall,stair,{...stair,id:'other',stairs:{count:64}}])
  const initial=m.current,original=ids(initial),other=ids(initial,'other')
  const tinted=m.preview([cut({tint:[.4,.2,.6]})])
  for(let i=3;i<14;i++)assert.equal(tinted.boxes[i],initial.boxes[i])
  assert.deepEqual(ids(initial,'wall'),[-1,-2,-3])
  assert.equal(new Set(initial.boxes.map(b=>b.id)).size,initial.boxes.length)
  assert.ok([...other,...original].every(id=>Number.isSafeInteger(id)&&id< -3072))
  const next=m.edit([{id:'wall',remove:true},cut({stairs:{reverse:true}})])
  assert.deepEqual(ids(next),original)
  assert.deepEqual(ids(next,'other'),other)
  assert.equal(next.boxes.at(-1),initial.boxes.at(-1))
  assert.equal(next.instances[0].rig,initial.instances[3].rig)
  assert.deepEqual(ids(m.edit([cut({stairs:{count:64}})])).slice(0,11),original)
  const restored=m.edit([cut({stairs:null}),add(wall)])
  assert.deepEqual(ids(restored),[-4])
  assert.deepEqual(ids(restored,'wall'),[-1,-2,-3])
  assert.ok(!Object.hasOwn(restored.elements[0],'stairs'))
  assert.deepEqual(ids(m.edit([cut({stairs:{count:11}})])),original)
})

test('stair edits normalize defaults, merge partial fields, preview and restore without mutating sources',()=>{
  const m=createMap(),old=m.current
  const actions=[add(stair),cut({stairs:{axis:'z'}}),cut({stairs:{count:4},lamp:{}})]
  const candidate=m.preview(actions)
  assert.equal(m.current,old)
  assert.deepEqual(candidate.elements[0].stairs,{count:4,axis:'z',reverse:false})
  assert.deepEqual(stair.stairs,{count:11})
  assert.ok(Object.isFrozen(candidate.elements[0].stairs))
  assert.equal(candidate.lamps.length,1)
  assert.throws(()=>m.edit(actions,0,()=>{throw Error('rejected')}),/rejected/)
  assert.equal(m.current,old)
  const committed=m.edit(actions)
  assert.deepEqual(committed.boxes,candidate.boxes)
  const converted=m.edit([cut({stairs:null,opening:{height:1,width:1}})])
  assert.equal(converted.boxes.length,3)
  assert.equal(m.restore('undo',2).boxes,committed.boxes)
  assert.equal(m.restore('redo',3).boxes,converted.boxes)
  const ghost=m.edit([cut({opening:null,stairs:{count:3},solid:false})])
  assert.deepEqual(ghost.elements[0].stairs,{count:3,axis:'x',reverse:false})
  assert.equal(ghost.boxes.length,0)
  assert.equal(ghost.instances.length,3)
})

test('stairsStart and stairsEnd attach to outside edges at base and summit after axis and direction changes',()=>{
  const parent={...stair,center:[0,1,0],dimensions:[6,2,4],stairs:{count:4}}
  const marker=(id,center)=>({id,center,dimensions:[.1,.1,.1],solid:false,attach:{to:'flight',anchor:id}})
  const m=createMap([marker('stairsStart',[-3,0,0]),marker('stairsEnd',[3,2,0]),parent])
  const points=s=>s.elements.slice(0,2).map(e=>e.center)
  const rotated=m.preview({transform:{ids:['flight'],quarterTurns:1,pivot:[0,0,0]}})
  assert.deepEqual(points(rotated),[[0,0,-3],[0,2,3]])
  assert.deepEqual(rotated.elements.slice(0,2).map(e=>e.attach.anchor),['stairsStart','stairsEnd'])
  const a=m.edit([cut({stairs:{reverse:true}})])
  assert.deepEqual(points(a),[[3,0,0],[-3,2,0]])
  const b=m.edit([cut({center:[2,3,1],dimensions:[6,4,8],stairs:{axis:'z'}})])
  assert.deepEqual(points(b),[[2,1,5],[2,5,-3]])
  assert.deepEqual(points(m.edit([cut({stairs:{count:7}})])),points(b))
  const prior=m.current
  assert.throws(()=>m.edit([cut({stairs:null})]),/requires stairs/)
  assert.equal(m.current,prior)
  assert.deepEqual(points(m.edit([cut({stairs:{reverse:false}})])),[[2,1,-3],[2,5,5]])
  const detached=m.edit([cut({stairs:null}),cut({attach:null},'stairsEnd'),cut({attach:null},'stairsStart')])
  assert.equal(detached.boxes.length,1)
})

test('nested stair attachments follow their parent without double-applying an offset',()=>{
  const high={...stair,id:'high',attach:{to:'flight',anchor:'stairsEnd'}}
  const low={...stair,attach:{to:'wall',anchor:'top'}}
  const m=createMap([high,low,wall]),prior=m.current
  const shift=cut({center:[8,2,2]},'wall')
  const after=m.edit([shift,cut({stairs:{count:5}},'high'),cut({stairs:{count:7}})])
  for(const id of ['flight','high']){
    const e=after.elements.find(el=>el.id===id)
    assert.deepEqual(e.center,stair.center.map(x=>x+2))
  }
  assert.equal(m.restore('undo',1).elements,prior.elements)
})

test('invalid stair options leave the previous version intact, including XY and millimetre limits',()=>{
  const m=createMap([stair],{dimension:2}),prior=m.current
  for(const stairs of [false,'x',[],{count:0},{count:-1},{count:65},{count:1.5},{count:'2'},
    {count:NaN},{reverse:1},{axis:'y'},{axis:'z'},{unknown:true}]){
    assert.throws(()=>m.edit([cut({stairs})]),/stairs/)
    assert.equal(m.current,prior)
  }
  assert.throws(()=>createMap([{...stair,stairs:{}}]),/count/)
  assert.throws(()=>createMap([{...stair,stairs:{axis:'z',count:3}}],{dimension:2}),/XY/)
  assert.throws(()=>m.edit([cut({opening:{width:1,height:1}})]),/opening/)
  assert.throws(()=>m.edit([cut({dimensions:[.0109,2,2]})]),/tread/)
  assert.throws(()=>m.edit([cut({dimensions:[2,.0109,2]})]),/rise/)
  assert.equal(m.current,prior)
  const exact=m.edit([cut({dimensions:[.009,.009,1],stairs:{count:9}})])
  assert.equal(exact.boxes.length,9)
})

test('preflight accounts for full flights on initial load, add and set, without leaking a partial batch',()=>{
  const flights=Array.from({length:1024},(_,i)=>({...stair,id:'s'+i,stairs:{count:64}}))
  assert.throws(()=>createMap(flights),/components/)
  const m=createMap(),empty=m.current
  assert.throws(()=>m.edit(flights.map(add)),/components/)
  assert.equal(m.current,empty)
  const full=m.edit(flights.slice(0,16).map(add))
  assert.equal(full.boxes.length,1024)
  assert.equal(new Set(full.boxes.map(b=>b.id)).size,1024)
  assert.throws(()=>m.edit([add(stair)]),/components/)
  assert.equal(m.current,full)
  const swapped=m.edit([add(stair),cut({stairs:{count:53}},'s0')])
  assert.equal(swapped.boxes.length,1024)
  const many=createMap(flights.map(({stairs,...box})=>box))
  const previous=many.current
  assert.throws(()=>many.edit(flights.map(({stairs,id})=>cut({stairs},id))),/components/)
  assert.equal(many.current,previous)
})
