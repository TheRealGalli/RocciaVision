// Axisymmetric, coaxial section test. Radii, heights and errors use one declared unit.
const units=['um','mm','cm','m','in']
const limit=1e8
const coordinate={type:'number',minimum:-limit,maximum:limit}
const length={...coordinate,minimum:0}
const profile={type:'array',minItems:2,maxItems:128,
 items:{type:'array',minItems:2,maxItems:2,items:coordinate,description:'[z, radius] with strictly increasing z and nonnegative radius'}}
const object=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false})
const pair={open:profile,closed:profile}
export const seatCheckSchema=object({
 unit:{type:'string',enum:units},stone:profile,
 seat:object({z:coordinate,inner:length,outer:length}),
 prongs:{oneOf:[
  object({count:{type:'integer',minimum:1,maximum:64},...pair}),
  object({rim:{type:'boolean',enum:[true]},...pair}),
  {type:'array',minItems:1,maxItems:64,items:object({angle:{type:'number',minimum:0,exclusiveMaximum:360},...pair})}
 ]},
 tolerance:length,clearance:length
},['unit','stone','seat','prongs','tolerance'])

function check(ok,message){if(!ok)throw Error('seat_check: '+message)}
function fields(v,keys,label){
 check(v && typeof v==='object' && !Array.isArray(v),label+' must be an object')
 for(const k of Object.keys(v))check(keys.includes(k),'unknown key '+label+'.'+k)
}
function number(v,label,min=-limit){
 check(Number.isFinite(v)&&v>=min&&v<=limit,label+' must be a number in ['+min+', '+limit+']')
}
function validate(p,label){
 check(Array.isArray(p)&&p.length>=2&&p.length<=128,label+' needs 2 to 128 points')
 let last=-Infinity
 for(const q of p){
  check(Array.isArray(q)&&q.length===2,label+' expects [z,radius]')
  number(q[0],label+'.z')
  number(q[1],label+'.radius',0)
  check(q[0]>last,label+' needs strictly increasing z')
  last=q[0]
 }
}
function expand(prongs){
 if(Array.isArray(prongs)){
  check(prongs.length>=1&&prongs.length<=64,'use 1 to 64 prongs')
  const seen=new Set()
  for(const p of prongs){
   fields(p,['angle','open','closed'],'prong')
   check(Number.isFinite(p.angle)&&p.angle>=0&&p.angle<360,'angle in [0,360)')
   check(!seen.has(p.angle),'duplicate angle')
   seen.add(p.angle)
  }
  return prongs
 }
 if(prongs?.rim===true){
  fields(prongs,['rim','open','closed'],'prongs')
  return [{angle:null,open:prongs.open,closed:prongs.closed}]
 }
 fields(prongs,['count','open','closed'],'prongs')
 check(Number.isInteger(prongs.count)&&prongs.count>=1&&prongs.count<=64,'count must be 1 to 64')
 return Array.from({length:prongs.count},(_,i)=>({angle:360*i/prongs.count,open:prongs.open,closed:prongs.closed}))
}

function radius(p,z){
 let i=1
 while(p[i][0]<z)i++
 const [a,r]=p[i-1],[b,s]=p[i]
 return z===b?s:r+(s-r)*((z-a)/(b-a))
}
function overlapHeights(a,b,c){
 const lo=Math.max(a[0][0],b[0][0]),hi=Math.min(a.at(-1)[0],b.at(-1)[0])
 if(lo>=hi)return []
 return [...new Set([...a,...b,...c].map(q=>q[0]).filter(z=>z>=lo&&z<=hi))].sort((x,y)=>x-y)
}

// A rigid axial lift d visits all pairs (a,b) with b>=a and d=b-a.
// The gap is affine in each segment pair. Its extrema are at knot pairs
// or on the diagonal b=a, already covered by the static minimum.
function swept(stone,metal,rest,threshold,epsilon){
 if(metal.at(-1)[0]<=stone[0][0])return null
 let best=rest
 let first=rest&&rest.gap<threshold-epsilon?0:Infinity,last=first===0?0:-Infinity
 function record(d){
  if(d<0)return
  first=Math.min(first,d)
  last=Math.max(last,d)
 }
 // Clipping the segment-pair rectangles to gap < threshold can add
 // vertices on their edges. Track the earliest and last violating lifts.
 function edge(d,gap,otherD,otherGap){
  if((gap<threshold-epsilon)===(otherGap<threshold-epsilon))return
  const t=(threshold-gap)/(otherGap-gap)
  record(d+(otherD-d)*Math.min(1,Math.max(0,t)))
 }
 for(let i=0;i<stone.length;i++){
  const [a,r]=stone[i]
  for(let j=0;j<metal.length;j++){
   const [b,s]=metal[j],d=b-a,gap=s-r
   if(d>=0&&(!best||gap<best.gap))best={gap,z:b,lift:d}
   if(gap<threshold-epsilon)record(d)
   if(i)edge(d,gap,b-stone[i-1][0],s-stone[i-1][1])
   if(j)edge(d,gap,metal[j-1][0]-a,metal[j-1][1]-r)
  }
 }
 if(!best)return null
 return {...best,firstLimitLift:Number.isFinite(first)?first:null,lastLimitLift:Number.isFinite(last)?last:null}
}

