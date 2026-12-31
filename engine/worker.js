// worker.js: renders rows of one frame. Several of these run together; results go to shared memory.
import{parentPort}from'node:worker_threads';import{build}from'./shape.js';import{makeLight}from'./light.js';import{tone}from'./color.js'
const scenes=new Map() // the last scenes stay ready: a transition needs two at once
const hash=(x,y,k)=>{let h=Math.imul(x,374761393)+Math.imul(y,668265263)+Math.imul(k,1274126177)|0;h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967296}
parentPort.on('message',async m=>{try{
  if(m.cmd==='scene'){const B=await build(m.scene,{base:m.base,signals:m.signals||[]});scenes.set(m.key,{B,L:makeLight(m.scene,B),exposure:m.scene.exposure??1});if(m.drop)scenes.delete(m.drop);parentPort.postMessage({id:m.id,ok:1});return}
  const {B,L,exposure}=scenes.get(m.key);if(m.cmd==='time'){B.set(m.time);L.frame();parentPort.postMessage({id:m.id,ok:1});return}
  const {cols,rows,region:[X0,Y0,XW,YH],pass,y0,y1,samples}=m,C=new Float32Array(m.color),I=m.info?new Float32Array(m.info):null,A=new Float32Array(m.cover),o=[0,0,0],sx=XW/cols,sy=YH/rows,lens=L.cam.ap>0;L.step(sx)
  if(pass===0)for(let y=y0;y<y1;y++)for(let x=0;x<cols;x++){const n=lens?samples:1;let r=0,g=0,b=0,z=0,f;for(let k=0;k<n;k++){const jx=n>1?(k+hash(x,y,1))/n%1:.5,jy=n>1?(k*.618034+hash(x,y,2))%1:.5;f=L.pixel(X0+(x+jx)*sx,Y0+(y+jy)*sy,o,n>1?(k+hash(x,y,3))/n:0,n>1?(k*.7548777+hash(x,y,4))%1:0);tone(o,exposure);if(f.o>=0)z++;r+=o[0];g+=o[1];b+=o[2]}
      A[y*cols+x]=z/n;const p=(y*cols+x)*3;C[p]=r/n;C[p+1]=g/n;C[p+2]=b/n;if(I){const q=(y*cols+x)*6;I[q]=f.t;I[q+1]=f.o;I[q+2]=f.nx;I[q+3]=f.ny;I[q+4]=f.nz;I[q+5]=f.m}}
  else{const M=new Uint8Array(m.mask),n=m.extra;for(let y=y0;y<y1;y++)for(let x=0;x<cols;x++){if(!M[y*cols+x])continue;const p=(y*cols+x)*3;let r=C[p],g=C[p+1],b=C[p+2],z=A[y*cols+x];for(let k=0;k<n;k++){const jx=(k+.5)/n,jy=(k*.618034+.31)%1;if(L.pixel(X0+(x+jx)*sx,Y0+(y+jy)*sy,o).o>=0)z++;tone(o,exposure);r+=o[0];g+=o[1];b+=o[2]}A[y*cols+x]=z/(n+1);C[p]=r/(n+1);C[p+1]=g/(n+1);C[p+2]=b/(n+1)}}
  parentPort.postMessage({id:m.id,ok:1})}catch(e){parentPort.postMessage({id:m.id,error:e.message})}})
