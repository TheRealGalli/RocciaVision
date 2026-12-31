// Curated act data only. Keep the rendering code and the control schema in worlds/.
import {library} from './core/worlds/index.js'
const defs=[
 ['sea','water','mare oceano ocean onde waves risacca','swell',{chop:.68,glint:.12,run:{speed:'160+145*energy'},foam:'.78+.42*voice'}],
 ['dunes','land','sabbia desert deserto dune','swell',{clock:0,run:0,amplitude:112,length:680,foam:.04,chop:.35,glint:-.31}],
 ['arch','water','onda muro arco tubolare wave tunnel','swell',{curl:'1.4*smooth(.1,.8,p)',length:455,amplitude:82,run:{speed:'310+90*kick'}}],
 ['summit','land','montagna mountain neve cresta peak','summit',{seed:7,peak:980,snow:.52,crag:.83,dawn:'smooth(.3,.7,p)'}],
 ['basalt','land','roccia lava cliffs vulcano montagna','summit',{seed:14,peak:1170,snow:1.55,crag:1.15,dawn:1.42,strata:2.1}],
 ['valley','land','terreno valle terrain canyon fiume','terrain',{forward:{speed:'160+230*voice'},valley:395,wind:.78}],
 ['rain','water','pioggia rain cascata acqua caduta','falls',{rise:{speed:'-420-90*energy'},twist:.02,neck:0,width:650,spray:223,threads:260,light:1.85}],
 ['reverse','water','pioggia inversa cascata reverse waterfall','falls',{rise:{speed:'225+180*energy'},twist:'.15+1.25*p',spray:'38+62*voice',neck:'.5+.28*p',light:1.22}],
 ['tree','growth','albero foresta tree branches rami vegetazione','arbor',{seed:5,grow:'smooth(0,.64,p)',wind:'.045+.05*energy',leaves:.59}],
 ['coral','growth','corallo marino reef alga','arbor',{seed:21,generations:9,reach:218,ratio:.81,fork:.93,leaves:.17,wind:.042,y:151}],
 ['roots','growth','radici roots albero capovolto','arbor',{seed:11,generations:9,wind:0,fork:.8,leaves:0,roll:180,ratio:.79}],
 ['rocket','solid','razzo propulsore lancio jet','lathe',{boosters:1,height:748,r0:88,r1:69,r2:87,r3:87,r4:87,r5:85,r6:64,r7:1,jet:'231+188*kick',facets:40,bands:7}],
 ['vessel','solid','vaso amphora anfora vaso tornio','lathe',{height:730,r0:86,r1:182,r2:238,r3:253,r4:198,r5:109,r6:70,r7:92,jet:0,facets:77,bands:34}],
 ['tower','solid','torre scacchi chess colonna tower','lathe',{height:692,r0:198,r1:165,r2:127,r3:115,r4:116,r5:128,r6:176,r7:178,facets:12,bands:8}],
 ['disc','solid','disco record disc moneta coin','lathe',{height:20,r0:8,r1:410,r2:421,r3:423,r4:423,r5:421,r6:410,r7:8,tilt:55,bands:44}],
 ['orbit','space','pianeta anello planet saturno','planet',{size:341,ring:.9,spin:{speed:'.19+.13*kick'}}],
 ['spiral','space','galassia galaxy stelle cielo','galaxy',{arms:5,spin:{speed:'11+9*kick'},lift:'280-235*p'}],
 ['debris','space','detriti frammenti esplosione shards','shards',{open:'smooth(.2,.7,p)',pieces:98}],
 ['river','water','scia corrente liquido river','stream',{width:620,flow:182,travel:{speed:'170+340*energy'}}],
 ['rainforest','growth','natura giungla foresta jungle canopy trees foglie','grove',{trees:62,grow:'smooth(0,.68,p)',wind:1.17,bloom:.18,scaleLeaf:1.47,spread:.88}],
 ['palm','growth','natura palma fronde palm tropical','grove',{trees:1,fronds:1,scaleLeaf:2.1,wind:1.22,bloom:0,grow:'smooth(0,.63,p)'}],
 ['orchard','growth','natura petali fiori frutteto orchard vento','grove',{trees:16,spread:.94,bloom:.8,wind:.56,drift:'smooth(.66,1,p)'}],
 ['woodland','growth','natura bosco foresta alberi verticali','grove',{trees:95,spread:.13,heightTree:1.23,wind:.64,bloom:0}],
 ['flower','growth','petali fiore fioritura petals bloom','bloom',{open:'smooth(0,.78,p)',petals:8}]
]
export const groups=[...new Set(defs.map(x=>x[1]))]
const clean=v=>v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim()
export function geometry({query='',group,id,limit=6}={}){
 if(typeof query!=='string'||query.length>100||!Number.isInteger(limit)||limit<1||limit>32||(group!==undefined&&!groups.includes(group)))throw Error('invalid geometry query')
 const terms=clean(query).split(/\s+/).filter(Boolean)
 if(id!==undefined&&!defs.some(d=>d[0]===id))throw Error('unknown geometry id')
 const rows=defs.filter(([key,category,tags,world])=>(id===undefined||id===key)&&(!group||group===category)&&terms.every(q=>clean([key,category,tags,world].join(' ')).includes(q)))
 return {total:defs.length,matched:rows.length,groups,items:rows.slice(0,limit).map(([id,group,tags,world,set])=>{
   const w=library[world]
   return {id,group,world,tags,...(rows.length===1?{about:w.about,act:{world,set:structuredClone(set)},controls:Object.keys(w.set)}:{})}
 })}
}

