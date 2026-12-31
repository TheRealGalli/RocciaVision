// A screen-space pass after the light calculation and before foreground ink.
// Tracks interpolate with limited slopes, so a moving camera never overshoots a key.
export function finishPass(spec,pictures,light){
 if(!spec)return null
 const {wgsl,tracks=[],picture,inputs=[]}=spec
 if(!Array.isArray(inputs)||inputs.length>12)throw Error('finish.inputs expects picture windows')
 const windows=inputs.map(({name,from=0,to=Infinity})=>{
  const id=pictures.indexOf(name)+1
  if(!id||!Number.isFinite(from)||!(to>from))throw Error('invalid finish input')
  return {id,from,to}
 })
 const layer=picture===undefined?0:pictures.indexOf(picture)+1
 if(picture!==undefined&&!layer)throw Error('finish.picture not found')
 if(typeof wgsl!=='string'||!wgsl.includes('fn finishPixel(')||!Array.isArray(tracks)||tracks.length>7)throw Error('finish requires finishPixel and at most seven tracks')
 const curves=tracks.map(keys=>{
  if(!Array.isArray(keys)||!keys.length||keys.some((q,i)=>!Array.isArray(q)||q.length!==5||!q.every(Number.isFinite)||(i&&q[0]<=keys[i-1][0])))throw Error('finish track must contain ascending [time,x,y,z,w] keys')
  const slopes=keys.map((p,i)=>p.slice(1).map((_,k)=>{
   if(!i||i===keys.length-1)return 0
   const a=keys[i-1],b=keys[i+1],l=(p[k+1]-a[k+1])/(p[0]-a[0]),r=(b[k+1]-p[k+1])/(b[0]-p[0])
   return l*r>0?2*l*r/(l+r):0
  }))
  return t=>{
   if(t<=keys[0][0])return keys[0].slice(1)
   const j=keys.findIndex(q=>q[0]>t)
   if(j<0)return keys[keys.length-1].slice(1)
   const a=keys[j-1],b=keys[j],dt=b[0]-a[0],x=(t-a[0])/dt,u=x*x*(3-2*x)
   return slopes[j].map((s,k)=>a[k+1]*(1-u)+b[k+1]*u+dt*x*(1-x)*((1-x)*slopes[j-1][k]-x*s))
  }
 })
 const mark=' // @finish-pass'
 if(!light?.includes(mark))throw Error('Missing layer boundary')
 return {layer,need(l,t){if(layer)l.add(layer);for(const q of windows)if(t>=q.from&&t<q.to)l.add(q.id)},light:light.replace(mark,' o=finishPixel(xy,o,p(0u).x);')+'\nconst finishLayer:i32='+Math.max(0,layer-1)+';\n'+wgsl+'\n',
 rows(p,t,sig){p[176]=['kick','energy','voice','spazio'].map(k=>sig(k,t));curves.forEach((f,i)=>{p[177+i]=f(t)})}}
}
