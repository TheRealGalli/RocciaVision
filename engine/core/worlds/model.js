import {pairTarget,targetBuffer} from '../spatial-pair.js'
import {pairedDesign} from '../design-reference.js'
import {buildSnowSettle,snowSettleWGSL} from '../snow-settle.js'
import {buildRelief} from '../rain-relief.js'
import {phaseChangeWGSL,phaseIceState,vaporWGSL} from '../phase-change.js'
import {flameHeatWGSL} from '../flame-heat.js'
import {heatProgram,heatSourceState} from '../heat-source.js'
import {coalesceWGSL} from '../coalesce.js'
import {capillaryLight,capillaryWGSL} from '../capillary.js'
import {assemblyWGSL,shardWGSL} from '../assembly.js'
import {NR} from '../gpu.js'
import {wetProgram,wetState} from '../wet-source.js'
import {contactWetWGSL} from '../contact-wet.js'
import {wetSurfaceProgram} from '../wet-surface.js'
import {frostSurfaceWGSL} from '../frost-surface.js'
import {waveSegments,writeArcLengths,posePath} from '../wave-path.js'
import {fractureControls,fractureWGSL,checkFracture} from '../fracture.js'
import {elasticWGSL} from '../elastic.js'
// A model is sampled once. Each particle has one home and an optional destination.
import {strataControls,strataProgram,waveFunctions} from '../strata.js'
import {particleMotionWGSL,WET_FLOW_BIT} from '../particle-motion.js'
import {portrait,portraitRig} from '../portrait.js'
import {metamorphShader} from '../metamorph.js'
import {compileFace,sampleFace} from '../face.js'
import {packRig,faceRows,faceShader} from '../face-rig.js'

