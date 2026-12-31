import {c2Profile} from './curve-c2.js'

// Local progress at the slow passage, then turn, tilt, distance, vertical
// aim, and optional lateral aim. Positive Y up. Angles in degrees.
const paths={
 plateUnder:[[.35,.61],[-12,-3,-1,7],[32,24,23,17],[2330,2240,2230,2260],[0,0,0,0]],
 caustics:[ [.36,.64],[-10,-3,0,9],[30,42,45,57],[2450,2300,2290,2470],[-60,-78,-80,-100]],
 pendulums:[[.38,.66],[49,39,36,26],[17,11,9,6],[2490,2210,2190,2380],[47,13,9,-35]],
 strings:   [[.36,.63],[-24,-7,-3,18],[-7,1,2,9],[2200,1810,1820,2090],[66,51,48,20]],
 nodalPlate:[[.35,.61],[-16,-3,-1,7],[49,66,67,79],[2190,1980,1970,1890],[0,0,0,0]],
 jet:       [[.31,.58],[33,20,19,6],[23,14,13,22],[2170,1940,1930,2150],[4,-16,-19,-44]],
 vortexRing:[[.34,.62],[-18,-4,-1,22],[36,19,18,32],[2150,1850,1840,2120],[12,2,-1,-21]],
 pressed:   [[.36,.62],[-18,-6,1,16],[47,34,32,28],[2190,1840,1840,2100],[0,-25,-25,0]],
 dust:      [[.35,.61],[-14,-3,-1,12],[12,7,6,17],[2030,1890,1880,2080],[-132,-67,-62,-167],[-83,-6,5,86]],
 orbital:   [[.4,.64],[-20,-1,0,23],[16,27,28,40],[2130,2020,2010,2200],[10,2,0,-12]],
 fabric:    [[.3,.58],[-23,-4,-2,18],[6,1,0,-6],[2100,1960,1950,2040],[55,5,0,-45]],
 crystal:   [[.44,.68],[-17,-2,0,18],[3,12,13,22],[1880,1750,1740,1950],[14,2,1,-17]],
 ripples:   [[.34,.62],[-13,-1,1,16],[22,36,37,48],[2040,1890,1880,1700],[5,-42,-46,-84]],
 rainBasin: [[.35,.61],[-7,-1,0,13],[15,26,27,42],[1900,1850,1845,1750],[82,8,2,-63]],
 leaves:    [[.34,.57],[-10,-2,-1,7],[8,3,2,-6],[1860,1720,1710,1810],[48,4,0,-61],[-52,-3,2,70]],
 sand:      [[.35,.61],[18,4,2,-9],[3,12,13,22],[1900,1710,1700,1870],[75,2,-3,-76]],
 smoke:     [[.37,.64],[6,1,0,-12],[4,9,10,14],[1720,1640,1640,1980],[-37,-2,2,68]],
 bubbles:   [[.36,.63],[8,1,0,-12],[4,9,10,16],[1840,1720,1710,1630],[-60,-3,3,66]],
 ferrofluid:[ [.31,.59],[-14,-2,0,13],[27,16,15,23],[1980,1830,1820,1980],[-44,0,3,-30]],
 fireRing:  [[.36,.63],[-13,-2,0,15],[26,15,14,7],[1870,1700,1695,1790],[-45,-22,-20,32]],
 shelter:   [[.32,.56],[8,1,0,-12],[21,10,9,2],[1990,1900,1890,1660],[45,3,0,-25]],
 wildfire:  [[.32,.56],[-12,-1,1,14],[11,4,3,-4],[1870,1650,1640,1740],[-34,-4,0,45]],
 embers:    [[.38,.61],[-7,-1,0,6],[9,14,15,19],[1580,1700,1710,1940],[-30,-50,-52,-68]],
 downpour:  [[.35,.61],[-8,-1,0,9],[3,11,12,22],[1870,1760,1750,1610],[34,-8,-11,-58]],
 drizzle:   [[.36,.63],[4,2,2,-3],[10,14,14,19],[1750,1670,1665,1600],[-12,-31,-32,-53],[-29,-2,2,34]],
 squall:    [[.38,.58],[-17,-2,0,18],[6,9,9,14],[1770,1690,1690,1840],[14,2,1,-17],[-52,-3,3,52]],
 quench:    [[.36,.64],[-15,-1,1,13],[1,5,6,16],[1870,1590,1590,1790],[8,27,25,-40]],
 blizzard:  [[.39,.62],[12,2,0,-12],[4,8,9,17],[1920,1780,1770,1610],[16,0,-2,-26],[52,5,-2,-47]],
 thaw:      [[.35,.59],[-9,-1,0,8],[17,10,9,2],[1650,1720,1725,1890],[-45,-2,3,51]],
 steam:     [[.37,.64],[-6,-1,0,7],[1,7,8,16],[1630,1730,1740,1960],[-43,-2,4,66]],
 ink:       [[.35,.61],[10,1,0,-10],[13,5,4,-3],[1910,1770,1760,1640],[52,5,0,-53]],
 discharge: [[.33,.58],[-14,-1,1,19],[-6,0,1,7],[2150,1920,1920,2080],[0,0,0,0]],
 aurora:    [[.41,.63],[-19,-2,0,14],[-7,-1,0,8],[1830,1690,1680,1740],[-19,-2,1,23]]
}

