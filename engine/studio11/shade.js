// Linear HDR studio lighting. Rectangular panels and brushed grain are
// anchored in world space, with no camera-locked highlights or frame RNG.
const PI=Math.PI, UP=[0,1,0], ZERO=[0,0,0]
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const fifth=x=>x*x*x*x*x
function scalar(x,min,max,name) {
  if (!Number.isFinite(x)||x<min||x>max) throw new RangeError(name+' outside ['+min+', '+max+']')
  return x
}
function vector(v,name) {
  if ((!Array.isArray(v)&&!(v instanceof Float32Array)&&!(v instanceof Float64Array))||v.length!==3 ||
      !(Math.abs(v[0])<=1e9 && Math.abs(v[1])<=1e9 && Math.abs(v[2])<=1e9)||
      !Number.isFinite(v[0])||!Number.isFinite(v[1])||!Number.isFinite(v[2]))
    throw new TypeError(name+' needs three finite numbers within ±1e9')
  return v
}
function unit(v,name) {
  const d=Math.hypot(...v)
  if (d<1e-12) throw new RangeError(name+' must be nonzero')
  return [v[0]/d,v[1]/d,v[2]/d]
}
function object(v,name) {
  if (!v || typeof v!=='object' || (Object.getPrototypeOf(v)!==Object.prototype &&
      Object.getPrototypeOf(v)!==null)) throw new TypeError(name+' needs a JSON object')
}
function linear(color) {
  if (typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color)) throw new TypeError('expected #rrggbb color')
  return [1,3,5].map(i=>{
    const v=parseInt(color.slice(i,i+2),16)/255
    return v<=.04045?v/12.92:((v+.055)/1.055)**2.4
  })
}
function compile(m) {
  object(m,'material')
  const {color='#dadada',metalness=0,roughness=.35,emission=0,anisotropy=0,brushed=0,brushAxis=UP}=m
  scalar(metalness,0,1,'metalness')
  scalar(roughness,0,1,'roughness')
  scalar(emission,0,1e5,'emission')
  scalar(anisotropy,-1,1,'anisotropy')
  scalar(brushed,0,1,'brushed')
  const base=linear(color), f0=base.map(x=>.04*(1-metalness)+metalness*x)
  return {base,f0,roughness,emission,diffuse:(1-metalness)/PI,anisotropy,brushed,
    axis:unit(vector(brushAxis,'brushAxis'),'brushAxis')}
}

function panel(direction,width,height,rgb) {
  const d=unit(direction),u=unit(cross(UP,d)),v=cross(d,u)
  return {d,u,v,width,height,rgb,flux:4*width*height/(1+.6*(width*width+height*height))}
}
// Warm key, vertical cool strip, overhead softbox, rear line and low bounce.
// Widths are half extents at unit distance. All colours are scene-linear.
const panels=[
  panel([-.86,.68,.85],.54,.36,[3.2,2.95,2.68]),
  panel([.95,.18,.35],.105,.98,[3.1,3.8,4.7]),
  panel([-.06,1,-.28],.75,.19,[2.5,2.75,3.3]),
  panel([-.52,.03,-.94],.14,.72,[4.3,1.94,.72]),
  panel([.14,-.51,1],.79,.084,[.98,1.04,1.17])
]
// Tent-filtered rectangular light. The difference of two smooth steps also
// reduces the peak for a panel narrower than the lobe, preserving its area.
function ramp(x) {
  if (x<=-1) return 0
  if (x>=1) return 1
  return .5+x*(.75-.25*x*x)
}
function strip(q,w,s) { return ramp((w+q)/s)+ramp((w-q)/s)-1 }

