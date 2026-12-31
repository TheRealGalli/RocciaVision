// Several recipes share the electrical world. Thaw has two separable
// layers, either of which can carry the shot alone.
export function excludePhysical(rules,excluded,requested,ideas=[]){
 if(rules.noPrecipitation){
   for(const {id,families} of ideas)if(families.includes('rain')||id==='blizzard')excluded.add(id)
 }
 if(rules.noElectricity)
   for(const id of ['discharge','aurora','ignition','thunderstorm'])excluded.add(id)
 if(rules.verticalRain)excluded.add('squall')
 // Local ice was consumed as a surface instruction, so it may not have
 // produced an atmospheric request. Prefer a thaw to unrelated weather.
 if(requested?.size===0&&rules.states?.frost==='fall'&&!rules.noThaw)requested.set('thaw',5)
 if(rules.noSteam){
   excluded.add('steam')
   excluded.add('boil')
 }
 // A global snow ban also removed the entire ice family. Restore only
 // an explicitly requested thaw. With neither layer, a thaw requires a
 // model whose frost can recede. Avoid substituting unrelated weather.
 if(rules.noThaw||rules.noFallingSnow&&!requested?.has('thaw')){
   excluded.add('thaw')
   return
 }
 if(!rules.noFallingSnow)return
 const frost=rules.explicit?.frost??(rules.frost?'off':rules.states?.frost??'fall')
 if(rules.bareThaw&&(!rules.forModel||rules.policy==='preserve'||frost!=='fall')){
   for(const {id} of ideas)excluded.add(id)
 }else excluded.delete('thaw')
}

// Keep the remaining layer's seed and intensity curve intact. Perform
// this before signal routing so removed layers never consume a track.
export function trimThaw(shot,rules){
 if(shot.environment!=='steam'||shot.layers?.length!==1)return
 const snow=shot.layers[0]
 if(snow.environment!=='lightSnow')return
 if(rules.bareThaw){
   delete shot.environment
   delete shot.ambient
   delete shot.share
 }else if(rules.noSteam){
   shot.environment=snow.environment
   shot.ambient=snow.set
   if(shot.set)shot.share=snow.share
 }else if(!rules.noFallingSnow)return
 delete shot.layers
}
