// Coordinates in fractions of the frame, top-left origin. These are geometry
// settings, so hold/loop easing applies to the strength alone.
export const resonanceSet={
 resonance:[0,'Local 2D motion in drawing units. Zero bypasses the field.'],
 resMode:[0,'0 confocal ellipses, 1 vertical axis, 2 along light contours'],
 resSpeed:[0,'Kick speed in drawing units/s, zero uses 1000'],
 resA:[0,'First anchor x, normalized'],resB:[0,'First anchor y, normalized'],
 resC:[0,'Second anchor x'],resD:[0,'Second anchor y'],
 resE:[0,'Third anchor x'],resF:[0,'Third anchor y'],
 resG:[0,'Fourth anchor x'],resH:[0,'Fourth anchor y'],
 resI:[0,'Fifth anchor x'],resJ:[0,'Fifth anchor y'],
 resCount:[0,'Number of anchors for ellipses, 1 to 5'],
 resWidth:[0,'Radius of influence or half width around the first anchor'],
 resHeight:[0,'Half height around the first anchor'],
 resBorder:[0,'Inset to protect at every edge in drawing units'],
 resPin:[0,'Keep this many units around anchors or the vertical axis still']
}
export const fixedResonanceKeys=new Set(Object.keys(resonanceSet).filter(k=>k!=='resonance'))
export const resonanceWGSL=`
 if($resonance!=0.){
   let span=vec2f(f32(W),f32(H))/U;
   let pt=(vec2f(f32(i%W),f32(i/W))+.5)/U;
   let origin=span*vec2f($resA,$resB);
   let distEdge=min(pt,span-pt);
   let fade=sm((min(distEdge.x,distEdge.y)-$resBorder)/max(10.,abs($resonance)*2.));
   let pin=max(0.,$resPin);
   var shift=vec2f(0.);
   let speed=select(1000.,max(1.,$resSpeed),$resSpeed>0.);
   if($resMode<.5){
     let anchors=array<vec2f,5>(origin,span*vec2f($resC,$resD),span*vec2f($resE,$resF),span*vec2f($resG,$resH),span*vec2f($resI,$resJ));
     var delta=pt-origin;
     var radius=length(delta);
     var nearest=radius;
     var normal=delta/max(1.,radius);
     let count=clamp(i32(round($resCount)),1,5);
     if(count>1){
       radius=1e6;
       for(var k=1;k<count;k++){
         let da=pt-anchors[k-1];let db=pt-anchors[k];
         let la=length(da);let lb=length(db);nearest=min(nearest,lb);
         let r=.5*max(0.,la+lb-distance(anchors[k-1],anchors[k]));
         if(r<radius){radius=r;normal=da/max(1.,la)+db/max(1.,lb);}
       }
     }
     let pulse=musica(tt-radius/speed,0);
     let edge=select(1.,sm(1.-radius/max(1.,$resWidth)),$resWidth>0.);
     shift=vec2f(-normal.y,normal.x)/max(.3,length(normal))*pulse*edge*sm((nearest-pin)/24.);
   }else if($resMode<1.5){
     let dx=pt.x-origin.x;
     let wave=musica(tt-abs(dx)/speed,0);
     shift=vec2f(-sign(dx),0.)*wave*sm((abs(dx)-pin)/max(12.,2.*abs($resonance)));
   }else{
     let uv=vec2i(i32(i%W),i32(i/W));
     let stepPx=vec2i(i32(max(1.,round(6.*U))),0);
     let plane=p(P).z;
     let grad=vec2f(photoZ(uv+stepPx,plane)-photoZ(uv-stepPx,plane),photoZ(uv+stepPx.yx,plane)-photoZ(uv-stepPx.yx,plane));
     shift=vec2f(-grad.y,grad.x)/max(.04,length(grad))*sin(38.*rz);
   }
   if($resMode>=.5&&$resWidth>0.&&$resHeight>0.){
     shift*=sm((1.-length((pt-origin)/max(vec2f(1.),vec2f($resWidth,$resHeight))))*2.);
   }
   let travel=shift*$resonance*fade;
   o.p+=vec3f(travel.x,-travel.y,0.);
 }
`
