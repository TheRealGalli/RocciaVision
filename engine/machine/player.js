// Browser-safe, single-axis rotors. Use the same native pivots and IDs as
// poseDesign. Preparing groups only once keeps frame cost linear in point count.
export function compileRotors(cloud,rotors){
 if(!(cloud instanceof Float32Array)||!cloud.length||cloud.length%12||cloud.length>24e6||
    !cloud.every(Number.isFinite))throw Error('rotors: supply a finite RVP cloud')
 if(!Array.isArray(rotors)||rotors.length>32)throw Error('rotors: expected up to 32 bindings')
 const rest=cloud.slice(),groups=new Map()
 for(const {part,shaft,axis,pivot} of rotors){
  const k=['x','y','z'].indexOf(axis)
  if(k<0||!Number.isSafeInteger(part)||part<0||groups.has(part)||typeof shaft!=='string'||!shaft||
     !Array.isArray(pivot)||pivot.length!==3||!Array.from(pivot).every(Number.isFinite))
   throw Error('rotors: invalid binding or duplicate part')
  const a=(k+1)%3,b=(k+2)%3
  groups.set(part,{shaft,a,b,x:pivot[a],y:pivot[b],indices:[]})
 }
 for(let i=0;i<rest.length;i+=12)groups.get(rest[i+11])?.indices.push(i)
 for(const g of groups.values())if(!g.indices.length)throw Error('rotors: missing part in cloud')
 return (shafts,out=new Float32Array(rest.length))=>{
  if(!(out instanceof Float32Array)||out.length!==rest.length)throw Error('rotors: invalid output size')
  const positions=new Map()
  for(const s of shafts){
   if(!Number.isFinite(s.angle)||positions.has(s.id))throw Error('rotors: invalid angle or duplicate shaft')
   positions.set(s.id,s.angle)
  }
  out.set(rest)
  for(const {shaft,a,b,x,y,indices} of groups.values()){
   const angle=positions.get(shaft)
   if(angle===undefined)throw Error('rotors: unknown shaft '+shaft)
   if(angle===0)continue
   const c=Math.cos(angle),s=Math.sin(angle)
   for(let j=0;j<indices.length;j++){
    const i=indices[j],u=rest[i+a]-x,v=rest[i+b]-y
    out[i+a]=x+c*u-s*v
    out[i+b]=y+s*u+c*v
    out[i+4+a]=c*rest[i+4+a]-s*rest[i+4+b]
    out[i+4+b]=s*rest[i+4+a]+c*rest[i+4+b]
    if(!Number.isFinite(out[i+a])||!Number.isFinite(out[i+b]))throw Error('rotors: coordinate overflow')
    if(!Number.isFinite(out[i+4+a])||!Number.isFinite(out[i+4+b]))throw Error('rotors: normal overflow')
   }
  }
  return out
 }
}
