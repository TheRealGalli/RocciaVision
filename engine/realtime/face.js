// Adapt MediaPipe Tasks results to a Vision rig. Use the original frame here.
// If the preview is mirrored, mirror the whole composition once, after tracking.
const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v))
const xy=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)
const oval=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,
  152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]

function measure(points,aspect){
 const l=points[33],r=points[263],top=points[10],bottom=points[152]
 if(!xy(l)||!xy(r)||!xy(top)||!xy(bottom))return null
 // Compute angles in square pixels. MediaPipe z is relative, in width units.
 const dx=(r.x-l.x)*aspect,dy=r.y-l.y,eyes=Math.hypot(dx,dy)
 if(eyes<1e-6)return null
 const c=dx/eyes,s=dy/eyes
 const u=p=>(p.x-l.x)*aspect*c+(p.y-l.y)*s
 const v=p=>(p.y-l.y)*c-(p.x-l.x)*aspect*s
 const length=v(bottom)-v(top)
 if(!(length>1e-6))return null
 // The projected oval, measured in the eye frame, follows changes of roll
 // without the artificial growing and shrinking of an axis-aligned box.
 let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity
 for(const i of oval){
  const p=points[i]
  if(!xy(p))continue
  const x=u(p),y=v(p)
  x0=Math.min(x0,x);x1=Math.max(x1,x)
  y0=Math.min(y0,y);y1=Math.max(y1,y)
 }
 const w=x1-x0,h=y1-y0
 if(!(w>1e-6&&h>1e-6&&Number.isFinite(w+h)))return null
 const mx=(x0+x1)/2,my=(y0+y1)/2
 let yaw=0,pitch=0
 if([l,r,top,bottom].every(p=>Number.isFinite(p.z))){
  // Estimate facing from the normal to the eye and forehead–chin axes.
  // Remove horizontal motion of the chin before solving vertical tilt.
  const du=(r.z-l.z)*aspect/eyes
  const dv=((bottom.z-top.z)*aspect-du*(u(bottom)-u(top)))/length
  yaw=Math.atan(du)
  pitch=Math.atan2(dv,Math.hypot(1,du))
 }else if(xy(points[1])){
  // Coarse fallback for 2D landmark sources. Neutral nose at 55% of height.
  yaw=Math.atan(2*(u(points[1])-mx)/w)
  pitch=Math.atan(2*((v(points[1])-y0)/h-.55))
 }
 return {x:clamp(l.x+(mx*c-my*s)/aspect),y:clamp(l.y+mx*s+my*c),
  width:clamp(w/aspect),height:clamp(h),roll:Math.atan2(dy,dx),yaw,pitch}
}

function expression(categories){
 const values=Object.create(null)
 if(Array.isArray(categories))for(const item of categories)
  if(typeof item?.categoryName==='string'&&Number.isFinite(item.score))values[item.categoryName]=clamp(item.score)
 const value=k=>values[k]??0
 // Same image-side convention as asExpression in engine/face-curves.js.
 const brow=side=>clamp(value('browOuterUp'+side)+.5*value('browInnerUp')-value('browDown'+side),-1)
 return {blinkL:value('eyeBlinkRight'),blinkR:value('eyeBlinkLeft'),
  browL:brow('Right'),browR:brow('Left'),jaw:value('jawOpen'),
  smile:.5*(value('mouthSmileLeft')+value('mouthSmileRight'))}
}

// Call once per tracked frame with the media time in seconds. A missing face,
// a seek or a pause longer than 250 ms starts a fresh track, never a long tween.
export class FaceTracker{
 #last=null
 #time=0
 #aspect
 constructor({aspect=1}={}){
  if(!(Number.isFinite(aspect)&&aspect>0))throw RangeError('FaceTracker needs a positive video width/height aspect')
  this.#aspect=aspect
 }
 reset(){this.#last=null;this.#time=0}
 update(t,result){
  if(!Number.isFinite(t))throw TypeError('FaceTracker needs a finite time in seconds')
  const points=result?.faceLandmarks?.[0]
  const pose=points&&measure(points,this.#aspect)
  if(!pose){this.reset();return null}
  const out=Object.assign(pose,expression(result.faceBlendshapes?.[0]?.categories))
  const dt=t-this.#time,last=this.#last
  if(last&&dt>=0&&dt<=.25){
   // Continuous-time one-pole filters. A blink must survive even a short closure.
   const slow=-Math.expm1(-dt/.04),fast=-Math.expm1(-dt/.012)
   for(const k in out){
    const a=k==='blinkL'||k==='blinkR'||k==='jaw'?fast:slow
    let d=out[k]-last[k]
    if(k==='roll')d=Math.atan2(Math.sin(d),Math.cos(d))
    out[k]=last[k]+a*d
   }
   out.roll=Math.atan2(Math.sin(out.roll),Math.cos(out.roll))
  }
  this.#time=t
  this.#last={...out}
  return out
 }
}

// Hands are named by the detector's handedness label, never by list order.
// Suppress ambiguous duplicate labels rather than reassigning a fingertip
// to the other hand. Keep depth relative to the wrist, not scene distance.
export function handPoints(result){
 const hands=result?.landmarks,labels=result?.handedness??result?.handednesses
 if(!Array.isArray(hands)||!Array.isArray(labels))return []
 const points=[]
 for(const side of ['left','right']){
  let match=-1
  for(let i=0;i<hands.length;i++){
   const name=labels[i]?.[0]?.categoryName
   if(typeof name!=='string'||name.toLowerCase()!==side)continue
   if(match!==-1){match=-1;break}
   match=i
  }
  if(match<0)continue
  for(const [index,finger] of [[8,'index'],[4,'thumb']]){
   const p=hands[match]?.[index]
   if(!xy(p)||p.x<0||p.x>1||p.y<0||p.y>1)continue
   points.push({id:side+'-'+finger,x:p.x,y:p.y,z:Number.isFinite(p.z)?clamp(p.z,-2,2):0})
  }
 }
 return points
}
