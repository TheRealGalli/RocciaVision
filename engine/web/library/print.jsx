import { Shader, useSignal } from 'visions'
export const pure = true
export const about = 'Two inks printed on rough paper, a little out of register, with real halftone dots. A sun and hills, bands, or only the paper.'
export const props = {
  drawing: ['sun', 'sun (a sun over hills), bands (waves across the sheet), paper (nothing printed)'], paper: ['#f1eadb', 'colour of the sheet'], first: ['#ff4b33', 'first ink'], second: ['#1f4fc4', 'second ink: where they meet they multiply'], dots: [15, 'size of the halftone, pixels in a frame 1080 wide'], shift: [7, 'how much the two plates miss each other, pixels'], speed: [1, 'how fast the drawing moves'], boil: [8, 'how many times a second the sheet changes, like a hand printed film; 0 = never'], y: [0.4, 'height of the sun'], beat: [0.08, 'how much the sun swells on the kick'],
}
const code = `
float dot2(vec2 p,float a,float amount,float s){float r=radians(a);vec2 q=mat2(cos(r),-sin(r),sin(r),cos(r))*p/s;vec2 f=fract(q)-.5;float d=length(f);float k=sqrt(clamp(amount,0.,1.)/3.14159)*1.08;k=amount>.74?mix(k,.75,(amount-.74)/.26):k;float w=1.1/(s*dpr);return smoothstep(k+w,k-w,d);}
float wave(float x,float s){return sin(x*2.1+s)*.5+sin(x*4.3+s*1.7+1.)*.24+sin(x*9.1-s*.6)*.07;}
vec4 color(vec2 p){float U=min(size.x,size.y)/1080.,k=boil>0.?floor(t*boil):0.;vec2 j=(vec2(hash(vec2(k,3.)),hash(vec2(k,9.)))-.5);float T=t*speed;
 // the sheet: long fibres, clouds, a few specks
 vec2 q=p/U+j*300.;float fibre=noise(vec2(q.x*.045+noise(q*.02)*4.,q.y*.6))*.5+noise(vec2(q.x*.7,q.y*.05+noise(q*.018)*4.))*.5,cloud=fbm(q*.0035),fine=hash(gl_FragCoord.xy+k*17.);vec3 o=paper*(1.-.05*(fibre-.5)-.07*(cloud-.45)-.045*(fine-.5));o*=1.-.22*smoothstep(.985,.995,noise(q*.14+40.));
 if(kind<1.5){vec2 a=p/U,b=p/U+vec2(shift,-shift*.6)+j*2.5;vec2 S=size/U;float A=0.,B=0.;
  if(kind<.5){vec2 c=vec2(S.x*.5,S.y*sun-30.*sin(T*.35));float R=S.x*.31*(1.+swell),d=length(a-c);float in1=smoothstep(R+.8,R-.8,d);A=in1*mix(1.,.42,smoothstep(-R*.2,R,a.y-c.y));A=max(A,.16*smoothstep(R*2.1,R*.9,d)*(1.-in1));
   for(int i=0;i<4;i++){float f=float(i),y=S.y*(sun+.13+f*.115)+S.x*.075*(1.+f*.25)*wave(b.x/S.x*(1.6+f*.4)+f*2.3+T*.05*(f+1.),f*1.9);float h=smoothstep(-1.,1.,b.y-y);float deep=clamp((b.y-y)/(S.y*.14),0.,1.);float tone=.3+.19*f;B=mix(B,mix(tone+.34,tone-.1,deep),h);float ya=S.y*(sun+.13+f*.115)+S.x*.075*(1.+f*.25)*wave(a.x/S.x*(1.6+f*.4)+f*2.3+T*.05*(f+1.),f*1.9);float ha=smoothstep(-1.,1.,a.y-ya);A=mix(A,f==1.?.5:f==3.?.62:.0,ha);}}
  else{float v=a.y/S.x+.12*wave(a.x/S.x*1.3+T*.18,T*.25),w=b.y/S.x+.12*wave(b.x/S.x*1.3+T*.18+.7,T*.25+1.);A=pow(.5+.5*sin(v*17.),1.4);B=pow(.5+.5*sin(w*17.+2.4+.8*sin(b.x/S.x*3.)),2.2);}
  float s=dots,wear1=.86+.2*noise(q*.35+9.)-.35*smoothstep(.78,.9,fbm(q*.02+7.)),wear2=.88+.18*noise(q*.4+70.)-.3*smoothstep(.76,.9,fbm(q*.022+50.));
  float cA=dot2(a,15.,A,s)*wear1,cB=dot2(b,72.,B,s)*wear2;o*=mix(vec3(1),first,cA);o*=mix(vec3(1),second,cB);}
 return vec4(o,1.);}`
export default function Print({ drawing, paper, first, second, dots, shift, speed, boil, y, beat }) { return <Shader code={code} set={{ paper, first, second, dots, shift, speed, boil, sun: y, swell: beat * useSignal('kick'), kind: { sun: 0, bands: 1, paper: 2 }[drawing] ?? 0 }} /> }
