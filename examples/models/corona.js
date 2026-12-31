// The Roccia crown as a real 3D model: the same silhouette as the crown of the Studio, seven flared points, a band with fourteen stones.
// node examples/models/corona.js [out.glb]   -> use it with {"scene":"assets/corona.glb"} as a picture, a "model" world or a live drawing
import fs from'node:fs';import{fileURLToPath}from'node:url';import{writeGlb,checkGlb}from'../../engine/glb.js'
const {PI,sin,cos,abs,min,max,hypot}=Math,TAU=2*PI,K=.2/322,POINTS=7,N=POINTS*48
// around the crown, 0 on a point and 1 in a valley; how high the wall is there; how far it leans out
const U=a=>{const q=a/TAU*POINTS%1;return min(q,1-q)*2},cusp=a=>(1-U(a))**1.52,peak=a=>112+cusp(a)*(90+24*cos(a)),lean=(a,f)=>161-7*sin(PI*f)+f*f*(34+32*cusp(a))
// the lozenge raised on every point, with its frame
const relief=(a,f)=>{const d=U(a)*1.8+abs(f-.6)*2.65;return d<.72?3+9*(1-d/.72):d<.94?4*(1-abs(d-.83)/.11):0}
const at=(a,r,h)=>[r*sin(a)*K,h*K,r*cos(a)*K]
function grid(f,nu,nv,normal){const far=(p,q)=>hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2])>1e-9;const pos=[],nor=[],tri=[],e=1e-3;for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){const u=i/nu,v=j/nv,p=f(u,v),a=f(u+e,v),b=f(u-e,v),c=f(u,min(1,v+e)),d=f(u,max(0,v-e)),x=a.map((q,k)=>q-b[k]),y=c.map((q,k)=>q-d[k]);let n=[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]];if(normal)n=normal(u,v);const l=hypot(...n)||1;pos.push(...p);nor.push(...n.map(q=>q/l));if(i<nu&&j<nv){const o=j*(nu+1)+i,w=o+nu+1;tri.push(o,o+1,w+1,o,w+1,w)}}const P=i=>pos.slice(i*3,i*3+3),keep=[];for(let t=0;t<tri.length;t+=3){const [a,b,c]=[P(tri[t]),P(tri[t+1]),P(tri[t+2])];if(far(a,b)&&far(b,c)&&far(a,c))keep.push(tri[t],tri[t+1],tri[t+2])}tri.length=0;for(const v of keep)tri.push(v);return{pos,nor,tri}}
function join(l){const pos=[],nor=[],tri=[];for(const g of l){const o=pos.length/3;for(const v of g.pos)pos.push(v);for(const v of g.nor)nor.push(v);for(const t of g.tri)tri.push(t+o)}return{pos:Float32Array.from(pos),nor:Float32Array.from(nor),tri:Uint32Array.from(tri)}}
const ring=(r,h,s)=>grid((u,v)=>at(u*TAU,r+s*cos(v*TAU),h+s*sin(v*TAU)),N/2,10),ball=(a,r,h,s)=>{const c=at(a,r,h);return grid((u,v)=>{const p=(v-.5)*PI;return[c[0]+s*K*cos(p)*sin(u*TAU),c[1]+s*K*sin(p),c[2]+s*K*cos(p)*cos(u*TAU)]},16,10,(u,v)=>{const p=(v-.5)*PI;return[cos(p)*sin(u*TAU),sin(p),cos(p)*cos(u*TAU)]})}
// a cut stone: a flat table, a ring of facets, every face with its own light
function stone(a,r,h,w,t,z){const P=(x,y,o)=>{const b=a+x/r;return at(b,r+o,h+y)},rim=[],top=[];for(let k=0;k<8;k++){const q=k/8*TAU,s=k%2?.74:1;rim.push(P(w*s*cos(q),t*s*sin(q),0));top.push(P(w*.5*s*cos(q),t*.5*s*sin(q),z))}const pos=[],nor=[],tri=[],face=(...p)=>{const x=p[1].map((v,k)=>v-p[0][k]),y=p[2].map((v,k)=>v-p[0][k]);const n=[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]],l=hypot(...n)||1,o=pos.length/3;for(const q of p){pos.push(...q);nor.push(...n.map(v=>v/l))}for(let k=1;k<p.length-1;k++)tri.push(o,o+k,o+k+1)};for(let k=0;k<8;k++)face(rim[k],rim[(k+1)%8],top[(k+1)%8],top[k]);face(...top);return{pos,nor,tri}}
export function crown(){const T=8,gold=[],dark=[],red=[],wall=(a,f)=>42+(peak(a)-42)*f,edge=a=>max(1.2,T*(1-cusp(a)*.6))
  gold.push(grid((u,v)=>{const a=u*TAU;return at(a,lean(a,v)+relief(a,v),wall(a,v))},N,28))
  dark.push(grid((u,v)=>{const a=u*TAU,f=1-v;return at(a,lean(a,f)-edge(a),wall(a,f))},N/2,12))
  gold.push(grid((u,v)=>{const a=u*TAU,q=v*PI;return at(a,lean(a,1)-edge(a)*v,wall(a,1)+edge(a)*.6*sin(q))},N,6))
  gold.push(grid((u,v)=>at(u*TAU,164,v*42),N,1),ring(165,1,5),ring(165,42,5));dark.push(grid((u,v)=>at(u*TAU,154,(1-v)*42),N,1))
  for(let k=0;k<POINTS;k++){const a=k/POINTS*TAU,h=peak(a);gold.push(ball(a,lean(a,1)-2,h+7,11),ball(a,lean(a,1)-2,h+22,5));for(let m=0;m<2;m++){const b=a+m*TAU/14;gold.push(stone(b,164.5,21.5,m?17:22,m?12:15,3));red.push(stone(b,167,21.5,m?13:17.5,m?9:12,7))}red.push(stone(a,lean(a,.6)+9,wall(a,.6),9,17,7))}
  const materials=[{name:'gold',color:[1,.6,.17,1],metal:1,rough:.24},{name:'inside',color:[.06,.022,.006,1],metal:0,rough:.9},{name:'stones',color:[.62,.012,.02,1],metal:0,rough:.06}]
  return{nodes:[{name:'crown',mesh:0}],meshes:[{name:'crown',prims:[gold,dark,red].map((l,material)=>({...join(l),material}))}],materials,images:[],seconds:0}}
if(process.argv[1]===fileURLToPath(import.meta.url)){const f=process.argv[2]||'corona.glb',b=writeGlb(crown());fs.writeFileSync(f,b);const c=await checkGlb(b);console.log(f,(b.length/1024|0)+' KB',JSON.stringify(c).slice(0,300))}
