// drawing.js: any 2D drawing (SVG path, polygon, text, silhouette) becomes a grid of signed distances: lathe, extrude, logos.
import path from 'node:path';import{fileURLToPath}from'node:url';import{createCanvas,GlobalFonts,loadImage,Path2D}from'@napi-rs/canvas'
const HERE=path.dirname(fileURLToPath(import.meta.url));export const FONTS=['mono','anton','manrope'];for(const n of FONTS)GlobalFonts.registerFromPath(path.join(HERE,'fonts',n+'.woff2'),n)
export function curve(p,closed=false,n=14){ // Catmull-Rom (centripetal feel): few points in, smooth line out
  const o=[],L=p.length,at=i=>closed?p[(i%L+L)%L]:p[Math.max(0,Math.min(L-1,i))];for(let i=0;i<(closed?L:L-1);i++){const a=at(i-1),b=at(i),c=at(i+1),d=at(i+2);for(let k=0;k<n;k++){const t=k/n,t2=t*t,t3=t2*t;o.push(b.map((_,j)=>.5*(2*b[j]+(c[j]-a[j])*t+(2*a[j]-5*b[j]+4*c[j]-d[j])*t2+(3*b[j]-a[j]-3*c[j]+d[j])*t3)))}}if(!closed)o.push([...p[L-1]]);return o}
function edt(f,w,h){const N=Math.max(w,h),v=new Int32Array(N),z=new Float64Array(N+1),g=new Float64Array(N);const pass=(o,st,n)=>{for(let q=0;q<n;q++)g[q]=f[o+q*st];let k=0;v[0]=0;z[0]=-1e20;z[1]=1e20;for(let q=1;q<n;q++){let s;do{const r=v[k];s=(g[q]+q*q-g[r]-r*r)/(2*q-2*r)}while(s<=z[k]&&--k>-1);k++;v[k]=q;z[k]=s;z[k+1]=1e20}k=0;for(let q=0;q<n;q++){while(z[k+1]<q)k++;const r=v[k];f[o+q*st]=(q-r)*(q-r)+g[r]}};for(let x=0;x<w;x++)pass(x,w,h);for(let y=0;y<h;y++)pass(y*w,1,w);return f}
// signed distance from coverage (alpha 0..1): negative inside, in pixels
export function signed(a,w,h){const A=new Float64Array(w*h),B=new Float64Array(w*h);for(let i=0;i<w*h;i++){const v=a[i];A[i]=v>=1?0:v<=0?1e12:Math.max(0,.5-v)**2;B[i]=v>=1?1e12:v<=0?0:Math.max(0,v-.5)**2}edt(A,w,h);edt(B,w,h);const o=new Float32Array(w*h);for(let i=0;i<w*h;i++)o[i]=Math.sqrt(A[i])-Math.sqrt(B[i]);return o}
const box=p=>{let a=1e9,b=1e9,c=-1e9,d=-1e9;for(const [x,y] of p){a=Math.min(a,x);b=Math.min(b,y);c=Math.max(c,x);d=Math.max(d,y)}return[a,b,c,d]}
// the drawing as something that can be painted: bb = its box in units (y up), paint(context, X, Y, pixels per unit)
export async function outline(d,base='.'){
  let polys=null,bb,paint
  if(d.polygon||d.polygons){polys=(d.polygons||[d.polygon]).map(p=>d.smooth?curve(p,true,40):p);bb=box(polys.flat())
    paint=(g,X,Y)=>{g.beginPath();for(const p of polys){p.forEach(([x,y],i)=>i?g.lineTo(X(x),Y(y)):g.moveTo(X(x),Y(y)));g.closePath()}g.fill('evenodd')}}
  else if(d.profile){let p=d.smooth===false?d.profile:curve(d.profile,false,48);p=p.map(([r,y])=>[Math.max(0,r),y]);const q=[...p,...p.slice().reverse().map(([r,y])=>[-r,y])];polys=[q];bb=box(q);paint=(g,X,Y)=>{g.beginPath();q.forEach(([x,y],i)=>i?g.lineTo(X(x),Y(y)):g.moveTo(X(x),Y(y)));g.closePath();g.fill()}}
  else if(d.path){const T=createCanvas(8,8).getContext('2d'),P=new Path2D(d.path),b=pathBox(d.path);const S=d.size?d.size/Math.max(b[2]-b[0],b[3]-b[1]):1,cx=(b[0]+b[2])/2,cy=(b[1]+b[3])/2;bb=[(b[0]-cx)*S,-(b[3]-cy)*S,(b[2]-cx)*S,-(b[1]-cy)*S]
    paint=(g,X,Y,k)=>{g.save();g.translate(X(0),Y(0));g.scale(k*S,k*S);g.translate(-cx,-cy);g.fill(P,d.rule||'nonzero');g.restore()}}
  else if(d.text){const c=createCanvas(8,8).getContext('2d'),f=FONTS.includes(d.font)?d.font:'anton';c.font=`200px ${f}`;c.letterSpacing=(d.spacing||0)*200+'px';const L=String(d.text).split('\n'),m=L.map(s=>c.measureText(s)),lh=(d.leading||1.05)*200,wi=Math.max(...m.map(a=>a.width)),as=Math.max(...m.map(a=>a.actualBoundingBoxAscent)),de=Math.max(...m.map(a=>a.actualBoundingBoxDescent),0),H=as+de+lh*(L.length-1),S=(d.size||1)/as;bb=[-wi/2*S,-H/2*S,wi/2*S,H/2*S]
    paint=(g,X,Y,k)=>{g.save();g.translate(X(0),Y(0));g.scale(k*S,k*S);g.font=c.font;g.letterSpacing=c.letterSpacing;g.textAlign='center';L.forEach((s,i)=>g.fillText(s,0,-H/2+as+i*lh));g.restore()}}
  else if(d.image){const im=await loadImage(path.resolve(base,d.image)),S=(d.size||1)/Math.max(im.width,im.height);bb=[-im.width*S/2,-im.height*S/2,im.width*S/2,im.height*S/2]
    paint=(g,X,Y,k)=>g.drawImage(im,X(bb[0]),Y(bb[3]),im.width*S*k,im.height*S*k)}
  else throw new Error('a drawing needs one of: polygon, polygons, profile, path, text, image')
  return{polys,bb,paint}}
