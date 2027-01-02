// A real, editable orrery in an isolated Vision home. Only plan the cuts.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const parent=fs.mkdtempSync(path.join(os.tmpdir(),'monitor-example-'))
const home=path.join(parent,'projects')
const original=process.env.VISIONS_HOME
process.env.VISIONS_HOME=home
try{
 const P=await import('../../engine/project.js')
 const {createExample}=await import('../../engine/monitor/example.js')
 const {catalog}=await import('../../engine/monitor/catalog.js')
 const {sampleCloud}=await import('../../engine/monitor/points.js')
 const {exampleCloud}=await import('../../live/monitor/example.js')
 const {readDraft}=await import('../../engine/monitor/store.js')
 const {compile,fromPlan}=await import('../../engine/monitor/sequence.js')
 const {avEdit}=await import('../../engine/av-edit.js')
 assert.equal(P.HOME,home)
 assert(!fs.existsSync(home))
 const result=await createExample(P)
 const {project,work,draft,model}=result
 assert.match(project,/^orbita-[0-9a-f]+$/)
 assert.deepEqual(result,{project,work:'alba',draft:'montaggio',model:'assets/planetario.rvp'})
 const root=P.dir(project),originalCloud=exampleCloud(),saved=sampleCloud(root,model)
 assert.equal(saved.count,8746)
 assert.equal(saved.totalParts,13)
 assert.deepEqual(saved.parts,originalCloud.parts)
 assert.equal(saved.points.length,originalCloud.points.length)
 for(const point of saved.points){
  const source=originalCloud.points[point.index]
  assert.deepEqual(point.position,source.position.map(Math.fround))
  assert.equal(point.color,source.color)
  assert.equal(point.part,source.part)
 }
 const index=catalog(root)
 assert.deepEqual(index.works.map(w=>w.name),['alba','orbita'])
 assert.deepEqual(index.works.flatMap(w=>w.segments.map(s=>s.camera)),['locked','dolly','orbit','crane'])
 assert.deepEqual(index.songs,[])
 assert.deepEqual(index.models.map(m=>m.file),[model])
 for(const w of index.works){
  const data=P.read(project,w.name)
  assert.equal(w.frames,96)
  assert.deepEqual(w.segments.map(s=>s.first),[0,48])
  assert.equal(data.music,undefined)
  assert(data.acts.every(a=>a.world==='model'&&a.set.scene===model&&a.set.count===8746))
 }
 const state=readDraft(root,draft)
 assert.equal(state.revision,1)
 const recipe=compile(state.draft,draft)
 const plan=await avEdit(root,recipe)
 assert.equal(plan.totalFrames,192)
 assert.deepEqual(fromPlan(recipe,plan),state.draft)
 assert.deepEqual(fs.readdirSync(path.join(root,'assets')),['planetario.rvp'])
 assert.deepEqual(fs.readdirSync(path.join(root,'out')),[])
 // Repeated clicks always create independent projects. Preserve user edits.
 fs.writeFileSync(path.join(root,'NOTES.md'),'test')
 const again=await createExample(P)
 assert.notEqual(again.project,project)
 assert.equal(fs.readFileSync(path.join(root,'NOTES.md'),'utf8'),'test')
 assert.deepEqual(readDraft(root,draft),state)
 const bad=path.join(parent,'private-name')
 fs.writeFileSync(bad,'protected')
 await assert.rejects(createExample({HOME:bad}),e=>e.message.startsWith('Monitor ·')&&!e.message.includes('private-name'))
 assert.equal(fs.readFileSync(bad,'utf8'),'protected')
 console.log('Monitor example OK · native RVP, 13 parts, four cuts and independent drafts')
}finally{
 if(original===undefined)delete process.env.VISIONS_HOME
 else process.env.VISIONS_HOME=original
 fs.rmSync(parent,{recursive:true,force:true})
}
