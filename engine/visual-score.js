// Dramaturgy supplied by the director, timing by Studio, staging by Vision.
// The compiler is deliberately read-only. Its output uses no private renderer.
import fs from 'node:fs'
import path from 'node:path'
import {packHeader,readParticlePack,readPackInto} from './particle-pack.js'
import {particleCatalog} from './particles.js'
import {restView} from './cinema.js'
import {worldTrackNames} from './core/world-tracks.js'
import {planCue,cueSources} from './core/cue.js'
import {shotPolicy} from './shot-policy.js'
import {compileParticleVideo} from './particle-video.js'
import {qualityReport} from './quality.js'
import {goodName} from './formula.js'
import {avScore} from './av-score.js'

const text={type:'string',minLength:1,maxLength:240},id={type:'string',pattern:'^[a-zA-Z0-9][a-zA-Z0-9_-]{0,60}$'}
const num={type:'number'},int={type:'integer'},obj=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false})
const intents=['reveal','gather','release','hold','return']
const accents=['kick','voice','impact','rise','snare','energy']
const motifSchema=obj({id,source:text,shot:{type:'object'},meaning:text,silhouette:text,detail:text,
  count:int,part:int,material:text,mark:text},['id'])
const cueSchema=obj({at:num,section:text,event:id,time:int,word:text,meaning:text,motif:id,intent:{type:'string',enum:intents},
  signal:{type:'string',enum:cueSources},strength:num,
  pose:{oneOf:[{type:'number',minimum:0,maximum:1},{type:'string',enum:['key']}],
    description:'Reach a fraction of shot.target on the accent, then hold. Use key for the measured GLB intermediate pose or 0 to return.'}})
const editionSchema=obj({name:id,revision:int},['name','revision'])
const musicSchema=obj({timing:text,version:text,start:num,file:text,voice:text,
  worldTracks:obj(Object.fromEntries(worldTrackNames.map(k=>[k,text]))),
  worldMotion:{type:'array',maxItems:worldTrackNames.length,uniqueItems:true,items:{type:'string',enum:worldTrackNames},
    description:'Copy worldMotion from a particle_catalog idea to smooth selected world channels. Event times and cues stay unchanged.'},
  framePeaks:{type:'array',maxItems:32,uniqueItems:true,items:text}},['timing','version'])
export const visualScoreSchema=obj({
  name:id,family:text,music:musicSchema,score:editionSchema,duration:num,fps:int,
  size:{type:'array',items:int,minItems:2,maxItems:2},
  motifs:{type:'array',minItems:1,maxItems:12,items:motifSchema},
  cues:{type:'array',maxItems:64,items:cueSchema},
  maxFrames:int
},['name','motifs'])

const check=(v,m)=>{if(!v)throw Error('visual_score · '+m)}
const range=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b
const integer=(v,a,b)=>Number.isSafeInteger(v)&&range(v,a,b)
const simple=v=>typeof v==='string'&&new RegExp(id.pattern).test(v)
const validText=v=>typeof v==='string'&&v.trim()&&v.length<=240&&!/[\x00-\x1f]/.test(v)
const round=x=>+x.toFixed(6)
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(v,b))
function keys(v,schema){
  check(v&&typeof v==='object'&&!Array.isArray(v),'atteso oggetto')
  for(const [k,value] of Object.entries(v)){
    check(Object.hasOwn(schema.properties,k),'campo sconosciuto '+k)
    const property=schema.properties[k]
    if(property===text)check(validText(value),'testo non valido '+k)
    if(property===id)check(simple(value),'identificatore non valido '+k)
    if(property.enum)check(property.enum.includes(value),'valore non valido '+k)
  }
  for(const k of schema.required)check(v[k]!==undefined,'manca '+k)
}
function local(root,name,extension){
  check(validText(name)&&extension.test(name)&&!/[\\:]/.test(name),'file locale non valido')
  let file=root
  for(const part of name.split('/')){
    check(part&&!part.startsWith('.'),'percorso relativo non sicuro')
    file=path.join(file,part)
    const stat=fs.lstatSync(file,{throwIfNoEntry:false})
    check(stat&&!stat.isSymbolicLink(),'file assente o collegamento '+name)
  }
  check(fs.statSync(file).isFile(),'file locale richiesto')
  return file
}

