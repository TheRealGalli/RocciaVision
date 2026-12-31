// Analytic rest surfaces. Parts have already been solved and validated.
// A chart maps a uniform square to a patch of constant area density. It
// writes the local point and outward normal to the same six scratch slots.
const tau=2*Math.PI

function charts({size,radius:r,height:h,innerRadius:ri=0},add){
 if(size){
  for(let k=0;k<3;k++){
   const a=(k+1)%3,b=(k+2)%3
   for(const sign of [-1,1])add(size[a]*size[b],(p,u,v)=>{
    p[k]=sign*size[k]/2
    p[a]=(u-.5)*size[a]
    p[b]=(v-.5)*size[b]
    p[3+k]=sign
    p[3+a]=p[3+b]=0
   })
  }
 }else if(h!==undefined){
  const wall=(radius,sign)=>add(tau*radius*h,(p,u,v)=>{
   const x=Math.cos(tau*u),z=Math.sin(tau*u)
   p[0]=radius*x;p[1]=(v-.5)*h;p[2]=radius*z
   p[3]=sign*x;p[4]=0;p[5]=sign*z
  })
  wall(r,1)
  if(ri>0)wall(ri,-1)
  const span=(r-ri)*(r+ri)
  for(const sign of [-1,1])add(Math.PI*span,(p,u,v)=>{
   // Squared radius is uniform on the annulus, including solid end caps.
   const radius=Math.sqrt(ri*ri+span*v)
   p[0]=radius*Math.cos(tau*u);p[1]=sign*h/2;p[2]=radius*Math.sin(tau*u)
   p[3]=0;p[4]=sign;p[5]=0
  })
 }else{
  add(4*Math.PI*r*r,(p,u,v)=>{
   const y=2*v-1,radial=Math.sqrt(1-y*y)
   p[3]=radial*Math.cos(tau*u);p[4]=y;p[5]=radial*Math.sin(tau*u)
   p[0]=r*p[3];p[1]=r*y;p[2]=r*p[5]
  })
 }
}

// In the caller's squared units. Includes mating faces of separate solids.
export function designArea(part){
 let area=0
 charts(part,a=>{area+=a})
 return area
}

function select(list,lo,hi,t){
 while(lo<hi){
  const mid=(lo+hi)>>1
  if(list[mid].end<=t)lo=mid+1
  else hi=mid
 }
 return list[lo]
}

// Fixed phase per part and chart, so repeated panels do not mirror the
// very same sample pattern. The output count never enters the sequence.
function phase(i){
 i=Math.imul(i^(i>>>16),0x7feb352d)
 i=Math.imul(i^(i>>>15),0x846ca68b)
 return (((i^(i>>>16))>>>0)+.5)/4294967296
}

function kind(p){
 if(p.size)return 'box'
 if(p.height===undefined)return 'sphere'
 return p.innerRadius>0?'hollow cylinder':'cylinder'
}

export function checkDesignReference(parts,referenceParts){
 if(!Array.isArray(referenceParts)||referenceParts.length!==parts.length)
  throw Error('design_3d: reference must have the same number of parts')
 for(const [i,p] of parts.entries()){
  const ref=referenceParts[i]
  if(!ref||ref.name!==p.name||ref.part!==p.part||kind(ref)!==kind(p))
   throw Error('design_3d: reference mismatch at parts['+i+'], expected '+p.name+' with ID '+p.part+' and shape '+kind(p))
 }
}

export function sampleDesign(parts,n,referenceParts,transform){
 if(!Array.isArray(parts)||!parts.length||parts.length>256)throw Error('design_3d: expected 1..256 parts')
 if(!Number.isInteger(n)||n<100||n>2000000||n<parts.length)
  throw Error('design_3d: expected 100..2000000 particles and at least one per part')
 if(referenceParts!==undefined)checkDesignReference(parts,referenceParts)
 const list=[],first=[]
 let total=0
 for(const [i,solid] of parts.entries()){
  const {part,color,center,axes,metal}=solid
  const rgb=color.slice(1).match(/../g).map(s=>parseInt(s,16)/255)
  const index=list.length,start=total
  // For paired poses lock the selection of parts and individual faces to
  // one rest assembly. Geometry, normals and material use the current pose.
  const weights=[]
  if(referenceParts)charts(referenceParts[i],area=>weights.push(area))
  charts(solid,(area,write)=>{
   const face=list.length-index,seed=part*256+face*2
   total+=weights[face]??area
   list.push({end:total,write,part,center,axes,rgb,metal,used:0,u:phase(seed+1),v:phase(seed+2)})
  })
  first.push(select(list,index,list.length-1,start+(total-start)*phase(part*256+255)))
 }
 if(!(total>0&&Number.isFinite(total)))throw Error('design_3d: invalid surface area')
 const out=new Float32Array(12*n),p=new Float64Array(6)
 for(let i=0,j=0;i<n;i++,j+=12){
  // Reserve the first rows for part coverage, then use an area-weighted
  // golden-ratio sequence. Each selected chart advances its own R2 pair.
  const c=i<first.length?first[i]:select(list,0,list.length-1,((i*.618033988749895)%1)*total)
  const k=++c.used
  c.write(p,(c.u+k*.7548776662466927)%1,(c.v+k*.5698402909980532)%1)
  if(transform&&c.part===transform.part)transform.apply(p)
  const X=c.axes[0],Y=c.axes[1],Z=c.axes[2]
  for(let a=0;a<3;a++){
   out[j+a]=c.center[a]+p[0]*X[a]+p[1]*Y[a]+p[2]*Z[a]
   out[j+4+a]=p[3]*X[a]+p[4]*Y[a]+p[5]*Z[a]
  }
  out[j+3]=1;out[j+7]=c.metal
  out[j+8]=c.rgb[0];out[j+9]=c.rgb[1];out[j+10]=c.rgb[2];out[j+11]=c.part
 }
 return out
}
