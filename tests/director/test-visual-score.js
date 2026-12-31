import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import {createCanvas} from '@napi-rs/canvas'
import {avScore} from '../../engine/av-score.js'
import {visualScore,visualScoreSchema} from '../../engine/visual-score.js'
import {fn} from '../../engine/formula.js'
import {particles,particleCatalog} from '../../engine/particles.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {motionRig} from '../../engine/motion-rig.js'
import {withHeavyJob} from '../../engine/heavy.js'
import {openVideo,closeChip} from '../../engine/video.js'

const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-visual-score-'))
const root=path.join(home,'studio'),assets=path.join(root,'assets')
const tfile=path.join(assets,'mappa.json'),start=.375
const table=f=>({fps:24,values:Array.from({length:202},(_,i)=>f(i/24-start))})
const timing={schema:'roccia.timing/1',source:{version:'v3'},seconds:8+start,bpm:120,offset:start,beatsPerBar:4,
  sections:['porto','vela','vento','porto'].map((name,i)=>({name,from:start+i*2,to:start+i*2+2})),
  hits:{kick:[[.08,.9],[start+1.013,1],[start+3,.7],[start+5.25,.95],[start+7,.8]],snare:[start+1.5,start+5.75]},
  signals:{energy:table(t=>t>=3.5&&t<4.5?0:.65+.12*Math.sin(t*5)),voice:table(t=>Math.max(0,1-Math.abs(t-1)*3)),
    bass:table(t=>t>4.5?.7:0)}}
const options={name:'prova',family:'Timoni che si chiudono in un guscio',size:[320,320],fps:24,
  duration:8,music:{version:'v3',timing:'assets/mappa.json',start},
  motifs:[{id:'scafo',source:'assets/scafo.rvp',part:3,meaning:'Attesa',silhouette:'Costole sollevate',detail:'Dorso caldo'},
    {id:'albero',source:'assets/albero.rvp',silhouette:'Petto allungato con lamelle',detail:'Innesto alla base'}],
  cues:[{section:'porto',word:'casa',motif:'scafo',intent:'reveal',meaning:'Primo approdo'},
    {at:2,motif:'albero',intent:'gather',signal:'kick'},{at:4.5,motif:'albero',intent:'release'},
    {section:'porto',time:2,word:'casa',intent:'return'}]}
