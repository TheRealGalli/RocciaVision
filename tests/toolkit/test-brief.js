import test from 'node:test'
import assert from 'node:assert/strict'
import { info, run } from '../../engine/toolkit/brief.js'
import { profilePath } from '../../engine/profile-path.js'
import { shotPolicy } from '../../engine/shot-policy.js'
import { particleCamera } from '../../engine/particle-camera.js'
import { planCue } from '../../engine/core/cue.js'
import { directAct } from '../../engine/particle-score.js'

const base = {project:'officina',subject:'supporto',output:'film',source:{kind:'rvp',file:'assets/pezzo.rvp'}}
const audio = {path:'/Libreria/Brano',version:3,mixReady:true,signal:'kick'}
const steps = p => p.pipeline.map(s=>s.tool)
const by = (p,id) => p.pipeline.find(s=>s.id===id)
const read = (o,path) => path.split('.').reduce((a,k)=>a[k],o)

function substitute(s, responses) {
  const args = structuredClone(s.args)
  for (const [path,ref] of Object.entries(s.bind ?? {})) {
    const parts = path.split('.'), field = parts.pop()
    const dest = parts.reduce((v,k)=>v[k],args)
    assert.equal(dest[field],undefined)
    dest[field] = read(responses,ref)
    assert.notEqual(dest[field],undefined,ref)
  }
  return args
}
function verify(q) {
  const original = structuredClone(q)
  const p = run(q)
  assert.deepEqual(p,JSON.parse(JSON.stringify(p)))
  assert.deepEqual(q,original)
  const ids = new Set()
  for (const s of p.pipeline) {
    assert.ok(!ids.has(s.id) && s.check.length > 10)
    for (const ref of Object.values(s.bind ?? {})) assert.ok(ids.has(ref.split('.')[0]),ref)
    ids.add(s.id)
  }
  for (const o of p.outputs) assert.ok(ids.has(o.from.split('.')[0]))
  for (const alt of p.alternatives) {
    if (alt.example) continue
    const candidate = {...q,...alt.changes}
    for (const k of alt.remove) delete candidate[k]
    const checked = run(candidate)
    assert.equal(checked.status,alt.status)
    assert.deepEqual(checked.budget,alt.budget)
    assert.deepEqual(checked.blockers.map(b=>b.code),alt.blockers)
  }
  return p
}

test('hybrid example uses the actual profile solver, one shared recipe and separate jobs',()=>{
  const p = verify(info.example)
  assert.deepEqual(run(info.example),p)
  assert.equal(p.status,'planned')
  assert.deepEqual(p.outputs.map(o=>o.kind),['model','image','film'])
  assert.equal(p.budget.frames,120)
  const profile = profilePath(by(p,'profile').args)
  assert.deepEqual(substitute(by(p,'model'),{profile}).source,profile.source)
  assert.equal(steps(p).filter(t=>t==='particle_video').length,1)
  assert.equal(by(p,'image').args.name,by(p,'film').args.name)
  const responses = {catalog:{file:'assets/scelto.rvp'},film:{job:'film-2'},filmJob:{result:{files:['out/v2.mp4']}}}
  const preview = substitute(by(p,'sequenzaPreview'),responses)
  const saved = substitute(by(p,'sequenza'),responses)
  assert.deepEqual(saved,{project:p.project,...preview.recipe})
  assert.equal(saved.shots[0].source,responses.catalog.file)
  assert.equal(substitute(by(p,'filmJob'),responses).id,'film-2')
  assert.equal(substitute(by(p,'delivery'),responses).file,'out/v2.mp4')
})

test('asset conversion follows the returned path, including a renamed import',()=>{
  const p = verify({...base,source:{kind:'import',path:'/Studio/pezzo.glb'},revision:7})
  assert.equal(by(p,'model').tool,'asset')
  assert.equal(substitute(by(p,'catalog'),{model:{file:'assets/pezzo-2.rvp'}}).file,'assets/pezzo-2.rvp')
  assert.equal(by(p,'film').args.name,'sequenza-r7')
  assert.equal(by(p,'delivery').args.audio,false)
  assert.ok(!steps(p).includes('song'))
})

