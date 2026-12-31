import assert from 'node:assert/strict'
import {atlasPlan,atlasResult} from '../../engine/atlas.js'

const schemas = {
  atlas_list_models:['type','limit','offset'],
  atlas_get_model_info:['model','model_id'],
  atlas_get_upload_url:['filename_hint'],
  atlas_generate_image:['idempotency_key','confirmation_token','confirmed','why_this_model','model','params'],
  atlas_get_prediction:['prediction_id']
}
for (const task of ['model','character','photo','expression']) {
  const mesh = task === 'model' || task === 'character'
  for (const input of [undefined, 'assets/secret.jpg', '/Users/local/private/secret.png', 'asset://sample', 'https://example.org/ref.png']) {
    const prompt = 'neutral pose'
    const plan = atlasPlan({task,prompt,input})
    const byId = Object.fromEntries(plan.steps.map(s=>[s.id,s]))
    for (const s of plan.steps) {
      assert.ok(s.requires.length)
      assert.ok(schemas[s.tool] && Object.keys(s.arguments).every(k=>schemas[s.tool].includes(k)))
    }
    const local = input?.includes('secret') ?? false
    assert.equal(Boolean(byId.upload),local)
    assert.ok(!JSON.stringify(plan).includes('secret'))
    assert.equal(plan.provider,'atlas')
    assert.equal(plan.mode,'plan')
    assert.equal(plan.expected,mesh?'GLB':'still')
    assert.equal(byId.catalog.arguments.type,'Image')
    assert.equal(byId.schema.arguments.model,plan.model)
    const quote = byId.quote.arguments
    assert.ok(byId.quote.requires.includes('verified-auto-submit-off-or-preapproved-spend'))
    assert.equal(quote.model,plan.model)
    const ref = local?'$upload.url':input
    if (mesh) {
      assert.equal(quote.model,'tripo-h3.1/'+(input?'image':'text')+'-to-3d')
      assert.equal(quote.params.image_url,ref)
      assert.equal(quote.params.prompt,input?undefined:prompt)
      assert.equal(quote.params.quad,false)
      assert.equal(quote.params.face_limit,220000)
      assert.equal(quote.params.pbr,true)
    } else {
      assert.equal(quote.model,'bytedance/seedream-v4.5'+(input?'/edit':''))
      assert.deepEqual(quote.params.images,ref?[ref]:undefined)
      assert.equal(quote.params.prompt,prompt)
    }
    assert.equal(quote.confirmed,undefined)
    assert.deepEqual(byId.submit.arguments,{...quote,confirmed:true,idempotency_key:'$quote.idempotency_key',confirmation_token:'$quote.confirmation_token'})
    assert.ok(byId.submit.requires.includes('explicit-approval'))
    assert.equal(byId.poll.tool,'atlas_get_prediction')
  }
}
for (const task of ['video','music','gpu','__proto__']) assert.throws(()=>atlasPlan({task}))
for (const input of ['assets/../q.png','assets/a.wav','file:///secret.png','data:image/png,123','http://example.org/a.jpg','https://user:pass@example.org/x','https://example.org/ref.png?key=123']) {
  assert.throws(()=>atlasPlan({task:'model',input}))
}
assert.throws(()=>atlasPlan({task:'model',prompt:'a'.repeat(1025)}))
assert.equal(atlasPlan({task:'model'}).steps.length,2)
assert.equal(atlasPlan({task:'expression',input:'assets/ref.png'}).blocked,'prompt-required')
const quote={status:'confirmation_required',estimated_cost_usd:0.55,idempotency_key:'a',confirmation_token:'placeholder'}
assert.deepEqual(atlasResult({structuredContent:quote}),{state:'await-approval',estimatedUSD:0.55})
for(const x of [{estimate_partial:true},{estimated_cost_usd:NaN},{estimate_missing:['texture']},{repeat_of:{}},{confirmation_valid_seconds:0},{confirmation_token:null},{estimate_reason:'settles_on_usage'},{already_submitted:{}}]) {
  assert.equal(atlasResult({...quote,...x}).state,'stop')
}
for (const status of ['submitted','starting','processing']) {
  assert.equal(atlasResult({status,prediction_id:'pred123'}).step.arguments.prediction_id,'pred123')
}
assert.equal(atlasResult({...quote,already_submitted:{prediction_id:'pred123'}}).state,'poll')
assert.equal(atlasResult({status:'completed',transfer_pending:true,prediction_id:'pred123'}).state,'poll')
for(const x of [null,{status:'completed',outputs:[]},{status:'submitted',prediction_id:'../x'},{status:'failed',prediction_id:'pred123'},{isError:true,structuredContent:quote}]) assert.equal(atlasResult(x).state,'stop')
assert.deepEqual(atlasResult({status:'succeeded',outputs:['https://example.org/model.glb']}),{state:'inspect',outputs:1})
console.log('Atlas • hosted MCP plans and result gates OK')
