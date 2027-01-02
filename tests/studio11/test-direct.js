import test from 'node:test'
import assert from 'node:assert/strict'
import {run,example} from '../../engine/studio11/direct.js'

const ask=(brief,options={})=>run({brief,...options})
const tools=new Set(['references','solid_studio','particle_catalog','particles','vision_preview','particle_video','song','render','job','delivery'])
function verify(input) {
  const snapshot=structuredClone(input)
  const p=run(input)
  assert.deepEqual(input,snapshot)
  assert.deepEqual(run(input),p)
  assert.deepEqual(JSON.parse(JSON.stringify(p)),p)
  assert.ok(['solid','particles','hybrid'].includes(p.mode))
  assert.ok(p.reasons.length)
  for(const s of p.phases) for(const tool of s.tools) assert.ok(tools.has(tool),tool)
  if(p.status==='planned') {
    assert.equal(p.questions.length,0)
    assert.equal(p.phases.at(-1).id,'verify')
    assert.ok(p.layers.length)
    assert.ok(p.compositing.action)
  } else {
    assert.ok(p.questions.length)
    assert.ok(!p.phases.some(s=>s.id==='output'))
  }
  return p
}

test('Italian brief, layer, timings, reusable candidates and mute output',()=>{
  const p=verify(example)
  assert.equal(p.mode,'hybrid')
  assert.equal(p.language,'it')
  assert.equal(p.objective,'film')
  assert.equal(p.compositing.strategy,'rvp-layer')
  assert.equal(p.constraints.points,48)
  assert.equal(p.constraints.duration,6)
  assert.equal(p.constraints.fps,24)
  assert.equal(p.constraints.audio,false)
  assert.deepEqual(p.reuse.selected.map(x=>x.id),['anello','luce'])
  assert.equal(p.reuse.selected[0].revision,3)
  assert.ok(p.limits.some(x=>x.includes('512')))
  assert.ok(!p.phases.flatMap(x=>x.tools).includes('song'))
})

test('IT/EN positive cues, exclusions, scope and non-exclusive emphasis',()=>{
  for (const [brief,expected] of [
    ['No particles. A product photo of a glass ring','solid'],
    ['Only particles with a glass ring','particles'],
    ['Non voglio particelle ma solo un prodotto solido','solid'],
    ['Without solids, a cloud of sparks','particles'],
    ['Not only solids but also particles','hybrid'],
    ['Non solo solidi ma anche particelle','hybrid'],
    ['Un ingranaggio con scintille e senza fumo','hybrid'],
    ['Avoid smoke, use a solid cylinder','solid'],
    ['Particle-free product photo','solid'],
    ['No solids, only particles','particles'],
    ['Una nuvola di punti senza solidi','particles'],
    ['Music video with a swarm of sparks','particles'],
    ['Film di un anello che si dissolve in polvere','hybrid'],
    ['A model of a steel gear','solid'],
    ['Piano di un prodotto metallico con 32 particelle','hybrid']
  ]) {
    const p=verify({brief})
    assert.equal(p.status,'planned',brief)
    assert.equal(p.mode,expected,brief)
  }
  assert.equal(ask('Create a photo of a glass product').language,'en')
  assert.equal(ask('No particles, just a solid product').constraints.excludeParticles,true)
  assert.equal(ask('Solo solidi, niente particelle').constraints.excludeParticles,true)
})

test('Conflicting instructions stop production, missing subject receives one question',()=>{
  for (const [brief,key,extra] of [
    ['Niente solidi né particelle','mode'],
    ['Only solids, add particles','mode'],
    ['Particles and no particles','mode'],
    ['Solo particelle','mode',{mode:'solid'}],
    ['Image of a ring and a film','output'],
    ['Film di 3 secondi a 24 fps','fps',{fps:25}],
    ['Film of a glass ring 641x359','even'],
    ['Particles in a video without GPU','backend'],
    ['Film di una sfera con musica senza audio','audio'],
    ['A glass ring and 1000 sparks','glassCloud'],
    ['Photo of a product at 5000x2048','surfaceBudget'],
    ['Reuse a solid cylinder','reuse',{reuse:false}],
    ['Film di un anello a 30 fps e 60 fps','fps'],
    ['No audio, just a video of sparks','audio',{audio:true}]
  ]) {
    const p=verify({brief,...extra})
    assert.equal(p.status,'blocked',brief)
    assert.ok(p.conflicts.includes(key),brief)
    assert.equal(p.phases.length,0)
  }
  const p=ask('Make a video')
  assert.equal(p.status,'needs-input')
  assert.equal(p.questions.length,1)
  assert.equal(p.phases[0].id,'study')
})

