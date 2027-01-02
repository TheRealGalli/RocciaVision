// Meridiana. Drawing dimensions in millimetres. Scene translations in metres.
const m = x => x / 1000
const reach = 320, axisZ = -132, arc = 50, lift = 90, travel = 22
const deck = 40, seat = 100, diameter = 96
const material = (color,metalness,roughness,emission=0) => ({color,metalness,roughness,emission})
const box = (x,y,z,round=0) => ({type:'box',size:[x,y,z].map(m),round:m(round),bevelSegments:2})
const cyl = (r,h,round=0,segments=32) =>
  ({type:'cylinder',radius:m(r),height:m(h),round:m(round),segments,bevelSegments:1})
const ring = (r,inner,h,round=0) =>
  ({type:'ring',radius:m(r),innerRadius:m(inner),height:m(h),round:m(round),segments:40,bevelSegments:1})
const swing = sign => ({type:'hinge',axis:[0,1,0],from:-arc*sign,to:arc*sign,start:1.6,end:3.6})
const slide = (axis,to,start,end) => ({type:'slide',axis,from:0,to:m(to),start,end})

export function build() {
  const materials={
    basalt:material('#253340',.42,.34),
    ink:material('#12191f',.18,.53),
    enamel:material('#f44d15',.17,.23),
    alloy:material('#d4e4ee',.77,.27),
    steel:material('#758698',.68,.29),
    brass:material('#ffc25e',.7,.26),
    bronze:material('#af6327',.56,.36),
    ice:material('#86fffe',.06,.25,1.3),
    amber:material('#ff8038',.06,.25,1.1)
  }
  const meshes={}, instances=[], cache=new Map()
  // Repeated fasteners and paired features share a mesh across the entire scene.
  function part(id,desc,material,position,parent,extra={}) {
    const key=JSON.stringify(desc)
    if(!cache.has(key)) {
      cache.set(key,id)
      meshes[id]=desc
    }
    instances.push({id,mesh:cache.get(key),material,position:position.map(m),...(parent?{parent}:{}),...extra})
    return id
  }
  function pattern(parent,prefix,count,radius,y,desc,mat) {
    for(let i=0;i<count;i++){
      const a=i*360/count, t=a*Math.PI/180
      part(prefix+i,desc,mat,[radius*Math.sin(t),y,radius*Math.cos(t)],parent,{rotation:[0,a,0]})
    }
  }

  // Machined platen, twin fixtures and a radial readout below the transfer path.
  part('sole',box(754,12,522,5),'ink',[0,6,0])
  part('reveal',box(748,5,516,2),'steel',[0,14.5,0])
  part('platen',box(766,23,534,10),'basalt',[0,deck-11.5,0])
  for(const s of [-1,1]) {
    const label=s<0?'pick':'place', t=s*arc*Math.PI/180
    const base=part(label,cyl(96,10,3),'ink',[reach*Math.sin(t),deck+5,axisZ+reach*Math.cos(t)])
    part(label+'Flange',cyl(88,10,2),'steel',[0,10,0],base)
    pattern(base,label+'Bolt',8,76,17,cyl(5,4,0,6),'ink')
    part(label+'Foot',cyl(65,18,3),'basalt',[0,24,0],base)
    part(label+'Signal',cyl(64,4,1),s<0?'amber':'ice',[0,35,0],base)
    part(label+'Cup',cyl(63,12,2),'steel',[0,43,0],base)
    part(label+'Seat',cyl(57,6,1),'ink',[0,seat-deck-10,0],base)
    part(label+'Land',ring(51,29,2),'alloy',[0,54,0],base)
    for(const z of [-1,1]){
      const foot=part(label+(z<0?'Back':'Front'),cyl(10,2,0,16),'ink',[s*347,41,z*238])
      part(foot+'Hex',cyl(6,4,0,6),'alloy',[0,3,0],foot)
    }
  }
  for(let i=-9;i<=9;i++){
    const a=3*i,t=a*Math.PI/180
    part('scale'+(i+9),box(i%3?2:4,1,i%3?9:18),i?'steel':'ice',
      [reach*Math.sin(t),deck+.5,axisZ+reach*Math.cos(t)],null,{rotation:[0,a,0]})
  }
  const foot=part('foot',cyl(108,20,4),'steel',[0,50,axisZ])
  pattern(foot,'stud',10,94,14,cyl(6,8,0,6),'ink')
  part('drive',cyl(81,42,4),'basalt',[0,31,0],foot)
  part('column',cyl(62,202,4),'enamel',[0,153,0],foot)
  for(const s of [-1,1]){
    part('guide'+s,cyl(8,190,1,16),'alloy',[s*72,153,0],foot)
    for(const e of [-1,1])
      part('guideCollar'+s+'X'+e,cyl(12,21,2,16),'steel',[s*72,153+e*85,0],foot)
  }
  part('bearing',cyl(80,26,3),'ink',[0,267,0],foot)
  part('index',cyl(76,4,1),'ice',[0,282,0],foot)

  // Opposite rotations keep the jaws parallel to X as the arm swings.
  const hub=part('hub',cyl(76,84,6),'enamel',[0,376,axisZ],null,{joint:swing(1)})
  part('hubPlate',cyl(64,9,2),'basalt',[0,46.5,0],hub)
  pattern(hub,'hubBolt',8,51,54,cyl(5,6,0,6),'alloy')
  part('hubCap',cyl(33,8,2),'steel',[0,55,0],hub)
  part('pointer',box(5,2,27),'ice',[0,60,14],hub)
  for(const s of [-1,1]){
    part('rib'+s,box(24,62,240,7),'enamel',[s*32,0,161],hub)
    part('rail'+s,box(11,5,191,2),'steel',[s*32,32,164],hub)
    part('ribInset'+s,box(3,18,170,1),'basalt',[s*44,0,165],hub)
    for(let j=0;j<3;j++)
      part('slot'+s+'X'+j,box(4,11,7),'alloy',[s*44,0,99+j*15],hub)
  }
  part('tie',box(40,26,42,4),'steel',[0,0,161],hub)
  part('socket',ring(63,47,80,4),'basalt',[0,0,reach],hub)
  const wrist=part('wrist',ring(46,27,96,3),'alloy',[0,0,reach],hub,{joint:swing(-1)})
  part('seal',ring(45,26,12,2),'ink',[0,-54,0],wrist)
  part('collar',ring(46,27,14,2),'enamel',[0,55,0],wrist)
  // The downstroke starts with +lift offset, cancelled by the assembly datum.
  // After the hinge has stopped, this offset eases back to zero.
  const rod=part('rod',cyl(25,210,2),'steel',[0,-45-lift,0],wrist,{joint:slide([0,1,0],lift,.8,1.5),
    motion:{start:3.7,end:4.4,offset:[0,m(lift),0]}})
  part('plug',cyl(25,12,2),'ink',[0,111,0],rod)
  part('plugLight',cyl(17,4,1),'ice',[0,119,0],rod)
  const head=part('head',box(210,38,77,7),'enamel',[0,-124,0],rod)
  part('face',box(179,22,4,1.5),'ink',[0,0,39],head)
  for(let i=-1;i<=1;i++) part('stripe'+i,box(10,13,2),'ice',[i*17,0,42],head,{rotation:[0,0,-18]})
  part('slideRail',box(191,11,50,3),'alloy',[0,-24.5,0],head)
  // Datum at Y=207 mm. The shoe centres lie at Y=134 mm.
  for(const s of [-1,1]){
    const jaw=part('jaw'+s,box(25,15,51,2),'steel',[s*65,-37.5,0],head,{
      motion:{start:.2,end:.7,offset:[m(s*travel),0,0]},
      joint:slide([s,0,0],travel,4.5,5)
    })
    part('finger'+s,box(20,54,38,3),'basalt',[0,-34.5,0],jaw)
    part('shoe'+s,box(7,38,29,1),'ink',[-s*13.5,-35.5,0],jaw)
    part('pin'+s,cyl(7,6,1,16),'alloy',[0,-34.5,22],jaw,{rotation:[90,0,0]})
  }

  // The head stays still before contact and after release. This makes the
  // payload's transform identical to a switched parent, even for random seeks.
  const partY=seat+34-207
  const bore=part('workpiece',ring(diameter/2,24,58,2),'brass',[0,partY,0],head)
  part('bottomLip',ring(46,24,5,1),'bronze',[0,-31.5,0],bore)
  part('topLip',ring(46,24,5,1),'bronze',[0,31.5,0],bore)
  part('rim',ring(37,24,2),'brass',[0,35,0],bore)
  pattern(bore,'recess',10,41,34.4,cyl(3,.8,0,12),'ink')

  return {duration:5.4,fps:30,background:'#10161e',
    camera:{eye:[.41,.7,1.32],target:[-.024,.195,0],up:[0,1,0],fov:31.7},
    meshes,materials,instances}
}