// Match the camera instruction and its own negation as one unit. Otherwise
// "no camera motion during rain" bans rain, or "sideways camera move"
// is interpreted as a wind change by the material selector.
const terms=[
 ['guided',/\b(?:(?:non voglio|evita) (?:la )?camera (?:ferma|fissa)|no (?:fixed|still) camera)\b/g],
 ['locked',/\b(?:senza|niente|non voglio|nessun[ao]?|evita) (?:i |la |il |una? )?(?:(?:rotazione|spostamento|moviment[oi]) (?:lateral[ei] |di lato )?(?:di |della )?camera|carrellat[ae] (?:laterale|avanti|indietro|di lato|orbital[ei]|circolar[ei])|orbit[ae] (?:di |della )?camera)\b/g],
 ['locked',/\b(?:without|no|avoid) (?:a |any )?(?:lateral )?camera (?:motions?|movements?|moves?|rotation)\b/g],
 ['locked',/\b(?:(?:senza|non|evita di) (?:far )?(?:ruotare|girare) (?:la )?camera|(?:avoid|do not|don t) (?:rotating|rotate) (?:the )?camera)\b/g],
 ['locked',/\b(?:without|no|avoid) (?:an? )?(?:orbital|circular) (?:(?:tracking|dolly) shot|camera(?: shot)?)\b/g],
 ['orbit',/\b(?:carrellata (?:circolare|orbitale)|moviment[oi] circolar[ei] (?:di |della )?camera|(?<!in )orbita circolare(?! (?:di |per )(?:un |una |il |la )?(?:cometa|satellite|pianeta|asteroide))|camera (?:ruota|gira) in cerchio|circular camera moves?|(?:orbital|circular) (?:(?:tracking|dolly) shot|camera(?: shot)?))\b/g],
 ['slide',/\b(?:(?:muovi|sposta) (?:la )?camera (?:di lato|lateralmente)|lateral camera moves?)\b/g],
 ['guided',/\b(?:camera|inquadratura|cinepresa|ripresa) (?:laterale|inclinata|in diagonale)\b/g],
 ['locked',/\b(?:non|senza|evita di) (?:far )?(?:muovere|spostare|muovendo) (?:la )?(?:camera|macchina da presa|cinepresa|telecamera)\b/g],
 ['locked',/\b(?:senza|nessun|niente|non voglio|evita) (?:un |i |il |la |che la )?(?:moviment[oi] (?:di |della )?camera|camera (?:in movimento|che si muove|si muova)|carrellat[ae]|orbit[ae])\b/g],
 ['locked',/\b(?:camera|inquadratura|ripresa|macchina da presa|cinepresa|telecamera) (?:deve (?:essere|restare) |resta |rimane |rimanga |resti )?(?:sempre )?(?:non si muov[ae]|ferma|fissa|bloccata|immobile|statica|su treppiede)\b/g],
 ['locked',/\b(?:keep |leave )?(?:the )?camera (?:is |stays |remains |should be |must be )?(?:locked|stationary|static|fixed|still|doesn t move|does not move)\b/g],
 ['locked',/\b(?:(?:fixed|stationary|static|still|locked(?: off)?) (?:shot|camera)|(?:without|no|avoid) (?:camera (?:movement|motion|moves?)|dolly|orbit)|(?:don t|do not|never) move (?:the )?camera)\b/g],
 ['slide',/\b(?:(?:moviment[oi]|spostamento) lateral[ei] (?:di |della )?camera|carrellata (?:laterale|di lato)|(?:sideways|lateral) camera (?:moves?|motion|movement)|truck (?:left|right))\b/g],
 ['out',/\b(?:carrellata (?:indietro|all indietro)|dolly out|pull back|arretra (?:la )?camera)\b/g],
 ['in',/\b(?:carrellata (?:avanti|in avanti)|dolly in|push in|avvicina (?:la )?camera)\b/g],
 ['orbit',/\b(?:orbita (?:attorno|intorno|di camera)|(?:camera|ripresa|inquadratura) orbitale|orbit(?:ing|al)? (?:the|around|camera)|camera orbit)\b/g],
 ['guided',/\b(?:(?:camera|cinepresa|ripresa|inquadratura|macchina da presa) (?:in movimento|dinamica|mobile|che si muove|si muove|non fissa)|(?:muovi|sposta) (?:la )?(?:camera|macchina da presa|cinepresa|telecamera)|moviment[oi] (?:di |della )?camera|(?:moving|dynamic) camera|camera (?:moves?|motion|movement)|move (?:the )?camera|carrellata|dolly)\b/g]
]
function instructions(brief){
 let text=brief.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^a-z0-9.,;!?\n]+/g,' ')
 let kind
 for(const [key,re] of terms)text=text.replace(re,()=>{kind??=key;return ' '})
 return {kind,text:kind?text.replace(/ +/g,' ').trim():brief}
}
export const effectBrief=brief=>instructions(brief).text

