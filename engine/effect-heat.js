import {movingBody} from './effect-weather.js'
import {compileFlameHeat} from './core/flame-heat.js'

// Surface heat is normally a visual envelope. Couple it to the actual
// emitter only when the caller asks for a local source or for melting.
const fire=/\b(?:fuoco|fiamm[ae]|torcia|falo|fire|flames?|torch)\b/
const melt=/\b(?:sciogl\w*|fonde|fondere|disgelo|scongela\w*|melts?|melting|thaws?|thawing)\b/
const ice=/\b(?:ghiaccio|brina|gelat[oa]|congelat[oa]|ice|frost|frozen)\b/
const nearby=/\b(?:calore localizzato|riscaldamento locale|local heat|localized heat|heats? only|scalda solo|riscalda solo|zona di contatto|(?:fire|flame) near (?:the |a )?(?:model|object|surface)|fiamm[ae] vicin[ae] (?:al |alla )?(?:modello|superficie)|vicin[aoie] (?:al |alla )?(?:fuoco|fiamm\w*)|near the (?:fire|flame))\b/
export function wantsHeat(rules){
  const {yes}=rules
  return rules.forModel&&fire.test(yes)&&(melt.test(yes)&&ice.test(yes)||nearby.test(yes))
}
export function heatPlan(spec,rules){
  const yes=rules.yes
  const melting=melt.test(yes)&&ice.test(yes)
  if(spec===undefined&&!wantsHeat(rules))return
  const fail=text=>{throw Error('ideas.flameHeat '+text)}
  if(!rules.forModel)fail('needs forModel')
  if(spec!==undefined&&(!spec||typeof spec!=='object'||Array.isArray(spec)))fail('expects an object')
  for(const key of Object.keys(spec??{}))
    if(!['side','power','inertia','phaseChange','clock'].includes(key))fail('unknown option '+key)
  const {side=/\b(?:sinistr[ao]|left)\b/.test(yes)?'left':/\b(?:destr[ao]|right)\b/.test(yes)?'right':'center',
    inertia=.36,phaseChange=melting,power=phaseChange?.72:.88}=spec??{}
  if(!['left','right','center'].includes(side))fail('side must be left, right or center')
  if(!Number.isFinite(power)||power<=0||power>1)fail('power must be in (0,1]')
  const clock=spec?.clock
  compileFlameHeat({flame:true,inertia,phaseChange,clock})
  if(movingBody.test(yes)||rules.hasAssembly||['rise','fall'].includes(rules.explicit.assemble??rules.states.assemble))
    fail('requires a fixed model without assembly')
  if(rules.policy==='preserve'||rules.heat||(rules.explicit.heat??rules.states.heat)==='off')fail('conflicts with a preserved or unheated surface')
  if(phaseChange){
    if(rules.relief)fail('phaseChange supports initial moisture only, remove rain relief')
    if(rules.frost||rules.noThaw||rules.policy==='dry'||rules.explicit.frost==='off'||rules.explicit.wet==='off')
      fail('melting requires initial frost and permits liquid water')
    if(rules.explicit.frost&&rules.explicit.frost!=='fall'||rules.explicit.wet&&rules.explicit.wet!=='rise')
      fail('phaseChange drives frost loss and released water')
    if(rules.explicit.heat&&rules.explicit.heat!=='hold')fail('phaseChange needs constant heat gain')
  }
  return {side,inertia,phaseChange,power,clock}
}

export function restrictFire(r,requested,excluded,ideas){
  if(!r.flameHeat)return
  const water=['drizzle','downpour','squall','quench'].some(name=>requested.has(name))
  const allowed=water?(r.keepFire?['wildfire']:['quench']):['wildfire','embers']
  const compatible=!requested.size||['wildfire','embers','quench','blizzard','thaw'].some(id=>requested.has(id))
  for(const {id} of ideas)if(!allowed.includes(id)||!compatible||water&&!r.keepFire&&r.flameHeat.phaseChange)excluded.add(id)
  if(!requested.has('embers'))requested.set(allowed[0],8)
}

export function applyHeat(shot,rules,radius){
  if(!rules.flameHeat)return
  const {side,power,inertia,phaseChange}=rules.flameHeat
  const span=Math.min(1050,Math.max(120,radius))
  const dir=side==='left'?-1:side==='right'?1:0
  const {set,ambient}=shot
  const down=shot.environment==='embers'
  Object.assign(ambient,{x:Math.round(dir*.56*span),floorY:-Math.round(.8*span),
    width:Math.round(span*(dir?.92:1.55)),height:Math.round(span*(down?.87:1.55)),
    wind:rules.calm?0:-dir*22})
  set.heatSource={flame:true,inertia,phaseChange,...(rules.flameHeat.clock?{clock:rules.flameHeat.clock}:{})}
  set.heat=!phaseChange&&(rules.explicit.heat??rules.states.heat)&&typeof set.heat==='string'?power+'*('+set.heat+')':power
  if(phaseChange){
    set.frost=1
    delete set.wet
  }
}