export function createShader({camera,lights=[],time=0}) {
  object(camera,'camera')
  const eye=[...vector(camera.eye,'camera.eye')]
  const target=vector(camera.target===undefined?ZERO:camera.target,'camera.target')
  const up=unit(vector(camera.up===undefined?UP:camera.up,'camera.up'),'camera.up')
  const forward=unit(eye.map((x,k)=>target[k]-x),'camera direction')
  unit(cross(forward,up),'camera right')
  const fov=scalar(camera.fov===undefined?38:camera.fov,.01,179.99,'camera.fov')
  const angular=2*Math.tan(fov*PI/360)/720
  scalar(time,0,1e9,'time')
  if (!Array.isArray(lights)||lights.length>16) throw new RangeError('lights needs an array of up to 16 lights')
  const lamps=[]
  for (let i=0;i<lights.length;i++) {
    const light=lights[i]
    object(light,'light')
    const p=[...vector(light.position,'light.position')]
    const power=scalar(light.power,0,1e8,'light.power')
    const rgb=linear(light.color).map(x=>x*power)
    if (power) lamps.push({p,rgb})
  }
  // Raster draws reuse the same material for a whole frame.
  const cache=new WeakMap()
  return function shade(position,normal,material) {
    const p=vector(position,'position')
    vector(normal,'normal')
    let m=cache.get(material)
    if (!m) { m=compile(material); cache.set(material,m) }
    const {base,f0,axis,anisotropy,brushed}=m
    let nx=normal[0],ny=normal[1],nz=normal[2]
    let vx=eye[0]-p[0],vy=eye[1]-p[1],vz=eye[2]-p[2]
    const nn=Math.sqrt(nx*nx+ny*ny+nz*nz), dist=Math.sqrt(vx*vx+vy*vy+vz*vz)
    if (!(nn>1e-12 && dist>1e-12)) throw new RangeError('zero normal or point on the eye')
    vx/=dist; vy/=dist; vz/=dist
    const scale=(vx*nx+vy*ny+vz*nz<0?-1:1)/nn
    nx*=scale; ny*=scale; nz*=scale
    let nv=Math.max(1e-5,Math.min(1,nx*vx+ny*vy+nz*vz))
    let tx=0,ty=0,tz=0,a=0,rough=m.roughness
    if (anisotropy || brushed) {
      // Project the groove cross-section axis into the tangent plane.
      // Fade to isotropic at its poles, where no direction is defined.
      const k=axis[0]*nx+axis[1]*ny+axis[2]*nz
      tx=axis[0]-k*nx; ty=axis[1]-k*ny; tz=axis[2]-k*nz
      const len=Math.sqrt(tx*tx+ty*ty+tz*tz)
      if (len>1e-6) {
        tx/=len; ty/=len; tz/=len
        const fade=Math.min(1,len*3)
        a=anisotropy*fade
        if (brushed) {
          // Smooth footprint roll-off at grazing angles and with distance.
          // No screen noise, so adjacent samples share the same grooves.
          const phase=2*PI*dot(axis,p)
          const width=angular*dist*len/nv
          const grain=brushed*fade*(.59*Math.sin(phase*53)/(1+(width*170)**2)
            +.28*Math.sin(phase*137)/(1+(width*430)**2)
            +.13*Math.sin(phase*319)/(1+(width*1000)**2))
          rough=Math.min(1,rough*(1+.2*grain))
          const slope=.024*grain*Math.min(1,10*nv), inv=1/Math.sqrt(1+slope*slope)
          const x=(nx+slope*tx)*inv,y=(ny+slope*ty)*inv,z=(nz+slope*tz)*inv
          tx=(tx-slope*nx)*inv; ty=(ty-slope*ny)*inv; tz=(tz-slope*nz)*inv
          nx=x; ny=y; nz=z
          nv=Math.max(1e-5,Math.min(1,nx*vx+ny*vy+nz*vz))
        }
      }
    }
    const alpha=Math.max(.035,rough*rough)
    const aspect=Math.sqrt(1-.91*Math.abs(a))
    const at=a>0?alpha/aspect:alpha*aspect, ab=a>0?alpha*aspect:alpha/aspect
    const delta=at*at-ab*ab
    const rx=2*nv*nx-vx,ry=2*nv*ny-vy,rz=2*nv*nz-vz
    const sky=.5+.5*ry
    let sr=.025+.16*sky*sky,sg=.024+.18*sky*sky,sb=.026+.22*sky*sky
    let dr=.14+.08*ny,dg=.14+.08*ny,db=.16+.09*ny
    for (let i=0;i<panels.length;i++) {
      const {d,u,v,width,height,rgb,flux}=panels[i]
      const nl=d[0]*nx+d[1]*ny+d[2]*nz
      if (nl>0) {
        const e=flux*nl
        dr+=rgb[0]*e; dg+=rgb[1]*e; db+=rgb[2]*e
      }
      const z=rx*d[0]+ry*d[1]+rz*d[2]
      if (z<=0) continue
      const x=Math.abs((rx*u[0]+ry*u[1]+rz*u[2])/z)
      const y=Math.abs((rx*v[0]+ry*v[1]+rz*v[2])/z)
      const tu=tx*u[0]+ty*u[1]+tz*u[2],tv=tx*v[0]+ty*v[1]+tz*v[2]
      const sx=.018+1.55*Math.sqrt(Math.max(0,ab*ab+delta*tu*tu))
      if (x>=width+sx) continue
      const sy=.018+1.55*Math.sqrt(Math.max(0,ab*ab+delta*tv*tv))
      if (y>=height+sy) continue
      const w=Math.max(0,strip(x,width,sx)*strip(y,height,sy))
      sr+=rgb[0]*w; sg+=rgb[1]*w; sb+=rgb[2]*w
    }
    const edge=fifth(1-nv), energy=1-.36*alpha
    const out=[sr,sg,sb]
    for (let c=0;c<3;c++) {
      const F=f0[c]+Math.max(0,1-rough-f0[c])*edge
      const E=c===0?dr:c===1?dg:db
      out[c]=out[c]*energy*F+base[c]*(m.emission+E*m.diffuse*(1-F))
    }
    // Anisotropic Trowbridge-Reitz distribution with correlated Smith
    // masking. Projected slope variance is evaluated in the tangent frame.
    if (!lamps.length) return out
    const vt=tx*vx+ty*vy+tz*vz
    const gv=Math.sqrt(Math.max(0,nv*nv+ab*ab*(1-nv*nv)+delta*vt*vt))
    const it=1/(at*at),ib=1/(ab*ab)
    for (const lamp of lamps) {
      let x=lamp.p[0]-p[0],y=lamp.p[1]-p[1],z=lamp.p[2]-p[2]
      const d2=x*x+y*y+z*z
      if (d2<=1e-16) continue
      const inv=1/Math.sqrt(d2)
      x*=inv; y*=inv; z*=inv
      const nl=Math.min(1,nx*x+ny*y+nz*z)
      if (nl<=0) continue
      const lt=tx*x+ty*y+tz*z
      const gl=Math.sqrt(Math.max(0,nl*nl+ab*ab*(1-nl*nl)+delta*lt*lt))
      const h=1/Math.sqrt(Math.max(1e-12,(x+vx)**2+(y+vy)**2+(z+vz)**2))
      const nh=Math.min(1,(nv+nl)*h), ht=(vt+lt)*h
      const q=nh*nh+it*ht*ht+ib*Math.max(0,1-nh*nh-ht*ht)
      const spec=.5/(PI*at*ab*q*q*(nl*gv+nv*gl))
      const f=fifth(1-Math.min(1,.5/h)), weight=nl/(d2+.01)
      for (let c=0;c<3;c++) {
        const F=f0[c]+(1-f0[c])*f
        out[c]+=lamp.rgb[c]*weight*(F*spec+(1-F)*m.diffuse*base[c])
      }
    }
    return out
  }
}

export const example={
  camera:{eye:[0,0,3],target:[0,0,0],up:[0,1,0],fov:36},
  position:[0,.003,0],normal:[-.28,.24,1],
  material:{color:'#e38b55',metalness:.97,roughness:.27,emission:0,anisotropy:.66,brushed:.4}
}

export function run(input=example) {
  object(input,'shade')
  const {camera,lights,time,position,normal,material}=input
  const linearRGB=createShader({camera,lights,time})(position,normal,material)
  return {linearRGB,luminance:.2126*linearRGB[0]+.7152*linearRGB[1]+.0722*linearRGB[2]}
}
