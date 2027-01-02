import assert from 'node:assert/strict'
import {spawn,execFileSync} from 'node:child_process'
import {createInterface} from 'node:readline'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const cwd=fileURLToPath(new URL('../../',import.meta.url))
const tmp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'studio-solids-')))
const env={...process.env,VISIONS_HOME:tmp,VISIONS_GPU:'0',ROCCIA_AUTO_PREVIEW:'1',
  ROCCIA_VISION_TOOLS:'default',ROCCIA_MUSIC_LOCK:path.join(tmp,'test.lock')}
const server=spawn(process.execPath,['mcp/server.js'],{cwd,env,stdio:['pipe','pipe','inherit']})
const lines=createInterface({input:server.stdout})[Symbol.asyncIterator]()
let id=0
async function rpc(method,params={}){
  server.stdin.write(JSON.stringify({jsonrpc:'2.0',id:++id,method,params})+'\n')
  const reply=JSON.parse((await lines.next()).value)
  assert.equal(reply.id,id)
  assert(!reply.error,reply.error?.message)
  return reply.result
}
const request=(name,args)=>rpc('tools/call',{name,arguments:args})
async function call(name,args){
  const r=await request(name,args)
  assert(!r.isError,r.content[0].text)
  if(args.op==='preview')assert(r.content.some(item=>item.mimeType==='image/jpeg'&&item.data.length>100))
  return JSON.parse(r.content[0].text)
}
const project='workshop',p={project,name:'demo'}
const solid=(op,o={})=>call('solid_studio',{...p,op,...o})
const timeout=setTimeout(()=>{server.kill();throw Error('MCP test timeout')},90000)
try{
  await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{}})
  const {tools}=await rpc('tools/list')
  for(const name of ['vision_toolkit','solid_studio','job','particle_catalog'])
    assert(tools.some(t=>t.name===name),name)
  assert.equal((await call('vision_toolkit',{})).length,9)
  const {example}=await call('vision_toolkit',{area:'assembly'})
  assert((await call('vision_toolkit',{area:'assembly',input:example})).pass)
  assert((await request('vision_toolkit',{area:'../project'})).isError)
  await call('project',{name:project})
  const {example:sync}=await call('vision_toolkit',{area:'sync'})
  delete sync.times
  sync.grid={cues:true}
  const base={size:[32,24],objects:[{id:'pin'}],samples:1}
  const av=await solid('validate',{build:{base,sync}})
  assert.equal(av.frames,30)
  assert.equal(av.warnings,undefined)
  await call('av_score',{project,name:'cue',action:'init',expectedRevision:0,actor:'director',role:'director',
    version:sync.version,timing:sync.timing,fps:24})
  const verification=await call('av_score',{project,name:'cue',action:'verify',revision:1})
  const localBuild={base,sync:{local:true,version:sync.version,verification,bindings:sync.bindings,grid:sync.grid}}
  for(const op of ['validate','inspect','detail','preview']){
    const result=await solid(op,{build:localBuild,...(['preview','detail'].includes(op)?{backend:'cpu'}:{})})
    assert.equal(result.av.sha256,verification.sha256)
    assert.equal(result.av.version,sync.version)
    assert.equal(result.av.revision,1)
    if(op==='validate')assert.equal(result.frames,av.frames)
  }
  const build={base:{...base,duration:2},sync}
  for(const op of ['validate','inspect','preview','save']){
    const result=await solid(op,{name:'sync',build,...(op==='preview'?{backend:'cpu'}:{})})
    assert.match(result.warnings[0],/base.duration 2 s differs from AV duration 1 s/)
  }
  const brief=source=>call('vision_toolkit',{area:'brief',input:{project,subject:'filo',output:'image',
    constraints:{gpu:false},source:{kind:'solid',...source}}})
  const planned=await brief({build})
  assert(planned.warnings.some(w=>w.includes('base.duration 2 s differs from AV duration 1 s')))
  const thin={size:[33,32],samples:4,camera:{eye:[0,0,1000],fov:2*Math.atan(32/2000)*180/Math.PI},
    objects:[{shape:'box',size:[.125,36,.001]}],materials:{default:{color:'#ffffff',emission:1}},
    lights:[],background:'#000000',ambient:0}
  const risk=await brief({scene:thin})
  assert.equal(risk.status,'planned')
  const steps=risk.pipeline.filter(s=>s.id==='detail')
  assert.equal(steps.length,1)
  assert(risk.pipeline.indexOf(steps[0])<risk.pipeline.findIndex(s=>s.id==='save'))
  const probe=await call(steps[0].tool,steps[0].args)
  assert.equal(probe.backend,'cpu')
  assert.equal(probe.b.samples,8)
  assert.deepEqual(probe.fullBounds,{x:16,y:0,width:1,height:32})
  assert(!(await brief({scene:{...thin,samples:8}})).pipeline.some(s=>s.id==='detail'))
  const timed=await solid('read',{name:'sync'})
  assert.equal(timed.scene.duration,2)
  assert.equal(timed.scene.warnings,undefined)
  assert.equal(timed.scene.tracks.at(-1).keys.at(-1)[0],.999999999)
  const scene={size:[40,32],duration:.5,fps:6,samples:1,objects:[{id:'bead'}],
    tracks:[{path:'objects.bead.center',keys:[[0,[0,0,0]],[.5,[1,0,0]]]}]}
  assert.equal((await solid('validate',{example:'orbit'})).objects,72)
  assert.equal((await solid('inspect',{scene,steps:2})).frames.length,2)
  assert.equal(tools.find(t=>t.name==='solid_studio').inputSchema.properties.sweep.type,'boolean')
  const crossing={fps:2,duration:1,objects:[{id:'one',size:[1,1,1]},{id:'two',size:[1,1,1]}],
    tracks:[{path:'objects.two.center',keys:[[0,[-2,0,0]],[.5,[2,0,0]]]}]}
  const check=await solid('inspect',{scene:crossing,steps:2,sweep:true})
  assert(check.frames.every(frame=>!frame.possibleContacts.count))
  assert.equal(check.sweep.contacts[0].entrySeconds,.125)
  assert((await request('solid_studio',{op:'inspect',scene,sweep:'yes'})).isError)
  const bad={...crossing,tracks:[{path:'camera.eye',keys:[[0,[0,0,1]],[1,[0,0,-7]]]}]}
  assert.equal((await solid('validate',{scene:bad})).cameraSamples,2)
  const rejected=await request('solid_studio',{op:'validate',scene:bad,temporal:2,shutter:1})
  assert(rejected.isError)
  assert.match(rejected.content[0].text,/frame 0, sample 2.*0.125s/)
  assert.equal((await solid('save',{scene})).revision,1)
  assert.equal((await solid('preview')).backend,'cpu')
  assert((await request('solid_studio',{...p,op:'save',name:'../bad',scene})).isError)
  assert((await request('solid_studio',{...p,op:'film',scene})).isError)
  assert((await request('solid_studio',{...p,op:'photo',revision:4})).isError)
  for(const op of ['film','model','photo']){
    const opts=op==='model'?{points:500}:{temporal:2,grade:{vignette:.1}}
    const label={title:'Demo · '+op,description:'Revisione 1'}
    const j=await solid(op,{...opts,revision:1,label})
    if(op==='film')await solid('save',{scene:{...scene,size:[42,34]}})
    const status=await call('job',{id:j.job,wait:30})
    assert.equal(status.state,'done',status.error)
    const result=status.result
    assert.equal(result.revision,1)
    assert.deepEqual(result.label,label)
    const archive=()=>JSON.parse(fs.readFileSync(path.join(tmp,project,'studio-archive.json')))
    assert.deepEqual(archive().files[result.file],label)
    const changed=await call('solid_studio',{op:'label',project,file:result.file,label:{title:'Studio · '+op}})
    assert.deepEqual(changed.label,{title:'Studio · '+op,description:label.description})
    assert.deepEqual(archive().files[result.file],changed.label)
    const file=path.join(tmp,project,result.file)
    assert.equal(fs.statSync(file).size,result.bytes)
    if(op==='model'){
      assert.equal(result.count,500)
      const cat=await call('particle_catalog',{project,file:result.file})
      assert.equal(cat.totalParts,1)
      const record=await solid('receipt',{exportNumber:result.receipt.revision})
      assert.equal(record.result.file,result.file)
      assert.equal(record.result.partIds[cat.parts[0].id-1],'bead')
    }else{
      assert.equal(result.width,40)
      assert.equal(result.backend,'cpu')
      if(op==='film'){
        assert(result.review)
        assert.deepEqual(result.review.regions.grid,[3,3])
        assert.equal(result.review.regions.peaks.length,9)
        const record=await solid('receipt',{exportNumber:result.receipt.revision})
        assert.deepEqual(record.result.review.regions,result.review.regions)
        assert.deepEqual(result.container,{frames:3,width:40,height:32,seconds:.5})
        assert.deepEqual(record.result.container,result.container)
        assert.equal(result.review.endpoints.frames,3)
        assert.deepEqual(record.result.review.endpoints,result.review.endpoints)
        assert.equal(result.frames,3)
        const live=JSON.parse(fs.readFileSync(path.join(tmp,project,'studio/vision-live.json')))
        assert.equal(live.phase,'ready')
        assert.equal(live.final,result.file)
      }
    }
  }
  assert.deepEqual(await call('solid_studio',{op:'list',project}),[p.name,'sync'])
  assert.equal((await solid('list')).length,2)
  assert.equal((await solid('read')).scene.size[0],42)
  // Bind an older revision after another commit and vary it through MCP.
  const template={id:'pearl',title:'Perla',bindings:{tone:{path:'materials.default.color'}}}
  const made=await solid('template',{template,revision:1})
  assert.equal(made.revision,1)
  assert.equal(made.file,'extensions/pearl.json')
  assert.deepEqual(made.parameters,['tone'])
  assert((await request('solid_studio',{...p,op:'template',template})).isError)
  assert.deepEqual(await solid('extensions',{compact:true}),[{id:'pearl',title:'Perla',parameters:1}])
  const [detail]=await solid('extensions',{extension:'pearl'})
  assert.equal(detail.params.tone.type,'color')
  assert.deepEqual((await solid('validate',{extension:'pearl'})).size,[40,32])
  const params={tone:'#e51632'}
  assert.equal((await solid('preview',{extension:'pearl',params,backend:'cpu'})).width,40)
  const variant=await solid('save',{name:'variation',extension:'pearl',params})
  assert.equal(variant.revision,1)
  const alt=(await solid('read',{name:'variation'})).scene
  const crop=await request('solid_studio',{...p,op:'detail',revision:1,backend:'cpu',region:{x:8,y:4,width:22,height:20}})
  assert(!crop.isError,crop.content[0].text)
  assert.equal(JSON.parse(crop.content[0].text).rays,1320)
  assert.equal(crop.content[1].mimeType,'image/png')
  const motion=await solid('detail',{revision:1,seconds:.25,testSeconds:.5,temporal:2,backend:'cpu'})
  assert.equal(motion.mode,'seconds')
  assert(motion.difference.changedPixels>0)
  const blur=await solid('detail',{revision:1,seconds:.25,testTemporal:4,backend:'cpu'})
  assert.equal(blur.b.times.length,4)
  assert(blur.difference.changedPixels>0)
  const ab=await request('solid_studio',{...p,op:'compare',revision:1,against:{name:'variation',revision:1},backend:'cpu'})
  assert(!ab.isError,ab.content[0].text)
  assert(JSON.parse(ab.content[0].text).difference.changedPixels>0)
  assert.equal(ab.content[1].mimeType,'image/png')
  assert.equal(Buffer.from(ab.content[1].data,'base64').toString('ascii',1,4),'PNG')
  assert.deepEqual(alt.size,[40,32])
  assert.equal(alt.materials.default.color,params.tone)
  assert.equal((await solid('read',{revision:1})).scene.materials.default.color,detail.params.tone.default)
  const change={name:'variation',edit:{revision:1,set:{samples:4}}}
  const plan=await solid('validate',change)
  assert.equal(plan.impact.film,'regenerate')
  assert.equal(plan.impact.model,'reuse')
  assert.equal((await solid('preview',{...change,backend:'cpu'})).basedOn,1)
  assert.equal((await solid('save',change)).revision,2)
  assert.equal((await solid('read',{name:'variation'})).scene.samples,4)
  for(const [cmd,args] of [['solid',{...p,op:'validate'}],['toolkit',{area:'camera'}]]){
    const file=path.join(tmp,'request.json')
    fs.writeFileSync(file,JSON.stringify(args))
    const result=JSON.parse(execFileSync(process.execPath,['visions.js',cmd,file],{cwd,env,encoding:'utf8'}))
    assert(cmd==='solid'?result.revision===2:result.example)
  }
  console.log('OK · local MCP and CLI · pinned revision → MP4, RVP/catalog, PNG')
}finally{
  clearTimeout(timeout)
  server.stdin.end()
  server.kill()
  fs.rmSync(tmp,{recursive:true,force:true})
}
