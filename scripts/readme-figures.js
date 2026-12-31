// Static documentation plots. Run from the repository root with Node.
// Use the actual model samples and rigid transforms, without a video renderer.
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {createCanvas} from '@napi-rs/canvas'
import {design3d,designCloud} from '../engine/design-3d.js'
import {rigidScene} from '../engine/rigid-scene.js'
import {rigidCloud} from '../engine/rigid-source.js'
import {createRigidPlayer,rigidMotion} from '../engine/core/rigid-player.js'

const W=1440,H=564,ink='#edf1f3',gold='#ffbf65',mute='#a3afbf'
function figure(title,id){
 const canvas=createCanvas(W,H),c=canvas.getContext('2d')
 const bg=c.createLinearGradient(0,0,0,H)
 bg.addColorStop(0,'#111922')
 bg.addColorStop(1,'#080c12')
 c.fillStyle=bg
 c.fillRect(0,0,W,H)
 function label(s,x,y,size,color=ink,align='left'){
  c.textAlign=align
  c.font='bold '+size+'px Arial, sans-serif'
  c.fillStyle=color
  c.fillText(s,x,y)
 }
 function line(x,y,x1,y1,color='#33404c',dash=[]){
  c.strokeStyle=color
  c.setLineDash(dash)
  c.beginPath()
  c.moveTo(x,y)
  c.lineTo(x1,y1)
  c.stroke()
 }
 label(title,42,50,28)
 label('ROCCIA VISION     /     '+id,W-42,48,20,gold,'right')
 line(42,73,W-42,73)
 function caption(x,title,note){
  label(title,x,498,25,ink,'center')
  label(note,x,534,21,mute,'center')
 }
 // Orthographic projection of each real sample. Shade by its normal
 // and paint the point markers from the back of the model to the front.
 function plot(points,pose,x,y,k,azimuth,elevation,offset=0){
  const ca=Math.cos(azimuth),sa=Math.sin(azimuth),ce=Math.cos(elevation),se=Math.sin(elevation)
  const rows=[]
  for(let i=0;i<points.length;i+=12){
   const id=points[i+11]
   const v=Array.from(points.subarray(i,i+3)),n=Array.from(points.subarray(i+4,i+7))
   const warm=pose(id,v,n)
   const z=sa*(v[0]-offset)+ca*v[2]
   const nz=sa*n[0]+ca*n[2]
   const facing=ce*nz+se*n[1]
   if(facing<0)continue
   const light=Math.max(0,.63*n[1]-.46*(ca*n[0]-sa*n[2])+.5*facing)
   const b=Math.min(1,.24+.7*light+.16*(1-facing)**3)
   const color=(warm?[255,176+45*light,60+84*light]:[194,222,246]).map(a=>Math.round(a*b))
   rows.push([ce*z+se*v[1],x+k*(ca*(v[0]-offset)-sa*v[2]),y-k*(ce*v[1]-se*z),color,warm])
  }
  rows.sort((a,b)=>a[0]-b[0])
  for(const [,u,v,color,warm] of rows){
   c.fillStyle='rgb('+color.join(',')+')'
   c.beginPath()
   c.arc(u,v,warm?1.95:1.55,0,Math.PI*2)
   c.fill()
  }
 }
 return {plot,caption,line,save:name=>writeFileSync(new URL('../docs/'+name+'.jpg',import.meta.url),canvas.toBuffer('image/jpeg',93))}
}

function bearing(){
 const fig=figure('Assembly study','01')
 const ring=(name,x,r,innerRadius,height)=>({name,at:[x,0,0],height,radius:r,innerRadius,rotate:[0,0,90]})
 const balls=Array.from({length:12},(_,i)=>{
  const a=i*Math.PI/6
  return {name:'ball'+i,at:[0,24*Math.cos(a),24*Math.sin(a)],radius:5.7}
 })
 const parts=[ring('back',-10,32,15,2),ring('outer',0,36,30,18),...balls,
  ring('inner',0,18,11,18),ring('front',10,32,15,2)]
 const model=design3d({design:{unit:'mm',parts},detail:'full',
  explode:{axis:'x',fixed:'ball0',gap:23,groups:[balls.map(b=>b.name)]}})
 assert(model.pass)
 const points=designCloud(model.source,43000),moves=new Map()
 for(const g of model.explode.groups)for(const name of g.parts)
  moves.set(model.parts.find(p=>p.name===name).part,g.shift[0]*model.frame.scale)
 const pose=open=>(id,v)=>{
  if(open)v[0]+=moves.get(id)
  return id>=2&&id<14
 }
 fig.line(444,94,444,536)
 fig.line(492,224,1372,324,'#526278',[7,8])
 fig.plot(points,pose(false),228,274,.387,.91,.32)
 fig.plot(points,pose(true),933,274,.376,.54,.21)
 fig.caption(228,'Assembled','72 mm outer diameter')
 fig.caption(933,'Exploded along X','2 covers   /   2 rings   /   12 balls')
 fig.save('assembly')
}

async function impact(){
 const fig=figure('Impact study','02')
 const common={friction:0,restitution:.25}
 const scene=await rigidScene({seconds:.34,hz:120,fps:60,gravity:[0,0,0],floor:null,linearCCD:true,
  exchange:{metresPerUnit:1,kilogramsPerUnit:1},workInfo:true,
  bodies:[{id:'ball',radius:.22,mass:2,position:[-1.6,0,0],velocity:[12,0,0],...common},
   {id:'panel',size:[.25,2,2],mass:6,position:[0,0,0],...common}],
  fracture:{body:'panel',grid:[1,4,4],energy:30,separation:.8,firstPart:10}})
 const player=createRigidPlayer(rigidMotion(scene,{compact:true}))
 const points=rigidCloud(scene.source,29000)
 const hit=scene.report.events[0]
 assert.equal(scene.report.breaks.length,1)
 assert.equal(player.partIds.length,17)
 const pose=(id,v,n)=>{
  player.transform(id,v,v)
  player.transform(id,n,n,{direction:true})
  return id===0
 }
 const times=[0,hit.time,.25]
 const titles=['Approach','Contact','Separation']
 const notes=['12 m/s',hit.impulse+' N·s','16 fragments']
 for(let i=0;i<3;i++){
  const x=240+480*i
  if(i)fig.line(480*i,94,480*i,536)
  player.sample(times[i])
  fig.plot(points,pose,x,270,94,-.66,.25,[-.5,0,.51][i])
  fig.caption(x,titles[i],Math.round(times[i]*1000)+' ms   /   '+notes[i])
 }
 fig.save('impact')
}
bearing()
await impact()
