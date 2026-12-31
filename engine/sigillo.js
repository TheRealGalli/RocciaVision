// Optional authoring profile. Mesh sampling is done before the GPU pass.
// An RVP count is distinct from the fixed drawing budget used by the stage.
export function sigilloShots(input,video) {
 const shots=structuredClone(input)
 const count=shots.find(s=>s.source&&s.count!=null)?.count??262144
 for (const [i,s] of shots.entries()) {
  if(!s||typeof s!=='object')throw Error('sigillo: expected a particle shot')
  if([s.mark,s.marks?.shape,video.marks?.shape].some(x=>x!=null&&x!=='letters'))
    throw Error('sigillo: use letters for models and environments')
  s.mark='letters'
  if(i&&(s.travel?.cut||s.travel?.seconds===0))
    throw Error('sigillo: travel between forms must be continuous')
  if(s.source){
   s.count??=count
   if(s.count!==count)throw Error('sigillo: keep the same sample count across models')
   s.material??='original'
   if(!s.environment&&!s.layers?.length&&s.share===undefined&&!s.ambient){
     s.environment='veil';s.share=.105
     s.ambient={filaments:1.04,density:1.22,clearing:244}
   }
  }
  s.colors??=video.colors??{main:'#efece6',second:'#a09796',ink:'#f3ede9'}
 }
 return shots
}
export function sigilloReport(stage,shots,warnings){
 let geometry=0,modeled=0
 const transitions=[]
 for(const shot of stage.acts){
   const {i,from,to,tr}=shot
   if(i){
     if(tr.cut||!(tr.seconds>0))throw Error('sigillo: missing particle travel at '+from)
     transitions.push({at:from,seconds:tr.seconds})
   }
   if(shot.layers.some(l=>l.B.name==='model'))modeled+=to-from
   else geometry+=to-from
 }
 const error=Math.abs(geometry-stage.end*.5)
 if(error>1/stage.fps)warnings.push('Sigillo: target half the duration for geometry. Current non-model time '+geometry.toFixed(3)+' s. Check fractal content visually.')
 if(!shots[0].source||!shots.at(-1).source)warnings.push('Sigillo: verify that the first and last poses match the cover.')
 return {mark:'letters',modelSamples:shots.find(s=>s.source)?.count??0,geometrySeconds:geometry,modelSeconds:modeled,transitions}
}