test('image, CPU pen preview, model-only and absent source stay distinct',()=>{
  const p = verify({...base,output:'image'})
  assert.equal(by(p,'image').args.as,'frame')
  assert.ok(!steps(p).some(t=>['asset','particles','delivery','quality'].includes(t)))
  assert.deepEqual(steps(verify({...base,output:'model',constraints:{gpu:false}})),['project','particle_catalog'])
  const ink = {...base,output:'image',source:{kind:'drawing',points:[[10,20],[100,80],[50,30]]}}
  assert.deepEqual(steps(verify(ink)),['project','references','pennino','pennino_prova','check','render','job'])
  assert.equal(steps(verify({...ink,constraints:{gpu:false}})).at(-1),'pennino_prova')
  const missing = verify({project:'sala',subject:'molla',output:'model'})
  assert.equal(missing.status,'needs-input')
  assert.deepEqual(steps(missing),['project','references','references'])
  assert.deepEqual(missing.outputs,[])
})

test('approved mix, binding and camera use the engine contract',()=>{
  const p = verify({...base,audio,output:'hybrid',target:'reel',duration:4,stillFrame:119,imageSize:[1080,1080]})
  assert.equal(by(p,'music').args.version,'3')
  assert.equal(by(p,'image').args.time,119/30)
  assert.equal(by(p,'delivery').args.audio,true)
  assert.deepEqual(by(p,'delivery').args.size,[1080,1920])
  assert.equal(steps(p).filter(t=>t==='particle_video').length,2)
  assert.equal(shotPolicy(by(p,'camera').args).status,'ready')
  const music = {file:'assets/s.wav',timing:'assets/timing.json'}
  for (const id of ['copertina','sequenza']) {
    const values = {music:{music},catalog:{file:base.source.file}}
    const saved = substitute(by(p,id),values)
    assert.deepEqual(saved.video.music,music)
    assert.deepEqual(saved,{project:p.project,...substitute(by(p,id+'Preview'),values).recipe})
    const shot = saved.shots[0]
    assert.ok(particleCamera(shot.camera))
    const cue = planCue({from:0,to:4,fps:30,hits:{kick:[2.1]},cue:shot.cue})
    assert.equal(cue.frame,63)
    assert.equal(cue.source,'kick')
    const result = directAct({world:'model',set:{spin:0}},shot)
    assert.match(JSON.stringify(result),/kick/)
  }
})

test('resource limits stop only incompatible work',()=>{
  for (const [q,code] of [
    [{constraints:{gpu:false}},'GPU'],[{audio:{...audio,mixReady:false}},'MIX'],
    [{constraints:{maxPoints:99}},'POINTS'],[{constraints:{maxPixels:700000}},'PIXELS'],
    [{constraints:{maxFrames:72}},'FRAMES'],[{audio,constraints:{ffmpeg:false}},'FFMPEG']
  ]) {
    const p = verify({...base,...q})
    assert.equal(p.status,'blocked')
    assert.ok(p.blockers.some(b=>b.code===code))
    assert.ok(!steps(p).some(t=>['song','render','delivery'].includes(t)))
  }
  const p = verify({...base,output:'hybrid',constraints:{ffmpeg:false}})
  assert.deepEqual(p.outputs.map(o=>o.kind),['model','image'])
  assert.ok(!by(p,'film'))
  const cap = verify({...base,output:'hybrid',duration:4,stillFrame:119,constraints:{maxFrames:60}})
  assert.deepEqual(cap.alternatives.find(a=>a.changes.fps).changes,{fps:15,stillFrame:59})
})

test('rejects invalid limits, paths, incompatible fields and non-JSON data',()=>{
  for (const patch of [
    {project:'../studio'},{subject:' '},{output:'video'},{revision:0},{extra:true},{size:[257,512]},{size:[256,259]},
    {size:[2160,2160]},{size:[1,1]},{duration:0.1},{fps:61},{count:'256'},{count:99},{count:1000001},
    {duration:NaN},{camera:'wrong'},{stillFrame:2},{output:'hybrid',stillFrame:180},{imageSize:[1080,1080]},
    {source:{kind:'import',path:'/tmp/../source.obj'}},{source:{kind:'import',path:'x.obj'}},{source:{kind:'rvp',file:'assets/../a.rvp'}},
    {source:{kind:'disc',script:'x'}},{source:{kind:'text',text:'a'.repeat(65)}},{source:{kind:'profile',points:[[0,0,0],[0,0,0]],radii:[1,2],unit:'cm'}},
    {constraints:{ffmpeg:'yes'}},{audio:{...audio,version:0}},{audio:{...audio,path:'/a/arrangements/v3.json'}},
    {output:'model',audio},{source:{kind:'drawing',points:[[1,1],[2,2]]}},{size:Array(2)},{source:new Date()},
    {input:Array(128).fill(Array(128).fill(0))}
  ]) assert.throws(()=>run({...base,...patch}))
  let access = 0
  assert.throws(()=>run({...base,get audio(){access++}}))
  assert.equal(access,0)
  assert.throws(()=>run(JSON.parse('{"__proto__":{}}')))
  for (const v of [null,undefined,()=>{},false,[],Object.create(base)]) assert.throws(()=>run(v))
})

