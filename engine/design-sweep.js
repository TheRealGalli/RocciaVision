// Exact geometric candidates along a straight relative translation.
// All lengths, including the signed gap, stay in the design's unit.
import {boxClearance} from './design-box-clearance.js'
import {dot,sub} from './design-geometry.js'
import {boxLine,line} from './core/linear-sweep.js'
const sphere=p=>!p.size&&!p.height
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))

function inBoxFrame(box,d,v,radius,measure){
 return boxLine(box.axes.map(u=>dot(d,u)),box.axes.map(u=>dot(v,u)),
   box.size.map(x=>x/2),radius,measure)
}

export function sphereBoxWindow(ball,box,k,travel,tolerance){
 const v=[0,0,0]
 v[k]=travel
 return inBoxFrame(box,sub(ball.center,box.center),v,ball.radius-tolerance,false)
}

export function linear(j){
 return !j||(!j.parent&&j.angles.every(x=>x===0)&&(j.stage||j.drive==='p'||j.drive==='1-p'))
}
export function shift(j,p){
 if(!j)return [0,0,0]
 const s=j.stage
 const w=s?(p<=s.from?0:p>=s.to?1:(p-s.from)*s.rate):j.drive==='p'?p:1-p
 const weight=s?.assemble?1-w:w
 return j.travel.map(v=>weight*v)
}
function minimum(part,other,a,b){
 const times=new Set([0,1])
 for(const j of [a,b])if(j?.stage){times.add(j.stage.from);times.add(j.stage.to)}
 const cuts=[...times].sort((a,b)=>a-b),d=sub(part.center,other.center)
 let best
 for(let i=1;i<cuts.length;i++){
   const l=cuts[i-1],r=cuts[i]
   const start=sub(shift(a,l),shift(b,l)),end=sub(shift(a,r),shift(b,r))
   const x=d.map((u,k)=>u+start[k]),v=sub(end,start)
   let hit
   if(part.size)hit=boxClearance(part,other,x,v)
   else if(other.size)hit=inBoxFrame(other,x,v,part.radius,true)
   else{
     const {speed,along,lateral}=line(x,v)
     const p=speed?clamp(-along/speed,0,1):0
     hit={p,gap:(speed?Math.hypot(lateral,along+p*speed):lateral)-(part.radius+other.radius)}
   }
   if(!best||hit.gap<best.gap)best={p:l+(r-l)*hit.p,gap:hit.gap}
 }
 return best
}

export function designSweep(layout,nominal,pairs,minGap,tolerance){
 let tested=0,unresolved=0,first,unknown
 for(const {a,b} of pairs){
   const A=layout.table.get(a).p,B=layout.table.get(b).p
   const ja=nominal.get(a),jb=nominal.get(b)
   if(A.height||B.height||!linear(ja)||!linear(jb)){
     unresolved++
     unknown??={a,b,reason:A.height||B.height?'unsupportedPair':'unsupportedMotion'}
     continue
   }
   tested++
   const hit=sphere(A)||B.size?minimum(A,B,ja,jb):minimum(B,A,jb,ja)
   if(!first||hit.gap<first.gap||hit.gap===first.gap&&hit.p<first.p)first={a,b,...hit}
 }
 const gap=first?.gap
 const status=gap< -tolerance?'interference':gap<=tolerance?'touching':
   gap<minGap-tolerance?'belowMinimum':unresolved?'unresolved':'clear'
 return {status,minimum:first??null,tested,unresolved,...(unknown?{unknown}:{})}
}