function scoreOf(root,o){
  keys(o,visualScoreSchema)
  keys(o.music,musicSchema)
  const {timing,version,file,voice,start=0}=o.music
  const p=local(root,timing,/\.json$/i)
  check(fs.statSync(p).size<=32*1024*1024,'mappa oltre 32 MiB')
  const t=JSON.parse(fs.readFileSync(p,'utf8'))
  check(t?.schema==='roccia.timing/1'&&t.source?.version===version&&/^v[1-9]\d*$/.test(version),'verifica mappa roccia.timing/1 e versione vN')
  for(const f of [file,voice])if(f!==undefined)local(root,f,/\.(wav|flac|mp3|ogg|m4a|aac|aiff?)$/i)
  check(!file||!t.source.sound||file===t.source.sound,'mix diverso dalla mappa')
  check(range(t.bpm,30,300)&&integer(t.beatsPerBar??4,1,12)&&range(t.offset??0,-36000,36000),'griglia musicale non valida')
  check(range(t.seconds,1,36000)&&range(start,0,t.seconds),'inizio non valido')
  const {duration=round(t.seconds-start),fps=24,size=[576,720],maxFrames=54000}=o
  check(range(duration,1,900)&&duration+start<=t.seconds+1e-6&&integer(fps,12,60),'durata o fps fuori intervallo')
  const frames=Math.round(duration*fps)
  check(integer(maxFrames,1,54000)&&frames<=maxFrames,'budget fotogrammi superato')
  check(Array.isArray(size)&&size.length===2&&size.every(v=>integer(v,256,2160))&&
    size[0]%8===0&&size[1]%2===0&&size[0]*size[1]<=3700000,'dimensioni non valide')
  const {hits={},signals={},sections=[]}=t
  check([hits,signals].every(v=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length<=256),
    'mappa dei segnali non valida')
  check(Array.isArray(sections)&&sections.length<=2048,'troppe sezioni')
  for(const s of sections)check(validText(s?.name)&&(s.title===undefined||typeof s.title==='string')&&
    (s.energy===undefined||range(s.energy,0,1))&&range(s.from,0,t.seconds+.01)&&range(s.to,s.from,t.seconds+.01)&&s.from<s.to,'sezione non valida')
  const live={},tables={}
  let budget=200000
  for(const [key,items] of Object.entries(hits)){
    goodName(key,'hits')
    check(Array.isArray(items)&&(budget-=items.length)>=0,'troppi attacchi')
    const list=[]
    let previous=-Infinity
    for(const h of items){
      const [x,w=1]=Array.isArray(h)?h:[h]
      check(range(x,previous,t.seconds+.01)&&range(w,0,100),'attacchi non validi o non ordinati')
      if(x>=start&&x<start+duration&&w>0)list.push([x-start,w,x-previous])
      if(w>0)previous=x
    }
    if(list.length)live[key]=list
  }
  if(!hits.kick&&live.low)live.kick=live.low
  if(!hits.snare&&live.mid)live.snare=live.mid
  budget=3000000
  for(const [key,q] of Object.entries(signals)){
    goodName(key,'signals')
    check(range(q?.fps,.1,1000)&&Array.isArray(q.values)&&q.values.length&&
      (budget-=q.values.length)>=0&&q.values.every(n=>range(n,-100,100)),'curva non valida '+key)
    const lo=Math.max(0,Math.floor(start*q.fps)),hi=Math.min(q.values.length,Math.ceil((start+duration)*q.fps))
    let max=0
    for(let i=lo;i<hi;i++)max=Math.max(max,q.values[i])
    if(max>1e-6)tables[key]=max
  }
  const framePeaks=o.music.framePeaks??[]
  check(Array.isArray(framePeaks)&&framePeaks.length<=32&&new Set(framePeaks).size===framePeaks.length&&
    framePeaks.every(key=>typeof key==='string'&&Object.hasOwn(signals,key)&&signals[key].fps===60&&!hits[key]?.length),
    'framePeaks richiede nomi distinti di segnali a 60 Hz senza eventi omonimi')
  return {timing:t,sections,hits,signals,framePeaks,live,tables,frames,duration,fps,start,size,beat:60/t.bpm,per:t.beatsPerBar??4}
}

