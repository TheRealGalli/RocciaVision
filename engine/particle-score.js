// Compile musical controls to ordinary Vision formulas. The resulting act
// carries its own choreography and can be saved, edited, rendered or replayed.
import {c2Formula} from './curve-c2.js'
import {goodName,parse} from './formula.js'
import {library} from './core/worlds/index.js'

const fields={
  camera:'distance turn tilt roll lens x y z shake blur focus air depthTint'.split(' '),
  marks:'pixels size bySize byColor turn follow vary change paint gain'.split(' '),
  light:['exposure','tone','glow','whiteGlow','shoulder','pointShoulder'],
  set:'light scale x y z turn tilt roll tint pure'.split(' ')
}
// These counts and seeds are consumed while baking, before frame evaluation.
const fixed={nebula:['form','stretch','holes','threads'],ring:['form'],shards:['pieces']}
const fail=message=>{throw Error('directAct: '+message)}
function check(value,keys,label){
  if(!value||typeof value!=='object'||Array.isArray(value))fail(label+' must be an object')
  for(const key of Object.keys(value))if(!keys.includes(key))fail(label+': unknown field '+key)
}
function number(v,label){
  if(!Number.isFinite(v))fail(label+' must be finite')
  return v
}

// Resolve only native numeric fields. The set alias always addresses layer 0.
function resolve(act,target){
  const match=typeof target==='string'&&/^(?:(?:layers\.(\d+)\.)?(set)|(camera|marks|light))\.([a-zA-Z]\w*)$/.exec(target)
  if(!match)fail('expected set.key, layers.1.set.key, camera.key, marks.key or light.key')
  const [,index,set,other,key]=match
  if(key in Object.prototype)fail('invalid target '+target)
  if(other){
    if(!fields[other].includes(key))fail('not a numeric control: '+target)
    return {owner:act,group:other,key}
  }
  const i=Number(index??0)
  let owner=act,name=act.world
  if(Array.isArray(act.world)){
    const layer=act.world[i]
    if(!layer)fail('missing layer '+i)
    if(typeof layer==='string')act.world[i]={name:layer}
    owner=act.world[i]
    name=owner.name
  }else if(i!==0)fail('missing layer '+i)
  if(typeof name!=='string')fail('missing world for '+target)
  if(name==='model'&&key==='morph'&&!owner.set?.target)fail('set.morph requires set.target on that model')
  if(Object.hasOwn(library,name)){
    if(!fields.set.includes(key)&&!Object.hasOwn(library[name].set||{},key))
      fail(name+' has no numeric control '+key)
    if(Object.hasOwn(fixed,name)&&fixed[name].includes(key))fail(target+' is fixed at load time')
  }
  return {owner,group:set,key}
}

// Summing clamped differences holds the ends and avoids deep ternary trees.
// p follows any cue retiming. t follows elapsed seconds within this act.
function timeline({target,keys,time='p',easing='smooth'}){
  if(!['p','t'].includes(time))fail(target+': time must be p or t')
  if(!['smooth','linear','pchip','c2'].includes(easing))fail(target+': easing must be smooth, pchip, c2 or linear')
  if(!Array.isArray(keys)||keys.length<2)fail(target+': expected at least two [time,value] keys')
  let previous=-1,level=0,formula=''
  for(const pair of keys){
    if(!Array.isArray(pair)||pair.length!==2)fail(target+': expected [time,value]')
    const at=number(pair[0],target),value=number(pair[1],target)
    if(at<0||at<=previous||(time==='p'&&at>1))fail(target+': use increasing nonnegative times, p within 0..1')
    if(previous<0)formula=String(value)
    else if(easing!=='c2'&&value!==level){
      const progress=easing!=='linear'?`smooth(${previous},${at},${time})`:`clamp((${time}-${previous})/(${at}-${previous}),0,1)`
      formula+=`+(${number(value-level,target)})*${progress}`
    }
    previous=at
    level=value
  }
  if(easing==='c2')return c2Formula(keys,time,target)
  // Hermite interpolation with Fritsch–Butland interior tangents. The
  // smoothstep base already holds both ends and every direction reversal.
  // Each added basis has slope 1 at its key and zero outside its neighbours.
  if(easing==='pchip')for(let i=1;i<keys.length-1;i++){
    const [a,y0]=keys[i-1],[b,y1]=keys[i],[c,y2]=keys[i+1]
    const h=b-a,k=c-b,d0=(y1-y0)/h,d1=(y2-y1)/k
    if(!d0||!d1||Math.sign(d0)!==Math.sign(d1))continue
    const m=number(3*(h+k)/((2*k+h)/d0+(k+2*h)/d1),target)
    const left=`clamp((${time}-${a})/${h},0,1)`
    const right=`clamp((${c}-${time})/${k},0,1)`
    formula+=`+(${m})*(${time}-${b})*(${left}*${right})^2`
  }
  return formula
}

