// A static point plot for the README. No speech, encoder or GPU required.
// node scripts/visual-turn.js from the repository root.
import {createCanvas} from '@napi-rs/canvas'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {cloud} from '../engine/cloud.js'
import {compileFace,sampleFace} from '../engine/core/face.js'
import {faceRows,packRig} from '../engine/core/face-rig.js'
import {demo} from '../examples/visual-agent.js'

const points=await cloud('maschera.json',72000,{base:'examples',cache:false})
const track=compileFace(demo.track), W=1440,H=660
const canvas=createCanvas(W,H),c=canvas.getContext('2d')
const [mx,my,m,front,ex,ey,e,tilt]=packRig()
const {min,max,abs,pow}=Math
function sm(x){x=max(0,min(1,x));return x*x*(3-2*x)}
// Front projection of face_delta from core/face-rig.js. Keep the rest normals
// for the gold dots. The full player also displaces depth and updates normals.
function project(x,y,z,[[jaw,lift,width],[press,blink,brow,smile]]){
  const u=(x-mx)/m,a=abs(u),v=(y-my)/m,h=abs(v)
  const hinge=sm(-v/1.48)*(1-sm((a-.6)/2.4))
  const f=sm((z-front)/(.54*m))
  let X=x,Y=y-.76*jaw*m*hinge
  if(a<2.1&&v<1.6){
    const lip=(1-sm((a-.65)/.95))*(1-sm((h-.32)/.74))
    const corner=sm(a/.95)*(1-sm((a-.94)/1.16))*(1-sm(h/1.5))
    const top=sm((v+.026)/.052),round=1-sm((a-.22)/.86)
    const open=round*(1-sm((h-.45)/1.15))*(1-hinge)
    X+=f*m*u*(width*lip+.105*smile*corner)
    Y+=f*m*(lift*round*top*lip-jaw*(1-top)*open+.235*smile*corner-.72*max(0,-press)*v*lip+.10*max(0,press)*(1-top)*lip*sm(-v/.28))
  }
  const i=(abs(x-mx)-(ex-mx))/e,j=(y-ey)/e-tilt*i
  const lid=blink*(1-sm((abs(i)-.76)/.55))*(1-sm((abs(j)-.45)/.76))
  const arch=brow*(1-sm((abs(i)-.28)/1.27))*(1-sm(abs(j-1.27+.24*i*i)/1.04))
  const cheek=smile*(1-sm(abs(j+1.18)/1.5))*(1-sm(abs(i-.25)/1.3))
  return [X,Y+f*e*(-lid*(.94*max(-.44,min(.44,j))+.12)+arch*(.34-.1*i)+.14*cheek)]
}
const gold='#ecc17e'
function label(s,x,y,size,ink,weight=500){
  c.font=weight+' '+size+'px Arial, sans-serif'
  c.fillStyle=ink;c.textAlign='center';c.fillText(s,x,y)
}
c.fillStyle='#0a0a0c';c.fillRect(0,0,W,H)
const poses=demo.times.map(t=>sampleFace(track,t))
assert(poses[0].brow<0 && poses[1].blink===1 && poses[2].brow>.9 && poses[2].A>.9)
for(const [k,t] of demo.times.entries()){
  const x0=240+480*k,pose=poses[k],rows=faceRows(pose),dots=[]
  const halo=c.createRadialGradient(x0,265,80,x0,265,240)
  halo.addColorStop(0,'#2c2016');halo.addColorStop(1,'#0a0a0c')
  c.fillStyle=halo;c.fillRect(x0-240,0,480,515)
  for(let i=0;i<points.length;i+=12){
    const [x,y,z,light,nx,ny,nz]=points.subarray(i,i+7)
    if(nz<0||z<front)continue
    const [u,v]=project(x,y,z,rows)
    const l=max(0,.66*nz+.48*ny-.57*nx)
    const shine=pow(max(0,.83*nz+.46*ny-.31*nx),24)+.85*pow(max(0,.5*nz+.85*nx),18)
    const g=min(1,.17+.39*l+.23*light+.65*shine+.25*(1-nz)**2)
    dots.push([z,x0+u*.48,256-v*.48,g])
  }
  dots.sort((a,b)=>a[0]-b[0])
  for(const [,x,y,g] of dots){
    c.fillStyle='rgb('+[min(255,330*g),240*g,188*g*g].map(Math.round).join(',')+')'
    c.beginPath();c.arc(x,y,1.08+g*.42,0,Math.PI*2);c.fill()
  }
  label(['Focus','Blink','Question'][k],x0,535,32,'#f9f4e9',600)
  label(t.toFixed(2)+' s     /     brow '+(pose.brow>0?'+':'')+pose.brow.toFixed(2),x0,573,22,gold)
  c.strokeStyle='#4a4134';c.beginPath();c.moveTo(x0-165,611);c.lineTo(x0+165,611);c.stroke()
  c.strokeStyle=gold;c.lineWidth=2;c.beginPath()
  for(let j=0;j<=330;j++)c.lineTo(x0-165+j,611-20*sampleFace(track,demo.duration*j/330).brow)
  c.stroke();c.fillStyle='#fff';c.beginPath();c.arc(x0-165+330*t/demo.duration,611-20*pose.brow,5,0,Math.PI*2);c.fill()
}
writeFileSync('docs/visual-turn.jpg',canvas.toBuffer('image/jpeg',94))