// Input contract shared by d3-contour, SVG outlines sampled by the host and image traces.
// Use only the outside ring of a single, upright, nearly rotationally symmetric object.
export function turnOutline(ring,height=800){
 if(!Array.isArray(ring)||ring.length<4||ring.length>4096||
    !ring.every(p=>Array.isArray(p)&&p.length===2&&p.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e7))||
    !Number.isFinite(height)||height<10||height>4000)throw Error('Use 4–4096 finite [x,y] pairs and height 10–4000')
 const ys=ring.map(p=>p[1]),bottom=Math.max(...ys),top=Math.min(...ys),span=bottom-top
 if(span<1e-6)throw Error('Empty profile height')
 function slice(t){
  const y=bottom-span*Math.min(.999999,Math.max(.000001,t)),xs=[]
  for(let i=0;i<ring.length;i++){
   const [x0,y0]=ring[i],[x1,y1]=ring[(i+1)%ring.length]
   if((y0>y)!==(y1>y))xs.push(x0+(x1-x0)*((y-y0)/(y1-y0)))
  }
  if(xs.length!==2)throw Error('Profile crosses a scanline more than once or has a gap. Split into separate rigid pieces.')
  return {r:Math.abs(xs[0]-xs[1])*.5*height/span,mid:(xs[0]+xs[1])*.5*height/span}
 }
 const points=Array.from({length:113},(_,i)=>slice(i/112))
 // Minimax segmented fit. Keep exactly eight radii and spend the six interior
 // knots on curved regions instead of uniformly sampling flat walls.
 const axis=points.reduce((s,p)=>s+p.mid,0)/points.length
 const radii=points.map(p=>Math.round(p.r*100)/100)
 const width=Math.max(...radii)
 if(width<.01||width>8000)throw Error('Degenerate or excessively wide contour')
 const cost=points.map(()=>new Float64Array(113))
 for(let a=0;a<112;a++)for(let b=a+1;b<=112;b++){
   let maxError=0
   for(let j=a;j<=b;j++){
    const r=radii[a]+(radii[b]-radii[a])*(j-a)/(b-a)
    maxError=Math.max(maxError,Math.abs(points[j].mid-axis)+Math.abs(points[j].r-r))
   }
   cost[a][b]=maxError
 }
 const dp=Array.from({length:8},()=>new Float64Array(113).fill(Infinity))
 const parent=dp.map(()=>new Uint8Array(113))
 dp[0][0]=0
 for(let k=1;k<=7;k++)for(let b=k;b<=112;b++)for(let a=k-1;a<b;a++){
   const error=Math.max(dp[k-1][a],cost[a][b])
   if(error<dp[k][b]){dp[k][b]=error;parent[k][b]=a}
 }
 let knots=Array.from({length:8},(_,j)=>j*16)
 const uniform=Math.max(...knots.slice(1).map((b,j)=>cost[knots[j]][b]))
 let adaptive=dp[7][112]<uniform-1e-6
 if(adaptive)for(let k=7;k>0;k--)knots[k-1]=parent[k][knots[k]]
 const percent=v=>Math.round(10000*v/width)/100
 let chosen=adaptive?dp[7][112]:uniform
 // Compare the same 113 samples against an ellipsoid of revolution. Accept only
 // near-exact outlines with poles on the axis. Keep the eight controls as fallback.
 const ellipsoid=Math.max(...points.map(({mid,r},j)=>{
   const t=j/112
   return Math.abs(mid-axis)+Math.abs(r-2*width*Math.sqrt(t*(1-t)))
 }))
 const round=ellipsoid<chosen&&ellipsoid<width*.01
 if(round){chosen=ellipsoid;adaptive=false;knots=Array.from({length:8},(_,i)=>i*16)}
 const error=percent(chosen)
 const set={height,facets:84,bands:0,spin:0}
 for(let i=0;i<8;i++){
   set['r'+i]=radii[knots[i]]
   if(adaptive&&i>0&&i<7)set['u'+i]=knots[i]/112
 }
 if(round)set.ovalRadius=width
 return {method:'lathe',profile:round?'ellipsoid':adaptive?'adaptive':'uniform',samples:points.length,adaptive,uniformError:percent(uniform),maxSampledEdgeErrorPercentOfRadius:error,
  warning:error>8?'Large edge deviation. Split the silhouette or retain the original drawing.':null,
  act:{world:'lathe',set}}
}
