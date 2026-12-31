// Fixed cells, sampled directly from the recording. Subdivide around eyes,
// brows and lips. Tracking loss keeps the original frame at fine resolution.
import {createCanvas} from '@napi-rs/canvas'
import {loadPerformance,videoFrames} from '../performance.js'
const ramp=' .:-=+i1trXO8#%@'
function atlas(w,h){
  const c=createCanvas(w*6,h*6),g=c.getContext('2d')
  g.fillStyle='white';g.font='bold '+Math.floor(h*5.7)+'px monospace'
  g.textAlign='center';g.textBaseline='middle'
  return [...ramp].map(ch=>{
    g.clearRect(0,0,c.width,c.height)
    g.fillText(ch,c.width/2,c.height*.48,c.width)
    const raw=g.getImageData(0,0,c.width,c.height).data,a=[]
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      let total=0
      for(let j=6*y;j<6*y+6;j++)for(let k=6*x;k<6*x+6;k++)total+=raw[4*(j*c.width+k)+3]
      a.push(total/(36*255))
    }
    const avg=a.reduce((s,x)=>s+x,0)/a.length
    return {ch,ink:Float32Array.from(a,x=>Math.min(3.2,x/Math.max(.025,avg)))}
  })
}
export function characters(W,H,size,cell=8){
  const cw=cell+cell%2,ch=2*Math.round(cw*.75),sw=cw/2,sh=ch/2
  const normal=atlas(cw,ch),fine=atlas(sw,sh)
  const out=new Uint8ClampedArray(W*H*4)
  const scale=Math.min(W/size[0],H/size[1]),w=Math.round(size[0]*scale),h=Math.round(size[1]*scale)
  const ox=(W-w)/2,oy=(H-h)/2
  const cols=Math.ceil(W/cw),rows=Math.ceil(H/ch)
  const detail=new Uint8Array(cols*rows)
  const luma=new Uint8Array(W*H)
  function draw(px,face,text=false){
    detail.fill(face.lost?1:0)
    if(!face.lost)for(const key of ['eye1','eye2','brow1','brow2','outer','inner','nose']){
      const points=face[key]
      const x=points.map(p=>(ox+p[0]*w)/cw),y=points.map(p=>(oy+p[1]*h)/ch)
      const l=Math.max(0,Math.floor(Math.min(...x))-2),r=Math.min(cols,Math.ceil(Math.max(...x))+2)
      if(r<=l)continue
      for(let j=Math.max(0,Math.floor(Math.min(...y))-1);j<Math.min(rows,Math.ceil(Math.max(...y))+1);j++)
        detail.fill(1,j*cols+l,j*cols+r)
    }
    for(let i=0;i<luma.length;i++){
      const k=4*i
      luma[i]=(54*px[k]+183*px[k+1]+19*px[k+2]+128)>>8
    }
    const lines=text?Array.from({length:Math.ceil(H/sh)},()=>[]):null
    function tile(x,y,a,b,table){
      const x1=Math.min(W,x+a),y1=Math.min(H,y+b)
      if(x>=W||y>=H)return
      let total=0
      for(let j=y;j<y1;j++)for(let i=x;i<x1;i++)total+=luma[j*W+i]
      const avg=total/((x1-x)*(y1-y)),idx=Math.round(Math.sqrt(avg/255)*(ramp.length-1))
      const glyph=table[idx]
      for(let j=y;j<y1;j++)for(let i=x;i<x1;i++){
        const k=j*W+i,q=4*k,light=(.43*avg+.57*luma[k])*glyph.ink[(j-y)*a+i-x]
        out[q]=light;out[q+1]=light;out[q+2]=light;out[q+3]=255
      }
      if(text)lines[y/sh].push(glyph.ch)
    }
    for(let y=0;y<H;y+=ch)for(let x=0;x<W;x+=cw){
      if(text||detail[(y/ch)*cols+x/cw]){
        for(let j=0;j<2;j++)for(let i=0;i<2;i++)tile(x+i*sw,y+j*sh,sw,sh,fine)
      }else tile(x,y,cw,ch,normal)
    }
    return text?lines.map(l=>l.join('')).join('\n'):new Uint8Array(out.buffer)
  }
  return draw
}
export default {
  name:'performance',key:'performance',about:'Measured video frames as ASCII with finer letters on moving facial features.',
  async check(s,c){loadPerformance(s,c)},
  async open(s,c){
    const {file,track}=loadPerformance(s,c)
    const src=videoFrames(file,track,c.W,c.H,s.plate===true),paint=s.plate?null:characters(c.W,c.H,track.size,s.cell)
    const transparent=new Uint8Array(c.W*c.H*4)
    return {still:false,alpha:true,info:{frames:track.frames.length,source:track.clip},
      async frame(t){
        const i=Math.floor((t-(s.at??0))*track.fps+1e-5)
        if(i<0||i>=track.frames.length)return transparent
        const raw=await src.get(i)
        return s.plate ? new Uint8Array(raw.buffer,raw.byteOffset,raw.byteLength) : paint(raw,track.frames[i])
      },close:src.close}
  }
}
