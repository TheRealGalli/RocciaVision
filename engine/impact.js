// A plate of interlocking facets. Every fragment, the shock front and its wake
// share one persistent particle buffer and the existing model motion shader.
const round=x=>Number(x.toFixed(5))
export const impactSignals=['kick','snare','impact','rise','energy','voice','auto']
function bounded(key,x,min,max,integer=false){
 if(!Number.isFinite(x)||x<min||x>max||integer&&!Number.isInteger(x))
   throw Error('impact.'+key+': expected '+(integer?'integer ':'')+min+'..'+max)
}
function randomStream(seed){
 let x=seed
 return ()=>((x=(Math.imul(1664525,x)+1013904223)>>>0)/4294967296)
}

// The two halves of v meet at the bevel. u follows the four shared edges.
// Winding in XZ makes the first side face up and the second face down.
function plate(vertices,part,h,metal){
 const centre=[0,1].map(k=>round(vertices.reduce((a,v)=>a+v[k],0)/4))
 const params={h,cx:centre[0],cz:centre[1]}
 vertices.forEach(([x,z],i)=>{params['x'+i]=x;params['z'+i]=z})
 function axis(a){
   const edge='(u<.25?mix(A0,A1,4*u):u<.5?mix(A1,A2,4*u-1):u<.75?mix(A2,A3,4*u-2):mix(A3,A0,4*u-3))'.replaceAll('A',a)
   return 'mix(c'+a+','+edge+',.989*(1-abs(2*v-1)))'
 }
 return {pivot:[centre[0],0,centre[1]],surface:{part,params,metal,grid:16,
   position:[axis('x'),'h*clamp(8*(1-2*v),-1,1)*(1+.2*abs(1-2*v))',axis('z')],
   light:'.5+.43*(1-smooth(0,.14,abs(2*v-1)))+.06*cos(8*pi*u)',
   color:part%3===0?'#ada9a3':'#d7d4d0'}}
}