function model(root,m,book){
  keys(m,motifSchema)
  check((m.source!==undefined)!==(m.shot!==undefined),'scegli source oppure shot per '+m.id)
  const shot=m.shot===undefined?{source:m.source}:structuredClone(m.shot)
  check(shot&&typeof shot==='object'&&!Array.isArray(shot),'shot non valido')
  for(const k of ['from','cue','travel','impact','layers','name','note'])check(shot[k]===undefined,'rimuovi '+k+' dallo shot di base')
  const file=local(root,shot.source,/\.rvp$/i)
  const available=packHeader(file).count
  const count=m.count??shot.count??Math.min(available,262144)
  check(integer(count,100,Math.min(available,1000000)),'count non valido per '+m.id)
  if(shot.set?.motion?.kind==='rig')check(!shot.count||shot.count===count,'mantieni la densità del rig')
  for(const extra of [shot.target,shot.set?.midPose])if(extra!==undefined)local(root,extra,/\.rvp$/i)
  check(!shot.set?.face,'la recitazione richiede la regia dedicata')
  const {rows,parts,bounds}=readParticlePack(file,count)
  const view=restView(rows.subarray(0,4096*12))
  let radius=0,partCount=0
  for(let i=0;i<rows.length;i+=12){
    radius=Math.max(radius,Math.hypot(rows[i],rows[i+1],rows[i+2]))
    if(rows[i+11]===m.part)partCount++
  }
  check(radius>0,'modello privo di estensione')
  shot.count=count
  shot.material=m.material??shot.material??'original'
  shot.mark=m.mark??shot.mark??shot.marks?.shape??'pixel'
  shot.effect??=shot.target?'return':'still'
  for(const k of ['material','mark','effect'])check(Object.hasOwn(book[k],shot[k]),'ricetta sconosciuta '+shot[k])
  shot.set??={}
  if(m.part!==undefined){
    check(integer(m.part,0,0xffffff)&&partCount>0,'parte assente nella densità scelta')
    check(!shot.set.motion&&!shot.target,'non sovrapporre una deformazione ai vincoli del rig')
    shot.set.firstPart=shot.set.lastPart=m.part
  }
  const camera=!!(shot.camera||shot.motion||[...shot.curves??[],...shot.bindings??[]].some(x=>x.target.startsWith('camera.')))
  const protectedPose=!!(shot.set.motion||shot.set.elastic||book.effect[shot.effect].set?.elastic||shot.target||camera||shot.curves?.length)
  const policy=shotPolicy({subject:'rigid',mode:'3d',camera:camera?'fixed':'parallax',motion:'rigid'})
  return {...m,shot,parts,view,bounds,radius,camera,protectedPose,policy:policy.status}
}

// Only an actual energy envelope can identify a low-energy interval. Sparse
// written drums alone are not evidence that the whole mix is silent.
function pauses(s){
  const q=s.signals.energy
  if(!q)return []
  const threshold=Math.min(.085,Math.max(.005,(s.tables.energy??0)*.09))
  const result=[]
  let beginning=null
  const last=Math.min(q.values.length,Math.ceil((s.start+s.duration)*q.fps))
  for(let i=Math.floor(s.start*q.fps);i<=last;i++){
    const at=clamp(i/q.fps-s.start,0,s.duration)
    if(i<last&&q.values[i]<=threshold){beginning??=at;continue}
    if(beginning!==null&&at-beginning>=Math.max(.45,s.beat*.85))
      result.push({from:round(beginning),to:round(at),threshold:round(threshold)})
    beginning=null
  }
  return result
}
function boundaries(s,cues,rests){
  check(Array.isArray(cues)&&cues.length<=64,'fino a 64 indicazioni')
  const marks=new Map(),min=Math.max(6,Math.ceil(.36*s.fps))
  for(const c of cues){
    keys(c,cueSchema)
    check([c.at,c.section,c.event].filter(x=>x!==undefined).length===1,'specifica at, event oppure section')
    check(!Object.hasOwn(c,'time')||c.section!==undefined&&integer(c.time,1,2048),'ricorrenza della sezione non valida')
    if(c.strength!==undefined)check(range(c.strength,0,1),'strength tra 0 e 1')
    if(c.pose!==undefined)check(c.pose==='key'||range(c.pose,0,1),'pose tra 0 e 1 oppure key')
    let at=c.at
    if(c.event!==undefined){
      at=s.events?.find(e=>e.id===c.event)?.at
      check(at!==undefined,'evento assente dalla revisione av_score '+c.event)
    }
    if(c.section!==undefined){
      const q=s.sections.filter(r=>r.name===c.section)[(c.time??1)-1]
      check(q&&q.to>s.start&&q.from<s.start+s.duration,'sezione assente dall’estratto '+c.section)
      at=Math.max(0,q.from-s.start)
    }
    const frame=Math.round(at*s.fps)
    check(range(at,0,s.duration)&&frame<s.frames&&!marks.has(frame),'tempo non valido o due indicazioni sullo stesso frame')
    marks.set(frame,{...c,at})
  }
  if(!marks.has(0))marks.set(0,{at:0})
  const frames=[...marks.keys(),s.frames].sort((a,b)=>a-b)
  check(frames.slice(1).every((v,i)=>v-frames[i]>=min),'indicazioni troppo vicine')
  function add(at){
    if(rests.some(r=>at>r.from&&at<r.to))return
    const frame=Math.round(at*s.fps)
    if(frame<=0||frame>=s.frames||frames.some(x=>Math.abs(x-frame)<min))return
    if(marks.size>=64)return
    marks.set(frame,{at});frames.push(frame)
  }
  for(const r of rests){add(r.from);add(r.to)}
  for(const q of s.sections){add(q.from-s.start);add(q.to-s.start)}
  // Very long intervals still need movement. Split them only at written bar lines.
  const length=s.per*s.beat
  const stride=length*Math.max(4,Math.ceil(s.duration/(40*length)))
  for(let a=(s.timing.offset??0)-s.start;a<s.duration;a+=stride){
    if(a<=0||frames.some(f=>Math.abs(f/s.fps-a)<Math.min(3,stride*.55)))continue
    add(a)
  }
  const sorted=[...marks.keys()].sort((a,b)=>a-b)
  return sorted.map((frame,i)=>{
    const from=frame/s.fps,to=i+1<sorted.length?sorted[i+1]/s.fps:s.duration
    const section=s.sections.find(r=>r.from<=from+s.start+.5/s.fps&&r.to>from+s.start+.5/s.fps)
    const pause=rests.some(r=>r.from<=(from+to)/2&&r.to>(from+to)/2)
    return {from,to,frame,section:section?.name,title:section?.title,energy:section?.energy,pause,cue:marks.get(frame)}
  })
}

