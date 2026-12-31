// One video clock for lips and expressions, including random seeks in the contact sheet.
// Times are seconds. Positive offset delays the whole performance. Nothing here reads files.
const shapes = ['MBP','A','EI','OU','FV','REST']
const channels = ['blink','brow','smile']
const byLetter = {a:'A',e:'EI',i:'EI',y:'EI',o:'OU',u:'OU',m:'MBP',b:'MBP',p:'MBP',f:'FV',v:'FV'}

function checkObject(value,where,keys){
  if(!value || typeof value!=='object' || Array.isArray(value)) throw new Error(where+': expected an object')
  if(keys) for(const key of Object.keys(value)){
    if(!keys.includes(key)) throw new Error(where+'.'+key+': unknown property (allowed: '+keys.join(', ')+')')
  }
}
function number(value,where){
  if(!Number.isFinite(value)) throw new Error(where+': expected a finite number')
  return value
}
function list(face,key){
  const values=face[key]===undefined ? [] : face[key]
  if(!Array.isArray(values)) throw new Error('face.'+key+': expected an array')
  return values
}

// Italian spelling is an estimate, never a phoneme analysis. Skip the silent i of
// "ciao", "gioco", "figlio". Give doubled labials a longer contact. On sustained
// notes leave the extra time to vowels rather than stretching an initial closure.
function estimate(word,out){
  const letters=word.text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
    .replace(/(gl|[cg])i(?=[aeou])/g,'$1')
  const units=[]
  let lead=0
  for(const c of letters){
    const shape=byLetter[c]
    if(!shape){
      if(/[a-z]/.test(c) && c!=='h') lead+=.24
      continue
    }
    const contact=shape==='MBP'||shape==='FV', last=units.at(-1)
    if(last && last.shape===shape && !lead){
      last.weight+=contact ? .42 : .65
    }else{
      units.push({shape,contact,weight:(contact ? .64 : 1)+Math.min(.5,lead)})
    }
    lead=0
  }
  if(!units.length) return
  const duration=word.to-word.from
  let labials=0,vowels=0
  for(const u of units) if(u.contact) labials+=u.weight; else vowels+=u.weight
  const contactTime=vowels ? Math.min(.18,duration/(vowels+labials)) : duration/labials
  const vowelTime=vowels ? (duration-contactTime*labials)/vowels : 0
  let from=word.from
  for(const u of units){
    const to=u===units.at(-1) ? word.to : from+u.weight*(u.contact?contactTime:vowelTime)
    out.push({from,to,shape:u.shape})
    from=to
  }
}

function intervals(face,key,offset){
  const words=key==='words'
  const result=list(face,key).map((value,i)=>{
    const at='face.'+key+'['+i+']'
    checkObject(value,at,words ? null : ['shape','from','to'])
    // Also accept Music song_context(word_timestamps=true) and live/voice.js.
    const from=words && value.from===undefined ? value.start_s??value.t0 : value.from
    const to=words && value.to===undefined ? value.end_s??value.t1 : value.to
    const a=number(from,at+'.from')+offset,b=number(to,at+'.to')+offset
    if(!Number.isFinite(b-a) || !(b>a)) throw new Error(at+': to must be after from')
    if(words){
      const text=value.text??value.w
      if(typeof text!=='string' || !text.trim()) throw new Error(at+'.text: expected a word')
      return {from:a,to:b,text}
    }
    const shape=typeof value.shape==='string' && value.shape.toUpperCase()
    if(!shapes.includes(shape)) throw new Error(at+'.shape: choose '+shapes.join(', '))
    return {from:a,to:b,shape}
  }).sort((a,b)=>a.from-b.from)
  for(let i=1;i<result.length;i++){
    const current=result[i],end=result[i-1].to
    if(Math.abs(current.from-end)<1e-9 && current.to>end) current.from=end
    if(current.from<end) throw new Error('face.'+key+': overlapping intervals at '+current.from+' s')
  }
  return result
}

// Cut only the overridden portions. A manual REST can silence several estimated
// sounds, and a correction inside a sustained vowel preserves both of its ends.
function override(estimated,manual){
  if(!manual.length) return estimated
  const poses=manual.slice()
  let first=0
  for(const p of estimated){
    let from=p.from
    while(first<manual.length && manual[first].to<=from) first++
    for(let i=first;i<manual.length && manual[i].from<p.to;i++){
      const m=manual[i]
      if(m.from>from) poses.push({...p,from,to:m.from})
      from=m.to
    }
    if(from<p.to) poses.push({...p,from})
  }
  return poses.sort((a,b)=>a.from-b.from)
}

