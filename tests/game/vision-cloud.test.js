import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import model from '../../engine/core/worlds/model.js'
import {packHeader,readPackInto,writeParticleRows} from '../../engine/particle-pack.js'
import {prepareGame} from '../../engine/game/host.js'
import {createWorld} from '../../engine/game/world.js'

const source='assets/check.rvp',metresPerUnit=.00002
const motion=[{firstPart:7,pivot:[1,2,3],rotate:[0,0,'60*p']}]
const rows=new Float32Array(256*12)
for(let i=0;i<256;i++)rows.set([i-31,2,3,.8,0,1,0,.2,1,.75,.3,i%2?7:0xffffff],i*12)

for(const storage of ['raw','exact','compact'])test('Vision shot uses the native '+storage+' prefix and local part units',async t=>{
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'vision-game-cloud-'))
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}))
  writeParticleRows(base,source,rows,{storage})
  const build={
    cloud:()=>assert.fail('an RVP must bypass sampling'),
    countOf:s=>packHeader(path.join(base,s)).count,
    readPack:(s,n,out)=>readPackInto(path.join(base,s),n,out)
  }
  for(const options of [{},{count:128},{count:512}]){
    const shot={source,...options,set:{motion}}
    const input={models:{shared:{shot,metresPerUnit,duration:1}},
      actors:[{key:'shared',position:[0,0,-4],fitParts:[{id:7}]}]}
    const before=structuredClone(input)
    const native=await model.data({set:{scene:source,...options,motion},build})
    const {config,clouds}=await prepareGame(base,input)
    const actual=clouds.get('shared'),count=Math.min(options.count??262144,256)
    assert.equal(native[0],count)
    // Native model.data starts with a four-float header. Compare decoded
    // rows, including compact quantization, in their original order.
    assert.deepEqual(actual,native.subarray(4,4+12*count))
    for(let i=11;i<actual.length;i+=12)assert.equal(actual[i],rows[i])
    assert.deepEqual(config.models,['shared'])
    assert.ok(!JSON.stringify(config).includes(source))
    const actor=createWorld(JSON.parse(JSON.stringify(config))).actors[1]
    assert.equal(actor.scale,metresPerUnit)
    assert.ok(actor.rig)
    const part=actor.parts[0]
    assert.equal(part.id,7)
    // Odd rows are part 7 and span a straight line in X.
    const lo=actual[12],hi=actual[12*(count-1)]
    assert.deepEqual(part.anchor,[(lo+hi)/2,actual[13],actual[14]])
    assert.equal(part.restRadius,(hi-lo)/2*metresPerUnit)
    assert.deepEqual(input,before)
  }
})
