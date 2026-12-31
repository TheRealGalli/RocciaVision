// R3D v1. Generalised, sectioned surfaces and per-part local texture coordinates.
// Coordinates follow the artist's front study: right, down, towards camera.
export function section(rows,y){
 let j=0
 while(j<rows.length-2&&rows[j+1][0]<y)j++
 const a=rows[j],b=rows[j+1],u=Math.max(0,Math.min(1,(y-a[0])/(b[0]-a[0])))
 const lo=rows[Math.max(0,j-1)],hi=rows[Math.min(j+2,rows.length-1)]
 return a.map((v,k)=>{
  const t=(b[0]-a[0])*(1-u)*u
  return v+(b[k]-v)*u*u*(3-2*u)+t*((1-u)*(b[k]-lo[k])/(b[0]-lo[0])-u*(hi[k]-v)/(hi[0]-a[0]))
 })
}
export function pointOn(part,u,v){
 const rows=part.sections,a=(u-.5)*Math.PI*2,c=Math.cos(a),s=Math.sin(a)
 let y=rows[0][0]+v*(rows.at(-1)[0]-rows[0][0])
 let [,cx,z0,rx,rz]=section(rows,y)
 let x=cx+s*rx,z=z0+c*rz
 const sq=q=>q*q,gauss=q=>Math.exp(-sq(q))
 if(part.kind===1){
  const k=Math.abs(x-540)
  if(c>0){
   z+=c*(79*gauss(k/39)*gauss((y-587)/87)+34*gauss(k/48)*gauss((y-609)/30)+22*gauss((k-134)/71)*gauss((y-599)/78)-19*gauss((k-111)/67)*gauss((y-492)/47)+16*gauss(k/102)*gauss((y-723)/49))
   if(y>425&&y<575&&k<227)z+=(292-.00082*k*k-z)*gauss((y-498)/71)*gauss((k-125)/108)
  }
  x+=s*30*gauss((y-566)/83)*gauss(c/.18)
  const locks=5*Math.sin(29*a+4*v)+3*Math.sin(59*a+20*v)
  z+=c*locks*gauss((y-255)/120);x+=s*locks*gauss((y-255)/120)
 }
 if(part.kind===3)y+=Math.max(c,0)*90*Math.exp(-sq((y-890)/105))
 if(part.kind===4&&c>0){
  const ridge=(d,w)=>gauss(d/w)
  z+=c*(10*ridge(x-395-.22*(y-426)-21*Math.sin(y*.025),14)+8*ridge(x-541-.25*(y-487),16)+6*ridge(x-602+.45*(y-510),15))*ridge(y-500,179)
 }
 if(part.kind===10)y-=(x-410)*.113
 return [x,y,z]
}
export function assembleVolume({name,parts,motion=[],fps=30}){
 if(!Array.isArray(parts)||!parts.length||parts.length>64)throw Error('R3D parts')
 for(const part of parts){
  if(part.kind===12){if(!Array.isArray(part.size)||part.size.length!==2||!part.size.every(k=>Number.isSafeInteger(k)&&k>0&&k<=4096)||!Number.isFinite(part.aspect)||part.aspect<=0||part.aspect>100||typeof part.points!=="string"||part.points.length>10e6)throw Error("R3D invalid relief");continue}
  if(!Array.isArray(part.sections)||part.sections.length<2||part.sections.some((r,i)=>r.length!==5||!r.every(Number.isFinite)||r[3]<=0||r[4]<=0||i>0&&r[0]<=part.sections[i-1][0]))throw Error('R3D invalid sections')
  if(part.grid.length!==2||!part.grid.every(v=>Number.isSafeInteger(v)&&v>1&&v<=512))throw Error('R3D grid')
 }
 return {format:parts.every(p=>p.points||p.kind===11)?'roccia-points-2':'roccia-volume-1',name,parts,fps,channels:['jaw','left','right','blink','brow','width'],motion}
}
