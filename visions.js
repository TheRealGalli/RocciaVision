#!/usr/bin/env node
// visions: the same engine from the command line.  node visions.js  (without anything) explains itself
import fs from'node:fs';import path from'node:path';import*as P from'./engine/project.js';import{close}from'./engine/studio.js'
import {withHeavyJob} from './engine/heavy.js'
import {studioTools,runStudio} from './mcp/studio-tools.js'
const [cmd,...rest]=process.argv.slice(2),o={},a=[];for(let i=0;i<rest.length;i++){if(rest[i].startsWith('--')){const k=rest[i].slice(2),v=rest[i+1]===undefined||rest[i+1].startsWith('--')?true:rest[++i];o[k]=v===true?true:/^[\d.,[\]\s-]+$/.test(v)&&v.includes(',')?JSON.parse(v.startsWith('[')?v:`[${v}]`):isNaN(v)?v:+v}else a.push(rest[i])}
const show=(c,p,n)=>{const f=path.join(P.dir(p),'out',n);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,P.jpeg(c,{kb:900,long:2000}));console.log(f)},log=v=>console.log(typeof v==='string'?v:JSON.stringify(v,null,1))
function requestFile(file){
  if(a.length!==1||Object.keys(o).length||!fs.statSync(file).isFile()||fs.statSync(file).size>8388608)
    throw Error('node visions.js '+cmd+' <request.json> (8 MiB max)')
  return JSON.parse(fs.readFileSync(file,'utf8'))
}
const C={
  async solid(file){
    const {solid}=await import('./engine/solids/index.js')
    const controller=new AbortController()
    const stop=()=>controller.abort()
    process.once('SIGINT',stop)
    try{
      const data=await solid(requestFile(file),{signal:controller.signal})
      if(data.canvas){
        const {canvas,...meta}=data
        log({...meta,png:canvas.toDataURL('image/png')})
      }else log(data)
    }finally{process.off('SIGINT',stop)}
  },
  async toolkit(file){
    const {toolkit}=await import('./engine/toolkit/index.js')
    log(await toolkit(requestFile(file)))
  },
  async machine(file){
    if(a.length!==1||Object.keys(o).length)throw Error('node visions.js machine <recipe.json>')
    const {simulateMachine}=await import('./engine/machine/simulate.js')
    log(JSON.stringify(simulateMachine(JSON.parse(fs.readFileSync(file,'utf8')))))
  },
  async rigid(file){
    if(a.length!==1||Object.keys(o).some(k=>!['motion','compact'].includes(k)||o[k]!==true)||o.compact&&!o.motion)
      throw Error('node visions.js rigid <recipe.json> [--motion [--compact]]')
    const {rigidScene}=await import('./engine/rigid-scene.js')
    const scene=await rigidScene(JSON.parse(fs.readFileSync(file,'utf8')))
    if(!o.motion)return log(scene.report)
    const {rigidMotion}=await import('./engine/core/rigid-player.js')
    log(JSON.stringify(rigidMotion(scene,{compact:!!o.compact})))
  },
  async granular(file){
    if(a.length!==1||Object.keys(o).length)throw Error('node visions.js granular <recipe.json>')
    const {granularRecipe}=await import('./engine/core/granular.js')
    log(granularRecipe(JSON.parse(fs.readFileSync(file,'utf8'))))
  },
  async pennino(p,name,file){const {savePennino}=await import('./engine/pennino.js');log(await savePennino(P,p,name,JSON.parse(fs.readFileSync(file,'utf8'))))},
  async plan(task){const {studioPlan}=await import('./engine/studio-plan.js');log(studioPlan({task,...o}))},
  async probe(task){const {studioProbe}=await import('./engine/studio-plan.js');log(await studioProbe({task,...o}))},
  async delivery(file){const {inspectDelivery}=await import('./engine/delivery.js');log(await inspectDelivery(file,o))},
  async pair(p,source,name){const {rigPair}=await import('./engine/rig-pair.js');log(await rigPair(P.inside(p,'.'),{...o,source,name}))},
  async blender(p,file){const {blenderShot}=await import('./engine/blender-shot.js');log(await blenderShot(P.inside(p,'.'),{...o,file}))},
  async quality(project,name){
    const {inspectQuality}=await import('./mcp/quality.js')
    log(await inspectQuality(P,{project,name,...o}))
  },
  async catalog(kind){
    const {particleCatalog}=await import('./engine/particles.js')
    const request={kind,query:o.query,controls:o.controls}
    for(const key of ['ideas','rainMetres','arcAnchors','contact']){
      if(o[key]===undefined)continue
      if(typeof o[key]!=='string')throw Error('catalog --'+key+' needs a JSON object')
      request[key]=JSON.parse(o[key])
    }
    log(particleCatalog(P.HOME,request))
  },
  async inspect(p,file){
    const {inspectPack}=await import('./engine/particles.js')
    if(typeof o.recognize==='string')o.recognize=JSON.parse(o.recognize)
    log(inspectPack(P.inside(p,'.'),file,o))
  },
  async lod(p,file){
    const {reduceCloud}=await import('./engine/bozza.js')
    log(reduceCloud(P.inside(p,'.'),{...o,file}))
  },
  async direct(p,name,file){
    const {writeParticleVideo}=await import('./mcp/particles.js')
    log(await writeParticleVideo(P,{...JSON.parse(fs.readFileSync(file,'utf8')),project:p,name}))
  },
  async particles(p,source,name){
    const {particles}=await import('./engine/particles.js')
    const recipe=o.recipe?JSON.parse(fs.readFileSync(o.recipe,'utf8')):{...o,source,name,...(o.text?{target:{text:o.text}}:{})}
    log(await particles(P.HOME,P.inside(p,'.'),recipe))
  },
  async list(){log(P.list())},async new(p){log(P.create(p))},async worlds(n){log(await P.worldList(n))},async check(p,n){log(await P.check(p,n))},async sketch(p,n){const s=await P.sketch(p,n,o);show(s.canvas,p,n+'-sketch.jpg')},async look(p,n){const r=await P.look(p,n,o);show(r.canvas,p,n+(o.near?'-near':'')+'-look.jpg');log(r.info)},async sheet(p,n){const r=await P.sheet(p,n,o);show(r.canvas,p,n+'-sheet.jpg');log(r.info)},async compare(p,x,y){const r=await P.compare(p,x,y);show(r.canvas,p,'compare.jpg');log(r.info)},async import(p,f){log(await P.importAsset(p,f,o.as,{...o,convert:!o.raw}))},async song(p,f){log(await P.song(p,f,o))},async music(p,f){log(await P.music(p,f,o))},async letters(p,f){log(await P.letters(p,f,o))},async morph(p,...n){log(await P.morph(p,n,o))},async versions(p,n){log(P.versions(p,n))},async restore(p,n,v){log(await P.restore(p,n,v))},
  async live(p){const{open}=await import('./live/server.js'),{cloud}=await import('./engine/cloud.js').catch(()=>({})),base=p?P.dir(p):process.cwd(),L=await open({base,port:+o.port||0,look:o.background?{background:o.background}:{},cloud:cloud&&((s,n)=>cloud(s,n,{base}))});console.log(`Open this address in Chrome:\n${L.url}\n\nThen write here: plain words are spoken, {"text":"BOOM"} or {"world":"galaxy"} is drawn. ctrl+c ends.`);const{createInterface}=await import('node:readline');(async()=>{for(;;){const m=await L.listen(100);if(m)console.log('› '+m.text)}})();for await(const l of createInterface({input:process.stdin})){try{const t=l.trim();if(!t)continue;if(t[0]==='{'){const j=JSON.parse(t);console.log(JSON.stringify(j.say?await L.say({...j,text:j.say}):j.lines?await L.rhyme(j):L.draw(j)))}else console.log(JSON.stringify(await L.say({text:t})))}catch(e){console.log('✗ '+e.message)}}await new Promise(()=>{})},
  async render(p,n){
    let l=-1;return await P.output(p,n,{as:P.kind(P.read(p,n))!=='scene'?'film':'image',...P.renderOptions(o),onProgress:v=>{const k=Math.floor(v*20);if(k!==l){l=k;process.stderr.write(`\r${Math.round(v*100)}% `)}}})}}