test('bounded matrix of approaches and budgets, no hidden dependency or side effect',()=>{
  const sources = [base.source,{kind:'disc'},{kind:'text',text:'PROVA'},{kind:'import',path:'/Studio/forma.ply'}]
  let cases = 0
  for (const source of sources) for (const output of ['model','film','image','hybrid']) {
    for (const gpu of [false,true]) for (const ffmpeg of [false,true]) {
      for (const maxFrames of [12,180,54000]) {
        const p = verify({...base,output,source,constraints:{gpu,ffmpeg,maxFrames,maxPoints:4096}})
        assert.ok(p.pipeline.length <= 32)
        assert.ok(!by(p,'film') || (gpu && ffmpeg && maxFrames>=180))
        cases++
      }
    }
  }
  assert.equal(cases,192)
})

test('combined budgets yield a usable candidate and preserve the cover instant',()=>{
  const q = {...base,output:'hybrid',duration:6,stillFrame:179,size:[1920,1080],imageSize:[1080,1920],
    constraints:{maxFrames:90,maxPixels:600000,maxPoints:5000}}
  const p = verify(q)
  const fit = p.alternatives.find(a=>a.output==='hybrid' && a.status==='planned')
  assert.ok(fit)
  assert.equal(fit.budget.frames,90)
  assert.equal(fit.changes.stillFrame,89)
  assert.equal(fit.budget.points,5000)
  assert.ok(fit.budget.imagePixels<=600000 && fit.budget.pixelFrames<=90*600000)
})

test('real form checks reject generic spin and pass a supplied mechanical study to quality',()=>{
  const forms = {film:'prova-meccanica',family:'cerniera telescopica',mechanical:true,
    parts:[{name:'leva',parent:'base',motion:'piega',limit:'15 gradi',pivot:[0,0,0],material:'rame'}],
    scenes:[{silhouette:'doppio gomito',motion:'apertura',origin:'perno',return:'sede',detail:'giunto'}]}
  const p = verify({...base,forms})
  assert.deepEqual(by(p,'sequenzaQuality').args.forms,forms)
  const generic = {...forms,scenes:[{...forms.scenes[0],silhouette:'anello',motion:'rotazione'}]}
  const failure = verify({...base,forms:generic})
  assert.ok(failure.blockers.some(b=>b.code==='FORM_SPIN'))
  assert.ok(!steps(failure).includes('render'))
  assert.throws(()=>run({...base,forms:{...forms,parts:[]}}),/parts/)
  assert.throws(()=>run({...base,forms:{...forms,scenes:[{}]}}),/scenes/)
})

test('timing boundaries, signal fallbacks and extreme data sizes',()=>{
  for (const signal of ['bass','energy','snare','kick']) {
    const p = verify({...base,output:'hybrid',duration:900,fps:60,stillFrame:53999,
      audio:{...audio,signal},camera:'locked',size:[2160,256],count:1000000})
    const shot = by(p,'sequenza').args.shots[0]
    assert.equal(p.budget.frames,54000)
    assert.equal(shot.cue?.prefer,signal === 'bass' ? undefined : signal)
    assert.equal(shot.bindings[0].signal,signal)
    assert.ok(by(p,'sequenzaPreview').args.times.every(t=>t < 900))
  }
  const points = Array.from({length:128},(_,i)=>[i,50])
  verify({...base,output:'image',size:[256,256],source:{kind:'drawing',points}})
  assert.throws(()=>run({...base,output:'image',source:{kind:'drawing',points:[...points,[1,1]]}}))
  assert.throws(()=>run({...base,output:'image',source:{kind:'drawing',points:[[1,1],[1,1]]}}))
  assert.throws(()=>run({...base,subject:'---'}))
})

