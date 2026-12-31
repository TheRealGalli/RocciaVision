// In-memory CPU plans. The optional pool must track the inlet clock,
// rather than re-triggering the music when each drop reaches the water.
import assert from 'node:assert/strict'
import {jetBounds} from '../../engine/core/worlds/jet.js'
import {jetImpactWGSL,linkJetImpact} from '../../engine/core/jet-impact.js'
import {library,layerDefaults} from '../../engine/core/worlds/index.js'
import {openStage} from '../../engine/core/stage.js'
import {worldTrackNames,worldRoutes} from '../../engine/core/world-tracks.js'

const {min,max,abs,sqrt,sin,cos,hypot,PI}=Math
const close=(a,b,tol=1e-8)=>assert(abs(a-b)<=tol,a+' vs '+b)
const names=['scoreDrums','scoreBass','scoreMusic','scoreEffects','scoreVoice']
const worldTracks=Object.fromEntries(worldTrackNames.map((name,i)=>[name,names[i]]))
const signals=Object.fromEntries(names.map((name,i)=>[name,{fps:60,
  values:Array.from({length:481},(_,j)=>+(j===61+i*7))}]))
const music={bpm:80,timing:{signals},worldTracks}
const routes=worldRoutes(worldTracks,signals,new Set())
const plan=acts=>openStage({size:[288,320],fps:30,hold:0,duration:8,music,acts},{},{plan:true})
const recipe=(jet={},pool={})=>[
  {name:'jet',share:.52,set:jet},
  {name:'ripples',share:.48,set:{jetLink:1,sources:1,floorY:jet.floorY??-268,...pool}}
]
const defaults=name=>Object.fromEntries(Object.entries(library[name].set).map(([k,[v]])=>[k,v]))
const layers=(jet,pool)=>recipe(jet,pool).map(({name,set})=>({
  B:library[name],com:{...layerDefaults},set:{...defaults(name),...set}
}))
const ripples=library.ripples
assert.equal(ripples.set.jetLink[0],0)
assert(Object.keys(ripples.set).length<=24)
for(const slow of [false,true])for(const rainLink of [0,5]){
  const ordinary=ripples.shaderFor([{rainLink,interval:2}],{slow})
  assert(!ordinary.includes('rv_jet_wave')&&!ordinary.includes('$jetLink'))
  const mixed=ripples.shaderFor([{rainLink},{jetLink:1}],{slow})
  assert.equal(mixed.split('fn rv_jet_wave(').length,2)
  assert(mixed.includes('&& $jetLink==0.')&&mixed.includes('rv_ripple_event('))
}
assert(jetImpactWGSL.includes('rv_score_time(P,time-delay,delay)'))
assert(jetImpactWGSL.includes('musica(emitted,i32(source.w))'))
assert(jetImpactWGSL.includes('p(P+82u)'))
assert(!jetImpactWGSL.includes('w_jet('))
const jets=[{}, {height:560,floorY:-302,speed:390,lift:0,gravity:1630,lead:355,width:602,radius:36,fan:0,split:.55},
  {height:159,floorY:-250,speed:602,lift:1000,gravity:1660,width:64,radius:26,fan:277,split:.16}]
let timings=0
for(const jet of jets)for(let track=0;track<5;track++){
  const pose={x:17,y:-52,z:84,turn:25,tilt:9,scale:1.04}
  const world=recipe({...jet,...pose,track,pulse:1.32,splash:0},pose)
  if(track%2)world.reverse()
  const {acts:[act]}=await plan([{world,slowMotion:{at:.38,rate:.15}}])
  const p=act.layers.find(l=>l.B.name==='ripples')
  assert(act.layers.every(l=>l.timeKey==='clock'&&!l.rawScoreTime))
  const {row:[x,contact,pulse,channel],maxDelay}=p.jetImpact
  assert.equal(channel,track)
  assert.equal(pulse,1.32)
  assert.equal(routes[channel],names[track])
  const b=jetBounds(jet)
  const {speed,lift,gravity,height}=act.layers.find(l=>l.B.name==='jet').set
  // Independent centreline flight under gravity, including the inlet.
  const t=(lift+hypot(lift,sqrt(2*gravity*height)))/gravity
  close(contact,t+b.leadTime)
  close(x,b.lip[0]+speed*t)
  const c=act.slowMotion
  const born=signals[routes[channel]].values.indexOf(1)/60
  for(let i=0;i<80;i++){
    const r=5.5*p.set.wavelength*i/80
    const delay=contact+r/p.set.waveSpeed
    const arrived=c.inverse(c.absolute(born)+delay)
    close(c.songTime(arrived,delay),born,.000001)
    assert(c.songTime(arrived-.001,delay)<born)
    assert(c.songTime(arrived+.001,delay)>born)
    assert(delay+1/240<=maxDelay)
    timings++
  }
}

