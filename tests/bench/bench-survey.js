import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {distribution} from '../../engine/game/clock.js'
// No serialization or rendering. Alternating offsets on 544 matches, including
// the partial last page. Synthetic data only. Run with node --expose-gc.
assert.ok(global.gc,'add --expose-gc')
const elements=Array.from({length:1024},(_,i)=>({id:'b'+i,center:[i%32,2,-1-(i>>5)],dimensions:[1,1,1]}))
const w=createWorld({elements})
const memory=()=>{global.gc();const {heapUsed,rss,arrayBuffers}=process.memoryUsage();return {heapUsed,rss,arrayBuffers}}
for(const geometry of ['extent','parts','solid']){
  const ms=[],request={op:'survey',expectedVersion:0,query:{geometry,limit:64,bounds:{min:[0,1,-17],max:[31,3,-.5]}}}
  const before=memory()
  for(let i=0;i<10100;i++){
    request.query.offset=i%9*64
    const t=performance.now(),p=dispatch(w,request)
    if(i>=100)ms.push(performance.now()-t)
    assert.equal(p.survey.total,544)
    assert.equal(p.survey.elements[0].id,'b'+request.query.offset)
  }
  const after=memory()
  assert.equal(w.map.version,0)
  assert.ok(after.arrayBuffers-before.arrayBuffers<65536&&after.heapUsed-before.heapUsed<2*1024*1024)
  console.log(JSON.stringify({geometry,ms:distribution(ms),before,after}))
}
