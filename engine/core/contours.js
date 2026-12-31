// Canonical, actor-relative measurements. L/R here mean image left/right.
// A directable silhouette remains usable across characters and frame sizes.
const clamp=(v,l=0,h=1)=>Math.max(l,Math.min(h,v))
const ease=x=>clamp(x)**2*(3-2*clamp(x))
const q=(xs,f)=>xs.sort((a,b)=>a-b)[Math.floor((xs.length-1)*f)]
export function contourSignals(c,detail){
 const {fps,rows,channels}=c
 if(c.format!=='vision-contours-1'||JSON.stringify(c.signature[0])!==JSON.stringify(detail.key)||
    c.first!==detail.key[3]||rows.length!==detail.key[4]||fps!==detail.key[5])throw Error('Different capture or time interval')
 const valid=rows.filter(Boolean)
 if(!valid.length||valid.some(r=>r.length!==channels.length||!r.every(Number.isFinite)))throw Error('Bad contours')
 const index=Object.fromEntries(channels.map((name,i)=>[name,i]))
 const ref=(key,u=.5)=>q(valid.map(r=>r[index[key]]),u)
 const rest=Object.fromEntries(['cheekL','cheekR','browL','browR','lipShift','lipLower','lipUpper','protrudeU','jawHeight','browInnerUp','eyeLookOutRight','eyeLookInLeft'].map(k=>[k,ref(k)]))
 const out={}
 for(let i=0;i<rows.length;i++){
   // No offset across closures. Smooth high frequency skin jitter separately.
   const v=(key,wide=false)=>{
    let sum=0,w=0
    for(let d=-2;d<=2;d++){
     const a=rows[i+d]?.[index[key]]
     if(a===undefined)continue
     const f=(wide?[1,3,5,3,1]:[0,1,7,1,0])[d+2];sum+=a*f;w+=f
    }
    return w?sum/w:rest[key]??0
   }
   const signals={}
   const height=Math.max(0,v('lower5')-v('upper5'))
   for(let j=0;j<=10;j++){
    const a=v('upper'+j),b=v('lower'+j)
    signals['u'+j]=clamp(a-v('upper5'),-45,25)
    signals['v'+j]=clamp((b-a)/Math.max(3,height),0,1.3)
   }
   signals.fit=rows[i]?ease((height-3)/11):0
   for(const side of ['L','R']){
    const actor=side==='L'?'Right':'Left'
    const z=k=>v(k+actor,true)
    signals['zygo'+side]=clamp(.65*(rest['cheek'+side]-v('cheek'+side,true))/21+.35*z('mouthSmile'),-.23,1)
    signals['orb'+side]=clamp((v('lid'+side,true)+28)/17,-.22,.64)
    signals['fore'+side]=clamp((rest['brow'+side]-v('brow'+side,true))/12+z('browOuterUp')-z('browDown'),-1,1)
    signals['press'+side]=clamp(z('mouthPress')+.5*z('mouthRollLower'))
    signals['upperLip'+side]=z('mouthUpperUp')
   }
   signals.jawLine=clamp((v('jawHeight',true)-rest.jawHeight)/32,-1,1)
   signals.slide=clamp(v('lipShift',true)-rest.lipShift,-8,8)
   signals.innerBrow=clamp(2*(v('browInnerUp',true)-rest.browInnerUp),-1,1)
   signals.pout=clamp((rest.protrudeU-v('protrudeU',true))/8,-1,1)
   signals.lowerPad=clamp((v('lipLower',true)-rest.lipLower)/12,-1,1)
   signals.upperPad=clamp((v('lipUpper',true)-rest.lipUpper)/8,-1,1)
   signals.look=clamp((rest.eyeLookOutRight+rest.eyeLookInLeft-v('eyeLookOutRight',true)-v('eyeLookInLeft',true))*8,-2,2)
   for(const [k,val] of Object.entries(signals)){
    if(!Number.isFinite(val))throw Error('Missing contour measurement '+k)
    ;(out[k]??={fps,values:[]}).values.push(+val.toFixed(5))
   }
 }
 return out
}
