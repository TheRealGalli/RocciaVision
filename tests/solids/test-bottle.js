import assert from 'node:assert/strict'
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
import {catalogExtensions,expandExtension} from '../../engine/solids/extensions.js'
import {sceneAt} from '../../engine/solids/motion.js'
import {buildWorld} from '../../engine/solids/geometry.js'
import {renderCPU} from '../../engine/solids/cpu.js'

const dir=fs.mkdtempSync(fileURLToPath(new URL('./bottle-',import.meta.url)))
try {
  fs.mkdirSync(dir+'/extensions')
  const template=new URL('../../examples/solid-bottle.json',import.meta.url)
  assert.ok(fs.statSync(template).size<12*1024)
  fs.copyFileSync(template,dir+'/extensions/bottle.json')
  const [entry]=catalogExtensions(dir)
  assert.equal(entry.title,'Crinale')
  const base=expandExtension(dir,'bottle')
  assert.equal(base.objects.length,48)
  assert.equal(base.objects.filter(o=>o.id.startsWith('grip-')).length,24)
  const params={body:'#9f4335',cap:'#231b21',accent:'#c9dfef',finish:0.4,loop:0.76,backdrop:'#efddd1',samples:1}
  const custom=expandExtension(dir,'bottle',params)
  assert.equal(custom.materials.shell.color,params.body)
  assert.equal(custom.materials.shell.roughness,params.finish)
  assert.equal(custom.materials.lid.color,params.cap)
  assert.equal(custom.materials.alloy.color,params.accent)
  assert.equal(custom.background,params.backdrop)
  assert.equal(custom.samples,1)
  assert.deepEqual(custom.objects.find(o=>o.id==='loop').size,[0.76,0.083,0.76])
  assert.deepEqual(sceneAt(base,0).camera.eye,sceneAt(base,base.duration).camera.eye)
  assert.notDeepEqual(sceneAt(base,2).camera.eye,base.camera.eye)
  for(const loop of [0.64,0.78]){
    const {objects}=expandExtension(dir,'bottle',{loop})
    const world=buildWorld(objects)
    const front=(x,y)=>objects[world.hit([x,y,6],[0,0,-1])?.index]?.id
    assert.equal(front(0,4.102),undefined)
    assert.equal(front(0,4.102+loop/2-0.0415),'loop')
    assert.equal(front(0.126,1.982),'sun')
    assert.equal(front(0,1.1),'flask')
  }
  assert.throws(()=>expandExtension(dir,'bottle',{loop:0.4}),/params.loop/)
  assert.deepEqual(expandExtension(dir,'bottle'),base)
  // Two low-cost swatches in memory. Geometry and illumination must remain legible.
  const swatch=scene=>renderCPU({...sceneAt(scene,2),size:[60,80],samples:1})
  const first=await swatch(base)
  const second=await swatch(expandExtension(dir,'bottle',{body:params.body}))
  assert.equal(first.data.length,60*80*4)
  assert.notDeepEqual(first.data,second.data)
  assert.ok(new Set(first.data).size>50)
  console.log('Crinale: 48 solids, presets, orbit, open loop, badge and 60x80 swatches OK')
} finally { fs.rmSync(dir,{recursive:true,force:true}) }
