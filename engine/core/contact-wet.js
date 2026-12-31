// One finite contact deposit on the rest surface. The original XYZ, normal
// and part ID survive deformation, changes of camera and random seeks.
const keys=['center','normal','part','radius','depth','from','attack','halfLife','strength']
const fail=message=>{throw Error('model: set.contactWet '+message)}
function number(x,lo,hi,label){
  if(!Number.isFinite(x)||x<lo||x>hi)fail(label+' must be in '+lo+'..'+hi)
}
function vector(v,key){
  if(!Array.isArray(v)||v.length!==3)fail(key+' needs three coordinates')
  for(let i=0;i<3;i++)number(v[i],-6000,6000,key+'['+i+']')
}
export function compileContactWet(spec){
  if(!spec||typeof spec!=='object'||Array.isArray(spec))fail('requires an object')
  for(const key of Object.keys(spec))if(!keys.includes(key))fail('unknown property '+key)
  const {center,normal,part,radius,depth,from,attack=.04,halfLife=1.5,strength=1}=spec
  vector(center,'center')
  vector(normal,'normal')
  const length=Math.hypot(...normal)
  if(length<1e-8)fail('normal must point out of the surface')
  if(!Number.isInteger(part)||part<0||part>0xffffff)fail('part must be an integer in 0..16777215')
  number(radius,1e-6,12000,'radius')
  number(depth,1e-6,12000,'depth')
  number(from,-3600,86400,'from')
  number(attack,.001,3600,'attack')
  number(halfLife,.001,86400,'halfLife')
  number(strength,0,1,'strength')
  return {center:center.slice(),normal:normal.map(v=>v/length),part,radius,depth,from,attack,halfLife,strength}
}

// The wet-source slot has positive radius for falling rain. The sign here
// selects a contact, allowing both types in one shader and no extra buffer.
// Compute elapsed time in double precision before packing either exposure.
export function contactWetRows(c,seconds){
  return [[...c.center,-c.radius],[...c.normal,c.depth],
    [(seconds-c.from)/c.attack,c.part,c.strength,c.attack/c.halfLife]]
}

const clamp=x=>Math.max(0,Math.min(1,x))
function smooth(a,b,x){
  const u=clamp((x-a)/(b-a))
  return u*u*(3-2*u)
}

// Diagnostic for one rest sample. Shader and CPU use the same compact
// support and the same C1 rise and release. Drying reaches exactly half
// strength one half-life after the peak and stays exponential thereafter.
export function contactWetAmount(c,position,normal,part,seconds,wet=1){
  if(part!==c.part||seconds<=c.from||wet<=0||c.strength<=0)return 0
  let z=0,dot=0,nn=0
  for(let k=0;k<3;k++){
    z+=(position[k]-c.center[k])*c.normal[k]
    dot+=normal[k]*c.normal[k]
    nn+=normal[k]*normal[k]
  }
  if(Math.abs(z)>=c.depth||dot<=0||nn<1e-10)return 0
  let d2=0
  for(let k=0;k<3;k++)d2+=((position[k]-c.center[k]-z*c.normal[k])/c.radius)**2
  if(d2>=1)return 0
  const area=(1-smooth(.36,1,d2))*(1-smooth(.35,1,Math.abs(z)/c.depth))
  const age=(seconds-c.from)/c.attack
  const dry=Math.max(0,age-1)*c.attack/c.halfLife
  const u=Math.min(1,dry)
  return clamp(wet)*c.strength*area*smooth(.05,.4,dot/Math.sqrt(nn))*
    smooth(.5*d2,1,age)*2**(-dry*u*(2-u))
}

export const contactWetWGSL=`
fn rv_contact_wet(row:u32,rest:vec3f,normal:vec3f,part:f32)->f32{
  let config=u.b[row+2u];
  // Interpolate only the elapsed time. The part is an exact 24-bit ID.
  let age=p(row+2u).x;
  if(age<=0. || part!=config.y || config.z<=0.){return 0.;}
  let source=u.b[row];
  let plane=u.b[row+1u];
  let offset=rest-source.xyz;
  let height=dot(offset,plane.xyz);
  let facing=dot(normal,plane.xyz);
  let nn=dot(normal,normal);
  if(abs(height)>=plane.w || facing<=0. || nn<1e-10){return 0.;}
  let tangent=(offset-height*plane.xyz)/(-source.w);
  let d2=dot(tangent,tangent);
  if(d2>=1.){return 0.;}
  let footprint=(1.-smoothstep(.36,1.,d2))*(1.-smoothstep(.35,1.,abs(height)/plane.w));
  let exposed=smoothstep(.05,.4,facing*inverseSqrt(nn));
  let rise=smoothstep(.5*d2,1.,age);
  let dry=max(0.,age-1.)*config.w;
  let v=min(1.,dry);
  return config.z*footprint*exposed*rise*exp2(-dry*v*(2.-v));
}
`
