// A street is a short drawing program. Z points toward the viewer. Keep
// depth in the cloud so camera changes, focus and music share one space.
const fail=m=>{throw Error('street: '+m)}
function range(v,low,high,k){
 if(!Number.isFinite(v)||v<low||v>high)fail(k+' needs '+low+'..'+high)
 return v
}
export function lineStreet(spec){
 if(!spec||typeof spec!=='object'||Array.isArray(spec))fail('expected an object')
 for(const k of Object.keys(spec))if(!['blocks','width','ground','crossing','seed','floors','color','accent'].includes(k))
   fail('unknown field '+k)
 const {blocks=5,width=390,ground=-185,crossing=390,seed=1,floors,color='#dbe8ff',accent='#ec5752'}=spec
 range(blocks,2,8,'blocks')
 range(width,260,660,'width')
 range(ground,-320,-100,'ground')
 range(seed,0,2147483647,'seed')
 if(!Number.isInteger(seed)||!Number.isInteger(blocks))fail('seed and blocks must be integers')
 if(crossing!==false)range(crossing,-640,650,'crossing')
 if(floors!==undefined&&(!Array.isArray(floors)||floors.length!==2*blocks||!floors.every(v=>Number.isInteger(v)&&v>=2&&v<=12)))
   fail('floors needs one integer 2..12 per building, left then right for each block')
 for(const c of [color,accent])if(typeof c!=='string'||!/^#[0-9a-f]{6}$/i.test(c))fail('use #rrggbb colours')
 let state=seed
 function random(){
   state=(Math.imul(1664525,state)+1013904223)>>>0
   return state/4294967296
 }
 const strokes=[],partsByName={curbs:0,markings:1,lamps:2}
 const line=(part,points,width=1,ink=color,extra)=>strokes.push({part,points,width,color:ink,...extra})
 const repeat=(count,step)=>count>1?{repeat:{count,step}}:{}
 const g=ground,w=width/2,near=830,far=-840,pitch=(near-far)/blocks
 for(const sign of [-1,1]){
   const x=w*sign
   line(0,[[x,g,near],[x,g,far]],2)
   line(0,[[x+sign*6,g+5,near],[x+sign*6,g+5,far]],1)
   line(0,[[x+sign*62,g+5,near],[x+sign*62,g+5,far]],.8)
   line(0,[[x+sign*6,g+5,near],[x+sign*62,g+5,near]],.6,color,repeat(2*blocks,[0,0,-pitch/2]))
 }
 for(let z=far+20;z<near-50;z+=105){
   if(crossing!==false&&z<=crossing+76&&z+43>=crossing-76)continue
   line(1,[[0,g,z],[0,g,z+43]],2.2)
 }
 if(crossing!==false){
   partsByName.crossing=3
   const gap=(width-22)/11,x=-5*gap
   for(const side of [-1,1]){
     const z=crossing+side*66
     line(3,[[-w+10,g,z],[w-10,g,z]],1.3)
   }
   for(let j=0;j<5;j++){
     const a=x+(j-2)*gap*.128
     line(3,[[a,g,crossing-53],[a,g,crossing+53]],2.6,color,repeat(11,[gap,0,0]))
   }
 }
 const buildings=[]
 for(let i=0;i<blocks;i++)for(const side of [-1,1]){
   const id=buildings.length,wall=10+id,glass=30+id
   const label=(side<0?'left':'right')+(i+1)
   partsByName[label]=wall;partsByName[label+'Windows']=glass
   const z=near-i*pitch-12,end=z-pitch+33
   const n=floors?.[id]??(4+Math.floor(random()*9))
   const h=55+random()*11,roof=g+5+h*n,x=side*(w+70+random()*30)
   const outer=x+side*(135+random()*120),columns=Math.max(2,Math.floor((z-end)/66))
   const face=(y,d)=>[x,y,d],street=(y,a)=>[a,y,z]
   buildings.push({part:wall,windows:glass,floors:n,base:[x,g+5,z],roof,end})
   line(wall,[face(g+5,end),face(roof,end),face(roof,z),face(g+5,z)],2,color,{closed:true})
   line(wall,[street(g+5,x),street(g+5,outer),street(roof,outer),street(roof,x)],1.35)
   line(wall,[face(roof-7,end),face(roof-7,z),street(roof-7,outer)],1.4)
   line(wall,[face(g+h,end),face(g+h,z),street(g+h,outer)],.7,color,repeat(n-1,[0,h,0]))
   const bay=(z-end)/columns
   for(let j=0;j<columns;j++){
     const a=z-(j+.21)*bay,b=z-(j+.79)*bay,low=g+1.24*h,high=g+1.79*h
     line(glass,[face(low,a),face(low,b),face(high,b),face(high,a)],.9,color,{closed:true,...repeat(n-1,[0,h,0])})
     line(wall,[face(g+5,a),face(g+.78*h,a),face(g+.78*h,b),face(g+5,b)],1.1)
   }
   // Recessed entrance canopy and one luminous lintel.
   const a=z-bay*.15,b=z-bay*.85,y=g+.86*h
   line(wall,[face(y,a),[x-side*12,y,a],[x-side*12,y,b],face(y,b)],1.5,accent)
   const post=side*(w+23),at=z-pitch*.56,top=g+147
   line(2,[[post,g+5,at],[post,top-12,at],[post-side*9,top,at],[post-side*40,top,at]],1.65)
   line(2,[[post-side*24,top-3,at],[post-side*40,top-3,at]],3,accent)
 }
 // A distant wall projects to fewer pixels. Spend fewer samples there
 // instead of burning out the horizon and leaving the foreground empty.
 for(const s of strokes){
   if(s.part<10)continue
   const z=s.points.reduce((sum,p)=>sum+p[2],0)/s.points.length
   let length=0
   for(let j=1;j<s.points.length+Number(!!s.closed);j++){
     const a=s.points[j-1],b=s.points[j%s.points.length]
     length+=Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
   }
   s.weight=length*Math.max(1,s.width)*Math.min(1.7,(820/(960-z))**1.5)
 }
 const motion={distance:960,lens:730,target:[0,g+165,0],turn:0,tilt:0}
 const layout={ground:g,curbs:[-w,w],near,far,buildings,
   ...(crossing===false?{}:{crossing:{center:[0,g,crossing],from:[-w,g,crossing],to:[w,g,crossing]}})}
 return {strokes,layout,partsByName,motion}
}

// Bind a figure once, then retain explicit anchors and step length in the
// returned shot so playback needs no street metadata or second asset.
export function crossingLayer(layer,street){
 const motion=layer?.set?.motion
 if(motion?.crossing===undefined)return layer
 const crossing=street?.layout.crossing,figure=layer.source?.figure
 if(!crossing||!figure||typeof figure!=='object'||Array.isArray(figure)||motion.kind!=='walk')
   fail('crossing needs a figure layer with walk on a street with a crossing')
 const {crossing:steps,...walk}=motion
 if(!Number.isInteger(steps)||steps<2||steps>64)fail('crossing needs an integer step count 2..64')
 if(figure.at!==undefined||motion.step!==undefined)fail('crossing calculates figure.at and motion.step')
 // Use a finite walk by default. Explicit formulas retain their own clock.
 if(walk.phase===undefined)walk.phase={steps}
 else if(walk.phase&&typeof walk.phase==='object'&&!Array.isArray(walk.phase)){
   if(walk.phase.steps!==undefined&&walk.phase.steps!==steps)fail('phase.steps must match crossing')
   walk.phase={...walk.phase,steps}
 }
 const width=crossing.to[0]-crossing.from[0]
 const height=figure.height===undefined?width/(steps*.24):figure.height
 if(!Number.isFinite(height)||height<40||height>1200)fail('choose a compatible figure height or step count')
 const step=width/(steps*height)
 if(step<.05||step>.27)fail('choose a height or crossing count for a step between 5% and 27% of height')
 const at=(figure.facing===-1?crossing.to:crossing.from).slice()
 return {...layer,share:layer.share??.09,
   source:{...layer.source,figure:{height,at,...figure}},
   set:{bright:.25,count:16384,...layer.set,motion:{...walk,step}}}
}
