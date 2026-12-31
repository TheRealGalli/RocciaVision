import {strict as assert} from 'node:assert'
import {planFields,compileFields,sampleFields,units,presets} from '../../engine/particle-fields.js'
import {directAct} from '../../engine/particle-score.js'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const keys=[{t:0,preset:'satin'},{t:2,preset:'plume',set:{pressure:60,drag:.4}}]
for(const path of ['../../mcp/server.js','../../mcp/visual.js']){
 const input=JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'particle_fields',arguments:{keys}}})+'\n'
 const {result}=JSON.parse(execFileSync(process.execPath,[fileURLToPath(new URL(path,import.meta.url))],{encoding:'utf8',input,timeout:60000}))
 assert(!result.isError,result.content[0].text)
 assert.deepEqual(JSON.parse(result.content[0].text),planFields(keys))
}
const i=units.indexOf('pressure'), stride=units.length
const values=sampleFields(keys,82)
assert.equal(values[i],26)
assert.equal(values[30*stride+i],43)
assert.equal(values[60*stride+i],60)
assert.equal(values[81*stride+i],60)
assert.equal(values.length,82*20)
assert(values.every(Number.isFinite))
for(const preset of Object.keys(presets)){
 const plan=planFields([{t:0,preset}])
 assert.equal(plan.shot.curves.length,4)
 directAct({world:'model',set:{}},{curves:plan.shot.curves})
}
for(const bad of [{drag:0},{strength:-1},{spring:NaN},{sweep:1e9},{unknown:2}]){
 assert.throws(()=>compileFields([{t:0,preset:'glass',set:bad}]))
}
assert.throws(()=>compileFields([...keys,...keys]))
assert.throws(()=>compileFields([{t:0,preset:'constructor'}]))
console.log('particle_fields: server, Visual, Strata, interpolation, boundaries and validation OK')
