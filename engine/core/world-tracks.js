// The GPU samples these five tracks at earlier instants along real paths.
// Explicit routing affects this history only. Events, camera cues and
// expressions keep the signal names and timing supplied by the musician.
export const worldTrackNames=Object.freeze(['kick','bass','harmony','effects','snare'])
export function worldRoutes(input,tables,peaks){
 if(input===undefined)return null
 if(!input||typeof input!=='object'||Array.isArray(input))
   throw Error('music.worldTracks expects a map from world tracks to signal names')
 const out=Array(worldTrackNames.length).fill(null)
 for(const [key,name] of Object.entries(input)){
   const index=worldTrackNames.indexOf(key)
   if(index<0)throw Error('music.worldTracks: unknown track '+key)
   if(typeof name!=='string'||!Object.hasOwn(tables,name))
     throw Error('music.worldTracks.'+key+': choose an existing timing signal')
   if(peaks.has(name)||name==='attackFlux')
     throw Error('music.worldTracks.'+key+': choose a continuous control, use framePeaks for attacks')
   const data=tables[name]
   if(!Number.isFinite(data?.fps)||data.fps<=0||!Array.isArray(data.values)||!data.values.length||
      data.values.some(v=>!Number.isFinite(v)||v<0||v>1))
     throw Error('music.worldTracks.'+key+': use continuous samples in 0..1')
   out[index]=name
 }
 return out.some(Boolean)?out:null
}