// Only invoke the pure MCP operations. Resolve all I/O bindings with fixtures.
import { registerSolids } from '../../mcp/solids.js'
import { registerWorkflow } from '../../mcp/workflow.js'
import { registerDelivery } from '../../mcp/delivery.js'
import { registerParticles } from '../../mcp/particles.js'

function registry() {
  const tools = new Map()
  const tool = (id,title,description,props,required,call) => tools.set(id,{props,required,call})
  const field = type => (description,extra={}) => ({type,description,...extra})
  const proj = {type:'string'}
  const context = {proj,work:proj,P:{},txt:x=>x,s:field('string'),n:field('number'),b:field('boolean')}
  for (const register of [registerSolids,registerWorkflow,registerDelivery,registerParticles]) register(tool,context)
  return tools
}

function schemaCheck({props,required},args) {
  function check(rule,v,key) {
    assert.ok(rule,key)
    if (rule.type==='array') {
      assert.ok(Array.isArray(v) && v.length>=rule.minItems && v.length<=rule.maxItems,key)
      v.forEach(item=>check(rule.items,item,key))
    } else if (rule.type==='integer') assert.ok(Number.isInteger(v),key)
    else if (rule.type==='object') assert.ok(v && typeof v==='object' && !Array.isArray(v),key)
    else assert.equal(typeof v,rule.type,key)
    if (rule.enum) assert.ok(rule.enum.includes(v),key)
    if (rule.minimum!==undefined) assert.ok(v>=rule.minimum,key)
    if (rule.maximum!==undefined) assert.ok(v<=rule.maximum,key)
  }
  for (const k of required) assert.ok(Object.hasOwn(args,k),k)
  for (const [k,v] of Object.entries(args)) check(props[k],v,k)
}

const pinScene = {size:[640,360],duration:1.25,fps:30,samples:2,
  objects:[{id:'pin',shape:'box',size:[.5,1,1]}],
  tracks:[{path:'objects.pin.rotation',keys:[[0,[0,0,0]],[1,[0,45,0]]]}]}
const pinBuild = {base:{objects:[{id:'pin',shape:'cylinder',size:[.8,1.3,.8]}]},
  lighting:{bounds:{min:[-.4,-.65,-.4],max:[.4,.65,.4]},camera:{eye:[3,2,5],target:[0,0,0],up:[0,1,0],fov:38},
    material:'metal',color:'#d6aa67',contrast:4}}
const solidBrief = {project:'officina',subject:'perno',output:'hybrid',revision:2,stillFrame:15,
  constraints:{gpu:false},source:{kind:'solid',name:'perno',scene:pinScene,grade:{contrast:.1},temporal:2}}

test('solid · registratori MCP, due sorgenti e tre uscite sulla stessa revisione',async()=>{
  const tools = registry()
  for (const input of [solidBrief,{...solidBrief,size:[320,240],source:{kind:'solid',build:pinBuild}}]) {
    const original = structuredClone(input)
    const [plan] = await tools.get('vision_toolkit').call({area:'brief',input})
    assert.deepEqual(input,original)
    assert.deepEqual(plan,JSON.parse(JSON.stringify(await run(input))))
    assert.equal(plan.status,'planned')
    const {budget} = plan
    const frames = input.source.scene ? 38 : 60
    assert.equal(budget.frames,frames)
    assert.equal(budget.surfaceSamples,budget.size[0]*budget.size[1]*budget.samples*(frames+1)*(input.source.temporal??1))
    assert.deepEqual(plan.pipeline.map(s=>s.id),['project','list','validate','inspect','preview','save','read',
      'model','modelJob','modelReceipt','catalog','image','imageJob','imageReceipt','film','filmJob','filmReceipt','delivery'])
    const answers={}, calls={}
    const name = input.source.name ?? 'solido'
    const files = {model:'assets/'+name+'-v000003.rvp',image:'images/'+name+'-v000008.png',film:'out/'+name+'-v000001.mp4'}
    const receipts = {model:41,image:43,film:45}
    for (const step of plan.pipeline) {
      const {id,tool} = step
      assert.ok(tools.has(tool),tool)
      const args = calls[id] = substitute(step,answers)
      schemaCheck(tools.get(tool),args)
      if (['validate','inspect','preview','save'].includes(id)) {
        const key = input.source.build ? 'build' : 'scene'
        assert.deepEqual(args[key],calls.validate[key])
        assert.equal(args.revision,undefined)
        assert.equal(args.op,id)
      }
      if (['validate','inspect'].includes(id)) {
        ;[answers[id]] = await tools.get('solid_studio').call(args)
      } else if (id==='save') answers.save={revision:7}
      else if (id in files) {
        assert.equal(args.op,id==='image'?'photo':id)
        answers[id]={job:'j-'+id,revision:7}
      } else if (tool==='job') {
        const kind = id.slice(0,-3)
        assert.deepEqual(args,{id:'j-'+kind,wait:20})
        answers[id]={state:'done',result:{revision:7,file:files[kind],receipt:{revision:receipts[kind]}}}
      }
    }
    assert.equal(answers.validate.frames,frames)
    assert.equal(answers.validate.objects,budget.objects)
    assert.deepEqual(answers.validate.size,budget.size)
    assert.equal(answers.inspect.steps,plan.inspection.steps)
    for (const id of ['read','model','image','film']) assert.equal(calls[id].revision,7)
    for (const id of ['preview','image','film']) assert.equal(calls[id].backend,'cpu')
    for (const id of ['preview','model','image']) assert.equal(calls[id].seconds,.5)
    assert.equal(calls.film.seconds,undefined)
    for (const {kind,from} of plan.outputs) {
      assert.equal(read(answers,from),files[kind])
      assert.equal(calls[kind+'Receipt'].exportNumber,receipts[kind])
    }
    assert.equal(calls.catalog.file,files.model)
    assert.deepEqual(calls.delivery,{project:input.project,file:files.film,size:budget.size,fps:30,duration:frames/30,audio:false})
    delete answers.modelJob.result.receipt
    assert.throws(()=>substitute(by(plan,'modelReceipt'),answers))
  }
})