// A compact recipe expands before the usual Cinema / Sigillo director runs.
// p is the score-warped phase, so the launch can land exactly on a cue frame.
export function impactShot(options={}){
 if(!options||typeof options!=='object'||Array.isArray(options))throw Error('impact: expected an object')
 for(const k of Object.keys(options))if(!['shards','seed','strength','at','signal','count'].includes(k))
   throw Error('impact: unknown option '+k)
 const {shards=20,seed=17,strength=1,at=.26,signal='kick',count}=options
 bounded('shards',shards,8,30,true)
 if(shards%2)throw Error('impact.shards: use an even count for the two rings')
 bounded('seed',seed,0,65535,true)
 bounded('strength',strength,.35,1.4)
 bounded('at',at,.12,.55)
 if(count!==undefined)bounded('count',count,2048,1000000,true)
 if(!impactSignals.includes(signal))throw Error('impact.signal: choose '+impactSignals.join(', '))
 const random=randomStream(seed),N=shards/2,step=2*Math.PI/N
 const rings=[64,195,349].map((r,j)=>Array.from({length:N},(_,i)=>{
   const angle=step*(i+(random()-.5)*.24+j*.075),radius=r*(1+(random()-.5)*.18)
   return [round(radius*Math.cos(angle)),round(radius*Math.sin(angle))]
 }))
 const q='max(0,(p-'+at+')/'+round(1-at)+')'
 const gather='smooth(.705,.985,'+q+')',weight='(1-'+gather+')'
 // Outer radius 450 fixes the normalisation of every pivot. Both rings are
 // always present. An exponential radius gives a fast, decelerating front.
 const source={parametric:[]},motion=[]
 for(const i of [0,1]){
   const wake=i===1
   source.parametric.push({part:i,metal:wake ? .15 : .52,grid:48,share:wake ? .05 : .10,
     position:['(438+12*cos(tau*v))*cos(tau*u)','-11*sin(tau*v)+6*sin(8*tau*u)','(438+12*cos(tau*v))*sin(tau*u)'],
     light:'.4+.56*pow(cos(12*tau*u),4)',color:wake?'#958d82':'#dfcdb9'})
   const expansion='(1-exp(-'+(wake?3.5:5.5)+'*'+q+'))*'+weight
   const scale=(wake?'.094':'.12')+'+'+(wake?1.82:2.24)+'*'+expansion
   motion.push({firstPart:i,scale:[scale,'.35+1.6*'+expansion,scale],rotate:[0,(wake?'-':'')+'95*'+q+'*'+weight,0]})
 }
 for(let i=0;i<shards;i++){
   const j=i%N,k=(j+1)%N,group=i<N?0:1,inner=rings[group],outer=rings[group+1],part=i+2
   const {surface,pivot}=plate([inner[j],outer[j],outer[k],inner[k]],part,round(10+13*random()),round(.25+.55*random()))
   source.parametric.push(surface)
   const [x,,z]=pivot,r=Math.hypot(x,z),angle=Math.atan2(z,x)+(random()-.5)*.23
   // Invert the leading ring's radius to release each piece as it is crossed.
   const delay=round(-Math.log(1-Math.max(0,r/438-.12)/2.24)/5.5)
   const rise=(120+215*random())*strength,reach=(150+100*group+125*random())*Math.sqrt(strength)
   // Shared gravity in phase units. A second flight at 22% launch velocity
   // reaches 4.84% of the original height. Ground contact is the rest plane.
   const flight=round(Math.sqrt(8*rise/18000)),u='clamp(('+q+'-'+delay+')/'+flight+',0,1)'
   const v='clamp(('+q+'-'+round(delay+flight)+')/'+round(.22*flight)+',0,1)'
   const arc=phase=>'('+phase+'*(1-'+phase+'))'
   const progress='(('+u+'+.12*'+v+')/1.12)*'+weight
   const y='('+round(4*rise)+'*'+arc(u)+'+'+round(4*rise*.22**2)+'*'+arc(v)+')*'+weight+'+88*'+arc(gather)
   // Land on a face. Rotation stops at contact. Only the return is stylised.
   const turn=n=>n+'*'+u+'*'+weight
   motion.push({firstPart:part,pivot,
     shift:[round(reach*Math.cos(angle))+'*'+progress,y,round(reach*Math.sin(angle))+'*'+progress],
     rotate:[turn(random()>.5?180:-180),turn(round((random()-.5)*285)),turn(random()>.5?180:0)]})
 }
 return {source,mark:'letters',material:'original',effect:'still',...(count===undefined?{}:{count}),
   cue:{at,window:.35,prefer:signal},camera:'orbit',
   motion:{turn:[-21,24],tilt:[54,37],lens:1360},
   curves:[
     ...['camera.distance','camera.focus'].map(target=>({target,keys:[
       [0,1510],[at,1370],[at+.26*(1-at),2290],[at+.67*(1-at),2440],[1,1520]]})),
     {target:'camera.y',keys:[[0,0],[at,0],[at+.25*(1-at),92],[at+.56*(1-at),0]]}
   ],
   set:{motion,shade:.79,shine:.7,rim:.4,bright:'0.81+.24*pulse(p-'+at+',.056)+.1*'+(signal==='auto'?'kick':signal)},
   light:{glow:'.2+.17*pulse(p-'+at+',.064)',whiteGlow:.04},
   environment:'fog',share:.13,ambient:{seed,y:-80,height:240,density:.9,foreground:.23,wave:1.35,voice:0}}
}

export function expandImpactShots(shots){
 return shots.map((s,i)=>{
   if(!s||!Object.hasOwn(s,'impact'))return s
   const {impact,...rest}=s
   for(const k of Object.keys(rest))if(!['from','name','note','travel','count','camera','motion','colors','light','marks','mark','bindings','curves'].includes(k))
     throw Error('shots['+i+']: impact cannot be combined with '+k)
   const shot=impactShot(impact)
   if(rest.count!==undefined){
     bounded('count',rest.count,2048,1000000,true)
     if(shot.count!==undefined&&rest.count!==shot.count)throw Error('impact: conflicting counts')
   }
   if(rest.camera!==undefined||rest.motion!==undefined){delete shot.curves;delete shot.motion}
   return {...shot,...rest}
 })
}