test('Scientific limits, optical limits, prior qualitative scope and negation',()=>{
  const p=verify({brief:'Scientific simulation of smoke in a video'})
  assert.equal(p.status,'needs-input')
  assert.equal(p.questions.length,1)
  assert.ok(p.limits.some(v=>v.includes('validation')))
  assert.equal(ask('Visualizzazione qualitativa di una simulazione fisica di fumo').status,'planned')
  assert.equal(ask('Film di fumo, senza verifica scientifica').scientific,false)
  assert.ok(ask('Foto di vetro con caustiche').limits.some(s=>s.includes('caustiche')))
})

test('Dense RVP conversion, film dimensions, delivery and still frame',()=>{
  for(const n of ['512','10k','10.000','10,000']){
    const p=verify({brief:'Film of a metal ring with '+n+' particles, 1920×1080 at 30 fps for 2.5 seconds'})
    assert.equal(p.compositing.strategy,'solid-to-rvp')
    assert.deepEqual(p.constraints.size,[1920,1080])
    assert.equal(p.constraints.duration,2.5)
    assert.equal(p.constraints.points,n==='512'?512:10000)
    assert.ok(p.phases.find(x=>x.id==='compositing').tools.includes('job'))
    assert.ok(p.phases.flatMap(x=>x.tools).includes('particle_video'))
  }
  assert.equal(ask('Anello con 511 particelle').compositing.strategy,'rvp-layer')
  assert.equal(ask('Foto di fumo').phases.find(x=>x.id==='output').action.includes('frame'),true)
  const audio=verify({brief:'Film di un anello con musica'})
  assert.deepEqual(audio.phases.at(-2).tools,['delivery','solid_studio'])
  assert.ok(audio.phases.at(-1).action.includes('sidecar'))
})

test('Reuse respects unavailable items, exclusions and priority of exact ID',()=>{
  const assets=[{kind:'solid',id:'pin',available:false},{kind:'solid',id:'blue',tags:['ring','product']},
    {kind:'solid',id:'ring',revision:4},{kind:'rvp',id:'fire',tags:['dust']}]
  const p=verify({brief:'A product photo of a ring with dust, no pin',assets})
  assert.deepEqual(p.reuse.selected.map(v=>v.id),['ring','fire'])
  assert.deepEqual(ask('A product photo of a ring, do not reuse existing models',{assets}).reuse.selected,[])
  assert.deepEqual(ask('Pin, no ring, no dust',{assets}).reuse.selected,[])
  assert.equal(ask('Blue ring with dust',{assets}).reuse.selected[0].id,'blue')
})

test('Bounded JSON inputs, no accessor invocation or non-finite output',()=>{
  for(const input of [null,'film',{}, {brief:'  '},{brief:'a'.repeat(2049)},{brief:3},{brief:'test',unknown:1},
    {brief:'test',fps:NaN},{brief:'test',duration:Infinity},{brief:'test',size:[128,3.2]},
    {brief:'test',size:Array(2)},{brief:'test',reuse:1},{brief:'test',mode:'other'},
    {brief:'test',assets:Array(65).fill({})},{brief:'test',assets:[{id:'../file',kind:'rvp'}]},
    {brief:'test',assets:[{id:'a',kind:'rvp'},{id:'a',kind:'solid'}]}]) assert.throws(()=>run(input),TypeError)
  let hit=false
  assert.throws(()=>run({get brief(){ hit=true }}))
  assert.equal(hit,false)
  for(const tail of [' fps',' particles','x120']) verify({brief:'Film of sparks '+ '9'.repeat(1900)+tail})
})

test('Explicit language, point budgets, backend and no silent replacement of a forbidden model format',()=>{
  const p=verify({brief:'Anello con 32 punti, senza GPU',language:'en',project:'studio'})
  assert.equal(p.language,'en')
  assert.equal(p.project,'studio')
  assert.equal(p.mode,'hybrid')
  assert.equal(p.constraints.backend,'cpu')
  assert.ok(p.reasons[0].includes('Point'))
  assert.ok(ask('Modello di soli solidi senza particelle').conflicts.includes('modelFormat'))
  for(const mode of ['solid','particles','hybrid']) for(const output of ['model','image','film'])
    for(const gpu of [false,true]) for(const audio of [false,true]) {
      const plan=verify({brief:'Studio di una forma',mode,output,gpu,audio})
      assert.equal(plan.mode,mode)
      assert.equal(plan.objective,output)
      if(audio && output!=='film') assert.equal(plan.status,'blocked')
    }
})