test('solid · limiti della singola uscita, posa e camera interpolata',async()=>{
  const source={kind:'solid',scene:{objects:[{}]}}
  const p=await run({...solidBrief,source,size:[641,359],constraints:{maxPoints:99,ffmpeg:false,maxFrames:1}})
  assert.deepEqual(p.blockers.map(b=>b.code),['POINTS','EVEN','FRAMES','FFMPEG'])
  assert.deepEqual(p.outputs.map(o=>o.kind),['image'])
  assert.ok(!by(p,'delivery') && !by(p,'catalog'))
  const limited=await run({...solidBrief,source,constraints:{maxPoints:123,maxPixels:1000}})
  assert.deepEqual(limited.outputs.map(o=>o.kind),['model'])
  assert.equal(by(limited,'model').args.points,123)
  const gpu=await run({...solidBrief,source:{...source,backend:'gpu'}})
  assert.equal(gpu.blockers[0].code,'GPU')
  assert.ok(!by(gpu,'preview'))
  const scene={duration:1,fps:4,objects:[{id:'ball'}],
    tracks:[{path:'camera.eye',keys:[[0,[0,0,5]],[1,[0,0,-5]]]}]}
  for(const steps of [1,4]) {
    const bad=await run({...solidBrief,stillFrame:2,source:{kind:'solid',scene,steps}})
    assert.equal(bad.blockers[0].code,'CAMERA')
    assert.ok(!by(bad,'preview') && !by(bad,'save'))
  }
})

test('solid · rifiuta input ambigui, sorgenti fuori limite e accessori',async()=>{
  const s = solidBrief.source
  for(const patch of [{source:{kind:'solid'}},{source:{...s,build:pinBuild}},{source:{...s,seconds:0}},
    {source:{...s,revision:3}},{source:{...s,grade:{wrong:1}}},{source:{...s,name:'../perno'}},
    {source:{...s,steps:33}},{source:{...s,temporal:9}},{source:{...s,shutter:-.1}},
    {source:{...s,scene:{objects:Array(2049).fill({})}}},{source:{kind:'solid',build:{assembly:{},recipes:{}}}},
    {source:{...s,cacheMiB:1025}},{size:[320,240]},{stillFrame:38},{audio},{count:99}])
    await assert.rejects(async()=>run({...solidBrief,...patch}))
  let touched=false
  assert.throws(()=>run({...solidBrief,source:{...s,scene:{get objects(){ touched=true }}}}))
  assert.equal(touched,false)
})

