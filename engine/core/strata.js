// Fixed after the original model slots, preserving existing sheets and rigs.
// The layer weights repartition the current samples, with no second RVP.
export const strataControls={
  strata:[0,'mix between the original wave and layered resonance, 0 to 1'],
  inner:[.56,'inward displacement and light, 0 to 1'],
  surface:[.32,'surface displacement and light, 0 to 1'],
  trail:[.84,'outward displacement and light, 0 to 1'],
  innerTrack:[1,'inner signal, 0 kick, 1 bass, 2 harmony, 3 effects, 4 snare'],
  trailTrack:[3,'trail signal, 0 kick, 1 bass, 2 harmony, 3 effects, 4 snare'],
  innerShare:[.22,'fraction below the surface, 0 to 1'],
  trailShare:[.17,'fraction above the surface, 0 to 1'],
  lag:[.16,'maximum extra propagation delay across layers, seconds 0 to 1'],
  curl:[.52,'tangential sweep of released points in object space, -1 to 1'],
  release:[0,'open and reassemble the layers independently of sound, 0 to 1']
}
export const strataPreset={
  about:'Risonanza interna, superficie e scie / separate bass, skin and trail responses',
  set:{...Object.fromEntries(Object.entries(strataControls).map(([k,[v]])=>[k,v])),
    strata:1,wave:.82,waveSpeed:1450,waveTrack:0}
}

// A first reflection is the wave from a mirrored source. Sign changes
// displacement at a fixed end, while brightness follows its magnitude.
export const waveFunctions=`
fn rv_wave_pair(t:f32,track:i32)->vec2f{
 return vec2f(musica(t,track),musica(t-.096,track));
}
fn rv_wave_sum(t:f32,track:i32,amplitude:f32,echoes:vec4f)->vec2f{
 var pair=rv_wave_pair(t,track)*amplitude;
 if(echoes.y!=0.){pair+=rv_wave_pair(t-echoes.x,track)*echoes.y;}
 if(echoes.w!=0.){pair+=rv_wave_pair(t-echoes.z,track)*echoes.w;}
 return pair;
}
`

// Run after the rig and morph, before object spin and all camera transforms.
// Every layer uses its own signal with the same delayed trough as the old wave.
// Selection and latency use the source row, never the projected pixel or time.
export function strataProgram(timed){return `
 var pulse=0.;
 let blendLayers=clamp($strata,0.,1.);
 if(activePart>0. && ($wave>0. || (blendLayers>0. && $release>0.))){
   var delay=mix(max(0.,450.+dot(pos,vec3f(.45,.87,.2))),length(pos.xy),clamp($radial,0.,1.))/max(1.,$waveSpeed);
   var amplitude=1.;
   var echoes=vec4f(0.);
   if(C[f0].y<0.${timed?' && C[f0].y>-1.5':''}){
     let pointRow=(k-f0-1u)/3u;
     let base=f0+1u+3u*u32(n)+u32(max(0.,C[f0].w));
     let arc=C[base+pointRow/4u][pointRow%4u];
     let path=p(P+8u);let loss=p(P+9u);
     let span=path.y;let src=path.z;
     let direct=abs(arc-src);
     let dist=select(direct,min(direct,max(0.,span-direct)),path.w>.5);
     let speed=max(1.,$waveSpeed);
     delay=dist/speed;
     if(loss.x>0.){amplitude=exp(-loss.x*dist/span);}
     if(loss.y!=0.){
       // A boundary used as the emitter has no incoming branch to reflect.
       let left=src+arc;let right=(span-src)+(span-arc);
       echoes=vec4f((left-direct)/speed,select(0.,loss.y*exp(-loss.x*left/span),src>0.),
                    (right-direct)/speed,select(0.,loss.y*exp(-loss.x*right/span),src<span));
     }
   }
   let channel=i32(clamp(round($waveTrack),0.,4.));
   let at=tt-delay;
   let strength=clamp($wave,0.,1.);
   var classic=0.;
   if(blendLayers<1.){
     let signal=rv_wave_sum(at,channel,amplitude,echoes);
     pulse=abs(signal.x)*strength;
     classic=(signal.x*strength-.55*signal.y*strength)*93.;
   }
   if(blendLayers>0.){
     let row=(k-f0-1u)/3u;
     let draw=h(row,181u);
     let ri=clamp($innerShare,0.,1.);
     let ro=clamp($trailShare,0.,1.);
     let total=max(1.,ri+ro);
     let below=draw<ri/total;
     let above=!below && (draw>=1.-ro/total && ro>0.);
     let depth=h(row,182u);
     let partPhase=h(u32(max(0.,c.w)),183u);
     let offset=select(select(.10,.51+.38*depth,above),.24+.19*depth,below);
     let arrival=at-clamp($lag,0.,1.)*(offset+.08*partPhase+.03*h(row,184u));
     let track=i32(clamp(round(select(select($waveTrack,$trailTrack,above),$innerTrack,below)),0.,4.));
     let gain=clamp(select(select($surface,$trail,above),$inner,below),0.,1.);
     let signal=rv_wave_sum(arrival,track,amplitude,echoes);
     let head=clamp(signal.x,-1.,1.)*strength;
     let trough=clamp(signal.y,-1.,1.)*strength;
     let openLayer=clamp($release,0.,1.)*sm((clamp($release,0.,1.)-.18*depth)/.82);
     let push=gain*(head-.55*trough+openLayer);
     let distanceScale=select(select(65.,106.+127.*depth,above),-63.-47.*depth,below);
     let drive=blendLayers*push*distanceScale;
     let direction=select(norm,a.xyz/max(.001,length(a.xyz)),length(norm)<.001);
     let azimuth=cross(up,pos);
     let tangent=azimuth/max(1.,length(azimuth));
     let bend=clamp($curl,-1.,1.)*select(.26,1.,above);
     pos+=norm*(classic*(1.-blendLayers))+drive*(direction+tangent*bend*(.35+.85*depth));
     pulse=mix(pulse,gain*(abs(head)+.28*openLayer),blendLayers);
     travel=max(travel,min(.86,abs(drive)/166.));
   }else{
     pos+=norm*classic;
   }
 }
`}
export const strataWGSL=strataProgram(true)
