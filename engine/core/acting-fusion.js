import {perform,envelope} from './acting.js'
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(x,hi))
const mix=(x,y,w)=>x+(y-x)*w
const smooth=x=>clamp(x)**2*(3-2*clamp(x))
// Preserve the directed take separately from the numerical observations.
// Losing the dense mesh for one frame must not introduce a false closure.
export function combineActing(take,script,detail,dental){
 const {fps,frames,from,offset}=script
 const start=Math.round((from-offset)*fps)
 const {channels,values,key}=detail
 if(detail.format!=='vision-acting-detail-1'||key[3]!==start||key[4]!==frames||key[5]!==fps||
    values.length!==frames||dental.first!==start||dental.fps!==fps||dental.smooth.length!==frames||
    take.fps!==fps||take.source[0]!==key[0][0]||Math.abs(take.source[1]-key[0][1])>1)
    throw Error('Capture, timing or proxy changed. Remeasure the same interval.')
 const original=perform(take,script), names=Object.fromEntries(channels.map((k,i)=>[k,i]))
 const out={}
 for(let i=0;i<frames;i++){
  const t=i/fps,live=envelope(script.cues.talk,t)
  const data=values[i], d=dental.smooth[i]
  function read(k,def=0,r=.18){
   if(!data)return def
   const c=names[k],v=data[c],a=values[i-1]?.[c]??v,b=values[i+1]?.[c]??v
   if(!Number.isFinite(v))throw Error('Missing capture channel '+k)
   return v*(1-2*r)+r*(a+b)
  }
  const old=Object.fromEntries(Object.entries(original).map(([k,v])=>[k,v.values[i]]))
  const trust=data?clamp(.24+.54*read('confidence')):0
  const gapMP=clamp((read('gap',0,.085)-4.5)/97)
  const gapVision=.78*d[2]+.22*old.gap
  const closed=d[2]===0&&gapMP<.155||gapMP<.006&&d[2]<.19
  const gap=closed?0:live*mix(gapVision,gapMP,Math.min(.61,trust))
  const hold=smooth(gap/.125)
  const spread=clamp((read('width',188)-188)/75,-1,1.15)
  const width=live*mix(old.width,spread,trust)
  const round=live*mix(old.round,clamp(.78*read('mouthPucker')+.72*read('mouthFunnel')),trust)
  const smirk=envelope(script.cues.smirk,t)
  function corner(l){
   const side=l?'Right':'Left'
   const captured=read('mouthSmile'+side)
   const contour=clamp((-read(l?'left':'right')+2)/42,-.19,1.1)
   const zygomatic=clamp((128-read(l?'cheekL':'cheekR',128))/28)
   const estimate=.45*captured+.41*contour+.14*zygomatic
   return clamp(mix(l?old.left:old.right,estimate,live*trust*(1-.5*smirk)),-.12,1)
  }
  const left=corner(true),right=corner(false)
  const cheek=live*clamp((256-read('cheekL',128)-read('cheekR',128))/53)
  const squint=clamp(old.squint+live*(.21*cheek+.16*read('eyeSquintRight')+.14*read('eyeSquintLeft')))
  const lift=live*clamp((read('mouthUpperUpLeft')+read('mouthUpperUpRight'))*.44+cheek*.12)
  const bias=live*mix(old.bias,clamp(read('bias')/14,-1,1),trust)
  const arch=live*clamp((read('shoulder')/Math.max(9,read('gap',9))-.78)*5,-.8,1)
  const span=hold*clamp(read('inkSpan',.66,.25)*1.12)
  const upperTeeth=hold*clamp(mix(d[0],read('ivory',0,.2),trust*.79),0,.87)
  const lowerTeeth=hold*clamp(mix(d[1],read('bottom',0,.19),trust*.67),0,Math.min(.43,.88-upperTeeth))
  const pose={...old,gap,width,round,arch,bias,left,right,squint,cheek,lift,span,upperTeeth,lowerTeeth}
  delete pose.breath;delete pose.pulse
  for(const [k,v] of Object.entries(pose)){
   if(!Number.isFinite(v))throw Error('Non-finite '+k+' at '+i)
   ;(out[k]??={fps,values:[]}).values.push(+v.toFixed(5))
  }
 }
 return out
}
