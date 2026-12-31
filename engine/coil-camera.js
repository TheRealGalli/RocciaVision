// The folded street frames the whole drawing. At street level the spectator
// is back inside it. Ease between these two compositions by curvature, so a
// cue, a reverse move and a random seek all use the same camera at a given bend.
const rad=Math.PI/180
const smooth=(a,b,x)=>{
 const u=Math.max(0,Math.min(1,(x-a)/(b-a)))
 return u*u*(3-2*u)
}
const weight=c=>smooth(0,.14,c)*(1-smooth(.39,.96,c))
export function coilDistance(pair,coil){
 if(typeof coil==='number')return pair[0]+(pair[1]-pair[0])*weight(coil)
 if(typeof coil!=='string')throw Error('camera unfold: use a coil expression, not integrated speed')
 const w='smooth(0,.14,('+coil+'))*(1-smooth(.39,.96,('+coil+')))'
 return 'mix('+pair[0]+','+pair[1]+','+w+')'
}

// Same coordinate transform as w_model. The fit samples architecture,
// including the outer faces, rather than a sphere containing empty space.
function projection(c,set){
 const r=Math.max(100,Math.min(10000,set.coilSpan??1670))/(2*Math.PI),k=c/r
 const shear=Math.max(-2,Math.min(2,set.coilShear??.72))*smooth(0,1,c)
 const spin=(set.coilSpin??0)*c*rad,tilt=(set.coilTilt??74)*c*rad
 const cs=Math.cos(spin),sn=Math.sin(spin),ct=Math.cos(tilt),st=Math.sin(tilt)
 return (x,y,z)=>{
   const a=(z+y*shear)*k,dist=x/(1+900*k)+1/k
   const u=dist*Math.cos(a)-1/k+c*r,v=dist*Math.sin(a),w=y*(1-.98*c)
   const depth=u*sn+v*cs
   return [u*cs-v*sn,w*ct+depth*st,depth*ct-w*st]
 }
}
export function streetCamera(street,set){
 const {distance,lens,target}=street.motion
 const fixed=['coilSpan','coilTilt','coilSpin','coilShear'].every(k=>set[k]===undefined||Number.isFinite(set[k]))
 const anchors=[]
 // Sample both boundary copies of repeated strokes. Retain intermediate
 // points on long segments because a curved edge can extend past its ends.
 for(const {points,closed,repeat} of street.strokes){
   for(const n of repeat?[0,repeat.count-1]:[0]){
     for(let j=1;j<points.length+Number(!!closed);j++){
       const a=points[j-1],b=points[j%points.length]
       const count=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])/75)
       for(let i=0;i<=count;i++)anchors.push(a.map((x,k)=>x+(b[k]-x)*i/count+(n?repeat.step[k]*n:0)))
     }
   }
 }
 const ratio=lens/482
 // Each projected edge constrains distance + or - ratio * target.
 // The tightest pair of opposite constraints gives the best fixed pan
 // at peak curvature, without following noisy per-frame extrema.
 const side=[-Infinity,-Infinity,-Infinity,-Infinity]
 // 540 local pixels per half short side. Allow for point size, shutter
 // and sampling error. Leave the final street view free to fill the sides.
 for(let i=5;i<=40;i++){
   const c=i/50,project=projection(c,fixed?set:{})
   const w=weight(c)
   for(const p of anchors){
     const [x,y,z]=project(...p)
     const depth=z-target[2]+24-distance
     const dx=ratio*(x-target[0]),dy=ratio*(y-target[1])
     side[0]=Math.max(side[0],(depth+dx)/w)
     side[1]=Math.max(side[1],(depth-dx)/w)
     side[2]=Math.max(side[2],(depth+dy)/w)
     side[3]=Math.max(side[3],(depth-dy)/w)
   }
 }
 const peak=Math.max(0,(side[0]+side[1])/2,(side[2]+side[3])/2)
 const targetEnd=target.map((v,i)=>i===2?v:Math.round(v+(side[2*i]-side[2*i+1])/(2*ratio)))
 return {...street.motion,targetEnd,distance:[distance,distance+Math.ceil(peak+2)]}
}