async function surfaces(name,flip){
  const parametric=Array.from({length:9},(_,i)=>{
    const a=(i-4)/4
    const x='('+a+'*(.36+.7*sin(pi*u))+.055*cos(tau*v))'
    const y='(2*u-1)*'+(1.05-.35*a*a)
    const z='.38*cos(pi*u)+'+(.6*a*a)+'+.05*sin(tau*v)'
    return {position:flip?[x,y,z]:[y,z,x],part:i,color:i===3?'#ed692d':'#d7e8ef',light:.88,metal:.54}
  })
  return particles(home,root,{name,count:32768,storage:flip?'compact':'raw',source:{parametric}})
}
const snapshot=()=>fs.readdirSync(assets).sort().map(f=>[f,fs.statSync(path.join(assets,f)).mtimeMs])
try {
  assert.equal(visualScoreSchema.additionalProperties,false)
  fs.mkdirSync(assets,{recursive:true})
  fs.writeFileSync(tfile,JSON.stringify(timing))
  await surfaces('scafo',false)
  await surfaces('albero',true)
  // At 24 fps the only peak belongs to frame 23 (23.8), not frame 24.
  const peaks={...timing,signals:{...timing.signals,attackFlux:{fps:60,
    values:Array.from({length:504},(_,i)=>+(i===82))}}}
  fs.writeFileSync(path.join(assets,'peak-timing.json'),JSON.stringify(peaks))
  const map={...options.music,timing:'assets/peak-timing.json',framePeaks:['attackFlux']}
  const peakOptions={...options,music:map,cues:options.cues.map((c,i)=>i?c:{...c,signal:'attackFlux'})}
  const picked=await visualScore(root,peakOptions)
  assert.equal(picked.timeline[0].accent.source,'attackFlux')
  assert.equal(picked.timeline[0].accent.frame,23)
  assert.equal(picked.quality.metrics.matched,picked.quality.metrics.cues)
  await assert.rejects(visualScore(root,{...peakOptions,music:{...map,framePeaks:['voice']}}),/framePeaks/)
  // Carry the catalogue's physical response through the score without moving the accent.
  const [strings]=particleCatalog(home,{ideas:{brief:'Corde pizzicate',seed:0,count:1,forModel:true,signals:['energy']}}).ideas
  assert.deepEqual(strings.worldMotion,['kick'])
  assert.deepEqual(strings.worldTracks,{kick:'energy'})
  const motionMusic={...map,worldMotion:strings.worldMotion,worldTracks:strings.worldTracks}
  const withMotion={...options,music:motionMusic,motifs:[{id:'arpa',shot:{...strings.shot,source:options.motifs[0].source}}],
    cues:[{at:0,signal:'attackFlux'}]}
  const smooth=await visualScore(root,withMotion)
  assert.deepEqual(smooth.recipe.video.music,{timing:map.timing,start,framePeaks:['attackFlux'],worldTracks:{kick:'energy'},worldMotion:['kick']})
  assert.equal(smooth.timeline[0].accent.frame,23)
  for(const worldMotion of ['kick',null,['energy'],['kick','kick'],[1]])
    await assert.rejects(visualScore(root,{...withMotion,music:{...motionMusic,worldMotion}}),/music\.worldMotion/)
  const before=snapshot()
  const original=structuredClone(options)
  const result=await visualScore(root,options)
  assert.deepEqual(options,original)
  assert.deepEqual(snapshot(),before)
  assert.equal(result.quality.status,'pass',JSON.stringify(result.quality))
  assert.equal(result.quality.metrics.kickHits,4)
  assert.equal(result.quality.metrics.modelSeconds,8)
  assert.equal(result.quality.metrics.nonModelSeconds,0)
  assert.equal(result.quality.metrics.matched,result.quality.metrics.cues)
  assert.equal(result.quality.metrics.cuts,0)
  assert.deepEqual(result.timeline.map(r=>r.intent),['reveal','gather','hold','release','return'])
  assert.deepEqual(result.timeline.map(r=>r.frame),[0,48,84,108,144])
  assert.equal(result.timeline[0].accent.source,'voice')
  assert.equal(result.timeline[0].accent.frame,24)
  assert.equal(result.timeline[4].motif,'scafo')
  assert.equal(result.timeline[4].visit,2)
  assert.ok(result.timeline[2].pause)
  assert.equal(result.shots[2].bindings.length,0)
  assert.equal(result.shots[0].set.firstPart,3)
  assert.ok(result.shots[0].bindings.some(b=>b.signal==='kickMotion'))
  assert.ok(result.shots[3].bindings.some(b=>b.signal==='bass'))
  const {data,report}=await compileParticleVideo(home,root,result.recipe)
  assert.ok(!report.warnings.some(w=>w.includes('missing music input')))
  assert.equal(report.frames,192)
  assert.equal(report.timeline[0].frame,24)
  assert.equal(report.packs['assets/albero.rvp'],32768)
  const mapped=await visualScore(root,{...options,cues:[{at:0,motif:'albero'},
    {at:2,word:'porto',meaning:'attesa'},{at:4.5,motif:'albero'},{at:6,word:'PORTO',intent:'return'}]})
  assert.equal(mapped.timeline[1].motif,'scafo')
  assert.equal(mapped.timeline.at(-1).motif,'scafo')
  assert.match(mapped.timeline.at(-1).reason,/parola/)
  const edition=await avScore(root,{action:'init',actor:'a',role:'director',expectedRevision:0,
    timing:options.music.timing,version:'v3',fps:24,duration:8,start,events:[{id:'varco',at:2}]})
  const linked={name:'segno',motifs:options.motifs,score:{name:'main',revision:1},
    cues:[{event:'varco',intent:'release',motif:'scafo'}]}
  const fromScore=await visualScore(root,linked)
  assert.equal(fromScore.timeline[1].event,'varco')
  assert.equal(fromScore.timeline[1].frame,48)
  assert.equal(fromScore.score.sha256,edition.sha256)
  assert.equal(fromScore.video.music.timing,edition.music.timing)
  await assert.rejects(visualScore(root,{...linked,fps:30}),/mantieni/)
  await assert.rejects(visualScore(root,{...linked,cues:[{event:'absent'}]}),/evento/)
  const rig=await motionRig(root,{...JSON.parse(fs.readFileSync(new URL('../../examples/motion-rig.json',import.meta.url))),count:4096})
  const authored=await visualScore(root,{...options,motifs:[{id:'tela',shot:rig.shot}],cues:[]})
  assert.equal(authored.shots.length,1)
  assert.deepEqual(authored.shots[0].set.motion,rig.shot.set.motion)
  assert.equal(authored.shots[0].cue,undefined)
  const breath=await visualScore(root,{...options,motifs:[{id:'fiato',shot:{source:'assets/scafo.rvp',effect:'breath'}}],
    cues:[{at:0,motif:'fiato',intent:'reveal'},{at:2,motif:'fiato',intent:'gather'}]})
  assert.equal(breath.shots.length,1)
  assert.ok(breath.geometry[0].preserved)
  assert.equal(breath.shots[0].set.wave,undefined)
  assert.equal(breath.shots[0].set.voice,undefined)
  const camera={target:'camera.turn',time:'t',keys:[[0,-5],[4,25],[8,-5]]}
  const shot={source:'assets/albero.rvp',camera:'locked',effect:'still',curves:[camera],
    set:{worldLight:1,light:35},light:{glow:.14}}
  const same=await visualScore(root,{...options,motifs:[{id:'sala',shot}],cues:[]})
  assert.equal(same.shots.length,1)
  assert.deepEqual(same.shots[0].curves.filter(r=>r.target.startsWith('camera.')),[camera])
  const fail=(o,r)=>assert.rejects(visualScore(root,{...options,...o}),r)
  const pair={source:options.motifs[0].source,target:options.motifs[1].source}
  const blooms={...options,motifs:[{id:'varco',shot:pair}],cues:[
    {at:0,word:'apri',pose:.35},{at:2,signal:'kick',pose:1},{at:6,signal:'kick',pose:0}]}
  const planned=await visualScore(root,blooms)
  assert.equal(planned.shots.length,1)
  assert.deepEqual(planned.timeline.map(r=>r.pose.to),[.35,1,1,1,0])
  assert.deepEqual(planned.timeline.map(r=>r.pose.frame),[24,72,undefined,undefined,168])
  const morph=planned.shots[0].curves.find(c=>c.target==='set.morph')
  assert.deepEqual(morph.keys,[[0,0],[1,.35],[2,.35],[3,1],[6,1],[7,0]])
  const bloomData=(await compileParticleVideo(home,root,planned.recipe)).data
  const poseAt=fn(bloomData.acts[0].set.morph,['t'])
  for(const [t,value] of [[0,0],[.5,.175],[1,.35],[1.9,.35],[3,1],[3.9,1],[6,1],[6.5,.5],[7.95,0]])
    assert.ok(Math.abs(poseAt(t)-value)<1e-6)
  const reprise=await visualScore(root,{...blooms,motifs:[...blooms.motifs,options.motifs[1]],cues:[
    {at:0,motif:'varco',pose:.75},{at:2,motif:'albero'},{at:4.5,motif:'varco'},{at:6,motif:'varco',pose:0}]})
  assert.equal(reprise.timeline.at(-1).pose.from,.75)
  assert.deepEqual(reprise.shots.at(-1).curves.find(c=>c.target==='set.morph').keys[0],[0,.75])
  const legacy=await visualScore(root,{...blooms,cues:[]})
  assert.equal(legacy.shots[0].effect,'return')
  assert.ok(!legacy.shots[0].curves.some(c=>c.target==='set.morph'))
  await fail({cues:[{at:0,pose:1}]},/shot.target/)
  await fail({...blooms,cues:[{at:0,pose:'key'}]},/midPose/)
  await fail({...blooms,cues:[{at:0,pose:'invalid'}]},/pose tra/)
  await fail({...blooms,cues:[{at:0,pose:1.1}]},/pose tra/)
  await fail({...blooms,motifs:[{id:'varco',shot:{...pair,set:{morph:0}}}]},/set.morph/)
  await fail({...blooms,motifs:[{id:'varco',shot:{...pair,curves:[{...morph,target:'layers.0.set.morph'}]}}]},/set.morph/)
  await fail({music:{...options.music,version:'v4'}},/versione/)
  await fail({cues:[{at:2},{at:2.01}]},/frame/)
  await fail({cues:[{section:'absent'}]},/sezione/)
  await fail({motifs:[{id:'x',source:'../bad.rvp'}]},/percorso/)
  await fail({motifs:[{id:'x',source:'assets/scafo.rvp',part:55}]},/parte/)
  await fail({maxFrames:191},/budget/)
  await fail({duration:9},/durata/)
  const silent={...timing,hits:{kick:[]},signals:{}}
  fs.writeFileSync(path.join(assets,'silent.json'),JSON.stringify(silent))
  const muted=await visualScore(root,{...options,music:{...options.music,timing:'assets/silent.json'}})
  assert.equal(muted.quality.metrics.cues,0)
  assert.ok(muted.shots.every(x=>!x.bindings.length&&!x.cue&&!x.set.wave))
  assert.equal(muted.pauses.length,0)
  // Sixty-four fractional cues share one continuous shot. The generated
  // variables must not collide with any channel, even a silent channel.
  fs.writeFileSync(path.join(assets,'long.json'),JSON.stringify({
    schema:timing.schema,source:timing.source,bpm:120,seconds:65,hits:{rvPose0:[]}}))
  const long=await visualScore(root,{...blooms,duration:64,music:{...options.music,timing:'assets/long.json'},
    cues:Array.from({length:64},(_,i)=>({at:i?i+.125:0,pose:(i%7)/6}))})
  assert.equal(long.shots.length,1)
  const vars=long.video.vars,names=Object.keys(vars)
  assert.equal(names.length,3)
  assert.ok(!names.includes('rvPose0'))
  const blocks=names.map(k=>fn(vars[k],['T'])),mix=fn(long.shots[0].set.morph,names)
  for(const row of long.timeline){
    const t=row.pose.frame/24
    if(row.pose.frame!==undefined)assert.ok(Math.abs(mix(...blocks.map(f=>f(t)))-row.pose.to)<1e-8)
  }
  if(process.argv.includes('--integration')){
    const args=path.join(home,'call.json')
    fs.writeFileSync(args,JSON.stringify(options))
    const exec=(file,argv,input)=>JSON.parse(execFileSync(process.execPath,[fileURLToPath(new URL(file,import.meta.url)),...argv],
      {env:{...process.env,VISIONS_HOME:home},input,timeout:60000,encoding:'utf8'}))
    const tool=(name,data)=>{
      const r=exec('../../mcp/server.js',[],JSON.stringify({jsonrpc:'2.0',id:10,method:'tools/call',
        params:{name,arguments:{project:'studio',...data}}})+'\n').result
      assert.equal(r.isError,false,r.content[0].text.slice(0,200))
      return JSON.parse(r.content[0].text)
    }
    const staged=tool('visual_score',blooms)
    assert.deepEqual(staged.recipe,planned.recipe)
    assert.deepEqual(tool('visual_score',withMotion).recipe,smooth.recipe)
    const preview=tool('vision_preview',{score:blooms,side:256})
    for(const peak of [1,3,7])assert.ok(preview.times.includes(peak))
    const cli=exec('../../visions.js',['visual_score','studio',args])
    const mcp=tool('visual_score',options)
    assert.deepEqual(cli.recipe,mcp.recipe)
    assert.equal(fs.existsSync(path.join(root,'prova.json')),false)
    const saved=tool('particle_video',mcp.recipe)
    assert.equal(saved.frames,192)
    assert.equal(saved.timeline[0].frame,24)
    assert.equal(JSON.parse(fs.readFileSync(path.join(root,'prova.json'))).acts.length,result.shots.length)
    console.log('CLI e MCP visual_score → particle_video verificati')
  }
  if(process.argv.includes('--gpu'))await withHeavyJob('visual_score proof',async()=>{
    let video
    try {
      video=await openVideo(data,root)
      const times=[0,1,1.95,2,2.1,3,4,5.25,5.95,6.1,7,191/24]
      const sheet=createCanvas(1280,960),ctx=sheet.getContext('2d')
      const signatures=[]
      for(const [i,t] of times.entries()){
        const frame=await video.frame(t)
        ctx.drawImage(frame,i%4*320,Math.floor(i/4)*320)
        const pixels=frame.getContext('2d').getImageData(0,0,320,320).data
        let lit=0,edges=0,total=0
        for(let j=0;j<pixels.length;j+=4){
          const x=j/4%320,y=Math.floor(j/1280),v=Math.max(pixels[j],pixels[j+1],pixels[j+2])
          if(v>60){
            lit++
            if(x<2||y<2||x>=318||y>=318)edges++
          }
          total+=v
        }
        signatures.push(total)
        assert.ok(lit>200&&edges<150,JSON.stringify({t,lit,edges}))
      }
      assert.ok(Math.max(...signatures)-Math.min(...signatures)>15000)
      if(process.argv.includes('--inspect'))console.log('sheet '+sheet.toBuffer('image/jpeg',86).toString('base64'))
    } finally {await video?.free();closeChip()}
  })
  console.log('visual_score · 2 profili, pausa, accento, ritorno, camera, rig e partitura muta verificati'+
    (process.argv.includes('--gpu')?' · GPU 12 fotogrammi':''))
} finally {fs.rmSync(home,{force:true,recursive:true})}
