// formula.js: safe maths expressions. A string like "0.2*sin(3*x+t)" becomes a tree, then JS or GLSL source.
// Nothing outside this grammar can run: no property access, no assignment, no unknown names.
const own=o=>Object.assign(Object.create(null),o) // no inherited names: "constructor" is not a function here
const FUN=own({sin:1,cos:1,tan:1,asin:1,acos:1,atan:1,atan2:2,abs:1,min:-2,max:-2,pow:2,sqrt:1,exp:1,log:1,floor:1,ceil:1,round:1,fract:1,mod:2,sign:1,clamp:3,mix:3,step:2,smooth:3,length:-2,noise:-2,fbm:-3,ridge:-3,cells:-2,dots:-2,hash:-1,pulse:2,tri:1})
const CONST=own({pi:Math.PI,tau:Math.PI*2,e:Math.E})
export const NAMES=Object.keys(FUN)
const WORDS=new Set('break case catch class const continue debugger default delete do else enum export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield await async eval arguments undefined NaN Infinity globalThis P G'.split(' '))
// names become part of the generated program: only plain words are accepted
export function goodName(n,where='name'){if(typeof n!=='string'||!/^[A-Za-z][A-Za-z0-9_]{0,30}$/.test(n)||WORDS.has(n)||n in Object.prototype||n in FUN||n in CONST)throw new Error(`${where}: "${String(n).slice(0,40)}" cannot be used as a name (letters, digits and _, not a function or a reserved word)`);return n}
export class FormulaError extends Error{constructor(m,s,i){super(`${m} in "${s}"${i===undefined?'':` at character ${i+1}`}`);this.name='FormulaError'}}
export function parse(src){
  const s=String(src);if(s.length>2000)throw new FormulaError('formula too long',s.slice(0,40)+'...');let i=0,depth=0
  const ws=()=>{while(i<s.length&&/\s/.test(s[i]))i++},eat=c=>{ws();if(s.startsWith(c,i)){i+=c.length;return true}return false},fail=(m)=>{throw new FormulaError(m,s,i)}
  const bin=(next,ops)=>()=>{let a=next();for(;;){ws();const o=ops.find(o=>s.startsWith(o,i)&&!(o==='<'&&s[i+1]==='=')&&!(o==='>'&&s[i+1]==='='));if(!o)return a;i+=o.length;a={k:'bin',o,a,b:next()}}}
  function prim(){ws();if(eat('(')){if(++depth>60)fail('too many brackets');const e=tern();if(!eat(')'))fail('missing )');depth--;return e}
    let m=/^(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)/.exec(s.slice(i));if(m){i+=m[0].length;return{k:'num',v:+m[0]}}
    m=/^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));if(!m)fail(i>=s.length?'unexpected end':`unexpected "${s[i]}"`)
    const n=m[0];i+=n.length;if(eat('(')){if(!(n in FUN))fail(`unknown function "${n}" (available: ${NAMES.join(', ')})`);const a=[];if(!eat(')')){do a.push(tern());while(eat(','));if(!eat(')'))fail('missing )')}
      const w=FUN[n];if(w>=0?a.length!==w:a.length<-w)fail(`${n}() needs ${w>=0?w:'at least '+-w} value(s), got ${a.length}`);return{k:'call',n,a}}
    if(n in CONST)return{k:'num',v:CONST[n]};return{k:'var',n}}
  function pw(){const a=prim();ws();if(s[i]==='^'){i++;return{k:'call',n:'pow',a:[a,un()]}}return a}
  function un(){ws();if(s[i]==='-'){i++;return{k:'neg',a:un()}}if(s[i]==='+'){i++;return un()}return pw()}
  const mul=bin(un,['*','/','%']),add=bin(mul,['+','-']),cmp=bin(add,['<=','>=','<','>']);function tern(){const c=cmp();if(eat('?')){const a=tern();if(!eat(':'))fail('missing :');return{k:'if',c,a,b:tern()}}return c}
  const e=tern();ws();if(i<s.length)fail(`unexpected "${s[i]}"`);return e}
