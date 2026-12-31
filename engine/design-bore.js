// Parallel cylindrical fit. Shaft and hole inputs are signed deviations
// on diameters, while position errors bound relative movement of the axes.
// The two diameter limits and the positioning bounds vary independently.
import {fields,requireDesign as check,sub,dot} from './design-geometry.js'

function boreLimits(options,a,b,read){
 fields(options,['shaft','hole','radial','axial','minOverlap','thermal'],'bore.fit')
 function range(key){
   const q=options[key]
   if(q===undefined)return [0,0]
   check(Array.isArray(q)&&q.length===2,'bore.fit.'+key+' needs [lower,upper] diameter deviations')
   const lo=read(q[0],'fit.'+key+'[0]'),hi=read(q[1],'fit.'+key+'[1]')
   check(lo<=hi,'bore.fit.'+key+' needs ordered diameter deviations')
   return [lo,hi]
 }
 function error(key){
   const x=options[key]===undefined?0:read(options[key],'fit.'+key)
   check(x>=0,'bore.fit.'+key+' must be nonnegative')
   return x
 }
 const shaft=range('shaft'),hole=range('hole')
 check(a.radius+shaft[0]/2>a.innerRadius,'bore.fit.shaft removes the shaft wall')
 check(b.innerRadius+hole[0]/2>0&&b.innerRadius+hole[1]/2<b.radius,'bore.fit.hole removes the bore or wall')
 const limits={shaft,hole,radial:error('radial'),axial:error('axial'),minOverlap:error('minOverlap')}
 if(options.thermal!==undefined){
   const t=options.thermal
   fields(t,['deltaK','shaftPPM','holePPM'],'bore.fit.thermal')
   check(Array.isArray(t.deltaK)&&t.deltaK.length===2,'bore.fit.thermal.deltaK needs [low,high]')
   const deltaK=Array.from(t.deltaK,(x,i)=>read(x,'fit.thermal.deltaK['+i+']'))
   check(deltaK[0]<=deltaK[1],'bore.fit.thermal.deltaK must be ordered')
   const shaftPPM=read(t.shaftPPM,'fit.thermal.shaftPPM'),holePPM=read(t.holePPM,'fit.thermal.holePPM')
   for(const d of deltaK)check(1+shaftPPM*d/1e6>0&&1+holePPM*d/1e6>0,
     'bore.fit.thermal requires positive diameter factors throughout deltaK')
   limits.thermal={deltaK,shaftPPM,holePPM}
 }
 return limits
}

// Both components see the same temperature change. Positive scale
// factors keep the diameter corners ordered. Each corner is affine in
// deltaK, so the two ends suffice even when both extrema occur at one end.
function thermalRange(fit,a,b,bounds){
 const {shaft,hole,thermal}=bounds
 const {deltaK:[lo,hi],shaftPPM,holePPM}=thermal
 const reference=fit.diametral,criticalK=[]
 bounds.radialRates=[]
 fit.diametral=reference.map((gap,i)=>{
   const slope=shaftPPM===holePPM?gap*shaftPPM:
     (2*b.innerRadius+hole[i])*holePPM-(2*a.radius+shaft[1-i])*shaftPPM
   const change=(i===0?slope<0:slope>0)?hi:lo
   bounds.radialRates.push(slope/2e6)
   criticalK.push(change)
   return gap+slope*change/1e6
 })
 fit.thermal={...thermal,criticalK,reference}
}

// Intersect the input range with each affine radial inequality. The
// tightest gap for each inequality is known at one temperature endpoint.
// Axial engagement and any other checks remain independent requirements.
export function radialWindow(bounds,low,high,min,max,tolerance){
 let [lo,hi]=bounds.thermal.deltaK
 const [a,b]=bounds.radialRates
 function restrict(margin,rate){
   if(margin>=0)return true
   if(!rate)return false
   if(rate>0)lo=Math.max(lo,bounds.thermal.deltaK[0]-margin/rate)
   else hi=Math.min(hi,bounds.thermal.deltaK[1]-margin/rate)
   return lo<=hi
 }
 if(!restrict(low-(min-tolerance),a))return null
 if(max!==undefined&&!restrict(max+tolerance-high,-b))return null
 return [lo,hi]
}

export function designBore(a,b,options,read,saveLimits){
 check(a.height&&b.innerRadius>0,'bore needs a cylindrical shaft a and a hollow cylinder b')
 const bounds=options===undefined?null:boreLimits(options,a,b,read)
 if(bounds)saveLimits?.(bounds)
 const [X,Y,Z]=b.axes,d=sub(a.center,b.center)
 const sine=Math.hypot(dot(a.axes[1],X),dot(a.axes[1],Z))
 if(sine>4*Number.EPSILON)return {value:null,reason:'axes not parallel'}
 const eccentricity=Math.hypot(dot(d,X),dot(d,Z)),distance=Math.abs(dot(d,Y))
 // At axial tangency, conversion between units and projection onto a
 // rotated axis can leave a few positive ulps. Only cancel subtraction
 // noise, independently of the user's fit and constraint tolerances.
 const reach=(a.height+b.height)/2
 const projection=d.reduce((sum,v,i)=>sum+Math.abs(v*Y[i]),0)
 function engagement(x){
   const edge=reach-x
   const noise=8*Number.EPSILON*(reach+projection+x+(bounds?.axial??0))
   return Math.abs(edge)<=noise?0:Math.min(a.height,b.height,edge)
 }
 const overlap=engagement(distance)
 const gap=b.innerRadius-a.radius,nominal=gap-eccentricity
 if(!bounds){
   if(overlap<=0)return {value:null,reason:'no axial overlap',overlap}
   return {value:nominal,eccentricity,overlap}
 }
 const {shaft,hole,axial,radial,minOverlap}=bounds
 const fit={diametral:[2*gap+(hole[0]-shaft[1]),2*gap+(hole[1]-shaft[0])]}
 if(bounds.thermal)thermalRange(fit,a,b,bounds)
 fit.radial=[fit.diametral[0]/2-(eccentricity+radial),fit.diametral[1]/2-Math.max(0,eccentricity-radial)]
 fit.overlap=[Math.max(0,engagement(distance+axial)),Math.max(0,engagement(Math.max(0,distance-axial)))]
 const result={value:fit.radial[0],nominal,eccentricity,overlap,fit,minOverlap}
 if(fit.overlap[0]<=0)return {...result,value:null,reason:overlap<=0?'no axial overlap':'axial overlap not guaranteed'}
 return result
}
