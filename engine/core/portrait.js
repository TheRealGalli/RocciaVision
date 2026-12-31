// Original sculpt for the point stage. Coordinates in cloud units, y up, z forward.
// No random seed, source files, images or external models. The same index always
// samples the same material point, even when the point budget changes.
export const portraitRig=Object.freeze({
  mouth:Object.freeze([0,-230]), eyes:Object.freeze([108,35]),
  mouthWidth:174,eyeWidth:104,eyeTilt:4,front:65
})
export const portraitParts=Object.freeze({
  skin:0,lips:1,lids:2,brows:3,ears:4,sclera:5,iris:6,pupil:7,nostrils:8
})
export const eyeCenter=Object.freeze([108,35,206])
export const eyeRadius=54

const {sin,cos,sqrt,exp,abs,max,min,asin,atan2,PI,hypot}=Math
const sq=x=>x*x, gauss=x=>exp(-x*x), mix=(a,b,t)=>a+(b-a)*t
const sm=t=>t<=0?0:t>=1?1:t*t*(3-2*t)
const edge=(v,lo,hi)=>sm((v-lo)/(hi-lo))

// Horizontal sections, from the underside of the chin to the crown.
// height · half-width · facial plane · occipital plane
const sections=[
  [-450,0,142,142],[-446,41,176,112],[-433,81,204,82],
  [-407,128,227,35],[-374,172,232,-36],[-333,209,232,-98],
  [-286,235,230,-149],[-225,254,232,-191],[-151,267,235,-238],
  [-86,281,233,-290],[-35,288,232,-328],[8,285,230,-354],
  [48,279,228,-367],[105,282,236,-372],[165,285,239,-364],
  [225,280,232,-346],[279,265,215,-320],[325,242,187,-290],
  [371,207,149,-249],[408,157,98,-194],[434,99,42,-140],
  [446,50,-2,-96],[450,0,-49,-49]
]
function section(y,k) {
  let i=0
  while(i<sections.length-2 && sections[i+1][0]<y)i++
  const a=sections[i],b=sections[i+1],p=sections[max(0,i-1)],q=sections[min(i+2,sections.length-1)]
  const h=b[0]-a[0],u=(y-a[0])/h
  const da=(b[k]-p[k])/(b[0]-p[0])*h,db=(q[k]-a[k])/(q[0]-a[0])*h
  return mix(a[k],b[k],sm(u))+u*(1-u)*((1-u)*da-u*db)
}
function cut(y) {
  const f=section(y,2),b=section(y,3)
  return [section(y,1),(f+b)*.5,(f-b)*.5]
}

