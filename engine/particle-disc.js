// SP-011 proportions, from the Roccia vinyl and point-pack.js.
// The spindle axis is Z. Both faces, grooves, ink and edges belong to one cloud.
import {createCanvas,GlobalFonts} from '@napi-rs/canvas'
import {FONTS} from './drawing.js'

const {cos,sin,PI,abs,sqrt,min,floor}=Math
const tau=2*PI,R=450,scale=R/469,paper=151*scale,outer=435*scale,inner=163*scale
function check(ok,msg){if(!ok)throw Error('particle disc: '+msg)}
function rgb(c,key){
 check(typeof c==='string'&&/^#[a-f0-9]{6}$/i.test(c),key+' must be #RRGGBB')
 return c.slice(1).match(/../g).map(x=>parseInt(x,16)/255)
}

// Sample the type in local coordinates. No text layer travels over the disc.
function lettering(label,subtitle,font,hole){
 check(FONTS.includes(font)&&GlobalFonts.has(font),'font must be '+FONTS.join(', '))
 for(const line of [label,subtitle])check(typeof line==='string'&&line.length<=64&&
   [...line].length<=32&&!/[\x00-\x1f\x7f]/.test(line),'use up to 32 characters per line')
 if(!label.trim()&&!subtitle.trim())return null
 const size=512,g=createCanvas(size,size).getContext('2d')
 function line(text,y,w,h){
  if(!text.trim())return
  g.font='144px "'+font+'"'
  const m=g.measureText(text),width=m.actualBoundingBoxLeft+m.actualBoundingBoxRight
  const height=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent
  check(width>0&&height>0,'empty lettering')
  const s=min(w/width,h/height)*size/(2*paper)
  g.save()
  g.translate(size/2,size/2-y*size/(2*paper))
  g.scale(s,s)
  g.fillText(text,(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2,
    (m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2)
  g.restore()
 }
 const y=hole*.5+56
 line(label,y,184,96-hole)
 line(subtitle,-y,164,50)
 const pixels=g.getImageData(0,0,size,size).data
 return (x,y)=>pixels[4*(floor((.5-y/(2*paper))*size)*size+floor((.5+x/(2*paper))*size))+3]>127
}

export function discCloud(spec,n=1<<18){
 check(spec?.disc===true,'use {disc:true}')
 check(Number.isInteger(n)&&n>=100&&n<=2000000,'expected 100 to 2000000 particles')
 const {tracks=24,thickness=18,hole=9,metal=.68,label='ROCCIA',subtitle='',font='anton',
  color='#b8c2ce',labelColor='#17354a',ink='#ffffff'}=spec
 check(Number.isInteger(tracks)&&tracks>=1&&tracks<=96,'tracks must be an integer 1..96')
 check(Number.isFinite(thickness)&&thickness>=1&&thickness<=90,'thickness must be 1..90')
 check(Number.isFinite(hole)&&hole>=2&&hole<=40,'hole radius must be 2..40')
 check(Number.isFinite(metal)&&metal>=0&&metal<=1,'metal must be 0..1')
 const vinyl=rgb(color,'color'),paint=rgb(labelColor,'labelColor'),white=rgb(ink,'ink')
 const marked=lettering(label,subtitle,font,hole),half=thickness/2
 const pitch=(outer-inner)/tracks,cut=min(.14*half,pitch*.047)
 const bands=[468,465,454,449,441,163,157,hole/scale+1.3]
 const out=new Float32Array(12*n)
 // Progressive 3D sampling. Increasing the budget appends rows without moving
 // any previously sampled point. Reserve some density for the centre and rim.
 for(let i=0,k=0;i<n;i++){
  const u=(.5+(i+1)*.8191725133961645)%1
  const angle=tau*((.5+(i+1)*.6710436067037893)%1)
  const v=(.5+(i+1)*.5497004779019702)%1
  const side=u<.5?1:-1,t=(u*2)%1,x=cos(angle),y=sin(angle)
  let r,z=side*half,nx=0,ny=0,nz=side,id=0,c=vinyl,m=metal,light=.8,tone=1
  if(t<.05){
   // Inner wall normals face the spindle. The outside edge faces away.
   const wall=t<.012?-1:1
   r=wall===1?R:hole
   z=(v-.5)*thickness;nx=x*wall;ny=y*wall;nz=0
   if(wall<0)id=tracks+3
   tone=.62
  }else if(t<.25){
   r=sqrt(hole*hole+v*(paper*paper-hole*hole))
   const print=marked?.(side*x*r,y*r)||abs(r-141*scale)<1.25||r-hole<1.6
   id=tracks+(print?2:1);m=.06;c=print?white:paint
   z+=side*min(half*.1,print?1.7:1.2)
   light=print?1:.72
  }else if(t<.35){
   // Paired strobes, lead-in and run-out at the radii of the original die.
   const band=floor((t-.25)*80)
   r=bands[band]*scale+(v-.5)*1.7
   if(band===2||band===3){
    id=tracks+4
    tone=(angle*120/tau)%1<4/9?(band===2?1:.76):.12
   }else if(band===7)id=tracks+3
   else tone=band%2?.94:.54
  }else{
   // Area-weighted double groove per track. The radial slope is the analytic
   // derivative of the relief and changes the normal under a moving light.
   r=sqrt(inner*inner+v*(outer*outer-inner*inner))
   const q=(outer-r)/pitch,track=min(tracks-1,floor(q)),phase=tau*2*(q-.35)
   const ridge=.5+.5*cos(phase)
   z-=side*cut*(1-ridge)
   const slope=cut*tau*sin(phase)/pitch,inv=1/sqrt(1+slope*slope)
   nx=-x*slope*inv;ny=-y*slope*inv;nz=side*inv
   const foil=.26+.74*abs(cos(angle+.73))**17+.42*abs(sin(angle+.73))**8
   const gain=(q-track<.60?1:.62)*(.89+.1*sin(track*651))
   tone=(.24+.76*ridge)*(.42+.58*foil)*gain
   light=.28+.72*ridge*foil
   id=1+track
  }
  out[k++]=x*r;out[k++]=y*r;out[k++]=z;out[k++]=min(1,light)
  out[k++]=nx;out[k++]=ny;out[k++]=nz;out[k++]=m
  out[k++]=c[0]*tone;out[k++]=c[1]*tone;out[k++]=c[2]*tone;out[k++]=id
 }
 return out
}
