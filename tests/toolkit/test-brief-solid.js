import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { executeSolid, run } from '../../engine/toolkit/brief.js'
import { normalizeScene } from '../../engine/solids/schema.js'
import { build } from '../../engine/solids/build.js'
import { registerSolids } from '../../mcp/solids.js'
import { registerWorkflow } from '../../mcp/workflow.js'

const input = {project:'officina',subject:'perno',revision:2,output:'hybrid',stillFrame:6,
  source:{kind:'solid',name:'perno',scene:{size:[160,120],fps:24,duration:1,samples:1,
    objects:[{id:'pin',shape:'box',size:[.005,1,.005]}]}}}
const files = {model:'assets/perno-v000003.rvp',photo:'images/perno-v000008.png',film:'out/perno-v000001.mp4'}
const numbers = {model:41,photo:43,film:45}
const txt = value => ({type:'text',text:JSON.stringify(value)})
const image = mimeType => ({type:'image',mimeType,data:'cHJvdmE='})

// The real callbacks receive a mock project only for the already completed job.
// No file access, server, sleeping, render or worker.
function simulate(change=()=>{}) {
  const calls=[], records=new Map(), tools=new Map(), polls=new Map()
  let scene, saved=false, active, finished, approved=false
  const tool=(name,title,description,props,required,fn)=>tools.set(name,fn)
  registerSolids(tool,{proj:{type:'string'},txt})
  const field=()=>({})
  registerWorkflow(tool,{P:{job:()=>finished,dir:()=>'.'},s:field,n:field,b:field,txt})
  async function respond(name,args) {
    const {op,revision}=args
    if (name==='project') return [txt({project:args.name})]
    if (name==='job') {
      assert.equal(args.id,'j-'+active)
      assert.equal(args.wait,20)
      const n=(polls.get(active)??0)+1
      polls.set(active,n)
      const job={id:args.id,project:'officina',name:'perno',work:'officina/perno',state:'running'}
      if (n<3) return [txt(job)]
      const receipt=numbers[active]
      const result={op:active,revision:7,file:files[active]}
      if (active==='model') result.partIds=scene.objects.map(o=>o.id)
      if (active==='film') Object.assign(result,{frames:24,container:{frames:24}})
      records.set(receipt,{schema:'roccia.solids.export/1',name:'perno',revision:7,op:active,
        result,renderSettings:{},sceneSha256:createHash('sha256').update(JSON.stringify(scene)).digest('hex')})
      finished={...job,state:'done',result:{...result,receipt:{revision:receipt}}}
      active=undefined
      return tools.get('job')(args)
    }
    if (name==='particle_catalog') {
      assert.equal(args.file,files.model)
      const offset=args.offset??0
      const parts=scene.objects.slice(offset,offset+args.limit).map((_,i)=>({id:i+offset+1}))
      return [txt({file:args.file,count:30000,totalParts:scene.objects.length,offset,parts,more:scene.objects.length-offset-parts.length})]
    }
    if (name==='delivery') {
      assert.deepEqual(args,{project:'officina',file:files.film,size:[160,120],fps:24,duration:1,audio:false})
      return [txt({status:'pass',frames:24,issues:[]})]
    }
    assert.equal(name,'solid_studio')
    if (op==='list') return [txt([{revision:6}])]
    if (op==='validate' || op==='inspect') return tools.get(name)(args)
    if (op==='preview' || op==='detail') {
      assert.equal(revision,undefined)
      assert.equal(saved,false)
      return [txt({op,seconds:args.seconds}),image(op==='preview'?'image/jpeg':'image/png')]
    }
    if (op==='save') {
      assert.ok(approved && !saved)
      assert.equal(revision,undefined)
      saved=true
      scene=args.build?(await build(args.build)).scene:normalizeScene(args.scene)
      scene=normalizeScene(JSON.parse(JSON.stringify(scene)))
      return [txt({revision:7,file:'Solidi/perno/v000007.json'})]
    }
    if (op==='receipt') {
      assert.equal(revision,undefined)
      assert.equal(args.exportNumber,finished.result.receipt.revision)
      return [txt(records.get(args.exportNumber))]
    }
    // Revision 8 is now latest and must never be selected implicitly.
    assert.equal(revision,7)
    if (op==='read') return [txt({scene,revision})]
    assert.ok(Object.hasOwn(files,op) && !active)
    active=op
    return [txt({state:'running',revision,job:'j-'+op})]
  }
  async function call({name,arguments:args}) {
    const key=args.op??name
    calls.push(key)
    const content=await respond(name,args)
    const value=JSON.parse(content[0].text)
    const response={content,isError:false}
    change(key,value,response)
    content[0]=txt(value)
    return response
  }
  function approve({preview,detail}) {
    assert.equal(preview.meta.seconds,.25)
    assert.equal(preview.image.mimeType,'image/jpeg')
    if (calls.includes('detail')) assert.equal(detail.image.mimeType,'image/png')
    approved=true
    return true
  }
  return {calls,call,approve}
}

