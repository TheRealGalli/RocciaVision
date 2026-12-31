import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-8,x+' != '+y)
const at=[17,-11,6],L=.8
const rail={name:'rail',at,size:[80,2,3],density:7800}
const tilt=Math.atan2(3,4)*180/Math.PI
const design={unit:'cm',parts:[{...rail,rotate:[0,0,tilt]}]}
const options={part:'rail',axis:'x',loadAxis:'y',support:'cantilever',forceN:12,youngGPa:200,uniformNPerM:10,samples:5}

// Independent reference from equilibrium and curvature. The 30 × 20 mm
// section has EI = 4000 N m² and a section modulus of 2000 mm³.
// Simpson integration is exact on each side of the centre load because
// the lever arm times the bending moment is at most cubic.
function reference(support){
 const fixed=support==='cantilever',reaction=(12+10*L)/2
 const moment=x=>fixed?12*(L-x)+5*(L-x)**2:reaction*x-5*x*x-12*Math.max(0,x-L/2)
 function integral(x){
   const f=t=>(x-t)*moment(t)/4000
   const span=(a,b)=>(b-a)*(f(a)+4*f((a+b)/2)+f(b))/6
   return x<=L/2?span(0,x):span(0,L/2)+span(L/2,x)
 }
 const slope=fixed?0:integral(L)/L
 return x=>({M:moment(x),mm:1000*(fixed?integral(x):slope*x-integral(x))})
}

for(const support of ['cantilever','simplySupported']){
 const {profile}=design3d({design,bending:{...options,support}}).bending
 assert.equal(profile.length,5)
 const solve=reference(support)
 for(const [i,row] of profile.entries()){
   const x=L*i/4,{M,mm}=solve(x)
   near(row.fraction,i/4)
   near(row.xM,x)
   near(row.momentNm,M)
   near(row.stressMPa,M/2)
   near(row.deflectionMm,mm)
   // Coordinates in cm. Local X = (4,3,0)/5 and local Y = (-3,4,0)/5.
   const along=100*(x-L/2)
   near(row.point[0],at[0]+.8*along-.6*mm/10)
   near(row.point[1],at[1]+.6*along+.8*mm/10)
   near(row.point[2],at[2])
 }
}

// For a horizontal rail, gravity changes the world direction as well as
// the magnitude. Compare the free end with the scalar estimate.
const weighted=design3d({design:{unit:'cm',parts:[rail]},bending:{...options,selfWeight:true}}).bending
const tip=weighted.profile.at(-1)
assert(tip.deflectionMm>reference('cantilever')(L).mm)
near(tip.deflectionMm,weighted.maxDeflectionMm)
near(tip.point[0],at[0]+40)
near(tip.point[1],at[1]-tip.deflectionMm/10)
near(tip.point[2],at[2])
for(const samples of [1,4,5.5,35])assert.throws(()=>design3d({design,bending:{...options,samples}}),/bending|samples/)
console.log('Bending profile OK · integrated curvature, rotated centreline, gravity, sample limits')