function interval(s,row){
  const {from,to}=row
  const inputs={},hits={}
  for(const [key,list] of Object.entries(s.live)){
    const active=list.filter(([at])=>at>=from&&at<to)
    if(!active.length)continue
    hits[key]=active
    let peak=0
    for(const [,value] of active)peak=Math.max(peak,value)
    inputs[key]={count:active.length,peak:round(peak)}
  }
  for(const [key,q] of Object.entries(s.signals)){
    if(s.hits[key])continue
    const a=Math.floor((from+s.start)*q.fps),b=Math.min(q.values.length,Math.ceil((to+s.start)*q.fps))
    let peak=0,sum=0
    for(let i=a;i<b;i++){peak=Math.max(peak,q.values[i]);sum+=q.values[i]}
    if(peak>1e-6)inputs[key]={peak:round(peak),mean:round(sum/(b-a))}
  }
  return {inputs,hits}
}

// Prefer a clear attack after space, or a crest of a named continuous signal.
// Run the native cue planner again to report what the saved shot will play.
function accentFor(s,row,hits,preferred){
  const {from,to}=row,len=to-from
  let best
  for(const key of preferred){
    let target,rank=-1
    for(const [at,value,gap] of hits[key]??[]){
      const p=(at-from)/len
      if(p<.16||p>.84)continue
      const weight=value*(1+.45*clamp(gap/(s.beat*2)))*(1-.64*Math.abs(.54-p))
      if(weight>rank){rank=weight;target=p}
    }
    const cue={at:target??.52,window:target===undefined?Math.min(3,.28*len):.55/s.fps,prefer:key}
    const result=planCue({...s,from,to,cue})
    if(result.source!=='none'){
      const {source,time,strength,frame,snap}=result
      best={source,time:round(time),songTime:round(time+s.start),strength:round(strength),
        frame,snap:round(snap),errorMs:round((snap-time)*1000),cue}
      break
    }
  }
  return best
}
const gesture={
  reveal:{distance:1,tilt:9,y:18,turn:19,light:.22,description:'La camera si avvicina mentre la luce scopre il bordo.'},
  gather:{distance:-.38,tilt:-6,y:-28,turn:-12,light:-.08,description:'La massa si abbassa e la camera lascia spazio sopra il profilo.'},
  release:{distance:.72,tilt:14,y:39,turn:28,light:.26,description:'La massa risale, con un passaggio obliquo della camera.'},
  hold:{distance:0,tilt:0,y:0,turn:0,light:-.33,description:'La regia sospende il movimento aggiunto e riduce la luce.'},
  return:{distance:.38,tilt:4,y:12,turn:-10,light:.1,description:'Il gesto si riduce e la vista torna alla posa di riposo.'}
}
const keyword=x=>x?.normalize('NFKC').toLowerCase().trim()
function interpret(s,rows,motifs,limits){
  const byId=new Map(motifs.map(m=>[m.id,m])),motifsByWord=new Map(),motifsBySection=new Map(),visits=new Map()
  const byMeaning=new Map()
  for(const motif of motifs)if(motif.meaning){
    const key=keyword(motif.meaning)
    byMeaning.set(key,byMeaning.has(key)?null:motif)
  }
  const main=motifs[0]
  let index=0,previous=main
  for(const [i,row] of rows.entries()){
    const {cue,from,to}=row
    const {inputs,hits}=interval(s,row)
    const word=keyword(cue.word),section=keyword(row.title??row.section)?.replace(/[-_ ]?\d+$/,'')
    const named=byMeaning.get(keyword(cue.meaning))
    const recurring=word&&motifsByWord.get(word)
    const memory=section&&motifsBySection.get(section)
    const last=i===rows.length-1
    const selected=cue.motif!==undefined?byId.get(cue.motif):
      named||recurring||(row.pause?previous:cue.intent==='return'?main:memory||(last&&i>1?main:motifs[index++%motifs.length]))
    check(selected,'motivo sconosciuto '+cue.motif)
    if(word)motifsByWord.set(word,selected)
    if(section&&!row.pause)motifsBySection.set(section,selected)
    const visit=(visits.get(selected.id)||0)+1
    visits.set(selected.id,visit)
    const energy=clamp(inputs.energy?.mean??(row.pause?0:row.energy??.45))
    const intent=cue.intent??(row.pause?'hold':i===0?'reveal':last&&selected===main?'return':
      rows[i-1].pause||energy>.62?'release':energy<.36?'gather':'reveal')
    const preferred=cue.signal?[cue.signal]:[...new Set([...(cue.word?['voice']:[]),
      ...(intent==='release'?['impact','kick']:intent==='gather'?['rise','voice']:['kick','voice']),...accents])]
    const accent=intent==='hold'?undefined:accentFor(s,row,hits,preferred)
    if(!accent&&cue.signal&&intent!=='hold')limits.add('Nessun picco interno di '+cue.signal+' nel segmento a '+round(from)+' s.')
    const strength=cue.strength??clamp(.24+.54*energy+.18*clamp(accent?.strength??0))
    const gain=round(strength*Math.min(1,(to-from)/1.8))
    const direction=motifs.indexOf(selected)%2?-1:1
    const reason=[cue.meaning??selected.meaning,
      cue.motif?'Motivo scelto dalla regia.':named?'Corrispondenza con il significato dichiarato.':
      recurring?'Ripresa della parola indicata.':memory===selected?'Ritorno della sezione.':null,visit>1?'Ritorna il motivo '+selected.id+' alla visita '+visit+'.':null,
      row.pause?'Energia bassa misurata nella mappa.':null,
      accent?'Accento '+accent.source+' sul fotogramma '+accent.frame+'.':null,
      selected.protectedPose?'Mantengo i vincoli e le curve dello shot fornito.':gesture[intent].description].filter(Boolean).join(' ')
    Object.assign(row,{intent,visit,motif:selected.id,subject:selected,inputs,energy:round(energy),accent,
      gain,direction,reason,word:cue.word,meaning:cue.meaning??selected.meaning})
    previous=selected
  }
  return rows
}