export const vars=(e,o=new Set())=>{if(!e||typeof e!=='object')return o;if(e.k==='var')o.add(e.n);for(const v of Object.values(e))if(Array.isArray(v))v.forEach(x=>vars(x,o));else if(v&&typeof v==='object')vars(v,o);return o}
export const lit=v=>{if(!Number.isFinite(v))throw new Error('number not finite');const s=String(v);return/[.e]/.test(s)?(s.includes('e')&&!s.includes('.')?s.replace('e','.0e'):s):s+'.0'}
// source valid in both JS and GLSL (helpers with the same names exist in both preludes). names: variable name -> source
export function emit(e,names){const g=x=>emit(x,names)
  switch(e.k){case'num':return e.v<0?`(${lit(e.v)})`:lit(e.v);case'var':{const v=typeof names==='function'?names(e.n):Object.hasOwn(names,e.n)?names[e.n]:undefined;if(v===undefined)throw new Error(`unknown name "${e.n}" (known: ${typeof names==='function'?'see guide':Object.keys(names).join(', ')})`);return v}
    case'neg':return`(-${g(e.a)})`;case'if':return`((${cond(e.c,names)})?${g(e.a)}:${g(e.b)})`
    case'bin':if(/[<>]/.test(e.o))return`((${g(e.a)}${e.o}${g(e.b)})?1.0:0.0)`;return e.o==='%'?`mod_(${g(e.a)},${g(e.b)})`:`(${g(e.a)}${e.o}${g(e.b)})`
    case'call':{const a=e.a.map(g);switch(e.n){case'min':case'max':return a.reduce((p,q)=>`${e.n}(${p},${q})`);case'length':return`sqrt(${a.map(v=>`(${v})*(${v})`).join('+')})`;case'mod':return`mod_(${a})`;case'atan2':return`atan2_(${a})`;case'noise':while(a.length<3)a.push('0.0');return`noise3(${a.slice(0,3)})`;case'cells':while(a.length<3)a.push('0.0');return`cells3(${a.slice(0,3)})`;case'dots':while(a.length<3)a.push('0.0');return`dots3(${a.slice(0,3)})`;case'fbm':case'ridge':{const oct=e.a.length>3?e.a.pop():{k:'num',v:5};if(oct.k!=='num')throw new Error(`${e.n}(): the 4th value (octaves) must be a plain number`);return`${e.n}3(${a.slice(0,3)},${Math.max(1,Math.min(9,Math.round(oct.v)))})`}case'hash':while(a.length<3)a.push('0.0');return`hash3(${a.slice(0,3)})`
      case'fract':case'clamp':case'mix':case'step':case'smooth':case'pulse':case'tri':case'round':case'sign':return`${e.n}_(${a})`;default:return`${e.n}(${a})`}}}}