// Keep the centre of every shape steady even in fast speech. Move the transition
// into the less important neighbour so a consonant really closes the lips. Never
// anticipate or carry sound across a gap in the supplied timings.
function mouthKeys(poses,manual){
  const keys=[],explicit=new Set(manual)
  const priority=p=>(explicit.has(p)?2:0)+(p.shape==='MBP'||p.shape==='REST'?1:0)
  function ramp(p,q){
    const delta=q ? priority(p)-priority(q) : -1
    if(delta>0) return 0
    return Math.min((p.to-p.from)*.33,delta<0 ? .055 : .035)
  }
  for(let i=0;i<poses.length;i++){
    const p=poses[i],prev=poses[i-1]?.to===p.from?poses[i-1]:null,next=poses[i+1]?.from===p.to?poses[i+1]:null
    if(!prev) keys.push({t:p.from,shape:'REST'})
    keys.push({t:p.from+ramp(p,prev),shape:p.shape},{t:p.to-ramp(p,next),shape:p.shape})
    // A light jaw dip makes "casa" or "nono" articulate twice. Consecutive
    // written vowels were merged above. Never alter a hand-authored hold.
    if(next?.shape===p.shape && ['A','EI','OU'].includes(p.shape) && !explicit.has(p) && !explicit.has(next))
      keys.push({t:p.to,shape:p.shape,weight:.55})
    if(!next) keys.push({t:p.to,shape:'REST'})
  }
  return keys
}

export function compileFace(face){
  checkObject(face,'face',['words','poses','expressions','offset','rig'])
  const offset=number(face.offset===undefined?0:face.offset,'face.offset')
  const estimated=[],manual=intervals(face,'poses',offset)
  for(const w of intervals(face,'words',offset)) estimate(w,estimated)
  const poses=override(estimated,manual)
  const expressions={blink:[],brow:[],smile:[]}
  for(const [i,key] of list(face,'expressions').entries()){
    const at='face.expressions['+i+']'
    checkObject(key,at,['t',...channels])
    const t=number(number(key.t,at+'.t')+offset,at+'.t')
    if(!channels.some(k=>Object.hasOwn(key,k))) throw new Error(at+': expected blink, brow or smile')
    for(const k of channels) if(Object.hasOwn(key,k)){
      const value=number(key[k],at+'.'+k),lo=k==='blink'?0:-1
      if(value<lo || value>1) throw new Error(at+'.'+k+': expected '+lo+' to 1')
      expressions[k].push({t,value})
    }
  }
  for(const k of channels){
    const keys=expressions[k].sort((a,b)=>a.t-b.t)
    for(let i=1;i<keys.length;i++) if(keys[i-1].t===keys[i].t)
      throw new Error('face.expressions: duplicate '+k+' at '+keys[i].t+' s')
  }
  return {poses,mouth:mouthKeys(poses,manual),expressions}
}

function pair(keys,t){
  let lo=0,hi=keys.length
  while(lo<hi){
    const mid=(lo+hi)>>>1
    if(keys[mid].t<=t) lo=mid+1
    else hi=mid
  }
  const a=keys[Math.max(0,lo-1)],b=keys[Math.min(keys.length-1,lo)]
  const x=a===b ? 0 : (t-a.t)/(b.t-a.t)
  return [a,b,x*x*(3-2*x)]
}

export function sampleFace(track,t){
  number(t,'face time')
  const out={MBP:0,A:0,EI:0,OU:0,FV:0,blink:0,brow:0,smile:0}
  if(track.mouth.length){
    const [a,b,u]=pair(track.mouth,t)
    if(a.shape!=='REST') out[a.shape]+=(1-u)*(a.weight??1)
    if(b.shape!=='REST') out[b.shape]+=u*(b.weight??1)
  }
  for(const k of channels) if(track.expressions[k].length){
    const [a,b,u]=pair(track.expressions[k],t)
    out[k]=a.value*(1-u)+b.value*u
  }
  return out
}
