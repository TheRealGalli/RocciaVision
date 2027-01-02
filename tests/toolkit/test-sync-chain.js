import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {avScore} from '../../engine/av-score.js'
import {run,info} from '../../engine/toolkit/sync.js'
import {build} from '../../engine/solids/build.js'
import {sceneAt} from '../../engine/solids/motion.js'

const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'sync-chain-')))
try{
  const actor={role:'director',actor:'studio'}
  const version='v7',name='trial'
  const {schema,seconds,...source}=info.example.timing
  // Write a real immutable chain, with the alternate timing field names
  // accepted by av_score. Preserve the exact bytes of the timing snapshot.
  const timing=JSON.stringify({...source,source:{by:'synthetic',version},
    schema:null,format:schema,seconds:null,duration:seconds,beatsPerBar:null,offset:null,
    sections:null,moments:null},null,2)+'\n'
  fs.writeFileSync(path.join(home,'clock.json'),timing)
  const av=args=>avScore(home,{name,...args})
  let current=await av({...actor,action:'init',timing:'clock.json',version,
    expectedRevision:0,fps:24,sampleRate:48000})
  for(const n of [1,2]){
    const next=await av({...actor,action:'publish',expectedRevision:n,events:[{id:'m'+n,at:n/4}]})
    assert.equal(next.parentSha256,current.sha256)
    current=next
  }
  async function read(){
    const score=await av({action:'read',revision:3})
    const verification=await av({action:'verify',revision:3})
    assert(verification.ok)
    assert.equal(verification.sha256,score.sha256)
    return {...info.example,score,verification,version,timing:fs.readFileSync(path.join(home,score.music.timing),'utf8')}
  }
  const input=await read()
  const previous=await av({action:'read',revision:2})
  const stale=await av({action:'verify',revision:2})
  assert.throws(()=>run({...input,score:{...input.score,file:previous.file}}),/revision file mismatch/)
  await assert.rejects(build({base:{objects:[{id:'pin'}]},sync:{...input,verification:stale}}),/revision or version mismatch/)
  const out=run(input)
  assert.equal(out.version,'v7')
  assert.equal(out.revision,3)
  assert.equal(out.samples[1].values['light.0.power'],5)
  assert.equal(out.samples[1].values['object.pin.center.y'],.0125)
  const {scene}=await build({base:{objects:[{id:'pin'}]},sync:input})
  assert.equal(sceneAt(scene,.3125).lights[0].power,5)
  assert.throws(()=>run({...input,timing:JSON.parse(timing)}),/timing SHA/)
  // Emulate an external writer using pretty-printed JSON for the last
  // revision. Only the original byte string can preserve this digest.
  const file=path.join(home,input.score.file)
  const raw=JSON.stringify(JSON.parse(fs.readFileSync(file,'utf8')),null,2)+'\n'
  fs.writeFileSync(file,raw)
  const pretty=await read()
  assert.throws(()=>run(pretty),/score SHA/)
  const exact=run({...pretty,score:raw})
  assert.deepEqual(exact.samples,out.samples)
  assert.notEqual(exact.sha256,out.sha256)
  assert.throws(()=>run({...pretty,score:raw,verification:input.verification}),/score SHA/)
  console.log('AV 3 revisions, v7, UTF-8 snapshot, nullable aliases and scene pose OK')
}finally{
  fs.rmSync(home,{recursive:true,force:true})
}
