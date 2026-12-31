// Exercise public CLI and stdio surfaces against an isolated, silent timing fixture.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'

const base=fileURLToPath(new URL('../../',import.meta.url))
const home=fs.mkdtempSync(path.join(os.tmpdir(),'vision-studio-06-'))
const project='prova',root=path.join(home,project),recipe=path.join(home,'call.json')
const env={...process.env,VISIONS_HOME:home,ROCCIA_VISION_TOOLS:''}
function exec(file,args,input,fail=false,extra={}) {
  const r=spawnSync(process.execPath,[path.join(base,file),...args],
    {cwd:base,env:{...env,...extra},encoding:'utf8',input,timeout:120000,maxBuffer:4*1024*1024})
  if(r.error) throw r.error
  assert.equal(r.status,fail?1:0,r.stderr+' '+r.stdout.slice(0,200))
  return fail?r.stderr:r.stdout
}
function cli(name,params,fail=false) {
  fs.writeFileSync(recipe,JSON.stringify(params))
  const result=exec('visions.js',[name,project,recipe],undefined,fail)
  return fail?result:JSON.parse(result)
}
function rpc(method,params,extra) {
  const input=JSON.stringify({jsonrpc:'2.0',id:10,method,params})+'\n'
  const response=JSON.parse(exec('mcp/server.js',[],input,false,extra))
  assert.equal(response.id,10)
  assert.equal(response.error,undefined,JSON.stringify(response.error))
  return response.result
}
function tool(name,args,fail=false) {
  const result=rpc('tools/call',{name,arguments:{project,...args}})
  const text=result.content[0].text
  assert.equal(result.isError,fail,text)
  return fail?text:JSON.parse(text)
}
function snapshot() {
  const list=[]
  function walk(dir) {
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})) {
      const file=path.join(dir,entry.name),rel=path.relative(root,file)
      if(entry.isDirectory()) { list.push(rel+'/'); walk(file) }
      else list.push(rel+' '+createHash('sha256').update(fs.readFileSync(file)).digest('hex')+' '+fs.statSync(file).mtimeMs)
    }
  }
  walk(root)
  return list.sort()
}
try {
  const expected=['studio_take','motion_rig','scene_set','av_score','av_edit']
  const defs=[]
  for(const scope of ['','full']) {
    const {tools}=rpc('tools/list',{}, {ROCCIA_VISION_TOOLS:scope})
    const names=tools.map(t=>t.name)
    assert.equal(new Set(names).size,names.length)
    for(const name of expected) {
      const schema=tools.find(t=>t.name===name)?.inputSchema
      assert.ok(schema?.required.includes('project'),name+' project')
      assert.equal(schema.additionalProperties,false)
      if(name==='av_score') assert.equal(schema.properties.expectedRevision.type,'integer')
    }
    defs.push(names.length)
  }
  assert.ok(defs[1]>=defs[0])
  exec('visions.js',['new',project])
  const data=JSON.parse(fs.readFileSync(path.join(base,'examples','av-score.json'),'utf8'))
  const timing=path.join(root,'assets','prova.timing.json')
  const raw=JSON.stringify(data.timing)
  fs.writeFileSync(timing,raw)
  const music={version:'v1',timing:'assets/prova.timing.json',start:.25}
  const plan={name:'arco',mode:'plan',kind:'vault',duration:4,fps:24,count:4096,
    size:[256,256],music,cue:'apertura',maxFrames:96,recipe:{bays:8}}
  const before=snapshot()
  const planned=cli('studio_take',plan)
  assert.deepEqual(planned,tool('studio_take',plan))
  assert.equal(planned.frames,96)
  assert.equal(planned.clock.frame,48)
  assert.equal(planned.clock.at,2)
  assert.equal(planned.clock.version,'v1')
  assert.equal(planned.geometryBytes,2*48*4096)
  assert.match(tool('studio_take',{...plan,music:{...music,version:'v2'}},true),/versione/i)
  assert.match(tool('studio_take',{...plan,music:{...music,timing:'../prova.json'}},true),/timing/i)
  assert.match(tool('studio_take',{...plan,cue:'assente'},true),/sezione/i)
  assert.match(cli('studio_take',{...plan,maxFrames:95},true),/budget/i)
  assert.match(cli('studio_take',{...plan,duration:5,maxFrames:200},true),/brano/i)
  assert.match(tool('av_score',{...data,expectedRevision:0.5},true),/integer/)
  assert.match(tool('av_score',{...data,expectedRevision:'0'},true),/integer/)
  assert.deepEqual(snapshot(),before,'Plans and rejected requests must leave no project files')
  const spec={...plan,mode:'proof'}
  const proof=tool('studio_take',spec)
  assert.equal(proof.frames,96)
  assert.equal(proof.revision,1)
  assert.equal(proof.parts,8)
  assert.ok(proof.model.endsWith('.rvp'))
  assert.ok(fs.statSync(path.join(root,proof.model)).size>=4096*48)
  assert.equal(fs.readFileSync(path.join(root,proof.sheet)).readUInt16BE(0),0xffd8)
  for(const f of ['ricetta','regia','qualita','risultato'])
    assert.ok(JSON.parse(fs.readFileSync(path.join(root,proof.folder,f+'.json'))))
  assert.equal(fs.existsSync(path.join(root,'out','arco.mp4')),false)
  const score=cli('av_score',{action:'read',name:'arco'})
  assert.equal(score.events[0].frame,planned.clock.frame)
  assert.equal(score.events[0].songSample,108000)
  assert.equal(score.clips[0].artifact,proof.work)
  assert.equal(score.music.start,music.start)
  assert.equal(tool('av_score',{action:'verify',name:'arco'}).ok,true)
  const immutable=snapshot()
  assert.match(cli('studio_take',spec,true),/esistente|usato/i)
  assert.match(tool('studio_take',spec,true),/esistente|usato/i)
  assert.deepEqual(snapshot(),immutable,'An existing proof must never be replaced')
  const initial=tool('av_score',data)
  assert.equal(initial.revision,1)
  const request={action:'request',role:'director',actor:'regia',expectedRevision:1,
    request:{id:'pause',to:'music',at:{frame:48},message:'Verificate lo stacco.'}}
  const next=cli('av_score',request)
  assert.equal(next.revision,2)
  assert.equal(next.parentSha256,initial.sha256)
  assert.match(tool('av_score',request,true),/conflitto/)
  assert.equal(tool('av_score',{action:'read',revision:1}).sha256,initial.sha256)
  assert.equal(tool('av_score',{action:'timeline',kind:'request',limit:1}).rows[0].sample,96000)
  assert.equal(fs.readFileSync(timing,'utf8'),raw)
  console.log('Studio 0.6 · '+defs.join('/')+' strumenti, CLI e MCP, piano muto, tavola GPU, partitura e immutabilità')
} finally { fs.rmSync(home,{recursive:true,force:true}) }
