// "Corona" — a fictional sectional machine. Angles inside geometry helpers
// are radians. The instance hierarchy uses degrees and local Y along the arc.
import {isProxy} from 'node:util/types'

const R = 2.45
const rad = Math.PI / 180
const {cos, sin} = Math
const round = x => Math.round(x * 1e7) / 1e7 || 0
const polar = (r,a,z=0) => [r*cos(a),r*sin(a),z].map(round)
const bent = (a,b,r) => [(R+r*cos(b))*cos(a)-R,(R+r*cos(b))*sin(a),r*sin(b)].map(round)

// Closed sections with sharp joins at the sawn edges. Split normals there
// and share vertices within each face, including along the curved winding.
function jacket(a0,a1,b0,b1,inner,outer) {
  const positions=[],indices=[],normals=[]
  const along=8,around=Math.ceil((b1-b0)/(12*rad))
  const grid=(nx,ny,vertex,reverse)=>{
    const start=positions.length/3
    for(let i=0;i<=nx;i++) for(let j=0;j<=ny;j++) {
      const [p,n]=vertex(i/nx,j/ny)
      positions.push(...p)
      normals.push(...n.map(round))
      if(i<nx && j<ny){
        const s=start+i*(ny+1)+j, t=s+ny+1
        if(reverse)indices.push(s,s+1,t,t,s+1,t+1)
        else indices.push(s,t,s+1,t,t+1,s+1)
      }
    }
  }
  const A=u=>a0+u*(a1-a0), B=v=>b0+v*(b1-b0), D=w=>inner+w*(outer-inner)
  for(const s of [-1,1]){
    const radius=s>0?outer:inner, end=s>0?a1:a0, side=s>0?b1:b0
    grid(along,around,(u,v)=>{
      const a=A(u), b=B(v)
      return [bent(a,b,radius),[s*cos(b)*cos(a),s*cos(b)*sin(a),s*sin(b)]]
    },s<0)
    grid(around,1,(v,w)=>[bent(end,B(v),D(w)),[-s*sin(end),s*cos(end),0]],s<0)
    if(b1-b0<2*Math.PI)grid(along,1,(u,w)=>{
      const a=A(u)
      return [bent(a,side,D(w)),[-s*sin(side)*cos(a),-s*sin(side)*sin(a),s*cos(side)]]
    },s>0)
  }
  return {type:'mesh',positions,indices,normals}
}

function tools(pitch) {
  const cylinder=(radius,height,segments=24)=>({type:'cylinder',radius,height,segments})
  const ring=(radius,innerRadius,height)=>({type:'ring',radius,innerRadius,height,segments:32})
  const box=(...size)=>({type:'box',size})
  const half=pitch/2, clear=half-.148/R
  const coilTurns=Math.round((2*R*clear)/.09)
  const sweep=(n,radius,point)=>({type:'sweep',radius,segments:8,
    points:Array.from({length:n+1},(_,i)=>point(i/n))})
  const arc=(b,d)=>sweep(10,.019,u=>bent((2*u-1)*clear,b*rad,d))
  return {
    spine:jacket(-half,half,0,2*Math.PI,.16,.265),
    wire:sweep(coilTurns*20,.031,u=>bent((2*u-1)*clear,u*coilTurns*2*Math.PI,.311)),
    bridge:jacket(-clear,clear,193*rad,348*rad,.364,.396),
    outer:jacket(-clear,clear,-11*rad,52*rad,.368,.407),
    inner:jacket(-clear,clear,128*rad,193*rad,.368,.407),
    visor:jacket(-clear,clear,55*rad,125*rad,.377,.409),
    railA:arc(49,.412),railB:arc(131,.412),
    stripeA:arc(32,.408),stripeB:arc(148,.408),
    rim:{...cylinder(.418,.097,32),round:.013,bevelSegments:2}, spacer:cylinder(.364,.066,32),
    insulator:cylinder(.381,.033,32), band:cylinder(.425,.022,32),
    jaw:{...box(.068,.135,.117),round:.009,bevelSegments:1}, washer:cylinder(.046,.016,12),
    bolt:cylinder(.034,.031,6), socket:cylinder(.016,.004,6),
    latch:box(.088,.035,.126), base:cylinder(.122,.088,12),
    neck:cylinder(.075,.12,16), valve:ring(.102,.058,.052),
    sensor:cylinder(.057,.019,16), ferrule:cylinder(.093,.054,8),
    port:box(.25,.135,.038), stripe:box(.15,.024,.013), marker:box(.032,.025,.014),
    disk:{...cylinder(.482,.104,40),round:.013,bevelSegments:2}, gland:cylinder(.405,.13,32),
    stack:ring(.428,.284,.034), tube:cylinder(.285,.209,32),
    nose:cylinder(.225,.143,32), crown:ring(.253,.137,.061),
    lens:cylinder(.133,.045,24), pin:cylinder(.024,.255,8),
    contact:cylinder(.04,.053,12)
  }
}

