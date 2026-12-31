import { Shader, useSignal } from 'visions'
export const pure = true
export const about = 'Drops that meet, join and separate, in flat colours with clean rings, like the light shows of the sixties cut in paper. Transparent around, or on a colour.'
export const props = {
  colors: [['#ff5a36', '#ffc7a8', '#7a1230'], 'three flat colours, from the edge to the heart'], background: ['transparent', 'colour behind'], drops: [7, 'how many, 2 to 10'], size: [1, 'size of the drops'], join: [1, 'how early they join, 0.3-2'], rings: [3, 'rings of colour, 1 to 8'], speed: [1, 'how fast they move'], spread: [1, 'how far they go from the middle'], seed: [2, 'another number, another movement'], beat: [0.12, 'how much they swell on the kick'],
}
const code = `
float field(vec2 q,float T){float s=0.;for(int i=0;i<10;i++){if(float(i)>=drops)break;float f=float(i)+seed*3.7;vec2 c=vec2(sin(T*(.31+.07*fract(f*.37))+f*2.4),cos(T*(.27+.09*fract(f*.71))+f*1.7))*.62*min(size/min(size.x,size.y),vec2(1.6))*spread*(.55+.45*sin(f*5.1));float r=(.17+.13*fract(f*.618))*scale*(1.+swell);s+=exp(-(length(q-c)-r)*(9./join));}return -log(max(s,1e-9))*join/9.;}
vec4 color(vec2 p){vec2 q=(p-.5*size)/min(size.x,size.y)*1.7;float T=t*speed;q+=.03*vec2(sin(q.y*4.+T*.8),cos(q.x*4.-T*.7));float d=field(q,T),px=1.7/min(size.x,size.y)/dpr;float in0=smoothstep(px,-px,d);float v=-d/.062*rings/3.;float n=rings,w=max(fwidth(v),1e-4);
 vec3 o=colors[0];for(int i=1;i<9;i++){if(float(i)>=n)break;vec3 c=i%3==1?colors[1]:i%3==2?colors[2]:colors[0];o=mix(o,c,smoothstep(-w,w,v-float(i)));}
 return ground.a>0.?vec4(mix(ground.rgb,o,in0),1.):vec4(o,in0);}`
const rgba = s => { if (!s || s === 'transparent') return [0, 0, 0, 0]; const m = s.replace('#', ''), f = m.length < 5 ? [...m].map(x => x + x).join('') : m; return [0, 2, 4].map(i => parseInt(f.slice(i, i + 2), 16) / 255).concat(1) }
export default function Liquid({ colors, background, drops, size, join, rings, speed, spread, seed, beat }) { return <Shader code={code} set={{ colors, ground: rgba(background), drops, scale: size, join, rings, speed, spread, seed, swell: beat * useSignal('kick') }} /> }
