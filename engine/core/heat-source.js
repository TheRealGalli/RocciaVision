// A moving thermal front anchored to rest coordinates. Three immutable
// rows per active layer. All elapsed times use the video clock in seconds.
import {compileFlameHeat,flameHeatState} from './flame-heat.js'
import {staticReceiver} from './rain-relief.js'
const fields=['center','radius','speed','from','rise','hold','cooldown','attenuation','track','pulse','phaseChange','vapor']
const fail=msg=>{throw Error('model: set.heatSource '+msg)}
function number(x,lo,hi,label){
  if(!Number.isFinite(x)||x<lo||x>hi)fail(label+' must be in '+lo+'..'+hi)
}
export function compileHeatSource(spec,controls){
  if(spec?.flame===true)return compileFlameHeat(spec,controls)
  if(!spec||typeof spec!=='object'||Array.isArray(spec))fail('requires an object')
  for(const key of Object.keys(spec))if(!fields.includes(key))fail('unknown property '+key)
  const {phaseChange=false,vapor=0}=spec
  if(typeof phaseChange!=='boolean')fail('phaseChange must be a boolean')
  number(vapor,0,.25,'vapor')
  if(vapor>0&&!phaseChange)fail('vapor requires phaseChange:true')
  if(vapor>0&&controls?.wetSource!==undefined)fail('vapor requires initial wet, remove wetSource')
  // An instantaneous formula cannot recover a prior level after seeking.
  if(phaseChange&&controls)for(const key of ['heat','frost','wet']){
    if(controls[key]!==undefined)number(controls[key],0,1,'phaseChange requires a fixed set.'+key)
  }
  const {center=[0,0,0],radius=1120,speed=480,from=0,rise=.34,hold=.72,cooldown=1.35,
    attenuation=.14,track=0,pulse=0}=spec
  if(!Array.isArray(center)||center.length!==3)fail('center needs three coordinates')
  for(let i=0;i<3;i++)number(center[i],-6000,6000,'center['+i+']')
  number(radius,1,12000,'radius')
  number(speed,1,20000,'speed')
  number(from,-3600,86400,'from')
  number(rise,.04,86400,'rise')
  number(hold,0,86400,'hold')
  number(cooldown,.04,86400,'cooldown')
  number(attenuation,0,12,'attenuation')
  if(!Number.isInteger(track)||track<0||track>4)fail('track must be an integer in 0..4')
  number(pulse,0,.4,'pulse')
  // Track uses bits 0..2. Bit 3 enables local transfers. Only the
  // fractional part of tags 8..12 encodes a vapor share, at most .25.
  return [[...center,radius],[from,1/speed,rise,hold],[cooldown,attenuation,phaseChange?track+8+vapor:track,pulse]]
}

// Run once after layer defaults and relief links are known. With a fixed
// pose every projected sample has the same 3D home for its entire flight.
export function checkVapor(layer,where=''){
  const reject=message=>{throw Error(where+'model: set.heatSource.vapor '+message)}
  if(layer.wetSource||layer.given.wetSource!==undefined)reject('requires initial wet, remove wetSource')
  if(layer.rainMap?.coat)reject('requires initial wet, use rain relief with coat:false')
  if(!Number.isFinite(layer.set.firstPart)||!Number.isFinite(layer.set.lastPart))
    reject('requires fixed part bounds')
  staticReceiver(layer,reject)
}