function materials(){
  const m=(color,metalness,roughness,emission=0)=>({color,metalness,roughness,emission})
  return {
    steel:{...m('#c8d6e5',.68,.27),brushed:.4,anisotropy:.34}, satin:m('#7791ab',.66,.35),
    blue:m('#263c54',.55,.35), ceramic:m('#10202b',.15,.42),
    copper:m('#fc7435',.68,.28,.14), brass:m('#fbb855',.7,.26),
    ember:m('#ff7424',.16,.22,2.1), glow:m('#2be8ff',.1,.23,3.8),
    plasma:m('#a2f9ff',.04,.21,6), seal:m('#09101e',.05,.64)
  }
}

function read(options){
  if(!options||typeof options!=='object'||isProxy(options)||
      ![Object.prototype,null].includes(Object.getPrototypeOf(options)))
    throw new TypeError('arc: expected an options object')
  for(const k of Reflect.ownKeys(options))if(k!=='sectors')throw new TypeError('arc: unknown option')
  const prop=Object.getOwnPropertyDescriptor(options,'sectors')
  if(!prop)return 12
  if(!prop.enumerable||!Number.isInteger(prop.value)||prop.value<8||prop.value>16)
    throw new RangeError('arc: sectors must be an integer from 8 to 16')
  return prop.value
}