const cond=(c,names)=>c.k==='bin'&&/[<>]/.test(c.o)?`${emit(c.a,names)}${c.o}${emit(c.b,names)}`:`${emit(c,names)}>0.5`
// shared helpers, JS side
export const PRELUDE=`const {sin,cos,tan,asin,acos,atan,abs,min,max,pow,sqrt,exp,log,floor,ceil}=Math;
const mod_=(a,b)=>a-b*floor(a/b),atan2_=Math.atan2,fract_=a=>a-floor(a),clamp_=(x,a,b)=>x<a?a:x>b?b:x,mix_=(a,b,k)=>a+(b-a)*k,step_=(a,x)=>x<a?0:1,smooth_=(a,b,x)=>{x=(x-a)/(b-a);x=x<0?0:x>1?1:x;return x*x*(3-2*x)},pulse_=(x,w)=>exp(-x*x/(w*w)),tri_=x=>abs(x-floor(x)-.5)*2,round_=Math.round,sign_=Math.sign;
const PT=new Uint8Array(512),PV=new Float64Array(512);{let s=1539249;const r=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296};const p=[...Array(256).keys()];for(let i=255;i>0;i--){const j=floor(r()*(i+1));[p[i],p[j]]=[p[j],p[i]]}for(let i=0;i<512;i++){PT[i]=p[i&255];PV[i]=0}for(let i=0;i<256;i++)PV[i]=PV[i+256]=r()*2-1}
function hash3(x,y,z){let h=Math.imul(floor(x*1013)|0,374761393)+Math.imul(floor(y*1013)|0,668265263)+Math.imul(floor(z*1013)|0,1274126177)|0;h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967296}
function noise3(x,y,z){const X=floor(x),Y=floor(y),Z=floor(z);x-=X;y-=Y;z-=Z;const u=x*x*x*(x*(x*6-15)+10),v=y*y*y*(y*(y*6-15)+10),w=z*z*z*(z*(z*6-15)+10),a=PT[X&255]+(Y&255),b=PT[(X+1)&255]+(Y&255),q=Z&255,q1=(Z+1)&255,aa=PT[a&255],ab=PT[(a+1)&255],ba=PT[b&255],bb=PT[(b+1)&255];
const l=(p,q,k)=>p+(q-p)*k,g=(h,x,y,z)=>{h&=15;const u=h<8?x:y,v=h<4?y:h===12||h===14?x:z;return(h&1?-u:u)+(h&2?-v:v)};
return l(l(l(g(PT[aa+q],x,y,z),g(PT[ba+q],x-1,y,z),u),l(g(PT[ab+q],x,y-1,z),g(PT[bb+q],x-1,y-1,z),u),v),l(l(g(PT[aa+q1],x,y,z-1),g(PT[ba+q1],x-1,y,z-1),u),l(g(PT[ab+q1],x,y-1,z-1),g(PT[bb+q1],x-1,y-1,z-1),u),v),w)}
function fbm3(x,y,z,o){let s=0,a=.5;for(let i=0;i<o;i++){s+=a*noise3(x,y,z);const X=.8*x+.6*y,Y=-.6*x+.8*y;x=X*2.03+17.1;y=(.8*Y+.6*z)*2.03+9.2;z=(-.6*Y+.8*z)*2.03+4.7;a*=.5}return s}
function ridge3(x,y,z,o){let s=0,a=.5,w=1;for(let i=0;i<o;i++){let n=1-abs(noise3(x,y,z));n*=n;s+=a*n*w;w=n*1.6;if(w>1)w=1;const X=.8*x+.6*y,Y=-.6*x+.8*y;x=X*2.05+13.7;y=Y*2.05+5.3;z=z*2.05+7.9;a*=.5}return s}
function dots3(x,y,z){const X=floor(x),Y=floor(y),Z=floor(z);let a=9;for(let k=-1;k<2;k++)for(let j=-1;j<2;j++)for(let i=-1;i<2;i++){const p=PT[(PT[(PT[(X+i)&255]+Y+j)&255]+Z+k)&255],u=X+i+PV[p]*.42+.5-x,v=Y+j+PV[p+71]*.42+.5-y,w=Z+k+PV[p+149]*.42+.5-z,d=u*u+v*v+w*w;if(d<a)a=d}return sqrt(a)}
let CX_=0;function cells3(x,y,z){const X=floor(x),Y=floor(y),Z=floor(z);let a=9,b=9;for(let k=-1;k<2;k++)for(let j=-1;j<2;j++)for(let i=-1;i<2;i++){const p=PT[(PT[(PT[(X+i)&255]+Y+j)&255]+Z+k)&255],u=X+i+PV[p]*.42+.5-x,v=Y+j+PV[p+71]*.42+.5-y,w=Z+k+PV[p+149]*.42+.5-z,d=u*u+v*v+w*w;if(d<a){b=a;a=d;CX_=p}else if(d<b)b=d}return sqrt(b)-sqrt(a)}
`
const cache=new Map()
// ready-to-call function of named variables, e.g. fn('x*2+t',['x','t'])
export function fn(src,args){for(const a of args)if(!/^[A-Za-z][A-Za-z0-9_]{0,30}$/.test(a))throw new Error('bad argument name');const id=args.join()+'|'+src;let f=cache.get(id);if(f)return f;const body=emit(parse(src),Object.fromEntries(args.map(a=>[a,a])));f=new Function(PRELUDE+`return function(${args}){return ${body}}`)();cache.set(id,f);return f}
