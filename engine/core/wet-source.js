// Fixed circular source in the rest coordinates of the model, with Y up.
// Time in seconds from video zero. Keeps its phase across changes of camera.
import {phaseRainState} from './phase-change.js'
import {NR} from './gpu.js'

const fields=['center','radius','wind','speed','gravity','from','duration','soak','halfLife','shelter']
const fail=msg=>{throw Error('model: set.wetSource '+msg)}
function record(q,keys,label){
  if(!q||typeof q!=='object'||Array.isArray(q))fail(label+' must be an object')
  for(const name of Object.keys(q))if(!keys.includes(name))fail('unknown '+label+' property '+name)
}
function number(x,lo,hi,label){
  if(!Number.isFinite(x)||x<lo||x>hi)fail(label+' must be in '+lo+'..'+hi)
}
function vector(q,n,bound,label){
  if(!Array.isArray(q)||q.length!==n)fail(label+' needs '+n+' coordinates')
  for(let i=0;i<n;i++)number(q[i],-bound,bound,label+'['+i+']')
}
export function compileWetSource(spec){
  record(spec,fields,'source')
  const {center=[0,640,0],radius=340,wind=[0,0],speed=880,gravity=1540,from=0,duration=1,
    soak=.085,halfLife=1.75,shelter}=spec
  vector(center,3,6000,'center')
  number(radius,1,4000,'radius')
  vector(wind,2,2400,'wind')
  number(speed,40,4000,'speed')
  number(gravity,0,8000,'gravity')
  number(from,-3600,86400,'from')
  number(duration,.01,86400,'duration')
  number(soak,.01,600,'soak')
  number(halfLife,.01,3600,'halfLife')
  let roof=[0,0,0,0],depth=0
  if(shelter!==undefined){
    record(shelter,['center','radius','depth'],'shelter')
    vector(shelter.center,3,6000,'shelter.center')
    number(shelter.radius,1,4000,'shelter.radius')
    if(shelter.depth!==undefined){
      number(shelter.depth,0,4000,'shelter.depth')
      depth=shelter.depth
      if(depth>0&&depth<1)fail('shelter.depth must be 0 or at least one unit')
    }
    const [x,y,z]=shelter.center
    const fall=center[1]-y
    if(fall<0)fail('shelter cannot be above the source')
    // Project the roof back up to the emitter. Every ray has the same
    // horizontal velocity and reaches this height after the same time.
    const dt=2*fall/(speed+Math.sqrt(speed*speed+2*gravity*fall))
    roof=[x-wind[0]*dt,y,z-wind[1]*dt,depth>0?-shelter.radius:shelter.radius]
  }
  const rows=[[...center,radius],[...wind,speed,gravity],[from,duration,Math.LOG2E/soak,1/halfLife],roof]
  if(depth>0)rows.push([depth,0,0,0])
  return rows
}

export function wetProgram(phase=false){return `
// Rest-space footprint of one finite pulse. The moment of arrival,
// absorbing state and downhill drainage are independent of frame rate.
fn rv_wet_source(row:u32,rest:vec3f,normal:vec3f,sec:f32${phase?',transfer:vec2f':''})->f32{
  let origin=u.b[row];
  let wind=u.b[row+1u];
  let clock=u.b[row+2u];
  let roof=u.b[row+3u];
  let dropY=origin.y-rest.y;
  let nn=dot(normal,normal);
  if(dropY<0. || sec<=clock.x || nn<1e-10){return 0.;}
  let vy=sqrt(wind.z*wind.z+2.*wind.w*dropY);
  let dt=2.*dropY/(wind.z+vy);
  let age=sec-clock.x-dt;
  if(age<=0.){return 0.;}
  let launchXZ=rest.xz-dt*wind.xy;
  let dr=launchXZ-origin.xz;
  let r2=origin.w*origin.w;
  var exposed=1.-smoothstep(.64*r2,r2,dot(dr,dr));
  if(roof.w!=0. && rest.y<roof.y){
    let delta=launchXZ-roof.xz;
    if(roof.w<0.){
      // A negative radius selects rectangular half-width and half-depth.
      let extent=vec2f(-roof.w,u.b[row+4u].x);
      let d=abs(delta)/extent;
      exposed*=smoothstep(.9,1.,max(d.x,d.y));
    }else{
      let roof2=roof.w*roof.w;
      exposed*=smoothstep(.81*roof2,roof2,dot(delta,delta));
    }
  }
  if(exposed<=0.){return 0.;}
  let n=normal*inverseSqrt(nn);
  let incidence=clamp(dot(n,vec3f(-wind.x,vy,-wind.y))/vy,0.,2.);
  // Analytic solution for dw/dt = gain*(1-w) - loss*w with
  // gain switched off after duration. Rates are stored in base two.
  let absorption=exposed*incidence*clock.z;
  let drain=(2.5-1.5*clamp(n.y,0.,1.))*clock.w;
  let total=absorption+drain;
  let filled=absorption/total*(1.-exp2(-total*min(age,clock.y)));
${phase?phaseRainState:''}  return clamp(filled*exp2(-drain*max(0.,age-clock.y)),0.,1.);
}

`}
export const wetSourceWGSL=wetProgram()

// A rig, a texture deformation or a morph may have changed a.xyz and N.
// The original C rows retain the correct initial position and orientation.
export function wetState(phase=false,relief=false,contact=false){
  // The spare component of the per-side world IDs contains a negative
  // rain slot only on the side where this static model has a relief.
  const exposed=relief?`let rvRainSlot=u.b[select(31u,33u,P>=64u)].w;
 if(rvRainSlot<0. && rvWetAmount>0.){
   rvWetAmount*=rv_relief_coat(u32(-rvRainSlot),C[k].xyz);
 }
 `:''
  const staticFilm=phase?`else if(rvTransfer.y>0.){
     rvWetAmount=clamp(rvWetAmount,0.,1.)*(1.-rvTransfer.y);
   }`:''
  const source=`rvWetAmount=clamp(rvWetAmount,0.,1.)*rv_wet_source(wetRow,C[k].xyz,C[k+1u].xyz,tt${phase?',rvTransfer.yz':''});`
  const sample=contact?`if(u.b[wetRow].w<0.){
       rvWetAmount=clamp(rvWetAmount,0.,1.)*rv_contact_wet(wetRow,C[k].xyz,C[k+1u].xyz,C[k+2u].w);
     }else{
       ${source}
     }`:source
  return `var rvWetAmount=$wet;
 ${exposed}if(activePart>0. && rvWetAmount>0. && NR>${NR}){
   let wetRow=u32(u.b[${NR}u+(P-34u)/10u].w)&1023u;
   if(wetRow>0u){
     ${sample}
   }${staticFilm}
 }
 `}
export const wetSourceState=wetState()