const tracks=new WeakMap()
function prepare(face){
  if(!face || typeof face!=='object' || Array.isArray(face))throw new Error('model: set.face must be an object')
  if(!tracks.has(face))tracks.set(face,{rig:packRig(face.rig),track:compileFace(face)})
  return tracks.get(face)
}
function check(set,values){
  checkFracture(values)
  if(set.softbox!==undefined){
    const rig=set.softbox
    if(!rig||typeof rig!=='object'||Array.isArray(rig)||
       Object.keys(rig).some(k=>!['strength','roughness','anisotropy','grain'].includes(k))||
       (rig.grain!==undefined&&!['parallel','circular'].includes(rig.grain))||
       ![rig.strength,rig.roughness,rig.anisotropy].every(v=>v===undefined||Number.isFinite(v)&&v>=0&&v<=1))
      throw Error('model: softbox expects strength, roughness and anisotropy in 0..1, grain parallel or circular')
    if(set.face!==undefined||set.pen!==undefined||set.scene?.portrait===true)
      throw Error('model: softbox requires a model without pen or face controls')
  }
  if(set.pen!==undefined){
    const q=set.pen
    if(!q||typeof q!=='object'||Array.isArray(q)||Object.keys(q).some(k=>!['left','span','center','from','duration'].includes(k))
      ||(q.center===undefined?
         !Number.isFinite(q.left)||Math.abs(q.left)>900||!(Number.isFinite(q.span)&&q.span>0&&q.span<=1800):
         !Array.isArray(q.center)||q.center.length!==2||!q.center.every(v=>Number.isFinite(v)&&Math.abs(v)<=900)||q.left!==undefined||q.span!==undefined)
      ||((q.duration!==undefined||q.from!==undefined)&&!(Number.isFinite(q.from)&&q.from>=0&&Number.isFinite(q.duration)&&q.duration>0))
      ||set.face!==undefined||set.wavePath!==undefined||set.target!==undefined||set.scene?.portrait)
      throw Error('model: invalid pen, use the unpaired trace shot')
  }
  let path
  if(set.wavePath!==undefined){
    if(set.face!==undefined||set.scene?.portrait===true)throw Error('model: wavePath requires a regular model without face')
    path=waveSegments(set.wavePath)
  }
  if(set.posePath!==undefined){
    if(!set.paired||set.wavePath!==undefined||set.face!==undefined||set.pen!==undefined||set.target===undefined)
      throw Error('model: posePath requires paired:true and target, without wavePath, face or pen')
    path=posePath(set.posePath)
  }
  if(set.motion?.kind==='walk'&&(set.face||set.target||(!set.scene?.strokes&&!(typeof set.scene==='string'&&/[.]rvp$/i.test(set.scene)))))
    throw Error('model: walk requires an unpaired line figure or its own RVP')
  if(set.motion?.kind==='rig'&&(typeof set.scene!=='string'||!/[.]rvp$/i.test(set.scene)||set.target||set.face))
    throw Error('model: motion_rig requires its original RVP without a target or face')
  if(set.count!==undefined && (!Number.isSafeInteger(set.count)||set.count<100||set.count>1000000))
    throw Error('model: set.count must be an integer from 100 to 1000000')
  if(set.target!==undefined && (!set.target || Array.isArray(set.target) || !['string','object'].includes(typeof set.target)))
    throw Error('model: set.target must be a second scene or particle file')
  if(set.paired!==undefined && typeof set.paired!=='boolean')throw Error('model: paired must be boolean')
  if(set.paired){
    const pair=[set.scene,set.target]
    const packed=pair.every(f=>typeof f==='string'&&/\.rvp$/i.test(f))
    // Procedural endpoints are generated in memory. Keep the point-by-point
    // part check in data(), including for two formulas of equal length.
    const procedural=(pair.every(f=>Array.isArray(f?.parametric)&&f.parametric.length)||pairedDesign(...pair))
      &&set.midPose===undefined&&set.face===undefined
    if(!packed&&!procedural)throw Error('model: paired requires two matching RVP files from rig_pair, two parametric scenes or two design poses')
  }
  if(set.midPose!==undefined&&(!set.paired||typeof set.midPose!=='string'||!/\.rvp$/i.test(set.midPose)||set.face!==undefined))
    throw Error('model: midPose requires a matched RVP from rig_pair, paired:true and no separate face rig')
  if(set.midAt!==undefined&&(!set.midPose||!Number.isFinite(set.midAt)||set.midAt<1e-6||set.midAt>1-1e-6))
    throw Error('model: midAt requires midPose and a fraction in 0.000001..0.999999')
  if(!set.target && values.morph)throw Error('model: morph requires set.target')
  if(set.scene?.portrait===true && (set.elastic||set.motion?.length||set.target||values.scatter||values.ring||values.wave||values.strata||values.texture||values.coil||values.fracture))
    throw Error('model: the built-in portrait has its own form controls. Use a particle file or a regular scene for these effects.')
  if(set.scene?.portrait===true && (set.heatSource!==undefined || set.assembly!==undefined || set.wetSource!==undefined || set.contactWet!==undefined || values.wet || values.frost || values.heat || values.assemble<1))
    throw Error('model: surface effects need a regular model')
  return path
}
export default{name:'model',color:true,takes:['scene','face','count','target','motion','paired','midPose','midAt','posePath','elastic','wavePath','pen','softbox','wetSource','contactWet','assembly','heatSource','coating','wetFlow','snowSettle'],about:'Reusable particle model. Set scene to a .rvp, .glb, .obj or native scene, count for the sample budget, and optionally target for a second shape. Use motion for hierarchical joint transforms by part range. For local transverse waves on existing parts use motion[].string with from, to and drive:{signal,force}. See guide fili. Animate scatter, ring, morph, texture and wave. With paired poses, posePath {points,span,at?,radius?} starts each point as the path reaches it. Add midPose for an intermediate shape. See guide pose-path. Set wavePath.points to 2..128 rest XYZ stations, origin 0..1, attenuation 0..12 and optional signed reflection -1..1 on open curves. Use strata for three bands of moving material, with independent innerTrack, waveTrack and trailTrack. Use dust:0 for the model alone. Optional face controls a mask.', light:{exposure:1.25,tone:.8,glow:.22,whiteGlow:.05},camera:{distance:1500,tilt:12},
 set:{size:[900,'largest side in units'],spin:[{speed:'20'},'turn in degrees, use {"speed":"..."}'],own:[1,'its own colours 1, or the colours of the video 0'],light:[35,'where the lamp is, degrees around'],high:[40,'height of the lamp, degrees'],shade:[.85,'how dark the side in the shade 0-1'],shine:[.5,'bright reflections 0-2'],rim:[.18,'light on the edges 0-2'],bright:[1,'light 0-3'],open:[0,'pieces move apart 0-1'],loose:[0,'points that let go 0-1'],voice:[0,'skin that follows the voice 0-1'],dust:[.03,'points that float around 0-0.5'],form:[2,'portrait only: sphere 0, mask 1, person 2, horned 3'],gaze:[0,'portrait eye direction -1..1'],articulation:[1,'vowel strength 0-1, e.g. 0.6+0.4*voice with a vocal stem'],
   // stage.js starts these controls at P+82. P+8 and P+9 hold facial motion or path and pose controls.
   scatter:[0,'reversible release into a three-dimensional cloud, 0 to 1'],
   ring:[0,'assemble the particles into a torus, 0 to 1'],
   morph:[0,'move particles from scene to target, 0 to 1'],
   wave:[0,'travelling displacement and light from the music, 0 to 1'],
   waveSpeed:[1450,'wave velocity in local units per second'],
   waveTrack:[0,'0 kick, 1 bass, 2 harmony, 3 effects, 4 snare'],
   texture:[0,'veined relief anchored to the material, 0 to 1'],
   textureScale:[5,'vein frequency across the model, 0.1 to 100'],
   firstPart:[-1,'first source part receiving deformations, inclusive, -1 for no lower bound'],
   lastPart:[-1,'last source part receiving deformations, inclusive, -1 for no upper bound'],
   radial:[0,'0 diagonal wave, 1 radial wave from the local centre'],
   groove:[0,'amount of spectral relief along the radial grooves, 0 to 1'],
   ...strataControls,
   worldLight:[0,'1 for lighting and visibility after the layer transform, 0 for legacy object space'],
   twoSided:[0,'1 for thin double-sided panels, 0 for a closed volume'],
   coil:[0,'roll local Z into a circular groove while compressing height, 0 open to 1 rolled'],
   coilSpan:[1800,'length of one full turn in local Z, 100..10000'],
   coilTilt:[74,'tilt the rolled plane toward the camera in degrees, 90 for front view'],
   coilSpin:[0,'rotation in the rolled plane, degrees at full roll'],
   coilShear:[.72,'feed vertical strokes along the groove, -2 to 2, zero for pure bending'],
   ...fractureControls,
   wet:[0,'surface moisture and sliding beads, 0 dry to 1 wet'],
   frost:[0,'reversible crystal front, 0 clear to 1 frozen'],
   heat:[0,'reversible heat and incandescence without breaking the object, 0 to 1'],
   assemble:[1,'pull released particles into the original shape, 0 cloud to 1 intact']
 },
 sheet(p,values,{P,T,given}){
   const path=check(given,values)
   // The intermediate pose and a face rig are mutually exclusive.
   // Keep the key time per shot, not in the shared geometry buffer.
   if(given.posePath)p[P+8]=[given.midAt??0,path.span,0,0]
   else if(path){
     p[P+8]=[given.midAt??0,path.length,path.source,+path.loop]
     p[P+9]=[path.attenuation,path.reflection,0,0]
   }else if(given.midAt!==undefined)p[P+8]=[given.midAt,0,0,0]
   // The wave path occupies xy. Faces and pen use all four channels.
   if(given.softbox){
     // Negative Z tags an optional finish. All 19 bits fit in f32 exactly.
     // Preserve the original value and precision for standard softboxes.
     const {roughness=.24,anisotropy=0,grain}=given.softbox
     const amount=Math.round(anisotropy*255)
     p[P+9][2]=amount===0?roughness:
       -1-(Math.round(roughness*1023)+1024*amount+(grain==='circular'?262144:0))
     p[P+9][3]=given.softbox.strength??1
   }
   if(given.pen){
     const {left,span,center,from,duration}=given.pen
     const u=duration===undefined?p[P][1]:(T-from)/duration
     const progress=Math.max(0,Math.min(1,u))
     p[P+9]=center?[center[0],center[1],progress,-2]:[left,span,progress,-1]
   }
   if(given.face===undefined)return
   const {track}=prepare(given.face)
   const pose=sampleFace(track,T)
   // An optional vocal envelope changes vowel strength, never labial contact or eyelids.
   const strength=Math.max(0,Math.min(1,values.articulation??1))
   for(const k of ['A','EI','OU'])pose[k]*=strength
   const [jaw,expression]=faceRows(pose)
   p[P+8]=jaw
   p[P+9]=expression
   return pose
 },
 async data({set,build,rainMap,snowMap}){
   if(!set.scene)throw Error('model: provide set.scene, a project scene or particle source')
   if(!build?.cloud)throw Error('model: not available here')
   const path=check(set,set)
   const builtIn=set.scene?.portrait===true
   const rig=builtIn ? packRig({...portraitRig,...set.face?.rig}) : set.face===undefined?null:prepare(set.face).rig
   const n=set.count??(1<<18)
   // Native files have a known stride. Read directly into the final
   // layout while keeping generated clouds and custom hosts compatible.
   const direct=build.readPack&&typeof set.scene==='string'&&/\.rvp$/i.test(set.scene)
     ? build.countOf?.(set.scene) : undefined
   const source=direct===undefined ? (builtIn?portrait(n):await build.cloud({scene:set.scene},n)) : null
   const length=source?source.length:12*Math.min(n,direct)
   const stride=length+(rig?8:0),end=4+stride+(set.target?length:0)
   const snowStart=end+(path?4*Math.ceil(length/48):0)
   const mapStart=snowStart+(snowMap?4*Math.ceil(length/48):0)
   const o=new Float32Array(mapStart+4*(rainMap?.rows??0))
   const a=o.subarray(4,4+length)
   if(source)a.set(source)
   else build.readPack(set.scene,length/12,a)
   // Header.w is the relative offset in vec4 rows from each source to its partner.
   // Header.y = -1 indicates a packed row of four arc lengths after all poses.
   // Header.y = -2 stores the arrival of a pose along posePath in the same rows.
   if(path)writeArcLengths(path,a,o.subarray(end,snowStart))
   if(snowMap)o.set(buildSnowSettle(snowMap,a),snowStart)
   // The rain samples exactly the same cloud prefix as the rendered model.
   // Appending its field keeps both resident across a transition or seek.
   if(rainMap)o.set(buildRelief(rainMap,a),mapStart)
   o.set([a.length/12,rig?1:set.posePath?-2:set.wavePath?-1:0,builtIn?1:0,set.target?stride/4:snowMap?-snowStart/4:0])
   if(rig)o.set(rig,a.length+4)
   if(set.target){
     const b=o.subarray(4+stride,end)
     if(set.paired){
       // A closed motion reuses its first cloud. Avoid reading and
       // decoding a file already in this buffer.
       if(set.target===set.scene)b.set(a)
       else if(!source)build.readPack(set.target,length/12,b)
       else{
         const target=await build.cloud({scene:set.target},length/12)
         if(length!==target.length)throw Error('model: paired samples have different counts')
         b.set(target)
       }
       for(let i=11;i<a.length;i+=12)if(a[i]!==b[i])throw Error('model: paired part IDs differ')
       if(set.midPose){
         // The same anchor keeps its light, metal, colour and ID in every
         // pose. Reuse those six target floats for the midpoint on GPU.
         o[2]=-1
         const material=[3,7,8,9,10]
         function insert(mid,start){
           for(let i=0,j=start*12;i<mid.length;i+=12,j+=12){
             if(a[j+11]!==mid[i+11])throw Error('model: midPose part IDs differ')
             for(const k of material)if(a[j+k]!==b[j+k]||a[j+k]!==mid[i+k])
               throw Error('model: midPose requires the same anchored material on all three poses')
             b[j+3]=mid[i+4];b[j+7]=mid[i+5];b[j+11]=mid[i+6]
             b[j+8]=mid[i];b[j+9]=mid[i+1];b[j+10]=mid[i+2]
           }
         }
         if(set.midPose===set.scene)insert(a,0)
         else if(set.midPose===set.target)insert(b,0)
         else if(!source)build.readPack(set.midPose,length/12,insert)
         else{
           const mid=await build.cloud({scene:set.midPose},length/12)
           if(mid.length!==length)throw Error('model: midPose and paired samples have different counts')
           insert(mid,0)
         }
       }
     }else if(!source&&set.target===set.scene){
       // Sorting identical native rows on both sides gives the identity.
       b.set(a)
     }else{
       const available=build.readPack&&typeof set.target==='string'&&/\.rvp$/i.test(set.target)
         ? build.countOf?.(set.target) : undefined
       if(available===undefined)pairTarget(b,a,await build.cloud({scene:set.target},length/12))
       else{
         const count=Math.min(length/12,available),target=targetBuffer(b,count)
         build.readPack(set.target,count,target)
         pairTarget(b,a,target)
       }
     }
   }
   return o
 },
 wgsl:program(true,true,true,true,true,true,true,true,false,true,false,true,true,true),
 liveWithRain:()=>program(true,true,true,true,true,true,true,true,true,true,false,true,true,true),
 shaderFor(sets,{relief=false}={}){
   return program(sets.some(s=>s.wetSource!==undefined),sets.some(s=>s.assembly!==undefined),sets.some(s=>s.heatSource!==undefined),sets.some(s=>s.assembly?.mode==='shards'),sets.some(s=>s.heatSource?.phaseChange===true),sets.some(s=>s.assembly?.mode==='coalesce'),sets.some(s=>s.coating==='macro'),sets.some(s=>s.assembly?.mode==='capillary'),relief,sets.some(s=>s.snowSettle!==undefined),sets.some(s=>s.heatSource?.flame===true),sets.some(s=>s.heatSource?.vapor>0),sets.some(s=>s.wetFlow==='gravity'),sets.some(s=>s.contactWet!==undefined),sets.some(s=>s.posePath!==undefined))
 }
}
function program(localWet,assembly,localHeat,shards,phase=false,drops=false,detail=false,capillary=false,relief=false,settle=false,flame=false,vapor=false,gravity=false,contact=false,timed=true){
 // Meltwater can be present without an external rain source.
 localWet ||= phase||relief||contact
 const detailFlag=detail?'(u32(u.b['+NR+'u+(P-34u)/10u].w)&2097152u)!=0u':'false'
 const crystal='rv_frost(C[k].xyz,N,V,L,$frost,tt,rvDetail)'
 const deposit=settle?'rv_settle(f0,k,'+crystal+')':crystal
 const ice=phase?'rvPhaseIce':deposit
 const frozen=phase?'($frost>0. && rvTransfer.x<1.)':'$frost>0.'
 const throat=capillary?`if(cfg.x>5.5){
       let bead=rv_capillary(i,C[k].xyz,o.p,$size,phase,cfg);
       joined=bead.joined;
       rvBead=vec4f(bead.normal,bead.skin);
       rvLiquid=joined.w;
     }else `:''
 const merge=drops?`if(cfg.x>4.5){
       joined=rv_coalesce(i,C[k].xyz,o.p,$size,phase,cfg);
     }else`:''
 const fragment=shards?`if(cfg.x>3.5){
       let shard=rv_shard(C[k].xyz,o.p,$size,phase,cfg,g);
       joined=shard.joined;
       if(shard.angle!=0.){N=ruota(N,shard.axis,shard.angle);}
     }else`:''
 const join=shards||drops||capillary?`let cfg=u.b[joinRow];
     var joined:vec4f;
     ${throat}${merge}${merge&&fragment?' ':''}${fragment}{
       joined=rv_assemble(i,C[k].xyz,o.p,$size,phase,cfg);
     }`:'let joined=rv_assemble(i,C[k].xyz,o.p,$size,phase,u.b[joinRow]);'
 const heat=localHeat?'rvHeatAmount':'$heat'
 const glow='smoothstep(.02,1.,temp*(.94+.28*field-.18*C[k].y/450.))'
 const response=localHeat?'select('+glow+',temp,rvHeatLocal)':glow
 const entry=assembly?`   let joinRow=(u32(u.b[${NR}u+(P-34u)/10u].w)>>10u)&1023u;
   if(joinRow>0u){
${join}
     o.p=joined.xyz;
     travel=max(travel,joined.w);
     arrival=4.*joined.w*(1.-joined.w);
   }else{
`:''
 const end=assembly?'   }\n':''
 const amount=localWet?'rvWetAmount':'$wet'
 const original='C[k].xyz'
 const flow=gravity?`,(u32(u.b[${NR}u+(P-34u)/10u].w)&${WET_FLOW_BIT}u)!=0u,C[k+1u].xyz,p(P+3u).yz,g`:''
 const suspended=vapor?`if(rvVapor>0u){
   o=rv_vapor(o,rvVapor,(k-f0-1u)/3u,C[k].xyz,tt,$heat,$wet,p(P+3u).xyz,z,nor);
 }
 `:''
 return `${localHeat?heatProgram(phase):''}${phase?phaseChangeWGSL:''}${vapor?vaporWGSL:''}${flame?flameHeatWGSL:''}${shards?shardWGSL:''}${drops?coalesceWGSL:''}${capillary?capillaryWGSL:''}${assembly?assemblyWGSL:''}${contact?contactWetWGSL:''}${localWet?wetProgram(phase):''}${wetSurfaceProgram(gravity)}
${frostSurfaceWGSL}
${settle?snowSettleWGSL:''}
${fractureWGSL}
${elasticWGSL}
${waveFunctions}
${faceShader}
${metamorphShader}
// Reconstruct the circular path from the chord and its measured sagitta.
// Equal half steps on a rigid hinge give a constant angular velocity. On
// asymmetric paths use two bounded quadratics with a shared midpoint slope.
fn rig_arc(a:vec3f,mid:vec3f,b:vec3f,m:f32,at:f32)->vec3f{
 if(m>=1.){return b;}
 if(at>0.){
   if(m==at){return mid;}
   if(m<at){return mix(a,mid,m/at);}
   return mix(mid,b,(m-at)/(1.-at));
 }
 if(m==.5){return mid;}
 let x=2.*m-1.;
 let centre=.5*(a+b);
 let chord=.5*(b-a);
 let rise=mid-centre;
 let h=dot(chord,chord);
 let s=dot(rise,rise);
 if(s<=1e-8*h){return mix(a,b,m)+rise*(1.-x*x);}
 if(s<=1.001*h && abs(dot(chord,rise))<=.001*h){
   let angle=2.*atan2(sqrt(s),sqrt(h));
   let u=sin(.5*x*angle)/sin(.5*angle);
   return centre+chord*(sin(x*angle)/sin(angle))+rise*(1.-u*u);
 }
 let l=mid-a;
 let r=b-mid;
 let slope=.5*(sign(l)+sign(r))*min(abs(l),abs(r));
 return mix(mid,select(a,b,x>0.),x*x)+slope*x*(1.-abs(x));
}
fn w_model(i:u32,P:u32)->R{var o:R;let f0=u32(u.b[P].z);let n=C[f0].x;if(h(i,50u)<$dust*select(1.0,.3,cella)){o.p=sfera(i,31u)*mix(600.0,2400.0,sqrt(h(i,33u)));let b=.05+.9*pow(h(i,37u),8.0);o.w=b*.6;o.r=b*.5;return o;}
 if(C[f0].z>.5){return w_portrait(i,P,f0,n);}
 let k=f0+1u+rv_model_row(i,n)*3u;var a=C[k];var b=C[k+1u];var c=C[k+2u];let z=$size/900;let g=$spin*PI/180;let up=vec3f(0,1,0);var pos=a.xyz;var norm=b.xyz;var shadow=1.0;
 if(C[f0].y>0){
   let r=f0+1u+3u*u32(n);
   let skin=face_skin(pos,norm,C[r],C[r+1u],p(P+8u),p(P+9u));
   pos=skin.pos;norm=skin.nor;shadow=skin.shadow;
 }
 // The abscissa in rest space survives camera and particle movement.
 let pen=p(P+9u);
 if(pen.w<-.5 && C[f0].y==0. && c.w==1.){
   var along=(a.x-pen.x)/max(.001,pen.y);
   if(pen.w< -1.5){
     let radial=a.xy-pen.xy;
     along=fract(atan2(radial.x,radial.y)/(2.*PI)+1.);
   }
   let gap=pen.z-along;
   if(pen.z<1. && (gap<0. || pen.z<=0.)){return o;}
   let tip=(1.-smoothstep(0.,.028,gap))*(1.-smoothstep(.97,1.,pen.z));
   c=vec4f(mix(c.rgb,vec3f(1.,.92,.67),tip),c.w);
   shadow*=1.+2.*tip;
 }
 let activePart=select(0.,1.,c.w>=$firstPart && ($lastPart<0. || c.w<=$lastPart));
${timed?` var m=activePart*clamp($morph,0.,1.);
 let anchored=C[f0].z<0.;
 if(C[f0].y < -1.5 && m>0.){
   let row=(k-f0-1u)/3u;
   let arrive=C[f0+1u+3u*u32(n)+u32(C[f0].w)+row/4u][row%4u];
   let span=max(.0001,p(P+8u).y);
   // Reach the exact endpoint even for a short span and a rounded f32 arrival.
   m=select(clamp((m-arrive)/span,0.,1.),1.,m>=1. && arrive<=1.);
 }`:` let m=activePart*clamp($morph,0.,1.);
 let anchored=C[f0].z<0.;`}
 var travel=select(4*m*(1-m),0.,anchored);
 if(m>0. && anchored){
   let j=k+u32(C[f0].w);
   let keyPhase=p(P+8u).x;
   pos=rig_arc(pos,C[j+2u].xyz,C[j].xyz,m,keyPhase);
   norm=rig_arc(norm,vec3f(C[j].w,C[j+1u].w,C[j+2u].w),C[j+1u].xyz,m,keyPhase);
   norm/=max(length(norm),.0001);
   a=vec4f(pos,a.w);
 }
${particleMotionWGSL}
 // Preserve the original order of joint transforms and linear morphs.
 if(m>0. && !anchored && C[f0].w>0.){
   let j=k+u32(C[f0].w);
   pos=mix(pos,C[j].xyz,m);
   norm=mix(norm,C[j+1u].xyz,m);
   norm/=max(length(norm),.0001);
   a=mix(a,C[j],m);
   b=mix(b,C[j+1u],m);
   c=vec4f(mix(c.rgb,C[j+2u].rgb,m),c.w);
   shadow=mix(shadow,1.,m);
 }
 if(u.b[P].w<0. && activePart>0.){
   let skinField=rv_elastic(u32(-u.b[P].w-1.),pos,norm);
   pos=skinField[0];norm=skinField[1];
 }
 // Relief follows object coordinates under spin, camera changes and scatter.
 var relief=1.;
 if($texture>0.){
   let strength=clamp($texture,0.,1.);
   let t=a.xyz*(clamp($textureScale,.1,100.)/900.);
   let grain=nd(t);
   let vein=sin(t.y*5.+t.x*2.+grain.w*11.+nd(t*3.).w*2.);
   relief=mix(1.,.52+.48*vein*vein+.68*pow(abs(vein),12.),strength);
   pos+=norm*(vein*3.2*strength);
   let slope=grain.xyz-norm*dot(norm,grain.xyz);
   norm+=slope*(.32*strength*vein);
   norm/=max(.0001,length(norm));
 }
 let torus=activePart*clamp($ring,0.,1.);
 if(torus>0.){
   let theta=h(i,110u)*2*PI;
   let phi=h(i,111u)*2*PI;
   let radial=vec3f(cos(theta),sin(theta),0.);
   let normal=radial*cos(phi)+vec3f(0.,0.,sin(phi));
   let tube=radial*363.+normal*83.;
   let lift=4*torus*(1.-torus);
   pos=mix(pos,tube,torus)+vec3f(-radial.y,radial.x,0.)*(lift*158.);
   norm=mix(norm,normal,torus);
   norm/=max(.0001,length(norm));
   travel=max(travel,lift);
   shadow=mix(shadow,1.,torus);
 }
${strataProgram(timed)}
 if($groove>0. && activePart>0.){
   let band=clamp((length(a.xy)-156.)/262.,0.,1.);
   let spectrum=voce(tt-.12*band,band)*clamp($groove,0.,1.);
   pos.z+=spectrum*73.;
   relief*=1.+1.8*spectrum;
 }
 // Bend the material, not the sample order. Radius times angle stays
 // equal to the original centreline arc length. The half-angle form
 // avoids subtracting two almost equal radii when the street is flat.
 let bendAmount=activePart*clamp($coil,0.,1.);
 if(bendAmount>0.){
   let radius=clamp($coilSpan,100.,10000.)/(2.*PI);
   let curvature=bendAmount/radius;
   // Wind tall lines into arcs as the coil closes. The shear preserves
   // volume and also lets 2D strokes trace the groove without Z offsets.
   let shear=clamp($coilShear,-2.,2.)*smoothstep(0.,1.,bendAmount);
   let pathZ=pos.z+shear*pos.y;
   let angle=pathZ*curvature;
   let sx=1./(1.+900.*curvature);
   let sy=1.-.98*bendAmount;
   let x=pos.x*sx;
   let sz=1.+curvature*x;
   let halfSin=sin(angle*.5);
   // Bounded small-angle limit even for subnormal envelope tails.
   let invK=1./max(1e-10,curvature);
   let dx=2.*halfSin*halfSin*invK;
   let cs=cos(angle);let sn=sin(angle);
   let roll=bendAmount*$coilSpin*PI/180.;
   let tilt=-bendAmount*$coilTilt*PI/180.;
   let axis=vec3f(1.,0.,0.);
   let q=vec3f(x*cs-dx+bendAmount*radius,pos.y*sy,select(sn*invK,pathZ,abs(angle)<.0001)+x*sn);
   pos=ruota(ruota(q,up,-roll),axis,tilt);
   // Cofactors of the deformation gradient retain normals under bend.
   let nn=vec3f(norm.x*sy*sz,(norm.y-shear*norm.z)*sx*sz,norm.z*sx*sy);
   norm=ruota(ruota(nn,up,-angle-roll),axis,tilt);
   norm/=max(length(norm),.0000001);
 }
 let disperse=activePart*clamp($scatter,0.,1.);
 if(disperse>0.){
   let t=sm(disperse*1.48-.48*h(i,112u));
   let dir=sfera(i,113u);
   let drift=dir*(96.+310.*sqrt(h(i,115u)))+norm*88.;
   pos=ruota(pos+drift*t,up,t*(.78+pos.y*.002));
   travel=max(travel,t);
 }
 var damage:RVBreak;
 if(activePart>0. && $fracture>0.){
   damage=rv_break(pos,C[k].xyz,(k-f0-1u)/3u,P);
   pos=damage.pos;
   if(damage.angle!=0.){norm=ruota(norm,up,damage.angle);}
   travel=max(travel,damage.release);
 }
 var q=pos*z;var N=ruota(norm,up,g);if($open!=0 && activePart>0.){let j=u32(c.w+.5);let d=sfera(j,60u);q+=(d+normalize(a.xyz+vec3f(.01)))*$open*$size*.42;}
 let measured=P==34u && u.b[1].z>.5;
 if(!rigPoint && !measured){q+=sfera(i,54u)*1.1;}if($voice!=0 && activePart>0.){q+=norm*90*$voice*voce(tt-length(q.xy)/2400,.06+.8*fract(abs(q.y)/700));}o.p=ruota(q,up,g);if($loose!=0 && activePart>0.){let l=sm($loose*1.6-h(i,20u)*.6);o.p=mix(o.p,corrente(o.p+sfera(i,21u)*150*l,.0016,360*l,tt*.2,2),l);}
 // A stable source-space front pulls the original indices back into
 // place, with zero drift at the end of the move. No emitter is added.
 ${capillary?'var rvBead:vec4f; var rvLiquid=0.;':''}
 var arrival=0.;
 if(activePart>0. && $assemble<1.){
   let phase=clamp($assemble,0.,1.);
${entry}   let delay=.31*clamp(.5+C[k].x/950.,0.,1.)+.23*h(i,8201u);
   let settle=smoothstep(delay,delay+.46,phase);
   let release=1.-settle;
   let dir=sfera(i,8202u);
   let offset=dir*mix(.27,.96,h(i,8205u))*$size;
   o.p+=ruota(offset,up,release*.86)*release;
   travel=max(travel,release);
   arrival=settle*release*4.;
${end} }
 // Released particles scatter light on both sides. A closed surface still
 // culls its back; avoid popping when normals are opposite halfway through.
 var observer=p(2).xyz-o.p;
 if($worldLight>.5){
   let angles=p(P+3u).xyz;
   let scale=p(P+1u).y;
   observer=rvProjectionCamera().xyz-(giro(o.p*scale,angles)+rvProjectionOffset(P));
   N=giro(N,angles)*select(1.,-1.,scale<0.);
   ${capillary?'if(rvBead.w>0.){rvBead=vec4f(giro(rvBead.xyz,angles)*select(1.,-1.,scale<0.),rvBead.w);}':''}
 }
 let V=normalize(observer);
 if(($twoSided>.5 || rigFiber) && dot(N,V)<0.){N=-N;}
 let f=dot(N,V);
 var visible=mix(clamp(f*4+.2,0.,1.),.8,travel);
 // Particle lines carry an ink colour even when seen edge-on.
 if($twoSided>.5&&bendAmount>0.){visible=mix(visible,1.,smoothstep(0.,.25,bendAmount));}
 if(visible<=0.){return o;}
 let la=$light*PI/180;let lh=$high*PI/180;let L=vec3f(sin(la)*cos(lh),sin(lh),cos(la)*cos(lh));let di=max(0.0,dot(N,L));let H1=normalize(L+V);let me=b.w;let sp=pow(max(0.0,dot(N,H1)),mix(18.0,70.0,me))*$shine*(1+2*me);let ri=pow(1-clamp(f,0.0,1.0),3.0)*$rim;let lit=mix(((1-$shade)+$shade*di*1.15+.12*(N.y*.5+.5))*(.5+.6*a.w),.78,travel);
 // Two area lights and a dark flag reflected by the moving surface.
 // Evaluate the masks in lamp space, never from time or point ID.
 var body=lit;
 var glint=sp;
 if(C[f0].y<=0. && pen.w>0.){
   let reflected=reflect(-V,N);
   let tangent=vec3f(cos(la),0.,-sin(la));
   let vertical=cross(L,tangent);
   let uCard=dot(reflected,tangent);
   let vCard=dot(reflected,vertical);
   let depthCard=dot(reflected,L);
   var roughness=pen.z;
   var anis=0.;
   var circular=false;
   if(pen.z<0.){
     let finishBits=u32(-pen.z-1.);
     roughness=f32(finishBits & 1023u)/1023.;
     anis=f32((finishBits>>10u) & 255u)/255.;
     circular=(finishBits & 262144u)!=0u;
   }
   let softness=.045+.33*roughness;
   let key=(1.-smoothstep(.17,.17+softness,abs(uCard)))*
       (1.-smoothstep(.51,.51+softness,abs(vCard)))*smoothstep(.1,.42,depthCard);
   let strip=(1.-smoothstep(.065,.065+softness,abs(vCard-.19)))*
       smoothstep(.3,.57,-uCard);
   let bounce=smoothstep(.15,.83,-depthCard)*smoothstep(-.56,.49,vCard);
   let flag=smoothstep(.0,.24,uCard)*(1.-smoothstep(.28,.65,uCard));
   let finishWeight=clamp(pen.w,0.,1.)*(1.-travel);
   let metalness=clamp(me,0.,1.);
   body=mix(lit,lit*(1.02-.73*metalness)*(1.-.78*flag)+
       (.065+.46*bounce+.23*strip+.105*key)*(.4+.6*a.w)+
       .32*(1.-metalness)*(1.-flag)*(.35+di),finishWeight);
   glint=mix(sp,$shine*(.27*sp/(.1+abs($shine))+
       (1.-.62*roughness)*(key*1.52+strip*.87+.28*bounce)),finishWeight);
   if(anis>0. && di>0. && f>0. && dot(L+V,L+V)>.00001){
     // Surface grain follows the model, not the screen. Fade to the standard
     // softbox at the axis of a disc or when projection loses its tangent.
     var grainAxis=vec3f(1.,0.,0.);
     var confidence=1.;
     if(circular){
       let r2=dot(pos.xy,pos.xy);
       grainAxis=vec3f(-pos.y,pos.x,0.)*inverseSqrt(max(.00001,r2));
       confidence=smoothstep(0.,4.,r2);
     }
     grainAxis=ruota(grainAxis,up,g);
     if($worldLight>.5){grainAxis=giro(grainAxis,p(P+3u).xyz);}
     let projected=grainAxis-N*dot(grainAxis,N);
     let norm2=dot(projected,projected);
     let fiberU=projected*inverseSqrt(max(.00001,norm2));
     let fiberV=cross(N,fiberU);
     // Peak-normalized anisotropic GGX lobe for additive particles.
     let alphaBase=.085+.34*roughness;
     let aspect=sqrt(1.-.91*anis);
     let slope=vec2f(dot(fiberU,H1)/aspect,dot(fiberV,H1)*aspect)/alphaBase;
     let nh=clamp(dot(N,H1),0.,1.);
     let denom=max(1.,dot(slope,slope)+nh*nh);
     let ridge=smoothstep(.0,.14,min(di,f))/(denom*denom);
     let weight=anis*confidence*smoothstep(.001,.036,norm2)*finishWeight;
     glint=mix(glint,glint*.56+$shine*(1.9-.83*roughness)*ridge,weight);
   }
 }
 // Measured framing compensates size with camera distance. Changing
 // local scene units must not also change the point exposure.
 let exposureSize=select(z,1.,measured);
 let ink=p(14).z;let sol=p(14).w;let nor=shadow*select(clamp(.62*exposureSize*exposureSize*U*U*729000/f32(NP),.02,1.0),mix(.34,1.0,sol),cella)*$bright*visible*relief*(1.+pulse*.75);let own=$own;let e=(glint*mix(.55,.9,me)+ri)*(1.-.75*travel)+pulse*.24;
 // light: the skin shines. ink: the dark sides are drawn. solid: every mark carries its own shaded colour
 let q1=mix(mix(body*.8,clamp(1.2-body*1.1-e*.6,.04,1.2),ink),1.0,sol);let hot=e*(1-ink)*(1-sol);
 o.h=.001;o.c=max(vec3f(.004),mix(c.rgb,c.rgb*(.22+.95*body)+vec3f(e*.7)*mix(vec3f(1),c.rgb,me*.6),sol))*mix(1.0,.45,ink);
 o.o=nor*(q1+hot*me*.8)*own;o.w=nor*(hot*(1-me*.8*own)*.7+q1*(1-own)*.35);o.r=nor*q1*(1-own)*.9;
 ${capillary?capillaryLight:''}
 let rvDetail=${detailFlag};
 // Surface response is attached to rest coordinates. State controls
 // respect firstPart / lastPart and do not alter the fracture clock.
 ${localHeat?heatSourceState(NR,phase,flame,vapor):''}${localWet?wetState(phase,relief,contact):''}${phase?phaseIceState.replace(crystal,deposit):''}if(activePart>0. && (${amount}>0. || ${frozen} || ${heat}>0. || arrival>0.)){
   var addLight=vec3f(0.);
   var gain=1.;
   if(${amount}>0.){
     let film=rv_wet(${original},N,V,L,${amount},tt,rvDetail${flow});
     addLight=film.xyz;
     gain=film.w;
   }
   if(${frozen}){
     let ice=${ice};
     addLight=ice.xyz+addLight*ice.w;
     gain*=ice.w;
   }
   if(${heat}>0.){
     let temp=clamp(${heat},0.,1.);
     let field=nd(C[k].xyz*.009+vec3f(0.,-.35*tt,0.)).x;
     let glow=${response};
     addLight+=vec3f(2.4,.05+1.23*glow*glow,.018+.23*pow(glow,6.))*glow;
   }
   addLight+=arrival*vec3f(.32,.54,.73);
   o.w*=gain;o.r*=gain;
   let energy=o.c*(o.o*gain)+addLight*nor;
   o.o=max(energy.x,max(energy.y,energy.z));
   o.c=energy/max(o.o,.000001);
 }
 if(damage.heat>0. || damage.ash>0.){
   let flame=damage.heat;
   let soot=1.-.89*damage.ash;
   o.c=mix(o.c,vec3f(1.,.04+.42*flame*flame,.012+.045*flame),flame);
   o.o=soot*o.o+flame*nor*5.2;
   o.w*=soot*(1.-flame);o.r*=soot*(1.-flame);
 }
 ${suspended}return o;}`}