// A centered subject inside a sphere of radius R lies in the cone tangent
// to the sphere. At the focal plane its radius is F*R / sqrt(D²-R²).
// Vision projects with U = min(width,height)/1080. Leave 6% per edge.
const lens=1350
const fit=(r,focal=lens)=>Math.ceil(Math.hypot(1,focal/(.44*1080))*r)
const tracks=['turn','tilt','distance','y','x']

export function checkLens({brief='',camera='auto',seconds=6,radius=450}={}){
 if(!['auto','guided','locked'].includes(camera))throw Error('Choose auto, guided or locked')
 if(typeof brief!=='string'||brief.length>1500)throw Error('Invalid camera brief')
 if(!Number.isFinite(seconds)||seconds<=0||seconds>900)throw Error('Use shot seconds in (0,900]')
 if(!Number.isFinite(radius)||radius<0||fit(radius+100)+700>1e6)throw Error('Subject radius exceeds camera range')
}
export function effectCamera(id,seed,{brief='',camera='auto',seconds=6,radius=450,move=false,varyPose=false}={}){
 if(!Object.hasOwn(paths,id))throw Error('Unknown effect ID')
 if(!Number.isInteger(seed)||seed<0||seed>2147483647)throw Error('Invalid camera seed')
 checkLens({brief,camera,seconds,radius})
 const requested=instructions(brief).kind
 const kind=camera==='locked'?'locked':requested??(camera==='guided'||move?'guided':'locked')
 const turn=-6+((seed+2357)%65536)%13
 const r=Math.max(id==='plateUnder'?Math.min(326000,radius*1.65):radius,id==='discharge'?600:['blizzard','thaw'].includes(id)?560:0)
 let h=Math.imul(seed+1,0x9e3779b9)
 h=Math.imul(h^(h>>>16),0x7feb352d)
 // For an automatic repeat, hold one of this effect's four authored
 // poses. No curves or implicit movement, even for long exposures.
 if(kind==='locked'&&camera==='auto'&&!requested&&varyPose===true){
   const [,yaw,pitch,distance,y,x]=paths[id]
   const j=(h>>>16)%4,mirror=id==='squall'?(seed%2?1:-1):((h&1)?1:-1)
   const target=[mirror*(x?.[j]??0),y?.[j]??0,0]
   return {camera:'locked',motion:{turn:mirror*yaw[j],tilt:pitch[j],target,lens,
     distance:Math.max(distance[j],fit(r+Math.hypot(...target)))}}
 }
 if(kind==='locked'&&id==='caustics')return {camera:'locked',motion:{turn,tilt:38,lens,distance:Math.max(2290,fit(radius))}}
 if(kind==='locked'&&id==='pendulums')return {camera:'locked',motion:{turn:38+turn,tilt:11,lens,distance:Math.max(2310,fit(radius))}}
 if(kind==='locked'&&id==='strings')return {camera:'locked',motion:{turn,tilt:3,lens,distance:Math.max(1830,fit(radius+50)),target:[0,50,0]}}
 if(kind==='locked'&&id==='pressed')return {camera:'locked',motion:{turn,tilt:32,lens,distance:Math.max(1890,fit(radius))}}
 if(kind==='locked'&&id==='plateUnder')return {camera:'locked',motion:{turn,tilt:24,lens,distance:Math.max(2220,fit(r))}}
 if(kind==='locked'&&id==='nodalPlate')return {camera:'locked',motion:{turn,tilt:67,lens,distance:Math.max(1990,fit(radius))}}
 if(kind==='locked'&&id==='jet'){
   const focal=fit(radius,1370)<=1e6?1370:lens
   return {camera:'locked',motion:{turn:25,tilt:17,lens:focal,distance:Math.max(1870,fit(radius,focal))}}
 }
 if(kind==='locked')return {camera:'locked',motion:{turn,tilt:['orbital','vortexRing'].includes(id)?32:id==='dust'?14:id==='ferrofluid'?24:['ripples','rainBasin'].includes(id)?32:6,lens,...(id==='dust'?{target:[0,-113,0]}:{}),distance:Math.max(id==='fabric'||id==='dust'?1990:1770,fit(id==='dust'?radius+113:radius))}}

 const [[first,second],...values]=paths[id]
 const side=kind==='slide'&&/\btruck right\b/i.test(brief)?1:
   kind==='slide'&&/\btruck left\b/i.test(brief)?-1:
   id==='squall'?(seed%2?1:-1):((h&1)?1:-1)
 const scale=.8+((h>>>1)%21)/100
 const times=[0,first,second,1]
 // Keep the precipitation emitter fixed. Move the lens, not the field.
 if(kind==='in'||kind==='out'){
   const dolly=[1920,1750,1740,1560]
   values.splice(0,values.length,[turn,turn,turn,turn],[6,6,6,6],kind==='in'?dolly:dolly.reverse())
 }
 if(kind==='slide'){
   const horizontal=[-58,-3,3,58]
   values.splice(0,values.length,[0,0,0,0],[6,6,6,6],[1770,1770,1770,1770],[0,0,0,0],horizontal)
 }
 if(kind==='orbit')values.splice(0,values.length,[-23,-2,1,19],[6,6,6,6],[1770,1770,1770,1770])
 // A lateral move or an orbit should keep a horizontal receiver visible.
 // At the generic six-degree pitch a depression collapses into a narrow line.
 if(['orbit','in','out','slide'].includes(kind)){
   const tilt={pendulums:12,caustics:42,pressed:36,nodalPlate:65,plateUnder:24,ripples:34,rainBasin:27,
     jet:17,orbital:28,vortexRing:26,ferrofluid:23,fireRing:26,dust:16,shelter:16}[id]
   if(tilt!==undefined)values[1]=Array(4).fill(tilt)
   // Keep the entire swing and both ends of the axle in the square frame.
   if(id==='pendulums'){
     if(kind==='orbit'){
       values[0]=[46,31,29,15]
       values[2]=[2390,2200,2180,2150]
     }else if(kind==='slide'){
       values[0]=Array(4).fill(25)
       values[2]=Array(4).fill(2070)
     }else{
       values[0]=Array(4).fill(side*(27+turn))
       values[2]=[2470,2300,2290,2160]
       if(kind==='out')values[2].reverse()
     }
   }
 }
 const amplitude=a=>Math.max(0,...(a??[]).map(Math.abs))
 // Bound aim displacement on the entire C2 path by componentwise maxima.
 // Protect the discharge electrodes and the centres of the snow landings.
 const safe=fit(r+Math.hypot(amplitude(values[3]),amplitude(values[4])))
 const extra=Math.max(0,safe-Math.min(...values[2]))
 const distanceMax=Math.max(...values[2])+extra
 const angular=Math.min(1,1800/distanceMax)
 const limits=[12*angular,7*angular,160,52,60]
 const curves=[],start=[]
 values.forEach((v,i)=>{
   const keys=v.map((y,j)=>[times[j],y])
   const peak=Math.max(...c2Profile(keys).peakSpeed)
   // Multiply an entire track by one factor to preserve the C2 join and
   // avoid overshooting. Cap speed in seconds when p advances linearly.
   const factor=peak?Math.min(scale,seconds*limits[i]/peak):0
   const mirror=((i===0&&peak>0)||i===4)?side:1
   const offset=i===2?extra:0
   const samples=keys.map(([t,y])=>[t,offset+mirror*(v[0]+factor*(y-v[0]))])
   start.push(samples[0][1])
   if(!peak)return
   curves.push({target:'camera.'+tracks[i],time:'p',easing:'c2',keys:samples})
   if(i===2)curves.push({target:'camera.focus',time:'p',easing:'c2',keys:samples.map(a=>[...a])})
 })
 const motion={turn:start[0],tilt:start[1],distance:start[2],lens,target:[start[4]??0,start[3]??0,0]}
 return {camera:'locked',motion,curves}
}