// Evaluate one side of the face. The lid and the visible globe meet at the
// same almond-shaped opening. The lips part along a real gap in the surface.
function relief(x,y,z,info) {
  let ao=.88,part=0
  if (y<400 && y>-450) {
    const baseZ=z
    // Malar ridge, hollow under the cheek, jaw and chin.
    z+=22*gauss((x-158)/85)*gauss((y+47-.2*(x-140))/65)
      -11*gauss((x-190)/58)*gauss((y+159-.48*(x-165))/88)
      +12*gauss((x-201)/43)*gauss((y+249)/63)
      +18*gauss(x/103)*gauss((y+343)/60)
      -6*gauss(x/68)*gauss((y+286)/20)
      -4*gauss(x/16)*gauss((y+338)/18)
    if (y>-230) {
      // Temporal plane, orbital rim, glabella and the two planes of the forehead.
      const u=(x-108)/52, a=abs(u), v=y-35, t=(x-47)/150
      const brow=91+24*sin(PI*t*.82)-6*t*t-4*gauss((t-.03)/.19)
      const arch=gauss((y-brow)/27)*gauss((x-112)/92)
      const socket=gauss((x-108)/77)*gauss((v-4)/54)
      z+=22*arch-3*socket+9*gauss(x/32)*gauss((y-83)/40)
        +8*gauss((x-100)/87)*gauss((y-213)/76)
        -13*gauss((x-229)/45)*gauss((y-82)/105)
      ao-=.24*socket
      if (t>0 && t<1) {
        const taper=sm(t/.12)*sm((1-t)/.46),dy=y-brow
        z+=4*taper*gauss(dy/10)
        if(abs(dy)<taper*(10-3*t))part=3
      }
      if(a<2.1 && abs(v)<90) {
        const line=3.64*u, d=v-line, span=max(0,1-u*u)
        const top=15*span**.78*(1-.18*u), bot=13*span**.78*(1+.14*u)
        const upper=d>=0, rim=upper?top:bot
        const dist=hypot(max(0,a-1)*52,max(0,abs(d)-rim))
        const globe=eyeCenter[2]+sqrt(max(0,eyeRadius*eyeRadius-sq(x-108)-sq(v)))
        if(a<=1 && abs(d)<=rim) {
          const r=hypot(x-108,v-2)
          part=r<9?7:r<21?6:5
          ao=.65+.23*sm((top-d)/11)
          z=globe
        } else {
          const rimZ=eyeCenter[2]+sqrt(max(1,eyeRadius*eyeRadius-sq(min(1,a)*52)-sq(line+(upper?top:-bot))))
          const border=mix(rimZ,255-16*sq(u),edge(dist,0,13))
          const archZ=border+3*gauss((dist-5)/6)-.55*dist
          z=mix(z,archZ,1-edge(dist,0,upper?47:54))
          const fold=gauss((dist-(upper?17:24))/(upper?4.6:8))*gauss(u/1.1)
          z-=fold*(upper?3.5:1.55)
          ao+=.1*gauss((dist-7)/7)-.17*fold-.21*gauss(dist/2)
          if (dist<10)part=2
        }
      }
    }
    if(x<220 && y>-412 && y<170) {
      const lowerFace=z
      // Muzzle, philtrum and the fold that runs from the nasal wing towards the mouth.
      z+=17*gauss(x/112)*gauss((y+210)/90)
      const phil=gauss((y+181)/29)
      z+=phil*(1.9*gauss((x-14)/8)-1.4*gauss(x/13))
      const fold=gauss((x-(69-.42*(y+145)))/11)*gauss((y+174)/60)
      z-=2.2*fold
      ao-=.08*fold
      // Continuous bridge tapering into the rounded tip and the two alae.
      const ridge=gauss((y+43)/108)*sm((y+145)/55)*sm((170-y)/61)
      z+=56*ridge*gauss(x/(26+6*sm((20-y)/100)))+
        52*gauss(x/36)*gauss((y+101)/34)+
        29*gauss((x-43)/21)*gauss((y+115)/22)+
        15*gauss(x/14)*gauss((y+134)/19)
      const nost=hypot((x-32)/13,(y+131-.34*(x-32))/5.8)
      z-=9*gauss(nost)
      ao-=.44*gauss((y+139)/15)*gauss(x/57)
      if(nost<1)part=8
      if(y<-164) {
        const u=x/87,w=y+230,h=max(0,1-u*u)
        const gap=h*(4.4-1.6*gauss(x/16))
        if (h>0 && abs(w)<gap) return NaN
        const cupid=6*gauss((x-19)/12)-3*gauss(x/12)
        const upper=24*h+cupid,lower=29*h
        const a=gauss((w-10-cupid*.45)/13)
        const b=gauss((w+14)/15)
        z+=h*(18*a+16*b-6*gauss(w/4.5))-7*gauss((x-86)/12)*gauss(w/13)
        ao-=.46*gauss(w/6)*gauss(x/91)
        if(h>0 && w<upper && w>-lower)part=1
      }
      // Above the zygoma, taper the nasal field before the tear duct.
      const nasal=1-sm((y+50)/55)*sm((x-36)/20)
      z=mix(lowerFace,z,nasal*sm((220-x)/75)*sm((y+412)/100))
    }
    z=mix(baseZ,z,sm((400-y)/100)*sm((y+450)/53))
  }
  if(info){info[0]=part;info[1]=max(.05,min(1,ao))}
  return z
}

function head(theta,y,info) {
  const [radius,center,depth]=cut(y)
  const s=sin(theta),c=cos(theta),x=s*radius
  let z=center+c*depth
  if(c>0) {
    z+=.26*c*depth*s*s
    if(c>.12)z=mix(z,relief(abs(x),y,z,info),edge(c,.12,.43))
  }
  return [x,y,z]
}

