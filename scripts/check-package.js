// Offline rehearsal using the tarball and already installed dependencies.
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const noRender=process.argv.includes('--no-render')
if(noRender&&process.argv.includes('--full'))throw Error('Choose --no-render or --full')
const root=fileURLToPath(new URL('../',import.meta.url))
const cache=path.join(root,'.cache')
fs.mkdirSync(cache,{recursive:true})
const tmp=fs.mkdtempSync(path.join(cache,'package-'))
try{
 const args=['pack','--offline','--ignore-scripts','--json','--pack-destination',tmp]
 const [bundle]=JSON.parse(execFileSync(process.env.npm_execpath?process.execPath:'npm',
   process.env.npm_execpath?[process.env.npm_execpath,...args]:args,{cwd:root,encoding:'utf8'}))
 const files=new Set(bundle.files.map(f=>f.path))
 for(const f of files){
  if(f!=='examples/models/corona.glb')assert.doesNotMatch(f,/\.(?:glb|gltf|rvp|blend|obj|fbx|ply|stl|m4a|aac|ogg|mid|midi|zip|tgz)$/i,'Unexpected model or media '+f)
  assert.doesNotMatch(f,/(^|\/)(?:progetti|suoni-miei|\.studio|renders|arrangements|commands\.json|registro\.json|pianeti\.json)(?:\/|$)/i,'Unexpected workspace data '+f)
  assert.doesNotMatch(f,/^models\/|(^|\/)(?:projects|archivio|Ricerca|node_modules|\.cache|\.git|\.env)(?:\/|$)|\.(?:mov|mp[34]|wav|flac|task|performance\.json|detail\.json|expression\.json)$/i,'Unexpected private or generated file '+f)
 }
 for(const f of files)assert.doesNotMatch(f,/^(?:tests|scripts|docs)\/|(?:^|\/)(?:test-[^/]*|bench-[^/]*|[^/]*\.test)\.js$/,'Development file in the package '+f)
 for(const file of ['engine/machine/simulate.js','engine/machine/runtime.js','engine/machine/network.js',
  'engine/machine/build-video.js','engine/machine/gear-cloud.js','engine/machine/studies.js','engine/machine/gem.js',
  'examples/machine-lab.js','guides/machine-sim.md','guides/machine-lab.md',
  'engine/machine/damage.js','engine/machine/deform.js','engine/machine/gear-source.js',...['build','circuit','crank','field','flywheel','pair','coupledField','rupture'].map(id=>'examples/machine-'+id+'.json')])
   assert.ok(files.has(file),'Missing '+file)
 for(const file of ['engine/core/slope-ride.js','engine/slope-catalog.js','guides/pose-path.md','examples/guided-trail.js'])
   assert.ok(files.has(file),'Missing '+file)
 const app=path.join(tmp,'package')
 execFileSync('tar',['-xzf',path.join(tmp,bundle.filename),'-C',tmp])
 // The React bundler resolves dependencies relative to the installed package.
 fs.symlinkSync(path.join(root,'node_modules'),path.join(app,'node_modules'),process.platform==='win32'?'junction':'dir')
 const pkg=JSON.parse(fs.readFileSync(path.join(app,'package.json')))
 const lock=JSON.parse(fs.readFileSync(path.join(root,'package-lock.json')))
 for(const version of [lock.version,lock.packages[''].version,bundle.version])assert.equal(version,pkg.version)
 for(const mod of ['preflight','inventory','library','particle-layer','dielectric','soundtrack','update-cli'])
   assert(files.has('engine/solids/'+mod+'.js'),mod)
 assert(files.has('guides/vision-one.md'))
 assert.equal(pkg.private,true)
 assert.equal(pkg.license,'Apache-2.0')
 assert.ok(files.has('LICENSE'),'Missing Apache 2.0 license')
 assert.equal(fs.readFileSync(path.join(app,'LICENSE'),'utf8'),fs.readFileSync(path.join(root,'LICENSES/Apache-2.0.txt'),'utf8'))
 assert.match(fs.readFileSync(path.join(app,'NOTICE'),'utf8'),/Apache License, Version 2.0/)
 for(const f of ['LICENSES/Apache-2.0.txt','LICENSES/NOTICE-previous.txt','NOTICE','mcp/shapes.js','mcp/shape-tools.js',...['seat-check','sweep-check','profile-path','site-section','motion-phrase'].flatMap(n=>['engine/'+n+'.js','guides/'+n+'.md']),'mcp/director.js','engine/core/volume.js','engine/core/elastic.js','engine/scene_set_geometry.py','engine/scene-set-profiles.js','guides/visual-score.md','guides/regia-mcp.md','engine/regia/index.html','engine/regia/app.js','engine/regia/style.css','Apri Roccia Vision.command','engine/scene-set.py','guides/regia.md','examples/scene-set-orbita.json','engine/banco.js','engine/bozza.js','engine/prospettiva.js','mcp/banco.js','guides/banco.md','engine/vendor/fullik/LICENSE','engine/vendor/fullik/THREE-LICENSE','engine/vendor/fullik/solver.js','engine/fonts/OFL.md','engine/blender-shot.py','guides/studio.md','engine/requirements-acting.txt','engine/acting-detail.py','guides/performance.md','mcp/server.js',...Object.values(pkg.scripts).flatMap(s=>s.match(/[\w\/-]+\.js/g)||[]).filter(f=>!/^(?:tests|scripts)\//.test(f))])
   assert.ok(files.has(f),'Missing '+f)
 for(const file of ['mcp/ai.js','mcp/ai-help.js','mcp/ai-profile.js','mcp/ai-memory.js','mcp/ai-view.js','mcp/ai-diff.js','mcp/ai-validate.js','guides/ai.md','guides/design-3d.md','engine/design-3d.js',
   'engine/rigid-scene.js','engine/rigid-source.js','engine/rigid-design.js','engine/rigid-exchange.js','engine/rigid-contact.js',
   'engine/rigid-reduction.js','engine/core/rigid-reduce.js','engine/rigid-partition.js','engine/rigid-worker.js','engine/core/granular.js','engine/core/rigid-beat.js','engine/core/rigid-search-pool.js',
   'engine/core/rigid-player.js','engine/core/spatial-pair.js','engine/core/granular-pairs.js','engine/design-balance.js','engine/design-motion-check.js','engine/design-adaptive.js','engine/design-poses.js','engine/design-motion-balance.js','engine/design-section.js','engine/design-joints.js','engine/design-mass.js',
   'engine/core/rigid-box.js','engine/core/rigid-break.js','engine/core/rigid-cuts.js','engine/core/rigid-bonds.js','engine/core/rigid-groups.js','engine/core/granular-remap.js','engine/core/rigid-pose-buffer.js','engine/core/rigid-pose.js','engine/design-bom.js','engine/design-box-surfaces.js','engine/design-contact-map.js','engine/parametric-formulas.js'])
   assert.ok(files.has(file),'Missing '+file)
 for(const file of ['mcp/realtime.js','engine/realtime/contacts.js','engine/realtime/face.js','live/room.html',
    'guides/realtime.md','live/room-cli.js','live/room.js','live/inputs.js','live/mask.js','live/sampler.js','live/realtime-server.js'])
   assert.ok(files.has(file),'Missing '+file)
 for(const file of ['Apri Monitor Vision.command','live/monitor-cli.js','guides/monitor.md','mcp/monitor.js','mcp/monitor-app.js',
    ...'audio catalog example points retouch sequence server store'.split(' ').map(n=>'engine/monitor/'+n+'.js'),
    ...'index.html style.css audio.js cloud.js device.js discover.js example.js monitor.js player.js stage.js transport.js'.split(' ').map(n=>'live/monitor/'+n),
    ...'OFL.md anton.woff2 manrope.woff2 mono.woff2'.split(' ').map(n=>'engine/fonts/'+n)])
   assert.ok(files.has(file),'Missing '+file)
 for(const file of ['mcp/solids.js','engine/draft-worker.js','engine/solids/index.js','engine/solids/camera-check.js',
   'engine/solids/mp4-check.js','engine/solids/comparison.js','engine/solids/detail.js','engine/solids/edit.js','engine/solids/difference.js','engine/solids/exposure-meter.js','engine/solids/frame-count.js','engine/solids/sweep.js','engine/solids/bindings.js','engine/solids/extensions.js','engine/solids/worker.js','engine/toolkit/index.js',
   'examples/solid-orbit.json','examples/solid-bottle.json','guides/solids.md','guides/toolkit.md'])assert.ok(files.has(file),'Missing '+file)
 const call=(name,args)=>['tools/call',{name,arguments:args}]
 const requests=[['initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'local-test',version:'1'}}],
  ['tools/list',{}],['resources/list',{}],call('guide',{topic:'start'}),call('project',{}),
  call('performance',{kind:'song'}),call('references',{query:'local'}),call('worlds',{}),['prompts/list',{}],call('guide',{topic:'particles'}),call('particle_catalog',{kind:'environment'}),
  call('guide',{topic:'banco'}),call('prospettiva',{points:[[0,0,0],[20,10,0]],edges:[[0,1]],side:128})]
 requests.push(call('realtime',{do:'simulate',zones:[{id:'pad',shape:'circle',x:.5,y:.5,r:.1}],
  samples:[.2,.8].map((x,i)=>({t:i*.1,points:[{id:'index',x,y:.5}]}))}))
 requests.push(call('solid_studio',{op:'validate',example:'orbit'}),call('vision_toolkit',{}),
  call('solid_studio',{op:'preflight',scene:{size:[64,48],materials:{glass:{transmission:1}},objects:[{id:'ball',material:'glass'}]}}),
  call('guide',{topic:'vision-one'}))
 for(const file of ['mcp/studio11.js','engine/studio11/pipeline.js','engine/studio11/adaptive.js','engine/studio11/strategy.js','engine/studio11/portable.js','guides/studio11-recipes.md','guides/studio11-comparisons.md','guides/studio11.md'])assert.ok(files.has(file),'Missing '+file)
 requests.push(call('vision_studio',{op:'plan',brief:'Film di un reattore con bobine di rame e filamenti luminosi'}),
  call('vision_studio',{op:'preflight',example:'arc',settings:{width:320,height:240}}),
  call('vision_studio',{op:'compare',example:'arc',settings:{width:720,height:540},options:{profiles:[8192,102400]}}),
  call('vision_studio',{op:'plan',brief:'Aggiungi nebbia sul mio video'}))
 // The normal check includes a drawn perspective. On a shared machine
 // keep the package and server checks, substituting a small CPU-only call.
 if(noRender)requests[12]=call('particle_catalog',{rigid:{seconds:.12,hz:100,bodies:[
  {id:'block',size:[1,1,1],position:[0,.52,0]}],fracture:{body:'block',grid:[2,1,1],energy:.01}}})
 const env={...process.env,ROCCIA_MUSIC_DIR:'',ROCCIA_VISION_TOOLS:'full',VISIONS_HOME:path.join(tmp,'empty')}
 // A stale path is a configuration error. Test true absence instead.
 execFileSync(process.execPath,['--input-type=module','-e',
  "import {musicDir} from './engine/shared.js';if(musicDir()!==null)throw Error('Music found in isolated package')"],{cwd:app,env})
 const stdout=execFileSync(process.execPath,['mcp/server.js'],{cwd:app,env,encoding:'utf8',timeout:20000,
  input:requests.map(([method,params],id)=>JSON.stringify({jsonrpc:'2.0',method,params,id})).join('\n')+'\n'})
 const replies=stdout.trim().split('\n').map(l=>JSON.parse(l)).sort((a,b)=>a.id-b.id)
 assert.equal(replies.length,requests.length)
 for(const [id,m] of replies.entries()){
   assert.equal(m.id,id)
   assert.ok(m.result&&!m.result.isError,JSON.stringify(m).slice(0,200))
 }
 const [init,{tools},{resources},start,folder,brief,refs,worlds,{prompts},particleGuide,book]=replies.map(x=>x.result)
 assert.equal(init.serverInfo.version,pkg.version)
 assert.ok(tools.some(t=>t.name==='vision_studio'))
 const plan11=JSON.parse(replies[18].result.content[0].text)
 assert.equal(plan11.decision.mode,'hybrid')
 assert.equal(plan11.route.tool,'vision_studio')
 assert.equal(JSON.parse(replies[19].result.content[0].text).pass,true)
 assert.deepEqual(JSON.parse(replies[20].result.content[0].text).profiles.map(p=>p.ramMiB),[8192,102400])
 assert.equal(JSON.parse(replies[21].result.content[0].text).path,'overlay')
 assert.equal(JSON.parse(replies[15].result.content[0].text).length,9)
 assert.equal(JSON.parse(replies[16].result.content[0].text).photo.memory.plannedBackend,'cpu')
 assert.match(replies[17].result.content[0].text,/solid_studio/)
 assert.equal(JSON.parse(replies[13].result.content[0].text).hits,1)
 assert.match(replies[11].result.content[0].text,/pennino_edit/)
 if(noRender)assert.equal(JSON.parse(replies[12].result.content[0].text).breaks.length,1)
 else assert.equal(replies[12].result.content[0].type,'image')
 const ai=execFileSync(process.execPath,['mcp/ai.js'],{cwd:app,env,encoding:'utf8',timeout:20000,
  input:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list',params:{}})+'\n'})
 const compact=JSON.parse(ai).result.tools.map(t=>t.name)
 for(const name of ['vision_help','vision_run','vision_get'])assert.ok(compact.includes(name),'Missing '+name)
 const inventory=new Set(tools.map(t=>t.name))
 assert.ok(inventory.has('monitor'))
 assert.ok(inventory.has('design_3d'))
 for(const name of ['particle_catalog','particle_video'])assert.ok(tools.find(t=>t.name===name).inputSchema.properties.rigid)
 assert.ok(tools.find(t=>t.name==='particles').inputSchema.properties.partition)
 assert.equal(inventory.size,tools.length)
 const circuit=JSON.parse(execFileSync(process.execPath,['visions.js','machine','examples/machine-circuit.json'],{cwd:app,env,encoding:'utf8'}))
 assert.ok(Math.abs(circuit.final.actuator.position-.01)<1e-10,'Unexpected actuator stroke in installed package')
 for(const name of 'machine_sim seat_check sweep_check site_section motion_phrase profile_path visual_score particle_pack vision_preview studio_take motion_rig scene_set av_edit av_score prospettiva pennino_edit vision_bozza vision_lod studio_plan studio_probe blender_shot face_curves impact rig_pair quality delivery guide particles particle_video particle_catalog geometry trace_outline terrain_mesh branch_growth solve_chain cue_sheet shot_check lettering study face performance expression references parts anatomy project write patch read sketch look sheet check compare versions asset watch letters song music worlds morph render live realtime job'.split(' '))assert.ok(inventory.has(name),name)
 assert.ok(tools.find(t=>t.name==='performance').inputSchema.properties.detail)
 assert.ok(start.content[0].text.includes('Start'))
 assert.match(start.content[0].text,/particle_video/)
 assert.match(particleGuide.content[0].text,/set\.motion/)
 const environments=JSON.parse(book.content[0].text).environment
 for(const name of ['floor','fog','net','nave','menger','chladni','gyroid'])assert.ok(environments[name],name)
 assert.deepEqual(JSON.parse(folder.content[0].text).projects,[])
 assert.equal(JSON.parse(brief.content[0].text).status,'needs_recording')
 assert.equal(JSON.parse(refs.content[0].text).source,'none')
 assert.match(worlds.content[0].text,/terrain/)
 for(const {name} of resources)assert.ok(files.has('guides/'+name+'.md'))
 // Exercise both public tool lists with valid and invalid calls, without a music install.
 fs.cpSync(path.join(root,'tests'),path.join(app,'tests'),{recursive:true})
 execFileSync(process.execPath,['tests/shape/test-shape-tools.js'],{cwd:app,env,timeout:60000})
 console.log(JSON.stringify({version:pkg.version,noRender,compact,files:files.size,bytes:bundle.size,commands:[...inventory],guides:resources.length,prompts:prompts.length,checks:requests.length},null,2))
 if(process.argv.includes('--full')){
  // npm test uses its own temporary projects. Keep the parent project tree out of scope.
  const npm=process.env.npm_execpath
  execFileSync(npm?process.execPath:'npm',npm?[npm,'test']:['test'],{cwd:app,env,stdio:'inherit'})
 }
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