export function heatProgram(phase=false){return `
// Quintic easing from the nearer endpoint. Both derivatives vanish on
// entry and exit. Mirroring avoids cancellation near the end of release.
fn rv_heat_ease(t:f32)->f32{
  let x=clamp(t,0.,1.);
  let v=min(x,1.-x);
  let y=v*v*v*(10.-v*(15.-6.*v));
  return select(y,1.-y,x>.5);
}
// Causal cubic B-spline at 60 Hz with a five-tap binomial prefilter.
// All eight weights are nonnegative and sum to one. The mean lag is
// four audio table intervals. A single-sample accent never blinks.
fn rv_heat_signal(t:f32,k:i32)->f32{
  if(t<=0.){return 0.;}
  let stamp=t*60.;
  let tau=floor(stamp);
  let f=fract(stamp);
  let g=1.-f;
  let c=vec4f(f*f*f,1.+f*(3.+f*(3.-3.*f)),
              4.+f*f*(3.*f-6.),g*g*g)/96.;
  let first=vec4f(musica(tau/60.,k),musica((tau-1.)/60.,k),
                  musica((tau-2.)/60.,k),musica((tau-3.)/60.,k));
  let last=vec4f(musica((tau-4.)/60.,k),musica((tau-5.)/60.,k),
                 musica((tau-6.)/60.,k),musica((tau-7.)/60.,k));
  let taps=first+4.*vec4f(first.yzw,last.x)+6.*vec4f(first.zw,last.xy)
           +4.*vec4f(first.w,last.xyz)+last;
  return clamp(dot(c,taps),0.,1.);
}
fn rv_heat_source(row:u32,rest:vec3f,sec:f32)->f32{
  let origin=u.b[row];
  let clock=u.b[row+1u];
  let curve=u.b[row+2u];
  let d=distance(origin.xyz,rest);
  let age=sec-clock.x-d*clock.y;
  let stop=clock.z+clock.w;
  if(age<=0. || d>=origin.w || age>=stop+curve.x){return 0.;}
  let zone=d/origin.w;
  let edge=rv_heat_ease((1.-zone)/.12);
  let rise=rv_heat_ease(age/clock.z);
  let fade=rv_heat_ease((stop+curve.x-age)/curve.x);
  var drive=1.;
  if(curve.w>0.){
    // Ease the source clock to rest over its last 120 ms. Its speed
    // stays in [0,1]. Later hits cannot reignite cooling material.
    let span=min(stop,.12);
    let x=clamp(1.+(age-stop)/span,0.,1.);
    let delayed=min(age,stop)-span*x*x*x*x*(2.5+x*(x-3.));
    let sig=rv_heat_signal(clock.x+delayed,${phase?'(i32(curve.z)&7)':'i32(curve.z)'});
    drive=1.-curve.w*(1.-sig);
  }
  return clamp(edge*exp2(-curve.y*zone)*rise*fade*drive,0.,1.);
}

`}
export const heatSourceWGSL=heatProgram()

// baseRows is the fixed header count imported by model.js. NR in WGSL
// includes both joint transforms and the optional material tails.
// Bit 20 marks heat in header.w. Its rows are last within this layer.
export function heatSourceState(baseRows,phase=false,flame=false,vapor=false){
  if(!Number.isInteger(baseRows)||baseRows<1||baseRows>1024)fail('invalid base row count')
  const release=vapor?`
       if(rvTransfer.y>0. && $wet>0. && fract(u.b[heatRow+2u].z)>0.){rvVapor=heatRow;}`:''
  const transfer=phase?`if(u.b[heatRow+2u].z>=8.){
       rvTransfer=rv_phase_change(heatRow,C[k].xyz,tt,$heat);${release}
     }
     `:''
  return `${vapor?'var rvVapor=0u;\n ':''}${phase?'var rvTransfer=vec4f(0.);\n ':''}var rvHeatAmount=$heat;
 var rvHeatLocal=false;
 if(activePart>0. && rvHeatAmount>0. && NR>${baseRows}){
   let heatLayer=(P-34u)/10u;
   let heatMask=u32(u.b[${baseRows}u+heatLayer].w);
   if((heatMask&1048576u)!=0u){
     let heatSpan=u32(max(0,NR-${baseRows+6})/6);
     let heatRow=${baseRows+3}u+(heatLayer+1u)*heatSpan;
     ${flame?flameHeatState(phase)+'{':''}${transfer}rvHeatLocal=true;
     rvHeatAmount=clamp(rvHeatAmount,0.,1.)*rv_heat_source(heatRow,C[k].xyz,tt);${flame?'}':''}
   }
 }
 `
}
