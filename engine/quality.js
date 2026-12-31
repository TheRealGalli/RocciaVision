import {firstElasticEvent} from './core/elastic.js'
// Local, deterministic review of an authored Vision video. No file or GPU I/O.
// Pass the resolved stage when available (bars, music sections, cues, defaults).
import {inspectForms} from './form-study.js'
import {clipWarnings} from './shot-policy.js'
import {planCue} from './core/cue.js'

const targetSize = {generic:null, post:[1080,1350], reel:[1080,1920]}
const round = value => Math.round(value * 1e6) / 1e6
const layersOf = act => Array.isArray(act.world)
  ? act.world.map(l => typeof l==='string' ? {name:l} : l)
  : [{name:act.world, set:act.set}]
const models = act => layersOf(act).filter(l => l.name==='model')
const timed = /\b(t|T|p|beat|bar|kick|kickMotion|snare|hat|bass|harmony|effects|voice|energy|rise|impact)\b/
function dynamic(value,extra){
  if(typeof value==='string')return timed.test(value) || value.match(/[A-Za-z]\w*/g)?.some(k=>extra.has(k))===true
  if(!value || typeof value!=='object')return false
  if(value.speed!==undefined)return Number(value.speed)!==0
  return Object.values(value).some(v=>dynamic(v,extra))
}
export function rigKick(motion){
  if(Array.isArray(motion))return /\bkick(?:Motion)?\b/.test(JSON.stringify(motion))
  if(motion?.kind==='walk')return /\bkick(?:Motion)?\b/.test(JSON.stringify([motion.phase,motion.reach]))
  return motion?.kind==='rig'&&[...motion.chains,...(motion.fibers||[])].some(q=>
    q.physics?.impulse?.some(v=>v!==0)||(!q.physics||q.physics.guide>0)&&q.kick?.some(v=>v!==0))
}
function modelMotion({set={}},extra){
  if(set.pen)return true
  const {motion,fracture,spin,x,y,z,turn,tilt,roll,scale,morph,open,loose,scatter,ring,coil,coilSpin,assemble,form}=set
  if(Array.isArray(motion)&&motion.some(j=>j.rigid!==undefined||j.string&&extra.has((j.string.drive??j.string.hold).signal)))return true
  if(motion?.kind==='walk'&&(motion.phase?.steps||dynamic([motion.phase??'beat',motion.reach],extra)))return true
  if(motion?.kind==='rig'){
    const keyed=v=>Array.isArray(v?.[0])
    if(rigKick(motion)||motion.chains.some(q=>keyed(q.root)||keyed(q.target)||keyed(q.power)||q.contacts?.length)
      ||motion.fibers?.some(q=>q.physics||keyed(q.bend)))return true
  }
  return dynamic([Array.isArray(motion)&&motion.map(m=>[m.rotate,m.shift,m.scale]),fracture,spin,x,y,z,turn,tilt,roll,scale,morph,open,loose,scatter,ring,coil,coilSpin,assemble,form],extra)
}
function usesKick(act){
  const hasKick=value=>typeof value==='string' && /\bkick(?:Motion)?\b/.test(value)
  const controls=group=>Object.values(group??{}).some(v=>hasKick(v)||hasKick(v?.speed))
  return act.cue?.prefer==='kick'||controls(act.camera)||controls(act.light)
    ||layersOf(act).some(({set})=>rigKick(set?.motion)||controls(set)||(set?.wave>0&&(set.waveTrack??set.track??0)===0))
}
function resolveTime(value,music,score) {
  if(typeof value==='number')return value
  const bpm=music.bpm??score.bpm??120, per=music.beatsPerBar??score.beatsPerBar??4
  let base=music.offset??score.offset??0
  if(value?.section!==undefined){
    const sec=score.sections?.filter(s=>s.name===value.section)[(value.time??1)-1]
    if(!sec)return NaN
    base=value.end?sec.to:sec.from
  }else if(value?.bar===undefined && value?.beat===undefined)return NaN
  return base-(music.start??0)+((value.bar??0)*per+(value.beat??0))*60/bpm
}