// The radial part can still depend on a prior slow shot after the
// last emitted water parcel itself has faded out.
const same=recipe({},{waveSpeed:220,wavelength:180})
const history=await plan([{world:same,slowMotion:{at:.9}},{from:2,world:same,travel:{cut:true}},
  {from:5.1,world:same,travel:{cut:true}}])
assert(jetBounds().lifetime<3.1)
assert.equal(history.acts.at(-1).scoreHistory.rows.length,1)
const changed=await plan([{world:same,slowMotion:{at:.9}},
  {from:2,world:recipe({speed:770}),travel:{cut:true}}])
assert.equal(changed.acts[1].scoreHistory,undefined)

// No custom clock, second emitter, duplicate drop event, hidden source,
// non-coincident frames or clipped footprint can silently change the link.
const reject=world=>assert.rejects(plan([{world}]),/jetLink/)
for(const jet of [{height:0},{speed:0},{radius:0},{width:0},{lift:'kick'},{pulse:'p'},
  {track:1.5},{track:5},{speed:2200},{intensity:0},{intensity:'kick'},{light:0},
  {clock:0},{scale:0},{turn:20},{z:4}])await reject(recipe(jet))
for(const p of [{jetLink:2},{sources:3},{interval:.9},{clock:'t'},{width:320},
  {depth:470},{waveSpeed:'420+kick'},{floorY:-68},{wavelength:14}])await reject(recipe({},p))
await reject([recipe()[1]])
const loose=recipe().map(({name,set})=>({name,set}))
await reject([...loose,loose[0]])
await reject([...loose,loose[1]])
const collide=layers({},{rainLink:1})
assert.throws(()=>linkJetImpact(collide),/jetLink/)
const occupied=layers()
for(let i=0;i<8;i++)occupied[1].set['extra'+i]=0
assert.throws(()=>linkJetImpact(occupied),/extended/)
const quiet=layers({pulse:0})
linkJetImpact(quiet)
assert.equal(quiet[1].jetImpact.row[2],0)

// The carrier and its slope fade smoothly at both the centre and the
// edge. Check the derivative in local units before the layer transform.
const field=(r,phase,lambda)=>{
  const x=r/lambda
  if(x<=0||x>=5.5)return [0,0]
  const a=min(1,x/.35),b=min(1,(5.5-x)/1.5)
  const A=a*a*(3-2*a),B=b*b*(3-2*b),att=1/sqrt(1+x)
  const envelope=A*B*att,angle=phase-2*PI*x
  const d=att*(6*a*(1-a)*B/.35-4*b*(1-b)*A-.5*A*B/(1+x))/lambda
  return [envelope*sin(angle),d*sin(angle)-2*PI/lambda*envelope*cos(angle)]
}
let slopes=0
for(const lambda of [32,125,800])for(let i=0;i<256;i++){
  const r=lambda*i*5.5/255,a=i/17,e=lambda*1e-6
  const expected=(field(r+e,a,lambda)[0]-field(r-e,a,lambda)[0])/(2*e)
  close(field(r,a,lambda)[1],expected,1e-7)
  slopes++
}
console.log('Jet basin CPU OK',{timings,slopes,tracks:names.length})