// The pose belongs to the motif, even if a different subject intervenes.
// Only an explicit pose opts in. Leave legacy return pulses and rig clocks alone.
function planPoses(root,s,rows){
  const levels=new Map()
  for(const {cue,subject:m} of rows){
    if(cue.pose===undefined||levels.has(m))continue
    const {target,set,curves=[],bindings=[],count}=m.shot
    check(target,'pose richiede shot.target per '+m.id)
    check(set.morph===undefined&&![...curves,...bindings].some(c=>/^(layers\.0+\.)?set\.morph$/.test(c.target)),
      'pose e set.morph controllano la stessa forma in '+m.id)
    levels.set(m,0)
    // Fit the destination and optional authored midpoint without keeping a
    // second cloud in memory. Camera animation supplied by the user wins.
    if(!m.camera)for(const file of [target,set.midPose].filter(Boolean)){
      const src=local(root,file,/\.rvp$/i)
      readPackInto(src,Math.min(count,packHeader(src).count),block=>{
        for(let i=0;i<block.length;i+=12)m.radius=Math.max(m.radius,Math.hypot(block[i],block[i+1],block[i+2]))
      })
    }
  }
  for(const row of rows){
    const {subject:m,cue,accent}=row
    if(!levels.has(m))continue
    const keyed=cue.pose==='key'
    if(keyed)check(m.shot.set.midPose&&m.shot.set.paired,'pose key richiede uno shot con midPose e paired per '+m.id)
    const from=levels.get(m),to=keyed?(m.shot.set.midAt??.5):(cue.pose??from)
    if(keyed)check(Number.isFinite(to)&&to>0&&to<1,'midAt non valido per '+m.id)
    if(from===to){row.pose={from,to};continue}
    const frame=accent?.frame??Math.round((row.from+row.to)*s.fps/2)
    row.pose={from,to,frame,at:round(frame/s.fps),source:accent?.source??'midpoint',...(keyed?{key:true}:{})}
    row.reason+=' Posa da '+from+' a '+to+' al fotogramma '+frame+'.'
    levels.set(m,to)
  }
}
function poseCurve(s,rows,curves,model){
  if(!rows[0].pose)return
  const start=rows[0].from,keys=[[0,rows[0].pose.from]]
  const changes=rows.filter(r=>r.pose.from!==r.pose.to)
  // Very long gestures exceed the formula budget. Keep one shot and sum
  // bounded blocks on the film clock, just as local smooth keys would.
  if(changes.length>26){
    const vars=s.poseVars??={},terms=[String(rows[0].pose.from)]
    for(let i=0;i<changes.length;i+=26){
      let n=Object.keys(vars).length,name='rvPose'+n
      while(Object.hasOwn(vars,name)||Object.hasOwn(s.hits,name)||Object.hasOwn(s.signals,name))name='rvPose'+(++n)
      vars[name]=changes.slice(i,i+26).map(({frame,pose})=>
        '('+(pose.to-pose.from)+')*smooth('+frame+','+pose.frame+',T*'+s.fps+')').join('+')
      terms.push(name)
    }
    model.morph=terms.join('+')
    return
  }
  for(const {pose,from} of rows){
    if(pose.from===pose.to)continue
    // A flat interval before each change prevents interpolation through rests.
    const begin=round(from-start)
    if(begin>keys.at(-1)[0])keys.push([begin,pose.from])
    keys.push([round((pose.frame-rows[0].frame)/s.fps),pose.to])
  }
  if(keys.length===1)model.morph=keys[0][1]
  else curves.push({target:'set.morph',time:'t',keys,easing:'smooth'})
}