test('solid · assieme, ricetta, camera e sincronismo compilati come in solid_studio',async()=>{
  const studio=registry().get('solid_studio')
  for(const area of ['assembly','recipes','camera','sync']) {
    const {info} = await import('../../engine/toolkit/'+area+'.js')
    const build = {[area]:info.example}
    if (['camera','sync'].includes(area)) build.base={objects:[{id:'pin'}]}
    const p=await run({...solidBrief,output:'model',source:{kind:'solid',build}})
    assert.equal(p.status,'planned',area)
    const [v]=await studio.call(by(p,'validate').args)
    assert.equal(v.objects,p.budget.objects)
    assert.equal(v.tracks,p.budget.tracks)
    if (area==='assembly') assert.ok(Object.keys(v.idMap).length)
    if (build.base) assert.ok(v.tracks>0)
    assert.deepEqual(p.outputs.map(o=>o.kind),['model'])
    assert.equal(p.budget.surfaceSamples,0)
  }
})

test('solid · ricontrollo delle varianti e dei limiti su 64 combinazioni',async()=>{
  const source={...solidBrief.source,cacheMiB:0}
  let variants=0
  for (let bits=0;bits<64;bits++) {
    const constraints={maxPixels:bits&1?1000:300000,maxPoints:bits&2?99:30000,
      maxFrames:bits&4?37:38,ffmpeg:!(bits&8),gpu:!!(bits&16)}
    const input={...solidBrief,source:{...source,shutter:bits&32?0:.5},count:200,constraints}
    const p=await run(input)
    assert.equal(p.status,bits&15?'blocked':'planned')
    const expected=[]
    if (!(bits&2)) expected.push('model')
    if (!(bits&1)) expected.push('image')
    if (!(bits&13)) expected.push('film')
    assert.deepEqual(p.outputs.map(o=>o.kind),expected)
    assert.equal(!!by(p,'save'),!!expected.length)
    assert.deepEqual(p.alternatives.map(a=>a.output),bits&15?expected:[])
    for (const variant of p.alternatives) {
      variants++
      const candidate={...input,...variant.changes}
      for (const k of variant.remove) delete candidate[k]
      const actual=await run(candidate)
      assert.equal(actual.status,'planned')
      assert.deepEqual(actual.budget,variant.budget)
      assert.deepEqual(actual.outputs.map(o=>o.kind),[variant.output])
    }
  }
  assert.equal(variants,60)
})

test('solid · controllo del tempo di esposizione e confini di posa e dimensioni',async()=>{
  const source={kind:'solid',seconds:.4375,steps:1,temporal:2,shutter:1,scene:{
    duration:1,fps:4,objects:[{}],tracks:[{path:'camera.eye',keys:[[0,[0,0,5]],[1,[0,0,-5]]]}]}}
  const pose={project:'officina',subject:'sfera',output:'image',source}
  const bad=await run(pose)
  assert.equal(bad.blockers[0].code,'CAMERA')
  assert.ok(!by(bad,'preview'))
  const good=await run({...pose,source:{...source,shutter:0}})
  assert.equal(good.status,'planned')
  assert.equal(by(good,'image').args.seconds,source.seconds)
  const tiny={kind:'solid',scene:{objects:[{}],size:[16,17],fps:1,duration:.01},seconds:.01}
  assert.equal((await run({...pose,source:tiny})).status,'planned')
  await assert.rejects(async()=>run({...pose,source:{...tiny,seconds:.02}}))
  const max={kind:'solid',scene:{objects:[{}],size:[4096,4096],fps:60,duration:300,samples:256},temporal:8}
  const p=await run({...pose,source:max,output:'film',stillFrame:17999})
  assert.equal(p.budget.frames,18000)
  assert.equal(p.budget.surfaceSamples,4096*4096*256*8*18000)
})

test('solid · avvisi geometrici e limiti del documento prima della compilazione',async()=>{
  const scene={objects:[{id:'a'},{id:'b'}],camera:{eye:[0,0,.1],target:[0,0,0]}}
  const p=await run({...solidBrief,source:{kind:'solid',scene,steps:1}})
  assert.deepEqual(p.inspection,{steps:1,invalid:[],inside:[0],cropped:[0],contacts:[0]})
  assert.equal(p.status,'planned')
  const over={kind:'solid',scene:{objects:Array(600).fill('x'.repeat(500))}}
  await assert.rejects(async()=>run({...solidBrief,source:over}),/256 KiB/)
  const dense={kind:'solid',scene:{objects:Array(2000).fill(Array(12).fill(1))}}
  await assert.rejects(async()=>run({...solidBrief,source:dense}),/troppi valori/)
})
