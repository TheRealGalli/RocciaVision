// A change of camera need not interrupt a wave already travelling through
// the same material. Only these worlds use an absolute simulation clock.
import {pendulumDelay} from './worlds/pendulums.js'
import {stringsDelay} from './worlds/strings.js'
import {jetDelay} from './worlds/jet.js'
const persistent=new Set(['caustics','strings','pendulums','nodalPlate','jet','fabric','plume','bubbles','rain','ripples','orbital','dustBed','vortexRing'])
const depth=3

function sameControls(a,b,world){
  return Object.keys(a).length===Object.keys(b).length&&Object.entries(a).every(([k,v])=>{
    if(!Object.hasOwn(b,k)||v!==b[k])return false
    if(Number.isFinite(v)||(world&&k==='clock'&&v==='T'))return true
    // Only the light gain may follow a shared formula. Of the arguments
    // supplied by stage.values, t and p are local to the current shot.
    return (world==='strings'||world==='caustics'||world==='pendulums')&&k==='intensity'&&
      typeof v==='string'&&!/\b(?:t|p)\b/.test(v)
  })
}
function sameWorld(a,b){
  // The number, order and shares of all layers determine which point
  // belongs to which world. Keep linked rain and ripples together.
  return (b.tr.cut===true||b.tr.seconds===0)&&a.to===b.from&&a.layers.length===b.layers.length&&
    a.layers.every((l,j)=>{
      const r=b.layers[j]
      return l.B===r.B&&persistent.has(l.B.name)&&l.share===r.share&&
        l.set.clock==='T'&&Number.isInteger(l.set.seed)&&Object.keys(l.set).length<=44&&
        sameControls(l.set,r.set,l.B.name)&&sameControls(l.com,r.com)
    })
}

// Upper bounds on the age passed to rv_score_time, using the same clamps
// as the world programs. A loose bound merely keeps an extra old ramp.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi))
function maxDelay({B,set:s,jetImpact}){
  if(jetImpact)return jetImpact.maxDelay
  switch(B.name){
    case 'strings':return stringsDelay(s)
    case 'pendulums':return pendulumDelay(s)
    case 'nodalPlate':return clamp(s.echo,0,3)+.35
    case 'jet':return jetDelay(s)
    case 'vortexRing':
    case 'caustics':
    case 'orbital':return clamp(s.echo,0,3)
    case 'dustBed':return clamp(s.flight,.6,6)
    case 'fabric':return clamp(s.length,120,3600)/clamp(s.speed,180,3600)
    case 'plume':return Math.min(Math.abs(clamp(s.height,-5000,5000))/1150,clamp(s.life,.25,60)/1.05)
    case 'rain':case 'ripples':{
      const flight=Math.sqrt(2*clamp(s.height,50,6000)/clamp(s.gravity,100,8000))
      return Math.max(flight+.59,B.name==='ripples'?clamp(s.interval,0,30):0)
    }
    case 'bubbles':{
      const peak=1.25*clamp(s.radius,6,180)*clamp(s.burst,0,3)
      const tail=Math.max(.62,2*Math.sqrt(2*peak/clamp(s.gravity,200,8000))+.12)
      return clamp(s.height,100,5000)/clamp(s.pulseSpeed,100,10000)+tail
    }
    default:return Infinity
  }
}

// Every ramp maps its own endpoints to themselves. Only ramps, not
// intervening linear shots, require history. Preflight a whole run before
// assigning rows so overflow cannot create a discontinuity at a later cut.
export function planWorldHistory(acts){
  let used=0
  for(let first=0,last;first<acts.length;first=last+1){
    last=first
    while(last+1<acts.length&&sameWorld(acts[last],acts[last+1]))last++
    if(first===last)continue
    const limit=.001+Math.max(...acts[first].layers.map(maxDelay))
    const ramps=[],pending=[]
    for(let i=first+1;i<=last;i++){
      const act=acts[i],previous=acts[i-1].slowMotion
      if(previous?.enabled)ramps.unshift(previous)
      while(ramps.length&&ramps.at(-1).snap+ramps.at(-1).R<act.from-limit)ramps.pop()
      if(!ramps.length)continue
      if(ramps.length>depth){
        previous.notes.push('More than '+depth+' previous slow passages can affect shots '+first+'–'+last+'. Musical delays stay local to each shot in this group.')
        pending.length=0
        break
      }
      const rows=ramps.map(c=>[c.snap-act.from,c.L,c.R,c.alpha])
      // A negative local center flags this layer for history reads. An
      // unwarped incoming shot uses a zero-depth marker with the same flag.
      const c=act.slowMotion
      const clock=c?.enabled?[-c.center,c.L,c.R,c.alpha]:[-1,0,0,0]
      pending.push({act,rows,clock})
    }
    for(const {act,clock,rows} of pending){
      act.scoreHistory={clock,rows}
      used=Math.max(used,rows.length)
    }
  }
  return used
}

export function historyWGSL(count){
  if(!Number.isInteger(count)||count<1||count>depth)throw Error('Invalid world history depth')
  return `let marker=p(P+91u);
  let c=vec4f(abs(marker.x),marker.yzw);
  if(marker.x<0. && delay>0.){
    let local=p(P).x;
    // Maximum retardation is (16/81)*c.z*c.w. Skip all history
    // loads when even the earliest possible emission is in this shot.
    if(local-delay<.2*c.z*c.w){
      let emission=slow_local(local,c)-delay;
      if(emission<0.){
        for(var j=0u;j<${count}u;j=j+1u){
          let prior=p(P+89u-j);
          if(prior.w==0.){break;}
          let delta=emission-prior.x;
          if(delta>=prior.z){break;}
          if(delta>-prior.y){
            return tt+min(0.,prior.x+slow_real_delta(delta,prior)-local);
          }
        }
      }
    }
  }`
}