// Radial interpolation, with both profiles sharing their Z interval.
// At fixed Z an affine closure can't overshoot the two endpoint poses.
function inspect(stone,p,tolerance,clearance,epsilon,index){
 const {angle,open,closed}=p
 validate(open,'open');validate(closed,'closed')
 check(open[0][0]===closed[0][0]&&open.at(-1)[0]===closed.at(-1)[0],'open and closed must span the same z interval')
 const heights=overlapHeights(stone,open,closed)
 const poses=[0,.5,1].map(phase=>{
  let best=null
  for(const z of heights){
   const gap=(1-phase)*radius(open,z)+phase*radius(closed,z)-radius(stone,z)
   if(!best||gap<best.gap)best={gap,z,lift:0}
  }
  return best
 })
 const insertion=swept(stone,open,poses[0],clearance,epsilon),extraction=swept(stone,closed,poses[2],-tolerance,epsilon)
 const contact=poses[2]!==null && Math.abs(poses[2].gap)<=tolerance+epsilon
 const penetrates=poses.some(q=>q && q.gap < -tolerance-epsilon)
 const blocks=!penetrates && extraction!==null && extraction.gap < -tolerance-epsilon
 return {index,angle,open:poses[0],half:poses[1],closed:poses[2],insertion,extraction,contact,penetrates,blocks}
}

// The seat occupies the annulus z<=seat.z. The lowest stone section reaching
// past its bore determines the first contact in a vertical descent.
function bearing(stone,seat,tolerance,epsilon,axialEpsilon){
 const {inner,outer}=seat
 const i=stone.findIndex(q=>q[1]>inner+epsilon)
 if(i<0)return {pass:false,gap:null,contactRadius:null,width:0}
 let [z,r]=stone[i]
 if(i>0){
  const [a,b]=stone[i-1]
  z=a+(z-a)*Math.max(0,(inner-b)/(r-b))
  r=inner
 }
 const gap=z-seat.z
 return {pass:Math.abs(gap)<=tolerance+axialEpsilon,gap,contactRadius:Math.min(outer,r),width:Math.min(outer,r)-inner}
}
function minGap(values){
 let gap=null
 for(const v of values)if(v&&(gap===null||v.gap<gap))gap=v.gap
 return gap
}
function spread(parts){
 if(!parts.length)return 360
 if(parts[0].angle===null)return 0
 const a=parts.map(p=>p.angle).sort((a,b)=>a-b)
 return Math.max(...a.map((x,i)=>(a[i+1]??a[0]+360)-x))
}

export function seatCheck(input){
 fields(input,Object.keys(seatCheckSchema.properties),'input')
 const {unit,stone,seat,tolerance,clearance=tolerance}=input
 check(units.includes(unit),'unit must be '+units.join(', '))
 number(tolerance,'tolerance',0)
 number(clearance,'clearance',0)
 validate(stone,'stone')
 check(stone.some(q=>q[1]>0),'stone must have positive radius')
 fields(seat,['z','inner','outer'],'seat')
 number(seat.z,'seat.z');number(seat.inner,'seat.inner',0);number(seat.outer,'seat.outer',0)
 check(seat.outer>seat.inner,'seat.outer must exceed seat.inner')
 const epsilon=Number.EPSILON*32*Math.max(...stone.map(q=>q[1]))
 const axialEpsilon=Number.EPSILON*32*Math.max(...stone.map(q=>Math.abs(q[0])),Math.abs(seat.z))
 const support=bearing(stone,seat,tolerance,epsilon,axialEpsilon)
 const prongs=expand(input.prongs).map((p,i)=>inspect(stone,p,tolerance,clearance,epsilon,i))
 const openGap=minGap(prongs.map(p=>p.insertion))
 const insertion={pass:(openGap===null||openGap+epsilon>=clearance)&&(support.gap===null||support.gap>=-tolerance-axialEpsilon),
  minGap:openGap,clearance}
 const penetrations=prongs.filter(p=>p.penetrates).map(p=>p.index)
 const missing=prongs.filter(p=>!p.contact&&!p.penetrates).map(p=>p.index)
 const closure={pass:!penetrations.length&&!missing.length,minGap:minGap(prongs.flatMap(p=>[p.open,p.closed])),penetrations,missing}
 const engaged=prongs.filter(p=>p.blocks&&p.contact)
 const maxGapDegrees=spread(engaged)
 const retention={pass:maxGapDegrees<180 && !penetrations.length,
  engaged:engaged.map(p=>p.index),maxGapDegrees}
 const issues=[]
 if(!insertion.pass)issues.push('insertion-blocked')
 if(!support.pass)issues.push(support.gap!==null&&support.gap<0?'seat-interference':'support-missing')
 if(penetrations.length)issues.push('closure-interference')
 if(missing.length)issues.push('missing-contact')
 if(!retention.pass)issues.push('insufficient-axial-capture')
 return {pass:!issues.length,unit,tolerance,insertion,support,closure,retention,prongs,issues,
  limits:['Coaxial piecewise-linear profiles, radial closure and axial translation only.',
   'Signed radial gaps, axial seat gap and angular coverage. No tilt, lateral escape, contact forces, adjacent seats or material simulation.',
   'Geometric screening only. No manufacturing clearance or retention certification.']}
}
