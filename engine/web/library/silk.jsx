import { Shader, useSignal } from 'visions'
export const pure = true
export const about = 'A living background: folds of coloured cloth lit from one side, slow, with a fine grain. For titles, for interviews, behind a product.'
export const props = {
  colors: [['#0c1424', '#1d3fbb', '#ff6b3d', '#ffe3bd'], 'four colours, from the shadow to the light'], speed: [0.5, 'how fast it moves'], folds: [1.3, 'how many folds, 0.5 wide, 2.5 many'], contrast: [1, 'depth of the folds, 0 flat, 2 strong'], turn: [28, 'direction of the folds, degrees'], grain: [0.5, 'fine grain, 0-1'], seed: [1, 'another number, another cloth'], beat: [0.25, 'how much the light opens on the bass'],
}
const code = `
// height of the cloth: long folds, each with a round back and a tight valley, bent by a slow wind
float cloth(vec2 q,float T){q+=.42*vec2(sin(q.y*1.05+T*.42+seed),cos(q.x*.9-T*.36+seed*2.));q+=.13*vec2(sin(q.y*2.7-T*.53),sin(q.x*2.1+T*.47+seed));
 float a=q.x*3.3*folds+1.1*sin(q.y*.8+T*.21),f=1.-pow(abs(sin(a*.5)),1.6);float b=a*1.93+q.y*1.3-T*.25+2.;return f*.75+(1.-pow(abs(sin(b*.5)),2.2))*.3*(.55+.45*sin(q.y*1.7+T*.3));}
vec4 color(vec2 p){vec2 q=(p-.5*size)/min(size.x,size.y)*1.55;float r=radians(turn);q=mat2(cos(r),-sin(r),sin(r),cos(r))*q;float T=t*speed+seed*7.3;
 float e=.006,h=cloth(q,T);vec2 d=vec2(cloth(q+vec2(e,0),T)-cloth(q-vec2(e,0),T),cloth(q+vec2(0,e),T)-cloth(q-vec2(0,e),T))/(2.*e);vec3 n=normalize(vec3(-d*.55*contrast,1.)),L=normalize(vec3(-.7,-.35,.62));
 float light=max(dot(n,L),0.),shine=pow(max(dot(n,normalize(L+vec3(0,0,1))),0.),38.);
 // the dye changes slowly across the cloth, the light moves it up and down the scale of colours
 float dye=.5+.5*sin(q.x*.75-q.y*.55+T*.16+seed*1.7+.8*sin(q.y*.7-T*.11));float v=clamp(dye*.6+light*.44-.12+beat*light,0.,1.);
 vec3 a=lab(colors[0]),b=lab(colors[1]),c=lab(colors[2]),w=lab(colors[3]);float s=v*3.;vec3 o=s<1.?mix(a,b,smoothstep(0.,1.,s)):s<2.?mix(b,c,smoothstep(0.,1.,s-1.)):mix(c,w,smoothstep(0.,1.,s-2.));
 float dark=mix(1.,smoothstep(-.15,.8,light),.66*min(contrast,1.3));o*=dark;o.x+=.16*shine*min(contrast,1.5)*(1.-o.x);o=unlab(o);o+=(hash(gl_FragCoord.xy+floor(t*24.)*61.)-.5)*.055*grain;return vec4(o,1.);}`
export default function Silk({ colors, speed, folds, contrast, turn, grain, seed, beat }) { return <Shader code={code} set={{ colors, speed, folds, contrast, turn, grain, seed, beat: beat * useSignal('bass') * .3 }} /> }
