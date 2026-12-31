import {checkMacro} from './core/macro.js'
import {layerCounts} from './core/particle-order.js'

// Only the selected shots acquire camera and material defaults. A normal shot
// immediately following one must also enter on a cut.
export function macroShot(s,i,shots){
 const cut=i&&(s?.macro!==undefined||shots[i-1]?.macro!==undefined)
 if(cut&&s&&s.travel===undefined)s={...s,travel:{cut:true}}
 if(s?.macro===undefined)return s
 const where='shots['+i+'].'
 checkMacro(s.macro,where)
 const fail=reason=>{throw Error(where+'macro: '+reason)}
 if(typeof s.source!=='string'||!/[.]rvp$/i.test(s.source))fail('choose a native RVP source')
 if(s.target!==undefined||s.cameraTiming!==undefined)fail('remove target and cameraTiming')
 if(s.camera!==undefined&&s.camera!=='locked')fail('use locked with motion.turn, tilt or roll')
 if(s.effect!==undefined&&s.effect!=='still')fail('use still and animate parts with set.motion')
 for(const k of Object.keys(s.motion??{}))if(!['turn','tilt','roll','easing','air','depthTint'].includes(k))
   fail('camera control '+k+' conflicts with measured framing')
 for(const list of [s.bindings,s.curves])if(Array.isArray(list))for(const item of list)
   if(/^camera\./.test(item?.target)&&!/^camera\.(turn|tilt|roll|air|depthTint)$/.test(item.target))
     fail(item.target+' conflicts with measured framing')
 if(s.set!==undefined&&(!s.set||typeof s.set!=='object'||Array.isArray(s.set)))fail('expected set object')
 if(s.set?.scene!==undefined)fail('use source to choose the RVP')
 if(s.light!==undefined&&(!s.light||typeof s.light!=='object'||Array.isArray(s.light)))fail('expected light object')
 return {autoVeil:false,effect:'still',material:'original',mark:'pixel',camera:'locked',...s,
   set:{worldLight:1,...s.set},light:{glow:0,whiteGlow:0,...s.light}}
}

export function resolveMacro(macro,set,probe){
 if(macro.index===undefined)return {...macro}
 const point=probe?.samples.get(macro.index)
 if(!point||macro.index>=(set.count??262144))throw Error('macro: index outside the active RVP prefix')
 if(point.part!==macro.part)throw Error('macro: expected part '+macro.part+' at index '+macro.index+', found '+point.part)
 return {...macro,position:point.position}
}

export function macroReport(a,probe,stage,video,warnings){
 const count=Math.min(probe.count,a.layers[0].given.count??262144)
 const balanced=video.pointOrder==='balanced'
 const available=layerCounts(a.layers,stage.W*stage.H)[0]
 const complete=balanced&&available>=count
 const warn=what=>warnings.push('Shot '+a.i+' macro: '+what)
 if(!complete)warn(balanced?'the model has fewer samples per frame than active rows. Increase resolution or reduce count.':
   'random sampling can omit rows. Choose video.pointOrder balanced for repeatable coverage.')
 if((video.shutter??.6)>0)warn('shutter blends poses. Choose video.shutter 0 to inspect the point at one instant.')
 return {...a.macro.report,storage:probe.storage,count,sourceCount:probe.count,completeSampling:complete}
}
