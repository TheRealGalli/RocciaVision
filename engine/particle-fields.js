// Continuous controls for 30 Hz local Metal simulation and compatible Strata shots.
export const units=['spring','drag','coupling','pressure','swirl','release','sweep','propagation','filaments','trails','radius','strength','kick','bass','high','harmony','air','echo','snare','resonance']
export const presets={
 satin:[.145,.30,.15,26,17,31,34,18,.55,.44,92,1,1,.82,.62,.9,1,1,.84,1],
 plume:[.105,.26,.115,16,24,49,40,25,.66,.72,76,.8,.82,.7,1,1,1,.85,1.1,1],
 glass:[.23,.37,.09,19,10,36,23,11,.83,.3,63,.95,1,.53,1.24,.72,.83,1,.96,.8],
 membrane:[.2,.31,.16,39,23,57,51,14,.77,.57,95,1,1.18,1,.83,.66,.7,1,1.12,1],
 tide:[.095,.27,.15,22,32,49,54,24,.93,.96,100,1,.73,.68,1,1.1,1,1.2,.83,1]
}
const bounds=[[.04,.38],[.16,.65],[0,.32],[0,105],[0,110],[0,155],[0,120],[1,60],[0,2],[0,2],[24,250],[0,2],...Array(8).fill([0,2])]
export function compileFields(keys){
 if(!Array.isArray(keys)||!keys.length||keys.length>512)throw Error('Provide 1 to 512 ordered keys starting at t=0')
 return keys.map(({t,preset,set={}},i)=>{
  if(!Number.isFinite(t)||t<0||t>36000||(i?t<=keys[i-1].t:t!==0))throw Error('Invalid time at key '+i)
  if(!Object.hasOwn(presets,preset)||!set||typeof set!=='object'||Array.isArray(set))throw Error('Invalid preset or controls')
  const controls=presets[preset].slice()
  for(let [k,x] of Object.entries(set)){
    let j=units.indexOf(k)
    if(j<0||!Number.isFinite(x)||x<bounds[j][0]||x>bounds[j][1])throw Error('Invalid '+k+' at key '+i)
    controls[j]=x
  }
  return {t,controls}
 })
}
export function sampleFields(keys,frames){
 const a=compileFields(keys),out=new Float32Array(frames*units.length)
 let j=0
 for(let f=0;f<frames;f++){
   const t=f/30
   while(j+1<a.length && t>=a[j+1].t)j++
   let b=a[j],c=a[j+1]||b,u=c===b?0:(t-b.t)/(c.t-b.t)
   u=u*u*(3-2*u)
   for(let i=0;i<units.length;i++)out[f*units.length+i]=b.controls[i]*(1-u)+c.controls[i]*u
 }
 return out
}
export function planFields(keys){
 const timeline=compileFields(keys)
 const points=timeline.length===1?[timeline[0],{...timeline[0],t:1}]:timeline
 const curves=Object.entries({'set.wave':3,'set.curl':4,'set.release':5,'set.trail':9}).map(([target,d],i)=>({target,time:'t',keys:points.map(({t,controls:c})=>[t,Math.min(1,c[d]*c[11]/[50,55,120,1.5][i])])}))
 return {version:1,units,keys,timeline,shot:{effect:'strata',set:{waveTrack:0,innerTrack:1,trailTrack:3},curves},next:'Use shot with a model in particle_video. For persistent neighbor coupling use sampleFields and engine/particle-fields.metal at 30 fps. See guides/particle-fields.md.'}
}
