import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {faceCurves,asExpression} from '../../engine/face-curves.js'
import {readExpression} from '../../engine/core/expression-bank.js'
import {registerFaceCurves} from '../../mcp/face-curves.js'

const media={fps:10,frames:[
  {timestampMs:1200,faceBlendshapes:[{categories:[{categoryName:'jawOpen',score:0},{categoryName:'eyeBlinkLeft',score:0},{categoryName:'_neutral',score:1}]}]},
  {timestampMs:1300,blendshapes:{eyeBlinkLeft:1,jawOpen:.4}},
  {timestampMs:1400,blendshapes:[{category_name:'jawOpen',score:.8},{category_name:'eyeBlinkLeft',score:0}]}
]}
const options={fps:20,smooth:0}
const a=faceCurves(media,options)
assert.deepEqual(a.channels,['jawOpen','eyeBlinkLeft'])
assert.deepEqual(a.rows,[[0,0],[.2,.5],[.4,1],[.6,.5],[.8,0],[.8,0]])
const crop=faceCurves(media,{...options,from:.1,to:.2})
assert.deepEqual(crop.rows.map(r=>r[crop.channels.indexOf('jawOpen')]),[.4,.4])
const phone={fps:30,frames:[1000,1033,1067].map((timestampMs,i)=>({timestampMs,blendshapes:{jawOpen:i/2}}))}
assert.deepEqual(faceCurves(phone,{smooth:0}).rows,[[0],[.5],[1]])
const expression=asExpression(a)
assert.deepEqual(readExpression(expression).apply({blinkLeft:.25},.1).blinkRight,1)
assert.equal(readExpression(expression).apply({blinkLeft:.25},.1).blinkLeft,.25)
assert.deepEqual(faceCurves(expression,options).rows,a.rows)

const detailed={format:'vision-acting-detail-1',key:[0,0,0,0,3,20],channels:['ivory','jawOpen'],values:[[40,.8],null,[96,0]]}
const d=faceCurves(detailed,options)
assert.deepEqual(d.rows,[[.8],[.4],[0]])
assert.equal(d.bridged,1)
const frames=Array.from({length:9},(_,i)=>({t:i/30,blendshapes:{jawOpen:i===4?0:.8,eyeBlinkRight:i===4?1:0,mouthSmileLeft:i===4?1:0}}))
const smooth=faceCurves(frames,{smooth:.06})
assert.equal(smooth.rows[4][0],0)
assert.equal(smooth.rows[4][1],1)
assert.ok(smooth.rows[4][2]<1&&smooth.rows[4][2]>0)
assert.equal(smooth.rows[3][2],smooth.rows[5][2])
const contours={format:'vision-contours-1',fps:30,first:12,channels:['_neutral','lower0','mouthSmileLeft','mouthFrownRight'],rows:[[.2,25,.5,.7]]}
const c=asExpression(faceCurves(contours))
assert.deepEqual(c.channels,['smileLeft','smileRight'])
assert.deepEqual(c.rows,[[-.7,.5]])
const perf={format:'roccia-performance-1',fps:20,frames:[.1,.005,.1].map(x=>({motion:{lids:[x,.1],opening:.2,lipWidth:.8}}))}
const p=faceCurves(perf,options)
assert.equal(p.rows[1][p.channels.indexOf('eyeBlinkRight')],1)
assert.equal(p.rows[1][p.channels.indexOf('eyeBlinkLeft')],0)
assert.throws(()=>faceCurves({...perf,sections:[{first:1}]}),/cut/)
assert.throws(()=>faceCurves({...perf,frames:[perf.frames[0],{lost:'multiple'},perf.frames[2]]}),/lost/)
for(const input of [
 [],[frames[0],frames[0]], [{t:0,blendshapes:{fake:1}}], [{t:0,blendshapes:{jawOpen:1.2}}],
 [{t:0,blendshapes:{jawOpen:NaN}}], [{t:0,faceBlendshapes:[{},{}]}],
 [{t:0,blendshapes:[{categoryName:'jawOpen',score:.2},{categoryName:'jawOpen',score:.3}]}],
 [frames[0],{t:.1,blendshapes:{eyeBlinkRight:1}}],
 {...media,frames:[media.frames[0],{...media.frames[1],timestampMs:2000}]},
 {...detailed,values:[null,[1,.9]]}, {...detailed,values:[[1,.8],null,null,null,[1,.9]]}
])assert.throws(()=>faceCurves(input),/face_curves/)
for(const opt of [{fps:NaN},{fps:24.5},{smooth:-.2},{to:0},{to:3},{from:.2,to:.1}])assert.throws(()=>faceCurves(media,opt),/face_curves/)

// Exercise the actual tool callback, with an isolated home.
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'vision-face-curves-'))
try{
  const P={dir:()=>tmp,inside:(_,f)=>path.join(tmp,f)}
  fs.mkdirSync(path.join(tmp,'assets'))
  fs.writeFileSync(path.join(tmp,'assets/capture.json'),JSON.stringify(media))
  let call
  const type=()=>({})
  registerFaceCurves((name,title,description,props,required,run)=>{
    assert.equal(name,'face_curves')
    call=run
  },{P,s:type,n:type,proj:{},txt:x=>x})
  const request={project:'pilot',file:'assets/capture.json',name:'test',...options}
  const [result]=call(request)
  assert.equal(result.file,'assets/test.face-curves.json')
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp,result.file))),a)
  assert.throws(()=>call(request),/EEXIST/)
  assert.throws(()=>call({...request,name:'../test'}))
  assert.throws(()=>call({...request,file:'assets/../file.json'}))
  const [compact]=call({...request,as:'expression'})
  assert.equal(compact.file,'assets/test.expression.json')
  assert.equal(readExpression(JSON.parse(fs.readFileSync(path.join(tmp,compact.file)))).apply({},.1).opening,.4)
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
console.log('Face curves OK · timed coefficients, performance, expression bank, smoothing, cuts, gaps and private output')