export function qualityReport(clip, options={}) {
  const {stage,report,measurements,direction=report?.direction??'cinema',target='generic'}=options
  if(!Object.hasOwn(targetSize,target))throw Error('Choose generic, post or reel')
  if(!['manual','cinema','sigillo'].includes(direction))throw Error('Choose manual, cinema or sigillo')
  if(!Array.isArray(clip?.acts)||!clip.acts.length)throw Error('quality requires a native video with acts')
  const {acts,music={}}=clip, score=options.timing??(typeof music.timing==='object'?music.timing:null)??{}
  const sigillo=direction==='sigillo', format=targetSize[target]
  const issues=[], metrics={}, reviewTimes=[]
  const add=(code,where,what,fix,level='warn')=>issues.push({code,level,where,what,fix})
  const done=()=>({
    status:issues.some(i=>i.level==='error')?'fail':issues.some(i=>i.level==='warn')?'review':'pass',
    direction,target,scope:measurements?'plan+sampled':'plan',issues,metrics,reviewTimes
  })
  const study=options.forms??clip.forms
  if(study!==undefined){
    const checked=inspectForms(study)
    issues.push(...checked.issues)
    metrics.forms=checked.status
  }else if(sigillo&&options.requireForms){
    add('form-study','forms','No original geometry study','Read guide forme, submit forms and review stills next to previous films.','error')
  }
  const start=music.start??0, fps=stage?.fps??report?.fps??clip.fps??30
  const available=(score.seconds??score.duration)-start
  const end=stage?.end??report?.duration??resolveTime(clip.duration??(available>0?available:30),music,score)
  const frames=stage?.frames??report?.frames??Math.round(end*fps)
  const [width=1080,height=1350]=clip.size??[]
  const w=stage?.W??8*Math.round(width/8),h=stage?.H??2*Math.round(height/2)
  const starts=acts.map((a,i)=>stage?.acts[i]?.from??report?.timeline?.[i]?.from??(i?resolveTime(a.from,music,score):0))
  Object.assign(metrics,{size:[w,h],fps,frames,duration:end})
  if(![end,fps,frames,w,h].every(n=>Number.isFinite(n)&&n>0)||starts.some((t,i)=>!Number.isFinite(t)||t>=end||(i?t<=starts[i-1]:t!==0))){
    add('timeline','acts','Invalid or unresolved timeline','Resolve score sections and order acts strictly inside the duration.','error')
    return done()
  }
  if(width!==w||height!==h)add('rounded-size','size','The renderer rounds the requested dimensions','Use a width divisible by 8 and an even height.')
  if(format&&(w!==format[0]||h!==format[1]))add('format','size','Different from the studio '+target+' master','Review framing at '+format.join(' × ')+' before delivery.')
  if(format&&fps!==30)add('cadence','fps','The studio master uses 30 fps','Verify motion and sound at the chosen cadence.')
  if(format&&!music.file)add('silent','music.file','This export will be silent','Attach the approved mix unless delivering a silent study.')
  if(typeof music.timing==='string'&&!options.timing&&!report)add('unresolved-score','music.timing','External score not supplied','Use quality on the saved project to resolve the score.')
  if(Number.isFinite(available)&&end-available>1/fps)add('score-length','music.start','The cut extends past the score','Check the start offset and the duration of the selected mix.')
  const names=new Set([...Object.keys(score.hits??{}),...Object.keys(score.signals??{}),...Object.keys(clip.vars??{}),...(report?.inputs??[])])
  const kick=score.hits?.kick??score.hits?.low
  const hitTimes=Array.isArray(kick)?kick.filter(x=>!Array.isArray(x)||(x[1]??1)>0)
    .map(x=>(Array.isArray(x)?x[0]:x)-start).filter(t=>t>=0&&t<end).sort((a,b)=>a-b):[]
  const hits=Array.isArray(kick)?hitTimes.length:report?.timeline?.reduce((n,a)=>n+(a.kickHits??0),0)
  metrics.kickHits=hits??null
  if((music.file||music.timing)&&!hits && (kick || sigillo || acts.some(usesKick)))
    add('no-kick','music.timing','No active kick found inside the cut','Check music.start, kick/low hits and bindings. For a beatless passage use a matching curve.')
  const intro={seconds:Math.min(end,6),camera:false,subject:false,light:false,travel:false}
  const counts=new Set(), marks=new Set(), anchorFrames=new Set()
  const at=t=>anchorFrames.add(Math.max(0,Math.min(frames-1,Math.round(t*fps))))
  for(const time of [0,.5,2,intro.seconds,end])at(time)
  if(hitTimes.length)at(hitTimes[0])
  let modelSeconds=0, cuts=0, shortest=null, cues=0, matched=0, previousEnd=0
  for(const [i,act] of acts.entries()){
    const current=stage?.acts[i], from=starts[i], to=starts[i+1]??end
    const where='acts['+i+']', list=models(act), camera=current?.cam??act.camera
    const tr=current?.tr??act.travel??{}, seconds=tr.cut?0:tr.seconds??2.5
    const a0=i?from-seconds*(tr.before??.5):0, a1=i?a0+seconds:0
    if(camera?.distance<16||camera?.lens<=0||Math.abs(camera?.tilt)>90)
      add('camera-range',where+'.camera','Static camera outside the studio framing range','Check the near plane, positive lens and tilt within ±90 degrees.')
    if(i){
      const previous=stage?.acts[i-1]?.cam??acts[i-1].camera
      for(const key of ['turn','tilt','roll']){
        const x=previous?.[key], y=camera?.[key]
        if(!seconds||!Number.isFinite(x)||!Number.isFinite(y))continue
        const delta=Math.abs(((y-x)%360+540)%360-180)
        if(delta>45&&delta/seconds>120){
          add('camera-jump',where+'.camera.'+key,'Static orientations differ by '+round(delta)+' degrees in '+round(seconds)+' s','Preview the passage. Ease the incoming angle or lengthen travel.')
          break
        }
      }
      if(seconds<0||a0<previousEnd-1e-6||a1>end+1e-6)
        add('travel-overlap',where+'.travel','Travel overlaps another passage or the film boundary','Shorten seconds or adjust before.','error')
      if(!seconds){
        cuts++
        if(direction!=='manual')add('cut',where+'.travel','Hard cut at '+round(from)+' s','Connect the same particles with travel.seconds and inspect both sides.',sigillo?'error':'warn')
      }else{
        shortest=shortest===null?seconds:Math.min(seconds,shortest)
        if(seconds*fps<6)add('fast-travel',where+'.travel','Fewer than six frames for the move','Extend travel or allow more space between acts.')
        if(a0<intro.seconds)intro.travel=true
      }
      if(anchorFrames.size<20)for(const t of [a0-1/fps,from,a1+1/fps])at(t)
    }
    previousEnd=a1
    if(list.length)modelSeconds+=to-from
    if(list.length)counts.add(list[0].set?.count??262144)
    marks.add(act.marks?.shape??clip.marks?.shape??'pixel')
    let motion=list.some(l=>modelMotion(l,names))
    for(const l of list)if(l.set?.elastic){
      const o=l.set.elastic,first=firstElasticEvent(o,score.hits,start,from,to,score.signals)
      if(first===null){
        add('elastic-rest',where,'Elastic field stays at rest','Check '+(o.drive?'signals.'+o.drive.signal:'hits.'+(o.hit??'kick'))+', impulse times and clock, or select a still pose.')
      }else{
        motion=true
        if(anchorFrames.size<20)at(Math.min(to-1/fps,Math.max(first,from)+.14))
      }
    }
    if(from<intro.seconds){
      intro.camera ||= dynamic(camera,names)
      intro.subject ||= motion
      intro.light ||= dynamic(act.light,names)
    }
    if(direction!=='manual'&&list.length&&!motion&&to-from>=6)
      add('model-hold',where,'No explicit model movement over '+round(to-from)+' s','Check the silhouette and animate a pivot, a joint or a morph independently from the camera.')
    if(act.cue){
      cues++
      const row=report?.timeline?.[i]
      const cue=current?.cue??(row?.cue?{source:row.cue,snap:row.at}:planCue({from,to,fps,start,hits:score.hits,signals:score.signals,framePeaks:music.framePeaks,cue:act.cue}))
      if(cue.source==='none')add('cue-miss',where+'.cue','No accent found in the cue window','Check the requested signal, source offset and search window.')
      else {matched++;if(anchorFrames.size<24)at(cue.snap)}
    }
  }
  Object.assign(metrics,{intro,modelSeconds:round(modelSeconds),nonModelSeconds:round(end-modelSeconds),primaryCounts:[...counts],marks:[...marks],cuts,shortestTravel:shortest===null?null:round(shortest),cues,matched})
  if(direction!=='manual'&&!intro.camera&&!intro.subject&&!intro.travel)
    add('opening','acts[0]','No authored camera, model gesture or travel detected in opening acts','Review the first six seconds and coordinate a gesture with the first accent.')
  if(sigillo){
    if(marks.size!==1||!marks.has('letters'))add('marks','marks','Sigillo expects letters throughout','Use letters on each act.','error')
    if(counts.size>1)add('samples','acts','Different primary model sample budgets','Use one count for every primary model.','error')
    if(Math.abs(modelSeconds-end*.5)>1/fps+1e-6)add('balance','acts','Model time differs from half the film by more than one frame','Balance model shots with procedural geometry and inspect the actual forms.')
    if(!models(acts[0]).length||!models(acts.at(-1)).length)add('cover','acts','Missing opening or closing model','Compare both endpoints to the cover.')
    if(!intro.light)add('opening-light','acts[0].light','No animated light control detected in opening acts','Verify surface lighting on a small preview.','note')
  }
  for(const warning of clipWarnings(clip).shotWarnings??[])add('source','acts',warning,'Review the original 3D source with shot_check.')
  for(const issue of measurements?.issues??[])add('sample',issue.where,issue.what,issue.fix??'Inspect the sampled frames.',issue.level)
  reviewTimes.push(...[...anchorFrames].sort((a,b)=>a-b).map(i=>round(i/fps)))
  return done()
}
