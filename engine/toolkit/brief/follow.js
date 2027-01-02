// Standard MCP tools/call results. All I/O and review decisions belong to the
// caller. Only job polls and successive catalogue pages may repeat a step.
import { createHash } from 'node:crypto'
import { check, integer } from './input.js'
import { filmFrames } from '../../solids/frame-count.js'
import { normalizeScene } from '../../solids/schema.js'

function read(record,path) {
  for (const key of path.split('.')) {
    check(record != null && Object.hasOwn(record,key),'manca '+path)
    record = record[key]
  }
  return record
}

function decode(id,reply) {
  check(reply && !reply.isError && Array.isArray(reply.content),id+' · errore MCP')
  const [text,image] = reply.content
  check(text?.type === 'text' && typeof text.text === 'string',id+' · manca il testo JSON')
  const mime = id === 'preview' ? 'image/jpeg' : id === 'detail' ? 'image/png' : null
  if (mime) check(image?.type === 'image' && image.mimeType === mime && typeof image.data === 'string' &&
    image.data.length > 0,id+' · manca il provino '+mime)
  let value
  try { value = JSON.parse(text.text) }
  catch { throw new TypeError('brief · '+id+' · JSON non valido') }
  check(value && typeof value === 'object' && Array.isArray(value) === (id === 'list'),id+' · risposta inattesa')
  return value
}

const digest = scene => createHash('sha256').update(JSON.stringify(scene)).digest('hex')
const paths = {model:['assets','rvp'],photo:['images','png'],film:['out','mp4']}

function verifyJob(job,op,name,revision,scene,frames) {
  const result = job.result
  check(result?.op === op && result.revision === revision,job.id+' · risultato o revisione errati')
  const [folder,ext] = paths[op]
  const prefix = folder+'/'+name+'-'
  check(typeof result.file === 'string' && result.file.startsWith(prefix) && result.file.endsWith('.'+ext) &&
    /^v(?!000000)[0-9]{6}$/.test(result.file.slice(prefix.length,-ext.length-1)),job.id+' · file inatteso')
  integer(result.receipt?.revision,1,999999,job.id+' · result.receipt.revision')
  if (op === 'model') {
    check(Array.isArray(result.partIds) && result.partIds.length === scene.objects.length && scene.objects.every((o,i)=>o.id === result.partIds[i]),
      job.id+' · parti RVP discordanti')
  }
  if (op === 'film') check(result.frames === frames && result.container?.frames === frames,
    job.id+' · numero di fotogrammi errato')
}

export async function follow(plan,scene,{call,approve,maxPolls=180}={}) {
  check(plan.status === 'planned','piano bloccato · '+plan.blockers.map(b=>b.code).join(', '))
  check(typeof call === 'function' && typeof approve === 'function','servono call e approve')
  integer(maxPolls,1,10000,'maxPolls')
  const results = Object.create(null), proofs = {}, jobs = new Set()
  const name = plan.pipeline.find(s=>s.id==='save').args.name
  // The worker normalizes the JSON read back from disk before hashing it.
  const hash = digest(normalizeScene(JSON.parse(JSON.stringify(scene))))
  let revision
  for (const {id,tool,args,bind} of plan.pipeline) {
    const params = {...args}
    for (const [key,path] of Object.entries(bind ?? {})) params[key] = read(results,path)
    if (id === 'save') {
      const ok = await approve({...proofs,project:plan.project,name,history:results.list,
        validation:results.validate,inspection:results.inspect,warnings:plan.warnings})
      check(ok === true,'provino non approvato, salvataggio interrotto')
    }
    let polls = 0
    for (;;) {
      const reply = await call({name:tool,arguments:structuredClone(params)})
      const data = decode(id,reply)
      if (id === 'project') check(data.project === plan.project,'progetto discordante')
      if (id === 'validate') check(data.objects === scene.objects.length && data.tracks === scene.tracks.length &&
        data.samples === scene.samples && data.fps === scene.fps && data.frames === filmFrames(scene) &&
        JSON.stringify(data.size) === JSON.stringify(scene.size),'validate · scena discordante')
      if (id === 'inspect') check(data.steps === plan.inspection.steps &&
        Array.isArray(data.frames) && data.frames.length === data.steps && data.frames.every(f=>f.camera && !f.camera.degenerate),'inspect · pose non valide')
      if (id === 'preview' || id === 'detail') {
        check(data.op === id && data.seconds === params.seconds,id+' · posa discordante')
        proofs[id] = {meta:data,image:reply.content[1]}
      }
      if (id === 'save') {
        integer(data.revision,1,999999,'save.revision')
        revision = data.revision
        check(data.file === 'Solidi/'+name+'/v'+String(revision).padStart(6,'0')+'.json','save · file discordante')
      }
      if (id === 'read') check(data.revision === revision && data.scene && digest(data.scene) === hash,
        'read · scena diversa dal provino approvato')
      if (tool === 'solid_studio' && Object.hasOwn(paths,params.op)) {
        check(data.revision === revision && data.state === 'running' && typeof data.job === 'string' &&
          /^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$/.test(data.job) && !jobs.has(data.job),id+' · avvio job incoerente')
        jobs.add(data.job)
      }
      if (tool === 'job') {
        check(data.id === params.id && data.work === plan.project+'/'+name,id+' · job discordante')
        if (data.state === 'running') {
          check(++polls < maxPolls,id+' · limite di attesa, controlla job '+params.id+' prima di procedere')
          continue
        }
        check(data.state === 'done',id+' · job '+params.id+' interrotto o fallito')
        const start = plan.pipeline.find(s=>s.id === bind.id.split('.')[0])
        verifyJob(data,start.args.op,name,revision,scene,plan.budget.frames)
      }
      if (params.op === 'receipt') {
        const job = results[bind.exportNumber.split('.')[0]].result
        check(data.name === name && data.op === job.op && data.revision === revision && data.sceneSha256 === hash &&
          data.result?.file === job.file && data.result.revision === revision && data.result.op === job.op,
          id+' · ricevuta discordante')
      }
      if (id === 'catalog') {
        const offset = params.offset ?? 0, total = scene.objects.length
        const n = Math.min(params.limit,total-offset)
        check(data.file === params.file && data.offset === offset && data.count === plan.budget.points &&
          data.totalParts === total && Array.isArray(data.parts) && data.parts.length === n && data.parts.every((p,i)=>p.id===offset+i+1) &&
          data.more === total-offset-n,'catalog · gruppi RVP discordanti')
        if (data.more) { params.offset = offset+n; continue }
      }
      if (id === 'delivery') check(['pass','review'].includes(data.status),'delivery · verifica fallita')
      results[id] = data
      break
    }
  }
  return {status:results.delivery?.status === 'review' ? 'review' : 'done',revision,sceneFile:results.save.file,
    outputs:plan.outputs.map(({kind,from,folder})=>({
      kind,folder,file:read(results,from),job:results[kind].job,
      exportNumber:results[kind+'Job'].result.receipt.revision,receipt:results[kind+'Receipt']
    })),
    ...(results.delivery?{delivery:results.delivery}:{})}
}