test('brief · due sorgenti e tre job, provino e dettaglio, revisioni e ricevute distinte',async()=>{
  for(const source of [input.source,{kind:'solid',name:'perno',build:{base:{...input.source.scene,objects:[{id:'pin'}]}}}]) {
    const request={...input,source}, before=structuredClone(request)
    const sim=simulate()
    const result=await executeSolid(request,sim)
    assert.deepEqual(request,before)
    const plan=await run(request)
    assert.deepEqual(sim.calls,plan.pipeline.flatMap(s=>s.tool==='job'?['job','job','job']:[s.args.op??s.tool]))
    assert.equal(sim.calls.includes('detail'),!!source.scene)
    assert.equal(result.status,'done')
    assert.equal(result.revision,7)
    assert.equal(result.sceneFile,'Solidi/perno/v000007.json')
    assert.deepEqual(result.outputs.map(o=>o.job),['j-model','j-photo','j-film'])
    assert.deepEqual(result.outputs.map(o=>o.exportNumber),[41,43,45])
    assert.deepEqual(result.outputs.map(o=>o.file),Object.values(files))
    assert.ok(result.outputs.every(o=>o.receipt.revision===7))
  }
})

test('brief · arresto prima di save su MCP, immagine mancante, rifiuto o piano bloccato',async()=>{
  for (const [step,action] of [
    ['preview',(d,r)=>{r.isError=true}],['preview',(d,r)=>{r.content.pop()}],
    ['detail',(d,r)=>{r.content[1].mimeType='image/jpeg'}],['inspect',d=>{d.frames[0].camera.degenerate=true}],
    ['validate',d=>{d.objects++}],['preview',d=>{d.seconds=1}]
  ]) {
    const sim=simulate((k,d,r)=>{if(k===step)action(d,r)})
    await assert.rejects(executeSolid(input,sim),/brief/)
    assert.equal(sim.calls.at(-1),step)
  }
  const sim=simulate()
  await assert.rejects(executeSolid({...input,constraints:{ffmpeg:false}},sim),/bloccato/)
  assert.deepEqual(sim.calls,[])
  await assert.rejects(executeSolid(input,{...sim,approve:()=>false}),/approvato/)
  assert.equal(sim.calls.at(-1),'detail')
})

test('brief · non riparte dopo fallimento, numero mancante, risultato altrui o ricevuta errata',async()=>{
  for (const [step,action] of [
    ['save',d=>{delete d.revision}],['save',d=>{d.file='Solidi/perno/v000008.json'}],['read',d=>{d.revision++}],['read',d=>{d.scene.seed++}],
    ['model',d=>{d.revision++}],['model',d=>{delete d.job}],
    ...['failed','stopped','stopping','unknown'].map(state=>['job',d=>{d.state=state}]),
    ['job',d=>{d.id='altro'}],['job',d=>{d.work='altro/perno'}],
    ['job',d=>{d.state='done';delete d.result}],['job',d=>{if(d.result)d.result.revision++}],
    ['job',d=>{if(d.result)d.result.op='photo'}],['job',d=>{if(d.result)d.result.file='assets/../perno-v000003.rvp'}],
    ['job',d=>{if(d.result)delete d.result.receipt}],['job',d=>{if(d.result)d.result.receipt.revision=0}],
    ['receipt',d=>{d.result.file=files.film}],['receipt',d=>{d.sceneSha256='0'.repeat(64)}],
    ['receipt',d=>{d.revision++}],['particle_catalog',d=>{d.more++}],
    ['job',d=>{if(d.result?.op==='film')d.result.container.frames++}],['delivery',d=>{d.status='fail'}]
  ]) {
    const sim=simulate((k,d)=>{if(k===step)action(d)})
    await assert.rejects(executeSolid(input,sim),/brief/,step)
    assert.equal(sim.calls.at(-1),step)
  }
  const sim=simulate()
  await assert.rejects(executeSolid(input,{...sim,maxPolls:2}),/j-model/)
  assert.deepEqual(sim.calls.slice(-3),['model','job','job'])
})

test('brief · RVP su due pagine e controllo delivery con avvisi',async()=>{
  const sim=simulate()
  const scene={...input.source.scene,objects:Array.from({length:129},(_,i)=>({id:'pin'+i}))}
  const out=await executeSolid({...input,output:'model',source:{...input.source,steps:1,scene}},sim)
  assert.equal(out.outputs[0].file,files.model)
  assert.deepEqual(sim.calls.slice(-2),['particle_catalog','particle_catalog'])
  const warn=simulate((k,d)=>{if(k==='delivery')d.status='review'})
  assert.equal((await executeSolid({...input,output:'film'},warn)).status,'review')
  assert.ok(!warn.calls.includes('model') && !warn.calls.includes('photo'))
})

test('brief · foto singola della guida senza job di modello o film',async()=>{
  const request = {project:'officina',subject:'perno',output:'image',revision:2,
    source:{kind:'solid',name:'perno',seconds:.25,backend:'cpu',
      scene:{size:[320,240],objects:[{id:'pin',shape:'cylinder',size:[.8,1.3,.8]}]}}}
  const sim=simulate()
  const result=await executeSolid(request,sim)
  assert.deepEqual(sim.calls,['project','list','validate','inspect','preview','save','read',
    'photo','job','job','job','receipt'])
  assert.deepEqual(result.outputs.map(o=>[o.kind,o.job,o.file,o.exportNumber]),[['image','j-photo',files.photo,43]])
})