// Per target, one baseline (curve or optional base) plus any number of
// gain-scaled envelopes. Clamp the sum once. For speed, limit the rate before
// stage.js integrates it. Use a wholly negative range for a reverse move.
export function directAct(act,{bindings=[],curves=[]}={}){
  if(!act||typeof act!=='object'||Array.isArray(act))fail('expected an act')
  if(!Array.isArray(bindings)||!Array.isArray(curves))fail('bindings and curves must be arrays')
  const result=structuredClone(act),groups=new Map()
  function track(target){
    const {owner,group,key}=resolve(result,target)
    const id=group==='set'&&Array.isArray(result.world)?'layers.'+result.world.indexOf(owner)+'.set.'+key:group+'.'+key
    if(!groups.has(id))groups.set(id,{owner,group,key,terms:[]})
    return groups.get(id)
  }
  function optionsFor(row){
    const c=track(row.target)
    for(const k of ['mode','from','range','base']){
      const value=row[k]
      if(value===undefined)continue
      if(k==='mode'){
        if(!['position','speed'].includes(value))fail('mode must be position or speed')
      }else if(k==='range'){
        if(!Array.isArray(value)||value.length!==2||number(value[0],k)>number(value[1],k))fail('range must be [minimum,maximum]')
      }else number(value,k)
      if(c[k]!==undefined&&String(c[k])!==String(value))fail(row.target+': conflicting '+k)
      c[k]=value
    }
    return c
  }
  for(const row of curves){
    check(row,['target','time','keys','easing','mode','from','range'],'curve')
    const c=optionsFor(row)
    if(c.curve!==undefined)fail(row.target+': duplicate curve')
    c.curve=timeline(row)
  }
  for(const row of bindings){
    check(row,['target','signal','base','amp','range','mode','from'],'binding')
    const c=optionsFor(row)
    const signal=goodName(row.signal,'directAct signal')
    if(['t','T','p','beat','bar'].includes(signal))fail('use a score signal, not '+signal)
    const amp=row.amp===undefined?1:number(row.amp,'amp')
    c.terms.push(`(${amp})*${signal}`)
  }
  for(const [id,{owner,group,key,mode='position',range,from,base,curve,terms}] of groups){
    if(curve!==undefined&&base!==undefined)fail(id+': choose a curve or a base')
    if(mode!=='speed'&&from!==undefined)fail(id+': from requires speed mode')
    const existing=owner[group]?.[key]
    const start=curve??base??(mode==='position'?existing:0)??0
    if(typeof start!=='string'&&!Number.isFinite(start))fail(id+': provide a numeric base or a curve')
    let value=['('+start+')',...terms].join('+')
    if(range){
      if(mode==='speed'&&range[0]<0&&range[1]>0)fail(id+': speed range cannot reverse direction')
      value=`clamp(${value},${range[0]},${range[1]})`
    }else if(mode==='speed')value=`max(0,${value})`
    // Apply the same syntax, size and nesting limits as the renderer.
    parse(value)
    owner[group]={...owner[group],[key]:mode==='speed'?{speed:value,from:from??0}:value}
  }
  return result
}
