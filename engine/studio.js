// studio.js: paint(scene) -> linear colour per sample + what is where (cover = how much of each sample is on an object, 0..1). Uses the CPU cores, never more than the machine can give.
import{paintGpu,closeGpu,gpuState}from'./gpu.js';import os from'node:os';import{Worker}from'node:worker_threads';import{createHash}from'node:crypto'
export const CORES=Math.max(1,Math.min(8,+process.env.VISIONS_CORES||(os.cpus().length>4?os.cpus().length-2:os.cpus().length-1)))
let pool=null,seq=0;const wait=new Map()
function start(){if(pool)return pool;pool=[...Array(CORES)].map(()=>{const w=new Worker(new URL('./worker.js',import.meta.url));w.on('message',m=>{const p=wait.get(m.id);wait.delete(m.id);m.error?p[1](new Error(m.error)):p[0]()});w.on('error',e=>{for(const p of wait.values())p[1](e);wait.clear();pool=null});w.unref();return w});return pool}
const ask=(w,m)=>new Promise((a,b)=>{const id=++seq;wait.set(id,[a,b]);w.ref();w.postMessage({...m,id})}).finally(()=>{if(!wait.size)pool?.forEach(w=>w.unref())})
export{gpuState}
export async function close(){closeGpu();const p=pool;pool=null;loaded.length=0;if(p)await Promise.all(p.map(w=>w.terminate()))}
const rowsJob=async(rows,m,tick)=>{const chunk=Math.max(1,Math.ceil(rows/(CORES*10)));let y=0;await Promise.all(pool.map(async w=>{while(y<rows){const y0=y;y=Math.min(rows,y+chunk);await ask(w,{...m,y0,y1:y});tick?.(y/rows)}}))}
const lum=(C,p)=>Math.sqrt(C[p]*.3+C[p+1]*.59+C[p+2]*.11)
const loaded=[]
// places where one ray is not enough: borders of objects and strong changes of light
function edgeMask(C,I,cols,rows){const M=new Uint8Array(cols*rows);let k=0;for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){const i=y*cols+x,l=lum(C,i*3);let d=0;for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1]]){const u=x+a,v=y+b;if(u<0||v<0||u>=cols||v>=rows)continue;const j=v*cols+u;if(I[j*6+1]!==I[i*6+1]){d=1;break}d=Math.max(d,Math.abs(lum(C,j*3)-l))}if(d>.045){M[i]=1;k++}}return[M,k]}
const edges=(C,I,cols,rows)=>{const [M,k]=edgeMask(C,I,cols,rows),L=new Uint32Array(k);let q=0;for(let i=0;i<M.length;i++)if(M[i])L[q++]=i;return L}
export async function paint(scene,{cols,rows,time={},region,aa=4,samples,info=true,base='.',signals=[],onProgress,gpu=true}={}){
  const [W,H]=scene.size||[1080,1350];cols??=W;rows??=H;region??=[0,0,W,H]
  const key=createHash('sha1').update(JSON.stringify(scene)+base+signals.join()).digest('hex');
  if(gpu){const g=await paintGpu(scene,key,{cols,rows,time,region,aa,samples:samples||scene.camera?.samples||24,base,signals,onProgress,edges});if(g){if(scene.glow)bloom(g.color,cols,rows,scene.glow);return{cols,rows,color:g.color,info:g.info,cover:g.cover,by:'gpu'}}}
  start();const at=loaded.indexOf(key);if(at>=0)loaded.splice(at,1);else await Promise.all(pool.map(w=>ask(w,{cmd:'scene',key,scene,base,signals,drop:loaded.length>3?loaded[0]:null})));if(at<0&&loaded.length>3)loaded.shift();loaded.push(key)
  await Promise.all(pool.map(w=>ask(w,{cmd:'time',key,time})))
  const n=cols*rows,color=new SharedArrayBuffer(n*12),inf=info||aa?new SharedArrayBuffer(n*24):null,cover=new SharedArrayBuffer(n*4),m={cmd:'rows',key,cols,rows,region,color,info:inf,cover,samples:samples||scene.camera?.samples||24}
  await rowsJob(rows,{...m,pass:0},onProgress&&(v=>onProgress(v*.7)));const C=new Float32Array(color),I=inf&&new Float32Array(inf)
  if(aa&&!(scene.camera?.aperture)){const [M,k]=edgeMask(C,I,cols,rows),mask=new SharedArrayBuffer(n);new Uint8Array(mask).set(M);if(k)await rowsJob(rows,{...m,pass:1,mask,extra:aa},onProgress&&(v=>onProgress(.7+v*.3)))}
  if(scene.glow)bloom(C,cols,rows,scene.glow);return{cols,rows,color:C,info:I,cover:new Float32Array(cover),...(gpu&&gpuState().why?{why:gpuState().why}:{})}}
// halo: bright parts spill a little light around them
export function bloom(C,w,h,{amount=.25,from=.75,size=.02}={}){const s=Math.max(1,Math.round(Math.min(w,h)/270)),W=Math.ceil(w/s),H=Math.ceil(h/s);let A=new Float32Array(W*H*3);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const p=(y*w+x)*3,q=((y/s|0)*W+(x/s|0))*3,m=Math.max(C[p],C[p+1],C[p+2]),k=m>from?(m-from)/m:0;for(let j=0;j<3;j++)A[q+j]+=C[p+j]*k/(s*s)}
  const r=Math.max(1,Math.round(Math.min(W,H)*size));for(let n=0;n<3;n++)A=blur(A,W,H,r);const f=amount*3;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const fx=Math.min(W-1.001,Math.max(0,(x+.5)/s-.5)),fy=Math.min(H-1.001,Math.max(0,(y+.5)/s-.5)),i=fx|0,k=fy|0,a=fx-i,b=fy-k,q=(k*W+i)*3,p=(y*w+x)*3;for(let j=0;j<3;j++){const v=(A[q+j]*(1-a)+A[q+3+j]*a)*(1-b)+(A[q+W*3+j]*(1-a)+A[q+W*3+3+j]*a)*b;C[p+j]=Math.min(1,C[p+j]+v*f*(1-C[p+j]))}}return C}
function blur(A,w,h,r){const B=new Float32Array(A.length),n=2*r+1;for(let y=0;y<h;y++)for(let j=0;j<3;j++){let s=0;for(let x=-r;x<=r;x++)s+=A[(y*w+Math.min(w-1,Math.max(0,x)))*3+j];for(let x=0;x<w;x++){B[(y*w+x)*3+j]=s/n;s+=A[(y*w+Math.min(w-1,x+r+1))*3+j]-A[(y*w+Math.max(0,x-r))*3+j]}}
  for(let x=0;x<w;x++)for(let j=0;j<3;j++){let s=0;for(let y=-r;y<=r;y++)s+=B[(Math.min(h-1,Math.max(0,y))*w+x)*3+j];for(let y=0;y<h;y++){A[(y*w+x)*3+j]=s/n;s+=B[(Math.min(h-1,y+r+1)*w+x)*3+j]-B[(Math.max(0,y-r)*w+x)*3+j]}}return A}
