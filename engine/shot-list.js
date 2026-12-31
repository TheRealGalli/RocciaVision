// Shot duration in integer frames. Keep the original performance clock across edits.
// A library entry can be placed more than once, with a different duration each time.
export function assembleDrawings(library,sequence,fps){
 if(!Number.isFinite(fps)||fps<=0||!Array.isArray(sequence)||!sequence.length)throw Error('drawing: invalid timeline')
 let start=0
 const acts=sequence.map(({shot,frames,label,settings={}})=>{
  if(!Object.hasOwn(library,shot)||!Number.isSafeInteger(frames)||frames<=0)throw Error('drawing: invalid shot '+shot)
  const src=structuredClone(library[shot])
  const act={...src,from:start/fps,name:label||shot,set:{...src.set,...settings}}
  if(start)act.travel={cut:true}
  start+=frames
  return act
 })
 return {acts,duration:start/fps}
}
