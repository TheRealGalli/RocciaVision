// node tests/particles/test-pose-shader.js --null
// Compile the actual stage pipelines with Dawn's null backend. No drawing or dispatch.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {openStage} from '../../engine/core/stage.js'

if(process.argv.includes('--null'))await validate()
else console.log('Pose shader skipped · pass --null for the optional Dawn compilation test')

async function validate(){
 const {create,globals}=await import('webgpu')
 const gpu=create(['backend=null'])
 const adapter=await gpu.requestAdapter()
 assert.equal(adapter?.info.device,'null-backend','A Dawn null adapter is required. No hardware fallback.')
 Object.assign(globalThis,globals)
 const dev=await adapter.requestDevice()
 const errors=[],modules=[]
 dev.addEventListener('uncapturederror',event=>errors.push(event.error.message))
 const createModule=dev.createShaderModule.bind(dev)
 dev.createShaderModule=options=>{
   const module=createModule(options)
   if(options.code.includes('fn w_model('))modules.push({module,timed:options.code.includes('let arrive=C[')})
   return module
 }
 dev.createCommandEncoder=()=>assert.fail('Validation must not encode a frame')
 // Live startup builds a glyph atlas. A blank atlas is enough for pipeline validation.
 const canvas=(w,h)=>({getContext:()=>({
   clearRect(){},save(){},restore(){},translate(){},scale(){},fill(){},fillText(){},fillRect(){},
   getImageData(){return {data:new Uint8Array(4*w*h)}},createImageData(){return {}}
 })})
 const text=Object.fromEntries(['base','light','marks'].map(name=>
   [name,readFileSync(new URL('../../engine/core/'+name+'.wgsl',import.meta.url),'utf8')]))
 const env={text,device:async()=>({dev,errors}),canvas,Path:class {},build:{cloud:async()=>new Float32Array(1200)}}
 const rest={scene:'a.rvp',count:100}
 const points=[[0,0,0],[20,5,50],[100,0,0]]
 const pose={...rest,target:'b.rvp',midPose:'c.rvp',paired:true,morph:'p',posePath:{points,span:.3,at:[0,.4,.7]}}
 const wave={...rest,wave:1,wavePath:{points,reflection:.5}}
 async function check(sets,live=false,rain=false){
   const acts=sets.map((set,i)=>({from:i,travel:{seconds:.2},world:'model',set}))
   if(rain)acts.push({from:acts.length,travel:{seconds:.2},world:'rain'})
   const before=modules.length
   dev.pushErrorScope('validation')
   const stage=await openStage({size:[256,256],duration:acts.length,fps:24,acts},env,{live})
   try{
     assert.equal(modules.length,before+1,'Expected the model world in the compiled program')
     const {module,timed}=modules.at(-1)
     assert.equal(timed,live||sets.some(set=>set.posePath),'Unexpected path specialization')
     const {messages}=await module.getCompilationInfo()
     assert.deepEqual(messages.filter(m=>m.type==='error').map(m=>m.message),[])
   }finally{
     await stage.free()
   }
   const error=await dev.popErrorScope()
   assert(!error,error?.message)
   assert.deepEqual(errors,[])
 }
 try{
   await check([rest])
   await check([{...rest,target:'b.rvp',paired:true,morph:'p',posePath:{points,span:.3,radius:21}}])
   await check([pose])
   await check([pose,wave])
   await check([pose],true)
   await check([rest],true,true)
   console.log('Pose shader OK · Dawn null backend · rest, paired, midPose, mixed wave, live and live + rain')
 }finally{dev.destroy()}
}
