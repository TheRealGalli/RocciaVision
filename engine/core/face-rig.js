// The rig lives in cloud space: largest side 900, y up, z towards the viewer.
// Defaults measured on examples/maschera.json. Widths span both corners of one feature.
export const maskRig = Object.freeze({
  mouth:Object.freeze([0,-206]), eyes:Object.freeze([129,110]),
  mouthWidth:204, eyeWidth:160, eyeTilt:9, front:-100
})

export function packRig(rig = {}) {
  const fail=(field,msg)=>{throw new Error('model: set.face.rig'+field+': '+msg)}
  if (!rig || typeof rig!=='object' || Array.isArray(rig)) fail('', 'expected an object')
  for (const key of Object.keys(rig)) {
    if (!Object.hasOwn(maskRig,key)) fail('.'+key, 'unknown property, use '+Object.keys(maskRig).join(', '))
  }
  const {mouth,eyes,mouthWidth,eyeWidth,eyeTilt,front}={...maskRig,...rig}
  for (const [k,p] of Object.entries({mouth,eyes})) {
    if (!Array.isArray(p) || p.length!==2 || !p.every(n=>Number.isFinite(n)&&Math.abs(n)<=450))
      fail('.'+k, 'use [x,y], each from -450 to 450')
  }
  if (eyes[0]<=mouth[0] || eyes[1]<=mouth[1]) fail('.eyes','place the eye to the right of and above the mouth')
  for (const [k,n] of Object.entries({mouthWidth,eyeWidth})) {
    if (!Number.isFinite(n)||n<1||n>900) fail('.'+k, 'width must be from 1 to 900')
  }
  if (!Number.isFinite(eyeTilt)||Math.abs(eyeTilt)>60) fail('.eyeTilt','use degrees from -60 to 60')
  if (!Number.isFinite(front)||front < -450||front>=450) fail('.front','use a depth from -450 to below 450')
  return [...mouth,mouthWidth*.5,front, ...eyes,eyeWidth*.5,Math.tan(eyeTilt*Math.PI/180)]
}

// Convert visemes to continuous muscle controls once per shutter sample, in units of
// half the mouth width. A lip press and a lower lip tuck oppose one another.
export function faceRows({MBP,A,EI,OU,FV,blink,brow,smile}) {
  return [
    [.71*A+.23*EI+.515*OU+.11*FV, .12*A+.095*EI+.36*OU+.06*FV,
      .05*A+.23*EI-.38*OU+.035*FV-.04*MBP, .26*OU+.055*MBP-.025*EI],
    [FV-MBP,blink,brow,smile]
  ]
}

// One continuous field per rest point. xyz are displacements, w is the occlusion
// at the lip seam. No resampling, reassignment, or previous frame is involved.
export const faceShader = `
fn face_delta(q:vec3f,m:vec4f,e:vec4f,jaw:vec4f,act:vec4f)->vec4f{
  let x=abs(q.x-m.x);
  let u=(q.x-m.x)/m.z;
  let v=(q.y-m.y)/m.z;
  let a=abs(u);
  let au=abs(v);
  let smile=act.w;
  var d=vec4f(0);
  // The entire lower jaw travels as one volume, including the back of the mask.
  // Only the soft tissue (lips, brows and lids) obeys the front depth cutoff.
  let hinge=sm(-v/1.48)*(1.0-sm((a-.6)/2.4));
  let bone=vec4f(0,-.76,-.15,0)*(jaw.x*m.z*hinge);
  if(a<2.1 && v<1.6){
    // A broad opening for A; a more circular aperture for pursed vowels.
    let purse=sm(-jaw.z/.38);
    let arc=sqrt(max(0.0,1.0-u*u))*(1.0-sm((a-.88)/.14));
    let roundLip=mix(1.0-sm((a-.22)/.86),arc,purse);
    let lip=(1.0-sm((a-.65)/.95))*(1.0-sm((au-.32)/.74));
    let bite=max(act.x,0.0);
    let press=max(-act.x,0.0);
    // Open around a thin seam. The chin follows the jaw down and slightly back.
    let top=sm((v+.026)/.052);
    let lower=1.0-top;
    let open=roundLip*(1.0-sm((au-.45)/1.15))*(1.0-hinge);
    let corner=sm(a/.95)*(1.0-sm((a-.94)/1.16))*(1.0-sm(au/1.5));
    let crease=(1.0-sm(au/.115))*roundLip;
    let dx=u*(jaw.z*lip+.105*smile*corner);
    let dy=jaw.y*roundLip*top*lip-jaw.x*lower*open+.235*smile*corner
           -.72*press*v*lip+.10*bite*lower*lip*sm(-v/.28);
    let dz=jaw.w*lip-.16*bite*lower*lip
           -.22*crease*min(1.0,jaw.x*4.0+press);
    d=vec4f(m.z*vec3f(dx,dy,dz),.85*crease*min(1.0,jaw.x*5.0+press));
  }
  let uEye=(x-(e.x-m.x))/e.z;
  let vEye=(q.y-e.y)/e.z-e.w*uEye;
  if(abs(uEye)<1.55 && abs(vEye)<2.7){
    // The upper lid travels further than the lower one, both along the eye's tilt.
    let lid=act.y*(1.0-sm((abs(uEye)-.76)/.55))*(1.0-sm((abs(vEye)-.45)/.76));
    let arch=1.27-.24*uEye*uEye;
    let brow=act.z*(1.0-sm((abs(uEye)-.28)/1.27))*(1.0-sm(abs(vEye-arch)/1.04));
    let cheek=smile*(1.0-sm(abs(vEye+1.18)/1.5))*(1.0-sm(abs(uEye-.25)/1.3));
    d.y+=e.z*(-lid*(.94*clamp(vEye,-.44,.44)+.12)+brow*(.34-.1*uEye)+.14*cheek);
    d.z+=e.z*(.09*lid+.055*brow+.075*cheek);
  }
  return bone+d*sm((q.z-m.w)/(.54*m.z));
}

struct FaceSkin {pos:vec3f, nor:vec3f, shadow:f32}
fn face_skin(q:vec3f,n:vec3f,m:vec4f,e:vec4f,jaw:vec4f,act:vec4f)->FaceSkin{
  if(q.z<=m.w && q.y>=m.y){return FaceSkin(q,n,1.0);}
  let d=face_delta(q,m,e,jaw,act);
  if(all(d==vec4f(0))){return FaceSkin(q,n,1.0);}
  // Carry the local tangent plane through the same deformation as the point.
  let axis=select(vec3f(0,0,1),vec3f(0,1,0),abs(n.z)>.8);
  let tangent=normalize(cross(axis,n));
  let eps=min(m.z,e.z)*.005;
  let tx=tangent*eps;
  let ty=cross(n,tangent)*eps;
  let dx=tx+face_delta(q+tx,m,e,jaw,act).xyz-d.xyz;
  let dy=ty+face_delta(q+ty,m,e,jaw,act).xyz-d.xyz;
  let nn=cross(dx,dy);
  let normal=nn*inverseSqrt(max(1e-30,dot(nn,nn)));
  return FaceSkin(q+d.xyz,select(n,normal,dot(nn,nn)>1e-25),1.0-d.w);
}`