// returns {w,h,x0,y0,s,data,box}: value at grid cell, world units. y goes UP in world units
export async function grid(d,res=420,base='.'){const {polys,bb,paint}=await outline(d,base)
  const M=Math.max(bb[2]-bb[0],bb[3]-bb[1])*.06+1e-6,x0=bb[0]-M,y0=bb[1]-M,W0=bb[2]-bb[0]+2*M,H0=bb[3]-bb[1]+2*M,k=res/Math.max(W0,H0),w=Math.max(8,Math.ceil(W0*k)),h=Math.max(8,Math.ceil(H0*k)),c=createCanvas(w,h),g=c.getContext('2d')
  g.fillStyle='#fff';paint(g,x=>(x-x0)*k,y=>h-(y-y0)*k,k);const px=g.getImageData(0,0,w,h).data,a=new Float64Array(w*h),th=d.threshold
  for(let i=0;i<w*h;i++){let v=px[i*4+3]/255;if(d.image){const l=(px[i*4]*.3+px[i*4+1]*.59+px[i*4+2]*.11)/255;v*=d.dark?1-l:th===undefined?(d.alpha?1:l):l>th?1:0}a[i]=v}
  const data=new Float32Array(w*h)
  if(polys&&polys.reduce((q,p)=>q+p.length,0)<9000)exact(polys,data,w,h,x0+.5/k,y0+.5/k,k)
  else{const s=soften(signed(a,w,h),w,h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)data[(h-1-y)*w+x]=s[y*w+x]/k}
  return{w,h,x0:x0+.5/k,y0:y0+.5/k,s:k,data,box:bb}}
// polygons are measured exactly, edge by edge: no stair-steps in reflections
function exact(polys,D,w,h,x0,y0,k){const E=[];for(const p of polys)for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];if(a[0]!==b[0]||a[1]!==b[1])E.push(a[0],a[1],b[0]-a[0],b[1]-a[1],1/((b[0]-a[0])**2+(b[1]-a[1])**2))}
  const n=E.length/5,K=12,G=[];for(let g=0;g<n;g+=K){let a=1e9,b=1e9,c=-1e9,d=-1e9;for(let e=g;e<Math.min(n,g+K);e++)for(const [x,y] of [[E[e*5],E[e*5+1]],[E[e*5]+E[e*5+2],E[e*5+1]+E[e*5+3]]]){a=Math.min(a,x);b=Math.min(b,y);c=Math.max(c,x);d=Math.max(d,y)}G.push([a,b,c,d,g*5,Math.min(n,g+K)*5])}
  for(let j=0;j<h;j++){const y=y0+j/k,cr=[];for(let e=0;e<n*5;e+=5){const py=y-E[e+1],ey=E[e+3];if((py>=0)===(py<ey))cr.push(E[e]+E[e+2]*py/ey)}cr.sort((a,b)=>a-b);let c=0,last=1e9;for(let i=0;i<w;i++){const x=x0+i/k;while(c<cr.length&&cr[c]<=x)c++;let d=(last+1.01/k)**2;for(const q of G){const gx=x<q[0]?q[0]-x:x>q[2]?x-q[2]:0,gy=y<q[1]?q[1]-y:y>q[3]?y-q[3]:0;if(gx*gx+gy*gy>=d)continue;for(let e=q[4];e<q[5];e+=5){const px=x-E[e],py=y-E[e+1],ex=E[e+2],ey=E[e+3];let t=(px*ex+py*ey)*E[e+4];t=t<0?0:t>1?1:t;const qx=px-ex*t,qy=py-ey*t,r=qx*qx+qy*qy;if(r<d)d=r}}last=Math.sqrt(d);D[j*w+i]=c&1?-last:last}}}
function soften(s,w,h){const o=new Float32Array(s),t=new Float32Array(s);const K=[.0625,.25,.375,.25,.0625];for(let y=0;y<h;y++)for(let x=2;x<w-2;x++){let v=0;for(let q=-2;q<3;q++)v+=K[q+2]*s[y*w+x+q];t[y*w+x]=v}for(let y=2;y<h-2;y++)for(let x=0;x<w;x++){let v=0;for(let q=-2;q<3;q++)v+=K[q+2]*t[(y+q)*w+x];o[y*w+x]=v}return o}
function pathBox(s){ // bounding box by painting: slow but right for any path
  const nums=s.match(/-?\d*\.?\d+(?:e[+-]?\d+)?/gi)?.map(Number)||[0];const M=Math.max(1,...nums.map(Math.abs))*2.2,R=500,c=createCanvas(R,R),g=c.getContext('2d');g.translate(R/2,R/2);g.scale(R/2/M,R/2/M);g.fill(new Path2D(s));const d=g.getImageData(0,0,R,R).data;let a=R,b=R,e=-1,f=-1;for(let y=0;y<R;y++)for(let x=0;x<R;x++)if(d[(y*R+x)*4+3]>8){a=Math.min(a,x);b=Math.min(b,y);e=Math.max(e,x);f=Math.max(f,y)}if(e<0)throw new Error('the SVG path is empty');const u=v=>(v-R/2)*M/(R/2);return[u(a-1),u(b-1),u(e+2),u(f+2)]}
