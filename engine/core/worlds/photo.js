// the photograph itself: every point sits on its own pixel. With all numbers at 0 the frame is identical to the picture
import {resonanceSet,resonanceWGSL} from '../resonance.js'
export default{name:'photo',depthLight:true,takes:['picture'],about:'The photograph, or any of the "pictures" ("picture":"name": a clip, a web page, a 3D scene), one point per pixel. Everything at 0 = identical to the picture. Numbers make it live.',calm:true,
 set:{relief:[0,'depth in units, light parts come forward (0-400)'],wave:[0,'push that runs outward from the centre at every kick (0-60)'],flow:[0,'points dragged like smoke (0-200)'],voice:[0,'relief that follows the voice (0-150)'],sparkle:[0,'brighter grains, tie it to the snare (0-1)'],loose:[0,'points that let go, 0-1'],cx:[0,'centre of the wave, x'],cy:[0,'centre of the wave, y'],negative:[0,'1 = light and dark change place: a picture on black becomes ink on paper'],sculpt:[0,'surface light and contact shadows from local height, 0 to 1'],azimuth:[0,'light rotation from upper left in degrees'],softness:[0,'gradient sample radius in world units, default 8'],wind:[0,'wind on materials marked strands in partMap, typically -1 to 1'],...resonanceSet},
 wgsl:`fn photoZ(uv:vec2i,layer:f32)->f32{
 let xy=clamp(uv,vec2i(0),vec2i(i32(W)-1,i32(H)-1));let idx=u32(xy.y)*W+u32(xy.x);
 if(layer<.5){return G[idx].z;}
 return dot(immagine(idx,layer).rgb,vec3f(.299,.587,.114));
}
fn w_photo(i:u32,P:u32)->R{var srcId=i;
 if($wind!=0. && p(P).z<.5){
   let pick=rlWindUV(vec2f(f32(i%W),f32(i/W)),tt,$wind,0.);
   let ij=vec2u(clamp(round(pick),vec2f(0.),vec2f(f32(W-1u),f32(H-1u))));
   srcId=ij.y*W+ij.x;
 }
 let g=G[srcId];let x=f32(i%W)-MX;let y=MY-f32(i/W);var o:R;o.p=vec3f(x/U,y/U,0);var v=g.x;var rz=g.z;if(COLOR){let l=p(P).z;var q=immagine(srcId,l);if($negative>0){let m=1-max(q.r,max(q.g,q.b))-min(q.r,min(q.g,q.b));q=vec4f(mix(q.rgb,q.rgb+m,$negative),q.a);}o.o=q.a;o.c=q.rgb;o.h=1;v=dot(q.rgb,vec3f(.299,.587,.114));if(l>.5){rz=v;}}else{o.w=v;}
 if($relief!=0||$voice!=0){let d=length(o.p.xy)/1080;o.p.z+=(rz-.3)*$relief+$voice*voce(tt-d*.5,.08+.8*fract(abs(o.p.x)/1080+.1))*(.3+v);}
 if($sculpt>0.){
   let a=clamp($sculpt,0.,1.);let l=p(P).z;
   let r=i32(max(1.,round(U*clamp(select(8.,$softness,$softness>0.),1.,48.))));
   let dx=vec2i(r,0);let uv=vec2i(i32(i%W),i32(i/W));
   let zl=photoZ(uv-dx,l);let zr=photoZ(uv+dx,l);
   let zt=photoZ(uv-dx.yx,l);let zb=photoZ(uv+dx.yx,l);
   let height=select(90.,$relief,abs($relief)>.001);
   let slope=vec2f(zr-zl,zt-zb)*(.5*height*U/f32(r));
   let pocket=clamp((.25*(zl+zr+zt+zb)-photoZ(uv,l))*height*U/f32(r),0.,1.);
   let angle=$azimuth*PI/180.+2.33;
   let lamp=vec3f(cos(angle),sin(angle),.87);
   let rgb=rlLight(rlNormal(slope),lamp,pocket);
   let neutral=rlLight(vec3f(0,0,1),lamp,0.);
   let luminance=mix(vec3f(1.),sqrt(rgb/neutral),a);
   o.c*=luminance;o.w*=dot(luminance,vec3f(.299,.587,.114));
 }
 if($wave!=0){let q=o.p.xy-vec2f($cx,$cy);let l=length(q);let k=musica(tt-l/1500,0);o.p+=vec3f(q/max(l,1),.8)*k*$wave*(.5+v);}
 ${resonanceWGSL}
 if($flow!=0){o.p=corrente(o.p,.0022,$flow,tt*.15,2);}
 if($loose!=0){let a=sm($loose*1.6-h(i,20u)*.6);o.p=mix(o.p,corrente(o.p+sfera(i,21u)*160*a,.0016,340*a,tt*.2,2),a);}
 if($sparkle!=0&&h(i,22u)<.2){let b=1+$sparkle*2*h(i,23u);o.w*=b;o.o*=b;}return o;}`}