function groupsFor(rows){
  const groups=[]
  for(const r of rows){
    const previous=groups.at(-1)
    // Keep an authored p/t clock intact across adjacent semantic cues.
    if(r.subject.protectedPose&&previous?.subject===r.subject){
      previous.rows.push(r)
      previous.to=r.to
    } else groups.push({from:r.from,to:r.to,subject:r.subject,rows:[r]})
    r.shot=groups.length-1
  }
  return groups
}
function direct(s,g,previous,limits){
  const {from,to,rows,subject:m}=g
  const shot=structuredClone(m.shot),view=m.view
  const preserved=m.protectedPose
  const curves=shot.curves??=[],bindings=shot.bindings??=[]
  const claimed=new Set([...curves,...bindings].map(r=>r.target.replace(/^layers\.0\./,'')))
  const has=key=>rows.some(r=>r.intent!=='hold'&&r.gain>0&&r.inputs[key])
  const mass=s.live.kick?'kickMotion':'kick'
  const first=rows[0]
  shot.name=m.id+' · '+first.intent+' '+first.visit
  if(previous){
    shot.from=from
    const same=previous.subject.id===m.id
    const duration=Math.min(1.6,Math.max(6/s.fps,s.beat*(same ? .7 : 1.55)),.8*(previous.to-previous.from),.8*(to-from))
    shot.travel={seconds:round(duration),before:.5,path:view.spans[1]>view.spans[0]?'column':'river',
      wave:same?'together':first.intent==='return'?'right':'left',
      spread:same?0:.6,threads:0,swirl:0,flow:same?0:.06}
  }
  if(!preserved&&first.accent)shot.cue=first.accent.cue
  const model=shot.set
  poseCurve(s,rows,curves,model)
  model.worldLight??=1
  if(view.mirrored&&!preserved)model.twoSided??=1
  const light=shot.light??={}
  light.glow??=.14
  light.whiteGlow??=.018
  light.shoulder??=1
  model.bright??=shot.mark==='pixel'?.36:.65
  // Curves use local seconds. A supplied rig's progress and authored Blender
  // camera never receive a cue warp or a new boundary inside their run.
  function curve(target,start,level,lag=0){
    if(claimed.has(target))return
    const keys=[[0,round(start)]]
    for(const row of rows){
      const len=row.to-row.from
      const peak=clamp((row.accent?row.accent.frame/s.fps:row.from+len*.5)-row.from+lag*len,.09*len,.91*len)
      keys.push([round(row.from-from+peak),round(level(row))],[round(row.to-from),round(start)])
    }
    curves.push({target,time:'t',keys,easing:'smooth'})
  }
  function bind(target,signal,amp,base){
    if(claimed.has(target))return
    bindings.push({target,signal,amp:round(amp),...(base!==undefined?{base}:{})})
  }
  const motion=r=>gesture[r.intent],drive=r=>r.gain
  const exposure=light.exposure??1.06
  if(Number.isFinite(exposure)){
    if(rows.length<=12)curve('light.exposure',exposure,r=>exposure+motion(r).light*drive(r))
    else limits.add('Molte indicazioni sullo stesso rig. Mantengo l’esposizione di base e i legami continui.')
  }
  if(has('snare'))bind('light.glow','snare',.055)
  else if(has('impact'))bind('light.glow','impact',.07)
  if(has('voice'))bind('set.rim','voice',.24)
  else if(has('harmony'))bind('set.rim','harmony',.15)
  if(has('energy'))bind('light.exposure','energy',.09)
  if(has('effects'))bind('light.whiteGlow','effects',.018)
  if(!m.camera){
    const fit=Math.max(1480,Math.ceil((m.radius+36)*Math.hypot(1,1380/502)))
    const home=fit+285
    shot.camera='locked'
    shot.motion={lens:1380,distance:home,tilt:view.elevation}
    if(rows.length<=12){
      for(const field of ['distance','focus'])curve('camera.'+field,home,r=>home-260*motion(r).distance*drive(r))
      curve('camera.turn',0,r=>r.direction*view.turnScale*motion(r).turn*drive(r),.075)
      curve('camera.tilt',view.elevation,r=>clamp(view.elevation+motion(r).tilt*drive(r),-74,74),-.07)
    }
    const bass=has('bass')?'bass':has('bassNote')?'bassNote':null
    if(bass)for(const field of ['distance','focus'])bind('camera.'+field,bass,-25)
  }else limits.add('Camera fornita conservata. Controlla il rapporto d’aspetto e la durata delle curve in secondi.')
  if(!preserved){
    if(model.turn===undefined)curve('set.turn',view.yaw??0,r=>(view.yaw??0)-r.direction*motion(r).turn*.66*drive(r)*view.turnScale,-.045)
    if(model.y===undefined)curve('set.y',0,r=>motion(r).y*drive(r))
    if(has('kick')){
      bind('set.y',mass,13*first.gain)
      model.wave??=round(.18+.34*first.gain)
      model.waveTrack??=0
      model.waveSpeed??=round(clamp(630/s.beat,760,1840))
      model.radial??=view.spans[1]>1.7*view.spans[0]?0:1
    } else if(has('snare')){model.wave??=.21;model.waveTrack??=4}
    if(has('voice'))model.voice??=round(.12+.18*first.gain)
    if(has('rise'))bind('set.high','rise',12,34)
  } else {
    limits.add('I vincoli e le trasformazioni originali possono proseguire anche nei tratti di energia bassa.')
    if(has('kick')&&!m.camera)for(const field of ['distance','focus'])bind('camera.'+field,mass,-22)
    if(has('kick')&&m.camera)bind('light.exposure',mass,.085)
  }
  for(const link of bindings){
    const k=link.signal
    check(s.live[k]||s.tables[k]||(k==='kickMotion'&&s.live.kick),'segnale assente nell’estratto '+k)
  }
  check(bindings.length<=64&&curves.length<=64,'troppi legami o curve')
  return shot
}