try{if(process.argv[2]==='--job')await P.runJob(process.argv[3]);else if(Object.hasOwn(studioTools,cmd)){
 if(a.length!==2)throw Error('node visions.js '+cmd+' <project> <file.json>')
 log(await runStudio(P,cmd,a[0],JSON.parse(fs.readFileSync(a[1],'utf8'))))
}else if(cmd==='studio')await (await import('./engine/regia.js')).launch(P,o)
else if(cmd==='render')log(await P.foreground(a[0],a[1],P.renderOptions(o),()=>withHeavyJob(cmd,()=>C.render(...a))))
else if(cmd==='blender')await withHeavyJob(cmd,()=>C[cmd](...a))
else if(Object.hasOwn(C,cmd))await C[cmd](...a);else log(`Roccia Visions
  solid request.json      solids, photos, motion and RVP (guide solids)
  toolkit request.json    local planning and checks (guide toolkit)
  node visions.js studio --open                regia locale, solo su questo computer
  node visions.js studio_take|scene_set|motion_rig|av_score|av_edit|particle_pack|vision_preview|visual_score <project> <file.json>

  node visions.js machine <recipe.json>  SI simulation, fields or particle_video poses
  node visions.js rigid <recipe.json> [--motion [--compact]]  contacts or portable poses
  node visions.js granular <recipe.json>        offline 3D grains, poses and sound events
  node visions.js pennino <project> <new-name> <recipe.pen.json>
  node visions.js plan <task> [--input assets/photo.png] [--prompt "..."] [--available] [--gap gpu-capacity]
  node visions.js probe <task>                  check host metadata only, no upload
  node visions.js pair <project> assets/rig.glb <name> --from 0 --to 1 [--count 32768]
  node visions.js blender <project> assets/rig.glb [--mode inspect|frame|package] [--name pose] [--time 1]
  node visions.js quality <project> <work> [--direction sigillo] [--target post|reel] [--measure]
  node visions.js delivery <file.mp4> [--size 1080,1350] [--fps 30] [--duration 138] [--audio] [--loop]
  node visions.js list                          projects
  node visions.js new <project>
  node visions.js sketch <project> <work>       angular lines only
  node visions.js look <project> <work> [--size 500] [--time 2.5] [--region 0.2,0.2,0.3,0.3] [--near]
                                            --size is the longest side (900 if missing), --near shows the real letters
  node visions.js sheet <project> <film> [--passage 1] [--count 6] [--times 1,2.5,40]
  node visions.js check <project> <work>        numbers and advice
  node visions.js catalog [material|effect|mark|environment|camera|background] [--query silver]
  node visions.js catalog --controls rain
  node visions.js catalog --ideas '{"brief":"rain","count":1}'   also --rainMetres or --arcAnchors with JSON
  node visions.js particles <project> <source> [new-name] [--count 65536] [--effect ring] [--text ROCCIA]
  node visions.js worlds [name]                 the worlds a videoclip can use, and their numbers
  node visions.js particles <project> --recipe <recipe.json>
  node visions.js inspect <project> assets/name.rvp [--offset 0 --limit 32]
  node visions.js lod <project> assets/name.rvp [--format ply | --count 8192] [--saveAs new-name]
  node visions.js direct <project> <work> <video-recipe.json>
  node visions.js render <project> <work> [--as image|clean|film|web|model|mesh|sketch|text|frame] [--quality draft|standard|max] [--from 10 --to 20]
  node visions.js letters <project> assets/photo.jpg [--across 720] [--cell 6,9] [--marks digits] [--paper #f2ead8]
                                            a photograph written with letters, no AI: --across = letters in a row
  node visions.js morph <project> <scene> <scene> ...   one web element that becomes many
  node visions.js song <project> <path> [--version 3] [--as name]
                                            a Roccia Music project (or any audio file): exact hits, sections, stems
  node visions.js live [project] [--port 8804]  the engine drawing and speaking live, in a page of this computer
  node visions.js import <project> <file> [--count 262144] [--time 0] [--raw]  |  music <project> assets/song.wav [--bpm 92]
  node visions.js compare <project> <work> <work@version|assets/photo.jpg>  
  node visions.js versions <project> <work>     |  restore <project> <work> <number>

A work is a file, projects/<project>/<name>.json: write it and edit it directly.
Every "look" keeps a version of it. The guides are in guides/, begin with start.md.

Projects live in ${P.HOME}`)}catch(e){console.error('✗ '+e.message);process.exitCode=1}finally{await P.closeAll();await close()}
