import assert from 'node:assert/strict'
import {expressionBank,neutralExpression,mixExpressions,scaleExpression} from '../../engine/core/expression-bank.js'

const neutral=neutralExpression(), near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' != '+b)
const size=[640,1280]
function sample({roll=0,dx=0,dy=0,...motion}={}) {
  const rad=roll*Math.PI/180
  // Generate framePoints-compatible contours in a nonsquare image.
  const point=(x,y)=>[(228+180*(x*Math.cos(rad)-y*Math.sin(rad)))/size[0],
                       (400+180*(x*Math.sin(rad)+y*Math.cos(rad)))/size[1]]
  return {eye1:[point(.5,0)],eye2:[point(-.5,0)],nose:[point(dx,.64+dy)],
    motion:{lids:[.14,.16],corners:[0,0],brows:[.2,.23],opening:.01,lipWidth:.8,roll:rad,...motion}}
}
const take=(frames,props={})=>({fps:20,frames,size,...props})
const manual={neutral:[0,.05],smooth:0}
const pose=sample({roll:12,dx:.1,dy:.04,lids:[.015,.16],brows:[.28,.2],
  lipWidth:.89,opening:.2,corners:[.125,.0608]})
const track=take([sample(),pose,sample({roll:-5.5}),sample()])
const original=structuredClone(track)
const bank=expressionBank(track,manual)
assert.deepEqual(bank.at(0),neutral)
const p=bank.at(.05)
near(p.roll,12)
near(p.yaw,Math.atan(.1/.48)*180/Math.PI)
near(p.nod,Math.atan(.04/.54)*180/Math.PI)
assert.equal(p.blinkLeft,1)
assert.equal(p.blinkRight,0)
assert.ok(p.browLeft>0 && p.browRight<0)
assert.ok(p.smileLeft>.4 && p.width>0 && p.opening>.4)
near(p.smileRight,0)
near(bank.at(.1).yaw,0)
near(bank.at(.1).nod,0)
assert.deepEqual(bank.at(.025),mixExpressions(neutral,p))
assert.deepEqual(bank.at(.05,0),neutral)
assert.deepEqual(scaleExpression(p,{roll:0,blinkLeft:.25}),{...p,roll:0,blinkLeft:.25})
const smile=mixExpressions(p,{smileLeft:1},{smileLeft:.25})
assert.deepEqual(smile,{...p,smileLeft:p.smileLeft*.75+.25})
assert.deepEqual(mixExpressions(p,neutral,0),p)
const stronger=scaleExpression(p,1000)
assert.equal(stronger.roll,25)
assert.equal(stronger.nod,20)
assert.equal(stronger.yaw,35)
assert.equal(stronger.opening,1)
assert.equal(stronger.browRight,-1)
assert.deepEqual(track,original)
assert.deepEqual(bank.at(-.1),neutral)
assert.deepEqual(bank.at(.4),neutral)
bank.at(.05).blinkLeft=0
assert.deepEqual(bank.at(.05),p)

const lost={lost:'missing'}, multiple={lost:'multiple'}
const broken=expressionBank(take([sample(),lost,pose,multiple,pose,...Array(9).fill(lost),pose]),manual)
assert.deepEqual(broken.gaps.map(g=>g.bridged),[true,false,false])
assert.deepEqual(broken.at(.05),mixExpressions(neutral,p))
assert.deepEqual(broken.at(.15),neutral)
assert.ok(broken.at(.25).roll>0 && broken.at(.25).roll<p.roll)
assert.deepEqual(broken.at(.45),neutral)
assert.deepEqual(broken.at(.7),p)
assert.deepEqual(expressionBank(take([lost,lost])).at(.02),neutral)
const edit=expressionBank(take([sample(),sample(),pose,pose],{sections:[{first:0},{first:2}]}),
  {neutral:[0,.05],smooth:.1})
assert.deepEqual(edit.at(.0999),neutral)
near(edit.at(.1).roll,12)
const clip=edit.interval('occhiolino',.1,.2)
near(clip.duration,.1)
near(clip.at(0).roll,12)
near(clip.at(.1,.5).roll,6)
assert.deepEqual(clip.at(.11),neutral)
assert.deepEqual(edit.interval('prima',0,.1).at(.1),neutral)

const blink=expressionBank(take([...Array(8).fill(sample()),pose,...Array(8).fill(sample())]))
assert.ok(blink.at(.4).blinkLeft>.9)
assert.ok(blink.at(.4).opening>.5)
assert.equal(blink.at(.4).blinkRight,0)
const contact=expressionBank(take([sample(),pose,sample(),pose,sample()]),{smooth:.08})
assert.equal(contact.at(.1).opening,0)
assert.equal(contact.at(.05).blinkLeft,1)
near(expressionBank(take([{motion:{roll:.5}},{motion:{roll:.5}}])).at(0).roll,0)
for(const fn of [()=>expressionBank({fps:0}),()=>bank.interval('',0,.1),()=>bank.at(NaN),
  ()=>expressionBank(take([lost]),manual),()=>expressionBank(track,{neutral:[.1,.05]}),
  ()=>scaleExpression(p,-1),()=>bank.at(0,{blnk:3}),()=>mixExpressions(p,p,NaN)])
  assert.throws(fn,/expressionBank/)
console.log('Expression bank OK · head and mouth, left/right, gaps, cuts, labelled intervals and intensity')

{
  const {recordExpression,readExpression}=await import('../../engine/core/expression-bank.js')
  const frames=Array.from({length:48},(_,i)=>sample({corners:[i*.002,i*.001],opening:i<24?.12:0}))
  const track={size,fps:24,frames}
  const choice={label:'smile',from:.25,to:1.75,select:['smileLeft','smileRight']}
  const clip=recordExpression(track,choice),reuse=readExpression(JSON.parse(JSON.stringify(clip)))
  assert.equal(clip.rows.length,36)
  const base={...neutral,opening:.82,blinkLeft:.45}
  const z=reuse.apply(base,.5,.5)
  near(z.opening,base.opening)
  near(z.blinkLeft,base.blinkLeft)
  near(z.smileLeft,clip.rows[12][0]*.5)
  assert.deepEqual(reuse.apply(base,1.51),base)
  assert.throws(()=>readExpression({...clip,rows:[]}))
  assert.throws(()=>recordExpression({...track,sections:[{first:24}]},choice),/cut/)
  assert.throws(()=>recordExpression(track,{...choice,select:['bad']}))
  console.log('✓ Named interval, portable keys, isolated smile and cut boundaries')
}
