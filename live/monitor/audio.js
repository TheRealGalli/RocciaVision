// Audio Studio exports absolute song seconds. The browser transport passes
// elapsed seconds from the beginning of the selected passage.
const validText=s=>typeof s==='string'&&s.trim().length>0&&s!=='.'&&s!=='..'&&s.length<=255&&!/[\x00-\x1f\x7f/\\]/.test(s)
const fields=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&
 Object.keys(o).length===keys.length&&keys.every(key=>Object.hasOwn(o,key))

export function validateLink(data){
 if(!fields(data,['schema','project','version','title','bpm','from','to','hits'])||
    data.schema!=='roccia.audio-link/1')throw Error('Monitor · Collegamento Audio non valido')
 const {schema,project,version,title,bpm,from,to,hits}=data
 if(!validText(project)||!validText(title)||
    typeof version!=='string'||!/^v[1-9]\d*$/.test(version))
  throw Error('Monitor · Progetto o versione Audio non validi')
 if(!Number.isFinite(bpm)||bpm<30||bpm>300||!Number.isFinite(from)||!Number.isFinite(to)||
    from<0||from>=to||to>36000)throw Error('Monitor · Tempo o intervallo Audio non validi')
 if(!fields(hits,['kick','snare'])||!Array.isArray(hits.kick)||!Array.isArray(hits.snare)||
    hits.kick.length+hits.snare.length>200000)throw Error('Monitor · Elenco degli attacchi non valido')
 for(const list of [hits.kick,hits.snare]){
  let last=-1
  for(const time of list){
   if(!Number.isFinite(time)||time<from||time>=to||time<=last)
    throw Error('Monitor · Attacchi fuori intervallo o non ordinati')
   last=time
  }
 }
 return {schema,project,version,title,bpm,from,to,hits:{kick:[...hits.kick],snare:[...hits.snare]}}
}

function absolute(link,t){
 if(!link||!Number.isFinite(t)||t<0)return null
 // Use the writer's precision so e.g. 0.1 + 0.7 triggers a hit at 0.8.
 const time=Math.round((link.from+t)*1e9)/1e9
 return time<link.to?time:null
}

// Find the last actual kick even after a seek. No synthetic beats in silence.
export function pulse(link,t){
 const time=absolute(link,t)
 if(time===null)return 0
 const hits=link.hits.kick
 let lo=0,hi=hits.length
 while(lo<hi){
  const mid=(lo+hi)>>1
  if(hits[mid]<=time)lo=mid+1
  else hi=mid
 }
 return lo?Math.exp(-(time-hits[lo-1])/.12):0
}

export function beatLabel(link,t){
 const time=absolute(link,t)
 if(time===null)return ''
 const beat=Math.floor(time*link.bpm/60+1e-8)
 return (Math.floor(beat/4)+1)+'.'+(beat%4+1)
}
