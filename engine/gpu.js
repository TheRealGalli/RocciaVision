// gpu.js: the same picture, calculated by the graphics chip. Shapes come from the neutral source written by shape.js,
// light is light.js rewritten without recursion. If anything is missing or fails, studio.js uses the processor.
import{parse,emit}from'./formula.js';import{hex,bake}from'./color.js';import{build}from'./shape.js';import{makeLight}from'./light.js';import{chip}from'./decal.js'
let box=null,off=false,why='';const ready=new Map(),failed=new Set()
export const gpuState=()=>({on:!!box&&!off,name:box?.name,why})
export async function device(){if(off||process.env.VISIONS_GPU==='0')return null;if(box)return box
  try{const w=await import('webgpu');Object.assign(globalThis,w.globals);const gpu=w.create([]),ad=await gpu.requestAdapter({powerPreference:'high-performance'});if(!ad)throw new Error('no graphics chip found')
    if(ad.info?.isFallbackAdapter)throw new Error('only a software adapter');const L=ad.limits,dev=await ad.requestDevice({requiredLimits:{maxStorageBufferBindingSize:Math.min(L.maxStorageBufferBindingSize,1<<28),maxBufferSize:Math.min(L.maxBufferSize,1<<28)}});box={gpu,dev,name:[ad.info?.vendor,ad.info?.architecture].filter(Boolean).join(' ')||'gpu'};dev.lost.then(i=>{if(box?.dev===dev&&i.reason!=='destroyed'){why='lost: '+i.message;off=true;box=null;ready.clear()}});return box}catch(e){why=e.message;off=true;return null}}
export function closeGpu(){for(const r of ready.values())r.free();ready.clear();if(box){const d=box.dev;box=null;d.destroy()}}
// ---- neutral source -> WGSL. "c?a:b" becomes select(b,a,c)
export function choices(s){let i=0
  const seg=stop=>{let o='',c=null;for(;i<s.length;){const h=s[i];if(stop.includes(h))break;if(h==='('){i++;o+='(';for(;;){o+=seg('),');if(s[i]===','){o+=',';i++;continue}break}if(s[i]!==')')throw new Error('brackets');i++;o+=')';continue}
      if(h==='?'){i++;const m=/^(\s*(?:V \w+=|return ?|\w+[-+*]?=(?!=))?)([\s\S]*)$/.exec(o),a=seg(':');i++;const b=seg(stop);return`${m[1]}select(${b},${a},${m[2]})`}
      o+=h;i++}return o}
  let out='';while(i<s.length){out+=seg(';{}');if(i<s.length)out+=s[i++]}return out}