// Ear cartilage. The helix curls around the antihelix, a depressed concha and a soft lobe.
function ear(u,y,info) {
  const k=(y+39)/120
  const r=sqrt(max(0,1-k*k))*(37+8*k)
  const x=285+18*k+u*r
  const radius=hypot(u*sqrt(max(0,1-k*k)),k)
  const shell=gauss((radius-.82)/.12)
  const fold=gauss((u-.29+.19*k)/.26)*gauss(k/.57)
  const hollow=gauss((u+.24)/.42)*gauss((k+.14)/.38)
  const z=-19-29*u+14*shell+10*fold-11*hollow-12*k
  if(info){info[0]=4;info[1]=.56+.31*shell-.38*hollow}
  return [x,y,z]
}

// sRGB, then metalness. Restrained variations suggest inlaid warm stone and brass.
const palette=[
  [.94,.841,.692,.12],[.78,.53,.398,.19],[.904,.746,.564,.19],[.38,.252,.14,.27],
  [.874,.747,.592,.15],[.978,.935,.814,.05],[.455,.29,.118,.36],[.043,.029,.022,0],
  [.185,.113,.063,.01]
]
export function portrait(n=1<<18) {
  if(!Number.isInteger(n) || n<1 || n>2e6)throw new RangeError('portrait: expected 1 to 2000000 points')
  const out=new Float32Array(n*12)
  const info=[0,0]
  let seed=127
  function rnd() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
  // Two low-discrepancy sequences spread samples over the frontal plane
  // and around the cranium. Keep the two independent when either is rejected.
  let i=0,frontIndex=0,bodyIndex=0
  while(i<n) {
    const roll=rnd(), auricle=roll<.021
    const front=roll<.565, sample=auricle?0:front?++frontIndex:++bodyIndex
    const heightSample=auricle?rnd():(sample*.7548776662466927+.5)%1
    const angleSample=auricle?rnd():(sample*.5698402909980532+.5)%1
    const y=auricle?-158+238*heightSample:-449.7+899.4*heightSample
    const side=auricle?(rnd()<.5?-1:1):(angleSample<.5?-1:1)
    let u
    if(auricle) {
      u=2*angleSample-1
      if(rnd()>sqrt(max(0,1-sq((y+39)/120))) || ear(u,y)[0]<section(y,1))continue
    } else {
      if(rnd()>section(y,1)/288)continue
      const r=abs(2*angleSample-1)
      u=front?asin(r):PI*r
    }
    const surface=auricle?ear:head
    info[0]=0;info[1]=.82
    const p=surface(u,y,info)
    if(!Number.isFinite(p[2]))continue
    const [x,Y,z]=p,[part,ao]=info
    const dx=auricle ? .008 : .0013,dy=.28
    const a=surface(u-dx,y),b=surface(u+dx,y),c=surface(u,y-dy),d=surface(u,y+dy)
    const tangentX=b[0]-a[0],tangentZ=(Number.isFinite(b[2])?b[2]:z)-(Number.isFinite(a[2])?a[2]:z)
    const slopeX=d[0]-c[0],slopeZ=(Number.isFinite(d[2])?d[2]:z)-(Number.isFinite(c[2])?c[2]:z)
    let nx=-2*dy*tangentZ,ny=tangentZ*slopeX-tangentX*slopeZ,nz=2*dy*tangentX
    if(part>=5 && part<=7){nx=x-eyeCenter[0];ny=Y-eyeCenter[1];nz=z-eyeCenter[2]}
    const length=hypot(nx,ny,nz)||1
    const [r,g,blue,metal]=palette[part]
    const tint=part===6 ? .79+.21*sin(29*atan2(Y-37,x-108)) : 1
    const j=i++*12
    out[j]=side*x;out[j+1]=Y;out[j+2]=z;out[j+3]=ao
    out[j+4]=side*nx/length;out[j+5]=ny/length;out[j+6]=nz/length;out[j+7]=metal
    out[j+8]=r*tint;out[j+9]=g*tint;out[j+10]=blue*tint;out[j+11]=part
  }
  return out
}