export function build(options={}){
  const sectors=read(options), pitch=292*rad/sectors
  const instances=[]
  function part(id,mesh,material,parent,position,rotation,motion){
    instances.push({id,mesh,material,...(parent&&{parent}),...(position&&{position:position.map(round)}),
      ...(rotation&&{rotation:rotation.map(round)}),...(motion&&{motion})})
    return id
  }
  const radial=[0,0,-90]
  for(let i=0;i<sectors;i++){
    const a=60*rad+(i+.5)*pitch
    const base='cell'+(i+1), delay=i/(sectors-1)
    const cell=part(base,'spine','blue',null,polar(R,a),[0,0,a/rad],{
      start:round(.08+.88*delay),end:round(1.02+.88*delay),
      offset:polar(.58,a,i%2?.14:-.14),spin:[0,0,i%2?-6:6]})
    const link=(name,mesh,mat,position,rotation,motion)=>part(base+'-'+name,mesh,mat,cell,position,rotation,motion)
    link('coil','wire','copper')
    link('back','bridge','blue')
    for(const [name,mesh,mat] of [
      ['outer','outer','steel'],['inner','inner','satin'],['a','railA','brass'],['b','railB','brass'],
      ['traceA','stripeA','blue'],['traceB','stripeB','blue']
    ])link(name,mesh,mat)
    // Keep alternating sight windows into the copper turns after assembly.
    if(i%3===1){
      const cover=link('cover','visor','steel',undefined,undefined,{
        start:round(1.23+.46*delay),end:round(1.82+.46*delay),offset:[0,0,.32]})
      const panel=part(base+'-label','port','blue',cover,[0,0,.413])
      part(base+'-bar','stripe','glow',panel,[-.021,0,.022])
      part(base+'-dot','marker','ember',panel,[.086,0,.022])
    }
    const valve=link('base','base','blue',[.429,0,0],radial)
    for(const [label,mesh,mat,y] of [
      ['socket','ferrule','brass',.065],['neck','neck','satin',.134],
      ['seal','valve','ceramic',.13],['lip','valve','brass',.213],['pupil','sensor','glow',.203]
    ])part(base+'-'+label,mesh,mat,valve,[0,y,0])
    // Link the front and back plates via terminal ribs. The bolts grow out
    // of each rib's radial axis; the brass inlays face the exposed window.
    for(const s of [-1,1]){
      const angle=s*(pitch/2-.08/R)
      const id=base+(s<0?'-left':'-right')
      const rib=link(s<0?'left':'right','rim','blue',bent(angle,0,0),[0,0,angle/rad])
      part(id+'-hub','spacer','ceramic',rib,[0,s*.05,0])
      part(id+'-edge','insulator','brass',rib,[0,-s*.063,0])
      part(id+'-light','band',i%3===1?'ember':'glow',rib,[0,s*.027,0])
      for(let j=0;j<10;j++){
        const b=(j+.5)*36*rad, key=id+'-k'+j
        const jaw=part(key,'jaw',j%2?'steel':'satin',rib,[.428*cos(b),0,.428*sin(b)],[0,-b/rad,0])
        part(key+'-washer','washer','ceramic',jaw,[.041,0,0],radial)
        part(key+'-head','bolt',j%2?'brass':'steel',jaw,[.063,0,0],radial)
        part(key+'-key','socket','seal',jaw,[.079,0,0],radial)
        part(key+'-tab','latch','blue',jaw,[-.027,-s*.058,0])
      }
    }
  }
  // Opposed nozzles, tangential to the missing section. Their pupils
  // anchor the beam even though the body is a polygonal hierarchy.
  const ends=[]
  for(const s of [-1,1]){
    const a=(s<0?60:-8)*rad
    const base=s<0?'upper':'lower'
    const index=s<0?0:sectors-1
    const local=s*pitch/2
    const cap=part(base,'disk','satin','cell'+(index+1),bent(local,0,0),[0,0,local/rad])
    const ring=(id,mesh,mat,y)=>part(base+'-'+id,mesh,mat,cap,[0,s*y,0])
    ring('gland','gland','ceramic',.11)
    ring('throat','tube','brass',.244)
    for(let j=0;j<4;j++)ring('fin'+j,'stack',j===3?'copper':'steel',.169+j*.055)
    ring('nozzle','nose','blue',.395)
    ring('crown','crown','brass',.462)
    ring('pupil','lens','plasma',.484)
    for(let j=0;j<14;j++){
      const b=j*2*Math.PI/14
      const x=.444*cos(b),z=.444*sin(b)
      const pin=part(base+'-tie'+j,'pin','brass',cap,[x,s*.178,z])
      part(base+'-bolt'+j,'contact','steel',pin,[0,s*.127,0])
      part(base+'-diode'+j,'socket','glow',pin,[0,s*.154,0])
    }
    ends.push([R*cos(a)-s*.5065*sin(a),R*sin(a)+s*.5065*cos(a),0])
  }
  const points=Array.from({length:25},(_,i)=>{
    const u=i/24
    return ends[0].map((x,k)=>round(x*(1-u)+ends[1][k]*u+4*u*(1-u)*[.19,.093,.052][k]))
  })
  const cameraTrack=[
    [0,[2.52,-3.3,9.52],[0,.03,0],48],
    [1.32,[-2.2,-1.7,9.16],[0,0,0],46],
    [2.4,[-1.88,1.12,8.8],[0,0,0],43],
    [3.28,[1.15,1.5,8.93],[.11,.05,0],42],
    [4,[2.65,-.8,9.12],[0,0,0],42]
  ].map(([time,eye,target,fov])=>({time,eye,target,fov,up:[0,1,0]}))
  const {eye,target,up,fov}=cameraTrack[0]
  return {duration:4,fps:24,background:'#040814',camera:{eye,target,up,fov},cameraTrack,
    materials:materials(),meshes:tools(pitch),instances,beam:{points,start:2.4,end:3.7},
    lights:[
      {position:[-3,5,4],color:'#ffecd8',power:54},
      {position:[4,0,3],color:'#90cfff',power:26},
      {position:[0,-4,-1.6],color:'#4ce9ff',power:34}
    ]}
}