const wgsl=s=>choices(s).replace(/fn (\w+)\(([^)]*)\)/g,(_,n,a)=>`fn ${n}(${a.split(',').map(p=>p+':f32').join(',')})->f32`).replace(/\bV (\w+)=/g,'var $1=').replace(/\bpow\(/g,'pow_(')
const num=v=>{const s=String(v);return/[.e]/.test(s)?(s.includes('e')&&!s.includes('.')?s.replace('e','.0e'):s):s+'.0'},v3=c=>`vec3f(${c.map(num)})`
const BASE=`
struct Cam{p:vec4f,f:vec4f,r:vec4f,u:vec4f,reg:vec4f,g:vec4f,s:vec4i,q:vec4i}
@group(0)@binding(0) var<uniform> C:Cam;
@group(0)@binding(1) var<storage,read> P:array<f32>;
@group(0)@binding(2) var<storage,read> GD:array<f32>;
@group(0)@binding(3) var<storage,read> PT:array<i32>;
@group(0)@binding(4) var<storage,read> LIST:array<u32>;
@group(0)@binding(5) var<storage,read_write> OUT:array<vec4f>;
@group(0)@binding(6) var<storage,read> TX:array<u32>;
fn mod_(a:f32,b:f32)->f32{return a-b*floor(a/b);}
fn atan2_(y:f32,x:f32)->f32{if(x==0.0&&y==0.0){return 0.0;}return atan2(y,x);}
fn fract_(a:f32)->f32{return a-floor(a);}
fn clamp_(x:f32,a:f32,b:f32)->f32{return select(select(x,b,x>b),a,x<a);}
fn mix_(a:f32,b:f32,k:f32)->f32{return a+(b-a)*k;}
fn step_(a:f32,x:f32)->f32{return select(1.0,0.0,x<a);}
fn smooth_(a:f32,b:f32,v:f32)->f32{let x=clamp((v-a)/(b-a),0.0,1.0);return x*x*(3.0-2.0*x);}
fn pulse_(x:f32,w:f32)->f32{return exp(-x*x/(w*w));}
fn tri_(x:f32)->f32{return abs(x-floor(x)-0.5)*2.0;}
fn round_(x:f32)->f32{return floor(x+0.5);}
fn sign_(x:f32)->f32{return sign(x);}
fn pow_(a:f32,b:f32)->f32{if(a>0.0){return pow(a,b);}if(a==0.0){return select(0.0,1.0,b==0.0);}let r=pow(-a,b);return select(r,-r,abs(b-2.0*floor(b*0.5)-1.0)<0.001);}
fn hash3(x:f32,y:f32,z:f32)->f32{var h=i32(floor(x*1013.0))*374761393+i32(floor(y*1013.0))*668265263+i32(floor(z*1013.0))*1274126177;h=(h^i32(u32(h)>>13u))*1274126177;return f32(u32(h)^(u32(h)>>16u))/4294967296.0;}
fn gr_(h0:i32,x:f32,y:f32,z:f32)->f32{let h=h0&15;let u=select(y,x,h<8);let v=select(select(z,x,h==12||h==14),y,h<4);return select(u,-u,(h&1)!=0)+select(v,-v,(h&2)!=0);}
fn noise3(a0:f32,b0:f32,c0:f32)->f32{let f=floor(vec3f(a0,b0,c0));let I=vec3i(f)&vec3i(255);let p=vec3f(a0,b0,c0)-f;let w=p*p*p*(p*(p*6.0-15.0)+10.0);let a=PT[I.x]+I.y;let b=PT[(I.x+1)&255]+I.y;let q=I.z;let q1=(I.z+1)&255;let aa=PT[a&255];let ab=PT[(a+1)&255];let ba=PT[b&255];let bb=PT[(b+1)&255];
return mix(mix(mix(gr_(PT[aa+q],p.x,p.y,p.z),gr_(PT[ba+q],p.x-1.0,p.y,p.z),w.x),mix(gr_(PT[ab+q],p.x,p.y-1.0,p.z),gr_(PT[bb+q],p.x-1.0,p.y-1.0,p.z),w.x),w.y),mix(mix(gr_(PT[aa+q1],p.x,p.y,p.z-1.0),gr_(PT[ba+q1],p.x-1.0,p.y,p.z-1.0),w.x),mix(gr_(PT[ab+q1],p.x,p.y-1.0,p.z-1.0),gr_(PT[bb+q1],p.x-1.0,p.y-1.0,p.z-1.0),w.x),w.y),w.z);}
fn fbm3(a:f32,b:f32,c:f32,o:i32)->f32{var x=a;var y=b;var z=c;var s=0.0;var k=0.5;for(var i=0;i<o;i++){s+=k*noise3(x,y,z);let X=0.8*x+0.6*y;let Y=-0.6*x+0.8*y;x=X*2.03+17.1;y=(0.8*Y+0.6*z)*2.03+9.2;z=(-0.6*Y+0.8*z)*2.03+4.7;k*=0.5;}return s;}
fn ridge3(a:f32,b:f32,c:f32,o:i32)->f32{var x=a;var y=b;var z=c;var s=0.0;var k=0.5;var w=1.0;for(var i=0;i<o;i++){var n=1.0-abs(noise3(x,y,z));n*=n;s+=k*n*w;w=min(1.0,n*1.6);let X=0.8*x+0.6*y;let Y=-0.6*x+0.8*y;x=X*2.05+13.7;y=Y*2.05+5.3;z=z*2.05+7.9;k*=0.5;}return s;}
fn near_(x:f32,y:f32,z:f32)->vec2f{let f=floor(vec3f(x,y,z));let I=vec3i(f);let r=vec3f(x,y,z)-f;var a=9.0;var b=9.0;for(var k=-1;k<2;k++){for(var j=-1;j<2;j++){for(var i=-1;i<2;i++){let p=PT[(PT[(PT[(I.x+i)&255]+I.y+j)&255]+I.z+k)&255];let e=vec3f(f32(i),f32(j),f32(k))+vec3f(GD[NV+p],GD[NV+p+71],GD[NV+p+149])*0.42+0.5-r;let d=dot(e,e);if(d<a){b=a;a=d;}else if(d<b){b=d;}}}}return vec2f(sqrt(a),sqrt(b));}
fn dots3(x:f32,y:f32,z:f32)->f32{return near_(x,y,z).x;}
fn cells3(x:f32,y:f32,z:f32)->f32{let q=near_(x,y,z);return q.y-q.x;}
fn soft9(o:i32,W:i32,w:f32,h:f32,u:f32,v:f32,lim:bool)->f32{var I=floor(u+0.5);var J=floor(v+0.5);if(lim){I=clamp(I,1.0,w-2.0);J=clamp(J,1.0,h-2.0);}let e=u-I;let f=v-J;let X=vec3f(0.5*(0.5-e)*(0.5-e),0.75-e*e,0.5*(0.5+e)*(0.5+e));let q=o+i32(J)*W+i32(I);return dot(vec3f(GD[q-W-1],GD[q-W],GD[q-W+1]),X)*0.5*(0.5-f)*(0.5-f)+dot(vec3f(GD[q-1],GD[q],GD[q+1]),X)*(0.75-f*f)+dot(vec3f(GD[q+W-1],GD[q+W],GD[q+W+1]),X)*0.5*(0.5+f)*(0.5+f);}
fn field_(k:f32,x:f32,y:f32)->f32{let m=i32(k)*8;let s=GD[m+4];return soft9(i32(GD[m+5]),i32(GD[m]),GD[m],GD[m+1],(x-GD[m+2])*s,(y-GD[m+3])*s,true);}
fn grid_(k:f32,x:f32,y:f32)->f32{let m=i32(k)*8;let w=GD[m];let h=GD[m+1];let s=GD[m+4];let of0=i32(GD[m+5]);let W=i32(w);var u=(x-GD[m+2])*s;var v=(y-GD[m+3])*s;var o=0.0;if(u<0.0){o+=u*u;u=0.0;}else if(u>w-1.001){let q=u-w+1.001;o+=q*q;u=w-1.001;}if(v<0.0){o+=v*v;v=0.0;}else if(v>h-1.001){let q=v-h+1.001;o+=q*q;v=h-1.001;}
let i=min(i32(u),W-2);let j=min(i32(v),i32(h)-2);let p=of0+j*W+i;let a=u-f32(i);let b=v-f32(j);var d=mix(mix(GD[p],GD[p+1],a),mix(GD[p+W],GD[p+W+1],a),b);if(abs(d*s)<3.0){d=soft9(of0,W,w,h,u,v,true);}if(o>0.0){return sqrt(o)/s+max(d,0.0);}return d;}
fn ramp_(o:i32,lo:f32,hi:f32,v:f32)->vec3f{let p=clamp((v-lo)/(hi-lo)*256.0,0.0,255.999);let i=i32(p);let f=p-f32(i);let q=o+i*3;return vec3f(GD[q],GD[q+1],GD[q+2])*(1.0-f)+vec3f(GD[q+3],GD[q+4],GD[q+5])*f;}
`
// ---- one program per scene
function program(scene,B,L){
  const S=B.source,now=L.now(),nB=B.count,data=[],push=a=>{let n=0;for(const d of data)n+=d.length;data.push(a);return n},meta=new Float32Array(Math.max(1,S.grids.length)*8);push(meta)
  S.grids.forEach((g,k)=>{const o=push(g.data);meta.set([g.w,g.h,g.x0,g.y0,g.s,o],k*8);if(o+g.data.length>16e6)throw new Error('drawings too large for the graphics chip')})
  const names=B.names,pt=noiseTables(),NV=push(pt.PV),slot=Object.fromEntries(names.map((n,k)=>[n,`P[${k}]`])),F=(v,m)=>typeof v==='number'?num(v):choices(emit(parse(String(v)),m)).replace(/\bpow\(/g,'pow_('),SP={x:'p.x',y:'p.y',z:'p.z',...slot},MP={...SP,nx:'n.x',ny:'n.y',nz:'n.z'}
  const col=(c,m)=>{if(c&&typeof c==='object'&&!Array.isArray(c)){if(c.stops||c.mix){const st=c.stops||c.mix.map((v,i)=>[i/(c.mix.length-1||1),v]),{lo,hi,T}=bake(st,'color'),o=push(T);return`(ramp_(${o},${num(lo)},${num(hi===lo?lo+1:hi)},${F(c.by,m)})*(${c.gain===undefined?'1.0':F(c.gain,m)}))`}if(c.add)return`(${c.add.map(e=>col(e,m)).join('+')})`;return`(${v3(hex(c.color))}*(${F(c.gain??1,m)}))`}return v3(hex(c))}
  const D=now.defs.length?now.defs:[{}],sky=!!scene.sky,fog=scene.fog,glass=D.some(d=>d.glass),bump=D.some(d=>d.bump!==undefined),bs=q=>`len3(x-P[${S.b0+q*4}],y-P[${S.b0+q*4+1}],z-P[${S.b0+q*4+2}])-P[${S.b0+q*4+3}]`,all=[...Array(nB).keys()],maxB=now.maxB,deep=maxB+3
  const inks=B.prints.length?chip(B):null
  if(maxB>8)throw new Error('too many bounces for the graphics chip')
  const code=`const NV:i32=${NV};const FAR:f32=${num(now.far)};const MAXB:i32=${maxB};${BASE}${wgsl(S.help)}
${S.body.map(wgsl).join('\n')}
fn map(x:f32,y:f32,z:f32)->f32{var d=1.0e9;${all.map(q=>`if(${bs(q)}<d){d=min(d,obj${q}(x,y,z));}`).join('\n')}return d;}
fn mapF(x:f32,y:f32,z:f32)->f32{var d=1.0e9;var b=0.0;${all.map(q=>`b=${bs(q)};if(b<d){if(b>P[${S.b0+q*4+3}]*0.3){d=min(d,b+0.0001);}else{d=min(d,obj${q}(x,y,z));}}`).join('\n')}return d;}
fn who(x:f32,y:f32,z:f32)->vec2f{var best=1.0e9;var h=vec2f(-1.0,0.0);${S.body2.map(({q,o,d,m})=>`if(${bs(q)}<best){${wgsl(o)}if(${d}<best){best=${d};h=vec2f(${q}.0,${m});}}`).join('\n')}return h;}
struct Mat{c:vec3f,rough:f32,metal:f32,coat:f32,sheen:f32,soft:f32,emit:f32,glass:f32,ior:f32,dens:f32}
fn mat(k:i32,p:vec3f,n:vec3f)->Mat{switch(k){${D.map((d,k)=>`${k===D.length-1?'default':`case ${k}`}:{return Mat(${[col(d.color??'#b9b4aa',MP),...[d.rough??.5,d.metal??0,d.coat??0,d.sheen??0,d.soft??0,d.emit??0].map(v=>F(v,MP)),d.glass?'1.0':'0.0',num(d.ior??1.5),num(d.density??1)].join(',')});}`).join('\n')}}}
${inks?inks.wgsl(wgsl):''}
${bump?`fn bumpy(k:i32)->bool{switch(k){${D.map((d,k)=>d.bump!==undefined?`case ${k}:{return true;}`:'').join('')}default:{return false;}}}
fn bump(k:i32,p:vec3f,n:vec3f)->f32{switch(k){${D.map((d,k)=>d.bump!==undefined?`case ${k}:{return ${F(d.bump,MP)};}`:'').join('')}default:{return 0.0;}}}`:''}
fn sky(p:vec3f)->vec3f{return ${sky?col(scene.sky,SP):'vec3f(0.0)'};}
const aT=${v3(now.aT)};const aS=${v3(now.aS)};const aB=${v3(now.aB)};
fn ambient(b:f32)->vec3f{let k=b*0.5+0.5;return select(mix(aB,aS,k*2.0),mix(aS,aT,k*2.0-1.0),k>0.5)*C.g.y;}
fn SS(x:f32)->f32{let q=clamp(x,-1.0,1.0);return 0.5+q*(0.75-0.25*q*q);}
// lamps: ${now.E.length}, each 6 vec4 at the end of P
fn lv(l:i32,k:i32)->vec4f{let q=${B.slots}+l*24+k*4;return vec4f(P[q],P[q+1],P[q+2],P[q+3]);}
fn env(o:vec3f,d:vec3f,ro:f32)->vec3f{var c=ambient(d.y);${sky&&scene.skyLights!==false?`if(ro<0.5){c=mix(sky(d),c,min(1.0,ro*2.0));}`:''}
for(var l=0;l<${now.E.length};l++){let pw=lv(l,0);let nh=lv(l,1);let ux=lv(l,2);let vx=lv(l,3);if(vx.w<0.5){continue;}let e0=pw.xyz-o;let pn=dot(e0,nh.xyz);let dn=dot(d,nh.xyz);if(dn==0.0){continue;}let t=pn/dn;if(!(t>0.0)||(dn>=0.0&&pn<0.0)){continue;}let e=d*t-e0;let u=dot(e,ux.xyz);let v=dot(e,vx.xyz);let s=t*(ro*ro*1.5+0.012);let f=(SS((pw.w-u)/s)+SS((pw.w+u)/s)-1.0)*(SS((nh.w-v)/s)+SS((nh.w+v)/s)-1.0);if(f>0.0){let uu=min(1.0,u*u/(pw.w*pw.w));let vv=min(1.0,v*v/(nh.w*nh.w));let cc=lv(l,4);c+=cc.xyz*f*(1.0-0.25*min(1.0,uu+vv))*(1.0-cc.w*(1.0-(1.0-uu)*(1.0-vv)));}}
${now.sun?`let sd=lv(${now.E.length},0);let k=dot(d,sd.xyz);if(k>0.0){let s=sd.w+ro*ro*0.9+0.004;let an=acos(min(1.0,k));c+=lv(${now.E.length},1).xyz*exp(-an*an/(s*s))*min(60.0,0.016/(s*s))*3.0;}`:''}return c;}
fn march(o:vec3f,d:vec3f,tm:f32,t0:f32)->f32{var t=t0;var pr=0.0;var om=1.25;var st=0.0;for(var i=0;i<220;i++){let q=o+d*t;let e=mapF(q.x,q.y,q.z);if(om>1.0&&e+pr<st){t+=st/om-st;om=1.0;st=0.0;pr=0.0;continue;}if(e<0.00035*(t+0.6)){return t;}pr=e;st=e*om;t+=st;if(t>tm){return -1.0;}}return select(-1.0,t,t<tm&&pr<0.02*(t+0.5));}
fn shade(o:vec3f,d:vec3f,tm:f32,k:f32)->f32{var t=0.02;var r=1.0;var p=1.0e9;for(var i=0;i<64;i++){let w=o+d*t;let e=map(w.x,w.y,w.z);if(e<0.0004){return 0.0;}var q=k*e/t;if(e<1.9*p){let y=e*e/(2.0*p);q=k*sqrt(max(0.0,e*e-y*y))/max(0.0001,t-y);}r=min(r,q);p=e;t+=max(0.008,min(e*0.9,0.7));if(t>tm){break;}}if(r<=0.0){return 0.0;}return r*r*(3.0-2.0*r);}
fn normal(p:vec3f,e:f32)->vec3f{var n=vec3f(0.0);for(var i=0;i<4;i++){let s=vec3f(select(-1.0,1.0,i==0||i==3),select(-1.0,1.0,i>=2),select(-1.0,1.0,(i&1)==1));let q=p+s*e;n+=s*map(q.x,q.y,q.z);}let l=length(n);return select(vec3f(0.0,1.0,0.0),n/l,l>0.0);}
${fog?`fn mist(o:vec3f,d:vec3f,t:f32)->vec4f{let tt=max(0.0,t-${num(fog.from??0)});var f=0.0;${fog.height===undefined?'f=1.0-exp(-C.g.z*tt);':`let k=${num(1/fog.height)};let q=d.y*k;f=1.0-exp(-C.g.z*exp(-o.y*k)*select((1.0-exp(-tt*q))/q,tt,abs(q)<0.0001));`}let p=o+d*t;return vec4f(${col(fog.color??'#000000',SP)},clamp(f,0.0,1.0));}`:''}
// what still has to be looked at: direct rays (kind 0) and reflections (kind 1)
struct Todo{o:vec3f,t0:f32,d:vec3f,tm:f32,w:vec3f,ro:f32,wc:vec3f,oc:f32,depth:i32,kind:i32}
var<private> stk:array<Todo,${deep+3}>;var<private> sp:i32;var<private> hit:vec4f;var<private> hitn:vec3f;
fn look(o0:vec3f,d0:vec3f)->vec3f{var col=vec3f(0.0);sp=1;stk[0]=Todo(o0,0.0,d0,FAR,vec3f(1.0),0.0,vec3f(0.0),1.0,0,0);
for(var guard=0;guard<${2**Math.min(8,maxB+2)+2};guard++){if(sp<=0){break;}sp--;let it=stk[sp];let d=it.d;let t=march(it.o,d,it.tm,it.t0);var w=it.w;
if(it.depth==0){hit=vec4f(t,-1.0,0.0,0.0);hitn=vec3f(0.0);}
if(t<0.0){if(it.kind==1){col+=w*env(it.o,d,it.ro);if(any(it.wc>vec3f(0.0))){col+=it.wc*env(it.o,d,0.05);}}else{${sky?'col+=w*sky(d);':fog?'let m=mist(it.o,d,FAR);col+=w*m.xyz*m.w;':''}}continue;}
if(it.kind==1){w+=it.wc;if(it.ro>=0.25){let k=(it.ro-0.25)/0.35;col+=w*k*it.oc*env(it.o,d,it.ro);w*=1.0-k;}}
let X=it.o+d*t;let h=who(X.x,X.y,X.z);let mi=i32(h.y);let e=max(0.0004,0.0005*t);var n=normal(X,e);
${bump?`if(bumpy(mi)){let s=max(0.002,0.0009*t);let h0=bump(mi,X,n);let g=(vec3f(bump(mi,X+vec3f(s,0.0,0.0),n),bump(mi,X+vec3f(0.0,s,0.0),n),bump(mi,X+vec3f(0.0,0.0,s),n))-h0)/s;n=normalize(n-g+dot(g,n)*n);}`:''}
if(it.depth==0){hit=vec4f(t,h.x,h.y,0.0);hitn=n;}
let nv=max(0.001,-dot(d,n));${inks?'let M=printed(mi,mat(mi,X,n),X,n,t*C.p.w*C.g.w/max(0.25,nv));':'let M=mat(mi,X,n);'}let ro=clamp(M.rough,0.02,1.0);let R=d+2.0*nv*n;
${fog?'let fg=mist(it.o,d,t);col+=w*fg.w*fg.xyz;w*=1.0-fg.w;':''}
${glass?`if(M.glass>0.5){let f0=pow((M.ior-1.0)/(M.ior+1.0),2.0);let F=f0+(1.0-f0)*pow(1.0-nv,5.0);let ro1=X+n*0.004;if(it.depth<MAXB&&ro<0.6){stk[sp]=Todo(ro1,0.02,R,select(FAR,min(FAR,6.0),ro>0.3),w*F,ro,vec3f(0.0),1.0,it.depth+1,1);sp++;}else{col+=w*F*env(ro1,R,ro);}
let eta=1.0/M.ior;let k=1.0-eta*eta*(1.0-nv*nv);var D=eta*d+(eta*nv-sqrt(k))*n;var p=X-n*0.006;var L=0.0;var done=false;
for(var i=0;i<5;i++){var s=0.0;for(var j=0;j<90;j++){let q=p+D*s;let g=-map(q.x,q.y,q.z);if(g<0.0006){break;}s+=max(0.0015,g*0.95);if(s>12.0){break;}}L+=s;p+=D*s;let m=-normal(p,0.0008);let cv=max(0.001,-dot(D,m));let kk=1.0-M.ior*M.ior*(1.0-cv*cv);if(kk>0.0){let E=M.ior*D+(M.ior*cv-sqrt(kk))*m;let wg=w*(1.0-F)*pow(max(vec3f(0.001),M.c),vec3f(L*M.dens));if(it.depth<MAXB+1){stk[sp]=Todo(p-m*0.006,0.0,E,FAR,wg,0.0,vec3f(0.0),1.0,it.depth+1,0);sp++;}else{col+=wg*env(p,E,ro);}done=true;break;}D+=2.0*cv*m;p+=m*0.006;}
if(!done){col+=w*(1.0-F)*pow(max(vec3f(0.001),M.c),vec3f(L*M.dens))*env(p,D,ro);}continue;}`:''}
if(t>FAR*0.55){let k=max(0.0,1.0-(t-FAR*0.55)/(FAR*0.45));${sky?'col+=w*(1.0-k)*sky(d);':''}w*=k;}
var ao=0.0;var aw=1.0;var sm=0.0;for(var i=1;i<=5;i++){let s=0.012+0.11*f32(i*i)*0.2*(1.0+t*0.02);let q=X+n*s;ao+=max(0.0,s-map(q.x,q.y,q.z))*aw;sm+=s*aw;aw*=0.72;}ao=max(0.0,1.0-1.15*ao/sm);ao=ao*ao*(1.6-0.6*ao);
var li=ambient(n.y)*ao;let so=M.soft;let so3=vec3f(0.0,0.12,0.2)*so;let S=X+n*e*4.0;
for(var l=0;l<${now.E.length+(now.sun?1:0)};l++){var ld:vec3f;var f=0.0;var sk=6.0;var td=FAR;var dark=true;var c:vec3f;var isun=false;
if(l<${now.E.length}){let pw=lv(l,0);let nh=lv(l,1);let cc=lv(l,4);let x5=lv(l,5);ld=pw.xyz-X;let d2=dot(ld,ld);let q=sqrt(d2);ld/=q;let cl=-dot(ld,nh.xyz);if(cl<=0.0){continue;}let wr=min(0.35,x5.y/q*0.35)+so*0.45;var nl=(dot(n,ld)+wr)/(1.0+wr);if(nl<=0.0){continue;}if(nl<0.2){nl*=nl/0.2*0.5+0.5;}f=nl*cl*x5.x/(3.14159265*d2+x5.x);c=cc.xyz;dark=x5.z>0.5;td=q-0.05;sk=max(1.6,2.2*q/x5.y);}
else{let sd=lv(l,0);ld=sd.xyz;f=(dot(n,ld)+so*0.4)/(1.0+so*0.4);if(f<=0.0){continue;}c=lv(l,1).xyz;sk=max(6.0,1.0/(sd.w*1.6));isun=true;}
var s=1.0;if(dark){s=shade(S,ld,td,sk);}li+=c*f*s*select(1.0-so3*(1.0-s),vec3f(1.0),isun);}
let di=1.0-M.metal;let f5=pow(1.0-nv,5.0)*(1.0-ro*0.6);var o=M.c*li*di;if(M.sheen!=0.0){o+=(M.c*0.6+0.03)*li*M.sheen*pow(1.0-nv,3.0)*2.0;}
let F0=0.04*di;let co=M.coat;let kc=select(0.0,co*(0.04+0.96*pow(1.0-nv,5.0)),co>0.0);let oc=clamp(pow(nv+ao,ro*ro*1.5+0.4)-1.0+ao,0.0,1.0);let sp3=F0+M.c*M.metal;let fr=(sp3+(1.0-sp3)*f5)*(1.0-kc);
col+=w*(o*(1.0-kc)+M.c*M.emit);let can=it.depth<MAXB;let both=can&&ro<0.12&&kc>0.0;
if(can&&ro<0.6){stk[sp]=Todo(S,0.02,R,select(FAR,min(FAR,6.0),ro>0.3),w*fr,ro,select(vec3f(0.0),w*kc,both),oc,it.depth+1,1);sp++;}else{col+=w*fr*env(S,R,ro)*oc;}
if(kc>0.0&&!both){if(can){stk[sp]=Todo(S,0.02,R,FAR,w*kc,0.05,vec3f(0.0),ao,it.depth+1,1);sp++;}else{col+=w*kc*env(S,R,0.05)*ao;}}
}return col;}
fn tone(c0:vec3f)->vec3f{var c=c0*C.g.x;let x=min(c.x,min(c.y,c.z));c-=select(0.04,x-6.25*x*x,x<0.08);let p=max(c.x,max(c.y,c.z));if(p>0.76){let n=1.0-0.0576/(p+0.24-0.76);let q=1.0-1.0/(0.15*(p-n)+1.0);c=c*(n/p)*(1.0-q)+n*q;}return max(c,vec3f(0.0));}
fn ih(x:i32,y:i32,k:i32)->f32{var h=x*374761393+y*668265263+k*1274126177;h=(h^i32(u32(h)>>13u))*1274126177;return f32(u32(h)^(u32(h)>>16u))/4294967296.0;}
fn pixel(px:f32,py:f32,l1:f32,l2:f32)->vec3f{let X=(px-C.reg.z*0.5)*C.p.w;let Y=(C.reg.w*0.5-py)*C.p.w;var d=C.f.xyz+C.r.xyz*X+C.u.xyz*Y;var o=C.p.xyz;if(C.f.w>0.0){let m=C.f.w*sqrt(l1);let h=l2*6.283185307;let e=C.r.xyz*(m*cos(h))+C.u.xyz*(m*sin(h));d=d*C.r.w-e;o+=e;}return look(o,normalize(d));}
// q: start, count, samples, mode(0 picture, 1 extra samples from LIST)   s: cols, rows
@compute @workgroup_size(32) fn main(@builtin(global_invocation_id) id:vec3u){let g=i32(id.x);if(g>=C.q.y){return;}var i=C.q.x+g;if(C.q.w==1){i=i32(LIST[i]);}let x=i%C.s.x;let y=i/C.s.x;let sx=C.g.w;let sy=C.u.w;let n=C.q.z;var c=vec3f(0.0);var cv=0.0;
for(var k=0;k<n;k++){var j=vec2f(0.5);var l=vec2f(0.0);let kf=f32(k);let nf=f32(n);if(C.q.w==1){j=vec2f((kf+0.5)/nf,fract(kf*0.618034+0.31));}else if(n>1){j=vec2f(fract((kf+ih(x,y,1))/nf),fract(kf*0.618034+ih(x,y,2)));l=vec2f((kf+ih(x,y,3))/nf,fract(kf*0.7548777+ih(x,y,4)));}c+=tone(look2(f32(x)+j.x,f32(y)+j.y,sx,sy,l));if(hit.y>=0.0){cv+=1.0;}}
OUT[g*2]=vec4f(c/f32(n),select(hit.x,cv/f32(n),C.q.w==1));OUT[g*2+1]=vec4f(hitn,(hit.y+1.0)*4096.0+hit.z);}
fn look2(x:f32,y:f32,sx:f32,sy:f32,l:vec2f)->vec3f{return pixel(C.reg.x+x*sx,C.reg.y+y*sy,l.x,l.y);}`
  let n=0;for(const d of data)n+=d.length;const G=new Float32Array(n);n=0;for(const d of data){G.set(d,n);n+=d.length}return{code,G,PT:pt.PT,TX:inks?.data||new Uint32Array(4)}}
let tables=null
function noiseTables(){if(tables)return tables;const PT=new Int32Array(512),PV=new Float32Array(512);let s=1539249;const r=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296},p=[...Array(256).keys()];for(let i=255;i>0;i--){const j=Math.floor(r()*(i+1));[p[i],p[j]]=[p[j],p[i]]}for(let i=0;i<512;i++)PT[i]=p[i&255];for(let i=0;i<256;i++)PV[i]=PV[i+256]=r()*2-1;return tables={PT,PV}}
const layout=dev=>box.lay??=dev.createBindGroupLayout({entries:['uniform','read-only-storage','read-only-storage','read-only-storage','read-only-storage','storage','read-only-storage'].map((type,binding)=>({binding,visibility:GPUShaderStage.COMPUTE,buffer:{type}}))})
const CH=1<<16 // the largest piece of work sent at once
async function prepare(scene,key,{base,signals}){if(ready.has(key)){const r=ready.get(key);ready.delete(key);ready.set(key,r);return r}
  const {dev}=box,B=await build(scene,{base,signals}),L=makeLight(scene,B),pr=program(scene,B,L),U=GPUBufferUsage,buf=(size,usage)=>dev.createBuffer({size:Math.max(16,Math.ceil(size/4)*4),usage}),put=(d)=>{const b=buf(d.byteLength,U.STORAGE|U.COPY_DST);dev.queue.writeBuffer(b,0,d);return b}
  dev.pushErrorScope('validation');const module=dev.createShaderModule({code:pr.code}),info=await module.getCompilationInfo(),bad=info.messages.filter(m=>m.type==='error');let pipe=null,err=null
  if(!bad.length)try{pipe=await dev.createComputePipelineAsync({layout:dev.createPipelineLayout({bindGroupLayouts:[layout(dev)]}),compute:{module,entryPoint:'main'}})}catch(e){err=e.message}const v=await dev.popErrorScope();if(bad.length||err||v||!pipe){const e=new Error(bad.length?`line ${bad[0].lineNum}: ${bad[0].message}`:err||v?.message||'no pipeline');e.code_=pr.code;throw e}
  const cam=buf(128,U.UNIFORM|U.COPY_DST),pb=buf((B.slots+(L.now().E.length+1)*24)*4,U.STORAGE|U.COPY_DST),gd=put(pr.G),pt=put(pr.PT),tx=put(pr.TX),out=buf(CH*32,U.STORAGE|U.COPY_SRC),back=[0,1].map(()=>buf(CH*32,U.MAP_READ|U.COPY_DST)),r={B,L,pipe,cam,pb,gd,pt,tx,out,back,exposure:scene.exposure??1,rate:0,free(){for(const b of [cam,pb,gd,pt,tx,out,...back])b.destroy()}}
  ready.set(key,r);if(ready.size>4){const k=ready.keys().next().value;ready.get(k).free();ready.delete(k)}return r}
// same result as studio.paint before glow, or null when the processor must do it
export async function paintGpu(scene,key,{cols,rows,time,region,aa,samples,base,signals,onProgress,edges}){if(failed.has(key)||!await device())return null
  let r;try{r=await prepare(scene,key,{base,signals})}catch(e){failed.add(key);why=e.message;if(process.env.VISIONS_GPU==='debug')throw e;return null}
  // any complaint of the chip cancels the picture: better slow than wrong
  try{const {dev}=box,{B,L}=r;for(const k of ['validation','out-of-memory','internal'])dev.pushErrorScope(k);const verdict=async()=>{for(let k=0;k<3;k++){const e=await dev.popErrorScope();if(e)throw new Error(e.message.slice(0,300))}};B.set(time);L.frame();const N=L.now(),c=L.cam,PV=new Float32Array(B.slots+(N.E.length+1)*24);PV.set(B.P);N.E.forEach((l,i)=>PV.set([...l.p,l.w,...l.n,l.h,...l.u,0,...l.v,l.seen?1:0,...l.c,l.fade,l.A,l.R,l.shadow?1:0,0],B.slots+i*24));if(N.sun)PV.set([...N.sun.D,N.sun.s,...N.sun.C,0],B.slots+N.E.length*24);dev.queue.writeBuffer(r.pb,0,PV)
    const n=cols*rows,color=new Float32Array(n*3),info=new Float32Array(n*6),cover=new Float32Array(n),lens=c.ap>0,U=new ArrayBuffer(128),f=new Float32Array(U),I=new Int32Array(U),sx=region[2]/cols,sy=region[3]/rows;f.set([...c.p,c.k,...c.f,c.ap,...c.r,c.fo,...c.u,sy,region[0],region[1],L.W,L.H,r.exposure,N.a1,N.fd,sx]);I.set([cols,rows,0,0],24)
    let empty=dev.createBuffer({size:16,usage:GPUBufferUsage.STORAGE})
    async function run(total,ns,mode,list,take,tick){const bind=dev.createBindGroup({layout:layout(dev),entries:[r.cam,r.pb,r.gd,r.pt,list,r.out,r.tx].map((buffer,binding)=>({binding,resource:{buffer}}))});let at=0;while(at<total){const want=r.rate?Math.floor(35*r.rate/ns):Math.floor(4096/ns)*4,m=Math.min(total-at,CH,Math.max(256,want));I.set([at,m,ns,mode],28);dev.queue.writeBuffer(r.cam,0,U);const t0=performance.now(),e=dev.createCommandEncoder(),q=e.beginComputePass();q.setPipeline(r.pipe);q.setBindGroup(0,bind);q.dispatchWorkgroups(Math.ceil(m/32));q.end();e.copyBufferToBuffer(r.out,0,r.back[0],0,m*32);dev.queue.submit([e.finish()]);await r.back[0].mapAsync(GPUMapMode.READ,0,m*32);const O=new Float32Array(r.back[0].getMappedRange(0,m*32));take(O,at,m);r.back[0].unmap();const v=m*ns/(performance.now()-t0);r.rate=r.rate?Math.min(r.rate*2,(r.rate+v)/2):v;at+=m;tick?.(at/total)}}
    await run(n,lens?samples:1,0,empty,(O,at,m)=>{for(let k=0;k<m;k++){const p=(at+k)*3,q=(at+k)*6,o=k*8,z=O[o+7],ob=Math.floor(z/4096);color[p]=O[o];color[p+1]=O[o+1];color[p+2]=O[o+2];info[q]=O[o+3];info[q+1]=ob-1;cover[at+k]=ob>0?1:0;info[q+2]=O[o+4];info[q+3]=O[o+5];info[q+4]=O[o+6];info[q+5]=z-ob*4096}},onProgress&&(v=>onProgress(v*.6)))
    if(aa&&!lens){const list=edges(color,info,cols,rows);if(list.length){const lb=dev.createBuffer({size:list.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});dev.queue.writeBuffer(lb,0,list);await run(list.length,aa,1,lb,(O,at,m)=>{for(let k=0;k<m;k++){const p=list[at+k]*3,o=k*8;cover[p/3]=(cover[p/3]+O[o+3]*aa)/(aa+1);for(let j=0;j<3;j++)color[p+j]=(color[p+j]+O[o+j]*aa)/(aa+1)}},onProgress&&(v=>onProgress(.6+v*.4)));lb.destroy()}}
    empty.destroy();await verdict();for(let k=0;k<color.length;k+=997)if(!Number.isFinite(color[k]))throw new Error('not a number in the picture');return{color,info,cover}}catch(e){why=e.message;failed.add(key);if(process.env.VISIONS_GPU==='debug')throw e;return null}}
