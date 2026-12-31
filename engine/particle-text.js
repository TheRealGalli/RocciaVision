// A glyph is sampled once, in its own local frame. Both caps and all contours
// (including counters) share its part id in the native 12-float cloud layout.
import {createCanvas,GlobalFonts} from '@napi-rs/canvas'
import {contours} from 'd3-contour'
import {FONTS} from './drawing.js'

const em=256
function check(ok,message){if(!ok)throw Error('particle text: '+message)}
function range(x,max,key){
  check(Number.isFinite(x)&&x>=0&&x<=max,key+' must be 0..'+max)
}

function glyph(ch,face,measure){
  const m=measure.measureText(ch),advance=m.width
  if(!ch.trim())return {advance}
  const left=Math.ceil(m.actualBoundingBoxLeft)+8,top=Math.ceil(m.actualBoundingBoxAscent)+8
  const w=left+Math.ceil(m.actualBoundingBoxRight)+8,h=top+Math.ceil(m.actualBoundingBoxDescent)+8
  check(w>0&&h>0&&w<=1024&&h<=1024,'unsupported glyph '+ch)
  const g=createCanvas(w,h).getContext('2d')
  g.font=face
  g.fillText(ch,left,top)
  const data=g.getImageData(0,0,w,h).data,alpha=new Uint8Array(w*h)
  for(let i=0;i<alpha.length;i++)alpha[i]=data[i*4+3]

  // Store runs of opaque pixels for fast sampling by area, even on thin type.
  const runs=[],edges=[]
  let x0=w,y0=h,x1=-w,y1=-h
  for(let y=0;y<h;y++){
    let x=0
    while(x<w){
      if(alpha[y*w+x]<128){x++;continue}
      const start=x
      while(x<w&&alpha[y*w+x]>=128)x++
      runs.push({x:start-left,y:y-top,width:x-start})
      x0=Math.min(x0,start-left);x1=Math.max(x1,x-left)
      y0=Math.min(y0,y-top);y1=Math.max(y1,y-top+1)
    }
  }
  check(runs.length>0,'empty glyph '+ch)
  for(const polygon of contours().size([w,h]).contour(alpha,127.5).coordinates){
    for(const ring of polygon)for(let i=1;i<ring.length;i++){
      const [x,y]=ring[i-1],dx=ring[i][0]-x,dy=ring[i][1]-y,len=Math.hypot(dx,dy)
      if(!len)continue
      // d3 reverses winding inside a counter. Flip canvas Y to get world Y.
      edges.push({x:x-left,y:y-top,dx,dy,len,nx:-dy/len,ny:-dx/len})
      x0=Math.min(x0,x-left);x1=Math.max(x1,x-left)
      y0=Math.min(y0,y-top);y1=Math.max(y1,y-top)
    }
  }
  return {advance,runs,edges,x0,x1,y0,y1}
}

// Prefix sums let a low discrepancy sequence visit the whole word from the
// very first samples. Raising the particle budget preserves existing ids.
function layout(lines,font,spacing){
  const face=em+'px "'+font+'"',measure=createCanvas(8,8).getContext('2d')
  measure.font=face
  const cache=new Map(),runs=[],edges=[]
  let area=0,length=0,x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity,id=0
  for(const [row,line] of lines.entries()){
    const chars=[...line].map(ch=>{
      if(!cache.has(ch))cache.set(ch,glyph(ch,face,measure))
      return cache.get(ch)
    })
    let x=-chars.reduce((sum,c)=>sum+c.advance+spacing*em,-spacing*em)/2
    const y=row*em*1.35
    for(const c of chars){
      if(c.runs){
        x0=Math.min(x0,x+c.x0);x1=Math.max(x1,x+c.x1)
        y0=Math.min(y0,y+c.y0);y1=Math.max(y1,y+c.y1)
        for(const r of c.runs){
          area+=r.width
          runs.push({x:x+r.x,y:y+r.y,width:r.width,end:area,id})
        }
        for(const e of c.edges){
          length+=e.len
          edges.push({x:x+e.x,y:y+e.y,end:length,id,e})
        }
        id++
      }
      x+=c.advance+spacing*em
    }
  }
  return {runs,edges,area,length,cx:(x0+x1)/2,cy:(y0+y1)/2,scale:900/Math.max(x1-x0,y1-y0)}
}

function locate(items,value){
  let lo=0,hi=items.length-1
  while(lo<hi){
    const mid=(lo+hi)>>1
    if(value<items[mid].end)hi=mid
    else lo=mid+1
  }
  return lo
}

export function textCloud(spec,n=1<<18){
  check(Number.isInteger(n)&&n>=100&&n<=2000000,'count must be an integer 100..2000000')
  const {text,font='anton',depth=60,spacing=.04,metal=.35,color='#ffffff'}=spec||{}
  check(typeof text==='string'&&text.trim()&&text.length<=256,'expected visible text')
  const s=text.replace(/\r\n?/g,'\n').normalize('NFC'),lines=s.split('\n')
  check([...s].length<=64&&lines.length<=4&&!/[\x00-\x09\x0b-\x1f\x7f]/.test(s),'use up to 64 characters and 4 lines')
  check(FONTS.includes(font)&&GlobalFonts.has(font),'font must be '+FONTS.join(', '))
  check(typeof color==='string'&&/^#[a-f0-9]{6}$/i.test(color),'color must be #RRGGBB')
  range(depth,900,'depth');range(metal,1,'metal');range(spacing,1,'spacing')
  const [r,g,b]=color.slice(1).match(/../g).map(v=>parseInt(v,16)/255)
  const {runs,edges,area,length,cx,cy,scale}=layout(lines,font,spacing)
  // Reserve at least a fifth for each cap so deep or very narrow letters
  // remain legible. At zero depth keep only the front, with no doubled skin.
  const side=length*depth/scale,walls=Math.min(.60,side/(2*area+side))
  const out=new Float32Array(n*12)
  for(let i=0,k=0;i<n;i++){
    const u=(.5+i*.7548776662466927)%1,v=(.5+i*.5698402909980532)%1
    let x,y,z,nx=0,ny=0,nz=0,id
    if(u<walls){
      const at=u/walls*length,j=locate(edges,at),seg=edges[j],e=seg.e
      const t=(at-(j?edges[j-1].end:0))/e.len
      x=seg.x+e.dx*t;y=seg.y+e.dy*t;z=(v-.5)*depth
      nx=e.nx;ny=e.ny;id=seg.id
    }else{
      const a=(u-walls)/(1-walls)*(depth?2:1)
      nz=a<1?1:-1
      const at=(a%1)*area,j=locate(runs,at),run=runs[j]
      // Rotate each scanline independently to prevent diagonal bands on stems.
      const shift=(Math.imul(j,0x9e3779b1)>>>0)/4294967296
      x=run.x+(at-(j?runs[j-1].end:0)+shift*run.width)%run.width
      y=run.y+v;z=nz*depth*.5
      id=run.id
    }
    out[k++]=(x-cx)*scale;out[k++]=(cy-y)*scale;out[k++]=z;out[k++]=nz ? .95 : .70
    out[k++]=nx;out[k++]=ny;out[k++]=nz;out[k++]=metal
    out[k++]=r;out[k++]=g;out[k++]=b;out[k++]=id
  }
  return out
}
