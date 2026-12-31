// A register of declared geometry, not an image similarity classifier.
export const formRegister = [
 ['13','corone di scacchi','anelli concentrici','replicazione per raddoppio'],
 ['14','ventiquattro rioni','sette guglie','polvere nodale'],
 ['15','onda a tre scale','superficie centrale','rotazione'],
 ['16','arborizzazione di seta','chioma e nervature','crescita dai nodi'],
 ['17','costruzione corazza','piastre a V','innesto per giunti'],
 ['18','campo del propulsore','scarica e faglie','frattura lungo la traiettoria']
].map(([film,family,silhouette,motion])=>({film,family,silhouette,motion}))
const key=x=>typeof x==='string'?x.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,''):''
export function inspectForms(plan,history=formRegister){
 const issues=[]
 const flag=(code,where,what,fix)=>issues.push({code,where,what,fix,level:'error'})
 const films=Array.isArray(plan)?plan:[plan],seen=[...history]
 for(const [i,p] of films.entries()){
  const id=String(p?.film??'').trim(),base='forms['+i+']'
  if(!id||!key(p?.family)||!Array.isArray(p?.scenes)||!p.scenes.length){
    flag('form-plan',base,'Missing film, family or scenes','Name the subject and list the geometry of each sequence.');continue
  }
  for(const [j,s] of p.scenes.entries()){
   const where=base+'.scenes['+j+']'
   if(!['silhouette','motion','origin','return','detail'].every(k=>key(s?.[k]).length>2)){
    flag('form-detail',where,'Incomplete form study','Specify silhouette, motion, origin, return and a visible detail.');continue
   }
   const family=key(p.family),outline=key(s.silhouette),motion=key(s.motion)
   const prev=seen.find(a=>String(a.film)!==id&&(key(a.family)===family||
    (key(a.silhouette)===outline&&key(a.motion)===motion)))
   if(prev)flag('form-reuse',where,'Already declared by '+prev.film,'Derive a different structure and motion from this subject.')
   if(/(toroide|torus|rosetta|onda|nastro|anello|fiore|rosone)/.test(outline)&&/(rotazion|giraincentro|rotante|spin|rotation)/.test(motion))
    flag('form-spin',where,'Generic rotating centrepiece','Use a material transformation anchored to the subject.')
   seen.push({film:id,family:p.family,...Object.fromEntries(['silhouette','motion'].map(k=>[k,s[k]]))})
  }
  if(p.mechanical&&(!Array.isArray(p.parts)||!p.parts.length||p.parts.some(c=>!['name','parent','pivot','motion','limit','material'].every(k=>c?.[k]!=null&&String(c[k]).trim()))))
   flag('part-study',base,'Missing construction map','Document each part, parent, pivot, travel, limit and material before animation.')
 }
 if(!films.length)flag('form-plan','forms','Empty study','Include the planned film.')
 return {status:issues.length?'fail':'pass',issues}
}