function study(o,groups){
  const scenes=groups.map(({subject:m,rows})=>{
    const span=m.view.spans.join(' × ')
    const motion=rows[0].pose?'La forma segue le pose della partitura, mantenendo ciascun valore fino al gesto successivo.':m.protectedPose?'Controlli originali e luce legata alla partitura':
      rows.map(r=>gesture[r.intent].description).join(' ')
    const detail=m.part!==undefined?'Parte '+m.part+' interessata dalla risposta della superficie':
      'Ingombro centrale della posa di riposo '+span+' unità'
    return {silhouette:m.silhouette??('Profilo '+m.id+' con estensioni '+span),
      motion,origin:m.shot.source+' con '+m.parts+' parti nel campione',
      return:rows[0].pose?'Posa finale del motivo '+rows.at(-1).pose.to:m.protectedPose?'Verificare il ritorno nelle curve originali':'Rientro dei controlli di posa sulle coordinate di riposo',
      detail:m.detail??detail}
  })
  return {film:o.name,family:o.family??[...new Set(groups.map(g=>g.subject.silhouette??g.subject.id))].join(' e '),scenes}
}

export async function visualScore(root,o){
  check(typeof root==='string'&&path.isAbsolute(root)&&fs.lstatSync(root).isDirectory(),'serve una cartella progetto locale')
  keys(o,visualScoreSchema)
  check((o.music!==undefined)!==(o.score!==undefined),'scegli music oppure score')
  let edition
  if(o.score!==undefined){
    keys(o.score,editionSchema)
    check(integer(o.score.revision,1,1e8),'revisione av_score non valida')
    edition=await avScore(root,{action:'read',...o.score})
    const {fps,duration}=edition.clock
    check((o.fps??fps)===fps&&(o.duration??duration)===duration,'mantieni fps e durata di av_score')
    o={...o,fps,duration,music:{...edition.music,version:edition.version}}
  }
  const s=scoreOf(root,o)
  if(edition)s.events=edition.events
  check(Array.isArray(o.motifs)&&integer(o.motifs.length,1,12),'da 1 a 12 motivi')
  const home=path.dirname(root),book=particleCatalog(home)
  const motifs=o.motifs.map(m=>model(root,m,book))
  check(new Set(motifs.map(m=>m.id)).size===motifs.length,'identificatori dei motivi duplicati')
  const limits=new Set()
  if(!o.music.file)limits.add('Prova muta con i soli segnali della mappa.')
  if(!s.signals.energy)limits.add('Manca una curva di energia. Una pausa della batteria non prova il silenzio del mix.')
  if(!s.live.kick&&!s.tables.kick)limits.add('Nessuna cassa attiva nell’estratto. Nessun impulso aggiunto.')
  if(!o.family||motifs.some(m=>!m.silhouette||!m.detail))
    limits.add('Studio preliminare. Completa famiglia, silhouette e dettaglio dopo il confronto visivo.')
  if(!Object.keys(s.tables).length&&!Object.keys(s.live).length)
    limits.add('Nessun segnale attivo. I gesti dipendono solo dai tempi e dalle indicazioni di regia.')
  const rests=pauses(s),rows=interpret(s,boundaries(s,o.cues??[],rests),motifs,limits)
  planPoses(root,s,rows)
  const groups=groupsFor(rows)
  const shots=groups.map((g,i)=>direct(s,g,groups[i-1],limits))
  for(const m of motifs)if(!rows.some(r=>r.subject===m))limits.add('Motivo non usato '+m.id+'.')
  const {version,...music}=o.music
  const video={size:s.size,fps:s.fps,duration:s.duration,music,hold:0,...(s.poseVars?{vars:s.poseVars}:{})}
  const recipe={name:o.name,direction:'manual',video,shots}
  const {data,report}=await compileParticleVideo(home,root,recipe)
  check(JSON.stringify(data,null,1).length<=2e6,'ricetta compilata oltre il limite di scrittura')
  const forms=study(o,groups)
  const quality=qualityReport(data,{report,timing:s.timing,direction:'manual',forms})
  for(const warning of report.warnings)if(!warning.startsWith('Silent video.'))limits.add(warning)
  const timeline=rows.map(({subject,from,to,frame,shot,section,cue,motif,intent,energy,inputs,pose,word,meaning,visit,reason,accent,gain,pause})=>({
    shot,from:round(from),to:round(to),frame,endFrame:Math.round(to*s.fps),
    songTime:round(from+s.start),bar:round((from+s.start-(s.timing.offset??0))/s.beat/s.per),
    section,event:cue.event,word,meaning,motif,visit,intent,gain,energy,pause,inputs,
    ...(pose?{pose}:{}),...(cue.at!==undefined?{requestedAt:cue.at}:{}),...(accent?{accent}:{}),reason
  }))
  return {...recipe,recipe,version,forms,quality,timeline,pauses:rests,limits:[...limits],
    ...(edition?{score:{...o.score,sha256:edition.sha256}}:{}),
    geometry:motifs.map(m=>({id:m.id,file:m.shot.source,count:m.shot.count,parts:m.parts,bounds:m.bounds,
      restView:m.view,policy:m.policy,preserved:m.protectedPose})),
    frames:report.frames,modelBytes:report.modelBytes}
}
