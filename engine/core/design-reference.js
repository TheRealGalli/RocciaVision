// The same rest dimensions must generate the same chart areas and frame.
// Keep the check usable by the model validator without importing the solver.
export function restDesign(design){
 const {referenceParams,params,...recipe}=design
 if(!referenceParams||typeof referenceParams!=='object'||Array.isArray(referenceParams))
  throw Error('design_3d: referenceParams must be an object')
 for(const key of Object.keys(referenceParams))if(!params||!Object.hasOwn(params,key))
  throw Error('design_3d: unknown reference parameter '+key)
 return {...recipe,params:{...params,...referenceParams}}
}

function same(a,b){
 if(a===b)return true
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false
 const keys=Object.keys(a)
 return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]))
}

export function pairedDesign(a,b){
 if(!a?.design||!b?.design)return false
 if(!same(restDesign(a.design),restDesign(b.design)))
  throw Error('design_3d: paired poses need identical rest recipes, set common referenceParams')
 return true
}
